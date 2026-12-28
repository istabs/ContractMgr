/*
 * Storage adapters. Common interface (all asynchronous):
 *   name, readOnly, what (what the messages call the folder: "data folder" when absent)
 *   list(dir)         -> [{name, kind: 'file'|'dir'}]  ([] when a folder inside the data folder does not exist; the
 *                        data folder itself gone, moved, renamed or deleted, rejects with code 'gone': it is never
 *                        an empty folder, STO-0037)
 *   read(path, max)   -> {text, size, lastModified} | null  (null when it does not exist; text null when the file has
 *                        more than `max` bytes, so that a huge file is never loaded into memory; text null and
 *                        `notText` true when its bytes are not UTF-8, STO-0014)
 *   write(path, data) -> lastModified, or null when written but its time can't be read  (text, or the bytes of a picture as a Uint8Array; creates the
 *                                                       folders needed; a file it created and could not write is
 *                                                       removed again, so a failed first write leaves nothing, STO-0038)
 *   remove(path)      -> removes one file (ignored when it does not exist)
 *   readBytes(path, max) -> {bytes, size, lastModified} | null  (the bytes of a picture as a Uint8Array; bytes null
 *                        when the file has more than `max` bytes, so that it is never loaded; M6c, JRN-0009)
 * Paths are relative to the data folder, with "/" (e.g. "contracts/ctr-12.toml"); "." and ".." are refused.
 * FileListStorage reads a folder chosen with <input type="file" webkitdirectory> in browsers that cannot write one
 * (STO-0004): read only, and what was chosen then. demoStorage() is the example folder in memory (STO-0005).
 */
