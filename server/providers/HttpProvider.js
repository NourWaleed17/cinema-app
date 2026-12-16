import { MediaProvider, fillTemplate } from './MediaProvider.js';

const DEFAULT_ENDPOINTS = {
  titles: '/titles',
  search: '/search?q={query}',
  title: '/titles/{id}',
  sources: '/titles/{id}/sources?season={season}&episode={episode}',
};

/**
 * Generic provider for any JSON API that returns the shapes in ./schema.js.
 * Configure it entirely from providers.config.json:
 *
 *   {
 *     "name": "My Library",
 *     "type": "http",
 *     "baseUrl": "https://media.example.lan/api",
 *     "authHeader": { "name": "Authorization", "value": "Bearer ..." },
 *     "endpoints": { "titles": "/titles", ... }   // optional overrides
 *   }
 *
 * Responses may be a bare array or an object with a `results` array.
 * Paths are templates: {query}, {id}, {season}, {episode}.
 */
export class HttpProvider extends MediaProvider {
  static defaultCapabilities = ['catalog', 'sources'];

  constructor(config) {
    super(config);
    if (!config.baseUrl) throw new Error(`Provider "${this.name}" has no baseUrl`);
    this.baseUrl = String(config.baseUrl).replace(/\/+$/, '');
    this.endpoints = { ...DEFAULT_ENDPOINTS, ...(config.endpoints || {}) };
    this.timeoutMs = Number(config.timeoutMs ?? 10_000);
  }

  headers() {
    const h = { Accept: 'application/json' };
    const auth = this.config.authHeader;
    if (auth?.name && auth?.value) h[auth.name] = auth.value;
    return h;
  }

  url(endpoint, vars) {
    const path = fillTemplate(this.endpoints[endpoint], vars)
      // Drop query params whose placeholder had no value, e.g. season for movies.
      .replace(/([?&])[\w-]+=\{[\w.]+\}/g, '$1')
      .replace(/[?&]+$/, '')
      .replace(/\?&+/, '?')
      .replace(/&&+/g, '&');
    return /^https?:\/\//.test(path) ? path : this.baseUrl + path;
  }

  async request(endpoint, vars = {}) {
    const url = this.url(endpoint, vars);
    const res = await fetch(url, { headers: this.headers(), signal: AbortSignal.timeout(this.timeoutMs) });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`${this.name}: ${endpoint} request failed with HTTP ${res.status}`);
    return res.json();
  }

  static list(body) {
    if (Array.isArray(body)) return body;
    if (body && Array.isArray(body.results)) return body.results;
    return [];
  }

  async getTitles() {
    return HttpProvider.list(await this.request('titles'));
  }

  async search(query) {
    return HttpProvider.list(await this.request('search', { query }));
  }

  async getTitleDetails(id) {
    return this.request('title', { id });
  }

  async getStreamSources(id, { season, episode } = {}) {
    return HttpProvider.list(await this.request('sources', { id, season, episode }));
  }
}
