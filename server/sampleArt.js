/**
 * Generated SVG posters and backdrops for SampleProvider's mock titles, so
 * the demo needs no image host. Real providers return their own image URLs.
 */

function hash(str) {
  let h = 2166136261;
  for (const c of str) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function wrap(text, maxChars) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    if ((line + ' ' + w).trim().length > maxChars && line) {
      lines.push(line);
      line = w;
    } else {
      line = (line + ' ' + w).trim();
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, 4);
}

function palette(id) {
  const h = hash(id);
  const hue = h % 360;
  const hue2 = (hue + 40 + ((h >> 9) % 80)) % 360;
  return { hue, hue2, shape: (h >> 4) % 3, seed: h };
}

function shapes({ hue, hue2, shape, seed }, w, h) {
  const out = [];
  const r = (n) => ((seed >> n) & 0xff) / 255;
  if (shape === 0) {
    out.push(`<circle cx="${w * (0.3 + r(1) * 0.4)}" cy="${h * 0.38}" r="${w * 0.34}" fill="hsl(${hue2} 80% 60% / .35)"/>`);
    out.push(`<circle cx="${w * (0.2 + r(3) * 0.6)}" cy="${h * 0.3}" r="${w * 0.12}" fill="hsl(${hue2} 90% 75% / .55)"/>`);
  } else if (shape === 1) {
    for (let i = 0; i < 5; i++) {
      const y = h * (0.15 + i * 0.12);
      out.push(`<path d="M0 ${y} Q ${w / 2} ${y - h * (0.08 + r(i) * 0.1)} ${w} ${y}" stroke="hsl(${hue2} 80% 70% / ${0.15 + i * 0.08})" stroke-width="${w * 0.02}" fill="none"/>`);
    }
  } else {
    out.push(`<polygon points="0,${h * 0.62} ${w * (0.25 + r(2) * 0.2)},${h * 0.32} ${w * 0.55},${h * 0.5} ${w * (0.75 + r(5) * 0.1)},${h * 0.26} ${w},${h * 0.55} ${w},${h} 0,${h}" fill="hsl(${hue} 40% 12% / .8)"/>`);
    out.push(`<circle cx="${w * 0.72}" cy="${h * 0.16}" r="${w * 0.07}" fill="hsl(${hue2} 90% 80% / .8)"/>`);
  }
  return out.join('');
}

export function posterSvg(title) {
  const w = 400;
  const h = 600;
  const p = palette(title.id);
  const lines = wrap(title.title.toUpperCase(), 12);
  const longest = Math.max(...lines.map((l) => l.length));
  // Serif capitals average ~0.72em wide; keep every line inside the poster.
  const fontSize = Math.min(lines.length > 2 ? 34 : 42, Math.floor((w - 48) / (longest * 0.74)));
  const startY = h * 0.56 - (lines.length - 1) * fontSize * 0.55;
  const text = lines
    .map((l, i) => `<text x="${w / 2}" y="${startY + i * fontSize * 1.1}" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-weight="700" font-size="${fontSize}" fill="#fff" letter-spacing="2">${esc(l)}</text>`)
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
<defs><linearGradient id="g" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0" stop-color="hsl(${p.hue} 60% 38%)"/><stop offset="1" stop-color="hsl(${p.hue2} 55% 10%)"/></linearGradient>
<linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset=".45" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".75"/></linearGradient></defs>
<rect width="${w}" height="${h}" fill="url(#g)"/>${shapes(p, w, h)}<rect width="${w}" height="${h}" fill="url(#s)"/>
${text}
<rect x="${w / 2 - 30}" y="${startY + (lines.length - 1) * fontSize * 1.1 + 22}" width="60" height="3" fill="#ffffff80"/>
</svg>`;
}

export function backdropSvg(title) {
  const w = 1280;
  const h = 720;
  const p = palette(title.id);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice">
<defs><radialGradient id="g" cx="0.7" cy="0.3" r="0.9"><stop offset="0" stop-color="hsl(${p.hue} 60% 40%)"/><stop offset="1" stop-color="hsl(${p.hue2} 50% 6%)"/></radialGradient></defs>
<rect width="${w}" height="${h}" fill="url(#g)"/>${shapes(p, w, h)}
</svg>`;
}
