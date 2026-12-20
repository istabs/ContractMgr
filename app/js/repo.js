/*
 * The repository: reads every file of the data folder into the model (model.js), and writes the files the services
 * give it, never one changed by somebody else since it was read (STO-0006).
 *
 *   repo.load()               read the whole folder; repo.model is the result, repo.model.problems what was wrong
 *   repo.save(changes, opts)  write files in the given order: [{kind, id, data}] (toml-io's kinds; id for contracts and
 *                             tenders), [{kind: 'image', id, ext, bytes}] (a new picture) or [{kind, id, remove: true}];
 *                             then repo.model is rebuilt from what was written
 *   repo.refresh()            read again the files changed, added or removed outside (when the window gets the focus)
 *
 * A file is "changed outside" when its text is not the text this repository last read or wrote: the time of a file
 * is only a hint (a synchronisation client may touch it without a change, or change it within the same millisecond).
 * Before writing anything, save() checks every file it is about to write; if one was changed it throws a RepoError
 * with code 'conflict' and writes nothing; {force: true} overwrites (the person chose to). A file with an error
 * (model.blocked) is not written, or the part that was not understood would be lost (code 'blocked'). When a write
 * fails after others succeeded, the model keeps what was written and the error has code 'partial' with the paths
 * written and the one that failed: the services write in an order that leaves a readable folder (Data Format).
 * Nothing changes the records of repo.model: the services build new data and save() replaces the model.
 *
 * load, refresh and save run one at a time, in the order they were called. A save is built from the model of the
 * moment it is called (or opts.base): when another save, load or refresh has replaced that model by the time its
 * turn comes, it throws code 'stale' and writes nothing, so two actions at once (a double click) never lose one.
 */
