// The documentation stays consistent with the project: links, index, references to requirements and tests.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const DOCS = path.join(ROOT, 'documentation');
const read = (p) => fs.readFileSync(p, 'utf8');
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
const docs = fs.readdirSync(DOCS).filter((f) => f.endsWith('.md')).map((f) => path.join(DOCS, f));
const files = [...docs, ...['README.md', 'CLAUDE.md', 'PLAN.md', 'PLAN-TABS.md'].map((f) => path.join(ROOT, f))];

const requirements = fs.readdirSync(path.join(ROOT, 'requirements')).map((f) => read(path.join(ROOT, 'requirements', f))).join('\n');
const uids = [...requirements.matchAll(/^UID: (\S+)/gm)].map((m) => m[1]);
const areas = [...new Set(uids.map((u) => u.split('-')[0]))].join('|');
const uat = read(path.join(ROOT, 'uat', 'uat-web-data.js'));
const uatIds = [...uat.matchAll(/id: "(WEB-[A-Z]+-\d{3})"/g)].map((m) => m[1]);
const unique = (list) => list.filter((x, i) => list.indexOf(x) !== i);

test('requirement ids and acceptance test ids are unique', () => {
  assert.ok(uids.length > 100);
  assert.deepEqual(unique(uids), []);
  assert.ok(uatIds.length > 100);
  // the five ids the original gave to two tests each were split in M9: the second test has a new id
  assert.deepEqual(unique(uatIds), []);
});

test('every relative link resolves', () => {
  const broken = [];
  for (const file of files) {
    for (const [, raw] of read(file).matchAll(/\]\((<[^>]+>|[^)\s]+)\)/g)) {
      const target = raw.replace(/^<|>$/g, '');
      if (/^(https?:|mailto:|#)/.test(target)) continue;
      const part = decodeURIComponent(target.split('#')[0]);
      if (part && !fs.existsSync(path.resolve(path.dirname(file), part))) broken.push(path.basename(file) + ' -> ' + target);
    }
  }
  assert.deepEqual(broken, []);
});

test('every document is in the index', () => {
  const index = decodeURIComponent(read(path.join(DOCS, 'README.md')));
  assert.deepEqual(docs.map((d) => path.basename(d)).filter((n) => n !== 'README.md' && !index.includes('](' + n + ')')), []);
});

test('requirements and acceptance tests named in the documents exist', () => {
  const unknown = [];
  for (const file of files) {
    if (path.basename(file) === 'PLAN-TABS.md') continue; // it speaks of the requirements of TABS that are not here yet
    const text = read(file);
    for (const [id] of text.matchAll(new RegExp('\\b(?:' + areas + ')-\\d{4}\\b', 'g'))) if (!uids.includes(id)) unknown.push(path.basename(file) + ': ' + id);
    for (const [id] of text.matchAll(/\bWEB-[A-Z]+-\d{3}\b/g)) if (!uatIds.includes(id)) unknown.push(path.basename(file) + ': ' + id);
  }
  assert.deepEqual(unknown, []);
});

test('every @relation in the sources names a requirement that exists', () => {
  const sources = ['app', 'tests', 'tools'].flatMap((d) => walk(path.join(ROOT, d))).concat(
    ['sw.js', 'serve.js', 'index.html'].map((f) => path.join(ROOT, f))).filter((f) => /\.(js|html)$/.test(f));
  const dangling = [];
  let found = 0;
  for (const file of sources) {
    for (const [, uid] of read(file).matchAll(/@relation\(([A-Za-z0-9_-]+)/g)) {
      found++;
      if (!uids.includes(uid)) dangling.push(path.relative(ROOT, file) + ': ' + uid);
    }
  }
  assert.ok(found > 20);
  assert.deepEqual(dangling, []);
});

test('no document is empty or left with a placeholder', () => {
  for (const file of files.filter((f) => !/(CLAUDE|PLAN)\.md$/.test(f))) {
    assert.ok(read(file).length > 400, path.basename(file));
    assert.doesNotMatch(read(file), /\bTODO\b|\bFIXME\b|lorem ipsum/, path.basename(file));
  }
});

// StrictDoc stops reading a file at two blank lines between requirements and ignores the rest of it, with no test
// failing: one blank line, and a newline at the end.
test('the requirements files have one blank line between requirements and end with a newline', () => {
  for (const f of fs.readdirSync(path.join(ROOT, 'requirements')).filter((x) => x.endsWith('.sdoc'))) {
    const text = read(path.join(ROOT, 'requirements', f));
    assert.ok(!/\n\n\n/.test(text), f + ': two blank lines in a row');
    assert.ok(text.endsWith('\n'), f + ': no newline at the end');
  }
});
