// 2D Arrow: the game. Owns the camera (fit, pinch zoom, pan), touch input,
// animation, the HUD and settings, saving, sound and quotes. The rules live in
// board.js and the drawing in render.js.

import { buildLevel, DIFFS } from './generator.js';
import { Board } from './board.js';
import { Painter, makeTrack, snakePoints } from './render.js';
import { Sound } from './sound.js';
import { quoteAt } from './quotes.js';

export const SAVE = '2darrow:v1';
export const HOLD_MS = 380; // press this long without moving to show the guide line
export const MOVE_TOL = 9; // px a finger may wander and still count as a tap
export const FREE_NOTE_SECONDS = 12;
// An arrow slides off along its own path, slow enough to watch it wind round
// its bends, then speeds up. Speeds are in cells per second.
export const FLY_V0 = 16;
const FLY_ACC = 70;
// A cleared arrow leaves a faint trail: full for a moment, then fading.
const TRAIL_HOLD = 1.2, TRAIL_FADE = 4;
// Grid tool: shows for this many clears, fainter after each.
export const GRID_MOVES = 3;
// Light burst on a cleared picture (seconds): ring runs out, holds, fades.
export const BURST = { run: 0.95, hold: 0.75, fade: 0.55 };
const MAX_ZOOM = 5;
const QUOTE_MS = 6000;
const DIFF_NAMES = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

const HEART =
  '<svg viewBox="0 0 24 24" class="heart" aria-hidden="true"><path d="M12 20s-7-4.4-7-9a4 4 0 0 1 7-2 4 4 0 0 1 7 2c0 4.6-7 9-7 9z"/></svg>';

const ease = (t) => 1 - (1 - t) * (1 - t);
const easeOut3 = (t) => 1 - (1 - t) ** 3;

// Past an edge the board follows the finger at a fraction of the distance and
// springs back on release, like a phone's own scrolling.
const RUB = 0.42, RUB_SAT = 420;
function rubber(x, lo, hi) {
  if (x < lo) {
    const d = lo - x;
    return lo - (d * RUB) / (1 + d / RUB_SAT);
  }
  if (x > hi) {
    const d = x - hi;
    return hi + (d * RUB) / (1 + d / RUB_SAT);
  }
  return x;
}
// The finger position that rubber() turns into y (so a gesture can pick up
// from where the board is shown without a jump).
function unrubber(y, lo, hi) {
  const inv = (e) => e / Math.max(0.02, RUB - e / RUB_SAT);
  if (y < lo) return lo - inv(lo - y);
  if (y > hi) return hi + inv(y - hi);
  return y;
}
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t));

function levelSig(L) {
  return L.name + ':' + L.W + 'x' + L.H + ':' + L.arrows.length;
}

export class Game {
  constructor(canvas, opts = {}) {
    this.win = opts.window || window;
    this.doc = opts.document || document;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.painter = new Painter(this.ctx);
    this.sound = opts.sound || new Sound({ window: this.win });
    this.now = opts.now || (() => this.win.performance.now());

    this.diff = 'easy';
    this.levels = { easy: 1, medium: 1, hard: 1 };
    this.music = true;
    this.swish = true;
    this.quoteN = 0;
    this.tips = 0;

    this.cam = { scale: 20, ox: 0, oy: 0, w: 1, h: 1, dpr: 1 };
    this.fit = { scale: 20, ox: 0, oy: 0 };
    this.area = { x: 0, y: 0, w: 1, h: 1 };
    this.camAnim = null;
    this.pointers = new Map();
    this.gesture = null;
    this.holdTimer = 0;
    this.fling = null;
    this.lastMid = null;
    this.nudge = { dx: 0, dy: 0 };

    this.level = null;
    this.board = null;
    this.views = [];
    this.flying = [];
    this.bumping = [];
    this.trails = [];
    this.burst = null;
    this.gridMoves = 0;
    this.gridA = 0;
    this.guides = new Set();
    this.hintId = -1;
    this.hintT = 0;
    this.idle = 0;
    this.freeShown = false;
    this.lives = null;
    this.out = false;
    this.winAt = 0;
    this.dirty = true;
    this.cache = new Map();
    this.last = 0;
    this.sized = '';
  }

  // ---------------------------------------------------------------- start up

  start() {
    this.load();
    this.hud = this.grabHud();
    this.bindUi();
    this.bindInput();
    this.bindResize();
    this.resize();
    const cur = this.saved && this.saved.cur;
    const n = this.levels[this.diff];
    const restore = cur && cur.diff === this.diff && cur.level === n ? cur : null;
    this.loadLevel(this.diff, n, restore);
    this.sound.setMusic(this.music);
    this.sound.setSwish(this.swish);
    const loop = (t) => {
      this.frame(t);
      this.win.requestAnimationFrame(loop);
    };
    this.win.requestAnimationFrame(loop);
  }

  load() {
    try {
      const raw = this.win.localStorage.getItem(SAVE);
      const s = raw ? JSON.parse(raw) : null;
      this.saved = s;
      if (!s) return;
      if (DIFFS.includes(s.diff)) this.diff = s.diff;
      for (const d of DIFFS) if (s.lv && s.lv[d] >= 1) this.levels[d] = Math.floor(s.lv[d]);
      if (typeof s.music === 'boolean') this.music = s.music;
      if (typeof s.swish === 'boolean') this.swish = s.swish;
      if (s.q >= 0) this.quoteN = s.q;
      if (s.tips >= 0) this.tips = s.tips;
      if (s.nudge && isFinite(s.nudge.dx) && isFinite(s.nudge.dy)) this.nudge = { dx: +s.nudge.dx, dy: +s.nudge.dy };
    } catch (e) {
      this.saved = null;
    }
  }

