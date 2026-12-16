// Thin client for the backend API, with a short-lived in-page cache.
const cache = new Map();
const TTL = 60_000;

async function get(path, { fresh = false } = {}) {
  const hit = cache.get(path);
  if (!fresh && hit && hit.expires > Date.now()) return hit.promise;
  const promise = fetch(path, { headers: { Accept: 'application/json' } }).then(async (res) => {
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(body.error || `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return body;
  });
  cache.set(path, { promise, expires: Date.now() + TTL });
  promise.catch(() => cache.delete(path));
  return promise;
}

const qs = (params = {}) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : '';
};

export const api = {
  search: (q, filters = {}) => get(`/api/search${qs({ q, ...filters })}`),
  browse: (filters = {}) => get(`/api/browse${qs(filters)}`),
  genres: () => get('/api/genres'),
  collections: () => get('/api/collections'),
  title: (id) => get(`/api/title/${encodeURIComponent(id)}`),
  sources: (id, season, episode) => get(`/api/title/${encodeURIComponent(id)}/sources${qs({ season, episode })}`, { fresh: true }),
  settings: () => get('/api/settings'),
};
