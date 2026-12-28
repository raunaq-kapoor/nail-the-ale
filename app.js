import { settings, cache, configured, githubReady, loadAll, whoAmI, checkRepo, upsert, remove, upsertBeers, saveConfig, saveTasteFor, putPhoto, getPhoto, newBeerId, MOOD_FIRST_QUESTION, MOOD_DRINK_QUESTION } from "./store.js";
import { summarizeWineTaste } from "./wine.js";
import { suggestDrinks, summarizeTaste, countriesFor, moodStep, pingModel, pingMistral, listModels, lastModelUsed, isRated, MIN_RATED_FOR_PREDICTION, FALLBACK_MODELS } from "./ai.js";
import { analyzeScan, analyzeTypedDrink } from "./drinks.js";
import { KINDS, kindOf, questionsFor, newId } from "./kinds.js";
import { filterBeers, beersInStyle, winesInStyle } from "./search.js";
import { scoreOf, predictedScore, migrateAnswers } from "./scale.js";
import { resize } from "./image.js";
import { renderCard, readCard, capEl, thumbEl } from "./card.js";

export const APP_VERSION = "2026.12.28-2"; // stamped by dev/release.sh

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const state = {
  beers: [],
  wines: [], // never mixed with beers: own file, own taste, own predictions
  config: { questions: [] },
  taste: null, // { summary, likes, avoids, ratedCount, generatedAt }
  wineTaste: null,
  scans: { record: null, ask: null }, // { photos: [{full, thumb, url}], results }
  mood: { drink: null, history: [], question: MOOD_DRINK_QUESTION, result: null, error: null },
};

// --- boot ---

async function boot() {
  wireTabs();
  wireScans();
  wireDetail();
  wireSettings();
  wireData();
  wireMood();
  renderMood(false);
  for (const btn of $$('[data-action="open-settings"]')) btn.addEventListener("click", () => openSettings({ firstRun: true }));
  renderSetupState();
  if (githubReady()) await refresh();
  // Edits made on another device (or in the repo) show up when the app comes back to the foreground.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && githubReady() && Date.now() - lastRefresh > 20_000) refresh();
  });
}

// Before the keys are in, the tabs still show; the camera just points at ⚙︎.
function renderSetupState() {
  for (const n of $$(".setup-notice")) n.hidden = configured();
}

let lastRefresh = 0;
async function refresh() {
  lastRefresh = Date.now();
  try {
    const { beers, wines, config, taste, wineTaste, fromCache, tokenRejected } = await loadAll();
    Object.assign(state, { beers, wines, config, taste, wineTaste });
    pill(tokenRejected ? "token expired · ⚙︎" : fromCache ? "offline · cached" : "");
    if (tokenRejected) toast("GitHub token was rejected — it has probably expired; paste a new one in ⚙︎");
  } catch (e) {
    toast(`Couldn't load your log: ${e.message}`);
  }
  renderData();
  renderHomeState();
  backfillCountries();
}

// Beers recorded before the country field existed get one filled in, once per session, quietly.
let backfillTried = false;
async function backfillCountries() {
  if (backfillTried || !configured() || !state.beers.some((b) => !b.country)) return;
  backfillTried = true;
  try {
    const found = await countriesFor(state.beers, settings.get());
    const changed = state.beers.filter((b) => found[b.id]).map((b) => ({ ...b, country: found[b.id] }));
    if (!changed.length) return;
    state.beers = await upsertBeers(changed);
    renderData();
    toast(`Filled in the country for ${changed.length} beer${changed.length === 1 ? "" : "s"}`);
  } catch { /* best effort; the next open tries again */ }
}

// --- the two drinks: each has its own list, taste and questions ---

const listOf = (kind) => (kind === "wine" ? state.wines : state.beers);
const setList = (kind, items) => { if (kind === "wine") state.wines = items; else state.beers = items; };
const tasteOf = (kind) => (kind === "wine" ? state.wineTaste : state.taste);
const setTaste = (kind, t) => { if (kind === "wine") state.wineTaste = t; else state.taste = t; };
const hasWine = () => state.wines.length > 0;
const allItems = () => [...state.beers, ...state.wines];
const inputFor = (kind) => kind === "wine"
  ? { wines: state.wines, questions: questionsFor(state.config, "wine"), taste: state.wineTaste }
  : { beers: state.beers, questions: questionsFor(state.config, "beer"), taste: state.taste };
const scanInput = () => ({ beer: inputFor("beer"), wine: inputFor("wine"), settings: settings.get() });
const plural = (n, kind) => `${n} ${kind}${n === 1 ? "" : "s"}`;
// "2 beers", "1 wine", "2 beers and 1 wine"
const countText = (items) => ["beer", "wine"]
  .map((k) => [k, items.filter((x) => (x.kind ?? kindOf(x)) === k).length])
  .filter(([, n]) => n).map(([k, n]) => plural(n, k)).join(" and ");

// The grey line under a name, per drink.
function subLine(x) {
  if (x.maker !== undefined) return [x.detail, x.maker, x.country, x.vintage, x.abv != null ? `${x.abv}%` : null].filter(Boolean).join(" · "); // a suggestion
  if (kindOf(x) === "wine") return [x.vintage ?? "NV", x.region, x.producer, x.country].filter(Boolean).join(" · ");
  return [x.style, x.brewery, x.country, x.abv != null ? `${x.abv}%` : null].filter(Boolean).join(" · ");
}

// --- tabs ---

function wireTabs() {
  for (const btn of $$("[data-goto]")) btn.addEventListener("click", () => goto(btn.dataset.goto));
}

function goto(name) {
  for (const t of $$(".tab")) t.hidden = t.dataset.tab !== name;
  for (const b of $$("[data-goto]")) b.classList.toggle("active", b.dataset.goto === name);
  window.scrollTo(0, 0);
}

