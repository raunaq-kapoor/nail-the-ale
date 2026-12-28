import { test } from "node:test";
import assert from "node:assert/strict";
import { buildPrompt } from "../ai.js";
import { DEFAULT_CONFIG } from "../store.js";
import { KINDS } from "../kinds.js";
import {
  summarizeWineHistory, buildWinePrompt, WINE_RESPONSE_SCHEMA, normalizeWines,
  analyzeWinePhotos, analyzeWineTyped, buildWineTastePrompt, summarizeWineTaste,
} from "../wine.js";

const BQ = DEFAULT_CONFIG.questions;
const WQ = KINDS.wine.defaultQuestions;
const at = "2026-12-01T00:00:00Z";
const ratedBeer = (id, name, overall) => ({
  id, name, brewery: "Brew Co", style: "IPA", abv: 6.5,
  profile: { bitterness: 4, sweetness: 2, maltiness: 2, hoppiness: 5, fruitiness: 3, roastiness: 1, sourness: 1 },
  answers: { overall, scale: 10 }, ratedAt: at, addedAt: at,
});
const ratedWine = (id, name, overall, extra = {}) => ({
  id, kind: "wine", name, producer: "Bodega X", vintage: 2019, region: "Rioja", country: "Spain",
  grapes: ["Tempranillo"], color: "red", abv: 14,
  profile: { body: 4, tannin: 4, acidity: 3, sweetness: 1, fruit: 3, oak: 4 },
  answers: { overall, scale: 10 }, ratedAt: at, addedAt: at, ...extra,
});
const beers = [ratedBeer("b1", "Hop Bomb", 9), ratedBeer("b2", "Pils Pal", 7), ratedBeer("b3", "Stout Out", 3), ratedBeer("b4", "Sour Puss", 5), ratedBeer("b5", "Lager Lad", 6)];
const wines = [ratedWine("w1", "Rioja Reserva", 8), ratedWine("w2", "Sancerre Blanc", 6, { grapes: ["Sauvignon Blanc"], color: "white", region: "Loire", country: "France" }), ratedWine("w3", "Barolo Classico", 9, { grapes: ["Nebbiolo"], region: "Piedmont", country: "Italy" })];
const reply = (obj) => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }] });

test("a wine prompt never contains beer data, and a beer prompt never contains wine data", () => {
  const w = buildWinePrompt({ wines, questions: WQ, photoCount: 1 });
  const b = buildPrompt({ beers, questions: BQ, photoCount: 1 });
  for (const name of ["Hop Bomb", "Pils Pal", "Stout Out", "Brew Co"]) assert.doesNotMatch(w, new RegExp(name));
  for (const name of ["Rioja", "Sancerre", "Barolo", "Bodega"]) assert.doesNotMatch(b, new RegExp(name));
  assert.match(w, /Rioja Reserva/);
  assert.match(b, /Hop Bomb/);
});

test("the wine prediction gate counts wines only: 5 rated beers + 2 rated wines → no wine predictions", () => {
  const p = buildWinePrompt({ wines: wines.slice(0, 2), questions: WQ, photoCount: 1 });
  assert.match(p, /set prediction to null/);
  assert.match(buildWinePrompt({ wines, questions: WQ, photoCount: 1 }), /predict how this person would rate it/);
});

test("the known-wines list carries the vintage (NV when there is none) and matching requires the same vintage", () => {
  const p = buildWinePrompt({ wines: [ratedWine("w1", "Rioja Reserva", 8), ratedWine("w9", "Cava Brut", 6, { vintage: null })], questions: WQ, photoCount: 1 });
  assert.match(p, /w1 \| Rioja Reserva \| Bodega X \| 2019/);
  assert.match(p, /w9 \| Cava Brut \| Bodega X \| NV/);
  assert.match(p, /same vintage/i);
});

test("wine history lists rated wines with vintage, grapes, region, the wine axes and wine score words", () => {
  const s = summarizeWineHistory([...wines, { ...ratedWine("w4", "Unrated Thing", null), answers: {} }], WQ);
  assert.match(s, /Rioja Reserva 2019/);
  assert.match(s, /Tempranillo/);
  assert.match(s, /body 4 tannic 4/);
  assert.match(s, /Score: 9\/10 \(seek it out\)/);
  assert.doesNotMatch(s, /Unrated Thing/);
});

