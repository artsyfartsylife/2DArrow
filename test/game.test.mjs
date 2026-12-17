import assert from 'node:assert/strict';
import { Game } from '../js/game.js';
import { levelSpec } from '../js/generator.js';
import { makeEnv, FakeSound, headPoint, tap } from './harness.mjs';

function boot(opts = {}) {
  const env = makeEnv(opts);
  const sound = opts.sound || new FakeSound();
  const game = new Game(env.canvas, { window: env.win, document: env.doc, sound, now: () => env.now });
  game.start();
  env.advance(game, 50);
  return { env, game, sound };
}
const freeArrow = (g) => g.board.arrows.find((a) => !a.gone && g.board.isFree(a));
const blockedArrow = (g) => g.board.arrows.find((a) => !a.gone && !g.board.isFree(a));
let n = 0;
const test = (name, fn) => { fn(); n++; console.log('ok', name); };

test('starts on easy level 1, fits the board on screen', () => {
  const { game, env } = boot();
  assert.equal(game.level.diff, 'easy');
  assert.equal(game.level.level, 1);
  const c = game.cam;
  assert.ok(c.ox >= 0 && c.ox + game.board.W * c.scale <= 390 + 0.5);
  assert.ok(c.oy >= 70 && c.oy + game.board.H * c.scale <= 780);
  assert.ok(env.canvas.ctx.strokes >= game.level.colors.length, 'arrows drawn');
  assert.equal(env.els['count'].textContent, String(game.board.arrows.length));
  assert.equal(env.els['level-label'].textContent, 'Level 1');
  assert.ok(env.els['quote'].classList.contains('show'));
  assert.ok(env.els['quote-text'].textContent.length > 5);
});

test('tapping a free arrow sends it flying at once and plays the swish', () => {
  const { game, env, sound } = boot();
  const a = freeArrow(game);
  const left = game.board.left;
  tap(env, game, headPoint(game, a));
  assert.ok(a.gone, 'gone on the tap itself');
  assert.equal(game.board.left, left - 1);
  assert.equal(sound.swishes, 1);
  assert.equal(game.flying.length, 1);
  assert.equal(env.els['count'].textContent, String(left - 1));
  env.advance(game, 1000);
  assert.equal(game.flying.length, 0, 'flew off the screen within a second');
});

test('tapping a blocked arrow bumps it, flashes the blocker, costs a heart on medium', () => {
  const { game, env } = boot();
  game.setDiff('medium');
  env.advance(game, 20);
  assert.equal(game.lives, 5);
  const a = blockedArrow(game);
  const bl = game.board.blocker(a);
  tap(env, game, headPoint(game, a));
  assert.ok(!a.gone);
  assert.equal(game.lives, 4);
  assert.ok(game.views[a.id].bump, 'bump started');
  assert.ok(game.views[a.id].flash > 0.25, 'tapped arrow turns red at once');
  env.advance(game, 150);
  assert.equal(game.views[bl.id].flash, 0, 'the arrow it hits does not turn red');
  assert.ok(game.views[a.id].flash > 0.25, 'still red during the bounce');
  assert.ok(!game.guides.has(a.id), 'no path line until it is back');
  env.advance(game, 300);
  assert.equal(game.views[a.id].bump, null, 'back in place');
  assert.ok(game.guides.has(a.id), 'path line shows once back, as a hold would');
  env.advance(game, 30);
  assert.ok(game.board.guide(a).blocked, 'line shows it is blocked');
  env.advance(game, 600);
  assert.equal(game.views[a.id].flash, 0, 'red fades');
  assert.ok(game.guides.has(a.id), 'line stays');
  // A hold on it clears the line, as usual.
  const p = headPoint(game, a);
  game.down({ pointerId: 1, clientX: p.x, clientY: p.y });
  env.advance(game, 450);
  game.up({ pointerId: 1, clientX: p.x, clientY: p.y });
  assert.ok(!game.guides.has(a.id));
});