// --- scans: Record and Ask share everything up to the cards ---

function wireScans() {
  for (const input of $$("input[type=file][data-mode]")) {
    input.addEventListener("change", async () => {
      if (input.files.length) await startScan(input.dataset.mode, [...input.files]);
      input.value = "";
    });
  }
  for (const input of $$(".type-input")) wireTypeahead(input);
  for (const btn of $$("[data-type-for]")) btn.addEventListener("click", () => {
    const wrap = $("#tab-home .typeahead");
    const input = $(".type-input", wrap);
    input.dataset.mode = btn.dataset.typeFor;
    wrap.hidden = false;
    input.focus();
  });
  $('[data-scan="record"] [data-action="save-all"]').addEventListener("click", saveAll);
  for (const btn of $$('[data-action="discard"]')) btn.addEventListener("click", () => resetScan(btn.closest(".scan").dataset.scan));
  $('[data-scan="ask"] .cards').addEventListener("click", (e) => {
    const btn = e.target.closest('[data-action="add-to-log"]');
    if (btn) addToLog(btn.closest(".card"), btn);
  });
}

function scanParts(mode) {
  const root = $(`.scan[data-scan="${mode}"]`);
  return { root, strip: $(".photo-strip", root), status: $(".scan-status", root), cards: $(".cards", root), actions: $(".scan-actions", root) };
}

function resetScan(mode) {
  const p = scanParts(mode);
  for (const ph of state.scans[mode]?.photos ?? []) URL.revokeObjectURL(ph.url);
  state.scans[mode] = null;
  $(".kind-filter", p.root)?.remove();
  p.root.hidden = true;
  p.strip.replaceChildren();
  p.cards.replaceChildren();
  p.actions.hidden = true;
  renderScanning();
}

// Record and Ask share one screen now: while either has cards up, the mug and the
// two tiles get out of the way.
function renderScanning() {
  const scanning = $$(".scan").some((s) => !s.hidden);
  $("#tab-home").classList.toggle("scanning", scanning);
  if (!scanning) $("#tab-home .typeahead").hidden = true; // the revealed field closes with the cards
}

function requireSetup() {
  if (configured()) return true;
  toast("Add your keys in settings first");
  openSettings({ firstRun: true });
  return false;
}

function beginScan(mode, status) {
  for (const m of ["record", "ask"]) resetScan(m); // only ever one scan on screen
  const p = scanParts(mode);
  p.root.hidden = false;
  p.status.textContent = status;
  renderScanning();
  return p;
}


// Keep the last failure where the phone can show it (⚙︎ → bottom), since there's no console there.
const LAST_ERROR_KEY = "nta.lastError";
function failed(where, e, extra = {}) {
  try {
    cache.set(LAST_ERROR_KEY, { when: new Date().toISOString(), where, message: e.message, status: e.status ?? null, online: navigator.onLine, ...extra });
  } catch { /* storage full */ }
  const capacity = e.status === 503 || e.status === 429;
  if (capacity) return settings.get().mistralKey
    ? `Google's models are busy right now. Wait a minute and try again.`
    : `Google's models are all busy right now (tried ${FALLBACK_MODELS.length + 1}). Wait a minute, or add a Mistral key in settings as a backup.`;
  if (e.network) return e.message;
  return `${where}: ${e.message}`;
}

// Say so when Google's main model was busy and a sibling answered instead.
function noteFallback() {
  const used = lastModelUsed();
  if (used && used !== settings.get().model) toast(`${settings.get().model} was busy — used ${used}`);
}

const UPLOAD_SIZES = [[1024, 0.8], [640, 0.6]]; // normal, then a small retry if the upload itself fails

async function startScan(mode, files) {
  if (!requireSetup()) return;
  const p = beginScan(mode, "Preparing photos…");
  const photos = [];
  for (const f of files) {
    const thumb = await resize(f, 320, 0.7);
    const url = URL.createObjectURL(thumb.blob);
    photos.push({ file: f, full: null, thumb: thumb.base64, url });
    const img = document.createElement("img");
    img.src = url;
    p.strip.append(img);
  }
  for (const [i, [px, q]] of UPLOAD_SIZES.entries()) {
    for (const ph of photos) ph.full = (await resize(ph.file, px, q)).base64;
    const uploadKB = Math.round(photos.reduce((n, ph) => n + ph.full.length, 0) * 0.75 / 1024);
    p.status.textContent = i === 0
      ? "Reading labels… (10–30 s, longer if Google is busy)"
      : `Upload didn't get through — trying a smaller photo (${uploadKB} KB)…`;
    const t0 = Date.now();
    try {
      const results = await analyzeScan({
        images: photos.map((ph) => ({ base64: ph.full, mimeType: "image/jpeg" })),
        thumbs: photos.map((ph) => ({ base64: ph.thumb, mimeType: "image/jpeg" })),
        ...scanInput(),
      });
      noteFallback();
      await showResults(mode, results, photos, "No beer or wine found in that photo. Try a closer shot of the label.");
      return;
    } catch (e) {
      const last = i === UPLOAD_SIZES.length - 1;
      if (!e.network || last) {
        p.status.textContent = failed("Couldn't read the photo", e, { elapsedMs: Date.now() - t0, uploadKB, attempt: `${px}px` });
        return;
      }
    }
  }
}

// A typed suggestion goes through the same analysis as a photo, minus the photo.
async function startTyped(mode, typed) {
  if (!requireSetup()) return;
  const p = beginScan(mode, `Looking up ${typed.name}…`);
  try {
    const results = await analyzeTypedDrink({ typed, ...scanInput() });
    noteFallback();
    await showResults(mode, results, [], "Couldn't make sense of that one. Try adding the brewery or producer.");
  } catch (e) {
    p.status.textContent = failed("Couldn't look it up", e);
  }
}

