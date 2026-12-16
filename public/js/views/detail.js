import { api } from '../api.js';
import { icon } from '../icons.js';
import { card, el, esc, html, img, openModal, ratingText, runtime } from '../ui.js';
import { getPosition, getProgress, inWatchlist, toggleWatchlist } from '../store.js';

/** Card clicks open the title in a modal over the current page. */
export async function openDetail(id) {
  const container = el('<div class="detail detail-modal"><div class="detail-loading"><div class="spinner"></div></div></div>');
  const { close } = openModal(container, { className: 'modal-detail' });
  try {
    const title = await api.title(id);
    if (!container.isConnected) return;
    renderDetail(container, title, { close });
  } catch (err) {
    container.innerHTML = `<div class="detail-loading">${icon('alert')} ${esc(err.message)}</div>`;
  }
}

/** /title/:id — the same detail view as a full page. */
export async function titlePageView({ app, params, isCurrent }) {
  const title = await api.title(params[0]);
  if (!isCurrent()) return;
  const container = el('<div class="detail detail-page"></div>');
  app.appendChild(container);
  renderDetail(container, title, {});
}

export function watchHref(t, season, episode) {
  return `/watch/${encodeURIComponent(t.id)}${season ? `?s=${season}&e=${episode}` : ''}`;
}

function resumeInfo(t) {
  const p = getProgress(t.id);
  if (!p || p.finished || p.time < 15) return null;
  return p;
}

export function renderDetail(container, t, { close }) {
  const resume = resumeInfo(t);
  const playHref = resume ? watchHref(t, resume.season, resume.episode) : watchHref(t, t.seasons ? t.seasons[0]?.season : undefined, t.seasons ? t.seasons[0]?.episodes[0]?.episode : undefined);
  const playLabel = resume ? `Resume${resume.season ? ` S${resume.season}:E${resume.episode}` : ''}` : 'Play';
  const listed = inWatchlist(t.id);

  container.innerHTML = html`
    <div class="detail-banner">
      ${img(t.backdrop, '')}
      <div class="detail-banner-shade"></div>
      <div class="detail-banner-content">
        <div class="detail-poster">${img(t.poster, t.title)}</div>
        <div>
          <h1 class="detail-title">${esc(t.title)}</h1>
          <div class="meta-line">
            <span class="rating">${icon('star')} ${ratingText(t.rating)}</span>
            <span>${t.year}</span>
            ${t.type === 'tv' && t.seasons ? `<span>${t.seasons.length} season${t.seasons.length > 1 ? 's' : ''}</span>` : t.runtime ? `<span>${runtime(t.runtime)}</span>` : ''}
            ${t.ageRating ? `<span class="age">${esc(t.ageRating)}</span>` : ''}
            ${t.is4k ? '<span class="age">4K</span>' : ''}
          </div>
          <div class="detail-actions">
            <a class="btn btn-play" href="${playHref}" data-link>${icon('play')} ${playLabel}</a>
            <button class="btn btn-ghost" data-list aria-pressed="${listed}">${icon(listed ? 'listAdded' : 'list')} <span>${listed ? 'In My List' : 'My List'}</span></button>
          </div>
        </div>
      </div>
    </div>
    <div class="detail-body">
      <div class="detail-main">
        <p class="detail-plot">${esc(t.plot)}</p>
        ${t.awards.length ? `<p class="awards">🏆 ${t.awards.map(esc).join(' · ')}</p>` : ''}
        ${t.collection ? `<p><a class="link" href="/collection/${encodeURIComponent(t.collection.id)}" data-link>Part of the ${esc(t.collection.name)} Collection ${icon('chevronRight', 'inline')}</a></p>` : ''}
        <div class="episodes"></div>
      </div>
      <aside class="detail-side">
        <p><span class="muted">Genres:</span> ${t.genres.map((g) => `<a class="link" href="/genre/${encodeURIComponent(g)}" data-link>${esc(g)}</a>`).join(', ')}</p>
        ${t.cast.length ? `<p><span class="muted">Cast:</span> ${t.cast.map((c) => `${esc(c.name)}${c.character ? ` <span class="muted">as ${esc(c.character)}</span>` : ''}`).join(', ')}</p>` : ''}
        ${t.releaseDate ? `<p><span class="muted">Released:</span> ${new Date(`${t.releaseDate}T12:00:00`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</p>` : ''}
      </aside>
    </div>
    <section class="detail-related"><h2 class="section-title">More like this</h2><div class="grid grid-small"></div></section>`;

  const listBtn = container.querySelector('[data-list]');
  listBtn.addEventListener('click', () => {
    const added = toggleWatchlist(t);
    listBtn.innerHTML = `${icon(added ? 'listAdded' : 'list')} <span>${added ? 'In My List' : 'My List'}</span>`;
    listBtn.setAttribute('aria-pressed', added);
  });

  if (t.type === 'tv' && t.seasons?.length) renderEpisodes(container.querySelector('.episodes'), t, resume?.season || t.seasons[0].season);

  api
    .browse({ genre: t.genres[0], limit: 13, sort: 'rating' })
    .then((res) => {
      const related = res.results.filter((x) => x.id !== t.id).slice(0, 12);
      const gridEl = container.querySelector('.detail-related .grid');
      if (!related.length) container.querySelector('.detail-related').remove();
      else gridEl.innerHTML = related.map(card).join('');
    })
    .catch(() => container.querySelector('.detail-related')?.remove());

  // Inside the modal, clicking a related title swaps the modal content.
  if (close) {
    container.querySelector('.detail-related').addEventListener('click', async (e) => {
      const a = e.target.closest('a[data-title-id]');
      if (!a) return;
      e.preventDefault();
      e.stopPropagation();
      container.innerHTML = '<div class="detail-loading"><div class="spinner"></div></div>';
      container.closest('.modal-backdrop')?.scrollTo(0, 0);
      renderDetail(container, await api.title(a.dataset.titleId), { close });
    });
  }
}

function renderEpisodes(root, t, season) {
  const s = t.seasons.find((x) => x.season === Number(season)) || t.seasons[0];
  root.innerHTML = html`<div class="episodes-head">
      <h2 class="section-title">Episodes</h2>
      ${t.seasons.length > 1 ? `<select class="season-select" aria-label="Season">${t.seasons.map((x) => `<option value="${x.season}" ${x.season === s.season ? 'selected' : ''}>Season ${x.season}</option>`).join('')}</select>` : `<span class="muted">Season ${s.season}</span>`}
    </div>
    <ol class="episode-list">${s.episodes
      .map((ep) => {
        const pos = getPosition(t.id, s.season, ep.episode);
        const pct = pos ? Math.min(100, (pos.time / pos.duration) * 100) : 0;
        return html`<li><a class="episode" href="${watchHref(t, s.season, ep.episode)}" data-link>
          <span class="episode-num">${ep.episode}</span>
          <span class="episode-info"><strong>${esc(ep.title)}</strong>${ep.plot ? `<span class="muted">${esc(ep.plot)}</span>` : ''}${pct ? `<span class="episode-progress"><span style="width:${pct}%"></span></span>` : ''}</span>
          <span class="muted episode-time">${ep.runtime ? runtime(ep.runtime) : ''}</span>
          <span class="episode-play">${icon('play')}</span>
        </a></li>`;
      })
      .join('')}</ol>`;
  root.querySelector('.season-select')?.addEventListener('change', (e) => renderEpisodes(root, t, e.target.value));
}
