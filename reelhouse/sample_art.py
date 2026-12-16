"""Generated SVG posters/backdrops for SampleProvider's mock titles, so the demo
needs no image host. Real providers return their own image URLs."""
from __future__ import annotations

from html import escape


def _hash(text: str) -> int:
    h = 2166136261
    for ch in text:
        h = ((h ^ ord(ch)) * 16777619) & 0xFFFFFFFF
    return h


def _palette(tid: str) -> dict:
    h = _hash(tid)
    hue = h % 360
    return {"hue": hue, "hue2": (hue + 40 + ((h >> 9) % 80)) % 360, "shape": (h >> 4) % 3, "seed": h}


def _shapes(p: dict, w: int, h: int) -> str:
    r = lambda n: ((p["seed"] >> n) & 0xFF) / 255  # noqa: E731
    hue, hue2 = p["hue"], p["hue2"]
    if p["shape"] == 0:
        return (f'<circle cx="{w * (0.3 + r(1) * 0.4):.0f}" cy="{h * 0.3:.0f}" r="{w * 0.34:.0f}" fill="hsl({hue2} 80% 60% / .35)"/>'
                f'<circle cx="{w * (0.2 + r(3) * 0.6):.0f}" cy="{h * 0.22:.0f}" r="{w * 0.12:.0f}" fill="hsl({hue2} 90% 75% / .55)"/>')
    if p["shape"] == 1:
        out = []
        for i in range(5):
            y = h * (0.12 + i * 0.1)
            out.append(f'<path d="M0 {y:.0f} Q {w / 2:.0f} {y - h * (0.08 + r(i) * 0.1):.0f} {w} {y:.0f}" '
                       f'stroke="hsl({hue2} 80% 70% / {0.15 + i * 0.08:.2f})" stroke-width="{w * 0.02:.0f}" fill="none"/>')
        return "".join(out)
    return (f'<polygon points="0,{h * 0.5:.0f} {w * (0.25 + r(2) * 0.2):.0f},{h * 0.22:.0f} {w * 0.55:.0f},{h * 0.4:.0f} '
            f'{w * (0.75 + r(5) * 0.1):.0f},{h * 0.18:.0f} {w},{h * 0.45:.0f} {w},{h} 0,{h}" fill="hsl({hue} 40% 12% / .8)"/>'
            f'<circle cx="{w * 0.72:.0f}" cy="{h * 0.1:.0f}" r="{w * 0.07:.0f}" fill="hsl({hue2} 90% 80% / .8)"/>')


def _wrap(text: str, width: int) -> list[str]:
    lines, line = [], ""
    for word in text.split():
        if line and len(f"{line} {word}") > width:
            lines.append(line)
            line = word
        else:
            line = f"{line} {word}".strip()
    if line:
        lines.append(line)
    return lines[:4]


def poster_svg(title: dict) -> str:
    w, h = 400, 600
    p = _palette(title["id"])
    lines = _wrap(title["title"].upper(), 12)
    longest = max(len(l) for l in lines)
    size = min(34 if len(lines) > 2 else 42, int((w - 48) / (longest * 0.74)))
    start = h * 0.56 - (len(lines) - 1) * size * 0.55
    text = "".join(
        f'<text x="{w / 2:.0f}" y="{start + i * size * 1.1:.0f}" text-anchor="middle" font-family="Georgia, \'Times New Roman\', serif" '
        f'font-weight="700" font-size="{size}" fill="#fff" letter-spacing="2">{escape(line)}</text>'
        for i, line in enumerate(lines)
    )
    rule_y = start + (len(lines) - 1) * size * 1.1 + 22
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">'
            f'<defs><linearGradient id="g" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0" stop-color="hsl({p["hue"]} 60% 38%)"/>'
            f'<stop offset="1" stop-color="hsl({p["hue2"]} 55% 10%)"/></linearGradient>'
            f'<linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset=".45" stop-color="#000" stop-opacity="0"/>'
            f'<stop offset="1" stop-color="#000" stop-opacity=".75"/></linearGradient></defs>'
            f'<rect width="{w}" height="{h}" fill="url(#g)"/>{_shapes(p, w, h)}<rect width="{w}" height="{h}" fill="url(#s)"/>'
            f'{text}<rect x="{w / 2 - 30:.0f}" y="{rule_y:.0f}" width="60" height="3" fill="#ffffff80"/></svg>')


def backdrop_svg(title: dict) -> str:
    w, h = 1280, 720
    p = _palette(title["id"])
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" preserveAspectRatio="xMidYMid slice">'
            f'<defs><radialGradient id="g" cx="0.7" cy="0.3" r="0.9"><stop offset="0" stop-color="hsl({p["hue"]} 60% 40%)"/>'
            f'<stop offset="1" stop-color="hsl({p["hue2"]} 50% 6%)"/></radialGradient></defs>'
            f'<rect width="{w}" height="{h}" fill="url(#g)"/>{_shapes(p, w, h)}</svg>')