// A beer or wine picked from your own log needs no AI at all.
async function startFromLog(mode, beer) {
  beginScan(mode, "");
  const kind = kindOf(beer);
  const result = kind === "wine"
    ? { kind, name: beer.name, producer: beer.producer, country: beer.country ?? "", vintage: beer.vintage ?? null, region: beer.region ?? "", grapes: beer.grapes ?? [], color: beer.color ?? "", abv: beer.abv, profile: beer.profile, descriptors: beer.descriptors ?? [], photoIndex: 0, matchId: beer.id, prediction: null }
    : { kind, name: beer.name, brewery: beer.brewery, country: beer.country ?? "", style: beer.style, abv: beer.abv, profile: beer.profile, descriptors: beer.descriptors ?? [], photoIndex: 0, matchId: beer.id, prediction: null };
  await showResults(mode, [result], [], "");
}

async function showResults(mode, results, photos, emptyText) {
  const p = scanParts(mode);
  state.scans[mode] = { photos, results };
  if (!results.length) {
    p.status.textContent = emptyText;
    return;
  }
  p.status.textContent = mode === "record"
    ? `${countText(results)} found. Rate what you've had, then save.`
    : `${countText(results)} found.`;
  for (const r of results) {
    const kind = r.kind ?? "beer";
    const matched = r.matchId ? listOf(kind).find((b) => b.id === r.matchId) ?? null : null;
    const thumb = photos.length
      ? (photos[r.photoIndex] ?? photos[0]).url
      : matched?.photo ? await getPhoto(matched.photo).catch(() => null) : null;
    const ratedCount = listOf(kind).filter(isRated).length;
    const card = renderCard(matched ?? r, { mode, matched, ratedCount, questions: questionsFor(state.config, kind), thumb });
    card._source = { result: r, matched };
    p.cards.append(card);
  }
  if (results.some((r) => r.kind === "wine") && results.some((r) => r.kind !== "wine")) p.cards.before(kindFilter(p.cards, results));
  p.actions.hidden = false;
}

// All / Beer / Wine over the cards of one scan, only when it found both. Hiding a card
// doesn't untick it: Save all still saves every ticked card.
function kindFilter(cards, results) {
  const n = (k) => results.filter((r) => (r.kind ?? "beer") === k).length;
  const bar = document.createElement("div");
  bar.className = "chips kind-filter";
  const show = (k) => {
    for (const c of $$(".card", cards)) c.hidden = k !== "all" && c.dataset.kind !== k;
    for (const b of bar.children) b.classList.toggle("on", b.dataset.kind === k);
  };
  for (const [k, label] of [["all", `All ${results.length}`], ["beer", `Beer ${n("beer")}`], ["wine", `Wine ${n("wine")}`]]) {
    bar.append(el("button", "chip", label, { type: "button" }));
    bar.lastChild.dataset.kind = k;
    bar.lastChild.addEventListener("click", () => show(k));
  }
  show("all");
  return bar;
}

// --- type-ahead: own log instantly, Gemini suggestions after a pause ---

const TYPE_MIN_LOCAL = 2;
const TYPE_MIN_REMOTE = 3;
const TYPE_DEBOUNCE_MS = 500;

function wireTypeahead(input) {
  const mode = () => input.dataset.mode; // set by whichever tile opened it
  const list = input.nextElementSibling;
  let timer = null;
  let ctl = null;
  let remote = { query: "", beers: null, pending: false, error: "" };

  const render = () => {
    const q = input.value.trim();
    const local = q.length >= TYPE_MIN_LOCAL ? filterBeers(allItems(), q).slice(0, 4) : [];
    const rows = [];
    if (local.length) {
      rows.push(section("In your log"));
      for (const b of local) rows.push(typeRow(b, b.photo, () => pick(() => startFromLog(mode(), b)), isRated(b) ? capEl(scoreOf(b.answers), { small: true, on: true }) : null));
    }
    if (q.length >= TYPE_MIN_REMOTE) {
      rows.push(section("Suggestions"));
      if (!configured()) rows.push(note("Add your keys in settings to search."));
      else if (remote.pending || remote.query !== q) rows.push(note("Searching…"));
      else if (remote.error) rows.push(note(remote.error));
      else if (!remote.beers?.length) rows.push(note("No matches. Try adding the brewery or producer."));
      else for (const b of remote.beers) rows.push(typeRow(b, null, () => pick(() => startTyped(mode(), b))));
    }
    list.replaceChildren(...rows);
    list.hidden = rows.length === 0;
  };

  const pick = (go) => {
    input.value = "";
    list.hidden = true;
    ctl?.abort();
    go();
  };

  const search = async (q) => {
    ctl?.abort();
    ctl = new AbortController();
    remote = { query: q, beers: null, pending: true, error: "" };
    render();
    try {
      const beers = await suggestDrinks({ query: q, settings: settings.get(), signal: ctl.signal });
      if (input.value.trim() !== q) return;
      remote = { query: q, beers, pending: false, error: "" };
    } catch (e) {
      if (e.name === "AbortError") return;
      remote = { query: q, beers: [], pending: false, error: `Search failed: ${e.message}` };
    }
    render();
  };

  input.addEventListener("input", () => {
    const q = input.value.trim();
    clearTimeout(timer);
    render();
    if (q.length < TYPE_MIN_REMOTE) { ctl?.abort(); return; }
    if (!configured()) return;
    timer = setTimeout(() => search(q), TYPE_DEBOUNCE_MS);
  });
  input.addEventListener("focus", render);
  input.addEventListener("keydown", (e) => { if (e.key === "Escape") { input.value = ""; list.hidden = true; } });
}

const section = (text) => { const li = document.createElement("li"); li.className = "type-section"; li.textContent = text; return li; };
const note = (text) => { const li = document.createElement("li"); li.className = "type-note"; li.textContent = text; return li; };

