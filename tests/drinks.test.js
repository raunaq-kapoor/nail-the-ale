import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzePhotos, RESPONSE_SCHEMA, RETRY, suggestDrinks, SUGGEST_SCHEMA } from "../ai.js";
import { WINE_RESPONSE_SCHEMA } from "../wine.js";
import { routePhotos, detectDrinks, analyzeScan, analyzeTypedDrink, DETECT_SCHEMA } from "../drinks.js";
import { DEFAULT_CONFIG } from "../store.js";
import { KINDS } from "../kinds.js";

RETRY.delaysMs = [0, 0];
RETRY.networkDelaysMs = [0];

const settings = { geminiKey: "K", model: "big", searchModel: "lite" };
const img = (s) => ({ base64: s, mimeType: "image/jpeg" });
const reply = (obj) => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }] });
const busy = () => Response.json({ error: { message: "high demand" } }, { status: 503 });
const at = "2026-12-01T00:00:00Z";
const beerLog = [{ id: "b1", name: "Hop Bomb", brewery: "Brew Co", style: "IPA", abv: 6, profile: {}, answers: { overall: 9, scale: 10 }, ratedAt: at }];
const wineLog = [{ id: "w1", kind: "wine", name: "Rioja Reserva", producer: "Bodega X", vintage: 2019, grapes: ["Tempranillo"], profile: {}, answers: { overall: 8, scale: 10 }, ratedAt: at }];
const beer = { beers: beerLog, questions: DEFAULT_CONFIG.questions, taste: null };
const wine = { wines: wineLog, questions: KINDS.wine.defaultQuestions, taste: null };
const schemaOf = (body) => Object.keys(body.generationConfig.responseSchema.properties)[0];
const oneBeer = { name: "Pale", brewery: "B", country: "", style: "Pale Ale", abv: 5, profile: {}, descriptors: [], photoIndex: 0, matchId: null, prediction: null };
const oneWine = { name: "Malbec", producer: "P", vintage: 2021, region: "Mendoza", country: "Argentina", grapes: ["Malbec"], color: "red", abv: 14, profile: {}, descriptors: [], photoIndex: 0, matchId: null, prediction: null };

// A fake Gemini that answers by schema: detection labels, beers, or wines. Records every body.
function fakeGemini(labels, { detectFails = false } = {}) {
  const bodies = [];
  const fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    bodies.push(body);
    const kind = schemaOf(body);
    if (kind === "photos") return detectFails ? busy() : reply({ photos: labels.map((drink, index) => ({ index, drink })) });
    if (kind === "beers") return reply({ beers: [oneBeer] });
    if (kind === "wines") return reply({ wines: [oneWine] });
    throw new Error("unexpected schema " + kind);
  };
  return { fetch, bodies };
}

test("routePhotos: both goes to both, neither goes to beer", () => {
  assert.deepEqual(routePhotos(["beer", "wine", "both", "neither"], 4), { beer: [0, 2, 3], wine: [1, 2] });
});

test("routePhotos: missing, unknown or short labels default to beer, so every photo goes somewhere", () => {
  assert.deepEqual(routePhotos(["wine"], 3), { beer: [1, 2], wine: [0] });
  assert.deepEqual(routePhotos(["x", 7], 2), { beer: [0, 1], wine: [] });
  assert.deepEqual(routePhotos([], 1), { beer: [0], wine: [] });
});

test("detectDrinks sends the thumbnails to the search model and maps labels by photo index", async () => {
  const g = fakeGemini(["wine", "beer"]);
  let url;
  globalThis.fetch = async (u, init) => { url = u; return g.fetch(u, init); };
  const labels = await detectDrinks({ thumbs: [img("t0"), img("t1")], settings });
  assert.deepEqual(labels, ["wine", "beer"]);
  assert.match(url, /models\/lite:/);
  assert.deepEqual(g.bodies[0].generationConfig.responseSchema, DETECT_SCHEMA);
  assert.deepEqual(g.bodies[0].contents[0].parts.filter((p) => p.inline_data).map((p) => p.inline_data.data), ["t0", "t1"]);
});

test("a mixed scan sends each photo only to its own drink's prompt, with only that drink's log", async () => {
  const g = fakeGemini(["beer", "wine"]);
  globalThis.fetch = g.fetch;
  const results = await analyzeScan({ images: [img("p0"), img("p1")], thumbs: [img("t0"), img("t1")], beer, wine, settings });
  const beerCall = g.bodies.find((b) => schemaOf(b) === "beers");
  const wineCall = g.bodies.find((b) => schemaOf(b) === "wines");
  assert.deepEqual(beerCall.generationConfig.responseSchema, RESPONSE_SCHEMA);
  assert.deepEqual(wineCall.generationConfig.responseSchema, WINE_RESPONSE_SCHEMA);
  const imgs = (b) => b.contents[0].parts.filter((p) => p.inline_data).map((p) => p.inline_data.data);
  assert.deepEqual(imgs(beerCall), ["p0"]);
  assert.deepEqual(imgs(wineCall), ["p1"]);
  const text = (b) => b.contents[0].parts.find((p) => p.text).text;
  assert.match(text(beerCall), /Hop Bomb/);
  assert.doesNotMatch(text(beerCall), /Rioja|Bodega/);
  assert.match(text(wineCall), /Rioja Reserva/);
  assert.doesNotMatch(text(wineCall), /Hop Bomb|Brew Co/);
  assert.deepEqual(results.map((r) => [r.kind, r.name, r.photoIndex]), [["beer", "Pale", 0], ["wine", "Malbec", 1]]);
});

