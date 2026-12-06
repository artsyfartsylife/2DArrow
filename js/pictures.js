// The pictures the arrows build. Each is drawn in a 100 x 100 box (x right,
// y down) from simple shapes, painted in order, so later shapes cover earlier
// ones. Colour 0 rubs out (holes, eyes, gaps). `a` is width / height.
// Rasterized at any grid size by rasterize().

const C = {
  red: '#ff5c6c', pink: '#ff8fb3', orange: '#ff9f43', gold: '#ffd166', yellow: '#ffe66d',
  green: '#5fd38d', lime: '#b8e986', teal: '#4fd1c5', sky: '#63b3ff', blue: '#5b8cff',
  purple: '#b388ff', white: '#e8eef7', brown: '#c08457', tan: '#e0b07a', grey: '#9aa8bd',
  coral: '#ff7f6b', mint: '#8ff0c8', lilac: '#d5b8ff',
};
export const COLORS = C;

// Shape helpers --------------------------------------------------------------
const circ = (k, cx, cy, r) => ['c', k, cx, cy, r];
const ell = (k, cx, cy, rx, ry, rot = 0) => ['e', k, cx, cy, rx, ry, (rot * Math.PI) / 180];
const rect = (k, x0, y0, x1, y1) => ['r', k, x0, y0, x1, y1];
const poly = (k, pts) => ['p', k, pts];
const line = (k, x0, y0, x1, y1, w) => ['l', k, x0, y0, x1, y1, w];
function star(k, cx, cy, R, r, n = 5, rot = -90) {
  const pts = [];
  for (let i = 0; i < n * 2; i++) {
    const a = ((rot + (i * 180) / n) * Math.PI) / 180;
    const rr = i % 2 ? r : R;
    pts.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a)]);
  }
  return poly(k, pts);
}
// Pie / arc wedge from angle a0 to a1 (degrees, 0 = right, 90 = down).
function wedge(k, cx, cy, r, a0, a1) {
  const pts = [[cx, cy]];
  for (let i = 0; i <= 24; i++) {
    const a = ((a0 + ((a1 - a0) * i) / 24) * Math.PI) / 180;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return poly(k, pts);
}
function heartPts(cx, cy, s) {
  const pts = [];
  for (let i = 0; i < 48; i++) {
    const t = (i / 48) * Math.PI * 2;
    const x = 16 * Math.sin(t) ** 3;
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    pts.push([cx + (x * s) / 17, cy - (y * s) / 17]);
  }
  return pts;
}

// Pictures -------------------------------------------------------------------
export const PICTURES = [
  {
    name: 'Watermelon', colors: [C.green, C.red, C.gold],
    shapes: [wedge(1, 50, 26, 48, 0, 180), wedge(2, 50, 26, 39, 0, 180),
      ell(3, 36, 38, 2.2, 3.4, -30), ell(3, 50, 46, 2.2, 3.4), ell(3, 64, 38, 2.2, 3.4, 30),
      ell(3, 43, 56, 2.2, 3.4, -15), ell(3, 57, 56, 2.2, 3.4, 15), ell(3, 26, 31, 2, 3.2, -50), ell(3, 74, 31, 2, 3.2, 50)],
  },
  {
    name: 'Heart', colors: [C.red, C.pink],
    shapes: [poly(1, heartPts(50, 50, 46)), ell(2, 30, 30, 9, 6, -40)],
  },
  {
    name: 'Apple', colors: [C.red, C.green, C.brown],
    shapes: [circ(1, 36, 58, 30), circ(1, 64, 58, 30), circ(1, 50, 72, 24), circ(0, 50, 28, 7),
      rect(3, 47, 10, 53, 32), ell(2, 66, 18, 14, 7, -25)],
  },
  {
    name: 'Cherries', colors: [C.red, C.green, C.lime],
    shapes: [circ(1, 28, 72, 20), circ(1, 70, 76, 20), line(2, 28, 54, 54, 12, 5), line(2, 70, 58, 54, 12, 5),
      ell(3, 70, 14, 18, 8, -15)],
  },
  {
    name: 'Star', colors: [C.gold, C.orange],
    shapes: [star(1, 50, 54, 50, 21), star(2, 50, 54, 24, 10)],
  },
  {
    name: 'Fish', colors: [C.sky, C.blue, C.gold],
    shapes: [ell(1, 44, 50, 34, 26), poly(2, [[70, 50], [98, 22], [98, 78]]), circ(0, 26, 44, 6), circ(3, 26, 44, 3.5),
      poly(2, [[36, 26], [56, 26], [46, 6]]), line(2, 50, 34, 50, 66, 4)],
  },
  {
    name: 'Mushroom', colors: [C.red, C.white, C.tan],
    shapes: [ell(1, 50, 46, 48, 38), rect(0, 0, 46, 100, 100), rect(3, 34, 46, 66, 94), ell(3, 50, 94, 18, 6),
      circ(2, 30, 30, 8), circ(2, 56, 20, 7), circ(2, 74, 36, 7), circ(2, 46, 38, 5)],
  },
  {
    name: 'Pine tree', colors: [C.green, C.lime, C.brown],
    shapes: [poly(1, [[50, 2], [80, 34], [20, 34]]), poly(2, [[50, 18], [88, 58], [12, 58]]), poly(1, [[50, 38], [98, 84], [2, 84]]),
      rect(3, 42, 84, 58, 100)],
  },
  {
    name: 'House', colors: [C.coral, C.tan, C.gold],
    shapes: [poly(1, [[50, 4], [98, 46], [2, 46]]), rect(2, 12, 46, 88, 98), rect(0, 42, 64, 58, 98), rect(3, 20, 56, 34, 70), rect(3, 66, 56, 80, 70)],
  },
  {
    name: 'Sun', colors: [C.gold, C.orange],
    shapes: [...Array.from({ length: 8 }, (_, i) => {
      const a = (i * Math.PI) / 4;
      return line(2, 50 + 30 * Math.cos(a), 50 + 30 * Math.sin(a), 50 + 47 * Math.cos(a), 50 + 47 * Math.sin(a), 8);
    }), circ(1, 50, 50, 26)],
  },
  {
    name: 'Moon and star', colors: [C.yellow, C.sky],
    shapes: [circ(1, 42, 52, 40), circ(0, 62, 40, 34), star(2, 76, 70, 18, 7)],
  },
  {
    name: 'Flower', colors: [C.pink, C.gold, C.green],
    shapes: [rect(3, 46, 50, 54, 100), ell(3, 66, 80, 14, 6, -30), ...Array.from({ length: 6 }, (_, i) => {
      const a = (i * Math.PI) / 3;
      return circ(1, 50 + 22 * Math.cos(a), 34 + 22 * Math.sin(a), 15);
    }), circ(2, 50, 34, 13)],
  },
  {
    name: 'Leaf', colors: [C.green, C.lime],
    shapes: [ell(1, 50, 50, 46, 26, -40), line(2, 18, 84, 78, 20, 4), line(2, 50, 52, 36, 30, 3), line(2, 50, 52, 70, 66, 3)],
  },
  {
    name: 'Rocket', colors: [C.white, C.red, C.sky],
    shapes: [poly(2, [[22, 64], [8, 96], [36, 84]]), poly(2, [[78, 64], [92, 96], [64, 84]]), ell(1, 50, 50, 22, 46),
      rect(0, 0, 88, 100, 100), poly(2, [[34, 18], [66, 18], [50, 2]]), circ(3, 50, 44, 9), rect(2, 40, 88, 60, 98)],
  },
  {
    name: 'Sailboat', colors: [C.white, C.coral, C.sky],
    shapes: [poly(1, [[48, 4], [48, 64], [12, 64]]), poly(2, [[54, 14], [54, 64], [84, 64]]), poly(3, [[4, 70], [96, 70], [80, 92], [20, 92]])],
  },
  {
    name: 'Cupcake', colors: [C.pink, C.tan, C.red],
    shapes: [poly(2, [[16, 56], [84, 56], [72, 98], [28, 98]]), circ(1, 30, 50, 18), circ(1, 50, 40, 22), circ(1, 70, 50, 18),
      rect(1, 14, 50, 86, 58), circ(3, 50, 14, 8)],
  },
  {
    name: 'Ice cream', colors: [C.mint, C.tan, C.pink],
    shapes: [poly(2, [[20, 52], [80, 52], [50, 100]]), circ(1, 50, 46, 26), circ(3, 50, 22, 20)],
  },
  {
    name: 'Balloon', colors: [C.red, C.white],
    shapes: [ell(1, 50, 36, 36, 34), poly(1, [[44, 70], [56, 70], [50, 76]]), line(2, 50, 76, 44, 88, 2.5), line(2, 44, 88, 54, 100, 2.5), ell(2, 36, 22, 6, 10, 30)],
  },
  {
    name: 'Umbrella', colors: [C.purple, C.lilac, C.tan],
    shapes: [wedge(1, 50, 50, 46, 180, 360), circ(0, 20, 52, 10), circ(0, 50, 52, 10), circ(0, 80, 52, 10),
      wedge(2, 50, 50, 46, 240, 300), line(3, 50, 46, 50, 86, 5), line(3, 50, 86, 62, 92, 5), line(3, 62, 92, 66, 82, 5)],
  },
  {
    name: 'Cactus', colors: [C.green, C.coral, C.pink],
    shapes: [line(1, 50, 10, 50, 74, 18), line(1, 22, 30, 22, 52, 12), line(1, 22, 52, 46, 52, 12), line(1, 78, 22, 78, 46, 12), line(1, 78, 46, 54, 46, 12),
      poly(2, [[26, 70], [74, 70], [66, 100], [34, 100]]), circ(3, 50, 6, 6)],
  },
  {
    name: 'Pear', colors: [C.lime, C.brown, C.green],
    shapes: [circ(1, 50, 70, 30), circ(1, 50, 38, 18), poly(1, [[32, 44], [68, 44], [78, 66], [22, 66]]), rect(2, 48, 4, 53, 22), ell(3, 64, 14, 12, 6, -25)],
  },
  {
    name: 'Strawberry', colors: [C.red, C.green, C.gold],
    shapes: [poly(1, [[8, 30], [92, 30], [86, 56], [50, 98], [14, 56]]), circ(1, 28, 34, 22), circ(1, 72, 34, 22),
      poly(2, [[20, 14], [50, 30], [80, 14], [64, 26], [50, 6], [36, 26]]),
      ...[[30, 44], [50, 40], [70, 44], [40, 60], [60, 60], [50, 76], [24, 56], [76, 56]].map(([x, y]) => ell(3, x, y, 2.5, 3.5))],
  },
  {
    name: 'Lemon', colors: [C.yellow, C.green],
    shapes: [ell(1, 50, 54, 40, 30), poly(1, [[8, 54], [14, 42], [14, 66]]), poly(1, [[92, 54], [86, 42], [86, 66]]), ell(2, 62, 16, 16, 7, -20)],
  },
  {
    name: 'Pineapple', colors: [C.gold, C.green, C.orange],
    shapes: [ell(1, 50, 66, 32, 32), poly(2, [[50, 0], [62, 34], [38, 34]]), poly(2, [[26, 8], [50, 36], [36, 38]]), poly(2, [[74, 8], [64, 38], [50, 36]]),
      line(3, 28, 52, 60, 92, 3), line(3, 44, 40, 76, 80, 3), line(3, 72, 52, 40, 92, 3), line(3, 56, 40, 24, 80, 3)],
  },
  {
    name: 'Turtle', colors: [C.green, C.lime, C.teal],
    shapes: [circ(2, 88, 58, 10), ell(2, 26, 82, 9, 7), ell(2, 66, 82, 9, 7), poly(2, [[10, 64], [2, 74], [16, 70]]),
      wedge(1, 46, 70, 40, 180, 360), rect(1, 6, 64, 86, 72), circ(3, 46, 50, 8), circ(3, 26, 58, 6), circ(3, 66, 58, 6)],
  },
  {
    name: 'Snail', colors: [C.orange, C.lilac, C.tan],
    shapes: [poly(3, [[4, 92], [96, 92], [96, 84], [86, 60], [80, 60], [76, 84], [4, 84]]), line(3, 86, 62, 82, 40, 3), line(3, 92, 62, 96, 42, 3),
      circ(1, 44, 50, 36), circ(2, 46, 50, 26), circ(1, 48, 50, 16), circ(2, 50, 50, 7)],
  },
  {
    name: 'Duck', colors: [C.yellow, C.orange, C.sky],
    shapes: [rect(3, 0, 80, 100, 100), ell(1, 46, 66, 36, 22), circ(1, 66, 32, 18), poly(2, [[80, 30], [98, 36], [80, 42]]), circ(0, 68, 26, 4),
      poly(1, [[10, 50], [2, 40], [20, 54]]), ell(2, 40, 64, 16, 8, 15), rect(0, 0, 92, 100, 100)],
  },
  {
    name: 'Whale', colors: [C.blue, C.sky, C.white],
    shapes: [ell(1, 46, 62, 40, 28), poly(1, [[78, 56], [98, 36], [98, 70]]), rect(2, 10, 70, 80, 84), ell(2, 46, 76, 34, 12), rect(1, 6, 50, 84, 66),
      circ(0, 24, 56, 4), line(3, 40, 30, 40, 14, 4), line(3, 40, 16, 30, 6, 4), line(3, 40, 16, 50, 6, 4)],
  },
  {
    name: 'Crown', colors: [C.gold, C.red, C.sky],
    shapes: [poly(1, [[6, 84], [6, 24], [28, 50], [50, 14], [72, 50], [94, 24], [94, 84]]), rect(1, 6, 80, 94, 94),
      circ(2, 50, 66, 8), circ(3, 26, 70, 6), circ(3, 74, 70, 6), circ(2, 6, 22, 5), circ(2, 50, 12, 5), circ(2, 94, 22, 5)],
  },
  {
    name: 'Diamond', colors: [C.sky, C.white, C.blue],
    shapes: [poly(1, [[20, 10], [80, 10], [98, 36], [50, 96], [2, 36]]), poly(2, [[30, 10], [50, 36], [70, 10]]), poly(3, [[2, 36], [98, 36], [90, 44], [10, 44]]),
      poly(2, [[50, 44], [36, 44], [50, 90]])],
  },
  {
    name: 'Key', colors: [C.gold, C.orange],
    shapes: [circ(1, 22, 50, 20), circ(0, 22, 50, 8), rect(1, 38, 44, 96, 56), rect(1, 74, 56, 82, 72), rect(1, 88, 56, 96, 68), circ(2, 22, 50, 4)],
  },
  {
    name: 'Bell', colors: [C.gold, C.orange, C.red],
    shapes: [circ(1, 50, 34, 26), poly(1, [[24, 34], [76, 34], [86, 78], [14, 78]]), rect(2, 6, 74, 94, 84), circ(3, 50, 90, 8), circ(2, 50, 6, 5)],
  },
  {
    name: 'Coffee mug', colors: [C.white, C.brown, C.grey],
    shapes: [line(3, 30, 4, 30, 24, 4), line(3, 46, 0, 46, 22, 4), line(3, 62, 4, 62, 24, 4), circ(1, 78, 62, 18), circ(0, 78, 62, 9),
      rect(1, 14, 32, 76, 96), rect(2, 20, 36, 70, 44)],
  },
  {
    name: 'Ghost', colors: [C.white, C.lilac],
    shapes: [circ(1, 50, 40, 38), rect(1, 12, 40, 88, 88), circ(1, 22, 88, 10), circ(1, 50, 88, 10), circ(1, 78, 88, 10),
      circ(0, 36, 90, 8), circ(0, 64, 90, 8), ell(0, 36, 38, 6, 9), ell(0, 62, 38, 6, 9), ell(2, 49, 62, 8, 6)],
  },
  {
    name: 'Pumpkin', colors: [C.orange, C.coral, C.green],
    shapes: [ell(2, 24, 58, 22, 36), ell(2, 76, 58, 22, 36), ell(1, 38, 58, 20, 38), ell(1, 62, 58, 20, 38), ell(2, 50, 58, 12, 38),
      rect(3, 45, 4, 55, 24), ell(3, 64, 14, 12, 6, -20)],
  },
  {
    name: 'Snowman', colors: [C.white, C.grey, C.orange],
    shapes: [circ(1, 50, 74, 25), circ(1, 50, 38, 18), rect(2, 34, 2, 66, 22), rect(2, 26, 20, 74, 26), poly(3, [[50, 36], [66, 40], [50, 44]]),
      circ(0, 44, 32, 3), circ(0, 56, 32, 3), circ(2, 50, 64, 3), circ(2, 50, 78, 3)],
  },
  {
    name: 'Gift', colors: [C.red, C.gold, C.pink],
    shapes: [rect(1, 8, 36, 92, 96), rect(3, 4, 28, 96, 40), rect(2, 44, 28, 56, 96), ell(2, 36, 18, 14, 9, 20), ell(2, 64, 18, 14, 9, -20), circ(3, 50, 22, 6)],
  },
  {
    name: 'Rainbow', colors: [C.red, C.gold, C.sky],
    shapes: [circ(1, 50, 80, 48), circ(2, 50, 80, 37), circ(3, 50, 80, 26), circ(0, 50, 80, 15), rect(0, 0, 80, 100, 100)],
  },
  {
    name: 'Storm cloud', colors: [C.grey, C.yellow, C.white],
    shapes: [circ(1, 32, 40, 20), circ(1, 56, 30, 24), circ(1, 76, 44, 18), rect(1, 14, 42, 90, 60), circ(3, 50, 30, 8),
      poly(2, [[48, 54], [68, 54], [56, 72], [70, 72], [38, 100], [48, 78], [36, 78]])],
  },
  {
    name: 'Anchor', colors: [C.sky, C.white],
    shapes: [circ(1, 50, 52, 42), circ(0, 50, 52, 32), rect(0, 0, 0, 100, 56), poly(1, [[2, 58], [20, 58], [10, 44]]), poly(1, [[80, 58], [98, 58], [90, 44]]),
      circ(1, 50, 12, 10), circ(0, 50, 12, 4), rect(1, 45, 20, 55, 92), rect(1, 26, 30, 74, 38), circ(2, 50, 34, 4)],
  },
  {
    name: 'Ringed planet', colors: [C.purple, C.gold, C.pink],
    shapes: [ell(2, 50, 50, 48, 14, -15), ell(0, 50, 50, 38, 7, -15), circ(1, 50, 50, 28), ell(3, 42, 40, 10, 5, -15),
      poly(2, [[22, 66], [80, 50], [92, 46], [96, 52], [70, 64], [30, 70]])],
  },
  {
    name: 'Hot air balloon', colors: [C.coral, C.gold, C.tan],
    shapes: [circ(1, 50, 38, 36), poly(1, [[18, 52], [82, 52], [60, 80], [40, 80]]), ell(2, 50, 46, 14, 36), line(3, 40, 80, 40, 88, 2.5), line(3, 60, 80, 60, 88, 2.5),
      rect(3, 36, 88, 64, 100)],
  },
  {
    name: 'Lighthouse', colors: [C.white, C.red, C.gold],
    shapes: [poly(1, [[34, 24], [66, 24], [78, 96], [22, 96]]), poly(2, [[32, 38], [68, 38], [70, 50], [30, 50]]), poly(2, [[28, 64], [72, 64], [74, 76], [26, 76]]),
      rect(3, 36, 8, 64, 22), poly(2, [[32, 8], [68, 8], [50, 0]]), rect(2, 28, 22, 72, 26)],
  },
  {
    name: 'Mountains', colors: [C.blue, C.white, C.gold],
    shapes: [circ(3, 82, 22, 12), poly(1, [[0, 100], [36, 24], [72, 100]]), poly(1, [[40, 100], [72, 40], [100, 100]]),
      poly(2, [[26, 45], [36, 24], [46, 45], [40, 41], [33, 47]]), poly(2, [[64, 55], [72, 40], [80, 55], [74, 52], [69, 57]])],
  },
  {
    name: 'Donut', colors: [C.tan, C.pink, C.white],
    shapes: [circ(1, 50, 52, 46), circ(2, 50, 48, 40), circ(1, 50, 52, 16), circ(0, 50, 52, 12),
      ...[[30, 30], [62, 22], [76, 44], [26, 58], [70, 66], [44, 76]].map(([x, y], i) => line(3, x, y, x + (i % 2 ? 5 : -5), y + 4, 2.5))],
  },
  {
    name: 'Pizza slice', colors: [C.gold, C.tan, C.red],
    shapes: [poly(1, [[8, 14], [92, 14], [50, 98]]), rect(2, 4, 4, 96, 18), circ(3, 38, 32, 9), circ(3, 64, 36, 8), circ(3, 50, 60, 8)],
  },
  {
    name: 'Carrot', colors: [C.orange, C.green],
    shapes: [poly(1, [[18, 32], [82, 32], [52, 100], [48, 100]]), poly(2, [[50, 32], [30, 0], [44, 4]]), poly(2, [[50, 32], [50, 0], [62, 6]]), poly(2, [[50, 32], [76, 2], [80, 12]])],
  },
  {
    name: 'Grapes', colors: [C.purple, C.green, C.lilac],
    shapes: [...[[30, 34], [50, 34], [70, 34], [40, 52], [60, 52], [30, 52], [70, 52], [50, 70], [40, 86], [60, 70], [50, 100 - 14]].map(([x, y]) => circ(1, x, y, 11)),
      rect(2, 48, 4, 54, 24), ell(2, 68, 12, 14, 7, -20), circ(3, 44, 30, 3), circ(3, 34, 48, 3)],
  },
  {
    name: 'Avocado', colors: [C.green, C.lime, C.brown],
    shapes: [circ(1, 50, 66, 32), circ(1, 50, 36, 22), poly(1, [[28, 40], [72, 40], [82, 64], [18, 64]]),
      circ(2, 50, 66, 25), circ(2, 50, 38, 15), poly(2, [[35, 42], [65, 42], [74, 64], [26, 64]]), circ(3, 50, 66, 13)],
  },
  {
    name: 'Owl', colors: [C.tan, C.white, C.orange],
    shapes: [poly(1, [[10, 4], [30, 20], [70, 20], [90, 4], [90, 70], [10, 70]]), ell(1, 50, 66, 40, 32), circ(2, 32, 36, 14), circ(2, 68, 36, 14),
      circ(0, 32, 36, 5), circ(0, 68, 36, 5), poly(3, [[44, 48], [56, 48], [50, 58]]), poly(3, [[30, 96], [40, 88], [44, 96]]), poly(3, [[56, 96], [60, 88], [70, 96]])],
  },
  {
    name: 'Cat', colors: [C.orange, C.pink, C.white],
    shapes: [poly(1, [[8, 2], [40, 30], [10, 46]]), poly(1, [[92, 2], [60, 30], [90, 46]]), ell(1, 50, 58, 44, 38), poly(2, [[16, 16], [32, 30], [18, 38]]),
      poly(2, [[84, 16], [68, 30], [82, 38]]), ell(0, 34, 52, 6, 8), ell(0, 66, 52, 6, 8), poly(2, [[44, 66], [56, 66], [50, 72]]), ell(3, 50, 82, 16, 9)],
  },
  {
    name: 'Butterfly', colors: [C.purple, C.pink, C.grey],
    shapes: [ell(1, 26, 32, 24, 28, -20), ell(1, 74, 32, 24, 28, 20), ell(2, 30, 74, 18, 20, 20), ell(2, 70, 74, 18, 20, -20),
      circ(0, 24, 30, 7), circ(0, 76, 30, 7), line(3, 50, 18, 50, 92, 7), line(3, 50, 18, 40, 2, 2.5), line(3, 50, 18, 60, 2, 2.5)],
  },
  {
    name: 'Teacup', colors: [C.sky, C.white, C.pink],
    shapes: [ell(2, 48, 88, 46, 10), wedge(1, 44, 40, 38, 0, 180), rect(1, 6, 34, 82, 42), circ(1, 84, 54, 14), circ(0, 84, 54, 7), circ(3, 44, 60, 9),
      ell(2, 48, 88, 30, 4)],
  },
  {
    name: 'Bird', colors: [C.sky, C.gold, C.blue],
    shapes: [ell(1, 46, 60, 32, 24), circ(1, 70, 36, 18), poly(2, [[84, 32], [100, 38], [84, 44]]), circ(0, 72, 32, 3.5),
      poly(3, [[16, 50], [52, 52], [26, 74]]), poly(1, [[16, 58], [0, 46], [4, 66]]), line(2, 40, 84, 40, 96, 3), line(2, 54, 84, 54, 96, 3)],
  },
  {
    name: 'Robot', colors: [C.grey, C.sky, C.red],
    shapes: [line(1, 50, 2, 50, 16, 3), circ(3, 50, 4, 5), rect(1, 20, 16, 80, 56), rect(0, 30, 26, 44, 38), rect(0, 56, 26, 70, 38), rect(2, 33, 29, 41, 35), rect(2, 59, 29, 67, 35),
      rect(3, 36, 46, 64, 50), rect(1, 26, 60, 74, 92), rect(2, 40, 68, 60, 82), rect(1, 8, 62, 20, 82), rect(1, 80, 62, 92, 82)],
  },
];

// Bounding box of what a picture paints, found once by sampling.
const boxes = new Map();
export function bounds(pic) {
  let b = boxes.get(pic);
  if (b) return b;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let v = 0.25; v < 100; v += 0.5) {
    for (let u = 0.25; u < 100; u += 0.5) {
      let k = 0;
      for (const s of pic.shapes) if (hit(s, u, v)) k = s[1];
      if (!k) continue;
      if (u < x0) x0 = u;
      if (u > x1) x1 = u;
      if (v < y0) y0 = v;
      if (v > y1) y1 = v;
    }
  }
  b = { x0: x0 - 0.25, y0: y0 - 0.25, w: x1 - x0 + 0.5, h: y1 - y0 + 0.5 };
  b.aspect = b.w / b.h;
  boxes.set(pic, b);
  return b;
}