function typeRow(b, photoPath, onPick, end = null) {
  const li = document.createElement("li");
  li.className = "type-row";
  li.tabIndex = 0;
  const thumb = thumbEl(null, b.name, "");
  if (photoPath) getPhoto(photoPath).then((url) => { if (url) thumb.replaceWith(thumbEl(url, b.name, "row-thumb")); }).catch(() => {});
  const main = document.createElement("div");
  main.className = "type-row-main";
  main.innerHTML = `<div class="type-row-name"></div><div class="type-row-sub"></div>`;
  $(".type-row-name", main).textContent = b.name;
  $(".type-row-sub", main).textContent = subLine(b);
  li.append(thumb, main);
  if (hasWine() || b.kind === "wine") li.append(el("span", "badge kind-tag", KINDS[b.kind ?? kindOf(b)].label));
  if (end) li.append(end);
  li.addEventListener("click", onPick);
  li.addEventListener("keydown", (e) => { if (e.key === "Enter") onPick(); });
  return li;
}

// --- building records: a beer keeps exactly its old shape; a wine carries kind ---

function newItemFrom(result) {
  if (result.kind === "wine") return {
    id: newId("wine"), kind: "wine",
    name: result.name, producer: result.producer, country: result.country ?? "", vintage: result.vintage ?? null, region: result.region ?? "",
    grapes: result.grapes ?? [], color: result.color ?? "", abv: result.abv,
    profile: result.profile, descriptors: result.descriptors,
    photo: null,
    prediction: result.prediction,
    answers: {},
    addedAt: new Date().toISOString(),
    ratedAt: null,
  };
  return {
    id: newBeerId(),
    name: result.name, brewery: result.brewery, country: result.country ?? "", style: result.style, abv: result.abv,
    profile: result.profile, descriptors: result.descriptors,
    photo: null,
    prediction: result.prediction,
    answers: {},
    addedAt: new Date().toISOString(),
    ratedAt: null,
  };
}

function withEdits(base, edits) {
  const rated = Number.isInteger(edits.answers.overall);
  const legacy = migrateAnswers(base.answers ?? {}).legacyOverall; // the retired 1–4 verdict, kept in the data for good
  const identity = kindOf(base) === "wine"
    ? { name: edits.name, producer: edits.producer, country: edits.country, vintage: edits.vintage, region: edits.region, color: edits.color, grapes: edits.grapes, abv: edits.abv }
    : { name: edits.name, brewery: edits.brewery, country: edits.country, style: edits.style, abv: edits.abv };
  return {
    ...base,
    ...identity,
    answers: legacy == null ? edits.answers : { ...edits.answers, legacyOverall: legacy },
    ratedAt: rated ? base.ratedAt ?? new Date().toISOString() : null,
  };
}

async function attachPhoto(beer, scan, result) {
  if (beer.photo || !scan?.photos?.length) return beer;
  const ph = scan.photos[result.photoIndex] ?? scan.photos[0];
  return { ...beer, photo: await putPhoto(beer.id, ph.thumb) };
}

// --- Record: save all ticked cards ---

async function saveAll() {
  const scan = state.scans.record;
  const p = scanParts("record");
  const picked = $$(".card", p.cards)
    .map((card) => ({ card, edits: readCard(card) }))
    .filter(({ edits }) => edits.include);
  if (!picked.length) return toast("Nothing ticked to save");

  const btn = $('[data-action="save-all"]', p.actions);
  btn.disabled = true;
  try {
    // One write per drink, beer first. A drink's cards leave the screen as soon as its
    // write lands, so if the next one fails, tapping Save all again can't save them twice.
    const saved = [];
    let i = 0;
    for (const kind of ["beer", "wine"]) {
      const mine = picked.filter(({ card }) => card.dataset.kind === kind);
      if (!mine.length) continue;
      const items = [];
      for (const { card, edits } of mine) {
        p.status.textContent = `Saving ${++i} of ${picked.length}…`;
        const { result, matched } = card._source;
        items.push(await attachPhoto(withEdits(matched ?? newItemFrom(result), edits), scan, result));
      }
      setList(kind, await upsert(kind, items));
      for (const { card } of mine) card.remove();
      // Only one drink can be left now: drop the filter so a remaining card is never hidden.
      $(".kind-filter", p.root)?.remove();
      for (const c of $$(".card", p.cards)) c.hidden = false;
      saved.push(...items);
    }
    toast(`Saved ${countText(saved)}`);
    resetScan("record");
    renderData();
    renderHomeState();
    goto("data");
  } catch (e) {
    p.status.textContent = failed("Couldn't save", e);
  } finally {
    btn.disabled = false;
  }
}

// --- Ask: add one card to the log, unrated ---

async function addToLog(card, btn) {
  const { result } = card._source;
  btn.disabled = true;
  btn.textContent = "Adding…";
  try {
    const item = await attachPhoto(newItemFrom(result), state.scans.ask, result);
    setList(kindOf(item), await upsert(kindOf(item), [item]));
    btn.textContent = "Added ✓";
    renderData();
  } catch (e) {
    btn.disabled = false;
    btn.textContent = "Add to log";
    toast(failed("Couldn't add", e));
  }
}

// --- Data tab ---

const SEARCH_FROM = 5; // the box only earns its space once the list is long enough
const FILTER_KEY = "nta.dataFilter";
// All / Beer / Wine — only shown once a wine exists; before that the tab is exactly the beer log.
const dataFilter = () => (hasWine() ? cache.get(FILTER_KEY) ?? "all" : "beer");

