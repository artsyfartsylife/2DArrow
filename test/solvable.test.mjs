// Every level must be clearable by the game's own rules. Builds levels for all
// three difficulties and plays each to the end through the real Board, with an
// independent check of the lane rule, the picture coverage and arrow shapes.
import assert from 'node:assert/strict';
import { buildLevel, coiled } from '../js/generator.js';
import { Board } from '../js/board.js';
import { rasterize, PICTURES } from '../js/pictures.js';
import { mulberry32 } from '../js/rng.js';

const PER = Number(process.env.LEVELS || 120);
const D4 = [[0, -1], [1, 0], [0, 1], [-1, 0]];

// Independent lane walk: is any cell from the head to the edge occupied?
function laneClear(W, H, occ, a) {
  const h = a.cells[a.cells.length - 1];
  let x = h % W, y = Math.floor(h / W);
  const [dx, dy] = D4[a.dir];
  for (;;) {
    x += dx; y += dy;
    if (x < 0 || y < 0 || x >= W || y >= H) return true;
    if (occ[y * W + x] >= 0) return false;
  }
}

let patterns = 0, total = 0, arrows = 0, worstMs = 0, bends = 0, cols = 0, longest = 0, long = 0;
const pics = new Set();
for (const diff of ['easy', 'medium', 'hard']) {
  for (let n = 1; n <= PER; n++) {
    const t0 = performance.now();
    const L = buildLevel(diff, n);
    worstMs = Math.max(worstMs, performance.now() - t0);
    total++;
    if (!L.pattern) pics.add(L.pic);
    cols += L.colors.length;
    for (const a of L.arrows) { longest = Math.max(longest, a.cells.length); if (a.cells.length >= 15) long++; }
    const { W, H } = L;
    // The picture is fully covered, each cell once, each arrow one colour.
    const grid = L.pattern ? L.grid : rasterize(PICTURES[L.pic], W, H);
    if (L.pattern) {
      patterns++;
      const key = L.arrows.filter((a) => a.color === 2);
      assert.equal(key.length, 1, `${diff} ${n}: one key arrow`);
      assert.ok(key[0].cells.length > 2 * W + 6, `${diff} ${n}: key arrow wraps the block`);
    }
    const seen = new Int32Array(W * H).fill(-1);
    for (const [i, a] of L.arrows.entries()) {
      assert.ok(a.cells.length >= 1);
      for (let k = 0; k < a.cells.length; k++) {
        const c = a.cells[k];
        assert.equal(seen[c], -1, `${diff} ${n}: cell used twice`);
        seen[c] = i;
        assert.equal(L.grid[c], a.color, `${diff} ${n}: arrow colour matches its cells`);
        assert.ok(grid[c] !== 0 && (L.pattern || L.grid[c] === grid[c] || L.grid[c] > PICTURES[L.pic].colors.length), `${diff} ${n}: colour is the picture's or its band colour`);
        if (k) {
          const p = a.cells[k - 1];
          assert.equal(Math.abs((c % W) - (p % W)) + Math.abs(Math.floor(c / W) - Math.floor(p / W)), 1, 'cells join up');
          if (k > 1) {
            const q = a.cells[k - 2];
            if (c - p !== p - q) bends++;
          }
        }
      }
      if (a.cells.length >= 2) {
        const h = a.cells[a.cells.length - 1], p = a.cells[a.cells.length - 2];
        const [dx, dy] = D4[a.dir];
        assert.equal(h - p, dy * W + dx, `${diff} ${n}: head points along its last step`);
      }
      assert.ok(!coiled(W, H, a.cells, a.dir), `${diff} ${n}: no arrow points out of its own coil`);
    }
    for (let c = 0; c < W * H; c++) assert.equal(grid[c] > 0, seen[c] >= 0, `${diff} ${n}: picture covered`);
    arrows += L.arrows.length;

    // Play it: random free arrow each turn, through the real Board.
    const b = new Board(L);
    const rng = mulberry32(n * 31 + diff.length);
    let guard = 0;
    while (b.left > 0) {
      assert.ok(guard++ < 5000);
      const live = b.arrows.filter((a) => !a.gone);
      const free = live.filter((a) => laneClear(W, H, b.occ, a));
      assert.ok(free.length > 0, `${diff} ${n}: never stuck`);
      // Board agrees with the independent walk on every arrow.
      for (const a of live) assert.equal(b.isFree(a), free.includes(a));
      // A blocked arrow stays put when tapped.
      const blocked = live.find((a) => !free.includes(a));
      if (blocked) {
        const r = b.tap(blocked.id);
        assert.equal(r.ok, false);
        assert.ok(r.blocker.gap >= 0);
        assert.ok(!blocked.gone);
      }
      const pick = free[Math.floor(rng() * free.length)];
      assert.equal(b.tap(pick.id).ok, true);
    }
  }
}
assert.equal(pics.size, PICTURES.length, 'every picture is used');
console.log(`solvable: ${total} levels, ${arrows} arrows (avg ${(arrows / total).toFixed(0)}), ${bends} bends, slowest build ${worstMs.toFixed(0)} ms, ${pics.size} pictures, avg ${(cols / total).toFixed(1)} colours, ${patterns} pattern levels, ${long} arrows of 15+ cells, longest ${longest}`);
