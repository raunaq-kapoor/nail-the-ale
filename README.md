# Nail the Ale

Personal beer and wine memory for your phone. Photograph a beer or a wine → the app reads the labels, logs what you had, asks how you liked it, and — once it has a few ratings — tells you from a photo whether you'll like it before you buy it.

**Beer and wine are kept apart on purpose.** Each scan first works out which drink is in each photo, then reads it with that drink's own prompt, log, taste profile and questions: wine predictions learn only from your wine ratings, beer predictions only from your beer ratings.

Static PWA, no backend, $0:

- **Vision + predictions:** Gemini Flash (free tier), called straight from the phone. Optional backup: a free Mistral key (Experiment plan) takes over when every Google model says "high demand".
- **Storage:** a private GitHub repo (`beers.json`, `wines.json`, `config.json`, `taste.json`, `wine-taste.json`, `photos/`). Every save is a commit.
- **Hosting:** GitHub Pages.

Three tabs: **Home** — two big buttons over a drawn beer mug, **I had this** (record) and **Will I like this?** (ask); each opens the camera straight away, or takes *photos* from your library or a typed name via *type it* (your own log matches instantly, Gemini suggests real beers and wines as you type); when one photo holds both drinks, an All / Beer / Wine filter sits over the cards — **Mood** (asks *Beer or wine?* first), and **Data** (everything logged, searchable, with an All / Beer / Wine filter once you have a wine, and a **taste** card per drink you can build once you've rated 3 of that drink — saved as `taste.json` / `wine-taste.json` and fed back into Ask as a prior). ⚙︎ holds the keys and the editable, reorderable rating questions — one list for beer, one for wine. Drink-specific values (files, flavour axes, score words, default questions) live in `kinds.js`; wine's prompts in `wine.js`; detect-and-route in `drinks.js`.

## One-time setup

1. **Gemini key** — [Google AI Studio](https://aistudio.google.com/apikey) → Create API key. Then in [Google Cloud console → Credentials](https://console.cloud.google.com/apis/credentials) edit the key → *Application restrictions: Websites* → add `https://<your-github-user>.github.io/*`. The key only works from your app's domain after that.
2. **GitHub token** — [Fine-grained tokens](https://github.com/settings/personal-access-tokens/new) → *Repository access: Only select repositories → `nail-the-ale-data`* → *Permissions → Contents: Read and write* → longest expiration offered. Copy it.
3. **On your iPhone** — open `https://<your-github-user>.github.io/nail-the-ale/` in Safari → Share → **Add to Home Screen**. Open it from the icon (not a Safari tab — Safari can evict a tab-site's storage after a week; the home-screen app keeps it).
4. Tap ⚙︎, paste the key and token, set *Owner* to your GitHub user, **Test key** / **Test connection**, **Save settings**.
5. *(Optional, recommended)* [console.mistral.ai](https://console.mistral.ai) → Experiment plan (free, phone verification) → API keys → paste into ⚙︎ → **Test Mistral**. Google's free tier saturates at peak hours; this keeps scans working.

That's it. Your log lives in `nail-the-ale-data`; open `beers.json` there any time.

**Using it on a second device (laptop, another phone):** open the same URL and paste the same keys and owner into ⚙︎ — keys are stored per device and never synced. Everything else (beers, questions, taste profile) is shared through the repo, and the app re-reads it each time it comes to the foreground.

## Inviting someone

Send them the URL and `docs/INVITE.md`. Each person brings their own GitHub repo and Gemini key — nothing is shared and nothing costs you anything. `docs/roadmap.md` describes what changes (and where) to host it for people who shouldn't have to make a GitHub token.

## Rating questions

The 1–10 score is always asked. Everything else is editable in ⚙︎ → *Rating questions* (pick-many chips, pick-one, or free text) or by editing `config.json` in the data repo. Adding or removing questions never breaks old records.

## Development

```
python3 -m http.server 8765          # then open http://127.0.0.1:8765/index.html
node --test                          # pure-function tests (prompt, parsing, store)
```

`index.html?mock=1` swaps GitHub and Gemini for in-memory fakes so the whole UI can be tried without keys (nothing persists across reloads in mock mode).

## Files

| File | Role |
|---|---|
| `app.js` | tabs, flows, Data list, detail, settings |
| `card.js` | the beer card used by Home (record and ask) and detail |
| `ai.js` | prompts, JSON schemas, response normalisation — provider-agnostic |
| `brain/direct.js` | **the model transport**: Gemini with retry + sibling fallback, Mistral backup. Swap point for a hosted proxy (`brain/interface.js`) |
| `store.js` | the data seam: delegates to the active storage |
| `storage/github.js` | **the database**: GitHub Contents API (GET-then-PUT), photos, taste. Swap point for a hosted DB (`storage/interface.js`) |
| `session.js` | per-device settings, `githubReady()` (can read the log) and `configured()` (can also use the model) |
| `search.js` | Data tab + type-ahead filter over your own log |
| `image.js` | on-device resize before upload |
| `sw.js`, `manifest.json`, `icons/` | PWA shell |

Docs: `docs/CHANGELOG.md` (every release), `docs/decisions.md` (every choice and why), `docs/roadmap.md` (where it goes next), `docs/INVITE.md` (send to a friend), `tasks/lessons.md` (mistakes not to repeat). Original design: `docs/superpowers/specs/2026-09-20-nail-the-ale-design.md`.