function wireData() {
  $(".search").addEventListener("input", renderData);
  for (const b of $$(".data-filter .chip")) b.addEventListener("click", () => { cache.set(FILTER_KEY, b.dataset.kind); renderData(); });
  for (const card of $$(".taste")) {
    $('[data-action="build-taste"]', card).addEventListener("click", () => buildTaste(card.dataset.kind));
    $(".taste-toggle", card).addEventListener("click", (e) => {
      const collapsed = card.classList.toggle("collapsed");
      e.currentTarget.setAttribute("aria-expanded", String(!collapsed));
    });
  }
}

function renderData() {
  const list = $(".beer-list");
  const filter = dataFilter();
  const pool = filter === "all" ? allItems() : listOf(filter);
  const rated = pool.filter(isRated).length;
  const unrated = pool.length - rated;
  const bar = $(".data-filter");
  bar.hidden = !hasWine();
  for (const b of bar.children) b.classList.toggle("on", b.dataset.kind === filter);
  const search = $(".search");
  search.hidden = allItems().length < SEARCH_FROM;
  search.placeholder = hasWine() ? "Search your log" : "Search your beers";
  const shown = filterBeers(pool, search.hidden ? "" : search.value);
  $(".data-summary").textContent = pool.length
    ? shown.length !== pool.length
      ? `${shown.length} of ${pool.length} match`
      : `${rated} rated${unrated ? ` · ${unrated} to rate` : ""}`
    : "";
  $("#tab-data .empty").hidden = allItems().length > 0;

  const sorted = [...shown].sort((a, b) =>
    (isRated(a) - isRated(b)) || (b.addedAt ?? "").localeCompare(a.addedAt ?? ""));
  list.replaceChildren(...sorted.map(rowFor));
  for (const kind of ["beer", "wine"]) renderTaste(kind, filter);
}

// --- taste profile cards: one per drink, each built from that drink's ratings only ---

function renderTaste(kind, filter) {
  const card = $(`.taste[data-kind="${kind}"]`);
  const btn = $('[data-action="build-taste"]', card);
  const items = listOf(kind);
  const rated = items.filter(isRated).length;
  const t = tasteOf(kind);
  const left = MIN_RATED_FOR_PREDICTION - rated;
  const noun = kind === "wine" ? "wine" : "beer";
  card.hidden = items.length === 0 || (filter !== "all" && filter !== kind);
  $(".taste-toggle .q-label", card).textContent = kind === "wine" ? "Your wine taste" : hasWine() ? "Your beer taste" : "Your taste";
  $(".taste-summary", card).textContent = t?.summary ?? "";
  $(".taste-chips", card).replaceChildren(
    ...(t?.likes ?? []).map((x) => chipEl("like", x)),
    ...(t?.avoids ?? []).map((x) => chipEl("avoid", x)),
  );
  if (left > 0) {
    btn.hidden = true;
    $(".taste-meta", card).textContent = `Rate ${left} more ${noun}${left === 1 ? "" : "s"} to build your ${hasWine() ? `${noun} ` : ""}taste profile · ${rated} of ${MIN_RATED_FOR_PREDICTION}`;
    return;
  }
  btn.hidden = false;
  const fresh = t ? rated - (t.ratedCount ?? 0) : 0;
  btn.textContent = !t ? "Build taste profile" : fresh > 0 ? `Update · ${fresh} new rating${fresh === 1 ? "" : "s"}` : "Update";
  $(".taste-meta", card).textContent = t
    ? `From ${t.ratedCount} rating${t.ratedCount === 1 ? "" : "s"} · ${new Date(t.generatedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`
    : `One look at your ${rated} ratings. Takes a few seconds.`;
}

function chipEl(kind, text) {
  const c = document.createElement("span");
  c.className = `tchip ${kind}`;
  c.textContent = (kind === "like" ? "+ " : "− ") + text;
  return c;
}

async function buildTaste(kind) {
  const card = $(`.taste[data-kind="${kind}"]`);
  const btn = $('[data-action="build-taste"]', card);
  btn.disabled = true;
  $(".taste-meta", card).textContent = "Thinking…";
  try {
    const questions = questionsFor(state.config, kind);
    const t = kind === "wine"
      ? await summarizeWineTaste({ wines: state.wines, questions, settings: settings.get() })
      : await summarizeTaste({ beers: state.beers, questions, settings: settings.get() });
    noteFallback();
    const taste = { ...t, ratedCount: listOf(kind).filter(isRated).length, generatedAt: new Date().toISOString() };
    await saveTasteFor(kind, taste);
    setTaste(kind, taste);
    toast("Taste profile saved");
  } catch (e) {
    toast(failed("Couldn't build the taste profile", e));
  } finally {
    btn.disabled = false;
    renderTaste(kind, dataFilter());
  }
}

function rowFor(beer) {
  const li = document.createElement("li");
  li.className = `row${isRated(beer) ? "" : " unrated"}`;
  let img = thumbEl(null, beer.name, "row-thumb");
  if (beer.photo) getPhoto(beer.photo).then((url) => { if (url) { const el = thumbEl(url, beer.name, "row-thumb"); img.replaceWith(el); img = el; } }).catch(() => {});
  const main = document.createElement("div");
  main.className = "row-main";
  main.innerHTML = `<div class="row-name"></div><div class="row-sub"></div>`;
  $(".row-name", main).textContent = beer.name;
  const yearQ = state.config.questions.find((q) => q.type === "year" && beer.answers?.[q.id]);
  $(".row-sub", main).textContent = kindOf(beer) === "wine"
    ? subLine(beer)
    : [beer.style, beer.brewery, beer.country, yearQ && String(beer.answers[yearQ.id])].filter(Boolean).join(" · ");
  const end = document.createElement("div");
  end.className = "row-end";
  if (!isRated(beer)) {
    end.innerHTML = `<span class="badge">Rate</span>`;
  } else {
    if (beer.prediction) end.append(capEl(predictedScore(beer.prediction), { small: true }), "→");
    end.append(capEl(scoreOf(beer.answers), { small: true, on: true }));
  }
  li.append(img, main, end);
  li.addEventListener("click", () => openDetail(beer));
  return li;
}

