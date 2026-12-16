"""The response shapes every provider returns.

The rest of the app only sees these normalized dicts, so a real provider can
replace SampleProvider without touching any other code.

Title
  id           str    unique across catalog providers (e.g. "tt0111161")
  type         "movie" | "tv"
  title        str
  year         int
  releaseDate  "YYYY-MM-DD"
  runtime      int    minutes (per episode for TV)
  rating       float  0-10
  ageRating    str    e.g. "PG-13", "TV-MA"
  genres       list[str]
  plot         str
  cast         list[{name, character?}]
  poster       str    image URL (2:3)
  backdrop     str    image URL (16:9)
  is4k         bool
  awards       list[str]
  collection   {id, name} | None
  addedAt      ISO date-time added to the library
  popularity   float  higher = more trending
  ids          dict[str, str]  external ids, usable as {ids.<key>} in templates
  seasons      list[{season, title?, episodes: [{episode, title, runtime?, plot?}]}]  (TV, details only)

StreamSource
  name       str   shown in the server selector
  quality    str   label only, e.g. "1080p"; the provider decides the real resolution
  type       "dedicated" | "external"
  player     "video" | "iframe"   native <video> (MP4/WebM/HLS) or an embedded page
  url        str   played directly by the browser; may contain {quality} and {cc}
  qualities  list[str]  labels the URL accepts for {quality}
  subs       list[{lang, label, url?}]   url = WebVTT file for <video>
  cors       bool  media is served with CORS headers (enables sound modes / volume boost)
"""
from __future__ import annotations

from typing import Any


def _str(v: Any, default: str = "") -> str:
    return default if v is None else str(v)


def _num(v: Any, default: float = 0) -> float:
    try:
        n = float(v)
    except (TypeError, ValueError):
        return default
    return n if n == n and n not in (float("inf"), float("-inf")) else default


def _int(v: Any, default: int = 0) -> int:
    return int(_num(v, default))


def _list(v: Any) -> list:
    return v if isinstance(v, list) else []


def normalize_title(raw: dict, provider: str) -> dict:
    if not isinstance(raw, dict) or raw.get("id") is None:
        raise ValueError(f'Provider "{provider}" returned a title without an id')
    release = _str(raw.get("releaseDate"))
    year = _int(raw.get("year"), _int(release[:4]) if release[:4].isdigit() else 0)
    kind = "tv" if raw.get("type") == "tv" else "movie"
    collection = raw.get("collection")
    ids = raw.get("ids") if isinstance(raw.get("ids"), dict) else {}
    title = {
        "id": _str(raw["id"]),
        "type": kind,
        "title": _str(raw.get("title"), "Untitled"),
        "year": year,
        "releaseDate": release,
        "runtime": _int(raw.get("runtime")),
        "rating": round(_num(raw.get("rating")), 1),
        "ageRating": _str(raw.get("ageRating")),
        "genres": [str(g) for g in _list(raw.get("genres"))],
        "plot": _str(raw.get("plot")),
        "cast": [
            {"name": c} if isinstance(c, str) else {k: v for k, v in {"name": _str(c.get("name")), "character": c.get("character")}.items() if v}
            for c in _list(raw.get("cast"))
            if isinstance(c, (str, dict))
        ],
        "poster": _str(raw.get("poster")),
        "backdrop": _str(raw.get("backdrop") or raw.get("poster")),
        "is4k": bool(raw.get("is4k")),
        "awards": [str(a) for a in _list(raw.get("awards"))],
        "collection": {"id": _str(collection["id"]), "name": _str(collection.get("name"))}
        if isinstance(collection, dict) and collection.get("id")
        else None,
        "addedAt": _str(raw.get("addedAt")),
        "popularity": _num(raw.get("popularity")),
        "ids": {str(k): _str(v) for k, v in ids.items()},
        "provider": provider,
    }
    if kind == "tv" and isinstance(raw.get("seasons"), list):
        title["seasons"] = [
            {
                "season": _int(s.get("season"), 1),
                **({"title": _str(s["title"])} if s.get("title") else {}),
                "episodes": [
                    {
                        "episode": _int(e.get("episode"), 1),
                        "title": _str(e.get("title"), f"Episode {e.get('episode')}"),
                        **({"runtime": _int(e["runtime"])} if e.get("runtime") is not None else {}),
                        **({"plot": _str(e["plot"])} if e.get("plot") else {}),
                    }
                    for e in _list(s.get("episodes"))
                ],
            }
            for s in raw["seasons"]
            if isinstance(s, dict)
        ]
    return title


def normalize_source(raw: Any, provider: str) -> dict | None:
    if not isinstance(raw, dict) or not raw.get("url"):
        return None
    return {
        "name": _str(raw.get("name"), provider),
        "quality": _str(raw.get("quality"), "Auto"),
        "type": "external" if raw.get("type") == "external" else "dedicated",
        "player": "iframe" if raw.get("player") == "iframe" else "video",
        "url": _str(raw["url"]),
        "qualities": [str(q) for q in _list(raw.get("qualities"))],
        "subs": [
            {"lang": _str(s["lang"]), "label": _str(s.get("label"), s["lang"]), **({"url": _str(s["url"])} if s.get("url") else {})}
            for s in _list(raw.get("subs"))
            if isinstance(s, dict) and s.get("lang")
        ],
        "cors": bool(raw.get("cors")),
        "provider": provider,
    }
