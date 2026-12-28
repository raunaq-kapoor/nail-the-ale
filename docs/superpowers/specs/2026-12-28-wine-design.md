# Wine in Nail the Ale — design

Written 2026-12-28. Status: draft for approval.

## Intent

Wine becomes a second drink inside the same app, as part of growing it into a larger product (see `docs/roadmap.md`). You photograph a bottle the same way you photograph a beer, rate it, and once you've rated a few wines the app predicts whether you'll like the next one. It does not become a separate wine app.

## Goals

- One app, one log. Each scan works out by itself whether it shows a beer or a wine (approach A, chosen 2026-12-28).
- **Beer and wine learning stay completely separate.** Wine predictions, wine taste profiles and wine matching only ever see wine data; the same goes for beer. This holds by construction: a prompt for one drink never contains the other drink's history.
- A **Beer / Wine** filter wherever a list is shown: the Data table and scan results.
- Keep it simple: reuse the existing card, score slider, questions editor, storage and AI connection layers.

## Non-goals (v1)

- Photographing a restaurant wine list and ranking the bottles on it (the strongest follow-up; see "Later").
- Cellar or inventory tracking, drink-by windows, prices pulled from shops, social features.
- Any change to how beer predictions work.

## Anti-goals: it's a failure even if it works when…

- beer predictions get worse, slower, or change wording because wine exists;
- a wine rating moves a beer prediction (or the other way round);
- existing beer data has to be migrated or rewritten.

## Constraints

