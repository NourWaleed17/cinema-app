import { icon } from '../icons.js';
import { clock, el, esc } from '../ui.js';
import { saveSettings } from '../store.js';
import { LANGUAGES, translator } from './i18n.js';
import { IframeAdapter, VideoAdapter } from './adapters.js';

const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const SKIPS = [5, 10, 15, 20, 30];
const SLEEPS = [0, 15, 30, 45, 60, 90, 'end'];
const SUB_STYLES = ['standard', 'large', 'small', 'highContrast', 'yellow'];
const LOOKS = {
  standard: '',
  vivid: 'saturate(1.35) contrast(1.08)',
  warm: 'sepia(.22) saturate(1.15)',
  cool: 'hue-rotate(-10deg) saturate(1.05) brightness(1.03)',
  cinema: 'contrast(1.15) brightness(.95) saturate(.9)',
  mono: 'grayscale(1)',
};
const FITS = { fit: 'contain', fill: 'cover', stretch: 'fill', original: 'none' };
const SOUNDS = ['standard', 'night', 'voice'];
const BOOSTS = [1, 1.5, 2, 3];
const DEFAULT_QUALITIES = ['2160p', '1080p', '720p', '480p'];
const LOAD_TIMEOUT = { video: 15_000, iframe: 20_000 };

const ICON_FOR = {
  quality: 'quality', speed: 'speed', skip: 'skip', sleep: 'timer', playback: 'playback', subtitleAppearance: 'subtitleStyle',
  looks: 'looks', fit: 'fit', sound: 'sound', volumeBoost: 'boost', controls: 'controls',
};

/**
 * The watch-page player: top bar, overlay controls, settings sheet, server
 * switcher, gestures, fallback between sources, and progress reporting.
 */
export class Player {
  constructor(root, opts) {
    this.root = root;
    this.opts = opts;
    this.sources = opts.sources;
    this.settings = opts.settings;
    this.t = translator(this.settings.controls.language);
    this.failed = new Set();
    this.index = -1;
    this.brightness = 1;
    this.sleepEnd = false;
    this.disposers = [];
    this.render();
    this.bind();
    this.applySettings();
    if (this.sources.length) this.load(0, { startAt: opts.startAt || 0 });
    else this.showError('No servers are configured for this title.', 'Add a provider in providers.config.json.');
  }

  // ---- DOM ---------------------------------------------------------------

  render() {
    const t = this.t;
    const o = this.opts;
    this.root.classList.add('player', 'controls-on');
    this.root.dataset.state = 'loading';
    this.root.tabIndex = -1;
    this.root.innerHTML = `
      <div class="p-topbar">
        <button class="p-icon p-back" data-act="back" aria-label="${t('back')}">${icon('back')}</button>
        <div class="p-title"><strong>${esc(o.title.title)}</strong>${o.subtitle ? `<span>${esc(o.subtitle)}</span>` : ''}</div>
        <button class="p-server" data-act="servers" aria-haspopup="dialog"><span class="p-server-name">—</span>${icon('chevronDown')}</button>
        <div class="p-top-icons">
          <div class="p-vol">
            <button class="p-icon" data-act="mute" aria-label="${t('mute')}">${icon('volume')}</button>
            <div class="p-vol-pop"><input type="range" min="0" max="1" step="0.02" aria-label="${t('volume')}"></div>
          </div>
          <button class="p-icon" data-act="cast" aria-label="${t('cast')}">${icon('cast')}</button>
          <button class="p-icon" data-act="pip" aria-label="${t('pip')}">${icon('pip')}</button>
          <button class="p-icon" data-act="lock" aria-label="${t('lock')}" aria-pressed="false">${icon('unlock')}</button>
        </div>
      </div>
      <div class="p-stage">
        <div class="p-media"></div>
        <div class="p-dim"></div>
        <div class="p-overlay">
          <div class="p-center">
            <button class="p-skip" data-act="back10" aria-label="-10 s">${icon('back10')}</button>
            <button class="p-play" data-act="play" aria-label="${t('play')}">${icon('play')}</button>
            <button class="p-skip" data-act="fwd10" aria-label="+10 s">${icon('fwd10')}</button>
          </div>
          <div class="p-spinner" aria-hidden="true"></div>
          <button class="p-next-pill" data-act="next" hidden>${icon('next')} <span>${t('nextEpisode')}</span></button>
          <div class="p-bottom">
            <div class="p-bottom-row">
              <div class="p-time"><span class="p-cur">0:00:00</span> / <span class="p-dur">0:00:00</span><span class="p-ends"></span></div>
              <div class="p-bottom-icons">
                <button class="p-text-btn" data-act="speed" aria-label="${t('speed')}">1×</button>
                <button class="p-icon" data-act="cc" aria-label="${t('subtitles')}">${icon('cc')}</button>
                <button class="p-icon" data-act="settings" aria-label="${t('settings')}">${icon('gear')}</button>
                <button class="p-icon" data-act="fullscreen" aria-label="${t('fullscreen')}">${icon('fullscreen')}</button>
              </div>
            </div>
            <div class="p-progress" role="slider" tabindex="0" aria-label="Seek" aria-valuemin="0">
              <div class="p-rail"><div class="p-buffer"></div><div class="p-fill"></div></div><div class="p-thumb"></div><div class="p-hover-time"></div>
            </div>
          </div>
        </div>
        <div class="p-hud" aria-hidden="true"></div>
        <div class="p-error" hidden></div>
      </div>
      <div class="p-toasts" aria-live="polite"></div>
      <div class="p-layer p-sheet-layer" hidden><div class="p-sheet" role="dialog" aria-label="${t('settings')}"></div></div>
      <div class="p-layer p-modal-layer" hidden><div class="p-modal" role="dialog" aria-label="${t('servers')}"></div></div>`;
    const q = (s) => this.root.querySelector(s);
    this.$ = {
      media: q('.p-media'), dim: q('.p-dim'), overlay: q('.p-overlay'), cur: q('.p-cur'), dur: q('.p-dur'), ends: q('.p-ends'),
      fill: q('.p-fill'), buffer: q('.p-buffer'), thumb: q('.p-thumb'), progress: q('.p-progress'), hoverTime: q('.p-hover-time'),
      play: q('.p-play'), speed: q('[data-act=speed]'), server: q('.p-server-name'), hud: q('.p-hud'), error: q('.p-error'),
      toasts: q('.p-toasts'), sheetLayer: q('.p-sheet-layer'), sheet: q('.p-sheet'), modalLayer: q('.p-modal-layer'), modal: q('.p-modal'),
      mute: q('[data-act=mute]'), vol: q('.p-vol input'), fs: q('[data-act=fullscreen]'), lock: q('[data-act=lock]'), next: q('.p-next-pill'),
    };
  }