test("normalizeWines: NV stays null, junk vintages and colors are dropped, grapes capped at 4, unknown matchId dropped", () => {
  const year = new Date().getFullYear();
  const [a, b, c] = normalizeWines({ wines: [
    { name: " Cava ", producer: "P", vintage: "NV", region: "Penedès", country: "Spain", grapes: ["Macabeo", "Xarel·lo", "Parellada", "Chardonnay", "Pinot Noir"], color: "sparkling", abv: 11.5, profile: { body: 2, tannin: 9, acidity: 4, sweetness: 1, fruit: 3, oak: 0 }, descriptors: ["crisp"], photoIndex: 0, matchId: "nope", prediction: null },
    { name: "Old", producer: "P", vintage: 1850, region: "", country: "", grapes: "Merlot", color: "purple", abv: "x", profile: {}, descriptors: [], photoIndex: 1, matchId: "w1", prediction: null },
    { name: "New", producer: "P", vintage: String(year), region: "", country: "", grapes: [], color: "white", abv: null, profile: {}, descriptors: [], photoIndex: 0, matchId: null, prediction: null },
  ] }, { knownIds: new Set(["w1"]), ratedCount: 0 });
  assert.equal(a.kind, "wine");
  assert.equal(a.name, "Cava");
  assert.equal(a.vintage, null);
  assert.deepEqual(a.grapes, ["Macabeo", "Xarel·lo", "Parellada", "Chardonnay"]);
  assert.equal(a.color, "sparkling");
  assert.equal(a.profile.tannin, 5);
  assert.equal(a.profile.oak, 1);
  assert.equal(a.matchId, null);
  assert.equal(b.vintage, null);
  assert.equal(b.color, "");
  assert.deepEqual(b.grapes, []);
  assert.equal(b.abv, null);
  assert.equal(b.matchId, "w1");
  assert.equal(c.vintage, year);
});

test("normalizeWines keeps a 1–10 prediction only once 3 wines are rated", () => {
  const raw = { wines: [{ name: "X", producer: "P", vintage: 2020, region: "", country: "", grapes: [], color: "red", abv: 13, profile: {}, descriptors: [], photoIndex: 0, matchId: null, prediction: { verdict: 8.4, confidence: 2, reason: "Like your Rioja." } }] };
  assert.equal(normalizeWines(raw, { knownIds: new Set(), ratedCount: 2 })[0].prediction, null);
  assert.deepEqual(normalizeWines(raw, { knownIds: new Set(), ratedCount: 3 })[0].prediction, { verdict: 8, scale: 10, confidence: 1, reason: "Like your Rioja." });
});

test("analyzeWinePhotos sends the images inline with the wine prompt and schema", async () => {
  let body;
  globalThis.fetch = async (url, init) => { body = JSON.parse(init.body); return reply({ wines: [] }); };
  await analyzeWinePhotos({ images: [{ base64: "AAA", mimeType: "image/jpeg" }], wines, questions: WQ, settings: { geminiKey: "K", model: "m" } });
  assert.equal(body.contents[0].parts[0].inline_data.data, "AAA");
  assert.match(body.contents[0].parts[1].text, /wine/i);
  assert.deepEqual(body.generationConfig.responseSchema, WINE_RESPONSE_SCHEMA);
});

test("analyzeWineTyped runs a typed wine through the wine prompt, text-only", async () => {
  let body;
  globalThis.fetch = async (url, init) => { body = JSON.parse(init.body); return reply({ wines: [] }); };
  await analyzeWineTyped({ typed: { name: "Rioja Reserva", producer: "Bodega X", vintage: 2019 }, wines, questions: WQ, settings: { geminiKey: "K", model: "m" } });
  assert.equal(body.contents[0].parts.length, 1);
  assert.match(body.contents[0].parts[0].text, /typed this wine: Rioja Reserva · by Bodega X · 2019/);
});

test("the wine taste profile is built from wine history only", async () => {
  let text;
  globalThis.fetch = async (url, init) => { text = JSON.parse(init.body).contents[0].parts[0].text; return reply({ summary: " Bold reds. ", likes: ["tempranillo"], avoids: ["sweet"] }); };
  const t = await summarizeWineTaste({ wines, questions: WQ, settings: { geminiKey: "K", model: "m" } });
  assert.deepEqual(t, { summary: "Bold reds.", likes: ["tempranillo"], avoids: ["sweet"] });
  assert.match(text, /wine/i);
  assert.doesNotMatch(text, /beer|Hop Bomb/i);
  assert.match(buildWineTastePrompt({ wines, questions: WQ }), /Barolo Classico/);
});
