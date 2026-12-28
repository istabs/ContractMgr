/*
 * A folder of its own for the tasks of a data folder (documentation/Tasks.md, "A folder of its own"): chosen with the
 * browser's folder chooser for reading and writing, remembered per data folder (in the IndexedDB store of ui/folders.js,
 * under "tasks:<key of the data folder>", forgotten with it), and asked again on a click when the browser has
 * forgotten the permission. Which folder is connected is known to this browser only; nothing of it is written in
 * either folder. What the shell does with it is in main.js.
 *
 * Pure (tested in Node):
 *   storeKey(folderKey)       the key it is remembered under
 *   available(ctx)            whether one can be had here: in the demonstration, or a browser that can choose a folder
 *   repository(storage)       a repository that reads and writes only what TABS keeps in a folder (INT-0002)
 *   me(m, person, there)      the person of the tasks folder's model `there` with the reference of `person` of `m`: the id
 *                             or null (INT-0008)
 *   relation(data, handle)    what a chosen folder is to the data folder: 'same', 'inside' (in one of the folders the
 *                             application keeps its files in) or null
 *   limits.answer             how long the folder may take over one file before it counts as not answering
 * Browser:
 *   choose()                  the handle chosen now, null when the person closes the chooser. Called from a click.
 *   allowed(handle, ask)      may it be read and written? `ask`: ask the person (from a click)
 *   storageOf(handle), remembered(folderKey), remember(folderKey, handle), forget(folderKey)
 */
// @relation(INT-0007, scope=file)
// @relation(INT-0008, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports, CM = root.CM;
  var api = factory(root, node ? require('../storage.js') : CM.storage, node ? require('./folders.js') : CM.folders,
    node ? require('../repo.js') : CM.repo, node ? require('../util.js') : CM.util, node ? require('../domain/names.js') : CM.names);
  if (node) module.exports = api;
  else CM.tasksFolder = api;
})(typeof self !== 'undefined' ? self : globalThis, function (root, ST, FOLDERS, REPO, U, N) {
  'use strict';

  var KINDS = ['settings', 'people', 'lists', 'task'];

  function storeKey(folderKey) { return 'tasks:' + String(folderKey); }

  // @relation(INT-0007, scope=function)
  function available(ctx) { return !!(ctx && (ctx.demo || ST.canPick)); }

  // How long a tasks folder may take over one file or one listing before it counts as not answering, in milliseconds.
  var limits = { answer: 30000 };

  // The storage with each of its operations given up after that time: a share that is away may never answer, and what
  // waits for it would never end (INT-0009). A write given up may still arrive: the next reading shows it.
  // @relation(INT-0009, scope=function)
  function answering(storage) {
    ['list', 'read', 'readBytes', 'write', 'remove'].forEach(function (name) {
      var does = storage[name];
      if (typeof does !== 'function') return;
      storage[name] = function () {
        var args = arguments, timer;
        return Promise.race([does.apply(storage, args), new Promise(function (resolve, reject) {
          timer = setTimeout(function () { reject(new Error('the folder “' + storage.name + '” did not answer')); }, limits.answer);
          if (timer && timer.unref) timer.unref(); // Node: it does not keep the tests running
        })]).finally(function () { clearTimeout(timer); });
      };
    });
    return storage;
  }

  // @relation(INT-0002, scope=function)
  function repository(storage) {
    answering(storage).what = 'tasks folder'; // in the messages: it is not the data folder that is gone
    return new REPO.Repo(storage, { only: KINDS });
  }

  // By the reference, as a link to a person is (LNK-0003): blanks and capitals aside, the first by id when two people
  // have it. A person without one is nobody there.
  // @relation(INT-0008, scope=function)
  function me(m, person, there) {
    var p = person ? m.person.get(person) : null, want = p ? N.name_key(p.ref) : '';
    if (!want) return null;
    var found = there.people.filter(function (x) { return N.name_key(x.ref) === want; }).sort(function (a, b) { return U.compareIds(a.id, b.id); })[0];
    return found ? found.id : null;
  }

  // @relation(INT-0007, scope=function)
  async function relation(data, handle) {
    if (!data || !handle) return null;
    if (await data.isSameEntry(handle)) return 'same';
    var at = await data.resolve(handle);
    return at && at.length && REPO.FOLDERS.indexOf(U.fold(at[0])) >= 0 ? 'inside' : null;
  }

  /* ---------- browser only ---------- */

  async function choose() {
    if (typeof root.showDirectoryPicker !== 'function') throw new Error('This browser can\'t open a second folder: use Chrome or Edge.');
    try {
      return await root.showDirectoryPicker({ mode: 'readwrite', id: 'contractmgr-tasks' });
    } catch (e) {
      if (e && e.name === 'AbortError') return null;
      throw e;
    }
  }

  // @relation(INT-0007, scope=function)
  async function allowed(handle, ask) {
    try {
      if ((await handle.queryPermission({ mode: 'readwrite' })) === 'granted') return true;
      return !!ask && (await handle.requestPermission({ mode: 'readwrite' })) === 'granted';
    } catch (e) { return false; }
  }

  function storageOf(handle) { return new ST.FolderStorage(handle); }

  // The handle remembered for a data folder, or null: none, or a browser that could not use it.
  async function remembered(folderKey) {
    if (!ST.canPick) return null;
    var r = await FOLDERS.get(storeKey(folderKey));
    return r && r.handle ? r.handle : null;
  }
  function remember(folderKey, handle) { return FOLDERS.put(storeKey(folderKey), { name: handle.name, handle: handle }); }
  function forget(folderKey) { return FOLDERS.drop(storeKey(folderKey)); }

  return { KINDS: KINDS, limits: limits, storeKey: storeKey, available: available, repository: repository, me: me, relation: relation,
    choose: choose, allowed: allowed, storageOf: storageOf, remembered: remembered, remember: remember, forget: forget };
});
