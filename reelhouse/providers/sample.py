"""EXAMPLE provider: mock titles in the real response shape, plus servers that
point at the small test video bundled in public/sample-media.

Replace it by setting "enabled": false on its config entry and enabling an
"http" or "template" provider with your own endpoints. No code changes needed.
"""
from __future__ import annotations

from .base import MediaProvider
from .sample_catalog import build_catalog


class SampleProvider(MediaProvider):
    default_capabilities = ("catalog", "sources")

    def __init__(self, config: dict) -> None:
        super().__init__(config)
        self.titles = build_catalog()
        self.by_id = {t["id"]: t for t in self.titles}

    async def get_titles(self) -> list[dict]:
        # List responses leave out season/episode data, like most real APIs.
        return [{k: v for k, v in t.items() if k != "seasons"} for t in self.titles]

    async def get_title_details(self, id: str) -> dict | None:
        return self.by_id.get(str(id))

    async def get_stream_sources(self, id, *, title=None, season=None, episode=None) -> list[dict]:
        if str(id) not in self.by_id:
            return []
        ep = f"&ep=S{season}E{episode}" if season and episode else ""
        subs = [
            {"lang": "en", "label": "English", "url": "/sample-media/sample.en.vtt"},
            {"lang": "es", "label": "Español", "url": "/sample-media/sample.es.vtt"},
        ]
        return [
            {
                "name": "Sample Direct", "quality": "1080p", "type": "dedicated", "player": "video",
                # {quality} is filled in by the player; the sample file ignores it.
                "url": f"/sample-media/sample.webm?title={id}{ep}&quality={{quality}}",
                "qualities": ["1080p", "720p", "480p"], "subs": subs, "cors": True,
            },
            {
                "name": "Sample MP4", "quality": "720p", "type": "dedicated", "player": "video",
                "url": f"/sample-media/sample.mp4?title={id}{ep}", "subs": subs, "cors": True,
            },
            {
                "name": "Sample Embed", "quality": "720p", "type": "external", "player": "iframe",
                # An embedded player page; {cc} becomes the chosen subtitle language.
                "url": f"/sample-embed.html?title={id}{ep}&cc={{cc}}",
                "subs": [{"lang": s["lang"], "label": s["label"]} for s in subs],
            },
            {
                # Deliberately missing file: shows the automatic server fallback.
                "name": "Sample Offline", "quality": "4K", "type": "external", "player": "video",
                "url": "/sample-media/does-not-exist.webm",
            },
        ]
