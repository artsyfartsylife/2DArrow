// Level generator. A picture is rasterized onto the grid, every coloured
// cell is covered by an arrow of that colour (a snake of cells with right-angle
// bends, head at one end), and the arrows are oriented so the level can always
// be cleared: we peel the board in reverse, only ever fixing an arrow's head
// once its lane to the edge is clear of the arrows still to come.
//
// Rules (shared with the game): an arrow can leave when every cell from its
// head straight to the edge of the grid, in the head's direction, is empty.
// Its own cells count, so an arrow can never point back across itself.

import { PICTURES, rasterize, bounds, COLORS } from './pictures.js';
import { mulberry32, hashSeed } from './rng.js';
import { patternSize, buildPattern } from './patterns.js';

export const DX = [0, 1, 0, -1];
export const DY = [-1, 0, 1, 0];
export const DIFFS = ['easy', 'medium', 'hard'];

// Waves: each difficulty swings between lighter and heavier levels.
const WAVE = [0.1, 0.45, 0.9, 0.25, 0.65, 1, 0.35, 0.05, 0.75, 0.55];
const TABLE = {
  easy: { size: 14, amp: 4, ramp: 2, len: [2, 8], straight: 0.6, long: 0.1, fan: 0.92, lives: null },
  medium: { size: 19, amp: 5, ramp: 3, len: [3, 12], straight: 0.5, long: 0.14, fan: 0.8, lives: 5 },
  hard: { size: 23, amp: 6, ramp: 3, len: [3, 16], straight: 0.42, long: 0.18, fan: 0.66, lives: 3 },
};
export const MAX_W = 30;

function pictureOrder(diff) {
  const rng = mulberry32(hashSeed('pics-' + diff));
  const order = PICTURES.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}
const ORDERS = Object.fromEntries(DIFFS.map((d) => [d, pictureOrder(d)]));

// The one pattern level in each run of 25 levels (block b), somewhere from
// its 10th to 22nd level.
export function patternAt(diff, b) {
  return b * 25 + 10 + (hashSeed('pat-' + diff + ':' + b) % 13);
}
function patternsUpTo(diff, n) {
  const b = Math.floor((n - 1) / 25);
  return b + (n >= patternAt(diff, b) ? 1 : 0);
}

export function levelSpec(diff, level) {
  const t = TABLE[diff] || TABLE.easy;
  const n = Math.max(1, Math.floor(level));
  const wave = WAVE[(n - 1) % WAVE.length];
  const ramp = Math.min(1, (n - 1) / 30);
  // Now and then (about one level in 25, never on a fixed beat) a pattern
  // level: a fanned block with a key arrow. The pictures fill the rest.
  const done = patternsUpTo(diff, n);
  const pattern = patternAt(diff, Math.floor((n - 1) / 25)) === n;
  const pic = ORDERS[diff][(n - 1 - done) % PICTURES.length];
  const S = t.size + t.amp * wave + t.ramp * ramp;
  const seed = hashSeed(diff + ':' + n);
  if (pattern) {
    const P = patternSize(S, done - 1 + DIFFS.indexOf(diff), seed);
    return {
      diff, level: n, pic: -1, pattern: true, shape: P, W: P.W, H: P.H, wave,
      minLen: t.len[0], maxLen: t.len[1] + Math.round(wave * 2), straight: t.straight, long: t.long * 0.5, fan: t.fan,
      lives: t.lives, seed,
    };
  }
  const a = bounds(PICTURES[pic]).aspect;
  let W = Math.max(5, Math.round(S * Math.sqrt(a)));
  let H = Math.max(5, Math.round(S / Math.sqrt(a)));
  if (W > MAX_W) {
    H = Math.max(5, Math.round((H * MAX_W) / W));
    W = MAX_W;
  }
  W += 2;
  H += 2;
  const lenHi = t.len[1] + Math.round(wave * 2);
  return {
    diff, level: n, pic, W, H, wave,
    minLen: t.len[0], maxLen: lenHi, straight: t.straight, long: t.long,
    lives: t.lives, seed: hashSeed(diff + ':' + n),
  };
}

