import { TTLCache } from './cache.js';
import { normalizeSource, normalizeTitle } from './providers/schema.js';
import { SampleProvider } from './providers/SampleProvider.js';
import { HttpProvider } from './providers/HttpProvider.js';
import { TemplateProvider } from './providers/TemplateProvider.js';

/** Provider classes by the "type" used in providers.config.json. */
export const PROVIDER_TYPES = {
  sample: SampleProvider,
  http: HttpProvider,
  template: TemplateProvider,
};

/** Register your own provider class here to use it with "type": "<key>". */
export function registerProviderType(key, cls) {
  PROVIDER_TYPES[key] = cls;
}

const SORTS = {
  popularity: (a, b) => b.popularity - a.popularity,
  rating: (a, b) => b.rating - a.rating || b.popularity - a.popularity,
  added: (a, b) => String(b.addedAt).localeCompare(String(a.addedAt)),
  year: (a, b) => b.year - a.year || b.popularity - a.popularity,
  title: (a, b) => a.title.localeCompare(b.title),
};

export class Registry {
  constructor(config = {}) {
    const settings = config.settings || {};
    this.cache = new TTLCache({
      ttlMs: Number(settings.cacheTtlSeconds ?? 300) * 1000,
      maxEntries: Number(settings.cacheMaxEntries ?? 1000),
    });
    this.sourcesTtlMs = Number(settings.sourcesCacheTtlSeconds ?? 60) * 1000;
    this.providers = [];
    this.errors = new Map();
    for (const entry of config.providers || []) {
      if (entry.enabled === false) continue;
      const Cls = PROVIDER_TYPES[entry.type];
      if (!Cls) {
        this.errors.set(entry.name || '(unnamed)', `Unknown provider type "${entry.type}"`);
        continue;
      }
      try {
        this.providers.push(new Cls(entry));
      } catch (err) {
        this.errors.set(entry.name || entry.type, err.message);
      }
    }
    this.owner = new Map();
  }

  get catalogProviders() {
    return this.providers.filter((p) => p.has('catalog'));
  }

  get sourceProviders() {
    return this.providers.filter((p) => p.has('sources'));
  }

  /** Run fn on each provider, keep the results that succeed, record failures. */
  async fanOut(providers, fn) {
    const settled = await Promise.allSettled(providers.map((p) => fn(p)));
    return settled.flatMap((r, i) => {
      const name = providers[i].name;
      if (r.status === 'fulfilled') {
        this.errors.delete(name);
        return [[providers[i], r.value]];
      }
      this.errors.set(name, r.reason?.message || String(r.reason));
      console.warn(`[provider ${name}]`, r.reason?.message || r.reason);
      return [];
    });
  }

  mergeTitles(results) {
    const seen = new Map();
    for (const [provider, list] of results) {
      for (const raw of list || []) {
        let t;
        try {
          t = normalizeTitle(raw, provider.name);
        } catch (err) {
          console.warn(err.message);
          continue;
        }
        if (!seen.has(t.id)) {
          seen.set(t.id, t);
          this.owner.set(t.id, provider);
        }
      }
    }
    return [...seen.values()];
  }

  async titles() {
    return this.cache.wrap('titles', async () =>
      this.mergeTitles(await this.fanOut(this.catalogProviders, (p) => p.getTitles())),
    );
  }

  async search(query) {
    const q = String(query || '').trim();
    if (!q) return [];
    return this.cache.wrap(`search:${q.toLowerCase()}`, async () => {
      const merged = this.mergeTitles(await this.fanOut(this.catalogProviders, (p) => p.search(q)));
      return merged.sort(SORTS.popularity);
    });
  }

  /**
   * Filters: genre, year, type, sort, min_rating, uhd, award, collection,
   * released_on ("MM-DD"), q, page, limit.
   */
  async browse(filters = {}) {
    const key = `browse:${JSON.stringify(Object.entries(filters).filter(([, v]) => v !== undefined && v !== '').sort())}`;
    return this.cache.wrap(key, async () => {
      // A provider may filter natively (useful for very large catalogs).
      const native = await this.fanOut(this.catalogProviders, (p) => p.browse(filters));
      const nativeResults = native.filter(([, v]) => v);
      if (nativeResults.length === this.catalogProviders.length && nativeResults.length) {
        const merged = this.mergeTitles(nativeResults.map(([p, v]) => [p, Array.isArray(v) ? v : v.results]));
        return paginate(merged, filters, nativeResults.reduce((n, [, v]) => n + (v.total ?? 0), 0) || undefined);
      }
      const list = filters.q ? await this.search(filters.q) : await this.titles();
      return paginate(applyFilters(list, filters), filters);
    });
  }