test('running out of hearts offers Continue or Restart', () => {
  const run = (choice) => {
    const { game, env } = boot();
    game.setDiff('hard');
    env.advance(game, 20);
    const first = freeArrow(game);
    tap(env, game, headPoint(game, first));
    env.advance(game, 300);
    for (let i = 0; i < 3; i++) { tap(env, game, headPoint(game, blockedArrow(game))); env.advance(game, 400); }
    assert.equal(game.out, true);
    assert.ok(env.els['out'].classList.contains('show'), 'choice card shows');
    const left = game.board.left;
    tap(env, game, headPoint(game, freeArrow(game)));
    assert.equal(game.board.left, left, 'board waits while the card is up');
    return { game, env, first, left };
  };
  {
    const { game, env, first, left } = run('continue');
    env.els['btn-continue'].click();
    assert.equal(game.out, false);
    assert.equal(game.lives, 3, 'hearts refilled');
    assert.ok(first.gone && game.board.left === left, 'progress kept');
    assert.ok(!env.els['out'].classList.contains('show'));
    tap(env, game, headPoint(game, freeArrow(game)));
    assert.equal(game.board.left, left - 1, 'play goes on');
  }
  {
    const { game, env } = run('restart');
    env.els['btn-out-restart'].click();
    assert.equal(game.out, false);
    assert.equal(game.lives, 3);
    assert.equal(game.board.left, game.board.arrows.length, 'level starts over');
    assert.ok(!env.els['out'].classList.contains('show'));
  }
  {
    // Closing the game while the card is up brings the card back on reopen.
    const { env } = run('reload');
    const again = boot({ store: env.store });
    assert.equal(again.game.out, true);
    assert.ok(again.env.els['out'].classList.contains('show'));
  }
});

test('easy never runs out of hearts', () => {
  const { game, env } = boot();
  for (let i = 0; i < 12; i++) tap(env, game, headPoint(game, blockedArrow(game)));
  assert.equal(game.lives, null);
  assert.equal(game.out, false);
});

test('holding an arrow shows its path, holding again hides it, no tap', () => {
  const { game, env } = boot();
  const a = blockedArrow(game);
  const p = headPoint(game, a);
  game.down({ pointerId: 1, clientX: p.x, clientY: p.y });
  env.advance(game, 450);
  game.up({ pointerId: 1, clientX: p.x, clientY: p.y });
  assert.ok(game.guides.has(a.id));
  assert.ok(!a.gone);
  const g = game.board.guide(a);
  assert.equal(g.blocked, true);
  env.advance(game, 30);
  assert.ok(game.views[g.blockerId].guideTint, 'blocker tinted orange');
  game.down({ pointerId: 1, clientX: p.x, clientY: p.y });
  env.advance(game, 450);
  game.up({ pointerId: 1, clientX: p.x, clientY: p.y });
  assert.ok(!game.guides.has(a.id));
});

test('pinch zoom keeps the point between the fingers still', () => {
  const { game, env } = boot();
  const c = game.cam;
  const s0 = c.scale;
  const mid = { x: 195, y: 420 };
  const gx = (mid.x - c.ox) / c.scale, gy = (mid.y - c.oy) / c.scale;
  game.down({ pointerId: 1, clientX: 165, clientY: 420 });
  game.down({ pointerId: 2, clientX: 225, clientY: 420 });
  for (let k = 1; k <= 10; k++) {
    game.move({ pointerId: 1, clientX: 165 - 6 * k, clientY: 420 });
    game.move({ pointerId: 2, clientX: 225 + 6 * k, clientY: 420 });
  }
  assert.ok(c.scale > s0 * 1.8, 'zoomed in');
  assert.ok(Math.abs(c.ox + gx * c.scale - mid.x) < 1.5);
  assert.ok(Math.abs(c.oy + gy * c.scale - mid.y) < 1.5);
  assert.ok(env.els['btn-fit'].classList.contains('show'), 'fit button shows');
  const left = game.board.left;
  game.up({ pointerId: 1, clientX: 105, clientY: 420 });
  game.up({ pointerId: 2, clientX: 285, clientY: 420 });
  assert.equal(game.board.left, left, 'a pinch never taps');
  env.els['btn-fit'].click();
  env.advance(game, 500);
  assert.ok(Math.abs(c.scale - s0) < 0.01, 'fit goes back');
});

test('a drag pans and does not tap', () => {
  const { game, env } = boot();
  const c = game.cam;
  game.down({ pointerId: 1, clientX: 100, clientY: 300 });
  for (let k = 1; k <= 5; k++) game.move({ pointerId: 1, clientX: 100 + 10 * k, clientY: 300 });
  const left = game.board.left;
  game.up({ pointerId: 1, clientX: 150, clientY: 300 });
  assert.equal(game.board.left, left);
});