// ---------------------------------------------------------------------------
// Rules

export function dirBetween(W, from, to) {
  const d = to - from;
  if (d === -W) return 0;
  if (d === 1) return 1;
  if (d === W) return 2;
  if (d === -1) return 3;
  return -1;
}

// First occupied cell from the head along the lane, or -1 when clear.
export function laneBlock(occ, W, H, head, dir) {
  let x = head % W, y = (head - x) / W;
  for (;;) {
    x += DX[dir];
    y += DY[dir];
    if (x < 0 || y < 0 || x >= W || y >= H) return -1;
    const c = y * W + x;
    if (occ[c] >= 0) return c;
  }
}

// A long arrow whose nose sits inside its own coil (both side rays hit its own
// body) reads as trapped, so we never make one.
export function coiled(W, H, cells, dir) {
  if (cells.length < 4) return false;
  const own = new Set(cells);
  const head = cells[cells.length - 1];
  const hx = head % W, hy = (head - hx) / W;
  let hits = 0;
  for (const s of [(dir + 1) % 4, (dir + 3) % 4]) {
    let x = hx, y = hy;
    for (;;) {
      x += DX[s];
      y += DY[s];
      if (x < 0 || y < 0 || x >= W || y >= H) break;
      if (own.has(y * W + x)) {
        hits++;
        break;
      }
    }
  }
  return hits === 2;
}

export function arrowDir(W, cells, dir) {
  if (cells.length >= 2) return dirBetween(W, cells[cells.length - 2], cells[cells.length - 1]);
  return dir;
}

// Greedy clear: remove every free arrow, round after round. Removing an arrow
// never blocks another, so this clears the board exactly when it can be
// cleared. Returns rounds (how many waves of taps) and freeAtStart.
export function solve(W, H, arrows) {
  const occ = new Int32Array(W * H).fill(-1);
  for (const a of arrows) for (const c of a.cells) occ[c] = a.id;
  let left = arrows.slice();
  let rounds = 0;
  let freeAtStart = -1;
  const order = [];
  while (left.length) {
    const free = left.filter((a) => laneBlock(occ, W, H, a.cells[a.cells.length - 1], a.dir) < 0);
    if (freeAtStart < 0) freeAtStart = free.length;
    if (!free.length) return { ok: false, rounds, freeAtStart, left: left.length, order };
    for (const a of free) {
      for (const c of a.cells) occ[c] = -1;
      order.push(a.id);
    }
    const gone = new Set(free);
    left = left.filter((a) => !gone.has(a));
    rounds++;
  }
  return { ok: true, rounds, freeAtStart, left: 0, order };
}

// ---------------------------------------------------------------------------
// Generation

function neighbours(W, H, c) {
  const x = c % W, y = (c - x) / W;
  const out = [];
  for (let d = 0; d < 4; d++) {
    const nx = x + DX[d], ny = y + DY[d];
    if (nx >= 0 && ny >= 0 && nx < W && ny < H) out.push(ny * W + nx);
  }
  return out;
}