  save() {
    try {
      const gone = this.board ? this.board.arrows.filter((a) => a.gone).map((a) => a.id) : [];
      const cur = this.level && this.board && this.board.left > 0
        ? { diff: this.level.diff, level: this.level.level, sig: levelSig(this.level), gone, lives: this.lives }
        : null;
      this.win.localStorage.setItem(
        SAVE,
        JSON.stringify({ diff: this.diff, lv: this.levels, music: this.music, swish: this.swish, q: this.quoteN, tips: this.tips, nudge: this.nudge, cur })
      );
    } catch (e) {
      /* storage full or blocked: play on */
    }
  }

  grabHud() {
    const $ = (id) => this.doc.getElementById(id);
    return {
      count: $('count'), level: $('level-label'), diff: $('diff-label'), hearts: $('hearts'),
      tray: $('tray'), settings: $('btn-settings'), pick: $('level-pick'), prev: $('btn-prev'), next: $('btn-next'),
      music: $('btn-music'), swish: $('btn-swish'), restart: $('btn-restart'), hint: $('btn-hint'), fit: $('btn-fit'), grid: $('btn-grid'),
      toast: $('toast'), free: $('free-note'), quote: $('quote'), quoteText: $('quote-text'), quoteBtn: $('btn-quote'),
      qPrev: $('q-prev'), qNext: $('q-next'), out: $('out'), cont: $('btn-continue'), outRestart: $('btn-out-restart'), segs: [...this.doc.querySelectorAll('.seg button')],
    };
  }

  // ---------------------------------------------------------------- levels

  getLevel(diff, n) {
    const key = diff + ':' + n;
    let L = this.cache.get(key);
    if (!L) {
      L = buildLevel(diff, n);
      this.cache.set(key, L);
      if (this.cache.size > 8) this.cache.delete(this.cache.keys().next().value);
    }
    return L;
  }

  loadLevel(diff, n, restore = null) {
    this.diff = diff;
    this.levels[diff] = n;
    const L = this.getLevel(diff, n);
    this.level = L;
    this.board = new Board(L);
    this.views = this.board.arrows.map((a) => ({
      ...a, ref: a, track: makeTrack(L.W, a.cells, a.dir), fly: null, bump: null, flash: 0, pulse: 0, guideTint: false,
    }));
    this.flying = [];
    this.bumping = [];
    this.trails = [];
    this.burst = null;
    this.gridMoves = 0;
    this.gridA = 0;
    this.renderGrid();
    this.guides.clear();
    this.hintId = -1;
    this.idle = 0;
    this.freeShown = false;
    this.out = false;
    this.winAt = 0;
    this.lives = L.lives;
    // A saved half-cleared board only counts if it is the same board (a new
    // build can change what a level number holds).
    if (restore && restore.sig !== levelSig(L)) restore = null;
    if (restore) {
      for (const id of restore.gone || []) if (this.board.arrows[id]) this.board.remove(this.board.arrows[id]);
      if (L.lives != null && restore.lives >= 0) this.lives = Math.min(L.lives, restore.lives);
      if (this.board.left === 0) return this.loadLevel(diff, n + 1);
    }
    this.syncViews();
    this.hideOut();
    this.hideFree();
    this.refit(true);
    this.renderHud();
    if (this.lives === 0) this.showOut();
    this.save();
    this.fadeIn();
    this.showQuote(false);
    if (this.tips < 2) {
      this.tips++;
      this.toast('Tap an arrow to send it flying. Hold one to see its path.', 4200);
      this.save();
    }
    // Build the next level ahead of time so moving on is instant.
    this.win.setTimeout(() => {
      try {
        this.getLevel(diff, n + 1);
      } catch (e) {
        /* built on demand instead */
      }
    }, 60);
  }

  syncViews() {
    for (const v of this.views) v.gone = v.ref.gone;
    this.dirty = true;
  }

  fadeIn() {
    const c = this.canvas;
    if (!c.style) return;
    c.classList.remove('fade-in');
    void c.offsetWidth;
    c.classList.add('fade-in');
  }

  restart() {
    this.loadLevel(this.diff, this.levels[this.diff]);
  }

  goToLevel(n) {
    n = Math.max(1, Math.floor(n) || 1);
    this.loadLevel(this.diff, n);
    this.toast('Level ' + n, 700);
  }

  setDiff(d) {
    if (!DIFFS.includes(d) || d === this.diff) return;
    this.save();
    this.loadLevel(d, this.levels[d]);
    this.toast(DIFF_NAMES[d] + ' · Level ' + this.levels[d], 900);
  }

  // ---------------------------------------------------------------- camera

  bindResize() {
    const w = this.win;
    const again = () => this.resize();
    w.addEventListener('resize', again);
    w.addEventListener('orientationchange', () => {
      for (const ms of [0, 120, 350, 700, 1200]) w.setTimeout(again, ms);
    });
    if (w.visualViewport) w.visualViewport.addEventListener('resize', again);
    if (w.ResizeObserver) new w.ResizeObserver(again).observe(this.canvas);
  }

