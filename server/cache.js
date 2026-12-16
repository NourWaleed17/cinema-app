/**
 * Small in-memory TTL cache with LRU eviction and request coalescing:
 * concurrent callers asking for the same key share one in-flight promise.
 */
export class TTLCache {
  constructor({ ttlMs = 5 * 60_000, maxEntries = 1000 } = {}) {
    this.ttlMs = ttlMs;
    this.maxEntries = maxEntries;
    this.map = new Map();
    this.pending = new Map();
    this.hits = 0;
    this.misses = 0;
  }

  get(key) {
    const entry = this.map.get(key);
    if (!entry) return undefined;
    if (entry.expires < Date.now()) {
      this.map.delete(key);
      return undefined;
    }
    // Refresh LRU position.
    this.map.delete(key);
    this.map.set(key, entry);
    return entry.value;
  }

  set(key, value, ttlMs = this.ttlMs) {
    this.map.delete(key);
    this.map.set(key, { value, expires: Date.now() + ttlMs });
    while (this.map.size > this.maxEntries) {
      this.map.delete(this.map.keys().next().value);
    }
  }

  /** Return the cached value for key, or compute it with fn() and cache it. */
  async wrap(key, fn, ttlMs) {
    const hit = this.get(key);
    if (hit !== undefined) {
      this.hits++;
      return hit;
    }
    if (this.pending.has(key)) return this.pending.get(key);
    this.misses++;
    const promise = Promise.resolve()
      .then(fn)
      .then((value) => {
        this.set(key, value, ttlMs);
        return value;
      })
      .finally(() => this.pending.delete(key));
    this.pending.set(key, promise);
    return promise;
  }

  clear() {
    this.map.clear();
  }

  stats() {
    return { entries: this.map.size, hits: this.hits, misses: this.misses };
  }
}