// Cover every coloured cell with snakes of one colour.
function cover(W, H, col, rng, spec, extra = {}) {
  const N = W * H;
  const taken = new Uint8Array(N);
  const pref = extra.pref;
  const nb = [];
  for (let c = 0; c < N; c++) nb.push(col[c] ? neighbours(W, H, c).filter((n) => col[n] === col[c]) : []);
  const deg = (c) => {
    let k = 0;
    for (const n of nb[c]) if (!taken[n]) k++;
    return k;
  };
  let open = [];
  const paths = [];
  // Fixed arrows (a pattern's key arrow) are laid first, exactly as drawn.
  for (const f of extra.fixed || []) {
    const cells = f.cells.slice();
    cells.fixedDir = f.dir;
    for (const c of cells) taken[c] = 1;
    paths.push(cells);
  }
  for (let c = 0; c < N; c++) if (col[c] && !taken[c]) open.push(c);
  while (open.length) {
    open = open.filter((c) => !taken[c]);
    if (!open.length) break;
    let best = Infinity, picks = [];
    for (const c of open) {
      const d = deg(c);
      if (d < best) {
        best = d;
        picks = [c];
      } else if (d === best) picks.push(c);
    }
    const start = picks[Math.floor(rng() * picks.length)];
    const span = spec.maxLen - spec.minLen;
    // Now and then a long one that winds through its colour.
    const target = spec.long && rng() < spec.long
      ? Math.round(spec.maxLen * (1.6 + rng() * 0.9))
      : spec.minLen + Math.floor(Math.pow(rng(), 0.8) * (span + 1));
    const path = [start];
    taken[start] = 1;
    const grow = (atEnd) => {
      while (path.length < target) {
        const end = atEnd ? path[path.length - 1] : path[0];
        const prev = path.length > 1 ? (atEnd ? path[path.length - 2] : path[1]) : -1;
        const cand = nb[end].filter((n) => !taken[n]);
        if (!cand.length) return;
        let pick = -1;
        // In a pattern block, run along the direction out of the block.
        if (pref && pref[end] >= 0 && rng() < 0.85) {
          const along = cand.filter((n) => dirBetween(W, end, n) % 2 === pref[end] % 2);
          if (along.length) pick = along[Math.floor(rng() * along.length)];
        }
        if (pick < 0 && prev >= 0) {
          const straight = end + (end - prev);
          if (cand.includes(straight) && rng() < spec.straight) pick = straight;
        }
        if (pick < 0) {
          // Prefer the tightest spot (fewest open neighbours) so nothing is stranded.
          let bd = Infinity, bs = [];
          for (const n of cand) {
            const d = deg(n);
            if (d < bd) {
              bd = d;
              bs = [n];
            } else if (d === bd) bs.push(n);
          }
          pick = bs[Math.floor(rng() * bs.length)];
        }
        taken[pick] = 1;
        if (atEnd) path.push(pick);
        else path.unshift(pick);
      }
    };
    grow(true);
    grow(false);
    paths.push(path);
  }
  // Lone cells join the end of a neighbouring snake where they can.
  const pathAt = new Int32Array(N).fill(-1);
  paths.forEach((p, i) => p.forEach((c) => (pathAt[c] = i)));
  for (let i = 0; i < paths.length; i++) {
    const p = paths[i];
    if (p.length !== 1) continue;
    const c = p[0];
    for (const n of nb[c]) {
      const j = pathAt[n];
      if (j < 0 || j === i || paths[j].length === 0 || paths[j].length > spec.maxLen + 2 || paths[j].fixedDir != null) continue;
      const q = paths[j];
      if (q[q.length - 1] === n) q.push(c);
      else if (q[0] === n) q.unshift(c);
      else continue;
      pathAt[c] = j;
      p.length = 0;
      break;
    }
  }
  return paths.filter((p) => p.length);
}

