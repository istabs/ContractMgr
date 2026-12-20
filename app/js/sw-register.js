// Registers the service worker so that the application opens offline and can be installed. Not on file://.
// @relation(UI-0015, scope=file)
(function () {
  'use strict';
  if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
  navigator.serviceWorker.register('sw.js').catch(function () { /* not installable here; the page works as before */ });
})();