test("a beer-only scan sends exactly the request analyzePhotos sends today", async () => {
  const g = fakeGemini(["beer"]);
  globalThis.fetch = g.fetch;
  await analyzeScan({ images: [img("p0")], thumbs: [img("t0")], beer, wine, settings });
  const viaScan = g.bodies.find((b) => schemaOf(b) === "beers");
  const direct = fakeGemini([]);
  globalThis.fetch = direct.fetch;
  await analyzePhotos({ images: [img("p0")], ...beer, settings });
  assert.deepEqual(viaScan, direct.bodies[0]);
  assert.equal(g.bodies.filter((b) => schemaOf(b) === "wines").length, 0);
});

test("when detection fails, the scan goes ahead as beer instead of erroring", async () => {
  const g = fakeGemini([], { detectFails: true });
  globalThis.fetch = g.fetch;
  const results = await analyzeScan({ images: [img("p0")], thumbs: [img("t0")], beer, wine, settings: { geminiKey: "K", model: "big" } });
  assert.deepEqual(results.map((r) => r.kind), ["beer"]);
});

test("a photo with both drinks goes to both prompts and both results point back at it", async () => {
  const g = fakeGemini(["neither", "both"]);
  globalThis.fetch = g.fetch;
  const results = await analyzeScan({ images: [img("p0"), img("p1")], thumbs: [img("t0"), img("t1")], beer, wine, settings });
  assert.deepEqual(results.map((r) => [r.kind, r.photoIndex]), [["beer", 0], ["wine", 1]]);
});

test("analyzeTypedDrink routes a typed pick by its kind, mapping maker and detail", async () => {
  const g = fakeGemini([]);
  globalThis.fetch = g.fetch;
  const [w] = await analyzeTypedDrink({ typed: { kind: "wine", name: "Malbec", maker: "Catena", country: "Argentina", detail: "Mendoza", vintage: 2021, abv: null }, beer, wine, settings });
  assert.equal(w.kind, "wine");
  assert.match(g.bodies[0].contents[0].parts[0].text, /typed this wine: Malbec · by Catena · 2021 · Mendoza · from Argentina/);
  const [b] = await analyzeTypedDrink({ typed: { kind: "beer", name: "Pale", maker: "B", country: "", detail: "Pale Ale", vintage: null, abv: 5 }, beer, wine, settings });
  assert.equal(b.kind, "beer");
  assert.match(g.bodies[1].contents[0].parts[0].text, /typed this beer: Pale · by B · Pale Ale · 5% ABV/);
});

// --- type-ahead: one call suggests beers and wines, each tagged ---

test("suggestDrinks asks the search model for beers and wines and normalizes them", async () => {
  let captured;
  globalThis.fetch = async (url, init) => {
    captured = { url, body: JSON.parse(init.body), signal: init.signal };
    return reply({ drinks: [
      { kind: "beer", name: " Guinness Draught ", maker: "Guinness", country: "Ireland", detail: "Stout", vintage: null, abv: 4.2 },
      { kind: "beer", name: "Guinness Draught", maker: "Guinness", country: "Ireland", detail: "Stout", vintage: null, abv: 4.2 },
      { kind: "wine", name: "Guinness Draught", maker: "Guinness", country: "Ireland", detail: "Odd", vintage: "2019", abv: "n/a" },
      { kind: "sake", name: "Dassai", maker: "Asahi", country: "Japan", detail: "", vintage: null, abv: 16 },
    ] });
  };
  const ctl = new AbortController();
  const out = await suggestDrinks({ query: "guin", settings, signal: ctl.signal });
  assert.match(captured.url, /models\/lite:generateContent/);
  assert.equal(captured.signal, ctl.signal);
  assert.match(captured.body.contents[0].parts[0].text, /guin/);
  assert.match(captured.body.contents[0].parts[0].text, /beers or wines/);
  assert.deepEqual(captured.body.generationConfig.responseSchema, SUGGEST_SCHEMA);
  assert.deepEqual(out, [
    { kind: "beer", name: "Guinness Draught", maker: "Guinness", country: "Ireland", detail: "Stout", vintage: null, abv: 4.2 },
    { kind: "wine", name: "Guinness Draught", maker: "Guinness", country: "Ireland", detail: "Odd", vintage: 2019, abv: null },
    { kind: "beer", name: "Dassai", maker: "Asahi", country: "Japan", detail: "", vintage: null, abv: 16 },
  ]);
});

test("suggestDrinks uses the main model when no search model is set", async () => {
  let url;
  globalThis.fetch = async (u) => { url = u; return reply({ drinks: [] }); };
  await suggestDrinks({ query: "abc", settings: { geminiKey: "K", model: "big" } });
  assert.match(url, /models\/big:generateContent/);
});

test("suggestDrinks falls back to the main model when the search model fails, then sticks with it", async () => {
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(url.match(/models\/([^:]+):/)[1]);
    if (url.includes("/lite3:")) return busy();
    return reply({ drinks: [{ kind: "wine", name: "X", maker: "Y", country: "", detail: "Z", vintage: null, abv: 13 }] });
  };
  const s = { geminiKey: "K", model: "big", searchModel: "lite3" };
  assert.equal((await suggestDrinks({ query: "abc", settings: s })).length, 1);
  assert.deepEqual(calls, ["lite3", "big"]);
  await suggestDrinks({ query: "abcd", settings: s });
  assert.deepEqual(calls, ["lite3", "big", "big"]);
});

test("suggestDrinks does not fall back on a cancelled request", async () => {
  const calls = [];
  globalThis.fetch = async (url) => { calls.push(url); const e = new Error("aborted"); e.name = "AbortError"; throw e; };
  await assert.rejects(suggestDrinks({ query: "abc", settings: { geminiKey: "K", model: "big", searchModel: "lite4" }, signal: new AbortController().signal }), { name: "AbortError" });
  assert.equal(calls.length, 1);
});
