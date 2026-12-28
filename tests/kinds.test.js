import { test } from "node:test";
import assert from "node:assert/strict";
import { KINDS, kindOf, questionsFor, newId, WINE_COLORS } from "../kinds.js";

test("kindOf: a record without kind is beer; only kind 'wine' is wine", () => {
  assert.equal(kindOf({}), "beer");
  assert.equal(kindOf({ kind: "beer" }), "beer");
  assert.equal(kindOf({ kind: "wine" }), "wine");
  assert.equal(kindOf(null), "beer");
});

test("questionsFor: beer reads config.questions; wine reads wineQuestions or the wine defaults", () => {
  const q1 = { id: "a", label: "A", type: "text" };
  const q2 = { id: "b", label: "B", type: "text" };
  assert.deepEqual(questionsFor({ questions: [q1] }, "beer"), [q1]);
  assert.deepEqual(questionsFor({ questions: [q1] }, "wine"), KINDS.wine.defaultQuestions);
  assert.deepEqual(questionsFor({ questions: [q1], wineQuestions: [q2] }, "wine"), [q2]);
});

test("newId: w_ for wine, b_ for beer, date-prefixed", () => {
  const now = new Date("2026-12-28T10:00:00Z");
  assert.match(newId("wine", now), /^w_20261228_[a-z0-9]{4}$/);
  assert.match(newId("beer", now), /^b_20261228_[a-z0-9]{4}$/);
});

test("beer keeps its seven axes and score words; wine has its own", () => {
  assert.deepEqual(KINDS.beer.axes, ["bitterness", "sweetness", "maltiness", "hoppiness", "fruitiness", "roastiness", "sourness"]);
  assert.equal(KINDS.beer.scoreWords[10], "perfect pint");
  assert.deepEqual(KINDS.wine.axes, ["body", "tannin", "acidity", "sweetness", "fruit", "oak"]);
  assert.equal(KINDS.wine.scoreWords[1], "poured it out");
  assert.equal(KINDS.wine.scoreWords[10], "unforgettable");
  assert.deepEqual(WINE_COLORS, ["red", "white", "rosé", "sparkling", "dessert", "orange"]);
});

test("each drink has its own files and cache keys; beer keeps today's", () => {
  assert.equal(KINDS.beer.file, "beers.json");
  assert.equal(KINDS.beer.tasteFile, "taste.json");
  assert.equal(KINDS.beer.cacheKey, "nta.beers");
  assert.equal(KINDS.wine.file, "wines.json");
  assert.equal(KINDS.wine.tasteFile, "wine-taste.json");
  assert.equal(KINDS.wine.cacheKey, "nta.wines");
});

test("wine default questions include price and where as free text", () => {
  const ids = KINDS.wine.defaultQuestions.map((q) => q.id);
  assert.deepEqual(ids, ["stood_out", "price", "where", "note"]);
  assert.ok(KINDS.wine.defaultQuestions[0].options.includes("great value"));
  assert.equal(KINDS.wine.defaultQuestions.find((q) => q.id === "price").type, "text");
});
