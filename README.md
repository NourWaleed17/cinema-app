# Reelhouse

A self-hosted personal streaming catalog and player, built for Vercel:

- **Backend:** FastAPI, deployed as one Vercel Python serverless function
  (`api/index.py`). No startup hooks, no long-running process; the only state is
  an in-memory cache at module scope, per cold-start instance.
- **Frontend:** a static single-page app in `public/` (no build step), served by
  Vercel's static hosting. All non-`/api` routes rewrite to `index.html`.
- **Data layer:** pluggable providers configured **only** in a JSON config read at
  runtime from an environment variable. The code never hardcodes a media host,
  and video is never proxied: `/api/title/{id}/sources` returns the raw URLs from
  your config, and the browser plays them directly.

It ships with an example provider (`SampleProvider`): about 180 invented titles
and a small bundled test video. Everything works before you configure anything.

---

## File tree

```
api/
  index.py                       Vercel entry: exports the FastAPI app (+ Mangum lambda_handler)
reelhouse/                       backend package (bundled with the function)
  app.py                         FastAPI routes, CORS
  config.py                      runtime config loading (env vars → file → example)
  registry.py                    loads enabled providers, merges, filters, caches
  cache.py                       module-scope TTL cache with request coalescing
  schema.py                      Title / StreamSource shapes + normalization
  sample_art.py                  generated SVG posters for the sample catalog
  providers/
    base.py                      MediaProvider interface + URL templating
    sample.py, sample_catalog.py EXAMPLE provider (mock data, real shapes)
    http.py                      generic JSON-API provider
    template.py                  servers from URL templates
public/                          static SPA
  index.html, css/app.css, favicon.svg
  js/main.js                     router
  js/api.js, store.js, ui.js, icons.js
  js/views/                      home, browse, search, list, detail, watch
  js/player/                     Player.js, adapters.js (video / iframe), i18n.js
  vendor/hls.min.js              hls.js 1.7.5 (Apache-2.0), for .m3u8 sources
  sample-embed.html, sample-media/   demo embed page, test video, subtitles
tests/test_backend.py            pytest suite
providers.config.example.json    committed example: sample provider only, empty URLs
vercel.json                      static output dir, function config, rewrites
dev.py                           local dev server (API + static + SPA fallback)
requirements.txt                 runtime deps (installed by Vercel)
requirements-dev.txt             + uvicorn, pytest
```

---

## Run locally

```bash
python -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
python dev.py                      # http://localhost:8000
pytest                             # 13 tests
```

`dev.py` serves the same FastAPI app Vercel runs, plus `public/`, with the same
rewrite rule as `vercel.json`. `vercel dev` also works if you have the Vercel CLI.

## Deploy to Vercel

1. Import the repository in Vercel (or run `vercel` in this folder). No framework
   preset or build command is needed: `vercel.json` sets the output directory to
   `public`, and Vercel installs `requirements.txt` for `api/index.py`.
2. Add your provider config as an environment variable (next section).
3. Deploy. Without the variable, the deployment falls back to
   `providers.config.example.json`, so you get the sample catalog.
   `GET /api/providers` shows which config source is active (`configSource`).

---

## Adding your own provider URLs (about 5 minutes, no code)

1. Copy `providers.config.example.json` to `providers.config.json` (it's ignored
   by git and by Vercel uploads, so it can hold real values).
2. In that file:
   - set `"enabled": false` on **Sample Library**;
   - on **My Servers** (`template`), set `"enabled": true`, fill in `baseUrl`, and
     write one entry per server in `sources`, with `movieUrl` / `episodeUrl`
     templates (examples below);
   - if you also have a catalog API, enable **My Media API** (`http`), with its
     `baseUrl` and `authHeader`.
3. Test locally: `python dev.py`, open a title, check the server list.
4. Put it on Vercel: **Project → Settings → Environment Variables**, add
   `PROVIDERS_CONFIG` and paste the whole JSON as the value. Mark it Sensitive.
   For a different config per environment, use `PROVIDERS_CONFIG_PRODUCTION`,
   `PROVIDERS_CONFIG_PREVIEW` or `PROVIDERS_CONFIG_DEVELOPMENT` instead; they win
   over `PROVIDERS_CONFIG` for the matching `VERCEL_ENV`. If your dashboard mangles
   the JSON, base64-encode it (`base64 -w0 providers.config.json`); either form
   is accepted.