  // Match the canvas to its on-screen size (checked every frame as well, since
  // iOS can report the old size right after the phone is turned).
  resize() {
    const c = this.canvas;
    const w = c.clientWidth || this.win.innerWidth;
    const h = c.clientHeight || this.win.innerHeight;
    const dpr = Math.min(2, this.win.devicePixelRatio || 1);
    const key = w + 'x' + h + '@' + dpr;
    if (key === this.sized) return;
    this.sized = key;
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    this.cam.w = w;
    this.cam.h = h;
    this.cam.dpr = dpr;
    this.refit(true);
  }

  measureArea() {
    const { w, h } = this.cam;
    let top = 76, bottom = h - 96;
    try {
      const hud = this.doc.getElementById('hud');
      if (hud && hud.getBoundingClientRect) top = hud.getBoundingClientRect().bottom + 30;
      const hint = this.hud && this.hud.hint;
      if (hint && hint.getBoundingClientRect) {
        const r = hint.getBoundingClientRect();
        if (r.top > 0) bottom = r.top - 12;
      }
    } catch (e) {
      /* defaults */
    }
    if (!(bottom - top > 120)) {
      top = Math.min(top, h * 0.15);
      bottom = h - 20;
    }
    this.area = { x: 10, y: top, w: Math.max(50, w - 20), h: Math.max(50, bottom - top) };
  }

  refit(reset) {
    if (!this.level) return;
    this.measureArea();
    const { W, H } = this.level;
    const a = this.area;
    const scale = Math.min(a.w / W, a.h / H);
    this.fit = { scale, ox: a.x + (a.w - W * scale) / 2, oy: a.y + (a.h - H * scale) / 2 };
    if (reset || this.cam.scale < scale) {
      this.camAnim = null;
      this.fling = null;
      Object.assign(this.cam, this.fit);
      // Keep the picture where the player last pushed it while zoomed out.
      this.cam.ox += this.nudge.dx;
      this.cam.oy += this.nudge.dy;
      this.clampCam();
    } else this.clampCam();
    this.dirty = true;
    this.renderFit();
  }

  get zoom() {
    return this.cam.scale / this.fit.scale;
  }

  // Where the board's corner may sit at a given zoom. At any zoom, fully
  // zoomed out included, the picture can be dragged in every direction (to
  // make room for a video over part of the screen, say) until only about a
  // third of it, or 120 px, is left on screen, so it is never lost.
  panRange(scale) {
    const c = this.cam, L = this.level;
    const bw = L.W * scale, bh = L.H * scale;
    const keepW = Math.min(bw, Math.max(120, bw * 0.3));
    const keepH = Math.min(bh, Math.max(120, bh * 0.3));
    return { x0: keepW - bw, x1: c.w - keepW, y0: keepH - bh, y1: c.h - keepH };
  }

  clampCam() {
    const c = this.cam;
    if (!this.level) return;
    c.scale = Math.max(this.fit.scale, Math.min(this.fit.scale * MAX_ZOOM, c.scale));
    const r = this.panRange(c.scale);
    c.ox = Math.max(r.x0, Math.min(r.x1, c.ox));
    c.oy = Math.max(r.y0, Math.min(r.y1, c.oy));
  }

  // During a gesture: stretch past the limits instead of stopping dead.
  softPlace(scale, ox, oy) {
    const c = this.cam;
    const lo = Math.log(this.fit.scale), hi = Math.log(this.fit.scale * MAX_ZOOM);
    const ls = Math.log(scale);
    const d = ls < lo ? ls - lo : ls > hi ? ls - hi : 0;
    c.scale = Math.exp(ls - d + (d * 0.35) / (1 + Math.abs(d) * 2));
    const r = this.panRange(Math.max(this.fit.scale, Math.min(this.fit.scale * MAX_ZOOM, c.scale)));
    c.ox = rubber(ox, r.x0, r.x1);
    c.oy = rubber(oy, r.y0, r.y1);
    this.dirty = true;
    this.renderFit();
  }

  // After a gesture: glide back inside the limits.
  settle() {
    const c = this.cam;
    const lo = this.fit.scale, hi = this.fit.scale * MAX_ZOOM;
    let s = Math.max(lo, Math.min(hi, c.scale));
    let ox = c.ox, oy = c.oy;
    if (s !== c.scale) {
      const m = this.lastMid || { x: c.w / 2, y: c.h / 2 };
      ox = m.x - ((m.x - c.ox) / c.scale) * s;
      oy = m.y - ((m.y - c.oy) / c.scale) * s;
    }
    const r = this.panRange(s);
    ox = Math.max(r.x0, Math.min(r.x1, ox));
    oy = Math.max(r.y0, Math.min(r.y1, oy));
    if (Math.abs(s - c.scale) > 1e-3 || Math.abs(ox - c.ox) > 0.3 || Math.abs(oy - c.oy) > 0.3) {
      this.animateCam({ scale: s, ox, oy }, 0.32, easeOut3);
    }
    if (s / this.fit.scale < 1.03) {
      this.nudge = { dx: ox - this.fit.ox, dy: oy - this.fit.oy };
      this.save();
    }
  }