  async details(id) {
    return this.cache.wrap(`title:${id}`, async () => {
      await this.titles();
      const owner = this.owner.get(String(id));
      const candidates = owner ? [owner] : this.catalogProviders;
      for (const [provider, raw] of await this.fanOut(candidates, (p) => p.getTitleDetails(id))) {
        if (raw) return normalizeTitle(raw, provider.name);
      }
      return null;
    });
  }

  async sources(id, { season, episode } = {}) {
    const s = season ? Number(season) : undefined;
    const e = episode ? Number(episode) : undefined;
    return this.cache.wrap(
      `sources:${id}:${s ?? ''}:${e ?? ''}`,
      async () => {
        const title = await this.details(id);
        if (!title) return null;
        const results = await this.fanOut(this.sourceProviders, (p) =>
          p.getStreamSources(id, { title, season: s, episode: e }),
        );
        return results.flatMap(([provider, list]) =>
          (list || []).map((raw) => normalizeSource(raw, provider.name)).filter(Boolean),
        );
      },
      this.sourcesTtlMs,
    );
  }

  async genres() {
    return this.cache.wrap('genres', async () => {
      const native = await this.fanOut(this.catalogProviders, (p) => p.getGenres());
      const counts = new Map();
      const bump = (name, movie, tv) => {
        const g = counts.get(name) || { name, count: 0, movieCount: 0, tvCount: 0 };
        g.movieCount += movie;
        g.tvCount += tv;
        g.count = g.movieCount + g.tvCount;
        counts.set(name, g);
      };
      const nativeProviders = new Set();
      for (const [provider, list] of native) {
        if (!Array.isArray(list)) continue;
        nativeProviders.add(provider);
        for (const g of list) bump(g.name, Number(g.movieCount ?? g.count ?? 0), Number(g.tvCount ?? 0));
      }
      for (const t of await this.titles()) {
        if (nativeProviders.has(this.owner.get(t.id))) continue;
        for (const g of t.genres) bump(g, t.type === 'movie' ? 1 : 0, t.type === 'tv' ? 1 : 0);
      }
      return [...counts.values()].sort((a, b) => a.name.localeCompare(b.name));
    });
  }

  async collections() {
    return this.cache.wrap('collections', async () => {
      const groups = new Map();
      for (const t of await this.titles()) {
        if (!t.collection) continue;
        const g = groups.get(t.collection.id) || { ...t.collection, titles: [] };
        g.titles.push(t);
        groups.set(t.collection.id, g);
      }
      return [...groups.values()]
        .map((g) => {
          const titles = g.titles.sort((a, b) => a.year - b.year);
          return {
            id: g.id,
            name: g.name,
            count: titles.length,
            poster: titles[0].poster,
            backdrop: titles[0].backdrop,
            rating: Math.round((titles.reduce((n, t) => n + t.rating, 0) / titles.length) * 10) / 10,
            years: [titles[0].year, titles[titles.length - 1].year],
            titles,
          };
        })
        .sort((a, b) => b.count - a.count);
    });
  }

  status() {
    return {
      providers: this.providers.map((p) => ({ name: p.name, type: p.config.type, capabilities: [...p.capabilities], error: this.errors.get(p.name) || null })),
      errors: Object.fromEntries(this.errors),
      cache: this.cache.stats(),
    };
  }
}

export function applyFilters(list, f = {}) {
  let out = list;
  if (f.type === 'movie' || f.type === 'tv') out = out.filter((t) => t.type === f.type);
  if (f.genre) {
    const g = String(f.genre).toLowerCase();
    out = out.filter((t) => t.genres.some((x) => x.toLowerCase() === g));
  }
  if (f.year) {
    const [from, to] = String(f.year).split('-').map(Number);
    out = out.filter((t) => (to ? t.year >= from && t.year <= to : t.year === from));
  }
  if (f.min_rating) out = out.filter((t) => t.rating >= Number(f.min_rating));
  if (truthy(f.uhd)) out = out.filter((t) => t.is4k);
  if (truthy(f.award)) out = out.filter((t) => t.awards.length > 0);
  if (f.collection) out = out.filter((t) => t.collection?.id === f.collection);
  if (f.released_on) out = out.filter((t) => t.releaseDate.slice(5, 10) === f.released_on);
  const sort = SORTS[f.sort] || (f.q ? null : SORTS.popularity);
  return sort ? [...out].sort(sort) : out;
}

function truthy(v) {
  return v === true || v === '1' || v === 'true';
}

function paginate(list, f, total) {
  const limit = Math.min(Math.max(Number(f.limit) || 40, 1), 200);
  const page = Math.max(Number(f.page) || 1, 1);
  return {
    page,
    pageSize: limit,
    total: total ?? list.length,
    results: list.slice((page - 1) * limit, page * limit),
  };
}
