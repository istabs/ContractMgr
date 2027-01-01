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
 *   repo.journal(id)          the journal of a task, read now: {data, problems, blocked, waiting} (TSK-0016)
 *   repo.changeJournal(id, fn)  write it as fn(what it holds now) returns it; a journal with nothing left is removed
 *   repo.removeJournal(id)    removes the journal of a task that was deleted, whatever it holds
 *   repo.unnoted              Map id -> {lines, why, tried: how many of them were tried before}: what could not be
 *                             written in the journal of a task that was saved; tried again with every save and refresh
 *                             (TSK-0018). With no lines: the reason why a change could not be told, kept until the
 *                             next save
 *
 * A change of save() to a task may have `note`: a function that is given the task as the folder had it when it was
 * written (null for a new one) and as it was saved, and returns the lines for its journal. The journal is written after
 * the task, as the folder has it at that moment with the lines added, so it is never in conflict; and it never makes a
 * save fail.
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
    node ? require('./model.js') : root.CM.model,
    // TABS's, which a page loads after this file (tabs-bridge.js): asked for when a journal is written
    node ? function () { return require('./domain/tasks/journal.js'); } : function () { return root.TABS.taskJournal; });
  if (node) module.exports = api;
  else (root.CM = root.CM || {}).repo = api;
})(typeof self !== 'undefined' ? self : globalThis, function (U, IO, M, J) {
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
    this.unnoted = new Map();
    this.unsure = new Map(); // id -> what was to be written of a task whose write failed and that could not be read back: see _write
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

  // The names of `files` that have capitals, by the name a disk that ignores them knows them by (STO-0048).
  function twinsOf(files) {
    var twins = new Map();
    files.forEach(function (f, p) { if (p !== U.fold(p)) twins.set(U.fold(p), p); });
    return twins;
  }
  function refuseTwin(twins, path) {
    var twin = twins.get(U.fold(path));
    if (twin && twin !== path) {
      throw RepoError('blocked', path + ' can\'t be saved: ' + twin + ' is the same file written with other capitals, and a disk that ignores capitals ' +
        'would write over it. Rename it first.', { paths: [twin] });
    }
  }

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
  Repo.prototype.refresh = function (opts) {
    var self = this;
    return this._serial(async function () {
      var out = await self._refresh(opts);
      await self._noteAgain();
      return out;
    });
  };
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
    // a journal is written with what it holds, by what knows its task: as a file of a save it would be written over
    // unread, or removed whatever it holds
    // @relation(INT-0016, scope=line)
    (changes || []).forEach(function (c) {
      if (c.kind !== 'journal') return;
      var path = IO.pathOf('journal', c.id);
      throw RepoError('blocked', path + ' is the journal of a task, which is not saved as a file, so nothing was saved.', { paths: [path] });
    });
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
    var twins = twinsOf(this.files);
    changes.forEach(function (c) {
      if (self.only && self.only.indexOf(c.kind) < 0) throw new Error('Not a file of this folder: ' + c.kind);
      var path = c.kind === 'image' ? 'images/' + c.id + '.' + c.ext : IO.pathOf(c.kind, c.id), wrong = folderProblem(self.folderProblems, path);
      if (wrong) throw RepoError('blocked', path + ' can\'t be saved: ' + wrong.file + ' ' + wrong.message + '.', { paths: [wrong.file] });
      refuseTwin(twins, path);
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
      // `task`: a contract may have the same id
      return { path: path, text: text, task: c.kind === 'task' ? c.id : null, note: c.kind === 'task' && typeof c.note === 'function' ? c.note : null };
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
    var said = new Map(); // the reasons without lines, which this save ends if it writes something (TSK-0018)
    this.unnoted.forEach(function (x, id) { if (!x.lines.length) said.set(id, x); });
    for (var i = 0; i < plan.length; i++) {
      var known = this.files.get(plan[i].path), now;
      try { now = await this.storage.read(plan[i].path, plan[i].bytes ? 0 : IO.MAX_FILE); } catch (e) {
        throw RepoError('write', plan[i].path + ' could not be read to check it before saving, so nothing was saved: ' + reasonOf(e), { paths: [], failed: plan[i].path, cause: e });
      }
      if (!now && !known) created = true;
      if (plan[i].bytes) { if (now || known) conflicts.push(plan[i].path); continue; } // a picture is always a new file
      if (plan[i].task) this._settle(plan[i].task, now ? now.text : null);
      var knownText = known ? known.text : null, nowText = now ? now.text : null;
      if (plan[i].note) plan[i].was = !now || now.text === null ? null : known && nowText === knownText ? known.parsed.data : IO.parseFile(plan[i].path, now.text).data;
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
      // a write may fail after it was done: a task found as it was to be written did change, and that is noted. One
      // that can't be read now (the share is gone for a moment) is looked at by the next reading
      var done = plan.slice(0, written.length), cut = plan[written.length], held = cut.note ? await this._holds(cut) : false;
      if (held) done.push(Object.assign({}, cut, { now: IO.parseFile(cut.path, cut.text).data }));
      else if (held === null) this.unsure.set(cut.task, cut);
      await this._note(done, said);
      this._rebuild();
      var failed = plan[written.length].path;
      throw RepoError(written.length ? 'partial' : 'write', (written.length ? written.join(', ') + ' saved, but ' : '') + failed +
        ' could not be ' + (plan[written.length].remove ? 'removed' : 'saved') + ': ' + (e && e.message ? e.message : String(e)), { paths: written, failed: failed, cause: e });
    }
    await this._note(plan, said);
    return this._rebuild();
  };

  // A task whose write failed and that could not be read back then (`unsure`) is read now, and holds `text`: as it was
  // to be written, it did change then, and its lines wait to be written; otherwise it did not, or somebody changed it
  // since, which is a change made elsewhere. Looked at once: by the next reading of the folder, or by the next save of
  // that task, which would else note the same change again.
  // @relation(TSK-0017, scope=function)
  Repo.prototype._settle = function (id, text) {
    var x = this.unsure.get(id), had = this.unnoted.get(id), lines = [], why = '';
    if (!x) return;
    this.unsure.delete(id);
    if (text !== x.text) return;
    try { lines = x.note(x.was, IO.parseFile(x.path, x.text).data) || []; } catch (e) { why = reasonOf(e); }
    if (!lines.length && !why) return;
    var waiting = had ? had.lines : [];
    // that a change could not be told, now or before, stays to be said once the lines are written; with lines that
    // wait, `why` is the reason they were not written
    var untold = why || (had ? had.untold || (waiting.length ? '' : had.why) : '');
    this.unnoted.set(id, Object.assign({ lines: waiting.concat(lines), why: waiting.length ? had.why : untold || '', tried: waiting.length }, untold ? { untold: untold } : {}));
  };

  // Does the folder hold the file of `x` as it was to be written? Null when it can't be read: it is not taken for written.
  // @relation(TSK-0017, scope=function)
  Repo.prototype._holds = async function (x) {
    try { var back = await this.storage.read(x.path, IO.MAX_FILE); return !!back && back.text === x.text; } catch (e) { return null; }
  };

  /* ---------- the journals of the tasks ---------- */

  // Notes what the tasks of `written` changed, each in its journal, with what an earlier save could not write. Under the
  // lock of the tabs, after the tasks: a line never says what was not saved. Never throws: the tasks are saved, and what
  // can't be noted waits in `unnoted`. What waits for a task that this save did not write is tried only while the file of
  // that task is there: one deleted elsewhere gets no journal again; the next reading drops its lines,
  // or finds the file, which was only late.
  // @relation(TSK-0018, scope=function)
  Repo.prototype._note = async function (written, said) {
    var self = this;
    // a reason without lines was said since; a reading of the folder (nothing written) leaves it for the page to say
    if (written.length && said) said.forEach(function (x, id) { if (self.unnoted.get(id) === x) self.unnoted.delete(id); });
    written.forEach(function (x) {
      if (!x.note) return;
      var had = self.unnoted.get(x.task), waiting = had ? had.lines : [], lines = [], why = '';
      // what changed could not be told: a defect, which is said and holds nothing back
      try { lines = x.note(x.was, x.now || self.files.get(x.path).parsed.data) || []; } catch (e) { why = reasonOf(e); }
      // `untold`: that reason, kept to be said once the older lines it is with are written
      var untold = why && waiting.length ? why : had && had.untold;
      if (lines.length || why) self.unnoted.set(x.task, Object.assign({ lines: waiting.concat(lines), why: why, tried: waiting.length }, untold ? { untold: untold } : {}));
    });
    var saved = new Set(written.map(function (x) { return x.task; })); // nothing for a removal, nor for what is no task
    for (var id of Array.from(this.unnoted.keys())) {
      var lines = this.unnoted.get(id).lines, tried = this.unnoted.get(id).tried || 0, untold = this.unnoted.get(id).untold;
      if (!lines.length || !(saved.has(id) || await this._taskThere(id))) continue;
      try {
        await this._changeJournal(id, function (j) { return { entries: j.entries, changes: J().resumed(j.changes, lines.slice(0, tried)).concat(lines.slice(tried)) }; });
        if (untold) this.unnoted.set(id, { lines: [], why: untold }); else this.unnoted.delete(id);
      } catch (e) { this.unnoted.set(id, Object.assign({ lines: lines, why: reasonOf(e), tried: lines.length }, untold ? { untold: untold } : {})); }
    }
  };

  // Did the last reading find the file of the task `id`, understood or not? One not understood is still a task.
  Repo.prototype._hasTask = function (id) { return this.files.has(IO.pathOf('task', id)); };

  // Is the file of the task `id` in the folder now? One that can't be asked for is not taken for one that is.
  Repo.prototype._taskThere = async function (id) {
    try { return !!(await this.storage.read(IO.pathOf('task', id), 0)); } catch (e) { return false; }
  };

  // The lines that wait, tried again after a reading of the folder; those of a task that is gone go with it.
  // @relation(TSK-0018, scope=function)
  Repo.prototype._noteAgain = async function () {
    var self = this;
    // asked of the folder itself: a reading may keep a file as it was read before (opts.hold)
    for (var x of Array.from(this.unsure.values())) {
      var now;
      try { now = await this.storage.read(x.path, IO.MAX_FILE); } catch (e) { continue; } // one that can't be read yet waits
      this._settle(x.task, now ? now.text : null);
    }
    this.unnoted.forEach(function (x, id) { if (!self._hasTask(id)) self.unnoted.delete(id); });
    if (!this.unnoted.size || this.readOnly) return;
    try { await this._locked(function () { return self._note([]); }); } catch (e) { /* the other tabs could not be held back: next time */ }
  };

  // What a file of a journal holds, from what the storage read: nothing for one that is not there, or that a save
  // interrupted left with nothing in it. As parseFile returns it.
  function journalIn(path, now) {
    if (!now || (now.text !== null && !now.text.trim())) return { kind: 'journal', path: path, id: IO.kindOf(path).id, data: { entries: [], changes: [] }, problems: [], blocked: false };
    return now.notText ? IO.notTextFile(path) : IO.parseFile(path, now.text);
  }

  // The journal of the task `id` as it is now, to add to it: {there, data}; refused when
  // it can't be read or is not understood.
  // @relation(TSK-0016, scope=function)
  Repo.prototype._readJournal = async function (id) {
    var path = IO.pathOf('journal', id), now, was;
    try { now = await this.storage.read(path, IO.MAX_FILE); } catch (e) {
      throw RepoError('write', path + ' could not be read to add to it: ' + reasonOf(e), { paths: [], failed: path, cause: e });
    }
    was = journalIn(path, now);
    if (was.blocked) throw RepoError('blocked', path + ' has a problem that must be fixed before the application writes it: ' + firstError({ problems: was.problems }, path) + '.', { paths: [path] });
    return { there: !!now, data: { entries: was.data.entries, changes: was.data.changes } };
  };

  // Refuses when the folder has something in the way of a journal (STO-0048).
  Repo.prototype._journalWay = function (id) {
    var path = IO.pathOf('journal', id), wrong = folderProblem(this.folderProblems, path);
    if (wrong) throw RepoError('blocked', path + ' can\'t be saved: ' + wrong.file + ' ' + wrong.message + '.', { paths: [wrong.file] });
    refuseTwin(twinsOf(this.files), path); // @relation(STO-0048, scope=line)
  };

  // Reads the journal of the task `id`, gives it to `fn` and writes what that returns (null: nothing to write). Under
  // the lock of the tabs.
  // @relation(TSK-0016, scope=function)
  Repo.prototype._changeJournal = async function (id, fn) {
    var path = IO.pathOf('journal', id), was, next, text;
    this._journalWay(id);
    was = await this._readJournal(id);
    next = fn(was.data);
    if (!next) return false;
    var none = !next.entries.length && !next.changes.length;
    if (!none) {
      text = IO.serialize('journal', next);
      if (IO.overLimit(text)) throw RepoError('too-large', path + ' would be larger than ' + IO.MAX_FILE / 1024 / 1024 + ' MB, the most a file of the data folder can hold.', { paths: [path] });
    }
    try {
      if (!none) await this.storage.write(path, text); else if (was.there) await this.storage.remove(path);
    } catch (e) {
      throw RepoError('write', path + ' could not be ' + (none ? 'removed' : 'saved') + ': ' + reasonOf(e), { paths: [], failed: path, cause: e });
    }
    if (none) this.journals.delete(id); else this.journals.add(id);
    return true;
  };

  // What a person writes in the journal of a task. Throws a RepoError when it can't be written: here nothing else was
  // saved. The lines that wait for the task are not written by it: the next save or reading of the folder does that.
  // @relation(TSK-0016, scope=function)
  Repo.prototype.changeJournal = function (id, fn) { return this._serial(this._changeJournalOf.bind(this, id, fn)); };
  Repo.prototype._changeJournalOf = async function (id, fn) {
    var self = this;
    if (this.readOnly) throw RepoError('read-only', 'The folder is open for reading only.');
    return this._locked(async function () {
      var path = IO.pathOf('task', id), task;
      try { task = await self.storage.read(path, 0); } catch (e) {
        throw RepoError('write', path + ' could not be read to check it, so nothing was written in its journal: ' + reasonOf(e), { paths: [], failed: path, cause: e });
      }
      if (!task) {
        self._notEmptied(await self._scan()); // nothing is written into a folder put in the place of this one (STO-0037)
        throw RepoError('folder', path + ' is no longer there, so nothing was written in its journal: the task was deleted.', { paths: [] });
      }
      return await self._changeJournal(id, fn);
    });
  };

  // Removes the journal of a task that was deleted, whatever it holds, with the lines that wait for it. False when there
  // was none. The folder is asked for the task: one deleted here may be back, brought by a synchronisation.
  // @relation(TSK-0012, scope=function)
  // @relation(INT-0016, scope=function)
  Repo.prototype.removeJournal = function (id) { return this._serial(this._removeJournal.bind(this, id)); };
  Repo.prototype._removeJournal = async function (id) {
    var self = this, path = IO.pathOf('journal', id), here = path + ' is the journal of a task that is here, so it was not removed.';
    if (this.readOnly) throw RepoError('read-only', 'The folder is open for reading only.');
    if (this._hasTask(id)) throw RepoError('folder', here, { paths: [] });
    return this._locked(async function () {
      var task, there;
      try { task = await self.storage.read(IO.pathOf('task', id), 0); } catch (e) {
        throw RepoError('write', IO.pathOf('task', id) + ' could not be read to check it, so its journal was not removed: ' + reasonOf(e), { paths: [], failed: path, cause: e });
      }
      if (task) throw RepoError('folder', here, { paths: [] });
      refuseTwin(twinsOf(self.files), path); // @relation(STO-0048, scope=line)
      self.unnoted.delete(id);
      try {
        there = !!(await self.storage.read(path, 0));
        if (there) await self.storage.remove(path);
      } catch (e) { throw RepoError('write', path + ' could not be removed: ' + reasonOf(e), { paths: [], failed: path, cause: e }); }
      if (self.journals.delete(id)) self._rebuild(); // the problem of a journal without its task
      return there;
    });
  };

  // The journal of a task as the folder has it now, whatever its state: {data: {entries, changes} or null, problems,
  // blocked, waiting: the lines not written yet}. Outside the queue: a folder slow to answer does not hold a save back.
  // @relation(TSK-0016, scope=function)
  Repo.prototype.journal = async function (id) {
    var path = IO.pathOf('journal', id), out;
    try { out = journalIn(path, await this.storage.read(path, IO.MAX_FILE)); } catch (e) { out = IO.unreadableFile(path, reasonOf(e)); }
    return { data: out.data, problems: out.problems, blocked: out.blocked, waiting: this.unnoted.has(id) ? this.unnoted.get(id).lines.slice() : [] };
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
