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
    for (let y = y0; y < y1; y++) {
      const sy = cam.oy + (y + 0.5) * k - r / 2;
      for (let x = x0; x < x1; x++) ctx.fillRect(cam.ox + (x + 0.5) * k - r / 2, sy, r, r);
    }

    ctx.lineJoin = 'miter';
    ctx.lineCap = 'round';
    const lw = Math.max(1.6, k * 0.19);

    // Guide lines under the arrows.
    for (const g of scene.guides) this.guide(g, cam, lw);

    for (const a of scene.arrows) {
      if (a.gone && !a.fly) continue;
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

  arrow(tr, s, cam, color, lw, glow) {
    const ctx = this.ctx;
    const k = cam.scale;
    const pts = snakePoints(tr, s);
    const n = pts.length;
    const end = pts[n - 1];
    const d = tr.dir;
    const dx = DX[d], dy = DY[d];
    // Head: a small triangle whose base sits a little behind the cell centre.
    const tipX = cam.ox + (end[0] + dx * 0.4) * k, tipY = cam.oy + (end[1] + dy * 0.4) * k;
    const bx = cam.ox + (end[0] - dx * 0.1) * k, by = cam.oy + (end[1] - dy * 0.1) * k;
    const hw = Math.max(lw * 1.6, k * 0.3);
    if (glow > 0) {
      ctx.shadowColor = 'rgba(255,255,255,' + (0.85 * glow).toFixed(3) + ')';
      ctx.shadowBlur = 12 * glow;
    }
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(cam.ox + pts[0][0] * k, cam.oy + pts[0][1] * k);
    for (let i = 1; i < n - 1; i++) ctx.lineTo(cam.ox + pts[i][0] * k, cam.oy + pts[i][1] * k);
    ctx.lineTo(bx, by);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(bx - dy * hw, by + dx * hw);
    ctx.lineTo(bx + dy * hw, by - dx * hw);
    ctx.closePath();
    ctx.fill();
    if (glow > 0) {
      ctx.shadowBlur = 0;
      ctx.shadowColor = 'transparent';
    }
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
