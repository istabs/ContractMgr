/*
 * The WABS folder of a data folder (documentation/WABS Sync.md): chosen with the browser's folder chooser for reading
 * only, remembered per data folder (in the IndexedDB store of ui/folders.js, under "wabs:<key of the data folder>"),
 * and asked again on a click when the browser has forgotten the permission. Every action that reads it starts from a
 * click, which is when the browser may ask the person (SYN-0011).
 *
 * Pure (tested in Node):
 *   readOnly(storage)        the storage seen through a view that can only list and read: write and remove throw
 *                            (SYN-0009, a second guard besides the services, which never call them)
 *   storeKey(folderKey)      the key the WABS folder of a data folder is remembered under
 *   available(ctx)           whether a WABS folder can be had here: the demonstration's, or a browser that can choose
 *                            a folder (not the read-only browsers, STO-0004)
 * Browser:
 *   get(ctx, opts)           the WABS folder, read only: the one in memory, the one remembered (asking again for the
 *                            permission), or one chosen now; opts.choose: choose another. Must be called from a click.
 *                            Rejects with an AbortError when the person closes the chooser.
 */
// @relation(SYN-0009, scope=file)
// @relation(SYN-0011, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(root, node ? require('../storage.js') : root.CM.storage, node ? null : root.CM.folders);
  if (node) module.exports = api;
  else (root.CM = root.CM || {}).wabsFolder = api;
})(typeof self !== 'undefined' ? self : globalThis, function (root, ST, FOLDERS) {
  'use strict';

  // @relation(SYN-0009, scope=function)
  function readOnly(storage) {
    var refuse = async function () { throw new Error('The WABS folder is only read.'); };
    return {
      name: storage.name, readOnly: true, wabs: true,
      list: function (p) { return storage.list(p); },
      read: function (p, max) { return storage.read(p, max); },
      readBytes: function (p, max) { return storage.readBytes(p, max); },
      write: refuse, remove: refuse
    };
  }

  function storeKey(folderKey) { return 'wabs:' + String(folderKey); }

  // @relation(SYN-0011, scope=function)
  function available(ctx) { return !!(ctx && (ctx.demo || ST.canPick)); }

  /* ---------- browser only ---------- */

  var held = new Map(); // folderKey -> the storage of this page's life: the chooser is not shown again

  function demo() {
    var files = (root.CM && root.CM.exampleData && root.CM.exampleData.wabs) || {};
    return readOnly(new ST.MemoryStorage(files, 'WABS demonstration'));
  }

  async function allowed(handle) {
    try {
      if ((await handle.queryPermission({ mode: 'read' })) === 'granted') return true;
      return (await handle.requestPermission({ mode: 'read' })) === 'granted';
    } catch (e) { return false; }
  }

  // @relation(SYN-0011, scope=function)
  async function get(ctx, opts) {
    var key = ctx.folderKey, choose = !!(opts && opts.choose);
    if (ctx.demo) {
      if (!held.has('demo')) held.set('demo', demo());
      return held.get('demo');
    }
    if (!ST.canPick) throw new Error('This browser can\'t open a second folder: use Chrome or Edge.');
    if (!choose && held.has(key)) return held.get(key);
    if (!choose) {
      var remembered = await FOLDERS.get(storeKey(key));
      if (remembered && remembered.handle && (await allowed(remembered.handle))) {
        held.set(key, readOnly(new ST.FolderStorage(remembered.handle)));
        return held.get(key);
      }
    }
    var handle = await root.showDirectoryPicker({ mode: 'read', id: 'contractmgr-wabs' });
    await FOLDERS.put(storeKey(key), { name: handle.name, handle: handle });
    held.set(key, readOnly(new ST.FolderStorage(handle)));
    return held.get(key);
  }

  return { readOnly: readOnly, storeKey: storeKey, available: available, get: get };
});
