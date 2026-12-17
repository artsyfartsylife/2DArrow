// Drawing. Plain 2D canvas: a faint dot grid, then each arrow as a thin line
// through its cells with right-angle bends and a small head. Moving arrows
// (flying off, or bouncing off a blocker) slide along their own path like a
// snake, so the body follows the head round its bends and out of the board.

import { DX, DY } from './generator.js';

export const INK = {
  dot: 'rgba(200, 215, 255, 0.13)',
  red: '#ff4057',
  guideClear: '#5fe39a',
  guideBlocked: '#ffb347',
  hint: '#ffffff',
};

// Track of an arrow in grid units (cell centres at x + 0.5, y + 0.5): from its
// tail through every cell to the head, then straight on along its lane.
export function makeTrack(W, cells, dir) {
  const pts = cells.map((c) => {
    const x = c % W;
    return [x + 0.5, (c - x) / W + 0.5];
  });
  if (pts.length === 1) pts.unshift([pts[0][0] - DX[dir] * 0.42, pts[0][1] - DY[dir] * 0.42]);
  const len = [0];
  for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.abs(pts[i][0] - pts[i - 1][0]) + Math.abs(pts[i][1] - pts[i - 1][1]));
  return { pts, len, body: len[len.length - 1], dir };
}

function pointAt(tr, u) {
  const { pts, len, dir } = tr;
  const n = pts.length;
  if (u >= len[n - 1]) {
    const k = u - len[n - 1];
    return [pts[n - 1][0] + DX[dir] * k, pts[n - 1][1] + DY[dir] * k, dir];
  }
  if (u <= 0) return [pts[0][0], pts[0][1], -1];
  let i = 1;
  while (len[i] < u) i++;
  const t = (u - len[i - 1]) / (len[i] - len[i - 1] || 1);
  const a = pts[i - 1], b = pts[i];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, -1];
}

// Points of the arrow when it has slid `s` cells forward along its track.
export function snakePoints(tr, s) {
  const u0 = s, u1 = s + tr.body;
  const out = [pointAt(tr, u0)];
  for (let i = 0; i < tr.pts.length; i++) {
    if (tr.len[i] > u0 && tr.len[i] < u1) out.push(tr.pts[i]);
  }
  out.push(pointAt(tr, u1));
  return out;
}

export class Painter {
  constructor(ctx) {
    this.ctx = ctx;
  }

  // cam: { scale: px per cell, ox, oy: screen px of grid corner, w, h: screen size, dpr }
  draw(scene, cam) {
    const ctx = this.ctx;
    const { W, H } = scene;
    const k = cam.scale;
    ctx.setTransform(cam.dpr, 0, 0, cam.dpr, 0, 0);
    ctx.clearRect(0, 0, cam.w, cam.h);

    // Dot grid (only the part on screen).
    const x0 = Math.max(0, Math.floor(-cam.ox / k)), x1 = Math.min(W, Math.ceil((cam.w - cam.ox) / k));
    const y0 = Math.max(0, Math.floor(-cam.oy / k)), y1 = Math.min(H, Math.ceil((cam.h - cam.oy) / k));
    const r = Math.max(1, k * 0.07);
    ctx.fillStyle = INK.dot;
    ctx.beginPath();
    for (let y = y0; y < y1; y++) {
      const sy = cam.oy + (y + 0.5) * k - r / 2;
      for (let x = x0; x < x1; x++) ctx.rect(cam.ox + (x + 0.5) * k - r / 2, sy, r, r);
    }
    ctx.fill();

    ctx.lineJoin = 'miter';
    ctx.lineCap = 'round';
    const lw = Math.max(1.8, k * 0.23);

    // Grid tool: faint lines every few cells across the whole screen.
    if (scene.gridA > 0.01) this.gridLines(scene, cam);

    // Faint trails where cleared arrows used to sit.
    if (scene.trails && scene.trails.length) this.trails(scene, cam, lw);

    // Light burst when the picture is cleared.
    if (scene.burst) this.burst(scene, cam);

    // Guide lines under the arrows.
    for (const g of scene.guides) this.guide(g, cam, lw);

    // Still arrows are drawn in one batch per colour (two draw calls each),
    // which keeps pinch and pan smooth on big boards. Arrows that are moving,
    // flashing, tinted or hinted are drawn on their own on top.
    const batches = new Map();
    const special = [];
    const m = k * 0.6;
    for (const a of scene.arrows) {
      if (a.gone && !a.fly) continue;
      if (a.fly || a.bump || a.flash > 0 || a.guideTint || a.pulse > 0) {
        special.push(a);
        continue;
      }
      const tr = a.track;
      if (!tr.box) tr.box = box(tr.pts);
      const b = tr.box;
      if (cam.ox + b[2] * k < -m || cam.ox + b[0] * k > cam.w + m || cam.oy + b[3] * k < -m || cam.oy + b[1] * k > cam.h + m) continue;
      let list = batches.get(a.color);
      if (!list) batches.set(a.color, (list = []));
      list.push(tr);
    }
    const hw = Math.max(lw * 1.5, k * 0.32);
    ctx.lineWidth = lw;
    for (const [col, list] of batches) {
      const color = scene.colors[col - 1] || '#fff';
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.beginPath();
      for (const tr of list) this.body(tr.still || (tr.still = snakePoints(tr, 0)), tr.dir, cam);
      ctx.stroke();
      ctx.beginPath();
      for (const tr of list) this.head(tr.still, tr.dir, cam, hw);
      ctx.fill();
    }

    for (const a of special) {
      let color = scene.colors[a.color - 1] || '#fff';
      let glow = 0;
      if (a.flash > 0) color = mix(color, INK.red, Math.min(1, a.flash / 0.25));
      else if (a.guideTint) color = mix(color, INK.guideBlocked, 0.85);
      if (a.pulse > 0) {
        color = mix(color, INK.hint, a.pulse);
        glow = a.pulse;
      }
      const s = a.fly ? a.fly.s : a.bump ? a.bump.s : 0;
      this.arrow(a.track, s, cam, color, lw, glow);
    }
  }