test('clearing every arrow goes straight to the next level', () => {
  const { game, env } = boot();
  let guard = 500;
  while (game.board.left && guard--) {
    tap(env, game, headPoint(game, freeArrow(game)));
    env.advance(game, 20);
  }
  assert.equal(game.board.left, 0);
  env.advance(game, 700);
  assert.ok(game.burst, 'light burst plays');
  assert.equal(game.level.level, 1);
  env.advance(game, 2600);
  assert.equal(game.level.level, 2);
  assert.equal(game.levels.easy, 2);
  assert.equal(game.burst, null);
});

test('the light burst lights the picture from the middle out, and a tap skips it', () => {
  const { game, env } = boot();
  let guard = 500;
  while (game.board.left && guard--) {
    tap(env, game, headPoint(game, freeArrow(game)));
    env.advance(game, 20);
  }
  env.advance(game, 650);
  const B = game.burst;
  assert.ok(B && B.cells && B.cells.length > 20, 'burst covers the picture cells');
  // Early on only cells near the middle are lit; by the end of the run, all.
  const L = game.level;
  const ctx = env.canvas.ctx;
  const arcsAt = (ms) => { env.advance(game, ms); ctx.arcs = 0; game.dirty = true; env.advance(game, 17); return ctx.arcs; };
  const early = arcsAt(100);
  const late = arcsAt(800);
  assert.ok(early < late, `ring grows outward (${early} then ${late})`);
  assert.ok(late >= B.cells.length, 'every picture cell lights up');
  assert.equal(L.level, game.level.level);
  tap(env, game, { x: 195, y: 400 });
  assert.equal(game.level.level, 2, 'tap during the burst moves on');
});

test('a cleared arrow winds off along its path and leaves a fading trail', () => {
  const { game, env } = boot();
  const a = game.board.free().sort((p, q) => q.cells.length - p.cells.length)[0];
  tap(env, game, headPoint(game, a));
  assert.equal(game.trails.length, 1);
  env.advance(game, 250);
  assert.ok(game.flying.includes(game.views[a.id]), 'still on its way after a quarter second');
  env.advance(game, 1000);
  assert.ok(game.trails.length === 1 && game.trails[0].a > 0.5, 'trail still showing');
  env.advance(game, 5000);
  assert.equal(game.trails.length, 0, 'trail fades away');
});

test('grid tool lays lines and fades them over the next clears', () => {
  const { game, env } = boot();
  const btn = env.els['btn-grid'];
  btn.click();
  env.advance(game, 600);
  assert.ok(game.gridA > 0.95, 'lines show');
  assert.ok(btn.classList.contains('on'));
  const a1 = game.gridA;
  tap(env, game, headPoint(game, freeArrow(game)));
  env.advance(game, 800);
  assert.ok(game.gridA < a1 && game.gridA > 0.3, 'fainter after a clear');
  tap(env, game, headPoint(game, freeArrow(game)));
  env.advance(game, 400);
  tap(env, game, headPoint(game, freeArrow(game)));
  env.advance(game, 1200);
  assert.equal(game.gridA, 0, 'gone after three clears');
  assert.ok(!btn.classList.contains('on'));
  btn.click(); env.advance(game, 600);
  btn.click(); env.advance(game, 1200);
  assert.equal(game.gridA, 0, 'second tap puts it away');
});

test('progress and settings are saved and restored', () => {
  const { game, env } = boot();
  const a = freeArrow(game);
  tap(env, game, headPoint(game, a));
  env.els['btn-music'].click();
  assert.equal(env.els['btn-music'].textContent, 'Music: Off');
  const s2 = new FakeSound();
  const again = boot({ store: env.store, sound: s2 });
  assert.equal(again.game.music, false);
  assert.equal(s2.music, false);
  assert.ok(again.game.board.arrows[a.id].gone, 'cleared arrow stays cleared');
  assert.equal(again.game.board.left, game.board.left);
});

test('each difficulty remembers its own level', () => {
  const { game, env } = boot();
  game.goToLevel(7);
  game.setDiff('medium');
  game.goToLevel(3);
  game.setDiff('easy');
  assert.equal(game.level.level, 7);
  game.setDiff('medium');
  assert.equal(game.level.level, 3);
  env.els['btn-next'].click();
  assert.equal(game.level.level, 4);
  env.els['btn-prev'].click();
  assert.equal(game.level.level, 3);
});

test('sound errors never stop a move', () => {
  const s = new FakeSound();
  const { game, env } = boot({ sound: s });
  s.throwing = true;
  const a = freeArrow(game);
  tap(env, game, headPoint(game, a));
  assert.ok(a.gone);
  env.els['btn-swish'].click();
  env.els['btn-swish'].click();
});

