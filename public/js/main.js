import { icon } from './icons.js';
import { closeModal, isModalOpen } from './ui.js';
import { removeProgress } from './store.js';
import { homeView } from './views/home.js';
import { genresView, titlesView } from './views/browse.js';
import { searchView } from './views/search.js';
import { listView, collectionView } from './views/list.js';
import { openDetail, titlePageView } from './views/detail.js';
import { watchView } from './views/watch.js';

const app = document.getElementById('app');
const header = document.getElementById('site-header');
document.getElementById('header-search').innerHTML = icon('search');

const routes = [
  [/^\/$/, homeView, 'home'],
  [/^\/browse\/?$/, (ctx) => (ctx.query.get('type') ? titlesView(ctx) : genresView(ctx)), (q) => (q.get('type') === 'movie' ? 'movies' : q.get('type') === 'tv' ? 'tv' : 'genres')],
  [/^\/genre\/([^/]+)\/?$/, titlesView, 'genres'],
  [/^\/search\/?$/, searchView, 'search'],
  [/^\/list\/?$/, listView, 'list'],
  [/^\/collection\/([^/]+)\/?$/, collectionView, 'genres'],
  [/^\/title\/([^/]+)\/?$/, titlePageView, ''],
  [/^\/watch\/([^/]+)\/?$/, watchView, 'watch'],
];

let cleanup = null;
let renderId = 0;

async function render() {
  const url = new URL(location.href);
  const id = ++renderId;
  closeModal();
  if (typeof cleanup === 'function') cleanup();
  cleanup = null;

  const match = routes.find(([re]) => re.test(url.pathname));
  const [re, view, navKey] = match || routes[0];
  const params = url.pathname.match(re)?.slice(1).map(decodeURIComponent) || [];
  const nav = typeof navKey === 'function' ? navKey(url.searchParams) : navKey;

  document.body.classList.toggle('watch-mode', nav === 'watch');
  header.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === nav));
  app.innerHTML = '';
  app.className = `view view-${nav || 'page'}`;
  window.scrollTo(0, 0);

  try {
    const result = await view({ app, params, query: url.searchParams, isCurrent: () => id === renderId });
    if (id === renderId) cleanup = result;
    else if (typeof result === 'function') result();
  } catch (err) {
    if (id !== renderId) return;
    console.error(err);
    app.innerHTML = `<div class="page empty-state">${icon('alert')}<h1>Something went wrong</h1><p>${String(err.message || err)}</p><a class="btn" href="/" data-link>Back to home</a></div>`;
  }
}

export function navigate(href, { replace = false } = {}) {
  if (replace) history.replaceState(null, '', href);
  else history.pushState(null, '', href);
  render();
}
window.rhNavigate = navigate;

document.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

  const remove = e.target.closest('[data-remove-progress]');
  if (remove) {
    e.preventDefault();
    removeProgress(remove.dataset.removeProgress);
    remove.closest('.card')?.remove();
    return;
  }

  const titleLink = e.target.closest('a[data-title-id]');
  if (titleLink) {
    e.preventDefault();
    openDetail(titleLink.dataset.titleId);
    return;
  }

  const a = e.target.closest('a[href]');
  if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/sample-')) return;
  e.preventDefault();
  if (isModalOpen()) closeModal();
  navigate(url.pathname + url.search);
});

window.addEventListener('popstate', render);
window.addEventListener('scroll', () => header.classList.toggle('scrolled', window.scrollY > 10), { passive: true });

render();