5. Redeploy. Environment variables apply to new deployments only.

**Config files in the repo are templates only.** `providers.config.example.json`
and `reelhouse/flicx.config.json` are never read by the deployed app (the
example is only the fallback when no variable is set), and their URL fields are
left empty on purpose. The production deployment reads its real configuration,
base URLs included, from the `PROVIDERS_CONFIG_PRODUCTION` environment variable
in Vercel. To change what production serves, edit that variable and redeploy;
don't put real values in a committed file.

Config lookup order: `PROVIDERS_CONFIG_<VERCEL_ENV>` → `PROVIDERS_CONFIG` →
`PROVIDERS_CONFIG_FILE` (a path) → `./providers.config.json` →
`./providers.config.example.json`. Vercel limits all environment variables
together to 64 KB, which is plenty for a config file.

### Provider entry fields

| Field | Meaning |
|---|---|
| `name` | Provider name (for `template`, each source has its own server name) |
| `type` | `sample`, `http` or `template` |
| `enabled` | `false` switches it off |
| `capabilities` | `["catalog"]`, `["sources"]` or both |
| `baseUrl` | Your endpoint |
| `authHeader` | `{ "name": "Authorization", "value": "Bearer …" }`; `http` providers send it on server-side API calls |
| `headers` | Optional object of extra request headers for `http` providers, e.g. `{ "Accept-Language": "en" }`. Merged into server-side API calls; `authHeader` wins on a name clash. Absent = unchanged behavior |
| `subs` | Subtitle languages offered: `[{ "lang": "en", "label": "English", "url": "…vtt" }]` |

### `template`: servers from URL templates (the usual choice)

```json
{
  "name": "My Servers", "type": "template", "enabled": true,
  "baseUrl": "https://media.example.net",
  "subs": [{ "lang": "en", "label": "English" }],
  "sources": [
    { "name": "ProviderA", "quality": "1080p", "type": "dedicated", "player": "video",
      "qualities": ["1080p", "720p"],
      "movieUrl":   "{baseUrl}/movie/{id}.m3u8?quality={quality}",
      "episodeUrl": "{baseUrl}/tv/{id}/{season}/{episode}.m3u8?quality={quality}" },
    { "name": "ProviderB", "quality": "720p", "type": "external", "player": "iframe",
      "movieUrl":   "https://embed.example.org/movie/{ids.imdb}",
      "episodeUrl": "https://embed.example.org/tv/{ids.imdb}/{season}/{episode}" }
  ]
}
```

- Sources appear in the server list in this order, and the first one is
  auto-selected. Switching servers loads that server's URL in the player.
- Filled by the server: `{baseUrl} {id} {type} {year} {season} {episode}
  {ids.<key>}`. `ids` are external ids your catalog provides (e.g.
  `"ids": {"imdb": "tt…"}`). A source whose template needs a value the title
  lacks is skipped for that title.
- Filled by the player: `{quality}` (the viewer's choice from `qualities`;
  without the placeholder the label is ignored and the server decides) and
  `{cc}` (subtitle language; iframe URLs without `{cc}` get `?cc=<lang>` appended).
- `player`: `"video"` for MP4/WebM/HLS (`.m3u8` plays through hls.js), or
  `"iframe"` for an embedded player page.
- `type`: `"dedicated"` (orange label) or `"external"` (gray).

The player is URL-agnostic. It wraps whatever URL the config produces, and the
browser fetches it directly, so the media host must allow playback from your
domain. Auth headers can't be attached to `<video>` or `<iframe>` requests; use
URLs that carry their own token, or hosts that don't need one.

### `http`: a JSON API you run

