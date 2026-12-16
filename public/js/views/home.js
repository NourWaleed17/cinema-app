import { api } from '../api.js';
import { icon } from '../icons.js';
import { card, collectionCard, continueCard, esc, html, img, ratingText, row, runtime } from '../ui.js';
import { continueWatching, inWatchlist, toggleWatchlist } from '../store.js';
import { openDetail } from './detail.js';

const cards = (list) => (list.length ? list.map(card).join('') : '');
const browseRow = (filters) => async () => cards((await api.browse({ limit: 24, ...filters })).results);

export async function homeView({ app, isCurrent }) {
  const today = new Date();
  const mmdd = `${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const dayLabel = today.toLocaleDateString('en-US', { month: 'long', day: 'numeric' });

  const hero = document.createElement('section');
  hero.className = 'hero hero-loading';
  const rows = document.createElement('div');
  rows.className = 'rows';
  app.append(hero, rows);

  const continueRow = () =>
    row({
      title: 'Continue watching',
      className: 'row-continue',
      load: () => {
        const list = continueWatching();
        return list.length ? list.map(continueCard).join('') : '';
      },
    });

  rows.append(
    continueRow(),
    row({ title: 'Trending', href: '/browse?type=movie&sort=popularity', load: browseRow({ type: 'movie', sort: 'popularity' }) }),
    row({ title: 'Trending TV', href: '/browse?type=tv&sort=popularity', load: browseRow({ type: 'tv', sort: 'popularity' }) }),
    row({ title: 'Top Rated', href: '/browse?type=all&sort=rating', load: browseRow({ sort: 'rating' }) }),
    row({ title: 'Just Added', href: '/browse?type=all&sort=added', load: browseRow({ sort: 'added' }) }),
    row({ title: '4K', href: '/browse?type=all&uhd=1', load: browseRow({ uhd: 1 }) }),
    row({ title: 'Highly Rated (8.8+)', href: '/browse?type=all&min_rating=8.8&sort=rating', load: browseRow({ min_rating: 8.8, sort: 'rating' }) }),
    row({
      title: 'Collections',
      className: 'row-collections',
      load: async () => {
        const list = await api.collections();
        return list.length ? list.map(collectionCard).join('') : '';
      },
    }),
    row({ title: 'Award Winners', href: '/browse?type=all&award=1', load: browseRow({ award: 1, sort: 'rating' }) }),
    row({ title: `Released on this day · ${dayLabel}`, load: browseRow({ released_on: mmdd, sort: 'year' }) }),
  );

  // Refresh "Continue watching" when coming back to the tab.
  const onStore = (e) => {
    if (e.detail?.key !== 'rh.progress') return;
    rows.querySelector('.row-continue')?.replaceWith(continueRow());
  };
  window.addEventListener('rh:store', onStore);

  const [trending, genres] = await Promise.all([api.browse({ sort: 'popularity', limit: 12 }), api.genres()]);
  if (!isCurrent()) return () => window.removeEventListener('rh:store', onStore);

  for (const g of genres) {
    rows.append(row({ title: g.name, href: `/genre/${encodeURIComponent(g.name)}`, load: browseRow({ genre: g.name }) }));
  }

  const featured = trending.results.find((t) => t.rating >= 7) || trending.results[0];
  if (featured) renderHero(hero, featured);
  else hero.remove();

  return () => window.removeEventListener('rh:store', onStore);
}

function renderHero(hero, t) {
  hero.classList.remove('hero-loading');
  const watchHref = `/watch/${encodeURIComponent(t.id)}`;
  const listed = inWatchlist(t.id);
  hero.innerHTML = html`
    <div class="hero-backdrop">${img(t.backdrop, '')}</div>
    <div class="hero-shade"></div>
    <div class="hero-content">
      <div class="hero-poster">${img(t.poster, t.title)}</div>
      <div class="hero-info">
        <p class="eyebrow">Featured ${t.type === 'tv' ? 'series' : 'film'}</p>
        <h1 class="hero-title">${esc(t.title)}</h1>
        <div class="meta-line">
          <span class="rating">${icon('star')} ${ratingText(t.rating)}</span>
          <span>${t.year}</span>
          ${t.runtime ? `<span>${runtime(t.runtime)}</span>` : ''}
          ${t.ageRating ? `<span class="age">${esc(t.ageRating)}</span>` : ''}
          ${t.is4k ? '<span class="age">4K</span>' : ''}
        </div>
        <div class="genre-pills">${t.genres.map((g) => `<a class="pill" href="/genre/${encodeURIComponent(g)}" data-link>${esc(g)}</a>`).join('')}</div>
        <p class="hero-plot">${esc(t.plot)}</p>
        <div class="hero-actions">
          <a class="btn btn-play" href="${watchHref}" data-link>${icon('play')} Play</a>
          <button class="btn btn-ghost" data-info>${icon('info')} More info</button>
          <button class="btn btn-icon" data-list aria-pressed="${listed}" aria-label="${listed ? 'Remove from My List' : 'Add to My List'}" title="My List">${icon(listed ? 'listAdded' : 'list')}</button>
        </div>
      </div>
    </div>`;
  hero.querySelector('[data-info]').addEventListener('click', () => openDetail(t.id));
  const listBtn = hero.querySelector('[data-list]');
  listBtn.addEventListener('click', () => {
    const added = toggleWatchlist(t);
    listBtn.innerHTML = icon(added ? 'listAdded' : 'list');
    listBtn.setAttribute('aria-pressed', added);
    listBtn.setAttribute('aria-label', added ? 'Remove from My List' : 'Add to My List');
  });
}