function renderHomeState() {
  const line = $("#tab-home .home-state");
  const logged = state.beers.length;
  const rated = state.beers.filter(isRated).length;
  const left = MIN_RATED_FOR_PREDICTION - rated;
  line.hidden = allItems().length === 0;
  if (!hasWine()) {
    line.textContent = left > 0
      ? `Rate ${left} more beer${left === 1 ? "" : "s"} to unlock predictions · ${rated} of ${MIN_RATED_FOR_PREDICTION} rated`
      : `${logged} logged · ${rated} rated`;
    return;
  }
  // Two drinks, two separate unlocks.
  line.textContent = ["beer", "wine"].map((k) => {
    const r = listOf(k).filter(isRated).length;
    const l = MIN_RATED_FOR_PREDICTION - r;
    return `${KINDS[k].label}: ${l > 0 ? `rate ${l} more to unlock` : `${r} rated`}`;
  }).join(" · ");
}

// --- Mood tab: an adaptive quiz, one AI call per question ---

function wireMood() {
  $(".mood").addEventListener("click", (e) => {
    if (e.target.closest('[data-action="mood-restart"]')) restartMood();
    else if (e.target.closest('[data-action="mood-retry"]')) retryMood();
    else if (e.target.matches(".q.active .chip")) answerMood(e.target.textContent);
  });
}

function moodBtn(action, text) {
  const btn = document.createElement("button");
  btn.className = "primary";
  btn.dataset.action = action;
  btn.textContent = text;
  return btn;
}

function restartMood() {
  state.mood = { drink: null, history: [], question: MOOD_DRINK_QUESTION, result: null, error: null };
  renderMood(false);
}

async function retryMood() {
  renderMood(true);
  await stepMood();
}

// The two opening questions are free (defaults.js): which drink, then energy. Every
// answer after that costs one model call. The drink isn't part of the mood history.
async function answerMood(answer) {
  if (state.mood.drink == null) {
    state.mood.drink = answer.toLowerCase(); // beer | wine | either
    state.mood.question = MOOD_FIRST_QUESTION;
    renderMood(false);
    return;
  }
  if (!requireSetup()) return;
  state.mood.history.push({ question: state.mood.question.text, answer });
  state.mood.question = null;
  renderMood(true);
  await stepMood();
}

async function stepMood() {
  try {
    const step = await moodStep({ history: state.mood.history, drink: state.mood.drink, taste: state.taste, wineTaste: state.wineTaste, settings: settings.get() });
    noteFallback();
    state.mood.error = null;
    if (step.done) state.mood.result = step.result;
    else state.mood.question = step.question;
  } catch (e) {
    state.mood.error = failed("Couldn't get a mood match", e);
  }
  renderMood(false);
}

// Answered questions stay on screen as a running transcript; only the current
// question (or the loading/error/result state below it) changes.
function renderMood(loading) {
  const box = $(".mood");
  const m = state.mood;
  const drinkLabel = { beer: "Beer", wine: "Wine", either: "Either" }[m.drink];
  const nodes = [...(m.drink ? [{ question: MOOD_DRINK_QUESTION.text, answer: drinkLabel }] : []), ...m.history].map(moodHistoryRow);
  if (loading) {
    nodes.push(el("p", "scan-status", "Thinking…"));
  } else if (m.error) {
    nodes.push(el("p", "scan-status", m.error), moodBtn("mood-retry", "Try again"));
  } else if (m.result) {
    const r = m.result;
    const card = document.createElement("div");
    card.className = "taste mood-result";
    const drink = r.drink === "wine" ? "wine" : "beer";
    card.append(
      el("p", "taste-summary", `${m.drink === "either" ? `${KINDS[drink].label}: ` : ""}${r.style} · ${r.abvMin}–${r.abvMax}% ABV`),
      el("p", "taste-meta", r.notes),
      el("p", "taste-meta", `Pairs with ${r.pairing.replace(/^pairs with /i, "")}`),
    );
    const had = drink === "wine" ? winesInStyle(state.wines, r.style) : beersInStyle(state.beers, r.style);
    if (had.length) card.append(el("p", "taste-meta", `You've had: ${had.map((b) => `${b.name} ${scoreOf(b.answers)}/10`).join(" · ")}`));
    nodes.push(card, moodBtn("mood-restart", "Start over"));
  } else if (m.question) {
    nodes.push(moodQuestionRow(m.question));
  }
  box.replaceChildren(...nodes);
}

// A settled answer: the question label with only the picked option shown, filled
// in and non-interactive (a <span>, not a <button>, so it can't be re-tapped).
function moodHistoryRow(h) {
  const wrap = document.createElement("div");
  wrap.className = "q";
  wrap.append(el("span", "q-label", h.question));
  const chips = document.createElement("div");
  chips.className = "chips";
  chips.append(el("span", "chip on", h.answer));
  wrap.append(chips);
  return wrap;
}

// The open question: every option is still a tappable chip.
function moodQuestionRow(q) {
  const wrap = document.createElement("div");
  wrap.className = "q active";
  wrap.append(el("span", "q-label", q.text));
  const chips = document.createElement("div");
  chips.className = "chips";
  chips.append(...q.options.map((opt) => el("button", "chip", opt, { type: "button" })));
  wrap.append(chips);
  return wrap;
}

function el(tag, className, text, attrs = {}) {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  for (const [k, v] of Object.entries(attrs)) node[k] = v;
  return node;
}

// --- Beer detail overlay ---

function wireDetail() {
  $('[data-action="close-detail"]').addEventListener("click", closeDetail);
  $('[data-action="save-detail"]').addEventListener("click", saveDetail);
  $('[data-action="delete-detail"]').addEventListener("click", deleteDetail);
}