test('swish toggle: off means no swish', () => {
  const { game, env, sound } = boot();
  env.els['btn-swish'].click();
  assert.equal(sound.swishOn, false);
  assert.equal(env.els['btn-swish'].textContent, 'Swish: Off');
});

test('lightbulb picks a free arrow and pulses it', () => {
  const { game, env } = boot();
  env.els['btn-hint'].click();
  assert.ok(game.hintId >= 0);
  assert.ok(game.board.isFree(game.board.arrows[game.hintId]));
  env.advance(game, 200);
  assert.ok(game.views[game.hintId].pulse > 0);
  const id = game.hintId;
  tap(env, game, headPoint(game, game.board.arrows[id]));
  env.advance(game, 20);
  assert.equal(game.hintId, -1);
});

test('after 12 seconds with no clear, the count of free arrows shows', () => {
  const { game, env } = boot();
  env.advance(game, 11000);
  assert.ok(!env.els['free-note'].classList.contains('show'));
  env.advance(game, 1500);
  assert.ok(env.els['free-note'].classList.contains('show'));
  assert.match(env.els['free-note'].textContent, /^\d+ arrows? can move$/);
  tap(env, game, headPoint(game, freeArrow(game)));
  assert.ok(!env.els['free-note'].classList.contains('show'));
});

test('quote arrows step through quotes', () => {
  const { game, env } = boot();
  const first = env.els['quote-text'].textContent;
  env.els['btn-quote'].click();
  assert.ok(env.els['quote'].classList.contains('browse'));
  env.els['q-next'].click();
  assert.notEqual(env.els['quote-text'].textContent, first);
  env.els['q-prev'].click();
  assert.equal(env.els['quote-text'].textContent, first);
});

test('turning the screen refits the board', () => {
  const { game, env } = boot();
  env.canvas.clientWidth = 430; env.canvas.clientHeight = 900;
  env.advance(game, 20);
  assert.equal(game.cam.w, 430);
  assert.ok(game.cam.ox + game.board.W * game.cam.scale <= 430.5);
});

test('every difficulty plays its first 15 levels through the real game', () => {
  for (const d of ['easy', 'medium', 'hard']) {
    const { game, env } = boot();
    game.setDiff(d);
    for (let lv = 1; lv <= 15; lv++) {
      assert.equal(game.level.level, lv);
      let guard = 2000;
      while (game.board.left && guard--) {
        tap(env, game, headPoint(game, freeArrow(game)));
      }
      assert.equal(game.board.left, 0, d + ' ' + lv);
      env.advance(game, 3300);
    }
  }
});

function drag(env, game, from, to, steps = 12, ms = 160) {
  game.down({ pointerId: 1, clientX: from.x, clientY: from.y });
  for (let k = 1; k <= steps; k++) {
    env.advance(null, ms / steps);
    game.move({ pointerId: 1, clientX: from.x + ((to.x - from.x) * k) / steps, clientY: from.y + ((to.y - from.y) * k) / steps });
  }
  game.up({ pointerId: 1, clientX: to.x, clientY: to.y });
}

test('zoomed in, a drag scrolls up, down, left and right on every board shape', () => {
  for (const [d, lv] of [['easy', 1], ['easy', 9], ['hard', 5], ['medium', 3]]) {
    for (const z of [1.4, 2, 3.5]) {
      const { game, env } = boot({ width: 390, height: 844 });
      game.setDiff(d); game.goToLevel(lv); env.advance(game, 50);
      game.zoomAt(195, 450, game.fit.scale * z);
      const c = game.cam;
      const left = game.board.left;
      for (const [dx, dy] of [[0, -150], [0, 150], [-150, 0], [150, 0]]) {
        const x0 = c.ox, y0 = c.oy;
        drag(env, game, { x: 195, y: 450 }, { x: 195 + dx, y: 450 + dy }, 12, 400);
        env.advance(game, 800);
        const moved = dx ? c.ox - x0 : c.oy - y0;
        assert.ok(Math.sign(moved) === Math.sign(dx || dy) && Math.abs(moved) > 20, `${d} ${lv} zoom ${z} drag ${dx},${dy} moved ${moved.toFixed(1)}`);
      }
      assert.equal(game.board.left, left, 'drags never tap');
      // The picture can't be lost: some of the board stays in the play area.
      for (let i = 0; i < 6; i++) { drag(env, game, { x: 195, y: 450 }, { x: 195, y: 850 }, 6, 60); env.advance(game, 1500); }
      const keep = (len) => Math.min(len, Math.max(120, len * 0.3));
      assert.ok(c.oy <= 844 - keep(game.board.H * c.scale) + 1, 'board still on screen after flinging down');
      for (let i = 0; i < 6; i++) { drag(env, game, { x: 380, y: 450 }, { x: 0, y: 450 }, 6, 60); env.advance(game, 1500); }
      assert.ok(c.ox + game.board.W * c.scale >= keep(game.board.W * c.scale) - 1, 'board still on screen after flinging left');
    }
  }
});

