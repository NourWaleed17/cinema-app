"""Generic provider for any JSON API that returns the shapes in reelhouse/schema.py.

Configured entirely in providers.config:

    {
      "name": "My Library", "type": "http",
      "baseUrl": "https://media.example.lan/api",
      "authHeader": {"name": "Authorization", "value": "Bearer ..."},
      "headers": {"X-Example": "value"},              # optional extra request headers
      "endpoints": {"titles": "/titles", ...}        # optional overrides
    }

Responses may be a bare list or {"results": [...]}. Path templates take
{query} {id} {season} {episode}. The auth header is sent on these API calls
only; stream URLs are returned to the browser as-is and never proxied.
"""
from __future__ import annotations

import re

import httpx

from .base import MediaProvider, fill_template

DEFAULT_ENDPOINTS = {
    "titles": "/titles",
    "search": "/search?q={query}",
    "title": "/titles/{id}",
    "sources": "/titles/{id}/sources?season={season}&episode={episode}",
}


class HttpProvider(MediaProvider):
    default_capabilities = ("catalog", "sources")

    def __init__(self, config: dict) -> None:
        super().__init__(config)
        if not config.get("baseUrl"):
            raise ValueError(f'Provider "{self.name}" has no baseUrl')
        self.base_url = str(config["baseUrl"]).rstrip("/")
        self.endpoints = {**DEFAULT_ENDPOINTS, **(config.get("endpoints") or {})}
        self.timeout = float(config.get("timeoutMs", 10_000)) / 1000

    def headers(self) -> dict:
        h = {"Accept": "application/json"}
        extra = self.config.get("headers") or {}
        if not isinstance(extra, dict):
            raise ValueError(f'Provider "{self.name}": "headers" must be an object')
        h.update({str(k): str(v) for k, v in extra.items() if v is not None})
        auth = self.config.get("authHeader") or {}
        if auth.get("name") and auth.get("value"):
            h[auth["name"]] = auth["value"]
        return h

    def url(self, endpoint: str, values: dict) -> str:
        path = fill_template(self.endpoints[endpoint], values)
        # Drop query params whose placeholder had no value (e.g. season for movies).
        path = re.sub(r"([?&])[\w-]+=\{[\w.]+\}", r"\1", path)
        path = re.sub(r"&{2,}", "&", path).replace("?&", "?").rstrip("?&")
        return path if re.match(r"^https?://", path) else self.base_url + path

    async def request(self, endpoint: str, **values):
        async with httpx.AsyncClient(timeout=self.timeout, follow_redirects=True) as client:
            res = await client.get(self.url(endpoint, values), headers=self.headers())
        if res.status_code == 404:
            return None
        if res.status_code >= 400:
            raise RuntimeError(f"{self.name}: {endpoint} request failed with HTTP {res.status_code}")
        return res.json()

    @staticmethod
    def as_list(body) -> list:
        if isinstance(body, list):
            return body
        if isinstance(body, dict) and isinstance(body.get("results"), list):
            return body["results"]
        return []

    async def get_titles(self):
        return self.as_list(await self.request("titles"))

    async def search(self, query):
        return self.as_list(await self.request("search", query=query))

    async def get_title_details(self, id):
        return await self.request("title", id=id)

    async def get_stream_sources(self, id, *, title=None, season=None, episode=None):
        return self.as_list(await self.request("sources", id=id, season=season, episode=episode))
