# Reelhouse

A self-hosted personal streaming catalog and player. Node + Express backend, a
dependency-free single-page frontend, and a pluggable data layer: **where the
videos come from is defined only in `providers.config.json`**. The code never
hardcodes a site.

It ships with an example provider (`SampleProvider`) that serves an invented
catalog of ~180 titles and a small bundled test video, so everything works
before you configure anything.

```bash
npm install
npm start            # http://localhost:8080  (PORT=xxxx to change)
npm test             # backend tests
```

Requires Node 18.17 or newer. The server listens on `0.0.0.0`, so other devices
on your home network can open `http://<this-machine>:8080`.

---

## Configuring your sources

Edit `providers.config.json`. The server reloads it automatically when you
save. Each entry in `providers` has:

| Field | Meaning |
|---|---|
| `name` | Shown as the server name in the player |
| `type` | `sample`, `http` or `template` (see below) |
| `enabled` | `false` to switch the entry off |
| `capabilities` | `["catalog"]`, `["sources"]` or both |
| `baseUrl` | Your endpoint, e.g. `https://media.lan/api` |
| `authHeader` | `{ "name": "Authorization", "value": "Bearer …" }`, sent on every request |
| `proxy` | `true` to stream native video **through** this server so the auth header is added (browsers can't attach headers to `<video>`) |
| `subs` | Subtitle languages offered: `[{ "lang": "en", "label": "English", "url": "…vtt" }]` |

Keys starting with `_comment` are ignored, and `//` comments are tolerated.
To stop using the demo, set `"enabled": false` on the `Sample Library` entry.

### `http`: a JSON API you control

Catalog and/or sources from any API that returns the shapes below. Default
paths (override any of them in `endpoints`):

```
GET {baseUrl}/titles                                    → Title[]
GET {baseUrl}/search?q={query}                          → Title[]
GET {baseUrl}/titles/{id}                               → Title (404 if unknown)
GET {baseUrl}/titles/{id}/sources?season=&episode=      → StreamSource[]
```

A response may be a bare array or `{ "results": [...] }`.

### `template`: servers from URL templates

A sources-only provider. It turns each title into stream URLs, without making any requests:

```json
{
  "name": "Home NAS", "type": "template", "baseUrl": "http://nas.local:8096",
  "subs": [{ "lang": "en", "label": "English" }],
  "sources": [
    { "name": "NAS", "quality": "1080p", "type": "dedicated", "player": "video",
      "qualities": ["1080p", "720p"],
      "movieUrl": "{baseUrl}/movies/{id}.mp4?quality={quality}",
      "episodeUrl": "{baseUrl}/shows/{id}/{season}/{episode}.mp4" }
  ]
}
```

Placeholders filled by the server: `{baseUrl} {id} {type} {year} {season}
{episode} {ids.<key>}` (external ids from the catalog, e.g. `{ids.imdb}`). A
source whose template needs a value the title lacks is skipped.
Placeholders filled by the player: `{quality}` and `{cc}`.

### Your own provider class

Subclass `server/providers/MediaProvider.js`, implement `search(query)`,
`getTitles()`, `getTitleDetails(id)` and `getStreamSources(id, { title, season, episode })`
(the spec's `search / get_titles / get_title_details / get_stream_sources`),
then register it in `server/registry.js` (`PROVIDER_TYPES`) and use its key as
`"type"`. Optional: `getGenres()` for real counts, and `browse(filters)` to
filter natively when your catalog is too large to load whole.

---

## Data shapes

All providers return these (documented in `server/providers/schema.js`), so
swapping `SampleProvider` for a real one touches no other code.

**Title:** `id, type ("movie"|"tv"), title, year, releaseDate ("YYYY-MM-DD"),
runtime (min), rating (0–10), ageRating, genres[], plot, cast[{name, character}],
poster, backdrop, is4k, awards[], collection {id, name} | null, addedAt (ISO),
popularity, ids {}`, plus for TV `seasons[{season, episodes[{episode, title, runtime, plot}]}]`.

**StreamSource:**

```json
{ "name": "ProviderA", "quality": "1080p", "type": "dedicated", "player": "video",
  "url": "https://…?q={quality}", "qualities": ["1080p", "720p"],
  "subs": [{ "lang": "en", "label": "English", "url": "https://…/en.vtt" }], "cors": false }
```

- `type`: `dedicated` (orange label) or `external` (gray) in the server list.
- `player`: `video` for MP4/WebM/HLS (`.m3u8` uses the bundled hls.js), or
  `iframe` for an embedded player page.
- `quality` is only a label. If `url` contains `{quality}`, the viewer's choice
  is substituted; otherwise it's ignored and the provider decides.
- `cors: true` means the media sends CORS headers. That enables Sound modes and
  Volume boost (Web Audio), and subtitle tracks served from another origin.

---

## API

All routes allow CORS (`settings.corsOrigins`), so other local apps can use them.

| Route | |
|---|---|
| `GET /api/search?q=&genre=&year=&type=` | Instant search with filters |
| `GET /api/browse?genre=&year=&type=&sort=&min_rating=&uhd=&award=&collection=&released_on=MM-DD&page=&limit=` | Filtered listing. `year` accepts `1994` or `1990-1999`; `sort` is `popularity`, `rating`, `added`, `year` or `title` |
| `GET /api/title/{id}` | Full details |
| `GET /api/title/{id}/sources?season=&episode=` | Servers for a movie or episode |
| `GET /api/genres` | `[{ name, count, movieCount, tvCount }]` |
| `GET /api/collections` | Franchises with their films |
| `GET /api/providers` | Provider status, last errors, cache stats |

Responses are cached in memory (`cacheTtlSeconds`, default 5 min; sources 60 s).
Concurrent identical requests share one upstream call. One failing provider
never takes down the others; check `/api/providers` to see its error.

---

## Player notes

- **Server fallback:** a source that errors or doesn't load within 15 s (20 s
  for iframes) is skipped automatically, with a toast. Turn this off in
  Settings → Playback.
- **Iframe sources:** embedded pages are opaque to the outer page, so they play
  with their own controls. If the page implements the small postMessage
  protocol in `public/js/player/adapters.js` (the bundled
  `public/sample-embed.html` shows how), the outer controls, progress saving
  and resume work with it too. Subtitles: if the URL has `{cc}` it's filled in,
  otherwise `?cc=<lang>` is appended. Whether the page honours it is up to the
  page.
- **Cast** uses the browser's Remote Playback API (Chrome) or AirPlay (Safari),
  and **PiP** uses native picture-in-picture. Both need a `video` source.
  **Orientation lock** and **full screen on rotate** depend on the device: they
  work on Android Chrome, while iPhone Safari can't lock orientation and gets
  a full-window mode instead of true full screen.
- **Swipe gestures** (full screen, touch): across = seek by the skip length per
  ~50 px, up or down on the left = brightness, on the right = volume.
- **Keyboard:** Space/K play, ←/→ or J/L skip, ↑/↓ volume, F full screen, M mute,
  C subtitles, Esc closes menus.
- Progress, Continue watching, My List and all player settings live in each
  browser's `localStorage`.

## Layout

```
providers.config.json      ← your sources (the only place URLs live)
server/                    Express app, registry, cache, providers
public/                    SPA (no build step), sample embed and media
test/                      node:test suite
```
