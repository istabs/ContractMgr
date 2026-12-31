/*
 * The repository: reads every file of the data folder into the model (model.js), and writes the files the services
 * give it, never one changed by somebody else since it was read (STO-0006).
 *
 *   repo.load()               read the whole folder; repo.model is the result, repo.model.problems what was wrong
 *   repo.save(changes, opts)  write files in the given order: [{kind, id, data}] (toml-io's kinds; id for contracts and
 *                             tenders and tasks), [{kind: 'image', id, ext, bytes}] (a new picture) or [{kind, id, remove: true}];
 *                             then repo.model is rebuilt from what was written
 *   repo.refresh(opts)        read again the files changed, added or removed outside (when the window gets the focus);
 *                             opts.hold: paths kept as last read (a save that checks its links first, STO-0039)
 *   repo.seen(kind, id)       the text last read of a file, or null: what a form keeps when it is drawn and gives back
 *                             with its save (opts.seen: {path: text}), so that the save is compared with what the form
 *                             was drawn from, whatever was read again meanwhile (STO-0050)
 *
 * A file is "changed outside" when its text is not the text this repository last read or wrote: the time of a file
 * is only a hint (a synchronisation client may touch it without a change, or change it within the same millisecond).
 * Before writing anything, save() checks every file it is about to write; if one was changed it throws a RepoError
 * with code 'conflict' and writes nothing; {force: true} overwrites (the person chose to), but never a file that holds
 * many records (settings.toml, people.toml, scopes.toml...: every kind of toml-io without an id): written over whole,
 * the records others added meanwhile, or a contract number they were given, would be lost for one name changed. That
 * conflict has overwrite: false, and the person reloads and makes the change again (STO-0044). A file with an error
 * (model.blocked) is not written, or the part that was not understood would be lost (code 'blocked'). When a write
 * fails after others succeeded, the model keeps what was written and the error has code 'partial' with the paths
 * written and the one that failed: the services write in an order that leaves a readable folder (Data Format).
 * "Overwrite" (force) writes over a change the application can show, never over a file it does not understand as it is
 * now (a newer version's, another encoding, too large, not TOML): that save is refused ('blocked', changed: true) and
 * the folder read again, so that the page shows the problem (STO-0049). Nor is anything saved to a name that another
 * file of the folder has in other capitals, nor where a problem of the folder itself is (STO-0048).
 * Nothing changes the records of repo.model: the services build new data and save() replaces the model.
 *
 * load, refresh and save run one at a time, in the order they were called. A save is built from the model of the
 * moment it is called (or opts.base): when another save, load or refresh has replaced that model by the time its
 * turn comes, it throws code 'stale' and writes nothing, so two actions at once (a double click) never lose one.
 * Other tabs of the browser have repositories of their own: the conflict check and the writes of a save run under a
 * lock they share (opts.lock, by default the browser's Web Locks), so of two tabs saving one file at the same instant
 * the second sees the first's write as a conflict (STO-0027).
 *
 * A load or a refresh either succeeds or changes nothing (STO-0024). A file the storage can't read (held by a
 * synchronisation client or an antivirus) does not stop the folder opening: it is an error of that file, blocked and
 * unread, and read again by the next refresh (STO-0025); a save that would write it refuses ('blocked', busy: true),
 * reads the folder again, and says to try again. A file whose problem depends on its path alone (a name that
 * is not an id, a file that is not the application's) is not read: only its size and time are asked (STO-0028, 0029).
 * Nothing larger than toml-io's MAX_FILE is written, or the application would refuse to read it back (STO-0026).
 * A data folder that is no longer there (the storage's 'gone'), or that had files and has none at all, is the
 * RepoError 'gone' of load, refresh and save: it is never shown, nor written, as an empty folder (STO-0037).
 */
