"""Base class for media providers.

A provider supplies the catalog (titles, search, details), stream sources, or
both, according to its `capabilities`. Methods return raw dicts in the shapes
documented in reelhouse/schema.py; the registry normalizes them.
"""
from __future__ import annotations

import re
from typing import Any
from urllib.parse import quote


class MediaProvider:
    #: Capabilities used when the config entry lists none.
    default_capabilities: tuple[str, ...] = ("catalog", "sources")

    def __init__(self, config: dict) -> None:
        self.config = config
        self.name: str = config.get("name") or type(self).__name__
        caps = config.get("capabilities") or self.default_capabilities
        self.capabilities = set(caps)

    def has(self, capability: str) -> bool:
        return capability in self.capabilities

    async def search(self, query: str) -> list[dict]:
        """Default: case-insensitive match over get_titles()."""
        q = (query or "").strip().lower()
        if not q:
            return []
        out = []
        for t in await self.get_titles():
            fields = [t.get("title"), t.get("plot"), *(t.get("genres") or []), *[c.get("name") if isinstance(c, dict) else c for c in t.get("cast") or []]]
            if any(q in str(f).lower() for f in fields if f):
                out.append(t)
        return out

    async def get_titles(self) -> list[dict]:
        raise NotImplementedError(f"{type(self).__name__}.get_titles()")

    async def get_title_details(self, id: str) -> dict | None:
        for t in await self.get_titles():
            if str(t.get("id")) == str(id):
                return t
        return None

    async def get_stream_sources(self, id: str, *, title: dict | None = None, season: int | None = None, episode: int | None = None) -> list[dict]:
        """Sources for a movie or one episode. `title` is the normalized catalog entry."""
        return []

    async def get_genres(self) -> list[dict] | None:
        """Optional: [{name, movieCount, tvCount}] with real totals. None = count from get_titles()."""
        return None

    async def browse(self, filters: dict) -> dict | list | None:
        """Optional native filtering for very large catalogs. None = filter in memory."""
        return None


_PLACEHOLDER = re.compile(r"\{([\w.]+)\}")


def fill_template(template: str, values: dict[str, Any]) -> str:
    """Replace {placeholders}. Unknown/empty ones stay, so the player can fill {quality} and {cc}."""

    def sub(m: re.Match) -> str:
        value: Any = values
        for part in m.group(1).split("."):
            value = value.get(part) if isinstance(value, dict) else None
        if value is None or value == "":
            return m.group(0)
        if m.group(1) == "baseUrl":
            return str(value).rstrip("/")
        return quote(str(value), safe="")

    return _PLACEHOLDER.sub(sub, str(template))


def unresolved_placeholders(url: str, allowed: tuple[str, ...] = ("quality", "cc")) -> list[str]:
    return [p for p in _PLACEHOLDER.findall(url) if p not in allowed]