async function openDetail(beer) {
  const ov = $("#detail");
  const cards = $(".cards", ov);
  cards.replaceChildren();
  const kind = kindOf(beer);
  $(".overlay-bar h2", ov).textContent = KINDS[kind].label;
  const del = $('[data-action="delete-detail"]');
  del.textContent = `Delete this ${kind}`;
  del.dataset.armed = "";
  ov.hidden = false;
  const thumb = beer.photo ? await getPhoto(beer.photo).catch(() => null) : null;
  const card = renderCard(beer, { mode: "detail", questions: questionsFor(state.config, kind), thumb });
  card._beer = beer;
  cards.append(card);
}

function closeDetail() {
  $("#detail").hidden = true;
}

async function saveDetail() {
  const card = $("#detail .card");
  if (!card) return;
  const btn = $('[data-action="save-detail"]');
  btn.disabled = true;
  try {
    const kind = kindOf(card._beer);
    setList(kind, await upsert(kind, [withEdits(card._beer, readCard(card))]));
    toast("Saved");
    closeDetail();
    renderData();
    renderHomeState();
  } catch (e) {
    toast(`Couldn't save: ${e.message}`);
  } finally {
    btn.disabled = false;
  }
}

// Two taps to delete — no browser confirm() dialogs.
async function deleteDetail() {
  const card = $("#detail .card");
  const btn = $('[data-action="delete-detail"]');
  if (!card) return;
  if (!btn.dataset.armed) {
    btn.dataset.armed = "1";
    btn.textContent = "Tap again to delete";
    return;
  }
  btn.disabled = true;
  try {
    const kind = kindOf(card._beer);
    setList(kind, await remove(kind, card._beer.id));
    toast("Deleted");
    closeDetail();
    renderData();
    renderHomeState();
  } catch (e) {
    toast(`Couldn't delete: ${e.message}`);
  } finally {
    btn.disabled = false;
  }
}

// --- Settings overlay ---

function wireSettings() {
  $("#open-settings").addEventListener("click", () => openSettings({ firstRun: false }));
  $('[data-action="close-settings"]').addEventListener("click", () => { $("#settings").hidden = true; });
  $('[data-action="test-gemini"]').addEventListener("click", testGemini);
  $('[data-action="test-mistral"]').addEventListener("click", testMistral);
  // Paste a token → the owner fills itself in.
  $('#settings input[name="ghToken"]').addEventListener("change", fillOwner);
  $('[data-action="test-github"]').addEventListener("click", testGitHub);
  $('[data-action="save-settings"]').addEventListener("click", saveSettings);
  for (const b of $$(".questions-kind .chip")) b.addEventListener("click", () => editQuestionsFor(b.dataset.kind));
  $('[data-action="add-question"]').addEventListener("click", () => {
    const list = $(".question-list");
    list.append(questionEditor({ id: "q_" + Math.random().toString(36).slice(2, 6), label: "", type: "chips", options: [] }));
    list.lastElementChild.querySelector("input").focus();
  });
}

function openSettings({ firstRun }) {
  const ov = $("#settings");
  const s = settings.get();
  for (const input of $$("input[name]", ov)) input.value = s[input.name] ?? "";
  $(".settings-intro", ov).hidden = !firstRun;
  for (const r of $$(".test-result", ov)) { r.textContent = ""; r.className = "test-result"; }
  questionDrafts = { beer: questionsFor(state.config, "beer"), wine: questionsFor(state.config, "wine") };
  editingQuestions = "beer";
  showQuestions();
  const last = cache.get(LAST_ERROR_KEY);
  $(".version", ov).textContent = `Nail the Ale ${APP_VERSION}`;
  $(".last-error", ov).textContent = last
    ? [
        `Last error · ${new Date(last.when).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}`,
        last.where, last.message,
        last.elapsedMs != null && `after ${(last.elapsedMs / 1000).toFixed(1)} s`,
        last.uploadKB != null && `${last.uploadKB} KB sent${last.attempt ? ` (${last.attempt})` : ""}`,
        last.online === false && "offline",
      ].filter(Boolean).join(" · ")
    : "";
  ov.hidden = false;
}

function readSettingsForm() {
  return Object.fromEntries($$("#settings input[name]").map((i) => [i.name, i.value.trim()]));
}

function showResult(which, ok, text) {
  const r = $(`.test-result[data-for="${which}"]`);
  r.textContent = text;
  r.className = `test-result ${ok ? "ok" : "err"}`;
}

async function testGemini() {
  const form = readSettingsForm();
  if (!form.geminiKey) return showResult("gemini", false, "Paste your key first — the key link is in the text above.");
  showResult("gemini", true, "Checking…");
  // The main model must work. The search model is optional: if it's busy or
  // gone, search falls back to the main model, so that's a note, not a failure.
  const outcome = async (model) => {
    try { await pingModel({ geminiKey: form.geminiKey, model }); return null; }
    catch (e) { return e.message; }
  };
  const mainErr = await outcome(form.model);
  if (mainErr) {
    let hint = "";
    try {
      const flash = (await listModels({ geminiKey: form.geminiKey })).filter((m) => /flash/.test(m) && !/(image|tts|live|audio|omni)/.test(m));
      if (flash.length) hint = ` Models this key can see: ${flash.slice(-6).join(", ")}.`;
    } catch { /* key itself is bad; the first error says so */ }
    showResult("gemini", false, `Didn't work: ${mainErr}${hint}`);
    return;
  }
  const searchErr = form.searchModel && form.searchModel !== form.model ? await outcome(form.searchModel) : null;
  showResult("gemini", true, searchErr
    ? `Works · ${form.model} answered. Search model ${form.searchModel} didn't (${searchErr.replace(/^Gemini /, "")}) — search will use ${form.model} instead.`
    : `Works · ${form.model}${form.searchModel && form.searchModel !== form.model ? ` and ${form.searchModel}` : ""} answered`);
}

