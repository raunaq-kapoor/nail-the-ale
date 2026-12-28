// Everything that differs between the drinks, in one table. Beer's values are
// today's, unchanged; wine sits beside them and never shares data with beer:
// its own files, its own history, its own taste profile, its own predictions.

import { SCORES } from "./scale.js";
import { DEFAULT_CONFIG, newBeerId } from "./defaults.js";

export const WINE_COLORS = ["red", "white", "rosé", "sparkling", "dessert", "orange"];

const words = (obj) => Object.fromEntries(Object.entries(obj).map(([n, v]) => [n, v.word ?? v]));

export const KINDS = {
  beer: {
    id: "beer",
    label: "Beer",
    idPrefix: "b",
    file: "beers.json",
    tasteFile: "taste.json",
    cacheKey: "nta.beers",
    tasteCacheKey: "nta.taste",
    configKey: "questions",
    axes: ["bitterness", "sweetness", "maltiness", "hoppiness", "fruitiness", "roastiness", "sourness"],
    axisLabel: { bitterness: "bitter", sweetness: "sweet", maltiness: "malty", hoppiness: "hoppy", fruitiness: "fruity", roastiness: "roasty", sourness: "sour" },
    scoreWords: words(SCORES),
    defaultQuestions: DEFAULT_CONFIG.questions,
  },
  wine: {
    id: "wine",
    label: "Wine",
    idPrefix: "w",
    file: "wines.json",
    tasteFile: "wine-taste.json",
    cacheKey: "nta.wines",
    tasteCacheKey: "nta.wineTaste",
    configKey: "wineQuestions",
    axes: ["body", "tannin", "acidity", "sweetness", "fruit", "oak"],
    axisLabel: { body: "body", tannin: "tannic", acidity: "acidic", sweetness: "sweet", fruit: "fruity", oak: "oaky" },
    scoreWords: {
      1: "poured it out", 2: "wouldn't finish", 3: "not for me", 4: "fine", 5: "drinkable",
      6: "good", 7: "very good", 8: "excellent", 9: "seek it out", 10: "unforgettable",
    },
    defaultQuestions: [
      { id: "stood_out", label: "What stood out?", type: "chips",
        options: ["too dry", "too sweet", "too tannic", "too acidic", "too oaky", "smooth", "fruity", "complex", "great value", "overpriced"] },
      { id: "price", label: "Price paid", type: "text" },
      { id: "where", label: "Where", type: "text" },
      { id: "note", label: "Note", type: "text" },
    ],
  },
};

// A record without `kind` is beer: every beer saved before wine existed.
export const kindOf = (item) => (item?.kind === "wine" ? "wine" : "beer");

export function questionsFor(config, kind) {
  return config?.[KINDS[kind].configKey] ?? KINDS[kind].defaultQuestions;
}

export const newId = (kind, now = new Date()) => newBeerId(now, KINDS[kind].idPrefix);