// @relation(STO-0001, scope=file)
(function (root, factory) {
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.CM = root.CM || {}).storage = api;
})(typeof self !== 'undefined' ? self : globalThis, function (root) {
  'use strict';

  // What read() gives for a file whose bytes were read. File.text() turns bytes that are not UTF-8 into U+FFFD without a
  // word, and the next save would write that over the accents of the person (Gate A): here they give no text.
  // @relation(STO-0014, scope=function)
  function asText(bytes, size, lastModified) {
    var text;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch (e) {
      return { text: null, notText: true, size: size, lastModified: lastModified };
    }
    return { text: text, size: size, lastModified: lastModified };
  }

  function splitPath(p) {
    var parts = String(p).split('/').filter(Boolean);
    if (parts.some(function (x) { return x === '.' || x === '..'; })) throw new Error('Invalid path: ' + p);
    return parts;
  }
  function filePath(p) {
    var parts = splitPath(p);
    if (!parts.length) throw new Error('Invalid path: ' + p);
    return parts;
  }
  function byName(a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; }
  function isNotFound(e) { return !!e && (e.name === 'NotFoundError' || e.name === 'TypeMismatchError'); }
  // The data folder itself is not there any more (moved, renamed, deleted, or its drive or share not connected):
  // never shown as an empty folder (STO-0037).
  // @relation(STO-0037, scope=function)
  // `what`: the storage's own words for the folder (that of the tasks, ui/tasks-folder.js).
  function goneError(name, cause, what) {
    var e = new Error('The ' + (what || 'data folder') + ' "' + name + '" is no longer there: it was moved, renamed or deleted, or the drive or share ' +
      'that holds it is not connected. Put it back, or choose it again where it is now.');
    e.code = 'gone';
    e.cause = cause;
    return e;
  }

  /* ---------- a real folder: any FileSystemDirectoryHandle ---------- */

  function FolderStorage(dirHandle) {
    this.root = dirHandle;
    this.name = dirHandle.name;
    this.readOnly = false;
  }
  FolderStorage.prototype._dir = async function (parts, create) {
    var d = this.root;
    for (var i = 0; i < parts.length; i++) d = await d.getDirectoryHandle(parts[i], { create: !!create });
    return d;
  };
  // @relation(STO-0037, scope=function)
  FolderStorage.prototype.list = async function (path) {
    var parts = splitPath(path);
    try {
      var d = await this._dir(parts), out = [];
      for await (var entry of d.entries()) out.push({ name: entry[0], kind: entry[1].kind === 'directory' ? 'dir' : 'file' });
      return out.sort(byName);
    } catch (e) {
      if (!isNotFound(e)) throw e;
      if (!parts.length) throw goneError(this.name, e, this.what); // the data folder itself
      return []; // a folder inside it that is not there (no contracts/ yet)
    }
  };
  FolderStorage.prototype.read = async function (path, max) {
    var parts = filePath(path), name = parts.pop();
    try {
      var d = await this._dir(parts);
      var file = await (await d.getFileHandle(name)).getFile();
      if (max !== undefined && file.size > max) return { text: null, size: file.size, lastModified: file.lastModified };
      return asText(await file.arrayBuffer(), file.size, file.lastModified);
    } catch (e) { if (isNotFound(e)) return null; throw e; }
  };
  FolderStorage.prototype.readBytes = async function (path, max) {
    var parts = filePath(path), name = parts.pop();
    try {
      var d = await this._dir(parts);
      var file = await (await d.getFileHandle(name)).getFile();
      if (max !== undefined && file.size > max) return { bytes: null, size: file.size, lastModified: file.lastModified };
      return { bytes: new Uint8Array(await file.arrayBuffer()), size: file.size, lastModified: file.lastModified };
    } catch (e) { if (isNotFound(e)) return null; throw e; }
  };
  // A file this write creates and then can't write (refused, the disk full) is removed again, if it is still empty, so
  // that a failed save of a new record leaves no empty file behind (STO-0038).
  // @relation(STO-0038, scope=function)
  FolderStorage.prototype.write = async function (path, data) {
    var parts = filePath(path), name = parts.pop();
    var d = await this._dir(parts, true), handle, created = false;
    try { handle = await d.getFileHandle(name); } catch (e) {
      if (!isNotFound(e)) throw e;
      handle = await d.getFileHandle(name, { create: true });
      created = true;
    }
    try {
      var writable = await handle.createWritable();
      try {
        await writable.write(data);
        await writable.close();
      } catch (e) {
        try { await writable.abort(); } catch (x) { /* already closed */ }
        throw e;
      }
    } catch (e) {
      if (created) {
        try { if ((await handle.getFile()).size === 0) await d.removeEntry(name); } catch (x) { /* it stays; the reader reports it */ }
      }
      throw e;
    }
    // written: another program that holds the file now must not make it a failed save (Gate A); without its time, the
    // next refresh reads it again
    try { return (await handle.getFile()).lastModified; } catch (e) { return null; }
  };
  FolderStorage.prototype.remove = async function (path) {
    var parts = filePath(path), name = parts.pop();
    try {
      var d = await this._dir(parts);
      await d.removeEntry(name);
    } catch (e) { if (!isNotFound(e)) throw e; }
  };

  /* ---------- memory (tests) ---------- */

  function MemoryStorage(files, name) {
    this.name = name || 'memory';
    this.readOnly = false;
    this.files = Object.create(null); // a path named "constructor" is not a file
    this.clock = 1000;
    var self = this;
    Object.keys(files || {}).forEach(function (p) { self.files[p] = { text: files[p], lastModified: ++self.clock }; });
  }
  // `gone`: the folder is no longer there (tests of STO-0037)
  MemoryStorage.prototype.list = async function (dir) {
    if (this.gone && !splitPath(dir).length) throw goneError(this.name, null, this.what);
    var prefix = splitPath(dir).join('/');
    prefix = prefix ? prefix + '/' : '';
    var seen = Object.create(null), out = [];
    Object.keys(this.files).forEach(function (p) {
      if (p.indexOf(prefix) !== 0) return;
      var rest = p.slice(prefix.length).split('/');
      if (seen[rest[0]]) return;
      seen[rest[0]] = true;
      out.push({ name: rest[0], kind: rest.length > 1 ? 'dir' : 'file' });
    });
    return out.sort(byName);
  };
  MemoryStorage.prototype.read = async function (path, max) {
    var f = this.files[filePath(path).join('/')];
    if (!f) return null;
    if (f.bytes) { // written as bytes: a picture, or a text of any encoding
      if (max !== undefined && f.bytes.length > max) return { text: null, size: f.bytes.length, lastModified: f.lastModified };
      return asText(f.bytes, f.bytes.length, f.lastModified);
    }
    var size = new TextEncoder().encode(f.text).length;
    return { text: max !== undefined && size > max ? null : f.text, size: size, lastModified: f.lastModified };
  };
  MemoryStorage.prototype.readBytes = async function (path, max) {
    var f = this.files[filePath(path).join('/')];
    if (!f) return null;
    var bytes = f.bytes ? f.bytes : new TextEncoder().encode(f.text);
    if (max !== undefined && bytes.length > max) return { bytes: null, size: bytes.length, lastModified: f.lastModified };
    return { bytes: bytes.slice(), size: bytes.length, lastModified: f.lastModified };
  };
  MemoryStorage.prototype.write = async function (path, data) {
    var f = this.files[filePath(path).join('/')] = data instanceof Uint8Array
      ? { text: null, bytes: data.slice(), lastModified: ++this.clock }
      : { text: String(data), lastModified: ++this.clock };
    return f.lastModified;
  };
  MemoryStorage.prototype.remove = async function (path) { delete this.files[filePath(path).join('/')]; };

  /* ---------- read only: the files of a folder chosen with <input type="file" webkitdirectory> ---------- */

  // @relation(STO-0004, scope=function)
  function readOnlyError() {
    var e = new Error('The folder is open for reading only.');
    e.code = 'read-only';
    return e;
  }
  // `files`: File objects whose webkitRelativePath starts with the name of the chosen folder ("data/contracts/1.toml").
  // A path the storage would refuse ("." or "..") or one outside a folder is left out.
  function FileListStorage(files, name) {
    this.readOnly = true;
    this.files = Object.create(null);
    var self = this, folder = null;
    Array.prototype.forEach.call(files || [], function (f) {
      var parts = String(f.webkitRelativePath || '').split('/');
      if (parts.length < 2 || parts.some(function (x) { return !x || x === '.' || x === '..'; })) return;
      if (folder === null) folder = parts[0];
      if (parts[0] !== folder) return;
      self.files[parts.slice(1).join('/')] = f;
    });
    this.name = name || folder || 'folder';
  }
  FileListStorage.prototype.list = MemoryStorage.prototype.list;
  FileListStorage.prototype.read = async function (path, max) {
    var f = this.files[filePath(path).join('/')];
    if (!f) return null;
    if (max !== undefined && f.size > max) return { text: null, size: f.size, lastModified: f.lastModified };
    return asText(await f.arrayBuffer(), f.size, f.lastModified);
  };
  FileListStorage.prototype.readBytes = async function (path, max) {
    var f = this.files[filePath(path).join('/')];
    if (!f) return null;
    if (max !== undefined && f.size > max) return { bytes: null, size: f.size, lastModified: f.lastModified };
    return { bytes: new Uint8Array(await f.arrayBuffer()), size: f.size, lastModified: f.lastModified };
  };
  FileListStorage.prototype.write = async function () { throw readOnlyError(); };
  FileListStorage.prototype.remove = async function () { throw readOnlyError(); };

  /* ---------- browser only: the folder chooser ---------- */

  var canPick = typeof root.showDirectoryPicker === 'function';

  // Needs a click of the person (user activation).
  async function pickFolder() {
    var handle = await root.showDirectoryPicker({ mode: 'readwrite', id: 'contractmgr-data' });
    return new FolderStorage(handle);
  }

  /* ---------- the demonstration: the example folder in memory (STO-0005) ---------- */

  // `data`: CM.exampleData ({files: {path: text}, images: {path: base64}}), as tools/gen-example.js writes it. The
  // storage can be written; nothing leaves the page, and a reload starts from the example again.
  // @relation(STO-0005, scope=function)
  function demoStorage(data) {
    var s = new MemoryStorage((data && data.files) || {}, 'demonstration');
    s.demo = true;
    var images = (data && data.images) || {};
    Object.keys(images).forEach(function (p) {
      var bin = root.atob(images[p]), bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      s.files[filePath(p).join('/')] = { text: null, bytes: bytes, lastModified: ++s.clock };
    });
    return s;
  }

  return { FolderStorage: FolderStorage, MemoryStorage: MemoryStorage, FileListStorage: FileListStorage, canPick: canPick, pickFolder: pickFolder,
    demoStorage: demoStorage };
});
