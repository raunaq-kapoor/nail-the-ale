# Changelog

Every release, newest first. Versions are the stamp shown at the bottom of ⚙︎. Entries are appended automatically by `dev/release.sh`; edit freely to add detail.

## `2026.12.28-2` — 2026-12-28
- Wine: a second drink beside beer — detected per photo, its own log, taste and predictions; Beer/Wine filters on scan results and Data; Mood asks beer or wine

## `2026.12.28-1` — 2026-12-28
- Saves merge with a save made elsewhere instead of overwriting it (retry on conflict); an expired GitHub token says so instead of looking offline

## `2026.10.17-1` — 2026-10-17
- Load your log with just GitHub credentials (no Gemini key needed); Test connection now fills the list

## `2026.10.12-1` — 2026-10-12
- App icon: thin-line beer stein on cream; dedicated apple-touch-icon

## `2026.10.10-2` — 2026-10-10
- New beer-mug app icon; Your taste card is collapsible and starts collapsed

## `2026.10.10-1` — 2026-10-10
- Home tab: Record and Ask merge into one landing screen with two camera buttons over a drawn beer mug; tab bar is Home / Mood / Data

## `2026.10.09-1` — 2026-10-09
- 10-point score slider replaces the 4-level verdict; old 1–4 ratings are mapped on read (3/5/7/9) and kept in the data as legacyOverall

## `2026.09.30-1` — 2026-09-30
- Clearer first-run errors (empty key/token, bad Mistral key); Mood result shows styles you've had and respects likes/avoids; go-to-market doc; invite tweaks

## `2026.09.26-3` — 2026-09-26
- Mood: keep answered questions visible as a running list instead of replacing them

## `2026.09.26-2` — 2026-09-26
- Mood: skip the model call for the free-to-know opening question, drop the Let's go button

## `2026.09.26-1` — 2026-09-26
- Add Mood tab: adaptive quiz suggests a beer style + ABV range for how you feel right now

## `2026.09.21-15` — 2026-09-21
- Get started: three numbered steps with deep links, owner filled from the token; invite one-pager; roadmap

## (pre-release) — 2026-09-21
- Seams: storage/ (github) and brain/ (direct) behind documented contracts; session.js; no behaviour change

## (pre-release) — 2026-09-21
- Roadmap: BYO beta → hosted → paid; decisions on record

## `2026.09.21-14` — 2026-09-21
- Re-read the repo when the app returns to the foreground; README note on second devices

## `2026.09.21-13` — 2026-09-21
- (version bump only — the intended change shipped in -14)

## `2026.09.21-12` — 2026-09-21
- Backfill country for beers recorded before the field; brewery · country as one content-sized line on the card

## `2026.09.21-11` — 2026-09-21
- Mistral as automatic backup provider for photos, lookups and taste when Google's free tier is saturated; short Google chain when a backup exists

## `2026.09.21-10` — 2026-09-21
- Country of origin field (read, editable, shown, searchable, in the prompt); 'cheap' chip; choose-from-photos alongside the camera

## `2026.09.21-9` — 2026-09-21
- If the photo upload fails at the network level, retry once with a much smaller image

## `2026.09.21-8` — 2026-09-21
- Network failures hop through models; Last error records elapsed time, upload size, online state

## `2026.09.21-7` — 2026-09-21
- Retry network-level failures (Safari 'Load failed') before giving up; smaller photo upload; connection-specific message

## `2026.09.21-6` — 2026-09-21
- Tolerant answer parsing (thinking parts, prose, cut-off), 429 moves to next model, last-error line in Settings, honest copy when Google is at capacity

## `2026.09.21-5` — 2026-09-21
- QC: Test key isolates each model and treats a busy search model as a note; type-ahead explains missing keys; light-dark() fallback for older iOS

## `2026.09.21-4` — 2026-09-21
- Year question type; 'When did you first have it?' seeded, prefilled with the current year

## `2026.09.21-3` — 2026-09-21
- Retry busy Gemini answers with backoff, fall back through sibling Flash models, say which model answered

## `2026.09.21-2` — 2026-09-21
- Search falls back to the main model when the fast model is unavailable

## `2026.09.21-1` — 2026-09-21
- Type-to-add search (own log + Gemini suggestions → same card pipeline); UI polish: light-dark tokens, label tiles, cap placeholders, empty state, motion

## `2026.09.20-1` — 2026-09-20
- Network-first service worker, auto-reload on update, version stamp in Settings, release script

## (pre-release) — 2026-09-20
- Tab icons: pint glass, bottle-cap question, tally marks as inline SVG; camera glyph to match

## (pre-release) — 2026-09-20
- Phase 2: taste profile card (saved to taste.json, used as Ask prior), Data search, question reorder

## (pre-release) — 2026-09-20
- Open on Record; setup notice instead of forcing Settings before keys are in

## (pre-release) — 2026-09-20
- Test connection checks the repo's real permissions (404 means no access, not empty)

## (pre-release) — 2026-09-20
- Set timing expectation on the scan status line

## (pre-release) — 2026-09-20
- Default to gemini-3.6-flash (2.5 retired for new keys); Test key does a real generation

## (pre-release) — 2026-09-20
- Step 7-8: PWA manifest, icons, service worker, README

## (pre-release) — 2026-09-20
- Steps 4-6: three-tab UI, shared beer card, questions editor, thumbnails; dev mock

## (pre-release) — 2026-09-20
- Step 3: Gemini prompt, schema, response normalization, request wrapper (tested)

## (pre-release) — 2026-09-20
- Step 2: GitHub Contents API store with GET-then-PUT, cache fallback, photos

## (pre-release) — 2026-09-20
- Step 1: base64, settings, cache, ids (tested) and image resize
