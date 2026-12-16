/**
 * Base class for every media provider. A provider can supply the catalog
 * (titles, search, details), stream sources, or both; see `capabilities`.
 *
 * Every method returns raw objects in the shapes documented in ./schema.js.
 * The registry normalizes them, so subclasses only need to map their API.
 *
 * Python-style names from the spec map to these methods:
 *   search(query)            -> search(query)
 *   get_titles()             -> getTitles()
 *   get_title_details(id)    -> getTitleDetails(id)
 *   get_stream_sources(id)   -> getStreamSources(id, { title, season, episode })
 */
export class MediaProvider {
  /** Capabilities used when the config entry does not list any. */
  static defaultCapabilities = ['catalog', 'sources'];

  constructor(config = {}) {
    this.config = config;
    this.name = config.name || this.constructor.name;
    const caps = Array.isArray(config.capabilities) && config.capabilities.length
      ? config.capabilities
      : this.constructor.defaultCapabilities;
    this.capabilities = new Set(caps);
  }

  has(capability) {
    return this.capabilities.has(capability);
  }

  /** Full-text search. Default: case-insensitive match over getTitles(). */
  async search(query) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return [];
    const titles = await this.getTitles();
    return titles.filter((t) =>
      [t.title, t.plot, ...(t.genres || []), ...(t.cast || []).map((c) => c.name || c)]
        .filter(Boolean)
        .some((field) => String(field).toLowerCase().includes(q)),
    );
  }

  /** Every title this provider knows about. */
  async getTitles() {
    throw new Error(`${this.constructor.name}.getTitles() is not implemented`);
  }

  /** One title with full details (cast, seasons, ...). Return null when unknown. */
  async getTitleDetails(id) {
    const titles = await this.getTitles();
    return titles.find((t) => String(t.id) === String(id)) ?? null;
  }

  /**
   * Stream sources for a title (or one episode of a show).
   * @param {string} id
   * @param {{ title?: object, season?: number, episode?: number }} options
   *   `title` is the normalized title from the catalog provider, so a
   *   sources-only provider can use its external ids, type and year.
   */
  async getStreamSources(id, options = {}) { // eslint-disable-line no-unused-vars
    return [];
  }

  /**
   * Optional: { name, count, movieCount, tvCount }[]. Return null to let the
   * registry count genres from getTitles().
   */
  async getGenres() {
    return null;
  }

  /**
   * Optional native filtering for large catalogs. Return null to let the
   * registry filter getTitles() in memory. Filters are those of /api/browse.
   */
  async browse(filters) { // eslint-disable-line no-unused-vars
    return null;
  }
}

/**
 * Replace {placeholders} in a URL template. Unknown placeholders are left in
 * place so the player can fill {quality} and {cc} later. Dotted keys such as
 * {ids.imdb} read nested values.
 */
export function fillTemplate(template, vars) {
  return String(template).replace(/\{([\w.]+)\}/g, (match, key) => {
    const value = key.split('.').reduce((obj, k) => (obj == null ? undefined : obj[k]), vars);
    if (value === undefined || value === null || value === '') return match;
    return key === 'baseUrl' ? String(value).replace(/\/+$/, '') : encodeURIComponent(String(value));
  });
}