  zoomAt(px, py, scale) {
    const c = this.cam;
    const gx = (px - c.ox) / c.scale, gy = (py - c.oy) / c.scale;
    c.scale = Math.max(this.fit.scale, Math.min(this.fit.scale * MAX_ZOOM, scale));
    c.ox = px - gx * c.scale;
    c.oy = py - gy * c.scale;
    this.clampCam();
    this.dirty = true;
    this.renderFit();
  }

  animateCam(to, dur = 0.28, curve = easeInOut) {
    this.fling = null;
    this.camAnim = { from: { scale: this.cam.scale, ox: this.cam.ox, oy: this.cam.oy }, to, t: 0, dur, curve };
    this.renderFit();
  }

  // The corner button: back to the whole picture, centred.
  fitView() {
    this.nudge = { dx: 0, dy: 0 };
    this.save();
    this.animateCam({ ...this.fit });
  }

  renderFit() {
    const b = this.hud && this.hud.fit;
    const c = this.cam, f = this.fit;
    const target = this.camAnim ? this.camAnim.to : c;
    const on = target.scale / f.scale > 1.03 || Math.hypot(target.ox - f.ox, target.oy - f.oy) > 24;
    if (b && b.classList && on !== this.fitShown) {
      this.fitShown = on;
      b.classList.toggle('show', on);
    }
  }

  // ---------------------------------------------------------------- input