```
GET {baseUrl}/titles                                    → Title[]
GET {baseUrl}/search?q={query}                          → Title[]
GET {baseUrl}/titles/{id}                               → Title (404 if unknown)
GET {baseUrl}/titles/{id}/sources?season=&episode=      → StreamSource[]
```

Override paths in `endpoints`. A response may be a bare array or `{ "results": [...] }`.

### Data shapes

Documented in `reelhouse/schema.py`:

- **Title:** `id, type ("movie"|"tv"), title, year, releaseDate, runtime,
  rating (0–10), ageRating, genres[], plot, cast[{name, character}], poster,
  backdrop, is4k, awards[], collection {id,name}|null, addedAt, popularity, ids{}`,
  plus `seasons[{season, episodes[{episode, title, runtime, plot}]}]` for TV.
- **StreamSource:** `{ name, quality, type, player, url, qualities[], subs[], cors }`.
  `cors: true` means the media sends CORS headers, which enables the player's Sound
  modes and Volume boost (Web Audio) for that server.

### Your own provider class (optional)

Subclass `reelhouse/providers/base.py:MediaProvider` and implement `search`,
`get_titles`, `get_title_details` and `get_stream_sources`. Register it with
`register_provider_type("mine", MyProvider)` in `reelhouse/providers/__init__.py`,
then use `"type": "mine"`. Optional: `get_genres()` for real counts, and
`browse(filters)` to filter natively when a catalog is too large to load whole.

---

## API

| Route | |
|---|---|
| `GET /api/search?q=&genre=&year=&type=` | Instant search with filters |
| `GET /api/browse?genre=&year=&type=&sort=&min_rating=&uhd=&award=&collection=&released_on=MM-DD&page=&limit=` | `year`: `1994` or `1990-1999`; `sort`: `popularity`, `rating`, `added`, `year`, `title` |
| `GET /api/title/{id}` | Full details |
| `GET /api/title/{id}/sources?season=&episode=` | Raw source URLs for a movie or episode |
| `GET /api/genres` | `[{ name, count, movieCount, tvCount }]` |
| `GET /api/collections` | Franchises with their films |
| `GET /api/providers` | Provider status, errors, cache stats, active config source |
| `GET /api/docs` | Interactive OpenAPI docs |

CORS is open by default (`settings.corsOrigins`), so other local apps can call
the API. Responses are cached in memory per serverless instance (5 min; sources
60 s), and concurrent identical requests share one upstream call. A failing
provider never takes the others down; its error shows in `/api/providers`.

### About Mangum

`api/index.py` exports the FastAPI app itself as `app`, and the Mangum adapter as
`lambda_handler`. Vercel's Python runtime decides how to call `app` from its
signature (checked against `vercel-runtime` 0.26, `resolver.detect_app_type`).
An `async (scope, receive, send)` callable is served as ASGI. A `Mangum(app)`
instance is a sync `(event, context)` callable, so Vercel would classify it as
WSGI and every request would fail with Mangum's "unable to infer a handler"
error. Exporting the ASGI app runs FastAPI as a Vercel serverless function
directly. `lambda_handler` lets the same file deploy to AWS Lambda unchanged.
Both paths are covered by a test.

---

## Player notes

- **Fallback:** a server that errors, or doesn't start within 15 s (20 s for
  iframes), is skipped automatically with a toast. You can turn this off in
  Settings → Playback.
- **Iframe servers** play with their own controls. If an embed page speaks the
  small postMessage protocol in `public/js/player/adapters.js` (see
  `public/sample-embed.html`), the outer controls, progress saving and resume
  work with it too.
- **Cast** uses the Remote Playback API (Chrome) or AirPlay (Safari). **PiP** is
  native. Both need a `video` server. **Orientation lock** and **full screen on
  rotate** depend on the device (Android Chrome yes; iPhone Safari gets a
  full-window mode).
- **Swipe gestures** (touch, full screen): across = seek by the skip length,
  up or down on the left = brightness, on the right = volume.
- **Keyboard:** Space/K, ←/→ or J/L, ↑/↓, F, M, C, Esc.
- Progress, Continue watching, My List and player settings are stored in each
  browser's `localStorage`.
