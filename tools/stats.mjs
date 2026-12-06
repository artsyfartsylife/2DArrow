import { buildLevel, solve } from '../js/generator.js';
const n = Number(process.argv[2] || 10);
for (const d of ['easy', 'medium', 'hard']) {
  let worst = 0, tot = 0, rows = [];
  for (let l = 1; l <= n; l++) {
    const t0 = performance.now();
    const L = buildLevel(d, l);
    const ms = performance.now() - t0;
    worst = Math.max(worst, ms); tot += ms;
    const lens = L.arrows.map((a) => a.cells.length);
    const ones = lens.filter((x) => x === 1).length;
    const cells = L.grid.reduce((s, k) => s + (k ? 1 : 0), 0);
    const covered = lens.reduce((s, x) => s + x, 0);
    rows.push(`${d} ${l} ${L.name} ${L.W}x${L.H} arrows ${L.arrows.length} ones ${ones} avgLen ${(covered / L.arrows.length).toFixed(1)} cover ${covered}/${cells} free ${L.freeAtStart} rounds ${L.rounds} ${ms.toFixed(0)}ms`);
  }
  console.log(rows.join('\n'));
  console.log(d, 'avg', (tot / n).toFixed(0), 'worst', worst.toFixed(0));
}
