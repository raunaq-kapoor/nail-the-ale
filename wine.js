// Wine's prompts, schema and taste profile — the mirror of the beer ones in ai.js.
// Every function here takes only wines: a wine prompt can never carry a beer's
// rating, so wine predictions learn from wine alone (and beer's prompts in ai.js
// never see a wine).

import { askJson, answerText, cleanStrings, isRated, MIN_RATED_FOR_PREDICTION } from "./ai.js";
import { SCORE_MIN, SCORE_MAX, scoreOf } from "./scale.js";
import { KINDS, WINE_COLORS } from "./kinds.js";

const W = KINDS.wine;
const AXES = W.axes;
const HISTORY_LIMIT = 80;
const KNOWN_LIMIT = 200;

const scaleText = () => Object.entries(W.scoreWords).map(([n, w]) => `${n}=${w}`).join(", ");
const vintageText = (v) => (v == null ? "NV" : String(v));

export function summarizeWineHistory(wines, questions) {
  const labels = Object.fromEntries(questions.map((q) => [q.id, q.label.replace(/[?:\s]+$/, "")]));
  const profileText = (p = {}) => AXES.map((a) => `${W.axisLabel[a]} ${p[a] ?? "?"}`).join(" ");
  return wines
    .filter(isRated)
    .sort((a, b) => (b.ratedAt ?? "").localeCompare(a.ratedAt ?? ""))
    .slice(0, HISTORY_LIMIT)
    .map((w) => {
      const { overall, scale, legacyOverall, ...rest } = w.answers;
      const score = scoreOf(w.answers);
      const answers = Object.entries(rest)
        .filter(([, v]) => answerText(v))
        .map(([id, v]) => `${labels[id] ?? id}: ${answerText(v)}`);
      const origin = [w.producer, w.region, w.country].filter(Boolean).join(", ");
      const what = [w.color, (w.grapes ?? []).join("/"), w.abv == null ? null : `${w.abv}%`].filter(Boolean).join(" · ");
      return `- ${w.name} ${vintageText(w.vintage)} (${origin})${what ? ` · ${what}` : ""} · ${profileText(w.profile)} · Score: ${score}/${SCORE_MAX} (${W.scoreWords[score]})` +
        (answers.length ? " · " + answers.join(" · ") : "");
    })
    .join("\n");
}

const knownWinesText = (wines) => wines.slice(-KNOWN_LIMIT).map((w) => `${w.id} | ${w.name} | ${w.producer} | ${vintageText(w.vintage)}`).join("\n");

const typedText = (t) => [t.name, t.producer && `by ${t.producer}`, t.vintage != null && String(t.vintage), t.region, t.country && `from ${t.country}`, t.color, t.abv != null && `${t.abv}% ABV`].filter(Boolean).join(" · ");

const FIELDS = `name, producer, vintage (the year on the label as a number; null for non-vintage), region (appellation or region, e.g. "Rioja"), country, grapes (list of grape varieties, main first), color (one of ${WINE_COLORS.join(", ")}), abv (number or null)`;

export function buildWinePrompt({ wines, questions, photoCount = 0, typed = null, taste = null }) {
  const ratedCount = wines.filter(isRated).length;
  const parts = [
    `You are helping one person remember which wines they like.`,
    typed
      ? `Instead of a photo, they typed this wine: ${typedText(typed)}. Treat it as one identified wine (photoIndex 0). Fill in what is missing from what you know; for it give: ${FIELDS}, a structure profile estimated from the grapes, region and style — integers 1–5 for ${AXES.join(", ")} — and 2–4 short descriptor words.`
      : `Attached: ${photoCount} photo(s) of wine bottles or labels, taken in a store, a restaurant or at home. Identify every distinct wine visible. For each, give: ${FIELDS}, a structure profile estimated from the grapes, region and any label text — integers 1–5 for ${AXES.join(", ")} — and 2–4 short descriptor words. photoIndex is the 0-based index of the photo the wine appears in.`,
    `Wines already in the log (id | name | producer | vintage). Set matchId to its id only if a wine in the photo is the same wine and the same vintage (NV matches only NV); otherwise null.\n${knownWinesText(wines) || "(none yet)"}`,
  ];
  if (ratedCount < MIN_RATED_FOR_PREDICTION) {
    parts.push(`Fewer than ${MIN_RATED_FOR_PREDICTION} wines have been rated so far, so set prediction to null for every wine.`);
  } else {
    if (taste?.summary) parts.push(`Their wine taste profile summary, written earlier from this history: ${taste.summary}`);
    parts.push(
      `The person's rated wine history, newest first. Score scale: ${scaleText()}.\n${summarizeWineHistory(wines, questions)}`,
      `For each wine in the photo, predict how this person would rate it: prediction = {verdict: a whole number 1–10 on the scale above, confidence: 0–1, reason: one short sentence that cites specific wines, grapes, regions or patterns from the history}. Base it on grapes, region, structure, and what they said stood out — not on general reputation or price.`,
    );
  }
  parts.push(`Reply with only JSON of this exact shape: {"wines": [{"name": "", "producer": "", "vintage": 2019, "region": "", "country": "", "grapes": [""], "color": "red", "abv": 13.5, "profile": {${AXES.map((a) => `"${a}": 3`).join(", ")}}, "descriptors": ["", ""], "photoIndex": 0, "matchId": null, "prediction": {"verdict": 7, "confidence": 0.7, "reason": ""}}]}. Use null for an unknown vintage or abv, an unmatched matchId, or a withheld prediction.`);
  return parts.join("\n\n");
}