// @relation(STO-0006, scope=file)
// @relation(STO-0020, scope=file)
// @relation(STO-0014, scope=file)
// @relation(STO-0024, scope=file)
// @relation(STO-0025, scope=file)
// @relation(STO-0026, scope=file)
// @relation(STO-0027, scope=file)
// @relation(STO-0028, scope=file)
// @relation(STO-0037, scope=file)
// @relation(STO-0044, scope=file)
// @relation(STO-0048, scope=file)
// @relation(STO-0049, scope=file)
// @relation(STO-0050, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('./util.js') : root.CM.util, node ? require('./toml-io.js') : root.CM.tomlIo,
    node ? require('./model.js') : root.CM.model);
  if (node) module.exports = api;
  else (root.CM = root.CM || {}).repo = api;
})(typeof self !== 'undefined' ? self : globalThis, function (U, IO, M) {
  'use strict';

  var PARALLEL = 16; // files read at once
  var MAX_CALENDAR = 64 * 1024 * 1024; // bytes: more than the calendar of any folder
  var LOCK_NAME = 'contractmgr2-save'; // the Web Lock every tab of this origin takes to save

  function RepoError(code, message, extra) {
    var e = new Error(message);
    e.name = 'RepoError';
    e.code = code;
    Object.keys(extra || {}).forEach(function (k) { e[k] = extra[k]; });
    Object.setPrototypeOf(e, RepoError.prototype);
    return e;
  }
  RepoError.prototype = Object.create(Error.prototype, { constructor: { value: RepoError } });

  function reasonOf(e) { return String(e && e.message ? e.message : e && e.name ? e.name : e).replace(/\.$/, ''); }

  // The lock shared by the tabs of the browser: runs `fn` (async) when no other tab holds it. Without the Web Locks
  // API (Node, older browsers) it runs `fn` at once.
  // @relation(STO-0027, scope=function)
  function browserLock(fn) {
    var nav = typeof navigator !== 'undefined' ? navigator : null;
    if (nav && nav.locks && typeof nav.locks.request === 'function') return nav.locks.request(LOCK_NAME, function () { return fn(); });
    return fn();
  }

  // opts.now: () => milliseconds (the clock of new ids and moments); opts.random: n => n random bytes;
  // opts.lock: fn => a promise of fn() run while no other tab saves (browserLock by default); opts.only: the kinds of
  // file this repository reads and writes (a folder of tasks of its own: settings, people, lists, task and journal), all by default
  function Repo(storage, opts) {
    opts = opts || {};
    this.storage = storage;
    this.readOnly = !!storage.readOnly;
    this.clock = opts.now || function () { return Date.now(); };
    this.random = opts.random || null;
    this.lock = opts.lock || browserLock;
    this.only = opts.only || null; // @relation(INT-0002, scope=line)
    // path -> {text, size, lastModified, parsed, pathOnly, unreadable}: text is null for a picture, a file too large,
    // a file read by its path only (pathOnly) and a file the storage could not read (unreadable, size and time null)
    this.files = new Map();
    this.folderProblems = [];
    this.journals = new Set(); // the ids of the tasks that have a journal: their files are known by name, and not read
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

  // The text last read (or written) of the file of a record, null when there is none: see the top of this file.
  // @relation(STO-0050, scope=function)
  Repo.prototype.seen = function (kind, id) {
    var f = this.files.get(IO.pathOf(kind, id));
    return f && typeof f.text === 'string' ? f.text : null;
  };

  // The problem of the folder's layout that concerns `path` (Tasks for tasks, a file named tasks), if any (STO-0048).
  function folderProblem(problems, path) {
    return problems.filter(function (p) {
      var at = U.fold(p.file);
      return path === at || path.indexOf(at + '/') === 0;
    })[0];
  }

  async function inBatches(items, fn) {
    for (var i = 0; i < items.length; i += PARALLEL) await Promise.all(items.slice(i, i + PARALLEL).map(fn));
  }

  // The paths of the folder the application reads, and the problems of its layout (a folder where a file should be).
  // @relation(STO-0014, scope=function)
  // The data folder itself gone (moved, renamed, deleted, a drive not connected) is a RepoError 'gone': the folder is
  // never taken for an empty one (STO-0037).
  // @relation(STO-0037, scope=function)
  Repo.prototype._scan = async function () {
    var s = this.storage, only = this.only, paths = [], journals = new Set(), problems = [], top;
    var folders = IO.FOLDERS.filter(function (p) { return !only || /^tasks(\/|$)/.test(p); });
    try { top = await s.list(''); } catch (e) {
      if (e && e.code === 'gone') throw RepoError('gone', e.message, { paths: [], cause: e });
      throw e;
    }
    // the folder `dir` and, inside it, those of IO.FOLDERS; another folder at the top is not the application's
    var walk = async function (dir, entries) {
      for (var i = 0; i < entries.length; i++) {
        var e = entries[i], p = dir ? dir + '/' + e.name : e.name;
        if (e.name.charAt(0) === '.') continue;
        if (e.kind === 'file') {
          if (folders.indexOf(p) >= 0) problems.push({ level: 'error', file: p, where: '', message: 'is a file, not a folder: no ' + (p === 'tasks/journal' ? 'journal of a task' : 'record') + ' can be kept there until it is moved away' });
          else if (IO.roleOf(p, only) === 'journal') journals.add(IO.kindOf(p).id);
          else if (IO.roleOf(p, only) !== 'ignore') paths.push(p);
        } else if (folders.indexOf(p) >= 0) {
          var inside;
          try { inside = await s.list(p); } catch (x) {
            // the journals are known by their names alone, and no task waits for them: the folder is read without them
            // @relation(TSK-0016, scope=line)
            if (p !== 'tasks/journal' || (x && x.code === 'gone')) throw x;
            problems.push({ level: 'error', file: p, where: '', message: 'could not be listed (' + reasonOf(x) + '): the journals of the tasks are not read or written until it can be' });
            continue;
          }
          await walk(p, inside);
        }
        else if (IO.kindOf(p) && IO.kindOf(p).id === null && IO.roleOf(p, only) !== 'ignore') problems.push({ level: 'error', file: p, where: '', message: 'is a folder, not a file' });
        // "Tasks" for "tasks": a file system that ignores case would write into it what this reading never lists
        else if (folders.indexOf(U.fold(p)) >= 0) problems.push({ level: 'error', file: p, where: '', message: 'is the folder ' + U.fold(p) + ' written with other capitals, so what it holds is not read: rename it to ' + U.fold(p) });
        else if (dir) problems.push({ level: 'error', file: p, where: '', message: 'is a folder: the application reads no folder inside ' + dir + '/' + (dir === 'tasks' ? ' but its own' : '') + ', so what it holds is left out' });
      }
    };
    await walk('', top);
    // "empty": nothing the application reads, as in a new folder where Finder or Explorer left .DS_Store or desktop.ini
    // of a folder read for its tasks only, which may have files of others, nothing at all. A journal alone is no record
    return { paths: paths, journals: journals, problems: problems, empty: only ? !top.length : !paths.length && !problems.length };
  };

  // One file read and understood: {text, size, lastModified, parsed, ...} (see this.files), or null when it is gone.
  // Never throws for a file the storage can't read: a TOML file is then an error of its own, read again by the next
  // refresh (STO-0025); a picture or a file read by its path only is known without its content anyway.
  // @relation(STO-0025, scope=function)
  // @relation(STO-0028, scope=function)
  Repo.prototype._readFile = async function (path) {
    var role = IO.roleOf(path, this.only), r;
    try {
      // the bytes of a picture are read only when it is shown; a file reported by its path is never read
      r = await this.storage.read(path, role === 'toml' ? IO.MAX_FILE : 0);
    } catch (e) {
      if (role === 'toml') return { text: null, size: null, lastModified: null, unreadable: true, parsed: IO.unreadableFile(path, reasonOf(e)) };
      r = { size: null, lastModified: null };
    }
    if (!r) return null;
    var f = { text: null, size: r.size, lastModified: r.lastModified };
    if (role === 'image') f.parsed = IO.imageFile(path);
    else if (r.notText) f.parsed = IO.notTextFile(path);
    else if (role === 'report') { f.pathOnly = true; f.parsed = IO.pathFile(path); }
    else { f.text = r.text; f.parsed = IO.parseFile(path, r.text); }
    return f;
  };

  // Is what was read now the same as what was known? Text against text; a file read by its path only is always the
  // same (its problem depends on the path); a picture, a file too large or one that could not be read is not, unless
  // it still can't be read for the same reason.
  function sameContent(known, f) {
    if (known.pathOnly) return true;
    if (known.unreadable || f.unreadable) return !!(known.unreadable && f.unreadable) && JSON.stringify(known.parsed.problems) === JSON.stringify(f.parsed.problems);
    return known.text !== null && f.text === known.text;
  }

  function sameSet(a, b) { return a.size === b.size && Array.from(a).every(function (x) { return b.has(x); }); }

  // A folder that had files and now has none at all is gone, not emptied (STO-0037).
  // @relation(STO-0037, scope=function)
  Repo.prototype._notEmptied = function (scan) {
    if (scan.empty && this.files.size) {
      throw RepoError('gone', 'The ' + (this.storage.what || 'data folder') + ' "' + this.storage.name + '" has no file any more: it was moved, renamed or deleted, or ' +
        'another folder is now where it was. Put it back, or choose it again where it is now.', { paths: [] });
    }
  };

  // The model of `files` with the problems of the folder's layout; nothing of the repository changes until it is built.
  // @relation(STO-0024, scope=function)
  Repo.prototype._commit = function (files, folderProblems, journals) {
    var parsed = [];
    files.forEach(function (f) { parsed.push(f.parsed); });
    var m = M.build(parsed, journals);
    folderProblems.forEach(function (p) { m.problems.push(p); });
    this.files = files;
    this.folderProblems = folderProblems;
    this.journals = journals;
    this.model = m;
    return m;
  };
  Repo.prototype._rebuild = function () { return this._commit(this.files, this.folderProblems, this.journals); };

  // Read the whole folder. If it fails (the folder can't be listed) the repository is left as it was.
  // @relation(STO-0014, scope=function)
  // @relation(STO-0024, scope=function)
  Repo.prototype.load = function () { return this._serial(this._load.bind(this)); };
  Repo.prototype._load = async function () {
    var self = this, scan = await this._scan(), files = new Map();
    await inBatches(scan.paths, async function (p) {
      var f = await self._readFile(p);
      if (f) files.set(p, f);
    });
    return this._commit(files, scan.problems, scan.journals);
  };

  // Read again what changed outside since the last load, refresh or save: a file whose time or size differs is read,
  // and counts as changed when its text does; a file that could not be read is always read again. Returns {changed,
  // added, removed} (paths, sorted). The new state is built aside and replaces the old one only at the end, so a
  // refresh that fails changes nothing: the files keep the texts last read, and a save still sees a change made
  // outside as a conflict (STO-0024).
  // Neither load nor refresh takes the lock of the tabs: they only read, a file is replaced whole when it is written
  // (createWritable writes aside and swaps on close), and what they read is checked again under the lock by the next
  // save; holding every tab's saves while a whole folder is read would only make them wait.
  // @relation(STO-0006, scope=function)
  // @relation(STO-0024, scope=function)
  // @relation(STO-0025, scope=function)
  // A folder that had files and now has none at all is taken for one that is gone, not emptied: a synchronisation
  // client or a person can put an empty folder where the data folder was (STO-0037); loading it again opens it.
  // `opts.hold`: paths whose text is kept as it was last read, unread: a save that reads the folder again before it
  // checks its links (STO-0039) still compares the file it writes with the text its form was drawn from (STO-0035).
  // @relation(STO-0037, scope=function)
  // @relation(STO-0039, scope=function)
  Repo.prototype.refresh = function (opts) { return this._serial(this._refresh.bind(this, opts)); };
  Repo.prototype._refresh = async function (opts) {
    var self = this, scan = await this._scan(), out = { changed: [], added: [], removed: [] };
    var hold = new Set((opts && opts.hold) || []);
    this._notEmptied(scan);
    var old = this.files, next = new Map(), now = new Set(scan.paths);
    old.forEach(function (f, p) {
      if (hold.has(p)) next.set(p, f); // as it was read, whatever the folder holds now
      else if (!now.has(p)) out.removed.push(p);
    });
    await inBatches(scan.paths, async function (p) {
      if (hold.has(p)) return;
      var known = old.get(p), f;
      if (!known) {
        f = await self._readFile(p);
        if (f) { next.set(p, f); out.added.push(p); }
        return;
      }
      if (!known.unreadable) {
        var stat;
        try { stat = await self.storage.read(p, 0); } catch (e) { stat = { failed: true }; } // read it whole: see _readFile
        if (!stat) { out.removed.push(p); return; }
        if (!stat.failed && stat.lastModified === known.lastModified && stat.size === known.size) { next.set(p, known); return; }
      }
      f = await self._readFile(p);
      if (!f) { out.removed.push(p); return; }
      if (sameContent(known, f)) next.set(p, Object.assign({}, known, { size: f.size, lastModified: f.lastModified }));
      else { next.set(p, f); out.changed.push(p); }
    });
    var problems = JSON.stringify(scan.problems) !== JSON.stringify(this.folderProblems) || !sameSet(scan.journals, this.journals);
    ['changed', 'added', 'removed'].forEach(function (k) { out[k].sort(); });
    if (out.changed.length || out.added.length || out.removed.length || problems) this._commit(next, scan.problems, scan.journals);
    else { this.files = next; this.folderProblems = scan.problems; } // only times and sizes are new: the model stays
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
  // @relation(STO-0026, scope=function)
  // @relation(STO-0027, scope=function)
  Repo.prototype.save = function (changes, opts) {
    var base = (opts && opts.base) || this.model;
    return this._serial(this._save.bind(this, changes, opts, base));
  };
  Repo.prototype._save = async function (changes, opts, base) {
    var self = this, force = !!(opts && opts.force);
    if (base !== this.model) throw RepoError('stale', 'The ' + (this.storage.what || 'data folder') + ' was read again or another change was saved while this one was being made, so nothing was written. Try again.');
    if (this.readOnly) throw RepoError('read-only', 'The folder is open for reading only.');
    if (!changes || !changes.length) return this.model;
    // a file to write that the storage could not read just now (another program held it) is not known, so it is not
    // written; it is read again at once, so that trying again works as soon as the other program lets go (STO-0025)
    var busy = changes.filter(function (c) {
      if (c.kind === 'image' || c.remove) return false;
      var known = self.files.get(IO.pathOf(c.kind, c.id));
      return !!(known && known.unreadable);
    }).map(function (c) { return IO.pathOf(c.kind, c.id); });
    if (busy.length) {
      try { await this._refresh(); } catch (e) { /* the next refresh reads it again */ }
      throw RepoError('blocked', busy[0] + ' could not be read just now, so nothing was saved: another program, such as a synchronisation ' +
        'client, may be using it. Try again in a moment.', { paths: busy, busy: true });
    }
    // a problem of the folder itself (Tasks for tasks, a file named tasks) means that what is written there may never
    // be read again: on a disk that ignores case it would go into the folder this reading does not list (STO-0048)
    // @relation(STO-0048, scope=line)
    // nor to a name another file has in other capitals (People.toml): a disk that ignores capitals would give that
    // file for this name, and "overwrite" would write over what was never read
    var twins = new Map();
    this.files.forEach(function (f, p) { if (p !== U.fold(p)) twins.set(U.fold(p), p); });
    changes.forEach(function (c) {
      if (self.only && self.only.indexOf(c.kind) < 0) throw new Error('Not a file of this folder: ' + c.kind);
      var path = c.kind === 'image' ? 'images/' + c.id + '.' + c.ext : IO.pathOf(c.kind, c.id), wrong = folderProblem(self.folderProblems, path);
      if (wrong) throw RepoError('blocked', path + ' can\'t be saved: ' + wrong.file + ' ' + wrong.message + '.', { paths: [wrong.file] });
      var twin = twins.get(U.fold(path));
      if (twin && twin !== path) {
        throw RepoError('blocked', path + ' can\'t be saved: ' + twin + ' is the same file written with other capitals, and a disk that ignores capitals ' +
          'would write over it. Rename it first.', { paths: [twin] });
      }
    });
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
      var text = IO.serialize(c.kind, c.data);
      if (IO.overLimit(text)) { // the reader would refuse it (STO-0014), and the record would leave the model
        throw RepoError('too-large', path + ' would be larger than ' + IO.MAX_FILE / 1024 / 1024 + ' MB, the most a file of the data folder can hold, so nothing was saved. ' +
          (c.id ? 'Make the notes or the journal entries of this record shorter, or delete entries that are no longer needed.' : 'Delete entries that are no longer needed.'), { paths: [path] });
      }
      return { path: path, text: text };
    });
    var seen = new Set();
    plan.forEach(function (x) {
      if (seen.has(x.path)) throw RepoError('twice', x.path + ' is written twice in one save.');
      seen.add(x.path);
    });
    return this._locked(function () { return self._write(plan, force, (opts && opts.seen) || null); });
  };

  // `fn` (async) while no other tab saves.
  // @relation(STO-0027, scope=function)
  Repo.prototype._locked = async function (fn) {
    var entered = false;
    try {
      return await this.lock(function () { entered = true; return fn(); });
    } catch (e) {
      if (entered) throw e;
      throw RepoError('lock', 'The other tabs of this folder could not be held back while saving, so nothing was written: ' + reasonOf(e) + '. Try again.', { paths: [], cause: e });
    }
  };

  // The conflict check and the writes of a save, under the lock of the tabs.
  // @relation(STO-0006, scope=function)
  // @relation(STO-0020, scope=function)
  Repo.prototype._write = async function (plan, force, seen) {
    var conflicts = [], removed = [], whole = [], created = false, unknown = [], why = '';
    for (var i = 0; i < plan.length; i++) {
      var known = this.files.get(plan[i].path), now;
      try { now = await this.storage.read(plan[i].path, plan[i].bytes ? 0 : IO.MAX_FILE); } catch (e) {
        throw RepoError('write', plan[i].path + ' could not be read to check it before saving, so nothing was saved: ' + reasonOf(e), { paths: [], failed: plan[i].path, cause: e });
      }
      if (!now && !known) created = true;
      if (plan[i].bytes) { if (now || known) conflicts.push(plan[i].path); continue; } // a picture is always a new file
      var knownText = known ? known.text : null, nowText = now ? now.text : null;
      if ((now && now.text === null) || nowText !== knownText) {
        conflicts.push(plan[i].path);
        if (!now && known) removed.push(plan[i].path);
        else if (now) {
          // as it is now, would the application read it whole? (STO-0049)
          var found = now.notText ? IO.notTextFile(plan[i].path) : IO.parseFile(plan[i].path, now.text);
          if (found.blocked) {
            if (!unknown.length) why = firstError({ problems: found.problems }, plan[i].path);
            unknown.push(plan[i].path);
          // a file of many records that is there; one deleted outside holds nothing to lose, and may be written again
          } else if (found.id === null) whole.push(plan[i].path);
        }
      } else if (seen && Object.prototype.hasOwnProperty.call(seen, plan[i].path) && seen[plan[i].path] !== knownText) {
        // as the folder has it, but not as the form was drawn from it: it was read again meanwhile, by another action
        // or when the window got the focus, and what the form shows is the older text
        // @relation(STO-0050, scope=line)
        conflicts.push(plan[i].path);
      }
    }
    // a file removed outside may be the whole folder gone: say so, rather than offer to write it again; and a new file
    // is not written into a folder put in its place (STO-0037)
    if (removed.length || created) {
      var scan = await this._scan();
      this._notEmptied(scan);
      // a new file, or one deleted outside and written again, is not written either where a problem of the folder appeared since the last reading (STO-0048)
      for (var j = 0; j < plan.length; j++) {
        if (plan[j].remove) continue;
        var wrong = folderProblem(scan.problems, plan[j].path);
        if (!wrong) continue;
        try { await this._refresh(); } catch (e) { /* the next refresh reads it again */ }
        throw RepoError('blocked', plan[j].path + ' can\'t be saved: ' + wrong.file + ' ' + wrong.message + '.', { paths: [wrong.file], changed: true });
      }
    }
    // what a file holds now is not understood: writing over it, asked or not, would lose what this version of the
    // application can't even show. Nothing is written, and the folder is read again so that the page shows the problem
    // @relation(STO-0049, scope=line)
    if (unknown.length) {
      try { await this._refresh(); } catch (e) { /* the next refresh reads it again */ }
      throw RepoError('blocked', unknown[0] + ' was changed outside the application and is no longer understood (' + why + '), so nothing was saved, and it ' +
        'is not written over. Fix that file first.', { paths: unknown, changed: true });
    }
    // asked or not, a file of many records is not written over
    // @relation(STO-0044, scope=line)
    if (whole.length) {
      var one = whole.length === 1;
      throw RepoError('conflict', whole.join(', ') + (one ? ' was' : ' were') + ' changed outside the application since ' + (one ? 'it was' : 'they were') +
        ' read. ' + (one ? 'It holds' : 'They hold') + ' many records, so ' + (one ? 'it is' : 'they are') +
        ' not written over: reload to see the change, then make yours again.', { paths: whole, removed: [], overwrite: false });
    }
    if (conflicts.length && !force) {
      // a file deleted outside is said so: overwriting writes it again (F10)
      var all = removed.length === conflicts.length;
      throw RepoError('conflict', (conflicts.length === 1 ? conflicts[0] + ' was' : conflicts.join(', ') + ' were') +
        (all ? ' deleted outside the application since ' + (conflicts.length === 1 ? 'it was' : 'they were') + ' read. Reload to see ' +
          (conflicts.length === 1 ? 'it' : 'them') + ' gone, or overwrite to write ' + (conflicts.length === 1 ? 'it' : 'them') + ' again.'
          : ' changed outside the application since it was read. Reload to see the change, or overwrite it.'), { paths: conflicts, removed: removed, overwrite: true });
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

  // Write tasks/calendar.ics, which is no record: nothing reads it back, and what it held is not asked about, unless it is
  // not a calendar of the tasks. Returns false, and writes nothing, when `same(what it holds, text)`.
  // Used by the alerts (T6).
  // @relation(STO-0048, scope=function)
  Repo.prototype.saveCalendar = function (text, same) { return this._serial(this._saveCalendar.bind(this, text, same)); };
  Repo.prototype._saveCalendar = async function (text, same) {
    var self = this, path = IO.CALENDAR;
    if (this.readOnly) throw RepoError('read-only', 'The folder is open for reading only.');
    return this._locked(async function () {
      var scan = await self._scan(), now;
      self._notEmptied(scan);
      var wrong = folderProblem(scan.problems, path);
      if (wrong) throw RepoError('blocked', path + ' can\'t be saved: ' + wrong.file + ' ' + wrong.message + '.', { paths: [wrong.file] });
      try {
        now = await self.storage.read(path, MAX_CALENDAR);
      } catch (e) {
        throw RepoError('write', path + ' could not be read to check it before saving, so nothing was saved: ' + reasonOf(e), { paths: [], failed: path, cause: e });
      }
      if (now && (now.text === null || (now.text.trim() && now.text.indexOf('PRODID:-//TABS//') < 0))) {
        throw RepoError('blocked', path + ' is not a calendar of the tasks that this application wrote, so it was not written over. Move it away first.', { paths: [path] });
      }
      if (now && same(now.text, text)) return false;
      try {
        await self.storage.write(path, text);
      } catch (e) {
        throw RepoError('write', path + ' could not be saved: ' + (e && e.message ? e.message : String(e)), { paths: [], failed: path, cause: e });
      }
      return true;
    });
  };

  return { Repo: Repo, RepoError: RepoError, FOLDERS: IO.FOLDERS };
});
