import { PICTURES, rasterize } from '../js/pictures.js';
const W = Number(process.argv[2] || 22);
const only = process.argv[3];
for (const p of PICTURES) {
  if (only && !p.name.toLowerCase().includes(only)) continue;
  const a = p.a || 1, H = Math.max(6, Math.round(W / a));
  const g = rasterize(p, W, H);
  console.log(p.name, W + 'x' + H);
  for (let y = 0; y < H; y++) console.log([...g.slice(y * W, y * W + W)].map((k) => ' #o+'[k]).join(''));
}
