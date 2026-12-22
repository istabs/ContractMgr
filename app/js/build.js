// @relation(UI-0028, scope=file)
// The fingerprint of the application's files that this page runs, written by `npm run stamp` (tools/stamp.js) and
// equal to BUILD in sw.js. A worker that takes over the page with another fingerprint brings a new version.
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.CM = root.CM || {}).build = api;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  return 'f31397c12fe7e9c6';
});
