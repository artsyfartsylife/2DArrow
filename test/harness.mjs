// A tiny stand-in for the browser so the real Game runs under Node.
export class ClassList {
  constructor() { this.s = new Set(); }
  add(...c) { c.forEach((x) => this.s.add(x)); }
  remove(...c) { c.forEach((x) => this.s.delete(x)); }
  contains(c) { return this.s.has(c); }
  toggle(c, on) { const v = on === undefined ? !this.s.has(c) : !!on; v ? this.s.add(c) : this.s.delete(c); return v; }
}
export class El {
  constructor(id, rect) {
    this.id = id; this.classList = new ClassList(); this.listeners = {}; this.attrs = {}; this.dataset = {};
    this.textContent = ''; this.innerHTML = ''; this.value = ''; this.disabled = false; this.style = {};
    this.options = []; this.rect = rect || { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
  }
  addEventListener(t, f) { (this.listeners[t] ||= []).push(f); }
  dispatch(t, e = {}) { for (const f of this.listeners[t] || []) f({ preventDefault() {}, stopPropagation() {}, ...e }); }
  click() { this.dispatch('click'); }
  setAttribute(k, v) { this.attrs[k] = v; }
  getBoundingClientRect() { return this.rect; }
  set className(v) { this.classList = new ClassList(); String(v).split(/\s+/).filter(Boolean).forEach((c) => this.classList.add(c)); }
  get className() { return [...this.classList.s].join(' '); }
}
Object.defineProperty(El.prototype, 'innerHTML', {
  get() { return this._html || ''; },
  set(v) { this._html = v; const m = String(v).match(/<option/g); this.options = m ? new Array(m.length) : []; },
});

export class FakeCtx {
  constructor() { this.calls = 0; this.strokes = 0; this.arcs = 0; }
}
for (const m of ['setTransform', 'clearRect', 'fillRect', 'beginPath', 'moveTo', 'lineTo', 'closePath', 'fill', 'save', 'restore', 'setLineDash', 'rect', 'arc']) {
  FakeCtx.prototype[m] = function () { this.calls++; };
}
FakeCtx.prototype.stroke = function () { this.calls++; this.strokes++; };
FakeCtx.prototype.arc = function () { this.calls++; this.arcs++; };

export function makeEnv(opts = {}) {
  const W = opts.width || 390, H = opts.height || 780;
  const els = {};
  const ids = ['count', 'level-label', 'diff-label', 'hearts', 'tray', 'btn-settings', 'level-pick', 'btn-prev', 'btn-next',
    'btn-music', 'btn-swish', 'btn-restart', 'btn-hint', 'btn-fit', 'toast', 'free-note', 'quote', 'quote-text', 'btn-quote', 'q-prev', 'q-next', 'hud', 'out', 'btn-continue', 'btn-out-restart', 'btn-grid'];
  for (const id of ids) els[id] = new El(id);
  els.hud.rect = { left: 0, top: 0, right: W, bottom: 70, width: W, height: 70 };
  els['btn-hint'].rect = { left: W / 2 - 28, top: H - 74, right: W / 2 + 28, bottom: H - 18, width: 56, height: 56 };
  const segs = ['easy', 'medium', 'hard'].map((d) => { const b = new El('seg-' + d); b.dataset.diff = d; return b; });
  const store = new Map(opts.store || []);
  const timers = [];
  let now = 0;
  const win = {
    innerWidth: W, innerHeight: H, devicePixelRatio: 2,
    listeners: {},
    addEventListener(t, f) { (this.listeners[t] ||= []).push(f); },
    dispatch(t, e = {}) { for (const f of this.listeners[t] || []) f(e); },
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) },
    setTimeout(f, ms) { timers.push({ f, at: now + (ms || 0) }); return timers.length; },
    clearTimeout(id) { if (timers[id - 1]) timers[id - 1].f = null; },
    requestAnimationFrame() {},
    performance: { now: () => now },
    navigator: {},
  };
  const doc = {
    visibilityState: 'visible', listeners: {},
    getElementById: (id) => els[id] || null,
    querySelectorAll: (sel) => (sel === '.seg button' ? segs : []),
    addEventListener(t, f) { (this.listeners[t] ||= []).push(f); },
  };
  const canvas = new El('view', { left: 0, top: 0, right: W, bottom: H, width: W, height: H });
  canvas.clientWidth = W; canvas.clientHeight = H;
  canvas.ctx = new FakeCtx();
  canvas.getContext = () => canvas.ctx;
  canvas.setPointerCapture = () => {};
  canvas.offsetWidth = W;
  const env = {
    win, doc, els, segs, canvas, store,
    get now() { return now; },
    // Advance time: fire due timers and run frames at 60 Hz.
    advance(game, ms) {
      const end = now + ms;
      while (now < end) {
        now = Math.min(end, now + 1000 / 60);
        for (const t of timers) if (t.f && t.at <= now) { const f = t.f; t.f = null; f(); }
        if (game) game.frame(now);
      }
    },
  };
  return env;
}

export class FakeSound {
  constructor() { this.swishes = 0; this.music = null; this.unlocks = 0; this.throwing = false; }
  unlock() { this.unlocks++; if (this.throwing) throw new Error('boom'); }
  setMusic(on) { this.music = on; }
  setSwish(on) { this.swishOn = on; }
  setHidden() {}
  swish() { this.swishes++; if (this.throwing) throw new Error('boom'); }
}

// Screen point of an arrow's head cell.
export function headPoint(game, a) {
  const h = a.cells[a.cells.length - 1];
  const W = game.board.W;
  const c = game.cam;
  return { x: c.ox + ((h % W) + 0.5) * c.scale, y: c.oy + (Math.floor(h / W) + 0.5) * c.scale };
}
export function tap(env, game, p, id = 1) {
  game.down({ pointerId: id, clientX: p.x, clientY: p.y });
  game.up({ pointerId: id, clientX: p.x, clientY: p.y });
}
