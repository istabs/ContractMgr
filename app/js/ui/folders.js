/*
 * The data folders this browser opened with the folder chooser, so that the last one reopens with one click
 * (STO-0003), and a key for each, so that what the browser keeps for a folder ("Who am I?") is not mixed with
 * another's, even of the same name (STO-0007). The directory handles are kept in IndexedDB (a handle can't go into
 * localStorage); the browser asks again for permission with requestPermission when the person clicks "Reopen".
 *
 * Pure (tested in Node): remember(list, handle, same, newKey) -> {list, key}: the folder first, with the key it had
 * when `same(a, b)` (handle.isSameEntry) finds it in the list, or a new one; at most MAX folders.
 * Browser: load(), save(list), pick(), reopen(entry) over IndexedDB and the File System Access API.
 */
// @relation(STO-0003, scope=file)
(function (root, factory) {
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.CM = root.CM || {}).folders = api;
})(typeof self !== 'undefined' ? self : globalThis, function (root) {
  'use strict';

  var MAX = 10;
  var DB = 'contractmgr2', STORE = 'kv', KEY = 'folders';

  // @relation(STO-0003, scope=function)
  async function remember(list, handle, same, newKey) {
    var kept = Array.isArray(list) ? list.filter(function (e) { return e && e.handle && typeof e.key === 'string'; }) : [];
    var found = null;
    for (var i = 0; i < kept.length && !found; i++) {
      var hit = false;
      try { hit = await same(kept[i].handle, handle); } catch (e) { hit = false; } // a handle of a folder gone
      if (hit) found = kept[i];
    }
    var entry = { key: found ? found.key : newKey(), name: handle.name, handle: handle };
    return { list: [entry].concat(kept.filter(function (e) { return e !== found; })).slice(0, MAX), key: entry.key };
  }

  // A key that no other folder of this browser has: random letters and digits.
  function newKey() {
    var bytes = new Uint8Array(9), out = '';
    root.crypto.getRandomValues(bytes);
    for (var i = 0; i < bytes.length; i++) out += (bytes[i] % 36).toString(36);
    return out;
  }

  /* ---------- browser only ---------- */

  function withTimeout(p, ms) {
    return Promise.race([p, new Promise(function (_, reject) { setTimeout(function () { reject(new Error('The browser\'s storage did not answer.')); }, ms); })]);
  }
  function kv(mode, fn) {
    return withTimeout(new Promise(function (resolve, reject) {
      var open = root.indexedDB.open(DB, 1);
      open.onupgradeneeded = function () { open.result.createObjectStore(STORE); };
      open.onerror = function () { reject(open.error); };
      open.onsuccess = function () {
        var db = open.result, req = fn(db.transaction(STORE, mode).objectStore(STORE));
        req.onsuccess = function () { db.close(); resolve(req.result); };
        req.onerror = function () { db.close(); reject(req.error); };
      };
    }), 3000);
  }

  // The folders remembered, newest first ([] where IndexedDB can't be used: a private window, file:// in some browsers).
  async function load() {
    if (!root.indexedDB) return [];
    try { var list = await kv('readonly', function (s) { return s.get(KEY); }); return Array.isArray(list) ? list : []; } catch (e) { return []; }
  }
  async function save(list) {
    if (!root.indexedDB) return;
    try { await kv('readwrite', function (s) { return s.put(list, KEY); }); } catch (e) { /* not remembered: the chooser still works */ }
    // the WABS and tasks folders of data folders no longer remembered are forgotten with them (SYN-0011, INT-0007)
    try {
      var stale = staleKeys(await kv('readonly', function (s) { return s.getAllKeys(); }), list);
      for (var i = 0; i < stale.length; i++) await kv('readwrite', function (s) { return s.delete(stale[i]); });
    } catch (e) { /* kept until the next save */ }
  }

  // The keys of WABS folders (ui/wabs-folder.js, "wabs:<key of the data folder>") and of tasks folders
  // (ui/tasks-folder.js, "tasks:<key...>") whose data folder is not in `list`.
  // @relation(SYN-0011, scope=function)
  // @relation(INT-0007, scope=function)
  function staleKeys(keys, list) {
    var keep = new Set();
    list.forEach(function (e) { keep.add('wabs:folder:' + e.key); keep.add('tasks:folder:' + e.key); });
    return keys.filter(function (k) { return typeof k === 'string' && /^(wabs|tasks):/.test(k) && !keep.has(k); });
  }

  // Choose a folder with the chooser (needs a click) and remember it: {handle, key}.
  async function pick() {
    var handle = await root.showDirectoryPicker({ mode: 'readwrite', id: 'contractmgr-data' });
    var r = await remember(await load(), handle, function (a, b) { return a.isSameEntry(b); }, newKey);
    await save(r.list);
    return { handle: handle, key: r.key };
  }

  // The permission of a remembered folder now: 'granted', 'prompt' or 'denied'.
  async function permission(entry) {
    try { return await entry.handle.queryPermission({ mode: 'readwrite' }); } catch (e) { return 'denied'; }
  }

  // Ask again (needs a click); the folder goes first in the list. Throws when the person refuses.
  async function reopen(entry) {
    if ((await entry.handle.requestPermission({ mode: 'readwrite' })) !== 'granted') {
      throw new Error('The browser was not allowed to use the folder "' + entry.name + '". Choose it again to give the permission.');
    }
    var list = await load();
    await save([entry].concat(list.filter(function (e) { return e.key !== entry.key; })).slice(0, MAX));
    return entry;
  }

  // A value of the same IndexedDB store under another key (the WABS folder of a data folder, ui/wabs-folder.js;
  // its tasks folder, ui/tasks-folder.js): undefined when there is none or the store can't be used; put() remembers nothing where it can't.
  async function get(key) {
    if (!root.indexedDB) return undefined;
    try { return await kv('readonly', function (s) { return s.get(key); }); } catch (e) { return undefined; }
  }
  async function put(key, value) {
    if (!root.indexedDB) return;
    try { await kv('readwrite', function (s) { return s.put(value, key); }); } catch (e) { /* not remembered */ }
  }

  async function drop(key) {
    if (!root.indexedDB) return;
    try { await kv('readwrite', function (s) { return s.delete(key); }); } catch (e) { /* it is connected again when the folder is next opened */ }
  }

  return { MAX: MAX, remember: remember, newKey: newKey, load: load, save: save, pick: pick, permission: permission, reopen: reopen, get: get, put: put, drop: drop, staleKeys: staleKeys };
});
