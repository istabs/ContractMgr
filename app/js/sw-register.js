// Registers the service worker so that the application opens offline and can be installed, and names the manifest
// that makes it installable. Neither on file://: Chrome refuses to fetch a manifest there and says so twice in the
// console, so index.html does not name it and this script adds it only on http and https.
// Updates (UI-0028): the browser compares sw.js with the server's when the page opens; this script also asks it to
// when the page becomes visible again and every hour, so that an installed app left open learns of a new version.
// A new sw.js takes over the open page at once (skipWaiting, clients.claim); if the version it brings (BUILD) is not
// the one this page runs (CM.build), the page is told with the event `cm-update` on the document, once, and the shell
// (main.js) offers to reload. The page starts from the worker's cache (UI-0029), so after a publication the first
// opening runs the version before and is told at once. The first worker of a page, or one that brings the version
// the page already runs (the page was read from the server before any worker had it), says nothing.
// @relation(UI-0015, scope=file)
// @relation(UI-0028, scope=file)
(function () {
  'use strict';
  if (!/^https?:$/.test(location.protocol)) return;
  var link = document.createElement('link');
  link.rel = 'manifest';
  link.href = 'manifest.webmanifest';
  document.head.appendChild(link);
  if (!('serviceWorker' in navigator)) return;
  var sw = navigator.serviceWorker, running = (window.CM && window.CM.build) || '', controlled = !!sw.controller, told = false;
  var HOUR = 60 * 60 * 1000;

  // @relation(UI-0028, scope=function)
  function ask(worker) {
    if (!worker || told || typeof MessageChannel !== 'function') return;
    var channel = new MessageChannel();
    channel.port1.onmessage = function (e) {
      if (told || typeof e.data !== 'string' || !e.data || e.data === running) return;
      told = true;
      document.dispatchEvent(new CustomEvent('cm-update', { detail: { build: e.data } }));
    };
    worker.postMessage('build', [channel.port2]);
  }
  sw.addEventListener('controllerchange', function () {
    if (!controlled) { controlled = true; return; } // the first worker of this page: it brings no other version
    ask(sw.controller);
  });

  sw.register('sw.js', { updateViaCache: 'none' }).then(function (reg) {
    function check() { if (!told) reg.update().catch(function () { /* offline: the next check */ }); }
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') check(); });
    setInterval(check, HOUR);
  }).catch(function () { /* not installable here; the page works as before */ });
})();
