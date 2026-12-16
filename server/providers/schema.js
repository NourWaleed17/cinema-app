/**
 * The response shapes every provider must return. The rest of the app only
 * ever sees these normalized objects, so a real provider can be swapped in
 * for SampleProvider without touching any other code.
 *
 * Title
 * {
 *   id:          string   unique across all catalog providers (e.g. "tt0111161")
 *   type:        "movie" | "tv"
 *   title:       string
 *   year:        number
 *   releaseDate: "YYYY-MM-DD"
 *   runtime:     number   minutes (per episode for TV)
 *   rating:      number   0-10
 *   ageRating:   string   e.g. "PG-13", "TV-MA"
 *   genres:      string[]
 *   plot:        string   one or two sentences
 *   cast:        { name: string, character?: string }[]
 *   poster:      string   image URL (2:3)
 *   backdrop:    string   image URL (16:9)
 *   is4k:        boolean
 *   awards:      string[]  e.g. ["Best Picture"]
 *   collection:  { id: string, name: string } | null
 *   addedAt:     ISO date-time the title was added to the library
 *   popularity:  number   higher = more trending
 *   ids:         { [key: string]: string }  optional external ids, e.g. { imdb: "tt…", tmdb: "123" },
 *                usable as {ids.imdb} in "template" provider URLs
 *   seasons:     { season: number, title?: string,
 *                  episodes: { episode: number, title: string, runtime?: number, plot?: string }[] }[]
 *                (TV only; may be omitted from list responses and only present in details)
 * }
 *
 * StreamSource
 * {
 *   name:      string   shown in the server selector
 *   quality:   string   label only, e.g. "1080p"; the provider decides the real resolution
 *   type:      "dedicated" | "external"
 *   player:    "video" | "iframe"   native <video> (MP4/WebM/HLS) or embedded page
 *   url:       string   may contain {quality} and {cc} placeholders
 *   qualities: string[] optional list of labels the URL accepts for {quality}
 *   subs:      { lang: string, label: string, url?: string }[]  url = WebVTT file for <video>
 *   cors:      boolean  optional: media is served with CORS headers (enables volume boost / sound modes)
 * }
 */

const str = (v, fallback = '') => (v === undefined || v === null ? fallback : String(v));
const num = (v, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};
const arr = (v) => (Array.isArray(v) ? v : []);

export function normalizeTitle(raw, providerName) {
  if (!raw || raw.id === undefined || raw.id === null) {
    throw new Error(`Provider "${providerName}" returned a title without an id`);
  }
  const releaseDate = str(raw.releaseDate);
  const year = num(raw.year, releaseDate ? Number(releaseDate.slice(0, 4)) : 0);
  const type = raw.type === 'tv' ? 'tv' : 'movie';
  const title = {
    id: str(raw.id),
    type,
    title: str(raw.title, 'Untitled'),
    year,
    releaseDate,
    runtime: num(raw.runtime),
    rating: Math.round(num(raw.rating) * 10) / 10,
    ageRating: str(raw.ageRating),
    genres: arr(raw.genres).map(String),
    plot: str(raw.plot),
    cast: arr(raw.cast).map((c) => (typeof c === 'string' ? { name: c } : { name: str(c.name), character: c.character ? str(c.character) : undefined })),
    poster: str(raw.poster),
    backdrop: str(raw.backdrop || raw.poster),
    is4k: Boolean(raw.is4k),
    awards: arr(raw.awards).map(String),
    collection: raw.collection && raw.collection.id ? { id: str(raw.collection.id), name: str(raw.collection.name) } : null,
    addedAt: str(raw.addedAt),
    popularity: num(raw.popularity),
    ids: raw.ids && typeof raw.ids === 'object' ? Object.fromEntries(Object.entries(raw.ids).map(([k, v]) => [k, str(v)])) : {},
    provider: providerName,
  };
  if (type === 'tv' && Array.isArray(raw.seasons)) {
    title.seasons = raw.seasons.map((s) => ({
      season: num(s.season, 1),
      title: s.title ? str(s.title) : undefined,
      episodes: arr(s.episodes).map((e) => ({
        episode: num(e.episode, 1),
        title: str(e.title, `Episode ${e.episode}`),
        runtime: e.runtime !== undefined ? num(e.runtime) : undefined,
        plot: e.plot ? str(e.plot) : undefined,
      })),
    }));
  }
  return title;
}

export function normalizeSource(raw, providerName) {
  const url = str(raw?.url);
  if (!url) return null;
  return {
    name: str(raw.name, providerName),
    quality: str(raw.quality, 'Auto'),
    type: raw.type === 'external' ? 'external' : 'dedicated',
    player: raw.player === 'iframe' ? 'iframe' : 'video',
    url,
    qualities: arr(raw.qualities).map(String),
    subs: arr(raw.subs)
      .filter((s) => s && s.lang)
      .map((s) => ({ lang: str(s.lang), label: str(s.label, s.lang), url: s.url ? str(s.url) : undefined })),
    cors: Boolean(raw.cors),
    provider: providerName,
  };
}