// @relation(STO-0006, scope=file)
// @relation(STO-0020, scope=file)
// @relation(STO-0014, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('./util.js') : root.CM.util, node ? require('./toml-io.js') : root.CM.tomlIo,
    node ? require('./model.js') : root.CM.model);
  if (node) module.exports = api;
  else (root.CM = root.CM || {}).repo = api;
})(typeof self !== 'undefined' ? self : globalThis, function (U, IO, M) {
  'use strict';

  var FOLDERS = ['contracts', 'tenders', 'images'];
  var PARALLEL = 16; // files read at once

  function RepoError(code, message, extra) {
    var e = new Error(message);
    e.name = 'RepoError';
    e.code = code;
    Object.keys(extra || {}).forEach(function (k) { e[k] = extra[k]; });
    Object.setPrototypeOf(e, RepoError.prototype);
    return e;
  }
  RepoError.prototype = Object.create(Error.prototype, { constructor: { value: RepoError } });

  // opts.now: () => milliseconds (the clock of new ids and moments); opts.random: n => n random bytes
  function Repo(storage, opts) {
    opts = opts || {};
    this.storage = storage;
    this.readOnly = !!storage.readOnly;
    this.clock = opts.now || function () { return Date.now(); };
    this.random = opts.random || null;
    this.files = new Map(); // path -> {text (null for a picture or a file too large), size, lastModified, parsed}
    this.folderProblems = [];
    this.model = M.build([]);
    this.queue = Promise.resolve();
  }

  // Run `fn` after everything queued before it, whether that succeeded or not.
  Repo.prototype._serial = function (fn) {
    var run = this.queue.then(fn);
    this.queue = run.then(function () {}, function () {});
    return run;
  };

  // A new id (STO-0012) and the moment now, in the format of the files.
  Repo.prototype.newId = function () { return U.newId(this.random, this.clock()); };
  Repo.prototype.instant = function () { return U.instantOf(new Date(this.clock())); };

  async function inBatches(items, fn) {
    for (var i = 0; i < items.length; i += PARALLEL) await Promise.all(items.slice(i, i + PARALLEL).map(fn));
  }

  // The paths of the folder the application reads, and the problems of its layout (a folder where a file should be).
  // @relation(STO-0014, scope=function)
  Repo.prototype._scan = async function () {
    var s = this.storage, paths = [], problems = [];
    var top = await s.list('');
    for (var i = 0; i < top.length; i++) {
      var e = top[i];
      if (e.kind === 'file') {
        if (IO.roleOf(e.name) !== 'ignore') paths.push(e.name);
      } else if (FOLDERS.indexOf(e.name) >= 0) {
        var inner = await s.list(e.name);
        inner.forEach(function (f) {
          var p = e.name + '/' + f.name;
          if (f.name.charAt(0) === '.') return;
          if (f.kind === 'dir') problems.push({ level: 'error', file: p, where: '', message: 'is a folder: the application reads no folder inside ' + e.name + '/, so what it holds is left out' });
          else if (IO.roleOf(p) !== 'ignore') paths.push(p);
        });
      } else if (IO.kindOf(e.name)) {
        problems.push({ level: 'error', file: e.name, where: '', message: 'is a folder, not a file' });
      }
    }
    return { paths: paths, problems: problems };
  };

  // One file read and understood: {text, size, lastModified, parsed}, or null when it is gone.
  Repo.prototype._readFile = async function (path) {
    if (IO.roleOf(path) === 'image') {
      var info = await this.storage.read(path, 0); // the bytes of a picture are read only when it is shown
      return info && { text: null, size: info.size, lastModified: info.lastModified, parsed: IO.imageFile(path) };
    }
    var r = await this.storage.read(path, IO.MAX_FILE);
    return r && { text: r.text, size: r.size, lastModified: r.lastModified, parsed: IO.parseFile(path, r.text) };
  };

  Repo.prototype._rebuild = function () {
    var parsed = [];
    this.files.forEach(function (f) { parsed.push(f.parsed); });
    var m = M.build(parsed);
    this.folderProblems.forEach(function (p) { m.problems.push(p); });
    this.model = m;
    return m;
  };

  // Read the whole folder.
  // @relation(STO-0014, scope=function)
  Repo.prototype.load = function () { return this._serial(this._load.bind(this)); };
  Repo.prototype._load = async function () {
    var self = this, scan = await this._scan(), files = new Map();
    await inBatches(scan.paths, async function (p) {
      var f = await self._readFile(p);
      if (f) files.set(p, f);
    });
    this.files = files;
    this.folderProblems = scan.problems;
    return this._rebuild();
  };

  // Read again what changed outside since the last load, refresh or save: a file whose time or size differs is read,
  // and counts as changed when its text does. Returns {changed, added, removed} (paths, sorted).
  // @relation(STO-0006, scope=function)
  Repo.prototype.refresh = function () { return this._serial(this._refresh.bind(this)); };
  Repo.prototype._refresh = async function () {
    var self = this, scan = await this._scan(), out = { changed: [], added: [], removed: [] };
    var now = new Set(scan.paths);
    this.files.forEach(function (f, p) { if (!now.has(p)) out.removed.push(p); });
    out.removed.forEach(function (p) { self.files.delete(p); });
    await inBatches(scan.paths, async function (p) {
      var known = self.files.get(p);
      if (!known) {
        var added = await self._readFile(p);
        if (added) { self.files.set(p, added); out.added.push(p); }
        return;
      }
      var stat = await self.storage.read(p, 0);
      if (!stat) { self.files.delete(p); out.removed.push(p); return; }
      if (stat.lastModified === known.lastModified && stat.size === known.size) return;
      var f = await self._readFile(p);
      if (!f) { self.files.delete(p); out.removed.push(p); return; }
      if (f.text !== known.text || known.text === null) out.changed.push(p);
      self.files.set(p, out.changed.indexOf(p) >= 0 ? f : Object.assign({}, known, { size: f.size, lastModified: f.lastModified }));
    });
    var problems = JSON.stringify(scan.problems) !== JSON.stringify(this.folderProblems);
    this.folderProblems = scan.problems;
    ['changed', 'added', 'removed'].forEach(function (k) { out[k].sort(); });
    if (out.changed.length || out.added.length || out.removed.length || problems) this._rebuild();
    return out;
  };

  // The first error of a file, for the message of a refused write.
  function firstError(m, path) {
    var p = m.problems.filter(function (x) { return x.file === path && x.level === 'error'; })[0];
    return p ? (p.where ? p.where + ' ' : '') + p.message : 'it could not be read';
  }

  // Write `changes` in order (see the top of this file). Returns the new model.
  // @relation(STO-0006, scope=function)
  // @relation(STO-0020, scope=function)
  Repo.prototype.save = function (changes, opts) {
    var base = (opts && opts.base) || this.model;
    return this._serial(this._save.bind(this, changes, opts, base));
  };
  Repo.prototype._save = async function (changes, opts, base) {
    var self = this, force = !!(opts && opts.force);
    if (base !== this.model) throw RepoError('stale', 'Another change was saved while this one was being made, so nothing was written. Try again.');
    if (this.readOnly) throw RepoError('read-only', 'The folder is open for reading only.');
    if (!changes || !changes.length) return this.model;
    // everything is checked before the first write: the paths, the texts, blocked files and conflicts
    var plan = changes.map(function (c) {
      if (c.kind === 'image') {
        if (!U.isId(c.id) || IO.IMAGE_EXTS.indexOf(c.ext) < 0 || !(c.bytes instanceof Uint8Array)) throw new Error('Not a picture: ' + c.id);
        return { path: 'images/' + c.id + '.' + c.ext, bytes: c.bytes };
      }
      var path = IO.pathOf(c.kind, c.id);
      if (c.remove) return { path: path, remove: true };
      if (self.model.blocked.has(path)) {
        throw RepoError('blocked', path + ' has a problem that must be fixed before the application writes it: ' + firstError(self.model, path) + '.', { paths: [path] });
      }
      return { path: path, text: IO.serialize(c.kind, c.data) };
    });
    var seen = new Set();
    plan.forEach(function (x) {
      if (seen.has(x.path)) throw RepoError('twice', x.path + ' is written twice in one save.');
      seen.add(x.path);
    });
    var conflicts = [];
    for (var i = 0; i < plan.length; i++) {
      var known = this.files.get(plan[i].path), now = await this.storage.read(plan[i].path, plan[i].bytes ? 0 : IO.MAX_FILE);
      if (plan[i].bytes) { if (now || known) conflicts.push(plan[i].path); continue; } // a picture is always a new file
      var knownText = known ? known.text : null, nowText = now ? now.text : null;
      if ((now && now.text === null) || nowText !== knownText) conflicts.push(plan[i].path);
    }
    if (conflicts.length && !force) {
      throw RepoError('conflict', (conflicts.length === 1 ? conflicts[0] + ' was' : conflicts.join(', ') + ' were') +
        ' changed outside the application since it was read. Reload to see the change, or overwrite it.', { paths: conflicts });
    }
    var written = [];
    try {
      for (var k = 0; k < plan.length; k++) {
        var x = plan[k];
        if (x.remove) {
          await this.storage.remove(x.path);
          this.files.delete(x.path);
        } else if (x.bytes) {
          var at = await this.storage.write(x.path, x.bytes);
          this.files.set(x.path, { text: null, size: x.bytes.length, lastModified: at, parsed: IO.imageFile(x.path) });
        } else {
          var lastModified = await this.storage.write(x.path, x.text);
          this.files.set(x.path, { text: x.text, size: new TextEncoder().encode(x.text).length, lastModified: lastModified, parsed: IO.parseFile(x.path, x.text) });
        }
        written.push(x.path);
      }
    } catch (e) {
      this._rebuild();
      var failed = plan[written.length].path;
      throw RepoError(written.length ? 'partial' : 'write', (written.length ? written.join(', ') + ' saved, but ' : '') + failed +
        ' could not be ' + (plan[written.length].remove ? 'removed' : 'saved') + ': ' + (e && e.message ? e.message : String(e)), { paths: written, failed: failed, cause: e });
    }
    return this._rebuild();
  };

  return { Repo: Repo, RepoError: RepoError, FOLDERS: FOLDERS };
});