  listen(target, type, fn, options) {
    target.addEventListener(type, fn, options);
    this.disposers.push(() => target.removeEventListener(type, fn, options));
  }

  bind() {
    const acts = {
      back: () => this.opts.onBack?.(),
      servers: () => this.openServers(),
      mute: () => this.setMuted(!this.settings.muted),
      cast: () => this.cast(),
      pip: () => this.pip(),
      lock: () => this.toggleLock(),
      back10: () => this.seekBy(-this.settings.skip),
      fwd10: () => this.seekBy(this.settings.skip),
      play: () => this.togglePlay(),
      speed: () => this.openSheet('speed'),
      cc: () => this.openSheet('subtitles'),
      settings: () => this.openSheet('main'),
      fullscreen: () => this.toggleFullscreen(),
      next: () => this.opts.onNextEpisode?.(),
    };
    this.listen(this.root, 'click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b || !this.root.contains(b)) return;
      e.stopPropagation();
      acts[b.dataset.act]?.();
      this.showControls();
    });
    this.listen(this.$.vol, 'input', () => {
      this.setVolume(Number(this.$.vol.value));
    });

    this.bindPointer();
    this.bindProgress();

    // Show controls when the mouse moves; hide when it leaves.
    this.listen(this.root, 'pointermove', (e) => {
      if (e.pointerType === 'mouse') this.showControls();
    });
    this.listen(this.root, 'pointerleave', (e) => {
      if (e.pointerType === 'mouse' && !this.adapter?.paused) this.hideControls();
    });
    this.listen(this.$.overlay, 'dblclick', (e) => {
      if (!e.target.closest('button, .p-progress')) this.toggleFullscreen();
    });

    // Close layers by tapping outside them.
    this.listen(this.$.sheetLayer, 'click', (e) => e.target === this.$.sheetLayer && this.closeSheet());
    this.listen(this.$.modalLayer, 'click', (e) => e.target === this.$.modalLayer && this.closeServers());

    this.listen(document, 'keydown', (e) => this.onKey(e));
    const onFs = () => this.onFullscreenChange();
    this.listen(document, 'fullscreenchange', onFs);
    this.listen(document, 'webkitfullscreenchange', onFs);
    if (screen.orientation) this.listen(screen.orientation, 'change', () => this.onRotate());
    this.listen(document, 'visibilitychange', () => document.hidden && this.reportProgress(true));

