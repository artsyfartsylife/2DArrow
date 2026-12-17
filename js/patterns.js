// Pattern levels: instead of a picture, a dense block of arrows that fan out
// towards the block's edges, wrapped in one long "key" arrow in a bright colour
// that has to go first. Optional twin blocks above, either side of a channel
// that the key arrow's head runs up.
//
// Returns the colour grid, colours, the key arrow's fixed path, and for every
// block cell the direction that points out of its block (used to lay arrows
// along that direction and point them outward).

import { COLORS as C } from './pictures.js';
import { mulberry32 } from './rng.js';

const SETS = [
  { main: C.white, top: C.sky, key: C.purple },
  { main: C.sky, top: C.mint, key: C.pink },
  { main: C.mint, top: C.gold, key: C.purple },
  { main: C.gold, top: C.white, key: C.blue },
  { main: C.white, top: C.gold, key: C.red },
  { main: C.lilac, top: C.sky, key: C.orange },
  { main: C.teal, top: C.white, key: C.coral },
];

// The ways a pattern can be laid out. Consecutive pattern levels walk this
// list, so the same layout never comes twice in a row.
//   twin: two smaller blocks beside the key arrow's head
//   turn: 0 as built (head up), 'flip' (head down), 'cw'/'ccw' (head right/left)
export const VARIANTS = [
  { twin: false, turn: 0 },
  { twin: true, turn: 0 },
  { twin: false, turn: 'cw' },
  { twin: true, turn: 'flip' },
  { twin: false, turn: 'ccw' },
  { twin: false, turn: 'flip' },
];

// Sizes for pattern number k (0, 1, 2 ...): the frame it is built in and the
// final board after turning. Boards stay taller than wide for a phone.
export function patternSize(base, k, seed) {
  const v = VARIANTS[k % VARIANTS.length];
  const rng = mulberry32((seed ^ 0x2545f491) >>> 0);
  // Twin blocks need room, so a twin pattern is at least 16 wide.
  const W = Math.max(v.twin ? 16 : 13, Math.min(26, Math.round(base * (0.84 + rng() * 0.12))));
  const twin = v.twin;
  const H = Math.min(37, Math.round(W * (twin ? 1.42 : 1.2)));
  const side = v.turn === 'cw' || v.turn === 'ccw';
  // A sideways pattern is built wide and turned upright.
  return { W, H, twin, turn: v.turn, fw: side ? H : W, fh: side ? W : H, set: k, mirror: rng() < 0.5 };
}

export function buildPattern(P, seed, diffIdx = 0) {
  const B = buildFrame(P.fw, P.fh, P.twin, SETS[(P.set * 3 + diffIdx * 2) % SETS.length]);
  return turn(B, P.fw, P.fh, P.turn, P.mirror);
}

// Move every cell and direction of a built frame: mirror left-right, then
// flip upside down or turn a quarter either way.
function turn(B, fw, fh, how, mirror) {
  const side = how === 'cw' || how === 'ccw';
  const W = side ? fh : fw, H = side ? fw : fh;
  const map = (c) => {
    let x = c % fw, y = Math.floor(c / fw);
    if (mirror) x = fw - 1 - x;
    if (how === 'flip') y = fh - 1 - y;
    else if (how === 'cw') [x, y] = [fh - 1 - y, x];
    else if (how === 'ccw') [x, y] = [y, fw - 1 - x];
    return y * W + x;
  };
  const md = (d) => {
    if (d < 0) return d;
    if (mirror && d % 2 === 1) d = 4 - d;
    if (how === 'flip' && d % 2 === 0) d = 2 - d;
    else if (how === 'cw') d = (d + 1) % 4;
    else if (how === 'ccw') d = (d + 3) % 4;
    return d;
  };
  const col = new Uint8Array(W * H);
  const pref = new Int8Array(W * H).fill(-1);
  for (let c = 0; c < fw * fh; c++) {
    const m = map(c);
    col[m] = B.col[c];
    pref[m] = md(B.pref[c]);
  }
  return { W, H, col, colors: B.colors, pref, key: { cells: B.key.cells.map(map), dir: md(B.key.dir) } };
}

function buildFrame(W, H, twin, set) {
  const colors = [set.main, set.key, set.top];
  const col = new Uint8Array(W * H);
  const pref = new Int8Array(W * H).fill(-1);
  const at = (x, y) => y * W + x;
  const mid = Math.floor(W / 2);

  // Block: fill and give each cell the direction of its nearest block edge
  // (up 0, right 1, down 2, left 3), ties broken by the block's shape.
  const block = (x0, y0, x1, y1, k, skipSide = -1) => {
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        col[at(x, y)] = k;
        const d = [y - y0, x1 - x, y1 - y, x - x0];
        if (skipSide >= 0) d[skipSide] = Infinity;
        let best = 0;
        for (let i = 1; i < 4; i++) if (d[i] < d[best]) best = i;
        pref[at(x, y)] = best;
      }
    }
  };

  // Ring for the key arrow: rows ry0..H-2, columns 1..W-2.
  const ry0 = twin ? Math.round(H * 0.42) : 3;
  block(3, ry0 + 2, W - 4, H - 4, 1);
  if (twin) {
    const tb1 = ry0 - 2;
    block(1, 1, mid - 2, tb1, 3, 1);
    block(mid + 2, 1, W - 2, tb1, 3, 3);
  }
  const path = [];
  for (let x = mid - 1; x >= 1; x--) path.push(at(x, ry0));
  for (let y = ry0 + 1; y <= H - 2; y++) path.push(at(1, y));
  for (let x = 2; x <= W - 2; x++) path.push(at(x, H - 2));
  for (let y = H - 3; y >= ry0; y--) path.push(at(W - 2, y));
  for (let x = W - 3; x >= mid; x--) path.push(at(x, ry0));
  const headRow = twin ? Math.max(2, Math.round(ry0 * 0.3)) : 1;
  for (let y = ry0 - 1; y >= headRow; y--) path.push(at(mid, y));
  for (const c of path) col[c] = 2;
  return { col, colors, pref, key: { cells: path, dir: 0 } };
}
