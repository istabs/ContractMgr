#!/usr/bin/env node
// The files of TABS (../TABS, only read) that ContractMgr2 holds as copies (npm run tabs-copy), and the requirements of
// the tasks they implement, requirements/tasks.sdoc.
//
// A copy differs from its original only in the ids of requirements: both projects number the areas STO, UI, SEC and
// SYN, and some of TABS's ids mean something else here. uids.json says:
//   renamed       TABS's id -> the id it has here
//   reviewed      ids with another title here that were read and mean the same
//   requirements  TABS's requirements that ContractMgr2 implements so far, in the order of TABS's file
//   files         the files copied, by path (the same in both projects)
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

// Everything the copy writes: {path: text}
function build(uids = UIDS) {
  const out = { [TASKS]: tasks(uids) };
  for (const f of uids.files) {
    if (path.isAbsolute(f) || f.includes('\\') || f.split('/').some((x) => x.startsWith('.'))) throw new Error('Not a path of the project: ' + f);
    out[f] = rename(fs.readFileSync(path.join(TABS, f), 'utf8'), uids);
  }
  return out;
}

// The ids the copied files relate to that are not known to mean the same here: neither renamed, nor of the tasks, nor
// with the same title in both projects, nor reviewed. ["file: id"]
function unknown(uids = UIDS, texts = null) {
  const theirs = requirements(TABS), ours = requirements(ROOT), out = [];
  const known = (id) => id in uids.renamed || uids.requirements.includes(id) || uids.reviewed.includes(id) || (theirs.has(id) && ours.has(id) && theirs.get(id).title === ours.get(id).title);
  for (const [f, text] of Object.entries(texts || Object.fromEntries(uids.files.map((f) => [f, fs.readFileSync(path.join(TABS, f), 'utf8')])))) {
    for (const [, id] of text.matchAll(/@relation\(([A-Z]+-\d{4})/g)) if (!known(id)) out.push(f + ': ' + id);
  }
  return out;
}

module.exports = { ROOT, TABS, UIDS, ID, rename, requirements, build, unknown };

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
