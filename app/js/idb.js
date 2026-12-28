/*
 * A small store of the browser, by key: the folders remembered (ui/folders.js) and what this device keeps about alerts
 * (alerts-device.js). Loaded by the page and by the service worker, which share it.
 *
 *   get(key)          the value, or undefined
 *   put(key, value)
 *   update(key, fn)   fn(value) gives the new value, or undefined to leave it: read and written in one step, so that of
 *                     two tabs, or a tab and the worker, only one decides on what the other did not see
 *   memory()          the same over nothing but this page: the demonstration, and where IndexedDB can't be used
 * They reject when the browser refuses or does not answer; who calls decides what that means.
 */
// @relation(STO-0003, scope=file)
// @relation(ALR-0004, scope=file)
(function (root, factory) {
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.TABS = root.TABS || {}).idb = api;
})(typeof self !== 'undefined' ? self : globalThis, function (root) {
  'use strict';

  var DB = 'contractmgr2-alerts', STORE = 'kv', WAIT = 3000;

  // `fn(store, done)`: done(value) says what the promise gives once the browser has written it.
  function run(mode, fn) {
    return new Promise(function (resolve, reject) {
      if (!root.indexedDB) throw new Error('This browser keeps nothing here.');
      var timer = setTimeout(function () { reject(new Error('The browser\'s storage did not answer.')); }, WAIT);
      var end = function (how, value) { clearTimeout(timer); how(value); };
      var open = root.indexedDB.open(DB, 1);
      open.onupgradeneeded = function () { open.result.createObjectStore(STORE); };
      open.onerror = function () { end(reject, open.error); };
      open.onsuccess = function () {
        var db = open.result, tx = db.transaction(STORE, mode), value;
        tx.oncomplete = function () { db.close(); end(resolve, value); };
        tx.onabort = tx.onerror = function () { db.close(); end(reject, tx.error || new Error('The browser\'s storage failed.')); };
        fn(tx.objectStore(STORE), function (v) { value = v; });
      };
    });
  }

  function get(key) {
    return run('readonly', function (s, done) { var r = s.get(key); r.onsuccess = function () { done(r.result); }; });
  }
  function put(key, value) { return run('readwrite', function (s) { s.put(value, key); }); }
  function update(key, fn) {
    return run('readwrite', function (s) {
      var r = s.get(key);
      r.onsuccess = function () {
        var next = fn(r.result); // one that throws aborts the transaction: nothing is written
        if (next !== undefined) s.put(next, key);
      };
    });
  }

  function memory() {
    var map = new Map();
    return {
      get: async function (key) { return map.get(key); },
      put: async function (key, value) { map.set(key, value); },
      update: async function (key, fn) { var next = fn(map.get(key)); if (next !== undefined) map.set(key, next); }
    };
  }

  // Does this browser keep anything here?
  function here() { return !!root.indexedDB; }

  return { here: here, get: get, put: put, update: update, memory: memory };
});
