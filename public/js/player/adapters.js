/**
 * Playback adapters give the player one interface over two very different
 * backends: a native <video> element (MP4/WebM, or HLS through hls.js) and an
 * embedded <iframe> player page.
 *
 * Iframe pages are opaque, so the player can only drive them if they speak
 * this small postMessage protocol (the bundled sample embed does):
 *   page → player: { channel: 'reelhouse-player', event: 'ready'|'timeupdate'|'play'|'pause'|'ended'|'error',
 *                    currentTime, duration, paused }
 *   player → page: { channel: 'reelhouse-player', command: 'play'|'pause'|'seek'|'rate'|'volume'|'mute', value }
 * Pages that don't are shown as-is with their own controls ("passive" mode).
 */

const CHANNEL = 'reelhouse-player';

class Emitter {
  constructor() {
    this.handlers = {};
  }
  on(evt, fn) {
    (this.handlers[evt] ||= []).push(fn);
    return this;
  }
  emit(evt, data) {
    for (const fn of this.handlers[evt] || []) fn(data);
  }
}

let hlsLoading = null;
function loadHls() {
  if (window.Hls) return Promise.resolve(window.Hls);
  hlsLoading ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = '/vendor/hls.min.js';
    s.onload = () => resolve(window.Hls);
    s.onerror = () => reject(new Error('Could not load the HLS player'));
    document.head.appendChild(s);
  });
  return hlsLoading;
}

export class VideoAdapter extends Emitter {
  constructor(stage, source, url, { subs = [], cc = 'off', crossOrigin = false } = {}) {
    super();
    this.kind = 'video';
    this.controllable = true;
    this.source = source;
    const v = (this.video = document.createElement('video'));
    v.className = 'stage-media';
    v.playsInline = true;
    v.preload = 'auto';
    v.setAttribute('playsinline', '');
    v.setAttribute('webkit-playsinline', '');
    // Subtitle tracks and Web Audio on cross-origin media need CORS.
    if (crossOrigin) v.crossOrigin = 'anonymous';
    for (const s of subs.filter((x) => x.url)) {
      const track = document.createElement('track');
      track.kind = 'subtitles';
      track.srclang = s.lang;
      track.label = s.label;
      track.src = s.url;
      v.appendChild(track);
    }
    const fwd = (name, as = name) => v.addEventListener(name, () => this.emit(as));
    fwd('play');
    fwd('pause');
    fwd('ended');
    fwd('waiting');
    fwd('playing');
    fwd('ratechange');
    fwd('volumechange');
    fwd('progress');
    v.addEventListener('timeupdate', () => this.emit('timeupdate'));
    v.addEventListener('loadedmetadata', () => {
      this.setSubtitle(cc);
      this.emit('ready');
    });
    v.addEventListener('error', () => this.emit('error', v.error?.message || 'This source could not be played'));
    stage.appendChild(v);

    const isHls = /\.m3u8(\?|$)/i.test(url);
    if (isHls && !v.canPlayType('application/vnd.apple.mpegurl')) {
      loadHls()
        .then((Hls) => {
          if (!Hls.isSupported()) throw new Error('HLS is not supported in this browser');
          this.hls = new Hls({ enableWorker: true });
          this.hls.on(Hls.Events.ERROR, (_, data) => {
            if (data.fatal) this.emit('error', `HLS: ${data.details}`);
          });
          this.hls.loadSource(url);
          this.hls.attachMedia(v);
        })
        .catch((err) => this.emit('error', err.message));
    } else {
      v.src = url;
    }
  }

  get currentTime() { return this.video.currentTime || 0; }
  get duration() { return Number.isFinite(this.video.duration) ? this.video.duration : 0; }
  get paused() { return this.video.paused; }
  get buffered() {
    const b = this.video.buffered;
    return b.length ? b.end(b.length - 1) : 0;
  }
  get volume() { return this.video.volume; }
  get muted() { return this.video.muted; }

  play() { return this.video.play(); }
  pause() { this.video.pause(); }
  seek(t) { this.video.currentTime = Math.max(0, Math.min(t, this.duration || t)); }
  setRate(r) { this.video.playbackRate = r; }
  setVolume(v) { this.video.volume = Math.max(0, Math.min(1, v)); }
  setMuted(m) { this.video.muted = m; }
  setLoop(l) { this.video.loop = l; }

  setSubtitle(lang) {
    for (const track of this.video.textTracks) track.mode = track.language === lang ? 'showing' : 'disabled';
  }

  destroy() {
    this.hls?.destroy();
    this.video.removeAttribute('src');
    this.video.load();
    this.video.remove();
  }
}

export class IframeAdapter extends Emitter {
  constructor(stage, source, url) {
    super();
    this.kind = 'iframe';
    this.controllable = false; // becomes true if the page speaks our protocol
    this.source = source;
    this.state = { currentTime: 0, duration: 0, paused: true };
    const f = (this.frame = document.createElement('iframe'));
    f.className = 'stage-media';
    f.src = url;
    f.allow = 'autoplay; fullscreen; picture-in-picture; encrypted-media';
    f.referrerPolicy = 'origin';
    f.addEventListener('load', () => {
      this.loaded = true;
      this.emit('loaded');
    });
    this.onMessage = (e) => {
      if (e.source !== f.contentWindow) return;
      const d = e.data;
      if (!d || d.channel !== CHANNEL) return;
      if (typeof d.currentTime === 'number') this.state.currentTime = d.currentTime;
      if (typeof d.duration === 'number') this.state.duration = d.duration;
      if (typeof d.paused === 'boolean') this.state.paused = d.paused;
      if (d.event === 'ready' && !this.controllable) {
        this.controllable = true;
        this.emit('ready');
      } else if (d.event) {
        this.emit(d.event, d.message);
      }
    };
    window.addEventListener('message', this.onMessage);
    stage.appendChild(f);
  }

  send(command, value) {
    this.frame.contentWindow?.postMessage({ channel: CHANNEL, command, value }, '*');
  }

  get currentTime() { return this.state.currentTime; }
  get duration() { return this.state.duration; }
  get paused() { return this.state.paused; }
  get buffered() { return 0; }
  get volume() { return this.state.volume ?? 1; }
  get muted() { return Boolean(this.state.muted); }

  play() { this.send('play'); return Promise.resolve(); }
  pause() { this.send('pause'); }
  seek(t) {
    this.state.currentTime = t;
    this.send('seek', t);
  }
  setRate(r) { this.send('rate', r); }
  setVolume(v) {
    this.state.volume = v;
    this.send('volume', v);
  }
  setMuted(m) {
    this.state.muted = m;
    this.send('mute', m);
  }
  setLoop() {}
  setSubtitle() {}

  destroy() {
    window.removeEventListener('message', this.onMessage);
    this.frame.remove();
  }
}
