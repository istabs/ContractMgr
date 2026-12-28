// A stand-in of IndexedDB for idb.js: one store, transactions in order, a transaction whose handler throws written not
// at all. `fail`: 'open', 'write' or 'silent' (no answer) makes it fail that way.
function fakeIndexedDB() {
  const db = { data: new Map(), writes: 0, fail: null };
  let queue = Promise.resolve(), created = false;
  db.indexedDB = {
    open() {
      const req = {};
      if (db.fail === 'silent') return req;
      setImmediate(() => {
        if (db.fail === 'open') { req.error = new Error('refused'); req.onerror(); return; }
        req.result = {
          createObjectStore() { created = true; }, close() {},
          transaction(store, mode) {
            const tx = {}, jobs = [], changes = new Map();
            const add = (fn) => { const r = {}; jobs.push(() => { r.result = fn(); if (r.onsuccess) r.onsuccess(); }); return r; };
            tx.objectStore = () => ({
              get: (k) => add(() => structuredClone(changes.has(k) ? changes.get(k) : db.data.get(k))),
              put: (v, k) => { if (mode !== 'readwrite') throw new Error('read only'); const c = structuredClone(v); return add(() => { changes.set(k, c); }); }
            });
            queue = queue.then(() => new Promise((next) => setImmediate(() => {
              try {
                while (jobs.length) jobs.shift()();
                if (changes.size && db.fail === 'write') throw new Error('full');
                changes.forEach((v, k) => { db.data.set(k, v); db.writes++; });
                tx.oncomplete();
              } catch (e) { tx.error = e; tx.onabort(); }
              next();
            })));
            return tx;
          }
        };
        if (!created) req.onupgradeneeded();
        req.onsuccess();
      });
      return req;
    }
  };
  return db;
}
module.exports = { fakeIndexedDB };
