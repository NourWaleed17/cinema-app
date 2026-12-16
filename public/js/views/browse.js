import { api } from '../api.js';
import { card, esc, fmtCount, html } from '../ui.js';
import { genreOptions, sortOptions, typeOptions, yearOptions } from './filters.js';

const HUES = [12, 28, 200, 265, 330, 150, 220, 45, 290, 0, 180, 340, 240, 90, 20, 110];

/** /browse — every genre with its title counts. */
export async function genresView({ app, isCurrent }) {
  app.innerHTML = '<div class="page"><h1 class="page-title">Genres</h1><div class="genre-grid loading"></div></div>';
  const genres = await api.genres();
  if (!isCurrent()) return;
  const gridEl = app.querySelector('.genre-grid');
  gridEl.classList.remove('loading');
  gridEl.innerHTML = genres
    .map((g, i) => html`<a class="genre-tile" href="/genre/${encodeURIComponent(g.name)}" data-link style="--h:${HUES[i % HUES.length]}">
      <span class="genre-name">${esc(g.name)}</span>
      <span class="genre-count">${esc(g.name)} — ${fmtCount(g.movieCount)} films${g.tvCount ? ` · ${fmtCount(g.tvCount)} shows` : ''}</span>
    </a>`)
    .join('');
}

/**
 * /browse?type=movie|tv|all&… and /genre/:name — a filterable title grid.
 */
export async function titlesView({ app, params, query, isCurrent }) {
  const genre = params[0] || query.get('genre') || '';
  const type = query.get('type') === 'all' ? '' : query.get('type') || '';
  const fixed = {
    uhd: query.get('uhd') || undefined,
    award: query.get('award') || undefined,
    min_rating: query.get('min_rating') || undefined,
  };
  const state = { genre, type, year: query.get('year') || '', sort: query.get('sort') || 'popularity', page: 1 };

  const genres = await api.genres();
  if (!isCurrent()) return;
  const g = genres.find((x) => x.name.toLowerCase() === genre.toLowerCase());

  const heading = params[0]
    ? `${esc(g?.name || genre)}`
    : fixed.uhd ? '4K' : fixed.award ? 'Award Winners' : fixed.min_rating ? `Highly Rated (${fixed.min_rating}+)` : type === 'tv' ? 'TV Shows' : type === 'movie' ? 'Movies' : 'Movies & TV';
  const sub = params[0] && g ? `${esc(g.name)} — ${fmtCount(g.movieCount)} films${g.tvCount ? ` · ${fmtCount(g.tvCount)} shows` : ''}` : '';

  app.innerHTML = html`<div class="page">
    <div class="page-head">
      <div><h1 class="page-title">${heading}</h1>${sub ? `<p class="page-sub">${sub}</p>` : ''}</div>
      <form class="filters" onsubmit="return false">
        ${params[0] ? '' : `<label><span class="sr-only">Genre</span><select name="genre">${genreOptions(genres, genre)}</select></label>`}
        <label><span class="sr-only">Type</span><select name="type">${typeOptions(type)}</select></label>
        <label><span class="sr-only">Year</span><select name="year">${yearOptions(state.year)}</select></label>
        <label><span class="sr-only">Sort</span><select name="sort">${sortOptions(state.sort)}</select></label>
      </form>
    </div>
    <p class="result-count muted"></p>
    <div class="grid"></div>
    <div class="load-more-wrap"><button class="btn btn-ghost load-more" hidden>Load more</button></div>
  </div>`;

  const gridEl = app.querySelector('.grid');
  const more = app.querySelector('.load-more');
  const count = app.querySelector('.result-count');

  async function load(reset) {
    if (reset) {
      state.page = 1;
      gridEl.innerHTML = '<div class="card skeleton"><div class="card-poster"></div></div>'.repeat(12);
    }
    const res = await api.browse({ genre: state.genre, type: state.type, year: state.year, sort: state.sort, page: state.page, limit: 36, ...fixed });
    if (!isCurrent()) return;
    if (reset) gridEl.innerHTML = '';
    gridEl.insertAdjacentHTML('beforeend', res.results.map(card).join(''));
    count.textContent = `${fmtCount(res.total)} title${res.total === 1 ? '' : 's'}`;
    more.hidden = state.page * res.pageSize >= res.total;
    if (!res.total) gridEl.innerHTML = '<p class="empty">Nothing matches these filters.</p>';
  }

  app.querySelector('.filters').addEventListener('change', (e) => {
    state[e.target.name] = e.target.value;
    const p = new URLSearchParams(location.search);
    for (const k of ['genre', 'type', 'year', 'sort']) {
      if (k === 'genre' && params[0]) continue;
      if (state[k]) p.set(k, state[k]);
      else if (k === 'type') p.set('type', 'all');
      else p.delete(k);
    }
    history.replaceState(null, '', `${location.pathname}?${p}`);
    load(true);
  });
  more.addEventListener('click', () => {
    state.page++;
    load(false);
  });
  await load(true);
}
