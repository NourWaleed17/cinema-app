import { api } from '../api.js';
import { icon } from '../icons.js';
import { card, esc, html, ratingText, row, runtime } from '../ui.js';
import { getPosition, getProgress, loadSettings, savePosition } from '../store.js';
import { Player } from '../player/Player.js';

function episodeList(title) {
  return (title.seasons || []).flatMap((s) => s.episodes.map((e) => ({ season: s.season, ...e })));
}

function findNext(title, season, episode) {
  const all = episodeList(title);
  const i = all.findIndex((e) => e.season === season && e.episode === episode);
  return i >= 0 ? all[i + 1] || null : null;
}

export async function watchView({ app, params, query, isCurrent }) {
  const id = params[0];
  app.innerHTML = '<div class="watch-page"><div class="player-shell"><div class="player-root player placeholder"><div class="p-spinner"></div></div></div></div>';
  const [title, serverSettings] = await Promise.all([api.title(id), api.settings().catch(() => ({}))]);
  if (!isCurrent()) return;
  const settings = loadSettings(serverSettings.player);
  const isTv = title.type === 'tv' && title.seasons?.length;

  // Which episode? URL first, then where the viewer left off, then S1E1.
  const state = { season: undefined, episode: undefined };
  if (isTv) {
    const all = episodeList(title);
    const p = getProgress(id);
    let s = Number(query.get('s')) || p?.season || title.seasons[0].season;
    let e = Number(query.get('e')) || (p && p.season === s ? p.episode : 0);
    if (p?.finished && !query.get('e') && p.season === s && p.episode === e) {
      const nx = findNext(title, s, e);
      if (nx) [s, e] = [nx.season, nx.episode];
    }
    const hit = all.find((x) => x.season === s && x.episode === (e || 1)) || all[0];
    state.season = hit.season;
    state.episode = hit.episode;
  }

  const epInfo = () => episodeList(title).find((x) => x.season === state.season && x.episode === state.episode);
  const subtitleFor = () => (isTv ? `S${state.season}:E${state.episode} · ${epInfo()?.title || ''}` : '');
  const startFor = () => {
    const pos = getPosition(id, state.season, state.episode);
    return settings.playback.resume && pos && !pos.finished ? pos.time : 0;
  };

  const { sources } = await api.sources(id, state.season, state.episode);
  if (!isCurrent()) return;

  app.innerHTML = html`<div class="watch-page">
    <div class="player-shell"><div class="player-root"></div></div>
    <div class="watch-below">
      <div class="next-bar" hidden></div>
      <section class="episode-picker" hidden></section>
      <section class="watch-meta"></section>
      <div class="watch-related"></div>
    </div>
  </div>`;

  const nextBar = app.querySelector('.next-bar');
  const picker = app.querySelector('.episode-picker');
  const startAt = startFor();

  const player = new Player(app.querySelector('.player-root'), {
    title,
    subtitle: subtitleFor(),
    sources,
    settings,
    startAt,
    resumed: startAt > 0,
    hasNext: Boolean(isTv && findNext(title, state.season, state.episode)),
    onBack: () => (history.length > 1 ? history.back() : window.rhNavigate('/')),
    onProgress: ({ time, duration }) =>
      savePosition(title, { season: state.season, episode: state.episode, episodeTitle: epInfo()?.title, time, duration }),
    onEnded: ({ autoNext }) => {
      const nx = isTv && findNext(title, state.season, state.episode);
      if (nx && autoNext) playEpisode(nx.season, nx.episode);
    },
    onNextEpisode: () => {
      const nx = findNext(title, state.season, state.episode);
      if (nx) playEpisode(nx.season, nx.episode);
    },
  });

  async function playEpisode(season, episode) {
    state.season = season;
    state.episode = episode;
    picker.dataset.season = season;
    history.replaceState(null, '', `/watch/${encodeURIComponent(id)}?s=${season}&e=${episode}`);
    renderBelow();
    try {
      const res = await api.sources(id, season, episode);
      if (state.season !== season || state.episode !== episode) return;
      const start = startFor();
      player.setEpisode({ sources: res.sources, subtitle: subtitleFor(), hasNext: Boolean(findNext(title, season, episode)), startAt: start, resumed: start > 0 });
    } catch (err) {
      player.toast(`Couldn't load S${season}:E${episode}: ${err.message}`);
    }
  }

  function renderBelow() {
    const nx = isTv && findNext(title, state.season, state.episode);
    nextBar.hidden = !nx;
    if (nx) {
      nextBar.innerHTML = html`<div class="next-bar-text"><span class="muted">Next episode</span><strong>S${nx.season}:E${nx.episode} · ${esc(nx.title)}</strong></div>
        <button class="btn btn-play btn-small" data-ep="${nx.season}:${nx.episode}">${icon('next')} Play next</button>`;
    }
    if (isTv) {
      picker.hidden = false;
      const season = title.seasons.find((s) => s.season === Number(picker.dataset.season || state.season)) || title.seasons[0];
      picker.dataset.season = season.season;
      picker.innerHTML = html`<div class="episodes-head">
          <h2 class="section-title">Episodes</h2>
          <select class="season-select" aria-label="Season">${title.seasons.map((s) => `<option value="${s.season}" ${s.season === season.season ? 'selected' : ''}>Season ${s.season}</option>`).join('')}</select>
        </div>
        <div class="episode-strip">${season.episodes
          .map((e) => {
            const pos = getPosition(id, season.season, e.episode);
            const pct = pos ? Math.min(100, (pos.time / pos.duration) * 100) : 0;
            const current = season.season === state.season && e.episode === state.episode;
            return html`<button class="episode-chip ${current ? 'current' : ''}" data-ep="${season.season}:${e.episode}" aria-current="${current}">
              <span class="episode-num">E${e.episode}</span><span class="episode-chip-title">${esc(e.title)}</span>
              ${e.runtime ? `<span class="muted">${runtime(e.runtime)}</span>` : ''}
              ${pct ? `<span class="episode-progress"><span style="width:${pct}%"></span></span>` : ''}
            </button>`;
          })
          .join('')}</div>`;
      picker.querySelector('.current')?.scrollIntoView({ block: 'nearest', inline: 'center' });
    }
    const ep = epInfo();
    app.querySelector('.watch-meta').innerHTML = html`
      <h1 class="watch-title">${esc(title.title)}${ep ? ` <span class="muted">· S${state.season}:E${state.episode} ${esc(ep.title)}</span>` : ''}</h1>
      <div class="meta-line">
        <span class="rating">${icon('star')} ${ratingText(title.rating)}</span>
        <span>${title.year}</span>
        <span>${runtime(ep?.runtime || title.runtime)}</span>
        ${title.ageRating ? `<span class="age">${esc(title.ageRating)}</span>` : ''}
        ${title.is4k ? '<span class="age">4K</span>' : ''}
      </div>
      <div class="genre-pills">${title.genres.map((g) => `<a class="pill" href="/genre/${encodeURIComponent(g)}" data-link>${esc(g)}</a>`).join('')}</div>
      <p class="watch-plot">${esc(ep?.plot || title.plot)}</p>
      ${title.cast.length ? `<p class="watch-cast"><span class="muted">Cast:</span> ${title.cast.map((c) => esc(c.name)).join(', ')}</p>` : ''}`;
  }

  app.querySelector('.watch-below').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ep]');
    if (!b) return;
    const [s, ep] = b.dataset.ep.split(':').map(Number);
    playEpisode(s, ep);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  picker.addEventListener('change', (e) => {
    if (!e.target.matches('.season-select')) return;
    picker.dataset.season = e.target.value;
    renderBelow();
  });

  renderBelow();
  app.querySelector('.watch-related').appendChild(
    row({
      title: 'Related titles',
      load: async () => {
        const res = await api.browse({ genre: title.genres[0], sort: 'rating', limit: 21 });
        const list = res.results.filter((t) => t.id !== title.id).slice(0, 20);
        return list.length ? list.map(card).join('') : '';
      },
    }),
  );

  return () => player.destroy();
}
