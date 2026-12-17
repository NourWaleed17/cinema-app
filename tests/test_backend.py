import asyncio
import base64
import importlib.util
import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from reelhouse import app as app_module
from reelhouse.cache import TTLCache
from reelhouse.config import load_config, parse_config
from reelhouse.providers import fill_template
from reelhouse.registry import Registry

ROOT = Path(__file__).resolve().parent.parent
SAMPLE = {"providers": [{"name": "Sample Library", "type": "sample"}]}


def run(coro):
    return asyncio.run(coro)


@pytest.fixture
def client(monkeypatch):
    def make(config=SAMPLE):
        monkeypatch.setenv("PROVIDERS_CONFIG", json.dumps(config))
        app_module._state.clear()
        return TestClient(app_module.create_app())

    return make


# ---- config -----------------------------------------------------------------

def test_parse_config_ignores_comments_and_trailing_commas():
    cfg = parse_config('{ // note\n "_comment": "x", "providers": [{"name": "A", "baseUrl": "https://x.example/api", /* c */ "_comment": 1,}], }')
    assert cfg == {"providers": [{"name": "A", "baseUrl": "https://x.example/api"}]}


def test_config_precedence_env_per_environment_then_secret_then_file(tmp_path):
    a = json.dumps({"providers": [{"name": "A"}]})
    b = base64.b64encode(json.dumps({"providers": [{"name": "B"}]}).encode()).decode()
    cfg, src = load_config({"VERCEL_ENV": "preview", "PROVIDERS_CONFIG_PREVIEW": a, "PROVIDERS_CONFIG": b})
    assert (cfg["providers"][0]["name"], src) == ("A", "env:PROVIDERS_CONFIG_PREVIEW")
    cfg, src = load_config({"VERCEL_ENV": "production", "PROVIDERS_CONFIG": b})
    assert (cfg["providers"][0]["name"], src) == ("B", "env:PROVIDERS_CONFIG")
    f = tmp_path / "c.json"
    f.write_text('{"providers": [{"name": "F"}]}')
    cfg, src = load_config({"PROVIDERS_CONFIG_FILE": str(f)})
    assert cfg["providers"][0]["name"] == "F"


def test_committed_example_config_has_no_real_urls():
    cfg = parse_config((ROOT / "providers.config.example.json").read_text())
    for p in cfg["providers"]:
        assert not p.get("baseUrl")
        for s in p.get("sources", []):
            for key in ("url", "movieUrl", "episodeUrl"):
                assert not s.get(key, "").startswith("http"), s


# ---- cache / templates ------------------------------------------------------

def test_cache_coalesces_and_expires():
    async def go():
        cache = TTLCache(ttl=0.02)
        calls = 0

        async def fn():
            nonlocal calls
            calls += 1
            await asyncio.sleep(0.005)
            return calls

        assert await asyncio.gather(cache.wrap("k", fn), cache.wrap("k", fn)) == [1, 1]
        assert await cache.wrap("k", fn) == 1
        await asyncio.sleep(0.03)
        assert await cache.wrap("k", fn) == 2

    run(go())


def test_fill_template_leaves_player_placeholders():
    url = fill_template("{baseUrl}/tv/{ids.imdb}/{season}/{episode}?q={quality}&cc={cc}",
                        {"baseUrl": "http://nas.local/", "ids": {"imdb": "tt1"}, "season": 1, "episode": 2})
    assert url == "http://nas.local/tv/tt1/1/2?q={quality}&cc={cc}"


# ---- registry ---------------------------------------------------------------

def test_registry_filters_and_counts():
    r = Registry(SAMPLE)
    assert run(r.browse({"limit": 200}))["total"] > 150
    assert all(t["type"] == "tv" for t in run(r.browse({"type": "tv", "limit": 200}))["results"])
    high = run(r.browse({"min_rating": "8.8", "sort": "rating"}))["results"]
    assert high and all(t["rating"] >= 8.8 for t in high)
    assert all(1990 <= t["year"] <= 1999 for t in run(r.browse({"year": "1990-1999"}))["results"])
    drama = next(g for g in run(r.genres()) if g["name"] == "Drama")
    assert drama["count"] == drama["movieCount"] + drama["tvCount"]
    assert next(c for c in run(r.collections()) if c["id"] == "ember-saga")["count"] == 8


def test_sample_catalog_is_identical_across_instances():
    a, b = Registry(SAMPLE), Registry(SAMPLE)
    ids = lambda r: [t["id"] + t["title"] for t in run(r.titles())]  # noqa: E731
    assert ids(a) == ids(b)


def test_template_sources_in_config_order_and_unproxied():
    r = Registry({"providers": [
        {"name": "Sample", "type": "sample", "capabilities": ["catalog"]},
        {"name": "Off", "type": "template", "enabled": False, "sources": [{"name": "X", "url": "http://x/{id}"}]},
        {"name": "NAS", "type": "template", "baseUrl": "http://nas.local", "subs": [{"lang": "en", "label": "English"}],
         "sources": [
             {"name": "A", "quality": "1080p", "player": "video", "movieUrl": "{baseUrl}/m/{id}.mp4?q={quality}", "episodeUrl": "{baseUrl}/s/{id}/{season}/{episode}.mp4"},
             {"name": "B", "player": "iframe", "url": "https://embed.example/{id}"},
             {"name": "Needs IMDb", "url": "{baseUrl}/{ids.imdb}"},
         ]},
    ]})
    movie = run(r.sources("s0001"))
    assert [s["name"] for s in movie] == ["A", "B"]
    assert movie[0]["url"] == "http://nas.local/m/s0001.mp4?q={quality}"
    assert movie[1]["url"] == "https://embed.example/s0001" and movie[1]["player"] == "iframe"
    assert movie[0]["subs"][0]["lang"] == "en"
    tv = run(r.browse({"type": "tv", "limit": 1}))["results"][0]
    assert run(r.sources(tv["id"], 1, 2))[0]["url"] == f"http://nas.local/s/{tv['id']}/1/2.mp4"


