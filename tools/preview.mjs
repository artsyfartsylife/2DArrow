// Render levels to PNG (needs @napi-rs/canvas; path passed as argv[2]).
import { createRequire } from 'module';
import { writeFileSync } from 'fs';
import { buildLevel } from '../js/generator.js';
import { Painter, makeTrack } from '../js/render.js';
const require = createRequire(process.argv[2] + '/');
const { createCanvas } = require('@napi-rs/canvas');
const out = process.argv[3];
const items = process.argv.slice(4).map((s) => s.split(':'));
const cols = 4, cw = 300, ch = 420;
const canvas = createCanvas(cw * cols, ch * Math.ceil(items.length / cols));
const ctx = canvas.getContext('2d');
ctx.fillStyle = '#0d1830'; ctx.fillRect(0, 0, canvas.width, canvas.height);
items.forEach(([d, l], i) => {
  const L = buildLevel(d, Number(l));
  const scale = Math.min((cw - 24) / L.W, (ch - 60) / L.H);
  const gx = (i % cols) * cw, gy = Math.floor(i / cols) * ch;
  const cam = { scale, ox: gx + (cw - L.W * scale) / 2, oy: gy + 40 + (ch - 60 - L.H * scale) / 2, w: canvas.width, h: canvas.height, dpr: 1 };
  const arrows = L.arrows.map((a) => ({ ...a, track: makeTrack(L.W, a.cells, a.dir) }));
  const p = new Painter(ctx);
  ctx.save(); ctx.beginPath(); ctx.rect(gx, gy, cw, ch); ctx.clip();
  // Painter clears the whole canvas, so draw without clear:
  p.ctx = { ...ctx };
  const real = ctx;
  const proxy = new Proxy(real, { get(t, k) { if (k === 'clearRect' || k === 'setTransform') return () => {}; const v = t[k]; return typeof v === 'function' ? v.bind(t) : v; }, set(t, k, v) { t[k] = v; return true; } });
  p.ctx = proxy;
  p.draw({ W: L.W, H: L.H, arrows, colors: L.colors, guides: [] }, cam);
  real.restore();
  real.fillStyle = '#fff'; real.font = '16px sans-serif';
  real.fillText(`${d} ${l} ${L.name} ${L.W}x${L.H} n=${L.arrows.length} free=${L.freeAtStart}`, gx + 10, gy + 24);
});
writeFileSync(out, canvas.toBuffer('image/png'));
