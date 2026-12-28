// Dev only: `index.html?mock=1` swaps GitHub and Gemini for in-memory fakes so the
// whole UI can be exercised without keys. Never loaded in normal use.

import { fakeGitHub } from "../tests/helpers.js";
import { settings, utf8ToBase64 } from "../store.js";

settings.set({ geminiKey: "mock", model: "mock-flash", searchModel: "mock-lite", mistralKey: "mock", mistralModel: "mock-pixtral", ghOwner: "mock", ghRepo: "mock-data", ghToken: "mock" });
// localStorage.setItem("nta.mockGeminiDown", "1") makes every Google model answer 503, to exercise the Mistral path.
const geminiDown = () => localStorage.getItem("nta.mockGeminiDown") === "1";

const gh = fakeGitHub();
// sessionStorage "nta.mockSeed" = JSON array of beers → pre-populates the fake repo (for testing on-open behaviour).
const seed = sessionStorage.getItem("nta.mockSeed");
if (seed) gh.files.set("beers.json", { content: utf8ToBase64(JSON.stringify({ beers: JSON.parse(seed) })), sha: "seed" });
// sessionStorage "nta.mockSeedWines" = JSON array of wines → pre-populates wines.json the same way.
const wineSeed = sessionStorage.getItem("nta.mockSeedWines");
if (wineSeed) gh.files.set("wines.json", { content: utf8ToBase64(JSON.stringify({ wines: JSON.parse(wineSeed) })), sha: "seed-w" });
let scans = 0;
// localStorage "nta.mockDrink" = beer | wine | both (default both): what the drink detection answers for every photo.
const mockDrink = () => localStorage.getItem("nta.mockDrink") ?? "both";
const geminiWines = () => [
  { name: `Rioja Reserva ${scans}`, producer: "Bodega Mock", vintage: 2019, region: "Rioja", country: "Spain", grapes: ["Tempranillo"], color: "red", abv: 14,
    profile: { body: 4, tannin: 4, acidity: 3, sweetness: 1, fruit: 3, oak: 4 }, descriptors: ["cherry", "vanilla", "leather"], photoIndex: 0, matchId: null,
    prediction: { verdict: 8, confidence: 0.7, reason: "You rated two Tempranillos highly." } },
];

const geminiBeers = () => {
  const n = ++scans;
  return [
    { name: `Hazy Little Thing ${n}`, brewery: "Sierra Nevada", country: "USA", style: "Hazy IPA", abv: 6.7,
      profile: { bitterness: 3, sweetness: 2, maltiness: 2, hoppiness: 5, fruitiness: 4, roastiness: 1, sourness: 1 },
      descriptors: ["juicy", "citrus", "soft"], photoIndex: 0, matchId: null,
      prediction: { verdict: 9, confidence: 0.8, reason: "You loved two other hazy IPAs with big aroma." } },
    { name: `Guinness Draught ${n}`, brewery: "Guinness", country: "Ireland", style: "Irish Dry Stout", abv: 4.2,
      profile: { bitterness: 3, sweetness: 1, maltiness: 4, hoppiness: 1, fruitiness: 1, roastiness: 5, sourness: 1 },
      descriptors: ["roasty", "creamy", "coffee"], photoIndex: 0, matchId: null,
      prediction: { verdict: 4, confidence: 0.6, reason: "You said stouts were 'too heavy'." } },
  ];
};

