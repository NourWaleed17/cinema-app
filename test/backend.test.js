import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { parseConfig } from '../server/config.js';
import { TTLCache } from '../server/cache.js';
import { Registry } from '../server/registry.js';
import { fillTemplate } from '../server/providers/MediaProvider.js';
import { createApp } from '../server/index.js';

const sampleConfig = { providers: [{ name: 'Sample Library', type: 'sample' }] };

function listen(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => resolve(server));
  });
}

test('config parser ignores _comment keys and tolerates comments and trailing commas', () => {
  const cfg = parseConfig(`{
    // a note
    "_comment": "ignored",
    "providers": [{ "name": "A", "baseUrl": "https://x.example/api", /* inline */ "_comment": "x", }],
  }`);
  assert.deepEqual(cfg, { providers: [{ name: 'A', baseUrl: 'https://x.example/api' }] });
});

test('TTL cache coalesces concurrent calls and expires entries', async () => {
  const cache = new TTLCache({ ttlMs: 20 });
  let calls = 0;
  const fn = async () => ++calls;
  const [a, b] = await Promise.all([cache.wrap('k', fn), cache.wrap('k', fn)]);
  assert.equal(a, 1);
  assert.equal(b, 1);
  assert.equal(await cache.wrap('k', fn), 1);
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(await cache.wrap('k', fn), 2);
});

test('fillTemplate fills known placeholders and leaves player placeholders', () => {
  const url = fillTemplate('{baseUrl}/tv/{ids.imdb}/{season}/{episode}?q={quality}&cc={cc}', {
    baseUrl: 'http://nas.local/', ids: { imdb: 'tt1' }, season: 1, episode: 2,
  });
  assert.equal(url, 'http://nas.local/tv/tt1/1/2?q={quality}&cc={cc}');
});

test('registry browses, filters and counts the sample catalog', async () => {
  const r = new Registry(sampleConfig);
  const all = await r.browse({ limit: 200 });
  assert.ok(all.total > 150);
  const tv = await r.browse({ type: 'tv', limit: 200 });
  assert.ok(tv.results.every((t) => t.type === 'tv'));
  const high = await r.browse({ min_rating: 8.8, sort: 'rating' });
  assert.ok(high.results.length > 0 && high.results.every((t) => t.rating >= 8.8));
  const decade = await r.browse({ year: '1990-1999' });
  assert.ok(decade.results.every((t) => t.year >= 1990 && t.year <= 1999));
  const genres = await r.genres();
  const drama = genres.find((g) => g.name === 'Drama');
  assert.equal(drama.count, drama.movieCount + drama.tvCount);
  const cols = await r.collections();
  assert.equal(cols.find((c) => c.id === 'ember-saga').count, 8);
});

test('template provider adds servers from config; disabled entries are skipped', async () => {
  const r = new Registry({
    providers: [
      { name: 'Sample', type: 'sample', capabilities: ['catalog'] },
      { name: 'Off', type: 'template', enabled: false, sources: [{ name: 'X', url: 'http://x/{id}' }] },
      {
        name: 'NAS', type: 'template', baseUrl: 'http://nas.local',
        subs: [{ lang: 'en', label: 'English' }],
        sources: [
          { name: 'NAS 1080p', quality: '1080p', type: 'dedicated', player: 'video', movieUrl: '{baseUrl}/m/{id}.mp4?q={quality}', episodeUrl: '{baseUrl}/s/{id}/{season}/{episode}.mp4' },
          { name: 'Needs IMDb', url: '{baseUrl}/{ids.imdb}' },
        ],
      },
    ],
  });
  const movie = await r.sources('s0001');
  assert.deepEqual(movie.map((s) => s.name), ['NAS 1080p']);
  assert.equal(movie[0].url, 'http://nas.local/m/s0001.mp4?q={quality}');
  assert.equal(movie[0].subs[0].lang, 'en');
  const tv = (await r.browse({ type: 'tv', limit: 1 })).results[0];
  const ep = await r.sources(tv.id, { season: 1, episode: 2 });
  assert.equal(ep[0].url, `http://nas.local/s/${tv.id}/1/2.mp4`);
});

