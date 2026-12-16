import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { loadConfigFile } from './config.js';
import { Registry } from './registry.js';
import { backdropSvg, posterSvg } from './sampleArt.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'public');
export const DEFAULT_CONFIG_PATH = process.env.PROVIDERS_CONFIG || path.join(ROOT, 'providers.config.json');

/**
 * Build the app. `config` may be passed directly (tests); otherwise it is
 * read from providers.config.json and reloaded when that file changes.
 */
export function createApp({ config, configPath = DEFAULT_CONFIG_PATH, watch = false } = {}) {
  let current = config ?? loadConfigFile(configPath);
  let registry = new Registry(current);

  if (watch && !config) {
    let timer;
    fs.watch(configPath, () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        try {
          current = loadConfigFile(configPath);
          registry = new Registry(current);
          console.log(`Reloaded ${path.basename(configPath)}: ${registry.providers.map((p) => p.name).join(', ') || 'no providers enabled'}`);
        } catch (err) {
          console.error(`Could not reload ${configPath}: ${err.message} (keeping the previous configuration)`);
        }
      }, 200);
    });
  }

  const app = express();
  app.disable('x-powered-by');

  const settings = () => current.settings || {};
  const corsOrigins = settings().corsOrigins;
  app.use('/api', cors({ origin: !corsOrigins || corsOrigins.includes('*') ? true : corsOrigins }));

  const api = express.Router();
  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

  api.get('/search', wrap(async (req, res) => {
    const { q = '', genre, year, type, sort, page, limit } = req.query;
    if (!String(q).trim() && !genre && !year && !type) return res.json({ query: q, page: 1, pageSize: 0, total: 0, results: [] });
    const result = await registry.browse({ q: String(q).trim() || undefined, genre, year, type, sort, page, limit });
    res.json({ query: q, ...result });
  }));

  api.get('/browse', wrap(async (req, res) => {
    const allowed = ['genre', 'year', 'type', 'sort', 'min_rating', 'uhd', 'award', 'collection', 'released_on', 'page', 'limit'];
    const filters = Object.fromEntries(allowed.filter((k) => req.query[k] !== undefined && req.query[k] !== '').map((k) => [k, String(req.query[k])]));
    res.json(await registry.browse(filters));
  }));

  api.get('/genres', wrap(async (req, res) => {
    res.json(await registry.genres());
  }));

  api.get('/collections', wrap(async (req, res) => {
    res.json(await registry.collections());
  }));

  api.get('/title/:id', wrap(async (req, res) => {
    const title = await registry.details(req.params.id);
    if (!title) return res.status(404).json({ error: 'Title not found' });
    res.json(title);
  }));

  api.get('/title/:id/sources', wrap(async (req, res) => {
    const { season, episode } = req.query;
    const sources = await registry.sources(req.params.id, { season, episode });
    if (!sources) return res.status(404).json({ error: 'Title not found' });
    res.json({ id: req.params.id, season: season ? Number(season) : null, episode: episode ? Number(episode) : null, sources: sources.map((s) => proxied(s, registry)) });
  }));

  api.get('/stream/:token', wrap(async (req, res) => {
    const entry = streamTokens.get(req.params.token);
    if (!entry) return res.status(404).json({ error: 'Unknown or expired stream token' });
    const headers = { ...entry.headers };
    if (req.headers.range) headers.Range = req.headers.range;
    const upstream = await fetch(entry.url, { headers });
    res.status(upstream.status);
    for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'last-modified', 'etag']) {
      const v = upstream.headers.get(h);
      if (v) res.setHeader(h, v);
    }
    if (!upstream.body) return res.end();
    const body = Readable.fromWeb(upstream.body);
    req.on('close', () => body.destroy());
    body.pipe(res);
  }));

  api.get('/providers', (req, res) => res.json(registry.status()));

  api.get('/settings', (req, res) => res.json({ player: settings().player || {}, appName: settings().appName || 'Reelhouse' }));

  api.use((req, res) => res.status(404).json({ error: 'Not found' }));
  // eslint-disable-next-line no-unused-vars
  api.use((err, req, res, next) => {
    console.error(err);
    res.status(502).json({ error: err.message || 'Provider error' });
  });

  app.use('/api', api);

  // Artwork for the sample catalog.
  app.get('/sample-art/:kind/:file', wrap(async (req, res) => {
    const id = req.params.file.replace(/\.svg$/, '');
    const title = await registry.details(id);
    if (!title) return res.status(404).end();
    res.type('image/svg+xml').set('Cache-Control', 'public, max-age=86400');
    res.send(req.params.kind === 'backdrop' ? backdropSvg(title) : posterSvg(title));
  }));

  app.get('/vendor/hls.min.js', (req, res) => res.sendFile(path.join(ROOT, 'node_modules/hls.js/dist/hls.min.js')));
  app.use(express.static(PUBLIC, { index: false, maxAge: '1h' }));

  // Single-page app: every other GET returns the shell.
  app.get('*', (req, res) => res.sendFile(path.join(PUBLIC, 'index.html')));

  return app;
}

/**
 * Sources from a provider with "proxy": true are rewritten to /api/stream/…
 * so the server can add the provider's auth header. Only native video is
 * proxied; embedded pages and HLS playlists (relative segment URLs) are not.
 */
const streamTokens = new Map();
function proxied(source, registry) {
  const provider = registry.providers.find((p) => p.name === source.provider);
  const auth = provider?.config.authHeader;
  if (!provider?.config.proxy || source.player !== 'video' || /\.m3u8(\?|$)/i.test(source.url)) return source;
  const url = source.url.replace(/\{quality\}/g, encodeURIComponent(source.quality)).replace(/\{cc\}/g, '');
  const token = crypto.createHash('sha256').update(url).digest('hex').slice(0, 32);
  streamTokens.delete(token);
  streamTokens.set(token, { url, headers: auth?.name && auth?.value ? { [auth.name]: auth.value } : {} });
  if (streamTokens.size > 5000) streamTokens.delete(streamTokens.keys().next().value);
  // {quality} / {cc} in a proxied URL cannot be filled by the player any more.
  return { ...source, url: `/api/stream/${token}`, qualities: [], cors: true };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const config = loadConfigFile(DEFAULT_CONFIG_PATH);
  const app = createApp({ watch: true });
  const port = Number(process.env.PORT || config.settings?.port || 8080);
  const host = process.env.HOST || config.settings?.host || '0.0.0.0';
  app.listen(port, host, () => {
    console.log(`Reelhouse running at http://localhost:${port} (listening on ${host})`);
    console.log(`Providers from ${DEFAULT_CONFIG_PATH}`);
  });
}
