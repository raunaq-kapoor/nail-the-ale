# Decision log

Every choice that shaped the app, big and small, with the reason — so nobody has to re-derive it. Newest at the bottom. Big architectural ones are also summarised in `roadmap.md`.

| # | Date | Decision | Why |
|---|---|---|---|
| 1 | 2026-09-20 | Standalone PWA, not a Claude Artifact / Claude Project | Ownership of code and data; no platform tie; a clear path to multi-user. |
| 2 | 2026-09-20 | No backend; GitHub private repo *is* the database | $0, never pauses (Supabase free tier pauses after 7 idle days), every save is a commit, trivially exportable. |
| 3 | 2026-09-20 | Gemini Flash called directly from the browser with the user's key | Only free vision API with strict JSON-schema output; CORS verified from the Pages origin. |
| 4 | 2026-09-20 | Keys live in the phone's localStorage, never synced | A browser-only app has nowhere safe to keep them. Cost: one paste per device. |
| 5 | 2026-09-20 | Predictions are prompting, not ML | The rated history (≤80 beers) rides along with every scan; works from 3 ratings; nothing to train or host. |
| 6 | 2026-09-20 | Fixed 4-level verdict (👎😐👍❤️) + configurable extra questions | One stable target for predictions; everything else editable from the phone so the question set can be iterated in use. |
| 7 | 2026-09-20 | No build step, no framework | 4 screens, one user; GitHub Pages serves ES modules; nothing to rot. |
| 8 | 2026-09-20 | Writes are GET-then-PUT (fresh sha every time) | Editing `beers.json` on the Mac must never cause a conflict on the phone. |
| 9 | 2026-09-20 | Three tabs: Record / Ask / Data; one shared beer card | Two photo-driven jobs and one ledger; the card is the same component with different affordances. |
| 10 | 2026-09-20 | Predictions hidden on Record cards | Showing a prediction right before you rate would bias the rating. Stored silently for predicted → actual. |
| 11 | 2026-09-20 | Prediction gate at 3 rated beers | Below that the model would be guessing; the UI counts up to it. |
| 12 | 2026-09-20 | Bottle caps as the verdict control; label-style cards; pilsner/stout palette | One signature element; everything else quiet. |
| 13 | 2026-09-20 | Service worker: network-first with 2.5 s timeout, reload on `controllerchange`, version stamp in ⚙︎ | Stale-while-revalidate left the resident iOS app on old versions indefinitely. See lessons. |
| 14 | 2026-09-21 | Default model `gemini-3.6-flash`; model id is a setting with a real "Test key" | 2.5-flash was retired for new keys on first real use; ids change, so they must be editable and tested by a real generation. |
| 15 | 2026-09-21 | "Test connection" checks the repo's permissions, not a file read | GitHub answers 404 for a private repo the token can't see — indistinguishable from "empty". |
| 16 | 2026-09-21 | App opens on Record with a setup notice, never forces Settings | Landing on a form was the wrong first impression. |
| 17 | 2026-09-21 | Taste profile: one call, saved to `taste.json`, fed back into Ask as a prior | Cheap; persists across opens; the model gets a distilled view alongside raw history. |
| 18 | 2026-09-21 | Type-to-add search: own log instantly, Gemini suggestions after 500 ms debounce (3+ chars); selection runs the photo pipeline | No free beer-product API exists; the model *is* the search. The fast model gets exactly one try, then the main model. |
| 19 | 2026-09-21 | `light-dark()` tokens with a plain-light floor under `@supports` | One source of truth for both themes; older iOS (< 17.5) must not render unstyled. |
| 20 | 2026-09-21 | Retry 503 with backoff; walk sibling Flash models; 429 moves on immediately; network failures also hop | Google's free tier saturates per model at peak; 429 is per-model quota; Safari reports an early server close as "Load failed". |
| 21 | 2026-09-21 | Tolerant answer parsing: skip thinking parts, extract the JSON, name cut-offs | Gemini 3.x can return thought parts; a cryptic parse error helps nobody. |
| 22 | 2026-09-21 | Photo upload at 1024 px / q0.8, with a 640 px retry on network failure | Plenty for a label; keeps uploads small on weak links. |
| 23 | 2026-09-21 | "Last error" line in ⚙︎ with elapsed time, bytes sent, online state | The phone has no console; this line is how bugs get reported. It's what proved the 83-second all-models-busy failure. |
| 24 | 2026-09-21 | "When did you first have it?" is a **Year** dropdown, not a date | Nobody remembers the day; year is the useful signal. Defaults to this year; keeps the stored year on re-rating. |
| 25 | 2026-09-21 | Country of origin is a first-class field, backfilled once for older beers | Wanted alongside style and ABV; one text call fills the gaps quietly on open. |
| 26 | 2026-09-21 | Mistral as automatic backup (photos, lookups, taste); Google gets a short chain when a backup exists | Measured: all five Flash models 503 at once at 12:27 PM. Mistral's Experiment plan is free and browser-callable. |
| 27 | 2026-09-21 | Re-read the repo when the app returns to the foreground (≥20 s apart) | Beers, questions, taste are shared through the repo across devices; the phone only read at launch. |
| 28 | 2026-09-21 | Seams: `storage/` and `brain/` behind documented contracts; `session.js` | Hosting later (login + DB + photo storage + proxied key) becomes a two-file swap. No behaviour change. |
| 29 | 2026-09-21 | Beta = bring-your-own repo + key with a guided Get-started; hosted and paid are Phases B/C | Validate weekly use before adding accounts, billing, or a server. See `roadmap.md`. |
| 30 | 2026-09-26 | Mood tab: an adaptive 3-5 question quiz, one Gemini call per question, capped by the prompt rather than client logic | Fewer questions when the mood is obvious, more when it isn't; the min/max is enforced in the prompt text itself so the client stays a dumb loop. |
| 31 | 2026-09-26 | Mood's opening question is a fixed constant (`defaults.js`), shown instantly with no "Let's go" button | It never depends on an answer that doesn't exist yet, so a model call (and the wait, and the extra tap) bought nothing. |
| 32 | 2026-09-30 | Mood result shows "You've had" from the local log (style-family match, no model call); likes/avoids go into the Mood prompt | The log already knows which styles you've rated, so looking it up is free and exact; telling the model the avoids stops it recommending what you'd bounce off. |
| 33 | 2026-10-09 | The rating is a 1–10 score (a wedge slider with a bottle-cap handle), replacing the 4-level verdict and the four caps. Supersedes #6 and #12. | Four levels couldn't separate a very good beer from a perfect one, which is the distinction the predictions most need. The cap survives as the handle, so the app keeps its one signature element. |
| 34 | 2026-10-09 | New rows carry `answers.scale = 10`; rows without it are read as the old 1–4 and mapped on read (👎3 😐5 👍7 ❤️9). A legacy row is rewritten only on that beer's next save, keeping the original as `answers.legacyOverall`. | A raw `3` means *liked* on the old scale and *poor* on the new one, so the data needs a marker, not a guess. No bulk rewrite of `beers.json` (a write can fail offline, and a lazy migration is reversible). `legacyOverall` keeps the original 1–4 in the data permanently; only the UI and the AI dropped the old scale. |
| 35 | 2026-10-10 | Record and Ask merge into one **Home** tab: two buttons over a drawn beer mug; tab bar goes 4 → 3 (Home / Mood / Data) | They were the same screen with a different `data-mode`. One landing screen answers "what do I want to do?" in a single tap and frees a tab. Supersedes #9's tab list. |
| 36 | 2026-10-10 | A button tap opens the camera immediately; *photos* and *type it* live under each button, not in one shared row | A tap carries its intent (log vs. predict); a shared photos/type row would have to ask "did you drink this or are you about to?" after the fact. Per-tile scoping reuses the existing `data-mode`, so no new logic. |
| 37 | 2026-10-10 | The mug is inline SVG line art, not a photo; the two buttons are deliberately unequal (I had this gets the ink border + offset rule, Will I like this? a quiet one) | Drawn art themes with `light-dark()`, is crisp at any size, adds no network request and works offline in a network-first PWA. The asymmetry encodes which action is habitual. The old radial amber glow on the tiles was dropped: the mug is the amber now. |
| 38 | 2026-10-17 | Showing your log needs only the GitHub credentials (`githubReady()`); `configured()` (GitHub + Gemini key) still gates scanning, search and Mood. Test connection also fills the list. | A fresh install with a token but no Gemini key showed a blank Data tab and no error, because one `configured()` gate covered both reading and AI. Reading the repo needs no model, so the gate now matches what each feature actually needs. |
| 39 | 2026-12-28 | `beers.json` writes are read-merge-write against the sha that was read, retried up to 3× on a 409; a 401 on load still shows the cached log but says the token expired instead of "offline". Refines #8. | The old GET-then-PUT read the file twice, so a save landing in between (another device, or the country backfill on open) was silently overwritten or failed with a bare 409. Fine-grained tokens expire, and an expired one looked exactly like being offline until a save failed. |

## Open questions

- AI keys in the private data repo (`settings.json`) so only the GitHub token is per-device — fine for one person, not for a service. Not done; revisit if second-device friction matters.
- Which questions actually help prediction — look at predicted → actual in Data after ~20 ratings.