test('fully zoomed out, the picture can be pushed anywhere and stays there', () => {
  const { game, env } = boot({ width: 390, height: 844 });
  const c = game.cam;
  const bw = () => game.board.W * c.scale, bh = () => game.board.H * c.scale;
  for (const [dx, dy] of [[0, -300], [0, 300], [-200, 0], [200, 0]]) {
    const fx = game.fit.ox, fy = game.fit.oy;
    env.els['btn-fit'].click(); env.advance(game, 600);
    drag(env, game, { x: 195, y: 450 }, { x: 195 + dx, y: 450 + dy }, 12, 400);
    env.advance(game, 800);
    assert.ok(Math.abs(c.scale - game.fit.scale) < 1e-6, 'still fully zoomed out');
    const moved = dx ? c.ox - fx : c.oy - fy;
    assert.ok(Math.sign(moved) === Math.sign(dx || dy) && Math.abs(moved) > 120, `drag ${dx},${dy} moved ${moved.toFixed(1)}`);
    assert.ok(env.els['btn-fit'].classList.contains('show'), 'button to put it back shows');
  }
  // Push it up out of the way; the next level opens in the same spot.
  env.els['btn-fit'].click(); env.advance(game, 600);
  drag(env, game, { x: 195, y: 600 }, { x: 195, y: 300 }, 12, 400);
  env.advance(game, 800);
  const shift = c.oy - game.fit.oy;
  assert.ok(shift < -150);
  game.goToLevel(2); env.advance(game, 50);
  assert.ok(Math.abs(c.oy - game.fit.oy - shift) < 1.5 || c.oy - game.fit.oy < -150, 'next level keeps the spot');
  // And after closing and reopening.
  const again = boot({ store: env.store, width: 390, height: 844 });
  assert.ok(again.game.cam.oy - again.game.fit.oy < -150, 'kept after reopening');
  // The corner button centres it again.
  env.els['btn-fit'].click(); env.advance(game, 600);
  assert.ok(Math.abs(c.oy - game.fit.oy) < 0.5 && Math.abs(c.ox - game.fit.ox) < 0.5);
  // Never lost: flinging far keeps some of it on screen.
  for (let i = 0; i < 6; i++) { drag(env, game, { x: 195, y: 100 }, { x: 195, y: 840 }, 6, 60); env.advance(game, 1500); }
  assert.ok(c.oy <= 844 - Math.min(bh(), 120) + 1);
  for (let i = 0; i < 6; i++) { drag(env, game, { x: 380, y: 450 }, { x: 0, y: 450 }, 6, 60); env.advance(game, 1500); }
  assert.ok(c.ox + bw() >= Math.min(bw(), 120) - 1);
});

test('pinch past the limits stretches, then springs back', () => {
  const { game, env } = boot();
  const fit = game.fit.scale;
  game.down({ pointerId: 1, clientX: 175, clientY: 420 });
  game.down({ pointerId: 2, clientX: 215, clientY: 420 });
  for (let k = 1; k <= 20; k++) {
    game.move({ pointerId: 1, clientX: 175 - 2 * k, clientY: 420 });
    game.move({ pointerId: 2, clientX: 215 + 2 * k, clientY: 420 });
  }
  game.up({ pointerId: 1, clientX: 135, clientY: 420 });
  game.up({ pointerId: 2, clientX: 255, clientY: 420 });
  // Now pinch in far below the fitted size.
  game.down({ pointerId: 1, clientX: 95, clientY: 420 });
  game.down({ pointerId: 2, clientX: 295, clientY: 420 });
  for (let k = 1; k <= 20; k++) {
    game.move({ pointerId: 1, clientX: 95 + 4.5 * k, clientY: 420 });
    game.move({ pointerId: 2, clientX: 295 - 4.5 * k, clientY: 420 });
  }
  assert.ok(game.cam.scale < fit && game.cam.scale > fit * 0.6, 'stretches a bit below fit');
  game.up({ pointerId: 1, clientX: 185, clientY: 420 });
  game.up({ pointerId: 2, clientX: 205, clientY: 420 });
  env.advance(game, 600);
  assert.ok(Math.abs(game.cam.scale - fit) < 0.01, 'back to fit');
});

