// Draws the app icons (needs @napi-rs/canvas; path in argv[2]).
import { createRequire } from 'module';
import { writeFileSync } from 'fs';
const require = createRequire(process.argv[2] + '/');
const { createCanvas } = require('@napi-rs/canvas');
function icon(size, pad) {
  const c = createCanvas(size, size), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, size);
  g.addColorStop(0, '#13234a'); g.addColorStop(1, '#0a1226');
  x.fillStyle = g; x.fillRect(0, 0, size, size);
  const u = (size * (1 - 2 * pad)) / 8, o = size * pad;
  x.fillStyle = 'rgba(200,215,255,0.16)';
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) x.fillRect(o + (i + 0.5) * u - u * 0.05, o + (j + 0.5) * u - u * 0.05, u * 0.1, u * 0.1);
  const P = (i, j) => [o + (i + 0.5) * u, o + (j + 0.5) * u];
  const arrow = (pts, dir, col) => {
    x.strokeStyle = col; x.fillStyle = col; x.lineWidth = u * 0.24; x.lineJoin = 'miter'; x.lineCap = 'round';
    const [dx, dy] = dir; const e = P(...pts[pts.length - 1]);
    x.beginPath(); x.moveTo(...P(...pts[0])); for (const p of pts.slice(1, -1)) x.lineTo(...P(...p));
    x.lineTo(e[0] - dx * u * 0.1, e[1] - dy * u * 0.1); x.stroke();
    const bx = e[0] - dx * u * 0.1, by = e[1] - dy * u * 0.1, hw = u * 0.36;
    x.beginPath(); x.moveTo(e[0] + dx * u * 0.45, e[1] + dy * u * 0.45); x.lineTo(bx - dy * hw, by + dx * hw); x.lineTo(bx + dy * hw, by - dx * hw); x.fill();
  };
  arrow([[1, 6], [1, 2], [5, 2], [5, 0]], [0, -1], '#ff5c6c');
  arrow([[2, 6], [2, 4], [6, 4], [6, 1]], [0, -1], '#ffd166');
  arrow([[0, 7], [3, 7], [3, 5], [7, 5]], [1, 0], '#5fd38d');
  arrow([[7, 7], [5, 7], [5, 6]], [0, -1], '#63b3ff');
  return c.toBuffer('image/png');
}
const out = process.argv[3];
writeFileSync(out + '/icon-192.png', icon(192, 0.1));
writeFileSync(out + '/icon-512.png', icon(512, 0.1));
writeFileSync(out + '/icon-maskable-512.png', icon(512, 0.2));
writeFileSync(out + '/apple-touch-icon.png', icon(180, 0.1));
