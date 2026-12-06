// Sound. Two separate switches:
//  - music: Bach's Prelude in C (BWV 846), played on recorded grand piano
//    (Salamander Grand Piano by Alexander Holm, CC BY 3.0), looping softly in
//    the background. Plain <audio> element, so it streams and costs little.
//  - swish: a very faint whoosh as an arrow shoots off. Made once from
//    filtered noise (air, not a musical tone) and replayed from memory.
//
// Nothing here may delay or break a move: every call is guarded, nothing
// waits, and a sound that isn't ready is simply skipped.

export const MUSIC_SRC = 'sounds/prelude.mp3';
export const MAX_SWISH = 6;

export class Sound {
  constructor(opts = {}) {
    this.win = opts.window || (typeof window !== 'undefined' ? window : null);
    this.music = true;
    this.swishOn = true;
    this.el = null;
    this.ctx = null;
    this.buf = null;
    this.voices = [];
    this.hidden = false;
  }

  session() {
    try {
      const nav = this.win && this.win.navigator;
      // 'ambient': plays along with a video instead of stopping it, and
      // follows the silent switch.
      if (nav && nav.audioSession && nav.audioSession.type !== 'ambient') nav.audioSession.type = 'ambient';
    } catch (e) {
      /* ignore */
    }
  }

  // Call from any touch: iOS only starts sound from a user's touch.
  unlock() {
    try {
      this.session();
      if (this.music && !this.hidden) this.playMusic();
      if (this.swishOn) {
        const ctx = this.audio();
        if (ctx && ctx.state !== 'running') {
          const p = ctx.resume();
          if (p && p.catch) p.catch(() => {});
        }
      }
    } catch (e) {
      /* ignore */
    }
  }

  playMusic() {
    const w = this.win;
    if (!w || !w.Audio) return;
    if (!this.el) {
      this.el = new w.Audio(MUSIC_SRC);
      this.el.loop = true;
      this.el.preload = 'auto';
      this.el.setAttribute && this.el.setAttribute('playsinline', '');
    }
    if (this.el.paused) {
      const p = this.el.play();
      if (p && p.catch) p.catch(() => {});
    }
  }

  setMusic(on) {
    this.music = !!on;
    try {
      if (this.music) this.playMusic();
      else if (this.el) this.el.pause();
    } catch (e) {
      /* ignore */
    }
  }

  setSwish(on) {
    this.swishOn = !!on;
    if (!this.swishOn) this.silence();
  }

  // The app went to the background or came back.
  setHidden(h) {
    this.hidden = !!h;
    try {
      if (h) {
        if (this.el) this.el.pause();
      } else if (this.music) this.playMusic();
    } catch (e) {
      /* ignore */
    }
  }

  audio() {
    if (this.ctx) return this.ctx;
    const w = this.win;
    const AC = w && (w.AudioContext || w.webkitAudioContext);
    if (!AC) return null;
    this.session();
    this.ctx = new AC();
    this.out = this.ctx.createGain();
    this.out.gain.value = 1;
    this.out.connect(this.ctx.destination);
    return this.ctx;
  }

  // A soft whoosh: noise through a band-pass whose centre sweeps up then down,
  // with a quick swell and a long tail. Built once.
  build(ctx) {
    const sr = ctx.sampleRate;
    const n = Math.floor(sr * 0.34);
    const buf = ctx.createBuffer(2, n, sr);
    let seed = 12345;
    const rand = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x3fffffff - 1;
    };
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let low = 0, band = 0;
      for (let i = 0; i < n; i++) {
        const t = i / n;
        const f = 500 + 2600 * Math.sin(Math.PI * Math.min(1, t * 1.3)) ** 2;
        const g = 2 * Math.sin((Math.PI * f) / sr);
        const q = 0.9;
        const x = rand();
        low += g * band;
        const high = x - low - q * band;
        band += g * high;
        const env = t < 0.18 ? (t / 0.18) ** 2 : Math.exp(-(t - 0.18) * 7);
        data[i] = band * env * (ch ? 0.9 + 0.1 * Math.sin(t * 9) : 1);
      }
      let peak = 0;
      for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(data[i]));
      if (peak > 0) for (let i = 0; i < n; i++) data[i] *= 0.9 / peak;
    }
    return buf;
  }

  swish() {
    if (!this.swishOn || this.hidden) return;
    try {
      const ctx = this.audio();
      if (!ctx || ctx.state !== 'running') return;
      if (!this.buf) this.buf = this.build(ctx);
      const now = ctx.currentTime;
      this.voices = this.voices.filter((v) => v.end > now);
      while (this.voices.length >= MAX_SWISH) {
        const v = this.voices.shift();
        try {
          v.gain.gain.setTargetAtTime(0, now, 0.01);
        } catch (e) {
          /* ignore */
        }
      }
      const src = ctx.createBufferSource();
      src.buffer = this.buf;
      src.playbackRate.value = 0.9 + Math.random() * 0.25;
      const gain = ctx.createGain();
      gain.gain.value = 0.16;
      src.connect(gain);
      gain.connect(this.out);
      src.start(now);
      this.voices.push({ gain, end: now + 0.4 });
    } catch (e) {
      /* ignore */
    }
  }

  silence() {
    try {
      const ctx = this.ctx;
      if (!ctx) return;
      for (const v of this.voices) v.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.01);
      this.voices = [];
    } catch (e) {
      /* ignore */
    }
  }
}