    this.tick = this.tick.bind(this);
    this.raf = requestAnimationFrame(this.tick);
  }

  // ---- Sources -----------------------------------------------------------------

  get source() {
    return this.sources[this.index];
  }

  qualitiesFor(source) {
    if (!source.url.includes('{quality}')) return [source.quality];
    return source.qualities.length ? source.qualities : DEFAULT_QUALITIES;
  }

  qualityFor(source) {
    const list = this.qualitiesFor(source);
    return list.includes(this.settings.quality) ? this.settings.quality : source.quality;
  }

  ccFor(source) {
    const cc = this.settings.cc;
    return cc !== 'off' && source.subs.some((s) => s.lang === cc) ? cc : '';
  }

  /** Fill {quality} and {cc}. Iframe sources without {cc} get ?cc=lang appended. */
  buildUrl(source) {
    let url = source.url.replace(/\{quality\}/g, encodeURIComponent(this.qualityFor(source)));
    const cc = this.ccFor(source);
    if (url.includes('{cc}')) url = url.replace(/\{cc\}/g, encodeURIComponent(cc));
    else if (source.player === 'iframe' && cc) url += `${url.includes('?') ? '&' : '?'}cc=${encodeURIComponent(cc)}`;
    return url.replace(/([?&])[\w-]+=(?=&|$)/g, '$1').replace(/&{2,}/g, '&').replace(/\?&/, '?').replace(/[?&]$/, '');
  }

  load(index, { startAt = 0 } = {}) {
    clearTimeout(this.loadTimer);
    clearTimeout(this.passiveTimer);
    this.adapter?.destroy();
    this.audio = null;
    this.index = index;
    const source = this.source;
    const url = this.buildUrl(source);
    this.pendingSeek = startAt > 1 ? startAt : 0;
    this.$.server.textContent = source.name;
    this.$.error.hidden = true;
    this.root.dataset.kind = source.player;
    this.root.dataset.state = 'loading';
    this.root.classList.remove('passive');

    const a = source.player === 'iframe'
      ? new IframeAdapter(this.$.media, source, url)
      : new VideoAdapter(this.$.media, source, url, { subs: source.subs, cc: this.ccFor(source), crossOrigin: source.cors });
    this.adapter = a;
    const mine = (fn) => (...args) => this.adapter === a && fn(...args);

    a.on('ready', mine(() => this.onReady()));
    a.on('error', mine((msg) => this.fail(msg)));
    a.on('play', mine(() => this.onPlayState()));
    a.on('pause', mine(() => {
      this.onPlayState();
      this.reportProgress(true);
    }));
    a.on('waiting', mine(() => (this.root.dataset.state = 'buffering')));
    a.on('playing', mine(() => this.onPlayState()));
    a.on('ended', mine(() => this.onEnded()));
    a.on('loaded', mine(() => {
      // An embed page loaded. If it doesn't announce itself, it runs on its own controls.
      clearTimeout(this.loadTimer);
      this.passiveTimer = setTimeout(mine(() => {
        if (!a.controllable) {
          this.root.classList.add('passive');
          this.root.dataset.state = 'playing';
        }
      }), 1500);
    }));
    this.loadTimer = setTimeout(mine(() => this.fail('timed out')), LOAD_TIMEOUT[source.player]);
    this.applyVisuals();
  }

  onReady() {
    clearTimeout(this.loadTimer);
    const a = this.adapter;
    a.setRate(this.settings.speed);
    a.setVolume(this.settings.volume);
    a.setMuted(this.settings.muted);
    a.setLoop(this.settings.playback.loop);
    this.failed.clear();
    if (this.pendingSeek) {
      a.seek(this.pendingSeek);
      if (this.opts.resumed) this.toast(`${this.t('resumedFrom')} ${clock(this.pendingSeek)}`);
      this.opts.resumed = false;
      this.pendingSeek = 0;
    }
    this.applyAudio();
    this.root.dataset.state = 'paused';
    Promise.resolve(a.play()).catch(() => {
      // Autoplay blocked: wait for the viewer to press play.
      this.onPlayState();
      this.showControls();
    });
  }

  fail(reason) {
    clearTimeout(this.loadTimer);
    if (!this.source) return;
    const from = this.source;
    const time = this.adapter?.currentTime || this.pendingSeek || 0;
    this.failed.add(this.index);
    console.warn(`[player] ${from.name} failed: ${reason}`);
    if (!this.settings.playback.autoFallback) {
      this.showError(`${from.name} couldn't be played.`, 'Pick another server from the server list.');
      return;
    }
    const n = this.sources.length;
    let next = -1;
    for (let i = 1; i < n; i++) {
      const j = (this.index + i) % n;
      if (!this.failed.has(j)) {
        next = j;
        break;
      }
    }
    if (next < 0) {
      this.showError('None of the servers could play this title.', 'Check your provider settings, or try again later.');
      return;
    }
    this.toast(`${from.name} didn't load — switched to ${this.sources[next].name}`);
    this.load(next, { startAt: time });
  }

  showError(title, detail) {
    this.root.dataset.state = 'error';
    this.$.error.hidden = false;
    this.$.error.innerHTML = `${icon('alert')}<strong>${esc(title)}</strong><span>${esc(detail)}</span>${this.sources.length > 1 ? `<button class="p-pill-btn" data-act="servers">${this.t('servers')}</button>` : ''}`;
  }

  // ---- Playback ----------------------------------------------------------------

  togglePlay() {
    const a = this.adapter;
    if (!a?.controllable) return;
    if (a.paused) {
      this.audioCtx?.resume();
      Promise.resolve(a.play()).catch(() => {});
    } else {
      a.pause();
    }
  }

  seekBy(delta) {
    const a = this.adapter;
    if (!a?.controllable) return;
    this.seekTo(a.currentTime + delta);
    this.hud(delta > 0 ? 'fwd10' : 'back10', `${delta > 0 ? '+' : '−'}${Math.abs(delta)} ${this.t('seconds')}`);
  }

  seekTo(t) {
    const a = this.adapter;
    if (!a?.controllable) return;
    a.seek(Math.max(0, Math.min(t, a.duration || t)));
    this.updateTime(true);
  }

  setMuted(m) {
    this.settings.muted = m;
    this.adapter?.setMuted(m);
    this.persist();
    this.updateVolumeUi();
  }

  setVolume(v) {
    this.settings.volume = Math.max(0, Math.min(1, v));
    if (this.settings.volume > 0 && this.settings.muted) this.settings.muted = false;
    this.adapter?.setVolume(this.settings.volume);
    this.adapter?.setMuted(this.settings.muted);
    this.persist();
    this.updateVolumeUi();
  }

  updateVolumeUi() {
    const muted = this.settings.muted || this.settings.volume === 0;
    this.$.mute.innerHTML = icon(muted ? 'volumeMute' : 'volume');
    this.$.vol.value = this.settings.muted ? 0 : this.settings.volume;
  }

  onPlayState() {
    const paused = this.adapter?.paused;
    this.root.dataset.state = paused ? 'paused' : 'playing';
    this.$.play.innerHTML = icon(paused ? 'play' : 'pause');
    this.$.play.setAttribute('aria-label', paused ? this.t('play') : this.t('pause'));
    if (paused) this.showControls(true);
    else this.scheduleHide();
  }

  onEnded() {
    this.reportProgress(true);
    if (this.sleepEnd) {
      this.sleepEnd = false;
      this.settingsSleep = 0;
      this.toast(`${this.t('sleepTimer')}: ${this.t('endOfEpisode')}`);
      return;
    }
    this.opts.onEnded?.({ autoNext: this.settings.playback.autoNext });
  }

  tick() {
    this.updateTime();
    this.raf = requestAnimationFrame(this.tick);
  }

  updateTime(force) {
    const a = this.adapter;
    if (!a || (!force && this.scrubbing)) return;
    const cur = this.scrubbing ? this.scrubTime : a.currentTime;
    const dur = a.duration;
    const now = Math.floor(cur);
    if (force || now !== this.lastShown || dur !== this.lastDur) {
      this.lastShown = now;
      this.lastDur = dur;
      this.$.cur.textContent = clock(cur);
      this.$.dur.textContent = clock(dur);
      this.$.progress.setAttribute('aria-valuemax', Math.floor(dur));
      this.$.progress.setAttribute('aria-valuenow', now);
      this.$.progress.setAttribute('aria-valuetext', `${clock(cur)} of ${clock(dur)}`);
      this.updateEndsAt(cur, dur);
      this.reportProgress(false);
      const nearEnd = this.opts.hasNext && dur > 0 && dur - cur < 40;
      this.$.next.hidden = !nearEnd;
    }
    const pct = dur ? (cur / dur) * 100 : 0;
    this.$.fill.style.width = `${pct}%`;
    this.$.thumb.style.left = `${pct}%`;
    this.$.buffer.style.width = `${dur ? Math.min(100, (a.buffered / dur) * 100) : 0}%`;
  }

  updateEndsAt(cur, dur) {
    const c = this.settings.controls;
    if (!c.finishTime || !dur) {
      this.$.ends.textContent = '';
      return;
    }
    const end = new Date(Date.now() + ((dur - cur) / (this.settings.speed || 1)) * 1000);
    const fmt = new Intl.DateTimeFormat(c.language === 'en' ? 'en-US' : c.language, {
      hour: 'numeric',
      minute: '2-digit',
      ...(c.timeZone && c.timeZone !== 'local' ? { timeZone: c.timeZone, timeZoneName: 'short' } : {}),
    });
    this.$.ends.textContent = ` · ${this.t('endsAt')} ${fmt.format(end)}`;
  }

  reportProgress(force) {
    const a = this.adapter;
    if (!a?.controllable || !a.duration) return;
    const now = Date.now();
    if (!force && now - (this.lastReport || 0) < 5000) return;
    this.lastReport = now;
    this.opts.onProgress?.({ time: a.currentTime, duration: a.duration });
  }

  // ---- Controls visibility ---------------------------------------------------------

  showControls(sticky = false) {
    this.root.classList.add('controls-on');
    if (!sticky) this.scheduleHide();
  }

  hideControls() {
    if (this.layerOpen() || this.scrubbing) return;
    this.root.classList.remove('controls-on');
    this.closeVolumePopover();
  }

  scheduleHide() {
    clearTimeout(this.hideTimer);
    if (this.adapter?.paused) return;
    this.hideTimer = setTimeout(() => this.hideControls(), this.settings.controls.stay * 1000);
  }

  toggleControls() {
    if (this.root.classList.contains('controls-on')) this.hideControls();
    else this.showControls();
  }

  closeVolumePopover() {}

  layerOpen() {
    return !this.$.sheetLayer.hidden || !this.$.modalLayer.hidden;
  }

  // ---- Pointer: tap, click and swipe gestures -----------------------------------------

  bindPointer() {
    const ov = this.$.overlay;
    let g = null;
    this.listen(ov, 'pointerdown', (e) => {
      if (e.target.closest('button, .p-progress')) return;
      g = { id: e.pointerId, x: e.clientX, y: e.clientY, type: e.pointerType, axis: null, moved: false, startTime: this.adapter?.currentTime || 0, startVol: this.settings.muted ? 0 : this.settings.volume, startBright: this.brightness, steps: 0 };
    });
    this.listen(ov, 'pointermove', (e) => {
      if (!g || e.pointerId !== g.id || g.type === 'mouse') return;
      const dx = e.clientX - g.x;
      const dy = e.clientY - g.y;
      if (!g.axis && Math.hypot(dx, dy) > 14) g.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      if (!g.axis) return;
      g.moved = true;
      if (!this.gesturesActive()) return;
      e.preventDefault();
      const rect = ov.getBoundingClientRect();
      if (g.axis === 'x') {
        g.steps = Math.trunc(dx / 50);
        const delta = g.steps * this.settings.skip;
        this.hud(delta >= 0 ? 'fwd10' : 'back10', `${delta >= 0 ? '+' : '−'}${Math.abs(delta)} ${this.t('seconds')} · ${clock(Math.max(0, g.startTime + delta))}`);
      } else {
        const change = -dy / (rect.height * 0.8);
        if (g.x - rect.left < rect.width / 2) {
          this.setBrightness(g.startBright + change);
          this.hud('sun', `${this.t('brightness')} ${Math.round(this.brightness * 100)}%`);
        } else {
          this.setVolume(g.startVol + change);
          this.hud('volume', `${this.t('volume')} ${Math.round(this.settings.volume * 100)}%`);
        }
      }
    });
    const end = (e) => {
      if (!g || e.pointerId !== g.id) return;
      const gest = g;
      g = null;
      if (gest.moved) {
        if (this.gesturesActive() && gest.axis === 'x' && gest.steps) this.seekTo(gest.startTime + gest.steps * this.settings.skip);
        return;
      }
      if (e.type === 'pointercancel') return;
      // Touch: tap toggles the controls. Mouse: click toggles playback.
      if (gest.type === 'mouse') {
        this.togglePlay();
        this.showControls();
      } else {
        this.toggleControls();
      }
    };
    this.listen(ov, 'pointerup', end);
    this.listen(ov, 'pointercancel', end);
  }

  gesturesActive() {
    return this.settings.controls.swipe && this.isFullscreen() && this.adapter?.controllable;
  }

  setBrightness(b) {
    this.brightness = Math.max(0.25, Math.min(1.6, b));
    this.applyVisuals();
  }

  hud(iconName, text) {
    this.$.hud.innerHTML = `${icon(iconName)}<span>${esc(text)}</span>`;
    this.$.hud.classList.add('show');
    clearTimeout(this.hudTimer);
    this.hudTimer = setTimeout(() => this.$.hud.classList.remove('show'), 700);
  }

  bindProgress() {
    const bar = this.$.progress;
    const ratio = (e) => {
      const r = bar.getBoundingClientRect();
      return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    };
    this.listen(bar, 'pointerdown', (e) => {
      if (!this.adapter?.controllable || !this.adapter.duration) return;
      bar.setPointerCapture(e.pointerId);
      this.scrubbing = true;
      this.scrubTime = ratio(e) * this.adapter.duration;
      this.root.classList.add('scrubbing');
      this.updateTime(true);
    });
    this.listen(bar, 'pointermove', (e) => {
      const d = this.adapter?.duration;
      if (!d) return;
      const t = ratio(e) * d;
      this.$.hoverTime.textContent = clock(t);
      this.$.hoverTime.style.left = `${ratio(e) * 100}%`;
      if (this.scrubbing) {
        this.scrubTime = t;
        this.updateTime(true);
      }
    });
    const up = () => {
      if (!this.scrubbing) return;
      this.scrubbing = false;
      this.root.classList.remove('scrubbing');
      this.seekTo(this.scrubTime);
      this.scheduleHide();
    };
    this.listen(bar, 'pointerup', up);
    this.listen(bar, 'pointercancel', up);
    this.listen(bar, 'keydown', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        e.stopPropagation();
        this.seekBy(e.key === 'ArrowLeft' ? -this.settings.skip : this.settings.skip);
      }
    });
  }

  onKey(e) {
    if (e.key === 'Escape' && this.layerOpen()) {
      e.preventDefault();
      this.closeSheet();
      this.closeServers();
      return;
    }
    if (e.target.closest?.('input, select, textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
    if (this.layerOpen()) return;
    const k = e.key.toLowerCase();
    const map = {
      ' ': () => this.togglePlay(),
      k: () => this.togglePlay(),
      arrowleft: () => this.seekBy(-this.settings.skip),
      arrowright: () => this.seekBy(this.settings.skip),
      j: () => this.seekBy(-this.settings.skip),
      l: () => this.seekBy(this.settings.skip),
      arrowup: () => this.setVolume((this.settings.muted ? 0 : this.settings.volume) + 0.05),
      arrowdown: () => this.setVolume((this.settings.muted ? 0 : this.settings.volume) - 0.05),
      f: () => this.toggleFullscreen(),
      m: () => this.setMuted(!this.settings.muted),
      c: () => this.cycleSubtitles(),
    };
    if (!map[k] || e.target.closest?.('button') && (k === ' ' || k === 'enter')) return;
    e.preventDefault();
    map[k]();
    this.showControls();
  }

  cycleSubtitles() {
    const langs = ['off', ...this.source.subs.map((s) => s.lang)];
    const i = langs.indexOf(this.ccFor(this.source) || 'off');
    this.setSubtitle(langs[(i + 1) % langs.length]);
  }

  // ---- Fullscreen, PiP, cast, orientation --------------------------------------------

  isFullscreen() {
    return Boolean(document.fullscreenElement || document.webkitFullscreenElement) || this.root.classList.contains('pseudo-fs');
  }

  async toggleFullscreen() {
    if (this.isFullscreen()) return this.exitFullscreen();
    return this.enterFullscreen();
  }

  async enterFullscreen() {
    const r = this.root;
    try {
      if (r.requestFullscreen) await r.requestFullscreen({ navigationUI: 'hide' });
      else if (r.webkitRequestFullscreen) r.webkitRequestFullscreen();
      else throw new Error('unsupported');
    } catch {
      // iPhone Safari cannot make an element full screen: fill the window instead.
      r.classList.add('pseudo-fs');
      document.body.classList.add('no-scroll');
      this.onFullscreenChange();
    }
  }

  async exitFullscreen() {
    if (this.root.classList.contains('pseudo-fs')) {
      this.root.classList.remove('pseudo-fs');
      document.body.classList.remove('no-scroll');
      this.onFullscreenChange();
      return;
    }
    try {
      if (document.exitFullscreen) await document.exitFullscreen();
      else document.webkitExitFullscreen?.();
    } catch {
      /* already exited */
    }
  }

  onFullscreenChange() {
    const fs = this.isFullscreen();
    this.root.classList.toggle('is-fs', fs);
    this.$.fs.innerHTML = icon(fs ? 'exitFullscreen' : 'fullscreen');
    if (!fs && this.locked) {
      this.locked = false;
      this.updateLockUi();
    }
    this.showControls();
  }

  onRotate() {
    if (!this.settings.controls.fullscreenOnRotate || this.locked) return;
    const landscape = screen.orientation.type.startsWith('landscape');
    if (landscape && !this.isFullscreen()) this.enterFullscreen().catch(() => {});
    else if (!landscape && this.isFullscreen()) this.exitFullscreen();
  }

  async toggleLock() {
    const o = screen.orientation;
    if (this.locked) {
      o?.unlock?.();
      this.locked = false;
      this.updateLockUi();
      return;
    }
    if (!o?.lock) return this.toast('Orientation lock isn’t supported on this device');
    try {
      if (!this.isFullscreen()) await this.enterFullscreen();
      await o.lock(o.type.startsWith('portrait') ? 'portrait' : 'landscape');
      this.locked = true;
      this.updateLockUi();
    } catch {
      this.toast('Orientation lock isn’t supported on this device');
    }
  }

  updateLockUi() {
    this.$.lock.innerHTML = icon(this.locked ? 'lock' : 'unlock');
    this.$.lock.setAttribute('aria-pressed', String(Boolean(this.locked)));
  }

  async pip() {
    const v = this.adapter?.video;
    if (!v) return this.toast('Picture in picture needs a direct (non-embedded) server');
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else if (document.pictureInPictureEnabled && v.requestPictureInPicture) await v.requestPictureInPicture();
      else if (v.webkitSupportsPresentationMode?.('picture-in-picture')) v.webkitSetPresentationMode('picture-in-picture');
      else this.toast('Picture in picture isn’t supported in this browser');
    } catch (err) {
      this.toast(`Picture in picture failed: ${err.message}`);
    }
  }

  async cast() {
    const v = this.adapter?.video;
    if (!v) return this.toast('Casting needs a direct (non-embedded) server');
    try {
      if (v.webkitShowPlaybackTargetPicker) return v.webkitShowPlaybackTargetPicker();
      if (v.remote?.prompt) return await v.remote.prompt();
      this.toast('Casting isn’t available in this browser');
    } catch (err) {
      this.toast(err.name === 'NotFoundError' ? 'No cast devices found' : `Cast: ${err.message}`);
    }
  }

  // ---- Settings application ----------------------------------------------------------

  persist() {
    saveSettings(this.settings);
  }

  applySettings() {
    const s = this.settings;
    const c = s.controls;
    const k = c.size <= 100 ? 0.6 + (0.4 * c.size) / 100 : 1 + (0.6 * (c.size - 100)) / 100;
    this.root.style.setProperty('--k', k.toFixed(3));
    this.root.dataset.subs = s.subtitleAppearance;
    this.$.speed.textContent = `${s.speed}×`;
    this.root.querySelectorAll('[data-skip]').forEach((n) => (n.textContent = s.skip));
    this.root.querySelector('[data-act=back10]').setAttribute('aria-label', `−${s.skip} s`);
    this.root.querySelector('[data-act=fwd10]').setAttribute('aria-label', `+${s.skip} s`);
    this.updateVolumeUi();
    this.applyVisuals();
    this.updateTime(true);
  }

  applyVisuals() {
    const media = this.$.media.querySelector('.stage-media');
    const filters = [LOOKS[this.settings.looks] || '', this.brightness > 1 ? `brightness(${this.brightness})` : ''].filter(Boolean).join(' ');
    this.$.media.style.filter = filters;
    this.$.dim.style.opacity = this.brightness < 1 ? String(1 - this.brightness) : '0';
    if (media?.tagName === 'VIDEO') media.style.objectFit = FITS[this.settings.fit] || 'contain';
  }

  canProcessAudio() {
    const s = this.source;
    if (this.adapter?.kind !== 'video') return false;
    try {
      return s.cors || new URL(this.adapter.video.currentSrc || s.url, location.href).origin === location.origin;
    } catch {
      return false;
    }
  }

  /** Sound modes and volume boost run through Web Audio (only when used). */
  applyAudio() {
    const needs = this.settings.sound !== 'standard' || this.settings.volumeBoost > 1;
    if (!needs && !this.audio) return true;
    if (!this.canProcessAudio()) return false;
    try {
      if (!this.audio) {
        this.audioCtx ||= new (window.AudioContext || window.webkitAudioContext)();
        const ctx = this.audioCtx;
        const src = ctx.createMediaElementSource(this.adapter.video);
        const eq = ctx.createBiquadFilter();
        const comp = ctx.createDynamicsCompressor();
        const gain = ctx.createGain();
        src.connect(eq).connect(comp).connect(gain).connect(ctx.destination);
        this.audio = { eq, comp, gain };
      }
      const { eq, comp, gain } = this.audio;
      const mode = this.settings.sound;
      eq.type = 'peaking';
      eq.frequency.value = 2400;
      eq.Q.value = 0.9;
      eq.gain.value = mode === 'voice' ? 7 : 0;
      comp.threshold.value = mode === 'night' ? -42 : mode === 'voice' ? -24 : 0;
      comp.knee.value = mode === 'night' ? 30 : 10;
      comp.ratio.value = mode === 'night' ? 12 : mode === 'voice' ? 3 : 1;
      comp.attack.value = 0.004;
      comp.release.value = 0.25;
      gain.gain.value = this.settings.volumeBoost * (mode === 'night' ? 1.8 : 1);
      this.audioCtx.resume();
      return true;
    } catch (err) {
      console.warn('[player] audio processing unavailable', err);
      return false;
    }
  }

  setSubtitle(lang) {
    this.settings.cc = lang;
    this.persist();
    const s = this.source;
    if (!s) return;
    if (s.player === 'iframe') {
      // Embedded players take the language in their URL: reload at the same spot.
      this.load(this.index, { startAt: this.adapter?.currentTime || 0 });
    } else {
      this.adapter?.setSubtitle(this.ccFor(s));
    }
    const label = lang === 'off' ? this.t('off') : s.subs.find((x) => x.lang === lang)?.label || lang;
    this.toast(`${this.t('subtitles')}: ${label}`);
  }

  setSleep(v) {
    clearTimeout(this.sleepTimer);
    this.sleepValue = v;
    this.sleepEnd = v === 'end';
    if (typeof v === 'number' && v > 0) {
      this.sleepTimer = setTimeout(() => {
        this.adapter?.pause();
        this.sleepValue = 0;
        this.toast(`${this.t('sleepTimer')}: ${this.t('pause')}`);
      }, v * 60_000);
    }
  }

  // ---- Settings sheet -------------------------------------------------------------------

  value(key) {
    const s = this.settings;
    const t = this.t;
    switch (key) {
      case 'quality': return this.source ? this.qualityFor(this.source) : '—';
      case 'speed': return s.speed === 1 ? `${t('normal')}` : `${s.speed}×`;
      case 'skip': return `${s.skip} ${t('seconds')}`;
      case 'sleep': return !this.sleepValue ? t('off') : this.sleepValue === 'end' ? t('endOfEpisode') : `${this.sleepValue} ${t('min')}`;
      case 'subtitleAppearance': return t(s.subtitleAppearance);
      case 'looks': return t(s.looks);
      case 'fit': return t(s.fit);
      case 'sound': return t(s.sound);
      case 'volumeBoost': return s.volumeBoost === 1 ? t('off') : `${Math.round(s.volumeBoost * 100)}%`;
      default: return '';
    }
  }

  openSheet(page = 'main') {
    this.closeServers();
    this.$.sheetLayer.hidden = false;
    this.root.classList.add('layer-open');
    this.showControls(true);
    this.sheetEntry = page;
    this.renderSheet(page);
  }

  closeSheet() {
    if (this.$.sheetLayer.hidden) return;
    this.$.sheetLayer.hidden = true;
    this.root.classList.remove('layer-open');
    this.scheduleHide();
    this.root.focus({ preventScroll: true });
  }

  sheetHeader(title, back = true) {
    return `<div class="sheet-head">${back ? `<button class="p-icon" data-sheet="main" aria-label="${this.t('back')}">${icon('back')}</button>` : '<span class="sheet-grip"></span>'}<h3>${esc(title)}</h3><button class="p-icon sheet-close" data-close aria-label="Close">${icon('close')}</button></div>`;
  }

  renderSheet(page) {
    const t = this.t;
    const s = this.settings;
    const sheet = this.$.sheet;
    const option = (value, label, active, hint = '') => `<button class="sheet-option ${active ? 'active' : ''}" data-value="${esc(String(value))}" role="menuitemradio" aria-checked="${active}"><span>${esc(label)}${hint ? `<small>${esc(hint)}</small>` : ''}</span>${active ? icon('check') : ''}</button>`;
    const toggle = (path, label, desc = '') => {
      const [group, key] = path.split('.');
      const on = Boolean(s[group][key]);
      return `<label class="sheet-toggle"><span><span>${esc(label)}</span>${desc ? `<small>${esc(desc)}</small>` : ''}</span><input type="checkbox" data-path="${path}" ${on ? 'checked' : ''}><span class="switch" aria-hidden="true"></span></label>`;
    };
    let body = '';
    let onPick = null;

    if (page === 'main') {
      const items = ['quality', 'speed', 'skip', 'sleep', 'playback', 'subtitleAppearance', 'looks', 'fit', 'sound', 'volumeBoost', 'controls'];
      const labels = { skip: 'skipLength', sleep: 'sleepTimer', fit: 'videoFit' };
      body = this.sheetHeader(t('settings'), false) + `<div class="sheet-list">${items
        .map((k) => `<button class="sheet-item" data-sheet="${k}">${icon(ICON_FOR[k])}<span class="sheet-label">${t(labels[k] || k)}</span><span class="sheet-value">${esc(this.value(k))}</span>${icon('chevronRight', 'chev')}</button>`)
        .join('')}</div>`;
    } else if (page === 'quality') {
      const src = this.source;
      const list = src ? this.qualitiesFor(src) : [];
      const cur = src ? this.qualityFor(src) : '';
      body = this.sheetHeader(t('quality')) + `<div class="sheet-list">${list.map((q) => option(q, q, q === cur)).join('')}</div><p class="sheet-note">${src && src.url.includes('{quality}') ? t('qualityNote') : t('qualityFixed')}</p>`;
      onPick = (v) => {
        s.quality = v;
        this.persist();
        if (src && src.url.includes('{quality}') && v !== cur) this.load(this.index, { startAt: this.adapter?.currentTime || 0 });
      };
    } else if (page === 'speed') {
      body = this.sheetHeader(t('speed')) + `<div class="sheet-list">${SPEEDS.map((r) => option(r, r === 1 ? `${t('normal')} (1×)` : `${r}×`, r === s.speed)).join('')}</div>`;
      onPick = (v) => {
        s.speed = Number(v);
        this.adapter?.setRate(s.speed);
      };
    } else if (page === 'skip') {
      body = this.sheetHeader(t('skipLength')) + `<div class="sheet-list">${SKIPS.map((n) => option(n, `${n} ${t('seconds')}`, n === s.skip)).join('')}</div>`;
      onPick = (v) => (s.skip = Number(v));
    } else if (page === 'sleep') {
      body = this.sheetHeader(t('sleepTimer')) + `<div class="sheet-list">${SLEEPS.map((n) => option(n, n === 0 ? t('off') : n === 'end' ? t('endOfEpisode') : `${n} ${t('min')}`, String(n) === String(this.sleepValue || 0))).join('')}</div>`;
      onPick = (v) => this.setSleep(v === 'end' ? 'end' : Number(v));
    } else if (page === 'playback') {
      body = this.sheetHeader(t('playback')) + `<div class="sheet-list">${toggle('playback.autoNext', t('autoNext'))}${toggle('playback.resume', t('resume'))}${toggle('playback.autoFallback', t('autoFallback'))}${toggle('playback.loop', t('loop'))}</div>`;
    } else if (page === 'subtitleAppearance') {
      body = this.sheetHeader(t('subtitleAppearance')) + `<div class="sheet-list">${SUB_STYLES.map((k) => option(k, t(k), k === s.subtitleAppearance)).join('')}</div>`;
      onPick = (v) => (s.subtitleAppearance = v);
    } else if (page === 'looks') {
      body = this.sheetHeader(t('looks')) + `<div class="sheet-list">${Object.keys(LOOKS).map((k) => option(k, t(k), k === s.looks)).join('')}</div>`;
      onPick = (v) => (s.looks = v);
    } else if (page === 'fit') {
      body = this.sheetHeader(t('videoFit')) + `<div class="sheet-list">${Object.keys(FITS).map((k) => option(k, t(k), k === s.fit)).join('')}</div>`;
      onPick = (v) => (s.fit = v);
    } else if (page === 'sound' || page === 'volumeBoost') {
      const isSound = page === 'sound';
      const list = isSound ? SOUNDS : BOOSTS;
      body = this.sheetHeader(t(page)) + `<div class="sheet-list">${list.map((k) => option(k, isSound ? t(k) : k === 1 ? t('off') : `${k * 100}%`, isSound ? k === s.sound : k === s.volumeBoost)).join('')}</div>${this.canProcessAudio() ? '' : '<p class="sheet-note">Not available for this server: its media isn’t served with CORS headers (set "cors": true on the source once it is).</p>'}`;
      onPick = (v) => {
        if (isSound) s.sound = v;
        else s.volumeBoost = Number(v);
        if (!this.applyAudio()) this.toast('Not available for this server');
      };
    } else if (page === 'subtitles') {
      const src = this.source;
      const cur = src ? this.ccFor(src) || 'off' : 'off';
      const subs = src?.subs || [];
      body = this.sheetHeader(t('subtitles'), false) + `<div class="sheet-list">${option('off', t('off'), cur === 'off')}${subs.map((x) => option(x.lang, x.label, x.lang === cur, src.player === 'iframe' && !x.url ? `cc=${x.lang}` : '')).join('')}</div>${subs.length ? '' : '<p class="sheet-note">This server offers no subtitles. Add a "subs" list for it in providers.config.json.</p>'}`;
      onPick = (v) => this.setSubtitle(v);
    } else if (page === 'controls') {
      const c = s.controls;
      const zones = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : ['UTC', 'Europe/London', 'America/New_York', 'America/Los_Angeles', 'Asia/Tokyo'];
      body = this.sheetHeader(t('controls')) + `<div class="sheet-list sheet-controls">
        <label class="sheet-slider"><span>${t('controlSize')}<output>${c.size}%</output></span><input type="range" min="0" max="200" step="5" value="${c.size}" data-slider="size"></label>
        <label class="sheet-slider"><span>${t('controlsStay')}<output>${c.stay} ${t('seconds')}</output></span><input type="range" min="1" max="10" step="1" value="${c.stay}" data-slider="stay"></label>
        ${toggle('controls.finishTime', t('finishTime'))}
        <label class="sheet-select"><span>${t('timeZone')}</span><select data-select="timeZone"><option value="local">${t('thisDevice')}</option>${zones.map((z) => `<option value="${z}" ${z === c.timeZone ? 'selected' : ''}>${z.replace(/_/g, ' ')}</option>`).join('')}</select></label>
        <label class="sheet-select"><span>${t('language')}</span><select data-select="language">${Object.entries(LANGUAGES).map(([k, v]) => `<option value="${k}" ${k === c.language ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        ${toggle('controls.swipe', t('swipeGestures'), t('swipeDesc'))}
        ${toggle('controls.fullscreenOnRotate', t('fullscreenOnRotate'))}
      </div>`;
    }

    sheet.innerHTML = body;
    sheet.dataset.page = page;
    sheet.querySelectorAll('[data-sheet]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      this.renderSheet(b.dataset.sheet);
    }));
    sheet.querySelector('[data-close]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.closeSheet();
    });
    if (onPick) {
      sheet.querySelectorAll('[data-value]').forEach((b) => b.addEventListener('click', (e) => {
        e.stopPropagation();
        onPick(b.dataset.value);
        this.persist();
        this.applySettings();
        // Opened straight from a shortcut (1×, CC): close. Otherwise back to the menu.
        if (page === this.sheetEntry) this.closeSheet();
        else this.renderSheet('main');
      }));
    }
    sheet.querySelectorAll('input[data-path]').forEach((input) => input.addEventListener('change', () => {
      const [group, key] = input.dataset.path.split('.');
      s[group][key] = input.checked;
      if (input.dataset.path === 'playback.loop') this.adapter?.setLoop(input.checked);
      this.persist();
      this.applySettings();
    }));
    sheet.querySelectorAll('input[data-slider]').forEach((input) => input.addEventListener('input', () => {
      const key = input.dataset.slider;
      s.controls[key] = Number(input.value);
      input.previousElementSibling.querySelector('output').textContent = key === 'size' ? `${input.value}%` : `${input.value} ${t('seconds')}`;
      this.persist();
      this.applySettings();
    }));
    sheet.querySelectorAll('select[data-select]').forEach((sel) => sel.addEventListener('change', () => {
      s.controls[sel.dataset.select] = sel.value;
      this.persist();
      if (sel.dataset.select === 'language') this.relabel();
      this.applySettings();
    }));
    (sheet.querySelector('.sheet-option.active') || sheet.querySelector('.sheet-item, .sheet-option, input, select'))?.focus({ preventScroll: true });
  }

  /** Re-render the chrome in a new language, keeping playback going. */
  relabel() {
    this.t = translator(this.settings.controls.language);
    const t = this.t;
    const label = (sel, key) => this.root.querySelector(sel)?.setAttribute('aria-label', t(key));
    label('[data-act=back]', 'back');
    label('[data-act=mute]', 'mute');
    label('[data-act=cast]', 'cast');
    label('[data-act=pip]', 'pip');
    label('[data-act=lock]', 'lock');
    label('[data-act=cc]', 'subtitles');
    label('[data-act=settings]', 'settings');
    label('[data-act=fullscreen]', 'fullscreen');
    this.$.next.querySelector('span').textContent = t('nextEpisode');
    this.onPlayState();
    this.renderSheet('controls');
  }

  // ---- Server switcher ------------------------------------------------------------------

  openServers() {
    this.closeSheet();
    const t = this.t;
    this.$.modal.innerHTML = `<div class="sheet-head"><h3>${t('servers')}</h3><button class="p-icon sheet-close" data-close aria-label="Close">${icon('close')}</button></div>
      <ul class="server-list">${this.sources
        .map((s, i) => `<li><button class="server ${i === this.index ? 'active' : ''}" data-index="${i}" aria-current="${i === this.index}">
          <span class="server-name">${esc(s.name)}</span>
          <span class="server-quality">${esc(s.quality)}</span>
          <span class="server-type ${s.type}">${s.type === 'dedicated' ? t('dedicated') : t('external')}</span>
          <span class="server-check">${i === this.index ? icon('check') : ''}</span>
        </button></li>`)
        .join('')}</ul>`;
    this.$.modalLayer.hidden = false;
    this.root.classList.add('layer-open');
    this.showControls(true);
    this.$.modal.querySelector('[data-close]').addEventListener('click', (e) => {
      e.stopPropagation();
      this.closeServers();
    });
    this.$.modal.querySelectorAll('.server').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      const i = Number(b.dataset.index);
      this.closeServers();
      if (i === this.index && this.root.dataset.state !== 'error') return;
      this.failed.clear();
      this.load(i, { startAt: this.adapter?.currentTime || 0 });
    }));
    (this.$.modal.querySelector('.server.active') || this.$.modal.querySelector('.server'))?.focus({ preventScroll: true });
  }

  closeServers() {
    if (this.$.modalLayer.hidden) return;
    this.$.modalLayer.hidden = true;
    this.root.classList.remove('layer-open');
    this.scheduleHide();
  }

  /** Switch to another episode without rebuilding the player (keeps full screen). */
  setEpisode({ sources, subtitle, hasNext, startAt = 0, resumed = false }) {
    this.reportProgress(true);
    this.sources = sources;
    this.opts.hasNext = hasNext;
    this.opts.resumed = resumed;
    this.failed.clear();
    this.$.next.hidden = true;
    const sub = this.root.querySelector('.p-title span');
    if (sub) sub.textContent = subtitle || '';
    else if (subtitle) this.root.querySelector('.p-title').insertAdjacentHTML('beforeend', `<span>${esc(subtitle)}</span>`);
    if (sources.length) this.load(0, { startAt });
    else {
      this.adapter?.destroy();
      this.adapter = null;
      this.showError('No servers are configured for this episode.', 'Add a provider in providers.config.json.');
    }
  }

  // ---- Misc ---------------------------------------------------------------------------------

  toast(message) {
    const node = el(`<div class="p-toast">${esc(message)}</div>`);
    this.$.toasts.appendChild(node);
    requestAnimationFrame(() => node.classList.add('show'));
    setTimeout(() => {
      node.classList.remove('show');
      setTimeout(() => node.remove(), 300);
    }, 3200);
  }

  destroy() {
    this.reportProgress(true);
    cancelAnimationFrame(this.raf);
    [this.loadTimer, this.passiveTimer, this.hideTimer, this.hudTimer].forEach(clearTimeout);
    clearTimeout(this.sleepTimer);
    this.disposers.forEach((d) => d());
    if (this.isFullscreen()) this.exitFullscreen();
    this.adapter?.destroy();
    this.audioCtx?.close().catch(() => {});
    document.body.classList.remove('no-scroll');
  }
}
