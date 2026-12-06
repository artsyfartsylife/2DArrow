// The board's rules, apart from any drawing, so tests can play it directly.
// An arrow leaves when every cell from its head to the edge, straight ahead,
// is empty. Otherwise it is blocked by the first arrow in that lane.

import { DX, DY, laneBlock } from './generator.js';

export class Board {
  constructor(level) {
    this.W = level.W;
    this.H = level.H;
    this.arrows = level.arrows.map((a, i) => ({ id: i, color: a.color, cells: a.cells, dir: a.dir, gone: false }));
    this.occ = new Int32Array(this.W * this.H).fill(-1);
    for (const a of this.arrows) for (const c of a.cells) this.occ[c] = a.id;
    this.left = this.arrows.length;
  }

  head(a) {
    return a.cells[a.cells.length - 1];
  }

  // { cell, id, gap } of the first arrow in the lane, or null when clear.
  blocker(a) {
    const head = this.head(a);
    const cell = laneBlock(this.occ, this.W, this.H, head, a.dir);
    if (cell < 0) return null;
    const hx = head % this.W, hy = (head - hx) / this.W;
    const bx = cell % this.W, by = (cell - bx) / this.W;
    return { cell, id: this.occ[cell], gap: Math.abs(bx - hx) + Math.abs(by - hy) - 1 };
  }

  isFree(a) {
    return !a.gone && !this.blocker(a);
  }

  free() {
    return this.arrows.filter((a) => this.isFree(a));
  }

  remove(a) {
    if (a.gone) return;
    a.gone = true;
    for (const c of a.cells) if (this.occ[c] === a.id) this.occ[c] = -1;
    this.left--;
  }

  // Tap an arrow: it leaves if its lane is clear. Returns null for a gone
  // arrow, { ok: true } when it left, or { ok: false, blocker } when blocked.
  tap(id) {
    const a = this.arrows[id];
    if (!a || a.gone) return null;
    const b = this.blocker(a);
    if (b) return { ok: false, blocker: b };
    this.remove(a);
    return { ok: true };
  }

  // Where a guide line from this arrow's head ends: the cell before the
  // blocker, or just past the edge of the grid.
  guide(a) {
    const head = this.head(a);
    const hx = head % this.W, hy = (head - hx) / this.W;
    const b = this.blocker(a);
    if (b) {
      const bx = b.cell % this.W, by = (b.cell - bx) / this.W;
      return { x0: hx, y0: hy, x1: bx - DX[a.dir] * 0.5, y1: by - DY[a.dir] * 0.5, blocked: true, blockerId: b.id };
    }
    let x = hx, y = hy;
    while (x >= 0 && y >= 0 && x < this.W && y < this.H) {
      x += DX[a.dir];
      y += DY[a.dir];
    }
    return { x0: hx, y0: hy, x1: x, y1: y, blocked: false, blockerId: -1 };
  }
}