  // Line from the tail to just behind the head (added to the current path).
  body(pts, d, cam) {
    const ctx = this.ctx;
    const k = cam.scale;
    const n = pts.length;
    const end = pts[n - 1];
    ctx.moveTo(cam.ox + pts[0][0] * k, cam.oy + pts[0][1] * k);
    for (let i = 1; i < n - 1; i++) ctx.lineTo(cam.ox + pts[i][0] * k, cam.oy + pts[i][1] * k);
    ctx.lineTo(cam.ox + (end[0] - DX[d] * 0.1) * k, cam.oy + (end[1] - DY[d] * 0.1) * k);
  }

  // Head: a small triangle whose base sits a little behind the cell centre.
  head(pts, d, cam, hw) {
    const ctx = this.ctx;
    const k = cam.scale;
    const end = pts[pts.length - 1];
    const dx = DX[d], dy = DY[d];
    const tipX = cam.ox + (end[0] + dx * 0.4) * k, tipY = cam.oy + (end[1] + dy * 0.4) * k;
    const bx = cam.ox + (end[0] - dx * 0.1) * k, by = cam.oy + (end[1] - dy * 0.1) * k;
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(bx - dy * hw, by + dx * hw);
    ctx.lineTo(bx + dy * hw, by - dx * hw);
    ctx.closePath();
  }

  arrow(tr, s, cam, color, lw, glow) {
    const ctx = this.ctx;
    const k = cam.scale;
    const pts = snakePoints(tr, s);
    const hw = Math.max(lw * 1.5, k * 0.32);
    if (glow > 0) {
      ctx.shadowColor = 'rgba(255,255,255,' + (0.85 * glow).toFixed(3) + ')';
      ctx.shadowBlur = 12 * glow;
    }
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = lw;
    ctx.beginPath();
    this.body(pts, tr.dir, cam);
    ctx.stroke();
    ctx.beginPath();
    this.head(pts, tr.dir, cam, hw);
    ctx.fill();
    if (glow > 0) {
      ctx.shadowBlur = 0;
      ctx.shadowColor = 'transparent';
    }
  }

