"""Where providers.config comes from at runtime.

Order (first match wins):
  1. PROVIDERS_CONFIG_<VERCEL_ENV>  e.g. PROVIDERS_CONFIG_PRODUCTION, PROVIDERS_CONFIG_PREVIEW
  2. PROVIDERS_CONFIG               JSON text, or the same JSON base64-encoded
  3. PROVIDERS_CONFIG_FILE          path to a JSON file (local / self-hosted use)
  4. ./providers.config.json        local file, git- and vercel-ignored
  5. ./providers.config.example.json  committed example (sample provider only)

Real endpoint URLs and keys therefore live in Vercel environment variables
(or a local, ignored file), never in the repository.
"""
from __future__ import annotations

import base64
import binascii
import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def parse_config(text: str) -> dict:
    """JSON, tolerating // and /* */ comments and trailing commas. Drops "_comment" keys."""
    out: list[str] = []
    i, n, in_string = 0, len(text), False
    while i < n:
        c = text[i]
        nxt = text[i + 1] if i + 1 < n else ""
        if in_string:
            out.append(c)
            if c == "\\":
                out.append(nxt)
                i += 1
            elif c == '"':
                in_string = False
        elif c == '"':
            in_string = True
            out.append(c)
        elif c == "/" and nxt == "/":
            while i < n and text[i] != "\n":
                i += 1
            out.append("\n")
        elif c == "/" and nxt == "*":
            end = text.find("*/", i + 2)
            i = n if end < 0 else end + 1
        else:
            out.append(c)
        i += 1
    cleaned = "".join(out)
    # Trailing commas before } or ] (outside strings, which no longer contain comments).
    import re

    cleaned = re.sub(r",(\s*[}\]])", r"\1", cleaned)
    return _strip_comments(json.loads(cleaned))


def _strip_comments(value):
    if isinstance(value, list):
        return [_strip_comments(v) for v in value]
    if isinstance(value, dict):
        return {k: _strip_comments(v) for k, v in value.items() if not k.startswith("_comment")}
    return value


def _decode_env(raw: str) -> str:
    text = raw.strip()
    if text.startswith("{"):
        return text
    try:
        return base64.b64decode(text, validate=True).decode("utf-8")
    except (binascii.Error, UnicodeDecodeError) as exc:
        raise ValueError("PROVIDERS_CONFIG is neither JSON nor base64-encoded JSON") from exc


def load_config(environ: dict[str, str] | None = None) -> tuple[dict, str]:
    """Return (config, description of where it came from)."""
    env = os.environ if environ is None else environ
    vercel_env = (env.get("VERCEL_ENV") or "").upper()
    candidates = []
    if vercel_env:
        candidates.append(f"PROVIDERS_CONFIG_{vercel_env}")
    candidates.append("PROVIDERS_CONFIG")
    for var in candidates:
        if env.get(var, "").strip():
            return parse_config(_decode_env(env[var])), f"env:{var}"

    paths = []
    if env.get("PROVIDERS_CONFIG_FILE"):
        paths.append(Path(env["PROVIDERS_CONFIG_FILE"]))
    paths += [ROOT / "providers.config.json", ROOT / "providers.config.example.json"]
    for path in paths:
        if path.is_file():
            return parse_config(path.read_text(encoding="utf-8")), f"file:{path.name}"
    return {"providers": []}, "none"
