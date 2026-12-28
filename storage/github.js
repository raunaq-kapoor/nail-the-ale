// Storage implementation: a private GitHub repo via the Contents API.
// beers.json · config.json · taste.json · photos/<id>.jpg — every save is a commit.
// Implements the contract in ./interface.js.

import { settings, cache } from "../session.js";
import { utf8ToBase64, base64ToUtf8 } from "../encoding.js";
import { DEFAULT_CONFIG } from "../defaults.js";
import { KINDS } from "../kinds.js";

const BEERS_KEY = KINDS.beer.cacheKey;
const CONFIG_KEY = "nta.config";
const TASTE_KEY = KINDS.beer.tasteCacheKey;

function ghUrl(path) {
  const { ghOwner, ghRepo } = settings.get();
  return `https://api.github.com/repos/${ghOwner}/${ghRepo}/contents/${path}`;
}

function ghHeaders() {
  return {
    Authorization: `Bearer ${settings.get().ghToken}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
}

// Fine-grained tokens expire, so a 401 is a normal event, not a mystery.
function ghError(status, doing) {
  const e = new Error(status === 401
    ? "GitHub token was rejected (401) — it has probably expired; paste a new one in ⚙︎"
    : `GitHub ${status} ${doing}`);
  e.status = status;
  return e;
}

// {base64, sha} or null when the file doesn't exist. no-store: GitHub marks
// responses cacheable for 60s, which would hand us a stale sha after a write.
async function ghRead(path) {
  const res = await fetch(ghUrl(path), { headers: ghHeaders(), cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) throw ghError(res.status, `reading ${path}`);
  const { content, sha } = await res.json();
  return { base64: content, sha };
}

// sha: the version this write replaces (null for a new file). GitHub refuses the
// write if the file has changed since — 409, or 422 when it didn't exist yet.
async function ghPut(path, base64, message, sha) {
  const res = await fetch(ghUrl(path), {
    method: "PUT",
    headers: { ...ghHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify({ message, content: base64, ...(sha && { sha }) }),
  });
  if (!res.ok) throw ghError(res.status, `writing ${path}`);
}

// Whole-file replace (config, taste, photos): GET for the current sha, then PUT.
async function ghWrite(path, base64, message) {
  const existing = await ghRead(path);
  await ghPut(path, base64, message, existing?.sha);
}

// Onboarding: the owner is whoever the token belongs to, so nobody has to type it.
export async function whoAmI(token) {
  const res = await fetch("https://api.github.com/user", { headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" }, cache: "no-store" });
  if (res.status === 401) throw new Error("GitHub token was rejected (401) — paste it again");
  if (!res.ok) throw new Error(`GitHub ${res.status}`);
  return (await res.json()).login;
}

// "Test connection": GitHub answers 404 for a private repo the token can't see,
// so a plain file read can't tell "empty" from "no access". The repo endpoint
// can, and it reports the token's real permissions.
export async function checkRepo() {
  const { ghOwner, ghRepo } = settings.get();
  const res = await fetch(`https://api.github.com/repos/${ghOwner}/${ghRepo}`, { headers: ghHeaders(), cache: "no-store" });
  if (res.status === 401) throw new Error("GitHub token was rejected (401) — paste it again");
  if (res.status === 404) throw new Error(`Token can't see ${ghOwner}/${ghRepo} — check the owner/repo and that the token's repository access includes it`);
  if (!res.ok) throw new Error(`GitHub ${res.status}`);
  const { permissions = {} } = await res.json();
  return { canWrite: Boolean(permissions.push) };
}

const readJson = async (path) => {
  const f = await ghRead(path);
  return f ? JSON.parse(base64ToUtf8(f.base64)) : null;
};
const writeJson = (path, value, message) =>
  ghWrite(path, utf8ToBase64(JSON.stringify(value, null, 2)), message);

export async function loadAll() {
  try {
    const [beersDoc, winesDoc, config, taste, wineTaste] = await Promise.all(
      [KINDS.beer.file, KINDS.wine.file, "config.json", KINDS.beer.tasteFile, KINDS.wine.tasteFile].map(readJson));
    const beers = beersDoc?.beers ?? [];
    const wines = winesDoc?.wines ?? [];
    cache.set(BEERS_KEY, beers);
    cache.set(KINDS.wine.cacheKey, wines);
    cache.set(CONFIG_KEY, config ?? DEFAULT_CONFIG);
    cache.set(TASTE_KEY, taste);
    cache.set(KINDS.wine.tasteCacheKey, wineTaste);
    return { beers, wines, config: config ?? DEFAULT_CONFIG, taste, wineTaste, fromCache: false, tokenRejected: false };
  } catch (e) {
    const beers = cache.get(BEERS_KEY);
    if (beers === null) throw e;
    return {
      beers, wines: cache.get(KINDS.wine.cacheKey) ?? [],
      config: cache.get(CONFIG_KEY) ?? DEFAULT_CONFIG,
      taste: cache.get(TASTE_KEY), wineTaste: cache.get(KINDS.wine.tasteCacheKey),
      fromCache: true, tokenRejected: e.status === 401,
    };
  }
}

export async function saveTasteFor(kind, taste) {
  const k = KINDS[kind];
  await writeJson(k.tasteFile, taste, kind === "beer" ? "Update taste profile" : `Update ${kind} taste profile`);
  cache.set(k.tasteCacheKey, taste);
}
export const saveTaste = (taste) => saveTasteFor("beer", taste);

// Read-merge-write on one drink's list (beers.json { beers } / wines.json { wines })
// against the version that was read, so a save made elsewhere in between (another
// device, the Mac, the country backfill) is merged in on a retry instead of overwritten.
const CONFLICT_RETRIES = 3;
const listKey = (kind) => (kind === "wine" ? "wines" : "beers");
async function updateList(kind, change, message) {
  const { file, cacheKey } = KINDS[kind];
  for (let attempt = 0; ; attempt++) {
    const f = await ghRead(file);
    const items = change(f ? JSON.parse(base64ToUtf8(f.base64))[listKey(kind)] ?? [] : []);
    try {
      await ghPut(file, utf8ToBase64(JSON.stringify({ [listKey(kind)]: items }, null, 2)), message, f?.sha);
      cache.set(cacheKey, items);
      return items;
    } catch (e) {
      const conflict = e.status === 409 || (e.status === 422 && !f);
      if (!conflict || attempt >= CONFLICT_RETRIES - 1) throw e;
    }
  }
}

export function upsert(kind, changed) {
  return updateList(kind, (items) => {
    for (const b of changed) {
      const i = items.findIndex((x) => x.id === b.id);
      if (i >= 0) items[i] = b;
      else items.push(b);
    }
    return items;
  }, `Save ${changed.map((b) => b.name).join(", ")}`);
}

export const remove = (kind, id) => updateList(kind, (items) => items.filter((b) => b.id !== id), `Delete ${id}`);

// Beer shorthands: what the app called before wine existed.
export const upsertBeers = (changed) => upsert("beer", changed);
export const deleteBeer = (id) => remove("beer", id);

export async function saveConfig(config) {
  await writeJson("config.json", config, "Update questions");
  cache.set(CONFIG_KEY, config);
}

// Thumbnails: memory first, then localStorage best-effort (quota is small on iOS).
const photoMemo = new Map();

export async function putPhoto(id, base64) {
  const path = `photos/${id}.jpg`;
  await ghWrite(path, base64, `Photo ${id}`);
  photoMemo.set(path, base64);
  return path;
}

export async function getPhoto(path) {
  const key = "nta.photo." + path;
  let b64 = photoMemo.get(path) ?? cache.get(key);
  if (!b64) {
    const f = await ghRead(path);
    if (!f) return null;
    b64 = f.base64.replace(/\s/g, "");
    photoMemo.set(path, b64);
    try { cache.set(key, b64); } catch { /* quota full: memory only */ }
  }
  return "data:image/jpeg;base64," + b64;
}