export const WINE_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    wines: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          name: { type: "STRING" },
          producer: { type: "STRING" },
          vintage: { type: "INTEGER", nullable: true },
          region: { type: "STRING" },
          country: { type: "STRING", nullable: true },
          grapes: { type: "ARRAY", items: { type: "STRING" } },
          color: { type: "STRING" },
          abv: { type: "NUMBER", nullable: true },
          profile: { type: "OBJECT", properties: Object.fromEntries(AXES.map((a) => [a, { type: "INTEGER" }])), required: AXES },
          descriptors: { type: "ARRAY", items: { type: "STRING" } },
          photoIndex: { type: "INTEGER" },
          matchId: { type: "STRING", nullable: true },
          prediction: {
            type: "OBJECT", nullable: true,
            properties: { verdict: { type: "INTEGER" }, confidence: { type: "NUMBER" }, reason: { type: "STRING" } },
            required: ["verdict", "confidence", "reason"],
          },
        },
        required: ["name", "producer", "vintage", "region", "country", "grapes", "color", "abv", "profile", "descriptors", "photoIndex", "matchId", "prediction"],
      },
    },
  },
  required: ["wines"],
};

const clamp15 = (n) => Math.min(5, Math.max(1, Math.round(Number(n) || 1)));
const verdictOf = (p) => { const n = Math.round(Number(p?.verdict)); return n >= SCORE_MIN ? Math.min(SCORE_MAX, n) : null; };
const str = (v) => String(v ?? "").trim();

export function vintageOf(v, now = new Date()) {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1900 && n <= now.getFullYear() + 1 ? n : null;
}

export function normalizeWines({ wines = [] }, { knownIds, ratedCount }) {
  const canPredict = ratedCount >= MIN_RATED_FOR_PREDICTION;
  return wines.map((w) => ({
    kind: "wine",
    name: str(w.name) || "Unknown wine",
    producer: str(w.producer),
    vintage: vintageOf(w.vintage),
    region: str(w.region),
    country: str(w.country),
    grapes: cleanStrings(w.grapes, 4),
    color: WINE_COLORS.includes(str(w.color).toLowerCase()) ? str(w.color).toLowerCase() : "",
    abv: w.abv == null || Number.isNaN(Number(w.abv)) ? null : Number(w.abv),
    profile: Object.fromEntries(AXES.map((a) => [a, clamp15(w.profile?.[a])])),
    descriptors: Array.isArray(w.descriptors) ? w.descriptors.map(String).slice(0, 6) : [],
    photoIndex: Number.isInteger(w.photoIndex) ? w.photoIndex : 0,
    matchId: knownIds.has(w.matchId) ? w.matchId : null,
    prediction: canPredict && verdictOf(w.prediction)
      ? { verdict: verdictOf(w.prediction), scale: 10, confidence: Math.min(1, Math.max(0, Number(w.prediction.confidence) || 0)), reason: str(w.prediction.reason) }
      : null,
  }));
}

const wineCtx = (wines) => ({ knownIds: new Set(wines.map((w) => w.id)), ratedCount: wines.filter(isRated).length });

export async function analyzeWinePhotos({ images, wines, questions, settings, taste = null }) {
  const json = await askJson(settings, { text: buildWinePrompt({ wines, questions, photoCount: images.length, taste }), images, schema: WINE_RESPONSE_SCHEMA });
  return normalizeWines(json, wineCtx(wines));
}

export async function analyzeWineTyped({ typed, wines, questions, settings, taste = null }) {
  const json = await askJson(settings, { text: buildWinePrompt({ wines, questions, typed, taste }), schema: WINE_RESPONSE_SCHEMA });
  return normalizeWines(json, wineCtx(wines));
}

// --- wine taste profile: one call over the rated wine history ---

const TASTE_SCHEMA = {
  type: "OBJECT",
  properties: { summary: { type: "STRING" }, likes: { type: "ARRAY", items: { type: "STRING" } }, avoids: { type: "ARRAY", items: { type: "STRING" } } },
  required: ["summary", "likes", "avoids"],
};

export function buildWineTastePrompt({ wines, questions }) {
  return [
    `Below is one person's rated wine history, newest first. Score scale: ${scaleText()}. Structure axes are 1–5.`,
    summarizeWineHistory(wines, questions),
    `Describe their wine taste so it helps them choose in a shop or from a wine list. Be concrete and cite patterns in the data (grapes, regions, color, body, tannin, acidity, oak, what they said stood out and paid), not generalities. If the history is small, say what is tentative.`,
    `Reply with only JSON: {"summary": 2–3 sentences addressed to them as "you", "likes": 3–6 short traits (e.g. "tempranillo", "high acidity", "under $25"), "avoids": 2–5 short traits}.`,
  ].join("\n\n");
}

export async function summarizeWineTaste({ wines, questions, settings }) {
  const t = await askJson(settings, { text: buildWineTastePrompt({ wines, questions }), schema: TASTE_SCHEMA, temperature: 0.3 });
  return { summary: str(t.summary), likes: cleanStrings(t.likes, 6), avoids: cleanStrings(t.avoids, 5) };
}