  bindInput() {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => this.down(e));
    c.addEventListener('pointermove', (e) => this.move(e));
    c.addEventListener('pointerup', (e) => this.up(e));
    c.addEventListener('pointercancel', (e) => this.cancel(e));
    c.addEventListener('lostpointercapture', (e) => this.cancel(e));
    c.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.camAnim = null;
        this.fling = null;
        const k = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002));
        this.zoomAt(e.offsetX, e.offsetY, this.cam.scale * k);
      },
      { passive: false }
    );
    // Stop iOS page zoom from pinches that start on the HUD.
    for (const ev of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick']) {
      this.doc.addEventListener(ev, (e) => e.preventDefault && e.preventDefault(), { passive: false });
    }
    // Nothing on this page scrolls, so no touch may pan or zoom the page itself.
    this.doc.addEventListener('touchmove', (e) => e.preventDefault && e.preventDefault(), { passive: false });
    // Any touch anywhere lets sound start (iOS rule).
    const unlock = () => this.sound.unlock();
    this.win.addEventListener('pointerdown', unlock, true);
    this.win.addEventListener('touchend', unlock, true);
    this.win.addEventListener('click', unlock, true);
    this.doc.addEventListener('visibilitychange', () => {
      const hidden = this.doc.visibilityState === 'hidden';
      this.sound.setHidden(hidden);
      if (hidden) this.save();
    });
    this.win.addEventListener('pagehide', () => this.save());
  }

  pos(e) {
    const r = this.canvas.getBoundingClientRect ? this.canvas.getBoundingClientRect() : { left: 0, top: 0 };
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  down(e) {
    if (e.preventDefault) e.preventDefault();
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch (err) {
      /* ignore */
    }
    this.closeTray();
    const p = this.pos(e);
    this.pointers.set(e.pointerId, p);
    this.camAnim = null;
    this.fling = null;
    this.win.clearTimeout(this.holdTimer);
    if (this.pointers.size === 1) {
      this.gesture = { type: 'press', id: e.pointerId, x0: p.x, y0: p.y, last: p, held: false, toggled: -1 };
      this.holdTimer = this.win.setTimeout(() => this.hold(), HOLD_MS);
    } else if (this.pointers.size === 2) {
      this.startPinch();
    } else this.gesture = { type: 'none' };
  }

  startPinch() {
    const [a, b] = [...this.pointers.values()];
    const c = this.cam;
    const r = this.panRange(Math.max(this.fit.scale, Math.min(this.fit.scale * MAX_ZOOM, c.scale)));
    // Pick up from where the board is drawn, even mid-stretch.
    const ox = unrubber(c.ox, r.x0, r.x1), oy = unrubber(c.oy, r.y0, r.y1);
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    this.lastMid = mid;
    this.gesture = {
      type: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, s0: c.scale,
      gx: (mid.x - ox) / c.scale, gy: (mid.y - oy) / c.scale,
    };
  }

  startPan(id, p) {
    const c = this.cam;
    const r = this.panRange(c.scale);
    this.gesture = {
      type: 'pan', id, x0: p.x, y0: p.y,
      ox0: unrubber(c.ox, r.x0, r.x1), oy0: unrubber(c.oy, r.y0, r.y1),
      trail: [{ t: this.now(), x: p.x, y: p.y }],
    };
  }

  move(e) {
    if (!this.pointers.has(e.pointerId)) return;
    const p = this.pos(e);
    this.pointers.set(e.pointerId, p);
    const g = this.gesture;
    if (!g) return;
    if (g.type === 'press' && e.pointerId === g.id) {
      if (Math.hypot(p.x - g.x0, p.y - g.y0) > MOVE_TOL) {
        this.win.clearTimeout(this.holdTimer);
        // A finger that rested a moment before dragging: drop the guide it
        // showed, since the drag was the point.
        if (g.toggled >= 0) {
          if (this.guides.has(g.toggled)) this.guides.delete(g.toggled);
          else this.guides.add(g.toggled);
        }
        this.startPan(g.id, { x: g.x0, y: g.y0 });
        this.panTo(this.gesture, p);
      }
    } else if (g.type === 'pan' && e.pointerId === g.id) {
      this.panTo(g, p);
    } else if (g.type === 'pinch' && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      this.lastMid = mid;
      const s = g.s0 * (d / g.d0);
      this.softPlace(s, mid.x - g.gx * s, mid.y - g.gy * s);
    }
  }

  panTo(g, p) {
    this.softPlace(this.cam.scale, g.ox0 + (p.x - g.x0), g.oy0 + (p.y - g.y0));
    const t = this.now();
    g.trail.push({ t, x: p.x, y: p.y });
    while (g.trail.length > 2 && t - g.trail[0].t > 90) g.trail.shift();
  }

  up(e) {
    if (!this.pointers.has(e.pointerId)) return;
    const p = this.pos(e);
    this.pointers.delete(e.pointerId);
    const g = this.gesture;
    if (g && g.type === 'press' && e.pointerId === g.id && !g.held) {
      this.win.clearTimeout(this.holdTimer);
      this.tapAt(p.x, p.y);
    }
    if (this.pointers.size === 0) {
      this.gesture = null;
      if (g && g.type === 'pan') this.release(g, p);
      else if (g && g.type !== 'press') this.settle();
    } else if (g && g.type === 'pinch') {
      // One finger still down after a pinch: let it keep panning.
      const [id, q] = [...this.pointers.entries()][0];
      this.startPan(id, q);
    }
  }

  // Let go of a drag: keep gliding with the finger's speed, then settle.
  release(g, p) {
    const now = this.now();
    const tr = g.trail;
    const f = tr[0], l = tr[tr.length - 1];
    const dt = (l.t - f.t) / 1000;
    if (tr.length >= 2 && dt > 0.008 && now - l.t < 60) {
      const vx = (l.x - f.x) / dt, vy = (l.y - f.y) / dt;
      if (Math.hypot(vx, vy) > 220) {
        this.fling = { vx: Math.max(-4000, Math.min(4000, vx)), vy: Math.max(-4000, Math.min(4000, vy)) };
        return;
      }
    }
    this.settle();
  }

  cancel(e) {
    if (!this.pointers.has(e.pointerId)) return;
    this.pointers.delete(e.pointerId);
    this.win.clearTimeout(this.holdTimer);
    if (this.pointers.size === 0) {
      const g = this.gesture;
      this.gesture = null;
      if (g && g.type !== 'press') this.settle();
    }
  }

  // Which arrow is under a point: the arrow in that cell, or the nearest arrow
  // cell within reach of a fingertip.
  arrowAt(px, py) {
    if (!this.board) return null;
    const { W, H } = this.board;
    const c = this.cam;
    const gx = (px - c.ox) / c.scale, gy = (py - c.oy) / c.scale;
    const cx = Math.floor(gx), cy = Math.floor(gy);
    if (cx >= 0 && cy >= 0 && cx < W && cy < H) {
      const id = this.board.occ[cy * W + cx];
      if (id >= 0) return this.board.arrows[id];
    }
    const reach = Math.max(0.75, 20 / c.scale);
    const R = Math.ceil(reach) + 1;
    let best = null, bd = reach * reach;
    for (let y = cy - R; y <= cy + R; y++) {
      if (y < 0 || y >= H) continue;
      for (let x = cx - R; x <= cx + R; x++) {
        if (x < 0 || x >= W) continue;
        const id = this.board.occ[y * W + x];
        if (id < 0) continue;
        const d = (x + 0.5 - gx) ** 2 + (y + 0.5 - gy) ** 2;
        if (d < bd) {
          bd = d;
          best = this.board.arrows[id];
        }
      }
    }
    return best;
  }

  tapAt(px, py) {
    if (this.winAt) {
      // A tap during the light burst moves straight on.
      if (this.burst && this.burst.t > 0.35) this.nextLevel();
      return;
    }
    if (this.out) return;
    const a = this.arrowAt(px, py);
    if (a) this.tapArrow(a.id);
  }

  tapArrow(id) {
    const res = this.board.tap(id);
    if (!res) return null;
    const v = this.views[id];
    if (res.ok) {
      v.gone = true;
      v.bump = null;
      v.fly = { s: 0.12, v: FLY_V0 };
      this.flying.push(v);
      this.trails.push({ track: v.track, color: v.color, age: 0, a: 1 });
      if (this.gridMoves > 0) {
        this.gridMoves--;
        this.renderGrid();
      }
      this.bumping = this.bumping.filter((b) => b !== v);
      this.guides.delete(id);
      if (this.hintId === id) this.hintId = -1;
      v.pulse = 0;
      this.idle = 0;
      this.hideFree();
      this.renderCount();
      this.sfx('swish');
      if (this.board.left === 0) this.won();
      else this.save();
    } else {
      const gap = res.blocker.gap;
      const D = Math.max(0.28, gap + 0.12);
      v.bump = { t: 0, D, out: 0.07 + Math.min(0.12, gap * 0.02), back: 0.16, hit: false, blocker: res.blocker.id };
      if (!this.bumping.includes(v)) this.bumping.push(v);
      // The arrow you tapped turns red for the bounce and a moment after.
      v.flash = v.bump.out + v.bump.back + 0.45;
      if (this.lives != null) {
        this.lives = Math.max(0, this.lives - 1);
        this.renderHearts(true);
        if (this.lives === 0) this.showOut();
        this.save();
      }
    }
    this.dirty = true;
    return res;
  }

  sfx(kind) {
    try {
      if (kind === 'swish') this.sound.swish();
    } catch (e) {
      /* sound never stops a move */
    }
  }

  hold() {
    const g = this.gesture;
    if (!g || g.type !== 'press') return;
    g.held = true;
    const a = this.arrowAt(g.x0, g.y0);
    if (!a || a.gone) return;
    if (this.guides.has(a.id)) this.guides.delete(a.id);
    else this.guides.add(a.id);
    g.toggled = a.id;
    this.dirty = true;
  }

  nextLevel() {
    if (!this.winAt) return;
    const L = this.level;
    this.winAt = 0;
    this.burst = null;
    this.loadLevel(L.diff, L.level + 1);
  }

  // Grid tool: tap to lay faint lines over the board; they fade over the next
  // few clears. Tap again to put them away.
  toggleGrid() {
    this.gridMoves = this.gridMoves > 0 ? 0 : GRID_MOVES;
    this.renderGrid();
    this.dirty = true;
  }

  renderGrid() {
    const b = this.hud && this.hud.grid;
    if (!b) return;
    b.classList.toggle('on', this.gridMoves > 0);
    b.setAttribute('aria-pressed', this.gridMoves > 0 ? 'true' : 'false');
  }

  won() {
    const L = this.level;
    this.winAt = this.now();
    this.levels[L.diff] = L.level + 1;
    this.hideFree();
    this.toast('Level ' + L.level + ' ✓', 900);
    this.save();
  }

  // ---------------------------------------------------------------- hint

  hint() {
    if (!this.board || this.winAt) return;
    let pick = this.hintId >= 0 && this.board.isFree(this.board.arrows[this.hintId]) ? this.board.arrows[this.hintId] : null;
    if (!pick) {
      const free = this.board.free();
      if (!free.length) return;
      // Nearest the middle of the screen, so it's easy to find.
      const c = this.cam;
      const mx = (c.w / 2 - c.ox) / c.scale, my = (c.h / 2 - c.oy) / c.scale;
      let bd = Infinity;
      for (const a of free) {
        const h = a.cells[a.cells.length - 1];
        const x = h % this.board.W, y = (h - x) / this.board.W;
        const d = (x - mx) ** 2 + (y - my) ** 2;
        if (d < bd) {
          bd = d;
          pick = a;
        }
      }
    }
    if (this.hintId >= 0 && this.hintId !== pick.id) this.views[this.hintId].pulse = 0;
    this.hintId = pick.id;
    this.hintT = 0;
    // Zoomed in and the arrow is off screen: glide over to it.
    const h = pick.cells[pick.cells.length - 1];
    const x = (h % this.board.W) + 0.5, y = Math.floor(h / this.board.W) + 0.5;
    const c = this.cam;
    const sx = c.ox + x * c.scale, sy = c.oy + y * c.scale;
    const a = this.area;
    if (sx < a.x + 20 || sx > a.x + a.w - 20 || sy < a.y + 20 || sy > a.y + a.h - 20) {
      const save = { ox: c.ox, oy: c.oy };
      c.ox = a.x + a.w / 2 - x * c.scale;
      c.oy = a.y + a.h / 2 - y * c.scale;
      this.clampCam();
      const to = { scale: c.scale, ox: c.ox, oy: c.oy };
      c.ox = save.ox;
      c.oy = save.oy;
      this.animateCam(to, 0.35);
    }
    this.dirty = true;
  }

  // ---------------------------------------------------------------- frame

  frame(t) {
    const dt = this.last ? Math.min(0.05, (t - this.last) / 1000) : 0;
    this.last = t;
    this.resize();
    this.update(dt);
    if (this.dirty) {
      this.draw();
      this.dirty = false;
    }
  }

  update(dt) {
    const c = this.cam;
    if (this.camAnim) {
      const A = this.camAnim;
      A.t += dt;
      const k = (A.curve || easeInOut)(Math.min(1, A.t / A.dur));
      c.scale = A.from.scale + (A.to.scale - A.from.scale) * k;
      c.ox = A.from.ox + (A.to.ox - A.from.ox) * k;
      c.oy = A.from.oy + (A.to.oy - A.from.oy) * k;
      if (k >= 1) this.camAnim = null;
      this.renderFit();
      this.dirty = true;
    }
    if (this.fling) {
      const F = this.fling;
      const r = this.panRange(c.scale);
      const out = c.ox < r.x0 - 0.5 || c.ox > r.x1 + 0.5 || c.oy < r.y0 - 0.5 || c.oy > r.y1 + 0.5;
      const decay = Math.exp(-(out ? 16 : 3.6) * dt);
      F.vx *= decay;
      F.vy *= decay;
      c.ox += F.vx * dt;
      c.oy += F.vy * dt;
      // Past an edge it can only drift a little before springing back.
      c.ox = Math.max(r.x0 - 90, Math.min(r.x1 + 90, c.ox));
      c.oy = Math.max(r.y0 - 90, Math.min(r.y1 + 90, c.oy));
      this.dirty = true;
      if (Math.hypot(F.vx, F.vy) < 40) {
        this.fling = null;
        this.settle();
      }
    }
    if (this.flying.length) {
      this.flying = this.flying.filter((v) => {
        v.fly.v += FLY_ACC * dt;
        v.fly.s += v.fly.v * dt;
        const tail = snakePoints(v.track, v.fly.s)[0];
        const x = c.ox + tail[0] * c.scale, y = c.oy + tail[1] * c.scale;
        const m = 40;
        if (x < -m || y < -m || x > c.w + m || y > c.h + m || v.fly.s > 2000) {
          v.fly = null;
          return false;
        }
        return true;
      });
      this.dirty = true;
    }
    if (this.bumping.length) {
      this.bumping = this.bumping.filter((v) => {
        const b = v.bump;
        if (!b) return false;
        b.t += dt;
        if (b.t < b.out) b.s = b.D * ease(b.t / b.out);
        else {
          b.hit = true;
          const k = Math.min(1, (b.t - b.out) / b.back);
          b.s = b.D * (1 - easeInOut(k));
          if (k >= 1) {
            v.bump = null;
            // Back in place: show its path, as a long hold would.
            if (!v.gone) this.guides.add(v.id);
            return false;
          }
        }
        return true;
      });
      this.dirty = true;
    }
    for (const v of this.views) {
      if (v.flash > 0) {
        v.flash = Math.max(0, v.flash - dt);
        this.dirty = true;
      }
    }
    if (this.hintId >= 0) {
      const v = this.views[this.hintId];
      if (!v || v.gone) this.hintId = -1;
      else {
        this.hintT += dt;
        v.pulse = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(this.hintT * Math.PI * 2 * 1.4));
        this.dirty = true;
      }
    }
    if (this.trails.length) {
      this.trails = this.trails.filter((t) => {
        t.age += dt;
        t.a = t.age < TRAIL_HOLD ? 1 : Math.max(0, 1 - (t.age - TRAIL_HOLD) / TRAIL_FADE);
        return t.a > 0;
      });
      this.dirty = true;
    }
    const gridTo = this.gridMoves > 0 ? 0.3 + (0.7 * this.gridMoves) / GRID_MOVES : 0;
    if (Math.abs(this.gridA - gridTo) > 0.004) {
      this.gridA += (gridTo - this.gridA) * Math.min(1, dt * 5);
      if (Math.abs(this.gridA - gridTo) <= 0.004) this.gridA = gridTo;
      this.dirty = true;
    }
    if (this.winAt) {
      if (!this.burst && (!this.flying.length || this.now() - this.winAt > 600)) {
        this.burst = { t: 0, ...BURST };
        // Trails give way to the lights.
        for (const t of this.trails) t.age = Math.max(t.age, TRAIL_HOLD + TRAIL_FADE * 0.6);
      }
      if (this.burst) {
        this.burst.t += dt;
        this.dirty = true;
        if (this.burst.t >= BURST.run + BURST.hold + BURST.fade) this.nextLevel();
      }
      return;
    }
    if (!this.out && dt > 0) {
      this.idle += dt;
      if (!this.freeShown && this.idle >= FREE_NOTE_SECONDS) this.showFree();
    }
  }

  draw() {
    if (!this.level) return;
    const guides = [];
    const tint = new Set();
    for (const id of this.guides) {
      const a = this.board.arrows[id];
      if (!a || a.gone) {
        this.guides.delete(id);
        continue;
      }
      const g = this.board.guide(a);
      guides.push(g);
      if (g.blocked) tint.add(g.blockerId);
    }
    for (const v of this.views) v.guideTint = tint.has(v.id);
    const L = this.level;
    this.painter.draw({
      W: L.W, H: L.H, arrows: this.views, colors: L.colors, guides, grid: L.grid,
      trails: this.trails, burst: this.burst, gridA: this.gridA, gridPhase: Math.floor(L.W / 2),
    }, this.cam);
  }

  // ---------------------------------------------------------------- HUD

  renderHud() {
    const h = this.hud;
    if (!h) return;
    const L = this.level;
    if (h.level) h.level.textContent = 'Level ' + L.level;
    if (h.diff) {
      h.diff.textContent = DIFF_NAMES[L.diff];
      h.diff.className = L.diff;
    }
    for (const b of h.segs || []) b.classList.toggle('on', b.dataset.diff === L.diff);
    this.renderCount();
    this.renderHearts(false);
    this.renderPicker();
    this.renderToggles();
  }

  renderCount() {
    if (this.hud && this.hud.count) this.hud.count.textContent = String(this.board.left);
  }

  renderHearts(pop) {
    const el = this.hud && this.hud.hearts;
    if (!el) return;
    if (this.lives == null) {
      el.innerHTML = '<span class="inf" title="Easy never runs out">∞</span>';
      return;
    }
    let html = '';
    for (let i = 0; i < this.level.lives; i++) {
      html += '<span class="heart-wrap' + (i < this.lives ? ' on' : '') + (pop && i === this.lives ? ' pop' : '') + '">' + HEART + '</span>';
    }
    el.innerHTML = html;
  }

  renderPicker() {
    const h = this.hud;
    if (!h || !h.pick) return;
    const n = this.levels[this.diff];
    const max = Math.max(200, n + 50);
    if (h.pick.options.length !== max) {
      let html = '';
      for (let i = 1; i <= max; i++) html += '<option value="' + i + '">Level ' + i + '</option>';
      h.pick.innerHTML = html;
    }
    h.pick.value = String(n);
    if (h.prev) h.prev.disabled = n <= 1;
  }

  renderToggles() {
    const h = this.hud;
    if (h.music) {
      h.music.textContent = 'Music: ' + (this.music ? 'On' : 'Off');
      h.music.classList.toggle('off', !this.music);
      h.music.setAttribute('aria-pressed', String(this.music));
    }
    if (h.swish) {
      h.swish.textContent = 'Swish: ' + (this.swish ? 'On' : 'Off');
      h.swish.classList.toggle('off', !this.swish);
      h.swish.setAttribute('aria-pressed', String(this.swish));
    }
  }

  toast(text, ms = 1200) {
    const el = this.hud && this.hud.toast;
    if (!el) return;
    el.textContent = text;
    el.classList.add('show');
    this.win.clearTimeout(this.toastTimer);
    if (ms > 0) this.toastTimer = this.win.setTimeout(() => el.classList.remove('show'), ms);
  }

  // Out of hearts: ask whether to carry on or start over (the board waits).
  showOut() {
    this.out = true;
    this.hideFree();
    const h = this.hud;
    if (h && h.out) h.out.classList.add('show');
  }

  hideOut() {
    const h = this.hud;
    if (h && h.out) h.out.classList.remove('show');
  }

  // Keep every arrow cleared so far and refill the hearts.
  continueLevel() {
    if (!this.out) return;
    this.out = false;
    this.lives = this.level.lives;
    this.hideOut();
    this.renderHearts(false);
    this.idle = 0;
    this.save();
  }

  showFree() {
    this.freeShown = true;
    const n = this.board.free().length;
    const el = this.hud && this.hud.free;
    if (!el) return;
    el.textContent = n === 1 ? '1 arrow can move' : n + ' arrows can move';
    el.classList.add('show');
  }

  hideFree() {
    this.freeShown = false;
    this.idle = 0;
    const el = this.hud && this.hud.free;
    if (el) el.classList.remove('show');
  }

  // A new quote at the start of each level, faded out after a few seconds.
  // It never takes a touch: taps go straight through to the arrows.
  showQuote(browse) {
    const h = this.hud;
    if (!h || !h.quote) return;
    if (!browse) this.quoteN++;
    this.quoteShown = this.quoteN;
    h.quoteText.textContent = quoteAt(this.quoteN);
    h.quote.classList.toggle('browse', !!browse);
    h.quote.classList.add('show');
    this.win.clearTimeout(this.quoteTimer);
    if (!browse) this.quoteTimer = this.win.setTimeout(() => h.quote.classList.remove('show'), QUOTE_MS);
    this.save();
  }

  stepQuote(k) {
    const h = this.hud;
    this.quoteShown += k;
    h.quoteText.textContent = quoteAt(this.quoteShown);
  }

  closeQuote() {
    const h = this.hud;
    if (h && h.quote) h.quote.classList.remove('show', 'browse');
  }

  closeTray() {
    const h = this.hud;
    if (h && h.tray && h.tray.classList.contains('open')) {
      h.tray.classList.remove('open');
      h.settings.setAttribute('aria-expanded', 'false');
    }
  }

  bindUi() {
    const h = this.hud;
    const on = (el, fn) => el && el.addEventListener('click', fn);
    on(h.settings, (e) => {
      e.stopPropagation();
      const open = !h.tray.classList.contains('open');
      h.tray.classList.toggle('open', open);
      h.settings.setAttribute('aria-expanded', String(open));
    });
    for (const b of h.segs) on(b, () => this.setDiff(b.dataset.diff));
    on(h.prev, () => this.goToLevel(this.levels[this.diff] - 1));
    on(h.next, () => this.goToLevel(this.levels[this.diff] + 1));
    if (h.pick) h.pick.addEventListener('change', () => this.goToLevel(Number(h.pick.value)));
    on(h.music, () => {
      this.music = !this.music;
      this.sound.setMusic(this.music);
      this.renderToggles();
      this.save();
    });
    on(h.swish, () => {
      this.swish = !this.swish;
      this.sound.setSwish(this.swish);
      this.renderToggles();
      if (this.swish) this.sfx('swish');
      this.save();
    });
    on(h.restart, () => {
      this.closeTray();
      this.restart();
    });
    on(h.hint, () => this.hint());
    on(h.grid, () => this.toggleGrid());
    on(h.cont, (e) => {
      e.stopPropagation();
      this.continueLevel();
    });
    on(h.outRestart, (e) => {
      e.stopPropagation();
      this.restart();
    });
    on(h.fit, () => this.fitView());
    on(h.quoteBtn, (e) => {
      e.stopPropagation();
      if (h.quote.classList.contains('browse') && h.quote.classList.contains('show')) this.closeQuote();
      else this.showQuote(true);
    });
    on(h.qPrev, (e) => {
      e.stopPropagation();
      this.stepQuote(-1);
    });
    on(h.qNext, (e) => {
      e.stopPropagation();
      this.stepQuote(1);
    });
    on(h.quote, () => {
      if (h.quote.classList.contains('browse')) this.closeQuote();
    });
  }
}
