// Updates: a new service worker takes over at once (skipWaiting + claim in
// sw.js) and the page reloads onto the new build. Re-check whenever the
// home-screen app comes back to the front. Set up first, so a fixed build can
// always arrive even if this one fails to start.
if ('serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    reloading = true;
    location.reload();
  });
  navigator.serviceWorker
    .register('./sw.js', { updateViaCache: 'none' })
    .then((reg) => {
      reg.update().catch(() => {});
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') reg.update().catch(() => {});
      });
    })
    .catch(() => {});
}

function showError(e) {
  const t = document.getElementById('toast');
  if (!t) return;
  t.textContent = "2D Arrow couldn't start: " + ((e && e.message) || e);
  t.classList.add('show');
}

import('./game.js')
  .then(({ Game }) => {
    const game = new Game(document.getElementById('view'));
    game.start();
    // Preview aid for checking the look on a screen without touch: #autoplay
    // clears free arrows by itself, one at a time.
    if (location.hash === '#autoplay') {
      setInterval(() => {
        if (game.winAt || !game.board) return;
        const free = game.board.free();
        if (free.length) game.tapArrow(free[0].id);
      }, 420);
    }
  })
  .catch(showError);