async function testMistral() {
  const form = readSettingsForm();
  if (!form.mistralKey) return showResult("mistral", false, "No key entered — that's fine, it's optional.");
  showResult("mistral", true, "Checking…");
  try {
    const { ok, models } = await pingMistral({ mistralKey: form.mistralKey, mistralModel: form.mistralModel });
    const vision = models.filter((m) => /pixtral|medium|small|large/.test(m) && !/embed|ocr|moderation|code/.test(m));
    showResult("mistral", ok, ok
      ? `Works · ${form.mistralModel} is available`
      : `Key works, but "${form.mistralModel}" isn't listed. Try: ${vision.slice(0, 6).join(", ")}`);
  } catch (e) {
    showResult("mistral", false, `Didn't work: ${e.message}`);
  }
}

async function fillOwner({ quiet = true } = {}) {
  const form = readSettingsForm();
  if (!form.ghToken || form.ghOwner) return;
  try { $('#settings input[name="ghOwner"]').value = await whoAmI(form.ghToken); } catch (e) { if (!quiet) throw e; /* Test connection will say */ }
}

async function testGitHub() {
  if (!readSettingsForm().ghToken) return showResult("github", false, "Paste your token first — the token link is in the text above.");
  showResult("github", true, "Checking…");
  try {
    await fillOwner({ quiet: false });
    settings.set(readSettingsForm());
    const { canWrite } = await checkRepo();
    if (!canWrite) throw new Error("Token can see the repo but can't write — set Contents to Read and write");
    await refresh();
    const { beers } = state;
    showResult("github", true, `Connected · write access OK · ${beers.length} beer${beers.length === 1 ? "" : "s"} in the log`);
  } catch (e) {
    showResult("github", false, `Didn't work: ${e.message}`);
  }
}

// The editor shows one drink's list at a time; switching keeps the other list's edits
// in a draft, and Save writes only the lists that changed.
let questionDrafts = { beer: [], wine: [] };
let editingQuestions = "beer";

function showQuestions() {
  for (const b of $$(".questions-kind .chip")) b.classList.toggle("on", b.dataset.kind === editingQuestions);
  $(".question-list").replaceChildren(...questionDrafts[editingQuestions].map(questionEditor));
}

function editQuestionsFor(kind) {
  questionDrafts[editingQuestions] = readQuestions();
  editingQuestions = kind;
  showQuestions();
}

async function saveSettings() {
  settings.set(readSettingsForm());
  questionDrafts[editingQuestions] = readQuestions();
  const next = { ...state.config };
  for (const kind of ["beer", "wine"]) {
    if (JSON.stringify(questionDrafts[kind]) !== JSON.stringify(questionsFor(state.config, kind))) next[KINDS[kind].configKey] = questionDrafts[kind];
  }
  const changed = JSON.stringify(next) !== JSON.stringify(state.config);
  $("#settings").hidden = true;
  renderSetupState();
  if (changed) {
    try {
      await saveConfig(next);
      state.config = next;
      toast("Questions saved");
    } catch (e) {
      toast(`Couldn't save questions: ${e.message}`);
    }
  }
  if (githubReady()) await refresh();
}

// --- questions editor ---

const TYPES = { chips: "Pick many", choice: "Pick one", text: "Free text", year: "Year" };

function questionEditor(q) {
  const li = document.createElement("li");
  li.className = "qe";
  li.dataset.id = q.id;
  li.innerHTML = `
    <div class="qe-row">
      <label>Question <input type="text" name="label" placeholder="e.g. What stood out?"></label>
      <label>Type <select name="type">${Object.entries(TYPES).map(([v, t]) => `<option value="${v}">${t}</option>`).join("")}</select></label>
    </div>
    <label class="qe-options">Options, comma-separated <input type="text" name="options" placeholder="too bitter, too sweet, just right"></label>
    <div class="qe-actions">
      <button type="button" class="ghost" data-action="move-up" aria-label="Move up">▲</button>
      <button type="button" class="ghost" data-action="move-down" aria-label="Move down">▼</button>
      <button type="button" class="danger" data-action="remove-question">Remove</button>
    </div>`;
  $('[name="label"]', li).value = q.label ?? "";
  $('[name="type"]', li).value = q.type ?? "chips";
  $('[name="options"]', li).value = (q.options ?? []).join(", ");
  const syncOptions = () => { $(".qe-options", li).hidden = ["text", "year"].includes($('[name="type"]', li).value); };
  $('[name="type"]', li).addEventListener("change", syncOptions);
  syncOptions();
  $('[data-action="remove-question"]', li).addEventListener("click", () => li.remove());
  $('[data-action="move-up"]', li).addEventListener("click", () => li.previousElementSibling?.before(li));
  $('[data-action="move-down"]', li).addEventListener("click", () => li.nextElementSibling?.after(li));
  return li;
}

function readQuestions() {
  return $$(".question-list .qe")
    .map((li) => {
      const type = $('[name="type"]', li).value;
      const q = { id: li.dataset.id, label: $('[name="label"]', li).value.trim(), type };
      if (!["text", "year"].includes(type)) q.options = $('[name="options"]', li).value.split(",").map((s) => s.trim()).filter(Boolean);
      return q;
    })
    .filter((q) => q.label);
}

// --- small UI helpers ---

function pill(text) {
  const p = $("#status-pill");
  p.textContent = text;
  p.hidden = !text;
}

let toastTimer;
function toast(text) {
  const t = $("#toast");
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2800);
}

if (new URLSearchParams(location.search).has("mock")) {
  await import("./dev/mock.js");
} else if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
  // A new version took over: load it once, right now.
  let reloading = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (reloading) return;
    reloading = true;
    location.reload();
  });
}
boot();
