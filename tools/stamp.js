// Writes the fingerprint of the application's files into sw.js (BUILD) and app/js/build.js (CM.build): npm run stamp.
// The fingerprint is the SHA-256 of every file the service worker keeps (its FILES), by name and content, except
// sw.js and build.js, which carry it. A change to any of them gives a new fingerprint, so a new sw.js: the browser
// installs the new worker and an open page is told that a new version is ready (UI-0028). tests/pwa.test.js fails
// while the fingerprint written is not the files' own, and `npm run bump` stamps after it raises the version.
// Text files are hashed with LF line ends, so that a checkout with CRLF gives the same fingerprint.
// @relation(UI-0028, scope=file)
'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');

const ROOT = path.join(__dirname, '..');
const BUILD_FILE = 'app/js/build.js';
const TEXT = /\.(html|js|css|svg|webmanifest|json|toml)$/;
const BUILD_RE = /var BUILD = '[0-9a-f]*';/;
const CM_BUILD_RE = /return '[0-9a-f]*';/;

// The files sw.js keeps, as written in its FILES list.
function files(root) {
  root = root || ROOT;
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const list = sw.split('var FILES = [')[1];
  if (!list) throw new Error('sw.js has no FILES list');
  return [...list.split('];')[0].matchAll(/'([^']+)'/g)].map((m) => m[1]);
}

// @relation(UI-0028, scope=function)
function fingerprint(root) {
  root = root || ROOT;
  const hash = crypto.createHash('sha256');
  const names = files(root).filter((f) => f !== './' && f !== BUILD_FILE).sort();
  for (const name of names) {
    let data = fs.readFileSync(path.join(root, name));
    if (TEXT.test(name)) data = Buffer.from(data.toString('utf8').replace(/\r\n/g, '\n'), 'utf8');
    hash.update(name + '\0' + data.length + '\0');
    hash.update(data);
  }
  return hash.digest('hex').slice(0, 16);
}

// The fingerprints written in sw.js and in build.js.
function written(root) {
  root = root || ROOT;
  const sw = /var BUILD = '([0-9a-f]*)';/.exec(fs.readFileSync(path.join(root, 'sw.js'), 'utf8'));
  const page = /return '([0-9a-f]*)';/.exec(fs.readFileSync(path.join(root, BUILD_FILE), 'utf8'));
  return { sw: sw ? sw[1] : null, page: page ? page[1] : null };
}

// Writes the files' fingerprint into both; returns it, and whether anything changed.
function stamp(root) {
  root = root || ROOT;
  const value = fingerprint(root), swFile = path.join(root, 'sw.js'), pageFile = path.join(root, BUILD_FILE);
  const sw = fs.readFileSync(swFile, 'utf8'), page = fs.readFileSync(pageFile, 'utf8');
  if (!BUILD_RE.test(sw) || !CM_BUILD_RE.test(page)) throw new Error('sw.js or ' + BUILD_FILE + ' has no fingerprint to replace');
  const sw2 = sw.replace(BUILD_RE, "var BUILD = '" + value + "';"), page2 = page.replace(CM_BUILD_RE, "return '" + value + "';");
  if (sw2 !== sw) fs.writeFileSync(swFile, sw2);
  if (page2 !== page) fs.writeFileSync(pageFile, page2);
  return { value, changed: sw2 !== sw || page2 !== page };
}

module.exports = { files, fingerprint, written, stamp, BUILD_FILE };

if (require.main === module) {
  const r = stamp();
  console.log(r.changed ? 'Stamped ' + r.value : 'Already ' + r.value);
}
