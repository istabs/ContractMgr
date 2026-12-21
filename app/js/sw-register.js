// Registers the service worker so that the application opens offline and can be installed, and names the manifest
// that makes it installable. Neither on file://: Chrome refuses to fetch a manifest there and says so twice in the
// console, so index.html does not name it and this script adds it only on http and https.
// @relation(UI-0015, scope=file)
(function () {
  'use strict';
  if (!/^https?:$/.test(location.protocol)) return;
  var link = document.createElement('link');
  link.rel = 'manifest';
  link.href = 'manifest.webmanifest';
  document.head.appendChild(link);
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('sw.js').catch(function () { /* not installable here; the page works as before */ });
})();
