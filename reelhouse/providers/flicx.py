"""fli.cx source resolver for the Reelhouse provider layer.

fli.cx exposes a public JSON API keyed by IMDb id:
    https://fli.cx/api/sources/{imdbId}      -> stream servers (HLS .m3u8)
    https://fli.cx/api/subtitles/{imdbId}    -> VTT subtitle tracks

No scraping and no JS needed: both endpoints serve plain JSON.
Relative `src` values are resolved against the fli.cx base URL.
"""

from __future__ import annotations

import json
import sys
import urllib.request

BASE_URL = "https://fli.cx"
SOURCES_ENDPOINT = "/api/sources/{id}"
SUBTITLES_ENDPOINT = "/api/subtitles/{id}"

_HEADERS = {
    # fli.cx gates on referrer for some assets; send none.
    "User-Agent": "Mozilla/5.0 (compatible; reelhouse/1.0)",
    "Referer": "",
    "Accept": "application/json",
}


def _get(url: str) -> dict:
    req = urllib.request.Request(url, headers=_HEADERS)
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _absolute(src: str | None) -> str | None:
    """Turn `/api/s/...` into a full URL; leave absolute URLs alone."""
    if not src:
        return None
    if src.startswith("http://") or src.startswith("https://"):
        return src
    if src.startswith("/"):
        return BASE_URL + src
    return BASE_URL + "/" + src


def live_sources(payload: dict) -> dict:
    """Keep only servers fli.cx reports as playable.

    Drops entries with `has: false` (dead servers) and any entry with no URL.
    `has` defaults to True when absent, so a missing field never blanks out a
    working server.
    """
    servers = payload.get("sources") or []
    live, dead = [], []
    for s in servers:
        url = _absolute(s.get("src") or s.get("url"))
        if not url:
            continue
        entry = {
            "name": s.get("name") or s.get("server") or "Server",
            "quality": s.get("quality"),
            "type": s.get("type") or "video",
            "group": s.get("group"),
            "url": url,
        }
        (live if s.get("has", True) else dead).append(entry)
    return {
        "live": live,
        "dead": dead,
        "subtitles": subtitles(payload),
    }


def subtitles(payload: dict) -> list[dict]:
    """Normalize subtitle tracks to {lang, url, format}."""
    out = []
    for t in payload.get("textTracks") or payload.get("subtitles") or []:
        url = _absolute(t.get("src"))
        if not url:
            continue
        out.append(
            {
                "lang": t.get("language") or t.get("lang") or "und",
                "url": url,
                "format": t.get("format") or "vtt",
            }
        )
    return out


def search_sources(imdb_id: str) -> dict:
    """Fetch and filter the server list for one IMDb id."""
    payload = _get(BASE_URL + SOURCES_ENDPOINT.format(id=imdb_id))
    return live_sources(payload)


def fetch_subtitles(imdb_id: str) -> list[dict]:
    payload = _get(BASE_URL + SUBTITLES_ENDPOINT.format(id=imdb_id))
    return subtitles(payload)


if __name__ == "__main__":
    imdb = sys.argv[1] if len(sys.argv) > 1 else "tt27369017"
    result = search_sources(imdb)
    print(f"IMDb id: {imdb}")
    print(f"live servers:   {len(result['live'])}")
    print(f"dead servers:   {len(result['dead'])}")
    print(f"subtitle tracks: {len(result['subtitles'])}")
    for s in result["live"][:5]:
        print(f"  {s['name']:<12} {str(s['quality']):<7} {s['url'][:70]}")

def _fetch(url: str) -> str:
    req = urllib.request.Request(url, headers={
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                      "AppleWebKit/537.36 (KHTML, like Gecko) "
                      "Chrome/131.0.0.0 Safari/537.36",
        "Referer": "https://fli.cx/",
        "Origin": "https://fli.cx",
    })
    with urllib.request.urlopen(req, timeout=20) as r:
        return r.read().decode()