// Peel: orient each snake as it becomes free, in reverse play order.
function peel(W, H, col, paths, rng, spec, extra = {}) {
  const pref = extra.pref;
  const N = W * H;
  const occ = new Int32Array(N).fill(-1);
  const full = new Int32Array(N).fill(-1);
  let nextId = 0;
  const live = new Map();
  const add = (cells) => {
    const id = nextId++;
    live.set(id, cells);
    for (const c of cells) occ[c] = id;
    return id;
  };
  for (const p of paths) {
    const id = add(p);
    for (const c of p) full[c] = id;
  }
  const done = [];
  const fix = (id, cells, dir) => {
    live.delete(id);
    for (const c of cells) occ[c] = -1;
    done.push({ cells, dir, color: col[cells[0]] });
  };
  // Harder levels lean toward heads that are blocked on the full board.
  const lean = spec.diff === 'hard' ? 0.75 : spec.diff === 'medium' ? 0.55 : 0.3;
  const options = (cells) => {
    if (cells.fixedDir != null) return [{ cells, dir: cells.fixedDir }];
    if (cells.length === 1) return [0, 1, 2, 3].map((d) => ({ cells, dir: d }));
    const fwd = { cells, dir: arrowDir(W, cells) };
    const rev = cells.slice().reverse();
    return [fwd, { cells: rev, dir: arrowDir(W, rev) }];
  };
  const isFree = (o) => !coiled(W, H, o.cells, o.dir) && laneBlock(occ, W, H, o.cells[o.cells.length - 1], o.dir) < 0;

  let guard = 0;
  while (live.size && guard++ < 100000) {
    let moved = false;
    const ids = [...live.keys()];
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    for (const id of ids) {
      const cells = live.get(id);
      if (!cells) continue;
      const free = options(cells).filter(isFree);
      if (!free.length) continue;
      let o = free[Math.floor(rng() * free.length)];
      const out = pref && free.length > 1 && rng() < spec.fan
        ? free.filter((f) => f.dir === pref[f.cells[f.cells.length - 1]])
        : [];
      if (out.length) o = out[Math.floor(rng() * out.length)];
      else if (free.length > 1) {
        const blockedFull = free.filter((f) => laneBlock(full, W, H, f.cells[f.cells.length - 1], f.dir) >= 0);
        const clearFull = free.filter((f) => !blockedFull.includes(f));
        const want = rng() < lean ? blockedFull : clearFull;
        if (want.length) o = want[Math.floor(rng() * want.length)];
      }
      fix(id, o.cells, o.dir);
      moved = true;
    }
    if (moved || !live.size) continue;
    repair();
  }
  return done;

  // Stuck: cut a free piece off some snake. A cell with a clear ray in some
  // direction always exists (the outermost cells), so this always progresses.
  function repair() {
    const cuts = [];
    const pairs = [];
    const singles = [];
    for (const [id, cells] of live) {
      for (let k = 0; k < cells.length; k++) {
        const c = cells[k];
        for (let d = 0; d < 4; d++) {
          if (laneBlock(occ, W, H, c, d) >= 0) continue;
          const back = c - DX[d] - DY[d] * W;
          const bx = (c % W) - DX[d];
          const inGrid = bx >= 0 && bx < W && back >= 0 && back < N;
          if (k > 0 && cells[k - 1] === back) cuts.push({ id, k, d, side: -1 });
          else if (k < cells.length - 1 && cells[k + 1] === back) cuts.push({ id, k, d, side: 1 });
          else if (inGrid && occ[back] >= 0 && col[back] === col[c]) pairs.push({ c, back, d });
          else singles.push({ id, k, d });
        }
      }
    }
    const pick = (list) => list[Math.floor(rng() * list.length)];
    const good = cuts.filter((u) => {
      const cells = live.get(u.id);
      const piece = u.side < 0 ? cells.slice(0, u.k + 1) : cells.slice(u.k).reverse();
      return !coiled(W, H, piece, u.d);
    });
    if (good.length) {
      const u = pick(good);
      const cells = live.get(u.id);
      const piece = u.side < 0 ? cells.slice(0, u.k + 1) : cells.slice(u.k).reverse();
      const rest = u.side < 0 ? cells.slice(u.k + 1) : cells.slice(0, u.k);
      live.delete(u.id);
      const pid = add(piece);
      if (rest.length) add(rest);
      fix(pid, piece, u.d);
      return;
    }
    if (pairs.length) {
      const u = pick(pairs);
      carve([u.back, u.c], u.d);
      return;
    }
    const u = pick(singles);
    carve([live.get(u.id)[u.k]], u.d);
  }

  // Take cells out of whatever snakes hold them and fix them as one arrow.
  function carve(cellsNew, d) {
    const hit = new Set(cellsNew.map((c) => occ[c]));
    for (const id of hit) {
      const cells = live.get(id);
      live.delete(id);
      let run = [];
      for (const c of cells) {
        if (cellsNew.includes(c)) {
          if (run.length) add(run);
          run = [];
        } else run.push(c);
      }
      if (run.length) add(run);
    }
    const id = add(cellsNew);
    fix(id, cellsNew, d);
  }
}

