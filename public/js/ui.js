import { icon } from './icons.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function runtime(min) {
  if (!min) return '';
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h}h ${m}m` : `${m}m`;
}

export const ratingText = (r) => `${Number(r).toFixed(1)} out of 10`;
export const fmtCount = (n) => Number(n).toLocaleString('en-US');

/** H:MM:SS, as used by the player. */
export function clock(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h}:${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function html(strings, ...values) {
  return strings.reduce((out, str, i) => out + str + (i < values.length ? values[i] ?? '' : ''), '');
}

export function el(markup) {
  const t = document.createElement('template');
  t.innerHTML = markup.trim();
  return t.content.firstElementChild;
}

export function img(src, alt, cls = '') {
  return `<img class="${cls}" src="${esc(src)}" alt="${esc(alt)}" loading="lazy" decoding="async" onerror="this.classList.add('img-missing')">`;
}

// ---- Cards -------------------------------------------------------------------

export function card(t) {
  const genre = t.genres?.[0];
  return html`<a class="card" href="/title/${encodeURIComponent(t.id)}" data-title-id="${esc(t.id)}" title="${esc(t.title)}">
    <div class="card-poster">
      ${img(t.poster, t.title)}
      ${t.is4k ? '<span class="badge-4k">4K</span>' : ''}
      ${t.type === 'tv' ? '<span class="badge-tv">Series</span>' : ''}
      <div class="card-badges">
        ${genre ? `<span class="pill">${esc(genre)}</span>` : ''}
        ${t.year ? `<span class="pill">${esc(t.year)}</span>` : ''}
        ${t.rating ? `<span class="pill pill-rating">${icon('star')}${Number(t.rating).toFixed(1)}</span>` : ''}
      </div>
    </div>
    <div class="card-title">${esc(t.title)}</div>
  </a>`;
}

export function continueCard(p) {
  const pct = Math.min(100, Math.round((p.time / p.duration) * 100));
  const ep = p.season ? `S${p.season}:E${p.episode}` : '';
  const href = `/watch/${encodeURIComponent(p.id)}${p.season ? `?s=${p.season}&e=${p.episode}` : ''}`;
  return html`<div class="card card-continue">
    <a class="card-poster" href="${href}" data-link aria-label="Resume ${esc(p.title)}">
      ${img(p.poster, p.title)}
      <span class="card-play">${icon('play')}</span>
      <div class="card-progress"><span style="width:${pct}%"></span></div>
    </a>
    <div class="card-title">${esc(p.title)}${ep ? ` <span class="muted">· ${ep}</span>` : ''}</div>
    <button class="card-remove" data-remove-progress="${esc(p.id)}" aria-label="Remove ${esc(p.title)} from Continue watching">${icon('close')}</button>
  </div>`;
}

export function collectionCard(c) {
  return html`<a class="card card-collection" href="/collection/${encodeURIComponent(c.id)}" data-link title="${esc(c.name)} Collection">
    <div class="card-poster">
      <div class="stack">${c.titles.slice(0, 3).reverse().map((t) => img(t.poster, '')).join('')}</div>
      <div class="card-badges"><span class="pill">${c.count} films</span><span class="pill pill-rating">${icon('star')}${c.rating.toFixed(1)}</span></div>
    </div>
    <div class="card-title">${esc(c.name)} Collection — ${c.count} films</div>
  </a>`;
}

// ---- Rows ----------------------------------------------------------------------

/**
 * A horizontally scrolling row. `load` returns the cards' HTML (or '' to drop
 * the row). Rows show a skeleton until their data arrives.
 */
export function row({ title, href, load, className = '' }) {
  const section = el(html`<section class="row ${className}">
    <div class="row-head"><h2>${esc(title)}</h2>${href ? `<a href="${esc(href)}" data-link class="row-more">See all ${icon('chevronRight')}</a>` : ''}</div>
    <div class="row-viewport">
      <button class="row-arrow left" aria-label="Scroll left" tabindex="-1">${icon('chevronLeft')}</button>
      <div class="row-track">${'<div class="card skeleton"><div class="card-poster"></div></div>'.repeat(8)}</div>
      <button class="row-arrow right" aria-label="Scroll right" tabindex="-1">${icon('chevronRight')}</button>
    </div>
  </section>`);
  const track = section.querySelector('.row-track');
  section.querySelector('.left').addEventListener('click', () => track.scrollBy({ left: -track.clientWidth * 0.85, behavior: 'smooth' }));
  section.querySelector('.right').addEventListener('click', () => track.scrollBy({ left: track.clientWidth * 0.85, behavior: 'smooth' }));
  Promise.resolve()
    .then(load)
    .then((cards) => {
      if (!cards) section.remove();
      else track.innerHTML = cards;
    })
    .catch((err) => {
      track.innerHTML = `<p class="row-error">${icon('alert')} Couldn't load this row: ${esc(err.message)}</p>`;
    });
  return section;
}

export function grid(items, render = card) {
  return `<div class="grid">${items.map(render).join('')}</div>`;
}

// ---- Toasts and modals -----------------------------------------------------------------

export function toast(message, { root = document.getElementById('toast-root'), ms = 2600 } = {}) {
  const t = el(`<div class="toast">${esc(message)}</div>`);
  root.appendChild(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => {
    t.classList.remove('show');
    setTimeout(() => t.remove(), 300);
  }, ms);
}

let activeModal = null;

export function openModal(content, { onClose, className = '' } = {}) {
  closeModal();
  const root = document.getElementById('modal-root');
  const wrap = el(`<div class="modal-backdrop ${className}" role="dialog" aria-modal="true"><div class="modal">
    <button class="modal-close" aria-label="Close">${icon('close')}</button><div class="modal-body"></div></div></div>`);
  const body = wrap.querySelector('.modal-body');
  if (typeof content === 'string') body.innerHTML = content;
  else body.appendChild(content);
  const close = () => closeModal();
  wrap.addEventListener('click', (e) => {
    if (e.target === wrap) close();
  });
  wrap.querySelector('.modal-close').addEventListener('click', close);
  const onKey = (e) => e.key === 'Escape' && close();
  document.addEventListener('keydown', onKey);
  root.appendChild(wrap);
  document.body.classList.add('no-scroll');
  activeModal = { wrap, onClose, onKey };
  wrap.querySelector('.modal-close').focus({ preventScroll: true });
  return { body, close };
}

export function closeModal() {
  if (!activeModal) return;
  const { wrap, onClose, onKey } = activeModal;
  activeModal = null;
  document.removeEventListener('keydown', onKey);
  wrap.remove();
  document.body.classList.remove('no-scroll');
  onClose?.();
}

export const isModalOpen = () => Boolean(activeModal);
