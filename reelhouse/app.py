"""FastAPI app. Stateless apart from the module-level registry/cache, which
lives for the lifetime of one serverless instance (no startup hooks)."""
from __future__ import annotations

import hashlib
import json
import logging

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response

from .config import load_config
from .registry import Registry
from .sample_art import backdrop_svg, poster_svg

log = logging.getLogger("reelhouse")

# Module scope: built lazily on the first request of each cold-start instance.
_state: dict = {}


def get_registry() -> Registry:
    """Return the registry, rebuilding it if the config changed (local dev edits the file)."""
    config, source = load_config()
    digest = hashlib.sha256(json.dumps(config, sort_keys=True).encode()).hexdigest()
    if _state.get("digest") != digest:
        _state.update(digest=digest, registry=Registry(config), config=config, source=source)
    return _state["registry"]


def create_app() -> FastAPI:
    config, _ = load_config()
    origins = (config.get("settings") or {}).get("corsOrigins") or ["*"]

    app = FastAPI(title="Reelhouse API", version="2.0.0", docs_url="/api/docs", openapi_url="/api/openapi.json", redoc_url=None)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"] if "*" in origins else origins,
        allow_methods=["GET", "OPTIONS"],
        allow_headers=["*"],
    )

    @app.exception_handler(Exception)
    async def provider_error(request: Request, exc: Exception):
        log.exception("unhandled error")
        return JSONResponse({"error": str(exc) or "Provider error"}, status_code=502)

    @app.get("/api/search")
    async def search(q: str = "", genre: str = "", year: str = "", type: str = "", sort: str = "", page: int = 1, limit: int = 40):
        if not q.strip() and not genre and not year and not type:
            return {"query": q, "page": 1, "pageSize": 0, "total": 0, "results": []}
        result = await get_registry().browse({"q": q.strip(), "genre": genre, "year": year, "type": type, "sort": sort, "page": page, "limit": limit})
        return {"query": q, **result}

    @app.get("/api/browse")
    async def browse(
        genre: str = "", year: str = "", type: str = "", sort: str = "", min_rating: str = "", uhd: str = "",
        award: str = "", collection: str = "", released_on: str = "", page: int = 1, limit: int = 40,
    ):
        return await get_registry().browse({
            "genre": genre, "year": year, "type": type, "sort": sort, "min_rating": min_rating, "uhd": uhd,
            "award": award, "collection": collection, "released_on": released_on, "page": page, "limit": limit,
        })

    @app.get("/api/genres")
    async def genres():
        return await get_registry().genres()

    @app.get("/api/collections")
    async def collections():
        return await get_registry().collections()

    @app.get("/api/title/{id}")
    async def title(id: str):
        t = await get_registry().details(id)
        if t is None:
            raise HTTPException(404, "Title not found")
        return t

    @app.get("/api/title/{id}/sources")
    async def sources(id: str, season: int | None = Query(None, ge=1), episode: int | None = Query(None, ge=1)):
        """Raw source URLs straight from the config/providers. Nothing is proxied."""
        found = await get_registry().sources(id, season, episode)
        if found is None:
            raise HTTPException(404, "Title not found")
        return {"id": id, "season": season, "episode": episode, "sources": found}

    @app.get("/api/providers")
    async def providers():
        return {**get_registry().status(), "configSource": _state.get("source")}

    @app.get("/api/settings")
    async def settings():
        get_registry()
        s = _state["config"].get("settings") or {}
        return {"player": s.get("player") or {}, "appName": s.get("appName") or "Reelhouse"}

    @app.get("/api/sample-art/{kind}/{file}")
    async def sample_art(kind: str, file: str):
        t = await get_registry().details(file.removesuffix(".svg"))
        if t is None or kind not in ("poster", "backdrop"):
            raise HTTPException(404)
        svg = backdrop_svg(t) if kind == "backdrop" else poster_svg(t)
        return Response(svg, media_type="image/svg+xml", headers={"Cache-Control": "public, max-age=86400, s-maxage=86400"})

    @app.exception_handler(HTTPException)
    async def http_error(request: Request, exc: HTTPException):
        return JSONResponse({"error": exc.detail or "Not found"}, status_code=exc.status_code)

    @app.api_route("/api/{rest:path}", methods=["GET", "POST", "PUT", "DELETE", "PATCH"])
    async def not_found(rest: str):
        return JSONResponse({"error": "Not found"}, status_code=404)

    return app