// Rasterize a picture onto a W x H grid with an empty border of `pad` cells.
// The picture keeps its shape (the grid's aspect should match bounds().aspect).
// Returns a Uint8Array of colour numbers (0 = empty) indexed [y * W + x].
export function rasterize(pic, W, H, pad = 1) {
  const out = new Uint8Array(W * H);
  const b = bounds(pic);
  const iw = W - 2 * pad, ih = H - 2 * pad;
  const unit = Math.max(b.w / iw, b.h / ih); // picture units per cell, same both ways
  const cx = b.x0 + b.w / 2, cy = b.y0 + b.h / 2;
  // Thin lines get at least a cell and a half of width so they stay joined.
  const minW = unit * 1.5;
  const shapes = pic.shapes.map((s) => (s[0] === 'l' && s[6] < minW ? [...s.slice(0, 6), minW] : s));
  for (let y = 0; y < H; y++) {
    const v = cy + (y + 0.5 - H / 2) * unit;
    for (let x = 0; x < W; x++) {
      const u = cx + (x + 0.5 - W / 2) * unit;
      let k = 0;
      for (const s of shapes) if (hit(s, u, v)) k = s[1];
      out[y * W + x] = k;
    }
  }
  return out;
}

function hit(s, u, v) {
  switch (s[0]) {
    case 'c': {
      const dx = u - s[2], dy = v - s[3];
      return dx * dx + dy * dy <= s[4] * s[4];
    }
    case 'e': {
      const c = Math.cos(s[6]), sn = Math.sin(s[6]);
      const dx = u - s[2], dy = v - s[3];
      const x = dx * c + dy * sn, y = -dx * sn + dy * c;
      return (x * x) / (s[4] * s[4]) + (y * y) / (s[5] * s[5]) <= 1;
    }
    case 'r':
      return u >= s[2] && u <= s[4] && v >= s[3] && v <= s[5];
    case 'l': {
      const [, , x0, y0, x1, y1, w] = s;
      const dx = x1 - x0, dy = y1 - y0;
      const L = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((u - x0) * dx + (v - y0) * dy) / L));
      const px = x0 + t * dx - u, py = y0 + t * dy - v;
      return px * px + py * py <= (w / 2) * (w / 2);
    }
    case 'p': {
      const pts = s[2];
      let inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i], [xj, yj] = pts[j];
        if (yi > v !== yj > v && u < ((xj - xi) * (v - yi)) / (yj - yi) + xi) inside = !inside;
      }
      return inside;
    }
  }
  return false;
}
