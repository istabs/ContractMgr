// Raises the version in package.json and app/js/version.js, then stamps the new fingerprint of the application's files
// into sw.js and app/js/build.js (tools/stamp.js, UI-0028): npm run bump -- patch|minor|major|X.Y.Z
'use strict';
const fs = require('node:fs'), path = require('node:path');

function next(current, arg) {
  if (/^\d+\.\d+\.\d+$/.test(arg || '')) return arg;
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(current);
  if (!m) return null;
  const [maj, min, pat] = m.slice(1).map(Number);
  if (arg === 'patch') return [maj, min, pat + 1].join('.');
  if (arg === 'minor') return [maj, min + 1, 0].join('.');
  if (arg === 'major') return [maj + 1, 0, 0].join('.');
  return null;
}
module.exports = { next };

if (require.main === module) {
  const pkgFile = path.join(__dirname, '..', 'package.json'), verFile = path.join(__dirname, '..', 'app', 'js', 'version.js');
  const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
  const version = next(pkg.version, process.argv[2]);
  const ver = fs.readFileSync(verFile, 'utf8');
  if (!version || !/return '\d+\.\d+\.\d+';/.test(ver)) { console.error('Usage: npm run bump -- patch|minor|major|X.Y.Z'); process.exit(1); }
  fs.writeFileSync(verFile, ver.replace(/return '\d+\.\d+\.\d+';/, "return '" + version + "';"));
  fs.writeFileSync(pkgFile, fs.readFileSync(pkgFile, 'utf8').replace(/("version":\s*")[^"]+/, '$1' + version));
  console.log(pkg.version + ' → ' + version + ', fingerprint ' + require('./stamp.js').stamp().value);
}