def test_failing_provider_does_not_break_others():
    r = Registry({"providers": [{"name": "Sample", "type": "sample"},
                                {"name": "Broken", "type": "http", "baseUrl": "http://127.0.0.1:1", "timeoutMs": 500}]})
    assert len(run(r.browse({"limit": 5}))["results"]) == 5
    assert "Broken" in r.status()["errors"]


# ---- HTTP API -----------------------------------------------------------------

def test_api_endpoints_and_cors(client):
    c = client()
    h = {"Origin": "http://tv.local"}
    res = c.get("/api/search?q=ember", headers=h)
    assert res.status_code == 200 and res.headers["access-control-allow-origin"] == "*"
    assert len(res.json()["results"]) >= 8
    assert all(t["year"] == 2001 for t in c.get("/api/search?q=ember&year=2001").json()["results"])
    assert len(c.get("/api/browse?genre=Drama&limit=3").json()["results"]) == 3
    assert len(c.get("/api/genres").json()) >= 10
    assert c.get("/api/title/s0001").json()["id"] == "s0001"
    srcs = c.get("/api/title/s0001/sources").json()["sources"]
    assert srcs[0]["name"] == "Sample Direct" and srcs[0]["url"].startswith("/sample-media/")
    assert c.get("/api/title/nope").status_code == 404
    assert c.get("/api/nope").json() == {"error": "Not found"}
    assert c.get("/api/sample-art/poster/s0001.svg").headers["content-type"].startswith("image/svg+xml")
    assert c.get("/api/providers").json()["configSource"] == "env:PROVIDERS_CONFIG"
    pre = c.options("/api/genres", headers={**h, "Access-Control-Request-Method": "GET"})
    assert pre.status_code == 200


def test_http_provider_round_trip_with_auth_header(client):
    """A second registry reads the first app over HTTP: the documented shapes work end to end."""
    api = client()
    seen = []

    class Upstream(BaseHTTPRequestHandler):
        routes = {"/titles": "/api/browse?limit=200", "/search?q=salt": "/api/search?q=salt",
                  "/titles/s0002": "/api/title/s0002", "/titles/s0002/sources": "/api/title/s0002/sources"}

        def do_GET(self):
            seen.append(self.headers.get("X-Api-Key"))
            target = self.routes.get(self.path)
            if not target:
                self.send_response(404)
                self.end_headers()
                return
            body = api.get(target).json()
            payload = json.dumps(body["sources"] if "sources" in body else body).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(payload)

        def log_message(self, *a):
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Upstream)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        r = Registry({"providers": [{"name": "Remote", "type": "http", "baseUrl": f"http://127.0.0.1:{server.server_port}",
                                     "authHeader": {"name": "X-Api-Key", "value": "secret"}}]})
        assert len(run(r.titles())) > 150
        assert run(r.search("salt"))
        assert run(r.details("s0002"))["id"] == "s0002"
        assert len(run(r.sources("s0002"))) == 4
        assert set(seen) == {"secret"}
    finally:
        server.shutdown()


# ---- Vercel entry point -----------------------------------------------------------

def test_vercel_entry_exports_asgi_app_and_lambda_handler(monkeypatch):
    monkeypatch.setenv("PROVIDERS_CONFIG", json.dumps(SAMPLE))
    spec = importlib.util.spec_from_file_location("api_index", ROOT / "api" / "index.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    assert asyncio.iscoroutinefunction(type(mod.app).__call__)  # ASGI: what Vercel serves
    assert TestClient(mod.app).get("/api/genres").status_code == 200
    event = {"version": "2.0", "routeKey": "$default", "rawPath": "/api/genres", "rawQueryString": "",
             "headers": {"host": "x"}, "requestContext": {"http": {"method": "GET", "path": "/api/genres", "sourceIp": "1.1.1.1"},
                                                          "stage": "$default"}, "isBase64Encoded": False}
    assert mod.lambda_handler(event, None)["statusCode"] == 200  # AWS Lambda via Mangum


def test_vercel_json_rewrites():
    cfg = json.loads((ROOT / "vercel.json").read_text())
    assert cfg["outputDirectory"] == "public"
    assert cfg["rewrites"][0] == {"source": "/api/:path*", "destination": "/api/index"}
    assert cfg["rewrites"][1]["destination"] == "/index.html"


def test_http_provider_optional_headers():
    from reelhouse.providers import HttpProvider
    base = {"name": "h", "type": "http", "baseUrl": "https://media.example.test"}
    assert HttpProvider(base).headers() == {"Accept": "application/json"}
    p = HttpProvider({**base, "headers": {"X-Client": "reelhouse", "Accept-Language": "en"},
                      "authHeader": {"name": "X-Client", "value": "token"}})
    h = p.headers()
    assert h["Accept-Language"] == "en" and h["X-Client"] == "token"
    with pytest.raises(ValueError):
        HttpProvider({**base, "headers": ["nope"]}).headers()
