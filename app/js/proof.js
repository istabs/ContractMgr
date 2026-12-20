/*
 * The proof page of milestone M0: choose a folder, write a file into it and read it back. Replaced by the
 * application shell in M5. The round trip is pure over a storage adapter, so Node tests it.
 */
// @relation(STO-0001, scope=file)
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.CM = root.CM || {}).proof = api;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  var FILE = 'contractmgr-proof.toml';

  async function roundTrip(storage, toml, stamp) {
    var text = 'schema = 1\nwritten = "' + stamp + '"\nnote = "Ação \\"quoted\\" # not a comment"\n';
    await storage.write(FILE, text);
    var back = await storage.read(FILE);
    var ok = !!back && back.text === text && toml.parse(back.text).written === stamp;
    return { ok: ok, file: FILE, text: back ? back.text : '' };
  }

  return { FILE: FILE, roundTrip: roundTrip };
});
