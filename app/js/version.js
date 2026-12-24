// @relation(STO-0010, scope=file)
// Version of the application (SemVer). Must equal "version" in package.json (tests/shell.test.js).
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.CM = root.CM || {}).version = api;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  return '1.10.0';
});