- Static PWA, no build step, GitHub repo as the database, Gemini free tier first with Mistral as backup (decisions #1–5, #26).
- `beers.json` must not change shape, and stays under GitHub's 1 MB read limit for longer if wine lives in its own file.
- Every new module goes into the `SHELL` list in `sw.js`.

## Approaches considered

- **A. One log; each scan detects beer or wine itself (chosen).** One home screen, a Beer / Wine / All filter, separate learning per drink. Costs one small extra model call per photo scan, to tell the two apart.
- **B. A Beer / Wine switch at the top.** Each side has its own log and home screen. Simpler, but you must remember to flip it before every photo. Rejected by the user.
- **C. Merge both into one generic drink model and one prompt.** Fewest files, but one prompt would carry both histories, which is exactly the mixing the user ruled out.

## Design

### 1. One file defines each drink: `kinds.js`

Everything that differs between beer and wine lives in one table, keyed `beer` / `wine`:

| | beer (today's values, moved here unchanged) | wine |
|---|---|---|
| data file | `beers.json` | `wines.json` |
| taste file | `taste.json` | `wine-taste.json` |
| id prefix | `b_` | `w_` |
| maker field | brewery | producer |
| extra fields | style | vintage (year or null for non-vintage), region, grapes (list), color (red / white / rosé / sparkling / dessert / orange) |
| flavour axes (1–5) | bitterness, sweetness, maltiness, hoppiness, fruitiness, roastiness, sourness | body, tannin, acidity, sweetness, fruit, oak |
| score words 1–10 | today's ("drain pour" … "perfect pint") | "poured it out", "wouldn't finish", "not for me", "fine", "drinkable", "good", "very good", "excellent", "seek it out", "unforgettable" |
| default questions | today's | "What stood out?" (chips: too dry, too sweet, too tannic, too acidic, too oaky, smooth, fruity, complex, great value, overpriced), "Price paid" (text), "Where" (text: shop or restaurant), "Note" (text) |

The 1–10 scale, the "good from 6" line and the "3 ratings to unlock predictions" gate are shared, but they are **counted per drink**: you need 3 rated wines to unlock wine predictions, however many beers you've rated.

Price is a question, not a new field. That reuses the questions editor and costs no new code.

### 2. Data: wine sits next to beer, never inside it

- New files `wines.json`, `wine-taste.json`. `config.json` gains `wineQuestions` next to `questions` (beer). If `wineQuestions` is missing, the wine defaults apply.
- Existing beer files, record shapes and ids stay exactly as they are. No migration.
- Wine record: `{ id, kind: "wine", name, producer, vintage, region, country, grapes, color, abv, profile, descriptors, photo, prediction, answers, addedAt, ratedAt }`. Beer records stay without `kind`; a missing `kind` means beer.
- Photos keep the one folder `photos/<id>.jpg`. The `w_` prefix prevents collisions.
- Storage functions take the drink as their first argument (for example `upsert(kind, items)`). The read-merge-write and retry logic shipped today applies to `wines.json` too. `loadAll` returns both lists and both taste profiles.
- **Vintages:** a 2019 and a 2021 of the same wine are separate records. The model is told to match only when name, producer *and* vintage agree. (Calling them the same product would let one year's rating stand in for another.)

### 3. Scanning: work out the drink first, then use only that drink's data

1. **Tell them apart:** one small call on the fast search model with a 512 px copy of the photo(s): "for each photo: beer, wine, both, or neither". If the fast model is busy, it falls back the way search already does.
2. **Read and predict:** run each drink's prompt with **only its own** log, history, taste profile and questions. Beer gets the current prompt, byte-for-byte unchanged. Wine gets a parallel prompt written from the same template. When one photo set holds both drinks, the two calls run in parallel and the results are merged.
3. A photo that turns out to be neither keeps today's "No beers found" message, reworded to "No beer or wine found".

Typed search: the suggestions call returns real beers *and* wines, each tagged with its drink, so a pick already knows which pipeline to use. Picking something from your own log needs no model call, as today.

### 4. Mood

The fixed, free opening question becomes "Beer or wine?" (Beer / Wine / Either). The existing adaptive quiz follows, with that drink's taste profile. "Either" passes both taste summaries, labelled, and lets the model pick a drink; the result card names it. Mood is a recommendation, not a prediction, so nothing learned is mixed. "How's your energy right now?" stays as the second question, so the quiz gets one tap longer and the model calls stay the same.

### 5. Screens

```
Data tab                         Scan results (only when both drinks were found)
┌─────────────────────────┐      ┌─────────────────────────┐
│ [All] [Beer] [Wine]     │      │ [All 5] [Beer 3] [Wine 2]│
│ Your beer taste  ›      │      │ ┌ card ┐                │
│ Your wine taste  ›      │      │ └──────┘                │
│ 🔍 Search               │      └─────────────────────────┘
│ 12 rated · 3 to rate    │
│ ▢ Ol' Dirty Pilly  7    │
│ ▢ Rioja Reserva '19  8  │
└─────────────────────────┘
```

- **Data filter:** All / Beer / Wine chips above the list. The choice is remembered on the device. The summary line and search apply to the filtered set. The taste card follows the filter; on All, both taste cards show, each collapsed. Wine rows show vintage and region where beer rows show style and brewery.
- **Results filter:** the same chips with counts, shown only when one scan found both drinks. "Save all" saves the ticked cards in every filter, not just the visible ones.
- **Wine card:** the same card component. The identity area shows producer · country, the wine name, then vintage · region · grapes · color · ABV. The flavour bars show the wine axes.
- **Type-ahead "In your log":** each row gets a small Beer / Wine tag.
- **Settings:** the questions editor gets a Beer / Wine switch at the top and edits one list at a time.
- **Home:** the same two buttons; the empty-state and helper text say "beer or wine". The mug drawing stays for now.

### 6. Tests and checks

- `node --test` keeps every existing beer prompt test green **without editing its expected text**. That is the proof beer is unchanged.
- New tests:
  - a wine prompt never contains a beer name, and a beer prompt never contains a wine name, even with both logs full;
  - the prediction gate counts per drink;
  - the vintage-aware match;
  - the drink-detection result routes to the right prompt, including "both";
  - wine storage round-trips;
  - a missing `wineQuestions` falls back to the wine defaults.
- The mock (`?mock=1`) gains canned wines and a "both" photo, so the filters and both pipelines can be clicked through in Chrome.

## Calls made while writing this (not yet confirmed by the user)

- **Wrong-drink detection:** no "switch drink" control on a card in v1. If a bottle is detected as the wrong drink, discard it and type the name instead. Add a switch only if this happens in real use.
- **Home progress line:** shows per-drink progress ("Beer: 12 rated · Wine: rate 2 more to unlock") once any wine exists; until then it reads exactly as today.
- **Country backfill:** stays beer-only. Wines get a country from their first scan.
- **The extra detection call:** it adds about 1–3 s to a photo scan, beer included. That's the price of auto-detect. Beer's reading and prediction prompt is untouched.

## Left to the builder

The exact wine prompt wording (mirroring the beer one), CSS for the filter chips (reusing `.chips`), function names inside storage, and how `card.js` switches its identity layout per drink.

## Open, not blocking v1

- The name: "Nail the Ale" for an app that also does wine. Changing it touches the title, manifest and icon. Decide before Phase B, not now.
- A wine glass next to the beer mug on Home.

## Later

- **Wine list photo:** in Ask mode, read every wine on a restaurant list or shelf tag and rank them with your wine predictions, price shown. This is the strongest wine-specific feature and is held back only to keep v1 small.
- Predicted → actual accuracy per drink on each taste card (review item #5).