// Join arrows end to end where one's head points straight into the other's
// tail (longer wrapping arrows), and tuck lone cells onto a neighbour's tail,
// keeping only changes that leave the level clearable.
function tidy(W, H, arrows, rng, spec) {
  const N = W * H;
  const ok = (list) => solve(W, H, list).ok && list.every((a) => !coiled(W, H, a.cells, a.dir));
  let list = arrows.map((a, i) => ({ ...a, id: i }));
  const tailAt = () => {
    const m = new Int32Array(N).fill(-1);
    list.forEach((a, i) => (m[a.cells[0]] = i));
    return m;
  };
  for (let pass = 0; pass < 3; pass++) {
    let changed = false;
    const order = list.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const removed = new Set();
    for (const i of order) {
      if (removed.has(i)) continue;
      const a = list[i];
      const head = a.cells[a.cells.length - 1];
      const hx = head % W, hy = (head - hx) / W;
      const nx = hx + DX[a.dir], ny = hy + DY[a.dir];
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const tails = tailAt();
      const j = tails[ny * W + nx];
      if (j < 0 || j === i || removed.has(j)) continue;
      const b = list[j];
      if (b.color !== a.color || a.cells.length + b.cells.length > spec.maxLen + (a.cells.length === 1 ? 2 : 0)) continue;
      // A one-cell arrow can point anywhere; joined, its head must carry on straight.
      if (b.cells.length === 1 && b.dir !== a.dir) continue;
      const joined = { cells: a.cells.concat(b.cells), dir: b.dir, color: a.color, id: b.id };
      const trial = list.map((x, k) => (k === j ? joined : x)).filter((_, k) => k !== i && !removed.has(k));
      if (ok(trial)) {
        list[j] = joined;
        removed.add(i);
        changed = true;
      }
    }
    list = list.filter((_, k) => !removed.has(k)).map((a, k) => ({ ...a, id: k }));
    // Lone cells onto a neighbour's tail.
    const removed2 = new Set();
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a.cells.length !== 1 || removed2.has(i)) continue;
      const tails = tailAt();
      for (const n of neighbours(W, H, a.cells[0])) {
        const j = tails[n];
        if (j < 0 || j === i || removed2.has(j) || list[j].color !== a.color) continue;
        if (list[j].cells.length >= spec.maxLen + 2) continue;
        if (list[j].cells.length === 1 && dirBetween(W, a.cells[0], list[j].cells[0]) !== list[j].dir) continue;
        const grown = { ...list[j], cells: [a.cells[0]].concat(list[j].cells) };
        const trial = list.map((x, k) => (k === j ? grown : x)).filter((_, k) => k !== i && !removed2.has(k));
        if (ok(trial)) {
          list[j] = grown;
          removed2.add(i);
          changed = true;
          break;
        }
      }
    }
    list = list.filter((_, k) => !removed2.has(k)).map((a, k) => ({ ...a, id: k }));
    if (!changed) break;
  }
  return list;
}

