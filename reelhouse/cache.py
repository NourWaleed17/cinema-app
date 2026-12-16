"""In-memory TTL cache with LRU eviction and request coalescing.

On Vercel each cold-start instance gets its own copy (module scope); nothing
is shared between instances and nothing needs to be: entries are just
re-fetched from the providers.
"""
from __future__ import annotations

import asyncio
import time
from collections import OrderedDict
from typing import Any, Awaitable, Callable


class TTLCache:
    def __init__(self, ttl: float = 300, max_entries: int = 1000) -> None:
        self.ttl = ttl
        self.max_entries = max_entries
        self._data: OrderedDict[str, tuple[float, Any]] = OrderedDict()
        self._pending: dict[str, asyncio.Future] = {}
        self.hits = 0
        self.misses = 0

    def get(self, key: str) -> Any:
        entry = self._data.get(key)
        if entry is None:
            return None
        expires, value = entry
        if expires < time.monotonic():
            del self._data[key]
            return None
        self._data.move_to_end(key)
        return value

    def set(self, key: str, value: Any, ttl: float | None = None) -> None:
        self._data[key] = (time.monotonic() + (self.ttl if ttl is None else ttl), value)
        self._data.move_to_end(key)
        while len(self._data) > self.max_entries:
            self._data.popitem(last=False)

    async def wrap(self, key: str, fn: Callable[[], Awaitable[Any]], ttl: float | None = None) -> Any:
        """Return the cached value, or compute it once even if many requests ask at the same time."""
        hit = self.get(key)
        if hit is not None:
            self.hits += 1
            return hit
        pending = self._pending.get(key)
        if pending is not None and pending.get_loop() is asyncio.get_running_loop():
            return await asyncio.shield(pending)
        self.misses += 1
        future: asyncio.Future = asyncio.get_running_loop().create_future()
        self._pending[key] = future
        try:
            value = await fn()
            if value is not None:
                self.set(key, value, ttl)
            future.set_result(value)
            return value
        except BaseException as exc:
            future.set_exception(exc)
            future.exception()  # mark retrieved so it is not logged when nobody else waited
            raise
        finally:
            self._pending.pop(key, None)

    def clear(self) -> None:
        self._data.clear()

    def stats(self) -> dict:
        return {"entries": len(self._data), "hits": self.hits, "misses": self.misses}
