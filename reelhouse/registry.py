"""Loads enabled providers from the config and merges/caches their results."""
from __future__ import annotations

import asyncio
import json
import logging

from .cache import TTLCache
from .providers import PROVIDER_TYPES, MediaProvider
from .schema import normalize_source, normalize_title

log = logging.getLogger("reelhouse")

SORTS = {
    "popularity": (lambda t: -t["popularity"],),
    "rating": (lambda t: (-t["rating"], -t["popularity"]),),
    "added": (lambda t: t["addedAt"], True),
    "year": (lambda t: (-t["year"], -t["popularity"]),),
    "title": (lambda t: t["title"].lower(),),
}


def _sort(items: list[dict], key: str | None) -> list[dict]:
    spec = SORTS.get(key or "")
    if not spec:
        return items
    return sorted(items, key=spec[0], reverse=len(spec) > 1 and spec[1])


def _truthy(v) -> bool:
    return v in (True, 1, "1", "true", "yes")


class Registry:
    def __init__(self, config: dict) -> None:
        settings = config.get("settings") or {}
        self.cache = TTLCache(ttl=float(settings.get("cacheTtlSeconds", 300)), max_entries=int(settings.get("cacheMaxEntries", 1000)))
        self.sources_ttl = float(settings.get("sourcesCacheTtlSeconds", 60))
        self.providers: list[MediaProvider] = []
        self.errors: dict[str, str] = {}
        self.owner: dict[str, MediaProvider] = {}
        for entry in config.get("providers") or []:
            if entry.get("enabled") is False:
                continue
            name = entry.get("name") or entry.get("type") or "(unnamed)"
            cls = PROVIDER_TYPES.get(entry.get("type"))
            if cls is None:
                self.errors[name] = f'Unknown provider type "{entry.get("type")}"'
                continue
            try:
                self.providers.append(cls(entry))
            except Exception as exc:  # bad config for one provider must not take the app down
                self.errors[name] = str(exc)

    @property
    def catalog_providers(self) -> list[MediaProvider]:
        return [p for p in self.providers if p.has("catalog")]

    @property
    def source_providers(self) -> list[MediaProvider]:
        return [p for p in self.providers if p.has("sources")]

    async def _fan_out(self, providers, call):
        """Call every provider concurrently; keep successes, record failures."""
        results = await asyncio.gather(*(call(p) for p in providers), return_exceptions=True)
        ok = []
        for p, r in zip(providers, results):
            if isinstance(r, BaseException):
                self.errors[p.name] = str(r) or type(r).__name__
                log.warning("provider %s failed: %r", p.name, r)
            else:
                self.errors.pop(p.name, None)
                ok.append((p, r))
        return ok

    def _merge(self, results) -> list[dict]:
        seen: dict[str, dict] = {}
        for provider, items in results:
            for raw in items or []:
                try:
                    t = normalize_title(raw, provider.name)
                except ValueError as exc:
                    log.warning("%s", exc)
                    continue
                if t["id"] not in seen:
                    seen[t["id"]] = t
                    self.owner.setdefault(t["id"], provider)
        return list(seen.values())

    async def titles(self) -> list[dict]:
        async def load():
            return self._merge(await self._fan_out(self.catalog_providers, lambda p: p.get_titles()))

        return await self.cache.wrap("titles", load)

    async def search(self, query: str) -> list[dict]:
        q = (query or "").strip()
        if not q:
            return []

        async def load():
            merged = self._merge(await self._fan_out(self.catalog_providers, lambda p: p.search(q)))
            return _sort(merged, "popularity")

        return await self.cache.wrap(f"search:{q.lower()}", load)

    async def browse(self, filters: dict) -> dict:
        """Filters: q, genre, year ("1994" or "1990-1999"), type, sort, min_rating, uhd, award,
        collection, released_on ("MM-DD"), page, limit."""
        clean = {k: v for k, v in filters.items() if v not in (None, "")}
        key = "browse:" + json.dumps(clean, sort_keys=True)

        async def load():
            providers = self.catalog_providers
            native = [r for r in await self._fan_out(providers, lambda p: p.browse(clean)) if r[1] is not None]
            if providers and len(native) == len(providers):
                items = self._merge([(p, v if isinstance(v, list) else v.get("results", [])) for p, v in native])
                total = sum(v.get("total", 0) for _, v in native if isinstance(v, dict)) or None
                return paginate(items, clean, total)
            base = await self.search(clean["q"]) if clean.get("q") else await self.titles()
            return paginate(apply_filters(base, clean), clean)

        return await self.cache.wrap(key, load)

    async def details(self, id: str) -> dict | None:
        async def load():
            await self.titles()
            owner = self.owner.get(str(id))
            candidates = [owner] if owner else self.catalog_providers
            for provider, raw in await self._fan_out(candidates, lambda p: p.get_title_details(id)):
                if raw:
                    return normalize_title(raw, provider.name)
            return None

        return await self.cache.wrap(f"title:{id}", load)

    async def sources(self, id: str, season: int | None = None, episode: int | None = None) -> list[dict] | None:
        """Raw stream sources from every sources-capable provider, in config order.
        URLs are returned untouched: the browser fetches them directly."""

        async def load():
            title = await self.details(id)
            if title is None:
                return None
            results = await self._fan_out(
                self.source_providers,
                lambda p: p.get_stream_sources(id, title=title, season=season, episode=episode),
            )
            out = []
            for provider, items in results:
                for raw in items or []:
                    src = normalize_source(raw, provider.name)
                    if src:
                        out.append(src)
            return out

        return await self.cache.wrap(f"sources:{id}:{season or ''}:{episode or ''}", load, self.sources_ttl)

    async def genres(self) -> list[dict]:
        async def load():
            counts: dict[str, dict] = {}

            def bump(name, movies, tv):
                g = counts.setdefault(name, {"name": name, "count": 0, "movieCount": 0, "tvCount": 0})
                g["movieCount"] += movies
                g["tvCount"] += tv
                g["count"] = g["movieCount"] + g["tvCount"]

            native_providers = set()
            for provider, items in await self._fan_out(self.catalog_providers, lambda p: p.get_genres()):
                if isinstance(items, list):
                    native_providers.add(provider.name)
                    for g in items:
                        bump(g["name"], int(g.get("movieCount", g.get("count", 0))), int(g.get("tvCount", 0)))
            for t in await self.titles():
                owner = self.owner.get(t["id"])
                if owner and owner.name in native_providers:
                    continue
                for g in t["genres"]:
                    bump(g, int(t["type"] == "movie"), int(t["type"] == "tv"))
            return sorted(counts.values(), key=lambda g: g["name"].lower())

        return await self.cache.wrap("genres", load)

    async def collections(self) -> list[dict]:
        async def load():
            groups: dict[str, dict] = {}
            for t in await self.titles():
                if t["collection"]:
                    g = groups.setdefault(t["collection"]["id"], {**t["collection"], "titles": []})
                    g["titles"].append(t)
            out = []
            for g in groups.values():
                titles = sorted(g["titles"], key=lambda t: t["year"])
                out.append({
                    "id": g["id"], "name": g["name"], "count": len(titles),
                    "poster": titles[0]["poster"], "backdrop": titles[0]["backdrop"],
                    "rating": round(sum(t["rating"] for t in titles) / len(titles), 1),
                    "years": [titles[0]["year"], titles[-1]["year"]], "titles": titles,
                })
            return sorted(out, key=lambda c: -c["count"])

        return await self.cache.wrap("collections", load)

    def status(self) -> dict:
        return {
            "providers": [
                {"name": p.name, "type": p.config.get("type"), "capabilities": sorted(p.capabilities), "error": self.errors.get(p.name)}
                for p in self.providers
            ],
            "errors": dict(self.errors),
            "cache": self.cache.stats(),
        }


