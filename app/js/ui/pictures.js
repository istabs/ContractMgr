/*
 * The pictures of the journal notes (JRN-0005, JRN-0009). A note keeps a picture as `images/<id>.<ext>`, a file of the
 * data folder; the page can't ask for that as an address (the folder is not a site), so the notes are drawn with
 * `<img data-folder-src="images/…">` and no `src` (journal.js richNotes), and this module reads the bytes of the file
 * from the folder's storage and gives the picture a `blob:` address, which the page's security policy allows.
 *
 *   folderPath(src)        the path of a picture of the folder, or null: exactly "images/<id>.<ext>", the id as
 *                          util.isId (lower-case letters, digits, hyphens, at most 40), the extension one of
 *                          toml-io's IMAGE_EXTS. Anything else (../, an absolute path, another folder, a scheme, upper
 *                          case, blanks) is null and is never read.
 *   typeOf(bytes, ext)     the MIME type of a picture whose first bytes are of the kind its extension says
 *                          (services/journal.sniff), or null
 *   show(container, storage)  browser: every img[data-folder-src] inside `container` gets its picture: read (at most
 *                          MAX_BYTES), checked, made a blob: address; a missing, unreadable, too big or wrong file
 *                          gets the class "img-missing" and a title instead, once, with no error and no retry.
 *                          A note is untrusted: each distinct file is read once and its blob: address shared by every
 *                          picture that names it, at most MAX_FILES distinct files and MAX_IMGS pictures a call (the
 *                          rest are "img-missing"), read one after the other
 *   adopt(container, url)  browser: a blob: address made elsewhere (a picture just added in the editor), revoked with
 *                          the others of the container
 *   release(container)     browser: revoke every blob: address made for `container` (the view is being replaced)
 */
// @relation(JRN-0005, scope=file)
// @relation(JRN-0009, scope=file)
// @relation(SEC-0001, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../util.js') : root.CM.util, node ? require('../toml-io.js') : root.CM.tomlIo,
    node ? require('../services/journal.js') : root.CM.services.journal, root);
  if (node) module.exports = api;
  else (root.CM = root.CM || {}).pictures = api;
})(typeof self !== 'undefined' ? self : globalThis, function (U, IO, JR, root) {
  'use strict';

  var MIME = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
  var MAX_BYTES = JR.MAX_BYTES;
  var MAX_FILES = 100, MAX_IMGS = 500; // per call of show: a hostile note can't make it read without end
  var PATH = /^images\/([^/\\]+)\.([a-z]+)$/;

  // @relation(JRN-0009, scope=function)
  function folderPath(src) {
    if (typeof src !== 'string') return null;
    var m = PATH.exec(src);
    if (!m || !U.isId(m[1]) || IO.IMAGE_EXTS.indexOf(m[2]) < 0) return null;
    return 'images/' + m[1] + '.' + m[2];
  }

  // @relation(JRN-0009, scope=function)
  function typeOf(bytes, ext) {
    if (!(bytes instanceof Uint8Array) || !bytes.length) return null;
    var kind = JR.sniff(bytes);
    return kind && kind === ext && Object.prototype.hasOwnProperty.call(MIME, kind) ? MIME[kind] : null;
  }

  /* ---------------- browser ---------------- */

  var made = typeof WeakMap === 'function' ? new WeakMap() : null; // container -> [blob: addresses]

  function adopt(container, url) {
    if (!made || !container) return;
    var list = made.get(container);
    if (!list) made.set(container, list = []);
    list.push(url);
  }

  function release(container) {
    if (!made || !container) return;
    var list = made.get(container);
    if (!list) return;
    made.delete(container);
    list.forEach(function (u) { try { root.URL.revokeObjectURL(u); } catch (e) { /* already gone */ } });
  }

  function missing(img, path, why) {
    img.removeAttribute('src');
    img.classList.add('img-missing');
    img.title = 'Picture ' + (path || 'of another place') + ': ' + why;
    img.setAttribute('data-folder-state', 'missing');
  }

  // @relation(JRN-0009, scope=function)
  async function load(storage, path) {
    var ext = path.slice(path.lastIndexOf('.') + 1), got = null;
    try { got = storage && storage.readBytes ? await storage.readBytes(path, MAX_BYTES) : null; } catch (e) { got = undefined; }
    if (got === undefined) return { why: 'it could not be read' };
    if (!got) return { why: 'not in the data folder' };
    if (!got.bytes) return { why: 'larger than ' + MAX_BYTES / (1024 * 1024) + ' MB' };
    var type = typeOf(got.bytes, ext);
    if (!type) return { why: 'not a ' + ext.toUpperCase() + ' picture' };
    return { bytes: got.bytes, type: type };
  }

  // @relation(JRN-0009, scope=function)
  async function show(container, storage) {
    if (!container || !container.querySelectorAll) return;
    var imgs = Array.prototype.slice.call(container.querySelectorAll('img[data-folder-src]'))
      .filter(function (img) { return !img.hasAttribute('data-folder-state'); });
    var byPath = new Map(); // path -> [img]
    imgs.forEach(function (img, i) {
      img.setAttribute('data-folder-state', 'loading');
      var path = folderPath(img.getAttribute('data-folder-src'));
      if (!path) { missing(img, null, 'not a picture of the data folder'); return; }
      if (i >= MAX_IMGS || (!byPath.has(path) && byPath.size >= MAX_FILES)) {
        missing(img, path, 'too many pictures in one page'); return;
      }
      if (!byPath.has(path)) byPath.set(path, []);
      byPath.get(path).push(img);
    });
    for (var entry of byPath) {
      var path = entry[0], users = entry[1].filter(function (img) { return img.isConnected; });
      if (!users.length) continue; // the view was replaced while the others were read
      var got = await load(storage, path);
      users = users.filter(function (img) { return img.isConnected; });
      if (!users.length) continue;
      if (!got.bytes) { users.forEach(function (img) { missing(img, path, got.why); }); continue; }
      var url = root.URL.createObjectURL(new root.Blob([got.bytes], { type: got.type }));
      adopt(container, url);
      users.forEach(function (img) { img.src = url; img.setAttribute('data-folder-state', 'shown'); });
    }
  }

  return { MIME: MIME, MAX_BYTES: MAX_BYTES, MAX_FILES: MAX_FILES, MAX_IMGS: MAX_IMGS, folderPath: folderPath, typeOf: typeOf, show: show, adopt: adopt, release: release };
});
