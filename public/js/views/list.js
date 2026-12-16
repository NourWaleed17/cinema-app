import { api } from '../api.js';
import { icon } from '../icons.js';
import { card, continueCard, esc, html, img, ratingText } from '../ui.js';
import { continueWatching, watchlist } from '../store.js';

export function listView({ app }) {
  const render = () => {
    const list = watchlist();
    const cont = continueWatching();
    app.innerHTML = html`<div class="page">
      <h1 class="page-title">My List</h1>
      ${list.length ? `<div class="grid">${list.map(card).join('')}</div>` : `<div class="empty-state">${icon('list')}<p>Titles you add with the ${icon('list', 'inline')} button show up here.</p><a class="btn" href="/" data-link>Browse titles</a></div>`}
      ${cont.length ? `<h2 class="section-title">Continue watching</h2><div class="grid">${cont.map(continueCard).join('')}</div>` : ''}
    </div>`;
  };
  render();
  const onStore = (e) => e.detail?.key === 'rh.watchlist' && render();
  window.addEventListener('rh:store', onStore);
  return () => window.removeEventListener('rh:store', onStore);
}

export async function collectionView({ app, params, isCurrent }) {
  const all = await api.collections();
  if (!isCurrent()) return;
  const c = all.find((x) => x.id === params[0]);
  if (!c) {
    app.innerHTML = '<div class="page empty-state"><h1>Collection not found</h1><a class="btn" href="/" data-link>Back to home</a></div>';
    return;
  }
  app.innerHTML = html`<div class="collection-hero">
      <div class="hero-backdrop">${img(c.backdrop, '')}</div><div class="hero-shade"></div>
      <div class="page collection-head">
        <p class="eyebrow">Collection</p>
        <h1 class="page-title">${esc(c.name)} Collection — ${c.count} films</h1>
        <p class="muted">${c.years[0]}–${c.years[1]} · ${icon('star', 'inline')} ${ratingText(c.rating)} average</p>
        <a class="btn btn-play" href="/watch/${encodeURIComponent(c.titles[0].id)}" data-link>${icon('play')} Play the first film</a>
      </div>
    </div>
    <div class="page"><div class="grid">${c.titles.map(card).join('')}</div></div>`;
}
