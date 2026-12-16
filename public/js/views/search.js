import { api } from '../api.js';
import { icon } from '../icons.js';
import { card, esc, fmtCount, html } from '../ui.js';
import { genreOptions, typeOptions, yearOptions } from './filters.js';

export async function searchView({ app, query, isCurrent }) {
  const state = { q: query.get('q') || '', genre: query.get('genre') || '', year: query.get('year') || '', type: query.get('type') || '' };
  const genres = await api.genres();
  if (!isCurrent()) return;

  app.innerHTML = html`<div class="page search-page">
    <form class="search-bar" role="search" onsubmit="return false">
      ${icon('search')}
      <input type="search" name="q" placeholder="Search titles, people, genres" value="${esc(state.q)}" autocomplete="off" aria-label="Search" autofocus>
    </form>
    <form class="filters" onsubmit="return false">
      <label><span class="sr-only">Genre</span><select name="genre">${genreOptions(genres, state.genre)}</select></label>
      <label><span class="sr-only">Year</span><select name="year">${yearOptions(state.year)}</select></label>
      <label><span class="sr-only">Type</span><select name="type">${typeOptions(state.type)}</select></label>
    </form>
    <p class="result-count muted"></p>
    <div class="grid search-results"></div>
  </div>`;

  const input = app.querySelector('input[name=q]');
  const results = app.querySelector('.search-results');
  const count = app.querySelector('.result-count');
  input.focus();
  input.setSelectionRange(input.value.length, input.value.length);

  let seq = 0;
  let timer;
  async function run() {
    const p = new URLSearchParams(Object.entries(state).filter(([, v]) => v));
    history.replaceState(null, '', `/search${p.toString() ? `?${p}` : ''}`);
    const mine = ++seq;
    if (!state.q.trim() && !state.genre && !state.year && !state.type) {
      results.innerHTML = '<p class="empty">Start typing to search, or pick a genre or year.</p>';
      count.textContent = '';
      return;
    }
    results.classList.add('is-loading');
    try {
      const res = await api.search(state.q.trim(), { genre: state.genre, year: state.year, type: state.type, limit: 60 });
      if (mine !== seq || !isCurrent()) return;
      results.innerHTML = res.results.length ? res.results.map(card).join('') : `<p class="empty">No results${state.q ? ` for “${esc(state.q)}”` : ''}.</p>`;
      count.textContent = res.total ? `${fmtCount(res.total)} result${res.total === 1 ? '' : 's'}${res.total > res.results.length ? ` · showing ${res.results.length}` : ''}` : '';
    } catch (err) {
      if (mine === seq) results.innerHTML = `<p class="empty">${esc(err.message)}</p>`;
    } finally {
      if (mine === seq) results.classList.remove('is-loading');
    }
  }

  input.addEventListener('input', () => {
    state.q = input.value;
    clearTimeout(timer);
    timer = setTimeout(run, 180);
  });
  app.querySelector('.filters').addEventListener('change', (e) => {
    state[e.target.name] = e.target.value;
    run();
  });
  run();
  return () => clearTimeout(timer);
}
