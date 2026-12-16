// Everything a viewer keeps lives in localStorage: progress, watchlist, player settings.

const KEYS = {
  progress: 'rh.progress', // latest position per title (drives "Continue watching")
  positions: 'rh.positions', // position per title/episode (drives resume)
  watchlist: 'rh.watchlist',
  settings: 'rh.player.settings',
};

function read(key, fallback) {
  try {
    const v = JSON.parse(localStorage.getItem(key));
    return v ?? fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or disabled: keep working without persistence */
  }
  window.dispatchEvent(new CustomEvent('rh:store', { detail: { key } }));
}

export const summary = (t) => ({
  id: t.id,
  type: t.type,
  title: t.title,
  year: t.year,
  rating: t.rating,
  genres: t.genres,
  poster: t.poster,
  backdrop: t.backdrop,
  is4k: t.is4k,
  runtime: t.runtime,
});

const episodeKey = (id, season, episode) => (season ? `${id}:${season}:${episode}` : String(id));

// ---- Progress ------------------------------------------------------------

export function savePosition(title, { season, episode, episodeTitle, time, duration }) {
  if (!Number.isFinite(time) || !Number.isFinite(duration) || duration <= 0) return;
  const positions = read(KEYS.positions, {});
  const key = episodeKey(title.id, season, episode);
  const finished = time / duration > 0.95;
  positions[key] = { time, duration, finished, updatedAt: Date.now() };
  // Keep the map bounded.
  const keys = Object.keys(positions);
  if (keys.length > 600) {
    keys.sort((a, b) => positions[a].updatedAt - positions[b].updatedAt).slice(0, keys.length - 600).forEach((k) => delete positions[k]);
  }
  write(KEYS.positions, positions);

  const progress = read(KEYS.progress, {});
  progress[title.id] = { ...summary(title), season, episode, episodeTitle, time, duration, finished, updatedAt: Date.now() };
  write(KEYS.progress, progress);
}

export function getPosition(id, season, episode) {
  return read(KEYS.positions, {})[episodeKey(id, season, episode)] || null;
}

export function getProgress(id) {
  return read(KEYS.progress, {})[id] || null;
}

export function removeProgress(id) {
  const progress = read(KEYS.progress, {});
  delete progress[id];
  write(KEYS.progress, progress);
}

/** Titles started but not finished, most recent first. */
export function continueWatching() {
  return Object.values(read(KEYS.progress, {}))
    .filter((p) => !p.finished && p.time > 15)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

// ---- Watchlist -------------------------------------------------------------

export function watchlist() {
  return read(KEYS.watchlist, []);
}

export function inWatchlist(id) {
  return watchlist().some((t) => t.id === id);
}

export function toggleWatchlist(title) {
  const list = watchlist();
  const i = list.findIndex((t) => t.id === title.id);
  if (i >= 0) list.splice(i, 1);
  else list.unshift({ ...summary(title), addedAt: Date.now() });
  write(KEYS.watchlist, list);
  return i < 0;
}

// ---- Player settings --------------------------------------------------------

export const DEFAULT_SETTINGS = {
  quality: '',
  speed: 1,
  skip: 10,
  subtitleAppearance: 'standard',
  looks: 'standard',
  fit: 'fit',
  sound: 'standard',
  volumeBoost: 1,
  cc: 'off',
  volume: 1,
  muted: false,
  playback: { autoNext: true, resume: true, autoFallback: true, loop: false },
  controls: {
    size: 100,
    stay: 3,
    finishTime: true,
    timeZone: 'local',
    language: 'en',
    swipe: true,
    fullscreenOnRotate: true,
  },
};

export function loadSettings(serverDefaults = {}) {
  const saved = read(KEYS.settings, {});
  const base = structuredClone(DEFAULT_SETTINGS);
  if (serverDefaults.skipSeconds) base.skip = Number(serverDefaults.skipSeconds);
  if (serverDefaults.language) base.controls.language = serverDefaults.language;
  return {
    ...base,
    ...saved,
    playback: { ...base.playback, ...(saved.playback || {}) },
    controls: { ...base.controls, ...(saved.controls || {}) },
  };
}

export function saveSettings(settings) {
  write(KEYS.settings, settings);
}