export function generate(spec) {
  let col, colors, name, extra = {};
  if (spec.pattern) {
    const P = buildPattern(spec.shape, spec.seed, DIFFS.indexOf(spec.diff));
    ({ col, colors } = P);
    name = 'Pattern';
    extra = { pref: P.pref, fixed: [P.key] };
  } else {
    const pic = PICTURES[spec.pic];
    ({ col, colors } = addTones(rasterize(pic, spec.W, spec.H), spec.W, spec.H, pic.colors, spec));
    name = pic.name;
  }
  for (let attempt = 0; attempt < 6; attempt++) {
    const rng = mulberry32(spec.seed + attempt * 7919);
    const paths = cover(spec.W, spec.H, col, rng, spec, extra);
    const peeled = peel(spec.W, spec.H, col, paths, rng, spec, extra);
    const arrows = tidy(spec.W, spec.H, peeled, rng, spec);
    const res = solve(spec.W, spec.H, arrows);
    if (!res.ok) continue;
    return {
      ...spec,
      name,
      colors,
      grid: col,
      arrows,
      rounds: res.rounds,
      freeAtStart: res.freeAtStart,
    };
  }
  throw new Error('could not build level ' + spec.diff + ' ' + spec.level);
}

export function buildLevel(diff, level) {
  return generate(levelSpec(diff, level));
}

// ---------------------------------------------------------------------------
// More colour: each big colour area is split into wide bands of its own colour
// and a companion colour, so a picture shows four to six colours, not two or
// three. The bands run one of four ways, chosen by the level's seed.

const PARTNER = {
  red: ['orange', 'pink'], pink: ['lilac', 'red'], orange: ['red', 'gold'], gold: ['orange', 'lime'],
  yellow: ['lime', 'orange'], green: ['teal', 'lime'], lime: ['green', 'yellow'], teal: ['sky', 'green'],
  sky: ['blue', 'teal'], blue: ['purple', 'sky'], purple: ['pink', 'blue'], white: ['sky', 'lilac'],
  brown: ['orange', 'tan'], tan: ['gold', 'coral'], grey: ['blue', 'lilac'], coral: ['gold', 'pink'],
  mint: ['teal', 'lime'], lilac: ['pink', 'purple'],
};
const NAME_OF = Object.fromEntries(Object.entries(COLORS).map(([k, v]) => [v, k]));

function partner(hex, used) {
  const list = PARTNER[NAME_OF[hex]] || [];
  for (const n of list) if (!used.includes(COLORS[n])) return COLORS[n];
  return shiftHue(hex, 40);
}

function shiftHue(hex, deg) {
  const v = parseInt(hex.slice(1), 16);
  let r = ((v >> 16) & 255) / 255, g = ((v >> 8) & 255) / 255, b = (v & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  let h = 0, s = 0;
  if (mx !== mn) {
    const d = mx - mn;
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
  }
  h = (h + deg) % 360;
  s = Math.max(s, 0.55);
  const f = (n) => {
    const k = (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return '#' + ((1 << 24) | (f(0) << 16) | (f(8) << 8) | f(4)).toString(16).slice(1);
}

export function addTones(base, W, H, baseColors, spec) {
  const rng = mulberry32((spec.seed ^ 0x5bd1e995) >>> 0);
  const ways = [[0, 1], [1, 0], [0.7, 0.7], [-0.7, 0.7]];
  const [ax, ay] = ways[Math.floor(rng() * ways.length)];
  const bw = Math.max(3, Math.round(Math.max(W, H) / 4.2));
  const phase = rng();
  const colors = baseColors.slice();
  const col = new Uint8Array(base);
  const n = baseColors.length;
  for (let k = 1; k <= n; k++) {
    const cells = [];
    for (let c = 0; c < base.length; c++) if (base[c] === k) cells.push(c);
    if (cells.length < 14) continue;
    const odd = cells.filter((c) => {
      const x = c % W, y = (c - x) / W;
      return Math.floor((x * ax + y * ay) / bw + phase) % 2 !== 0;
    });
    if (odd.length < 5 || cells.length - odd.length < 5) continue;
    colors.push(partner(baseColors[k - 1], colors));
    const idx = colors.length;
    for (const c of odd) col[c] = idx;
  }
  return { col, colors };
}