def apply_filters(items: list[dict], f: dict) -> list[dict]:
    out = items
    if f.get("type") in ("movie", "tv"):
        out = [t for t in out if t["type"] == f["type"]]
    if f.get("genre"):
        g = str(f["genre"]).lower()
        out = [t for t in out if any(x.lower() == g for x in t["genres"])]
    if f.get("year"):
        parts = str(f["year"]).split("-")
        try:
            lo = int(parts[0])
            hi = int(parts[1]) if len(parts) > 1 and parts[1] else lo
            out = [t for t in out if lo <= t["year"] <= hi]
        except ValueError:
            pass
    if f.get("min_rating"):
        try:
            minimum = float(f["min_rating"])
            out = [t for t in out if t["rating"] >= minimum]
        except ValueError:
            pass
    if _truthy(f.get("uhd")):
        out = [t for t in out if t["is4k"]]
    if _truthy(f.get("award")):
        out = [t for t in out if t["awards"]]
    if f.get("collection"):
        out = [t for t in out if t["collection"] and t["collection"]["id"] == f["collection"]]
    if f.get("released_on"):
        out = [t for t in out if t["releaseDate"][5:10] == f["released_on"]]
    sort = f.get("sort") or (None if f.get("q") else "popularity")
    return _sort(out, sort)


def paginate(items: list[dict], f: dict, total: int | None = None) -> dict:
    try:
        limit = min(max(int(f.get("limit") or 40), 1), 200)
        page = max(int(f.get("page") or 1), 1)
    except ValueError:
        limit, page = 40, 1
    return {"page": page, "pageSize": limit, "total": total if total is not None else len(items),
            "results": items[(page - 1) * limit: page * limit]}
