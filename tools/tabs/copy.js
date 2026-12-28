#!/usr/bin/env node
// The files of TABS (../TABS, only read) that ContractMgr2 holds as copies (npm run tabs-copy), and the requirements of
// the tasks they implement, requirements/tasks.sdoc.
//
// A copy differs from its original only in the ids of requirements: both projects number the areas STO, UI, SEC and
// SYN, and some of TABS's ids mean something else here. uids.json says:
//   renamed       TABS's id -> the id it has here
//   reviewed      ids with another title here that were read and mean the same
//   dropped       TABS's ids of behaviour that is not brought over (its restricted folders): their @relation lines are
//                 left out of the copies
//   requirements  TABS's requirements that ContractMgr2 implements so far, in the order of TABS's file
//   files         the files copied: a path (the same in both projects), or [path in TABS, path here]
// Two more things differ. TABS's services/common.js is here services/task-common.js, for this project has a common.js
// of its own with other functions; and a test copied to tests/tabs/ finds the application two folders up, and Today at
// #/today, for #/ is the Dashboard here.
// tests/tabs-copies.test.js fails when a copy is not what this writes, and when a copied file names an id that is not
// known to mean the same here.
// @relation(INT-0001, scope=file)
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const TABS = path.join(ROOT, '..', 'TABS');
const UIDS = JSON.parse(fs.readFileSync(path.join(__dirname, 'uids.json'), 'utf8'));
const TASKS = 'requirements/tasks.sdoc';
const ID = /\b[A-Z]{2,4}-\d{4}\b/g;

// The text with TABS's ids as they are here; all at once, for an id given up by one may be the new one of another.
const rename = (text, uids = UIDS) => text.replace(ID, (id) => (Object.prototype.hasOwnProperty.call(uids.renamed, id) ? uids.renamed[id] : id));

// Without the lines that only relate the code to a requirement that is not brought over.
function drop(text, uids = UIDS) {
  const gone = uids.dropped || [];
  return gone.length ? text.replace(new RegExp('^[ \\t]*(?://|#|\\*) @relation\\((?:' + gone.join('|') + ')\\b[^\\n]*\\n', 'gm'), '') : text;
}

// {uid: {title, text}} of the requirements of a project
function requirements(root) {
  const out = new Map();
  for (const f of fs.readdirSync(path.join(root, 'requirements')).filter((x) => x.endsWith('.sdoc')).sort()) {
    for (const block of fs.readFileSync(path.join(root, 'requirements', f), 'utf8').split('[REQUIREMENT]\n').slice(1)) {
      out.set(/^UID: (\S+)$/m.exec(block)[1], { title: /^TITLE: (.*)$/m.exec(block)[1], text: '[REQUIREMENT]\n' + block.trim() + '\n' });
    }
  }
  return out;
}

function tasks(uids = UIDS) {
  const theirs = requirements(TABS);
  return ['[DOCUMENT]\nTITLE: Tasks (from TABS; written by npm run tabs-copy)\n'].concat(uids.requirements.map((id) => {
    if (!theirs.has(id)) throw new Error(id + ' is not a requirement of TABS');
    return rename(theirs.get(id).text, uids);
  })).join('\n');
}

const pair = (f) => (Array.isArray(f) ? f : [f, f]);

// What a copy at `to` differs in besides the ids.
function adapt(text, to) {
  let out = text.replace(/require\('((?:\.\.?\/)+(?:[a-z-]+\/)*)common\.js'\)/g, (all, dir) => (/(^\.\/$|services\/$)/.test(dir) ? "require('" + dir + "task-common.js')" : all));
  if (to === 'tests/tabs/example.js') out = out.replace("path.join(__dirname, '..', 'example')", "path.join(__dirname, 'example')");
  // ContractMgr's page for what is not there is titled "Not Found"
  if (to === 'tests/tabs/ui-tasks.test.js') out = out.split('<h1>Not found<\\/h1>').join('<h1>Not Found<\\/h1>').split('/Not found/').join('/Not Found/');
  // here a person is a person of the contracts, and a page a role may not open is ContractMgr's 403 (UI-0023)
  if (to === 'tests/tabs/ui-tasks.test.js') out = out.split('href="#\\/people\\/').join('href="#\\/contracts\\/people\\/').split('<h1>Not allowed<\\/h1>').join('<h1>403 Forbidden<\\/h1>').split("v.title, 'Not allowed'").join("v.title, '403 Forbidden'");
  if (to.startsWith('tests/tabs/')) out = out.replace(/(['"`])\.\.\/app\//g, '$1../../app/').replace(/open\('#\/(?=['?])/g, "open('#/today");
  return out;
}

// Everything the copy writes: {path: text}
function build(uids = UIDS) {
  const out = { [TASKS]: tasks(uids) };
  for (const f of uids.files) {
    const [from, to] = pair(f);
    for (const p of [from, to]) if (path.isAbsolute(p) || p.includes('\\') || p.split('/').some((x) => x.startsWith('.'))) throw new Error('Not a path of the project: ' + p);
    out[to] = adapt(rename(drop(fs.readFileSync(path.join(TABS, from), 'utf8'), uids), uids), to);
  }
  return out;
}

// The ids the copied files relate to that are not known to mean the same here: neither renamed, nor of the tasks, nor
// with the same title in both projects, nor reviewed. ["file: id"]
function unknown(uids = UIDS, texts = null) {
  const theirs = requirements(TABS), ours = requirements(ROOT), out = [];
  const known = (id) => id in uids.renamed || uids.requirements.includes(id) || uids.reviewed.includes(id) || (uids.dropped || []).includes(id) || (theirs.has(id) && ours.has(id) && theirs.get(id).title === ours.get(id).title);
  for (const [f, text] of Object.entries(texts || Object.fromEntries(uids.files.map((f) => [pair(f)[0], fs.readFileSync(path.join(TABS, pair(f)[0]), 'utf8')])))) {
    for (const [, id] of text.matchAll(/@relation\(([A-Z]+-\d{4})/g)) if (!known(id)) out.push(f + ': ' + id);
  }
  return out;
}

module.exports = { ROOT, TABS, UIDS, ID, rename, adapt, drop, requirements, build, unknown };

if (require.main === module) {
  if (!fs.existsSync(TABS)) { console.error('TABS is not at ' + TABS); process.exit(1); }
  const wrong = unknown();
  if (wrong.length) { console.error('Not known to mean the same here (tools/tabs/uids.json):\n  ' + wrong.join('\n  ')); process.exit(1); }
  for (const [f, text] of Object.entries(build())) {
    const to = path.join(ROOT, f), was = fs.existsSync(to) ? fs.readFileSync(to, 'utf8') : null;
    if (was === text) continue;
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, text);
    console.log((was === null ? 'new      ' : 'changed  ') + f);
  }
}
