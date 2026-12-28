// Beer or wine? One small look at the photos decides which prompt each photo goes to.
// Each drink's prompt then gets only that drink's photos, log, taste and questions,
// so beer and wine never learn from each other.

import { askFast, analyzePhotos, analyzeTyped } from "./ai.js";
import { analyzeWinePhotos, analyzeWineTyped } from "./wine.js";

const LABELS = ["beer", "wine", "both", "neither"];

export const DETECT_SCHEMA = {
  type: "OBJECT",
  properties: {
    photos: { type: "ARRAY", items: { type: "OBJECT", properties: { index: { type: "INTEGER" }, drink: { type: "STRING" } }, required: ["index", "drink"] } },
  },
  required: ["photos"],
};

// One label per photo, in photo order: "beer" | "wine" | "both" | "neither" (anything else → "").
export async function detectDrinks({ thumbs, settings, signal }) {
  const text = `Attached: ${thumbs.length} photo(s), 0-based. For each photo, say whether it shows beer (cans, bottles, glasses, packs or taps of beer), wine (wine bottles, labels or a wine list), both, or neither. Reply with only JSON: {"photos": [{"index": 0, "drink": "beer"}]}.`;
  const json = await askFast(settings, { text, images: thumbs, schema: DETECT_SCHEMA, temperature: 0 }, signal);
  const out = Array(thumbs.length).fill("");
  for (const p of json.photos ?? []) {
    const d = String(p.drink ?? "").trim().toLowerCase();
    if (Number.isInteger(p.index) && p.index >= 0 && p.index < thumbs.length && LABELS.includes(d)) out[p.index] = d;
  }
  return out;
}

// Photo indexes per drink. Every photo goes somewhere: "both" to both; "neither",
// unknown or missing to beer, which is what the app did before wine existed.
export function routePhotos(labels, n) {
  const beer = [];
  const wine = [];
  for (let i = 0; i < n; i++) {
    const l = labels[i];
    if (l === "wine" || l === "both") wine.push(i);
    if (l !== "wine") beer.push(i);
  }
  return { beer, wine };
}

const tag = (kind, idxs) => (results) =>
  results.map((r) => ({ ...r, kind, photoIndex: idxs[r.photoIndex] ?? idxs[0] }));

export async function analyzeScan({ images, thumbs, beer, wine, settings }) {
  let labels = [];
  try {
    labels = await detectDrinks({ thumbs, settings });
  } catch (e) {
    if (e.name === "AbortError") throw e; // otherwise: carry on as beer
  }
  const r = routePhotos(labels, images.length);
  const pick = (idxs) => idxs.map((i) => images[i]);
  const [beers, wines] = await Promise.all([
    r.beer.length ? analyzePhotos({ images: pick(r.beer), ...beer, settings }).then(tag("beer", r.beer)) : [],
    r.wine.length ? analyzeWinePhotos({ images: pick(r.wine), ...wine, settings }).then(tag("wine", r.wine)) : [],
  ]);
  return [...beers, ...wines];
}

// A pick from suggestDrinks: { kind, name, maker, country, detail, vintage, abv }.
export async function analyzeTypedDrink({ typed, beer, wine, settings }) {
  if (typed.kind === "wine") {
    const t = { name: typed.name, producer: typed.maker, vintage: typed.vintage, region: typed.detail, country: typed.country, abv: typed.abv };
    return (await analyzeWineTyped({ typed: t, ...wine, settings })).map((x) => ({ ...x, kind: "wine" }));
  }
  const t = { name: typed.name, brewery: typed.maker, country: typed.country, style: typed.detail, abv: typed.abv };
  return (await analyzeTyped({ typed: t, ...beer, settings })).map((x) => ({ ...x, kind: "beer" }));
}