test('zoom changes smoothly with the fingers (no jumps)', () => {
  const { game, env } = boot({ width: 390, height: 844 });
  game.setDiff('hard'); game.goToLevel(5); env.advance(game, 50);
  const c = game.cam;
  game.down({ pointerId: 1, clientX: 185, clientY: 300 });
  game.down({ pointerId: 2, clientX: 205, clientY: 300 });
  let prev = { s: c.scale, x: c.ox, y: c.oy }, worst = 0;
  for (let k = 1; k <= 120; k++) {
    game.move({ pointerId: 1, clientX: 185 - k, clientY: 300 });
    game.move({ pointerId: 2, clientX: 205 + k, clientY: 300 + k * 0.5 });
    worst = Math.max(worst, Math.abs(c.oy - prev.y), Math.abs(c.ox - prev.x));
    prev = { s: c.scale, x: c.ox, y: c.oy };
  }
  assert.ok(c.scale > game.fit.scale * 3, 'zoomed well in');
  assert.ok(worst < 40, 'no sudden jumps, worst step ' + worst.toFixed(1));
});

test('resting a finger then dragging pans without leaving a guide line', () => {
  const { game, env } = boot();
  game.zoomAt(195, 450, game.fit.scale * 2.5);
  const a = game.board.arrows.find((x) => !x.gone);
  const p = headPoint(game, a);
  game.down({ pointerId: 1, clientX: p.x, clientY: p.y });
  env.advance(game, 450);
  assert.ok(game.guides.has(a.id));
  for (let k = 1; k <= 10; k++) game.move({ pointerId: 1, clientX: p.x, clientY: p.y + 8 * k });
  game.up({ pointerId: 1, clientX: p.x, clientY: p.y + 80 });
  assert.ok(!game.guides.has(a.id));
  assert.ok(!a.gone);
});


test('a pattern level now and then: a fanned block wrapped by one key arrow that frees it', () => {
  const { game, env } = boot();
  let pn = 1;
  while (!levelSpec('easy', pn).pattern) pn++;
  game.goToLevel(pn); env.advance(game, 50);
  assert.equal(game.level.name, 'Pattern');
  const key = game.board.arrows.find((a) => a.color === 2);
  assert.ok(key && key.cells.length > 30, 'long key arrow');
  const before = game.board.free();
  assert.deepEqual(before.map((a) => a.id), [key.id], 'only the key arrow can move at first');
  tap(env, game, headPoint(game, key));
  env.advance(game, 50);
  assert.ok(game.board.free().length >= 4, 'clearing it frees the block edges');
  // Outward fan: most free arrows point away from the middle.
  const W = game.level.W, H = game.level.H;
  let out = 0;
  for (const a of game.board.free()) {
    const h = a.cells[a.cells.length - 1], x = h % W, y = Math.floor(h / W);
    const want = [y < H / 2, x > W / 2, y > H / 2, x < W / 2][a.dir];
    if (want) out++;
  }
  assert.ok(out >= game.board.free().length * 0.7, 'edges fan outward');
});

test('a saved half-cleared board from a different build is not applied', () => {
  const old = JSON.stringify({ diff: 'easy', lv: { easy: 1, medium: 1, hard: 1 }, cur: { diff: 'easy', level: 1, gone: [0, 1, 2], lives: null } });
  const { game } = boot({ store: [['2darrow:v1', old]] });
  assert.equal(game.board.left, game.board.arrows.length);
});
test('pattern levels are rare and never repeat a layout back to back', () => {
  for (const d of ['easy', 'medium', 'hard']) {
    let count = 0, last = null, prevN = 0;
    for (let k = 1; k <= 500; k++) {
      const s = levelSpec(d, k);
      if (!s.pattern) continue;
      count++;
      const look = (s.shape.twin ? 'twin ' : 'one ') + s.shape.turn;
      assert.notEqual(look, last, `${d} ${k}: same layout as the pattern before`);
      assert.ok(k - prevN >= 10, `${d} ${k}: too soon after ${prevN}`);
      last = look; prevN = k;
    }
    assert.ok(count >= 15 && count <= 25, `${d}: ${count} patterns in 500 levels`);
  }
});
console.log(n + ' game tests passed');