  // Lines through every few cells' centres (the lanes arrows travel along),
  // running right across the screen so a head can be followed to the edge.
  gridLines(scene, cam) {
    const ctx = this.ctx;
    const k = cam.scale;
    const step = k * 3 >= 22 ? 3 : k * 6 >= 22 ? 6 : 12;
    const a = scene.gridA;
    ctx.save();
    ctx.lineWidth = Math.max(1, Math.min(2, k * 0.06));
    ctx.strokeStyle = 'rgba(150, 170, 230, ' + (0.42 * a).toFixed(3) + ')';
    ctx.beginPath();
    const ph = scene.gridPhase || 1;
    for (let x = ph % step; x < scene.W; x += step) {
      const sx = Math.round(cam.ox + (x + 0.5) * k) + 0.5;
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, cam.h);
    }
    for (let y = ph % step; y < scene.H; y += step) {
      const sy = Math.round(cam.oy + (y + 0.5) * k) + 0.5;
      ctx.moveTo(0, sy);
      ctx.lineTo(cam.w, sy);
    }
    ctx.stroke();
    ctx.restore();
  }

  // A cleared arrow leaves its path behind as faint tinted dots and a soft
  // line, fading out over a few seconds.
  trails(scene, cam, lw) {
    const ctx = this.ctx;
    const k = cam.scale;
    const r = Math.max(1.2, k * 0.085);
    ctx.save();
    for (const t of scene.trails) {
      const color = scene.colors[t.color - 1] || '#fff';
      const pts = t.track.pts;
      ctx.globalAlpha = 0.13 * t.a;
      ctx.strokeStyle = color;
      ctx.lineWidth = lw * 1.5;
      ctx.beginPath();
      ctx.moveTo(cam.ox + pts[0][0] * k, cam.oy + pts[0][1] * k);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(cam.ox + pts[i][0] * k, cam.oy + pts[i][1] * k);
      ctx.stroke();
      ctx.globalAlpha = 0.6 * t.a;
      ctx.fillStyle = color;
      ctx.beginPath();
      for (const p of pts) {
        const x = cam.ox + p[0] * k, y = cam.oy + p[1] * k;
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    ctx.restore();
  }

  // Cleared picture: a ring of coloured lights runs out from the middle over
  // every cell of the picture, leaving the picture lit up as dots, then fades.
  burst(scene, cam) {
    const ctx = this.ctx;
    const k = cam.scale;
    const B = scene.burst;
    const { W, H, grid } = scene;
    if (!grid) return;
    if (!B.cells) {
      let sx = 0, sy = 0, n = 0;
      for (let c = 0; c < grid.length; c++) if (grid[c]) {
        sx += c % W;
        sy += Math.floor(c / W);
        n++;
      }
      const cx = n ? sx / n : W / 2, cy = n ? sy / n : H / 2;
      const cells = [];
      let far = 1;
      for (let c = 0; c < grid.length; c++) if (grid[c]) {
        const x = c % W, y = (c - x) / W;
        const d = Math.hypot(x - cx, y - cy);
        far = Math.max(far, d);
        cells.push({ x: x + 0.5, y: y + 0.5, d, col: grid[c], tw: (x * 7 + y * 13) % 10 / 10 });
      }
      B.cells = cells;
      B.far = far;
    }
    const t = B.t;
    const front = (B.far + 3) * easeOutQ(Math.min(1, t / B.run));
    const fade = t > B.run + B.hold ? Math.max(0, 1 - (t - B.run - B.hold) / B.fade) : 1;
    if (fade <= 0) return;
    const R = k * 0.36;
    const byCol = new Map();
    for (const c of B.cells) {
      const behind = front - c.d;
      if (behind < 0) continue;
      // Biggest right at the ring, settling to a steady glow behind it.
      const ring = Math.exp(-((behind - 0.8) ** 2) / 1.6);
      const settle = 0.42 + 0.08 * Math.sin((t * 6 + c.tw * 6.28));
      const r = R * Math.max(settle, ring) * Math.min(1, behind / 0.6 + 0.2);
      let list = byCol.get(c.col);
      if (!list) byCol.set(c.col, (list = []));
      list.push(c.x, c.y, r);
    }
    ctx.save();
    for (const [col, list] of byCol) {
      const color = scene.colors[col - 1] || '#fff';
      ctx.fillStyle = color;
      // Soft halo, then the bright dot.
      for (const [mul, alpha] of [[2.1, 0.16], [1, 0.95]]) {
        ctx.globalAlpha = alpha * fade;
        ctx.beginPath();
        for (let i = 0; i < list.length; i += 3) {
          const x = cam.ox + list[i] * k, y = cam.oy + list[i + 1] * k, r = list[i + 2] * mul;
          if (r < 0.3) continue;
          ctx.moveTo(x + r, y);
          ctx.arc(x, y, r, 0, Math.PI * 2);
        }
        ctx.fill();
      }
    }
    ctx.restore();
  }

  guide(g, cam, lw) {
    const ctx = this.ctx;
    const k = cam.scale;
    const x = cam.ox + (g.x0 + 0.5) * k, y = cam.oy + (g.y0 + 0.5) * k;
    const ex = cam.ox + (g.x1 + 0.5) * k, ey = cam.oy + (g.y1 + 0.5) * k;
    ctx.save();
    ctx.strokeStyle = g.blocked ? INK.guideBlocked : INK.guideClear;
    ctx.globalAlpha = 0.9;
    ctx.lineWidth = Math.max(1.2, lw * 0.8);
    ctx.setLineDash([Math.max(3, k * 0.28), Math.max(3, k * 0.22)]);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.restore();
  }
}

const easeOutQ = (t) => 1 - (1 - t) ** 2;

function box(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) {
    x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]);
  }
  return [x0 - 0.5, y0 - 0.5, x1 + 0.5, y1 + 0.5];
}

const cache = new Map();
function rgb(hex) {
  let v = cache.get(hex);
  if (!v) {
    if (hex[0] === '#') {
      const n = parseInt(hex.slice(1), 16);
      v = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    } else v = hex.replace(/[^\d,]/g, '').split(',').map(Number);
    cache.set(hex, v);
  }
  return v;
}
export function mix(a, b, t) {
  const A = rgb(a), B = rgb(b);
  const c = (i) => Math.round(A[i] + (B[i] - A[i]) * t);
  return 'rgb(' + c(0) + ',' + c(1) + ',' + c(2) + ')';
}
