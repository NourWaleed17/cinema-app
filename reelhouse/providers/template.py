"""Sources-only provider built from URL templates in providers.config.

It makes no network calls: it turns a title into stream URLs that the browser
plays directly.

    {
      "name": "Home NAS", "type": "template", "baseUrl": "http://nas.local:8096",
      "subs": [{"lang": "en", "label": "English"}],
      "sources": [
        {"name": "NAS 1080p", "quality": "1080p", "type": "dedicated", "player": "video",
         "movieUrl":   "{baseUrl}/movies/{id}.mp4",
         "episodeUrl": "{baseUrl}/shows/{id}/{season}/{episode}.mp4"}
      ]
    }

Filled here: {baseUrl} {id} {type} {year} {season} {episode} {ids.<key>}.
Left for the player: {quality} and {cc}. A source whose template needs a value
the title doesn't have (e.g. {ids.imdb}) is skipped for that title.
"""
from __future__ import annotations

from .base import MediaProvider, fill_template, unresolved_placeholders


class TemplateProvider(MediaProvider):
    default_capabilities = ("sources",)

    async def get_titles(self):
        return []

    async def get_title_details(self, id):
        return None

    async def get_stream_sources(self, id, *, title=None, season=None, episode=None):
        is_episode = bool(season and episode)
        values = {
            "baseUrl": self.config.get("baseUrl") or "",
            "id": id,
            "type": (title or {}).get("type"),
            "year": (title or {}).get("year"),
            "season": season,
            "episode": episode,
            "ids": (title or {}).get("ids") or {},
        }
        default_subs = self.config.get("subs") or []
        out = []
        for s in self.config.get("sources") or []:
            template = (s.get("episodeUrl") if is_episode else s.get("movieUrl")) or s.get("url")
            if not template:
                continue
            url = fill_template(template, values)
            if unresolved_placeholders(url):
                continue
            entry = {k: v for k, v in s.items() if k not in ("movieUrl", "episodeUrl")}
            out.append({**entry, "url": url, "subs": s.get("subs") or default_subs})
        return out
