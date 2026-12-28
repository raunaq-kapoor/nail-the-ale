// The storage contract. Any implementation under storage/ provides these and the
// rest of the app never knows which one is active.
//
//   whoAmI(token)          → login string          onboarding: fills the owner from the token
//   checkRepo()            → { canWrite }          can this device write? (Settings "Test connection")
//   loadAll()              → { beers, wines, config, taste, wineTaste, fromCache, tokenRejected }
//                            beers: Beer[]  wines: Wine[]  config: { questions, wineQuestions? }
//                            taste / wineTaste: Taste | null — one per drink, never mixed
//                            fromCache: true when the store was unreachable and a cached copy was used
//                            tokenRejected: true when that was because the credentials were refused (expired token)
//   upsert(kind, items[])  → the full list of that drink after the write (insert by id, replace by id)
//   remove(kind, id)       → the full list of that drink
//   saveTasteFor(kind, t)  → void
//   upsertBeers / deleteBeer / saveTaste: the same for kind "beer"
//   saveConfig(config)     → void
//   saveTaste(taste)       → void
//   putPhoto(id, base64)   → path   (a durable pointer stored on the beer as `photo`)
//   getPhoto(path)         → data-URL string | null
//
// Beer = { id, name, brewery, country, style, abv, profile, descriptors, photo, prediction, answers, addedAt, ratedAt }
// Wine = { id, kind: "wine", name, producer, vintage, region, country, grapes, color, abv, profile, descriptors, photo, prediction, answers, addedAt, ratedAt }
// Writes must be safe against edits made elsewhere (GitHub: read-merge-write against the sha
// that was read, retried on a conflict, so a concurrent save is merged rather than overwritten).
// Errors are thrown; the UI turns them into status text.
export {};