test('a failing provider does not break the others', async () => {
  const r = new Registry({
    providers: [
      { name: 'Sample', type: 'sample' },
      { name: 'Broken', type: 'http', baseUrl: 'http://127.0.0.1:1', timeoutMs: 500 },
    ],
  });
  const res = await r.browse({ limit: 5 });
  assert.equal(res.results.length, 5);
  assert.ok(r.status().errors.Broken);
});

test('HTTP API endpoints, CORS and the HttpProvider round trip', async () => {
  const server = await listen(createApp({ config: sampleConfig }));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const get = async (path) => {
      const res = await fetch(base + path, { headers: { Origin: 'http://tv.local' } });
      return { status: res.status, cors: res.headers.get('access-control-allow-origin'), body: await res.json() };
    };
    const search = await get('/api/search?q=ember');
    assert.equal(search.status, 200);
    assert.equal(search.cors, 'http://tv.local');
    assert.ok(search.body.results.length >= 8);
    const filtered = await get('/api/search?q=ember&year=2001');
    assert.ok(filtered.body.results.every((t) => t.year === 2001));
    assert.equal((await get('/api/browse?genre=Drama&limit=3')).body.results.length, 3);
    assert.ok((await get('/api/genres')).body.length >= 10);
    const title = await get('/api/title/s0001');
    assert.equal(title.body.id, 's0001');
    const sources = await get('/api/title/s0001/sources');
    assert.equal(sources.body.sources[0].name, 'Sample Direct');
    assert.equal((await get('/api/title/nope')).status, 404);

    // A second instance using HttpProvider against the first: same shapes end to end.
    const upstream = http.createServer(async (req, res) => {
      assert.equal(req.headers['x-api-key'], 'secret');
      const map = { '/titles': '/api/browse?limit=200', '/search?q=salt': '/api/search?q=salt', '/titles/s0002': '/api/title/s0002', '/titles/s0002/sources': '/api/title/s0002/sources' };
      const target = map[req.url];
      if (!target) return res.writeHead(404).end('{}');
      const body = await (await fetch(base + target)).json();
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(body.sources ? body.sources : body));
    });
    await new Promise((r) => upstream.listen(0, '127.0.0.1', r));
    const r = new Registry({
      providers: [{ name: 'Remote', type: 'http', baseUrl: `http://127.0.0.1:${upstream.address().port}`, authHeader: { name: 'X-Api-Key', value: 'secret' } }],
    });
    try {
      assert.ok((await r.titles()).length > 150);
      assert.ok((await r.search('salt')).length > 0);
      assert.equal((await r.details('s0002')).id, 's0002');
      assert.equal((await r.sources('s0002')).length, 4);
    } finally {
      upstream.close();
    }
  } finally {
    server.close();
  }
});

test('proxy mode streams through the server with the auth header', async () => {
  let seenAuth = null;
  const media = http.createServer((req, res) => {
    seenAuth = req.headers.authorization;
    res.writeHead(req.headers.range ? 206 : 200, { 'content-type': 'video/mp4', 'accept-ranges': 'bytes' });
    res.end('VIDEO');
  });
  await new Promise((r) => media.listen(0, '127.0.0.1', r));
  const mediaBase = `http://127.0.0.1:${media.address().port}`;
  const server = await listen(createApp({
    config: {
      providers: [
        { name: 'Sample', type: 'sample', capabilities: ['catalog'] },
        { name: 'Private', type: 'template', proxy: true, authHeader: { name: 'Authorization', value: 'Bearer t0k' }, sources: [{ name: 'P', player: 'video', url: `${mediaBase}/{id}.mp4` }] },
      ],
    },
  }));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const { sources } = await (await fetch(`${base}/api/title/s0001/sources`)).json();
    assert.match(sources[0].url, /^\/api\/stream\/[0-9a-f]{32}$/);
    const res = await fetch(base + sources[0].url, { headers: { Range: 'bytes=0-' } });
    assert.equal(res.status, 206);
    assert.equal(await res.text(), 'VIDEO');
    assert.equal(seenAuth, 'Bearer t0k');
  } finally {
    server.close();
    media.close();
  }
});