const realFetch = globalThis.fetch.bind(globalThis);
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.startsWith("https://api.github.com/")) return gh.fetch(u, init);
  if (u.includes("api.mistral.ai/v1/models")) return Response.json({ data: [{ id: "mock-pixtral" }, { id: "pixtral-large-latest" }] });
  if (u.includes("api.mistral.ai/v1/chat/completions")) {
    await new Promise((r) => setTimeout(r, 500));
    const text = JSON.parse(init.body).messages[0].content.find((p) => p.type === "text").text;
    const payload = /"summary"/.test(text)
      ? { summary: "Mistral says: hoppy and fruity is your lane.", likes: ["hoppy"], avoids: ["roasty"] }
      : /"photos"/.test(text) ? { photos: [{ index: 0, drink: mockDrink() }] }
      : /"wines"/.test(text) ? { wines: [{ ...geminiWines()[0], name: "Mistral-read Wine" }] }
      : { beers: [{ ...geminiBeers()[0], name: "Mistral-read Beer", descriptors: ["via mistral"] }] };
    return Response.json({ choices: [{ message: { role: "assistant", content: JSON.stringify(payload) }, finish_reason: "stop" }] });
  }
  if (u.includes("generativelanguage.googleapis.com")) {
    if (u.includes("/models?")) return Response.json({ models: [{ name: "models/mock-flash" }, { name: "models/gemini-3.6-flash" }] });
    if (u.includes("/models/mock-lite:") || (geminiDown() && u.includes(":generateContent"))) return Response.json({ error: { message: "high demand" } }, { status: 503 });
    await new Promise((r) => setTimeout(r, 600));
    const body = JSON.parse(init.body);
    const schema = body.generationConfig?.responseSchema?.properties ?? {};
    const text = body.contents[0].parts.find((p) => p.text)?.text ?? "";
    let payload;
    if (schema.photos) {
      const n = body.contents[0].parts.filter((p) => p.inline_data).length;
      payload = { photos: Array.from({ length: n }, (_, index) => ({ index, drink: mockDrink() })) };
    } else if (schema.wines) {
      const typed = text.match(/they typed this wine: ([^·.]+)/);
      payload = { wines: typed ? [{ ...geminiWines()[0], name: typed[1].trim() }] : geminiWines() };
    } else if (schema.drinks) {
      const q = (text.match(/typed: "([^"]*)"/) ?? [])[1] ?? "";
      payload = { drinks: [
        { kind: "beer", name: `${q} Pale Ale`, maker: "Mock Brewing", country: "USA", detail: "Pale Ale", vintage: null, abv: 5.4 },
        { kind: "wine", name: `${q} Malbec`, maker: "Bodega Mock", country: "Argentina", detail: "Mendoza", vintage: 2021, abv: 14 },
        { kind: "beer", name: `${q} Stout`, maker: "Mock Brewing", country: "Ireland", detail: "Stout", vintage: null, abv: 6.1 },
      ] };
    } else if (schema.countries) {
      const ids = [...text.matchAll(/^(b_[\w]+) \|/gm)].map((m) => m[1]);
      payload = { countries: ids.map((id) => ({ id, country: "Belgium" })) };
    } else if (schema.summary && /wine history/.test(text)) {
      payload = { summary: "You go for structured reds with real tannin and steer clear of sweet whites.", likes: ["tempranillo", "nebbiolo", "high acidity"], avoids: ["sweet", "heavy oak"] };
    } else if (schema.summary) {
      payload = { summary: "You go for hop-forward, fruity beers and bounce off anything roasty or heavy. Lagers bore you.", likes: ["hoppy", "citrusy", "under 7%"], avoids: ["roasty", "heavy", "plain lager"] };
    } else if (schema.done) {
      // Mock quiz: always ask while the prompt insists on it, otherwise give the final answer straight away.
      const mustAskMore = /do not set done to true yet/i.test(text);
      const answered = (text.match(/So far they've answered:\n([\s\S]*?)\n\n/) ?? [, ""])[1].split("\n").filter(Boolean).length;
      const questions = [
        { text: "Sweet, bitter, or somewhere between?", options: ["Sweet", "Bitter", "Balanced", "Sour"] },
        { text: "Light and easy, or something bold?", options: ["Light & easy", "Something bold", "Sip slowly", "Doesn't matter"] },
      ];
      payload = mustAskMore
        ? { done: false, question: questions[answered % questions.length], result: null }
        : /wine recommendation|beer or a wine/i.test(text)
          ? { done: true, question: null, result: { drink: "wine", style: "Rioja Tempranillo", abvMin: 13, abvMax: 14.5, notes: "Ripe cherry, soft tannin, a little vanilla.", pairing: "Lamb chops" } }
          : { done: true, question: null, result: { style: "Hazy IPA", abvMin: 5.5, abvMax: 7, notes: "Juicy, soft, and easy to drink.", pairing: "Spicy tacos" } };
    } else if (/they typed this beer: (.+?)\./.test(text)) {
      const typedName = text.match(/they typed this beer: ([^·.]+)/)[1].trim();
      payload = { beers: [{ ...geminiBeers()[0], name: typedName, brewery: "Mock Brewing", style: "Pale Ale", abv: 5.4 }] };
    } else {
      payload = { beers: geminiBeers() };
    }
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }] });
  }
  return realFetch(url, init);
};
