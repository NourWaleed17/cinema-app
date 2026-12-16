import { esc } from '../ui.js';

const THIS_YEAR = new Date().getFullYear();

export function yearOptions(selected = '') {
  const decades = [];
  for (let d = Math.floor(THIS_YEAR / 10) * 10; d >= 1950; d -= 10) decades.push([`${d}-${d + 9}`, `${d}s`]);
  const years = [];
  for (let y = THIS_YEAR; y >= 1950; y--) years.push([String(y), String(y)]);
  const opt = ([v, label]) => `<option value="${v}" ${v === selected ? 'selected' : ''}>${label}</option>`;
  return `<option value="">Any year</option><optgroup label="Decades">${decades.map(opt).join('')}</optgroup><optgroup label="Years">${years.map(opt).join('')}</optgroup>`;
}

export function genreOptions(genres, selected = '') {
  return `<option value="">All genres</option>${genres.map((g) => `<option value="${esc(g.name)}" ${g.name === selected ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}`;
}

export function typeOptions(selected = '') {
  return [['', 'Movies & TV'], ['movie', 'Movies'], ['tv', 'TV Shows']]
    .map(([v, l]) => `<option value="${v}" ${v === selected ? 'selected' : ''}>${l}</option>`)
    .join('');
}

export function sortOptions(selected = 'popularity') {
  return [['popularity', 'Trending'], ['rating', 'Top rated'], ['added', 'Just added'], ['year', 'Newest'], ['title', 'A–Z']]
    .map(([v, l]) => `<option value="${v}" ${v === selected ? 'selected' : ''}>${l}</option>`)
    .join('');
}
