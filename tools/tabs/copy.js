#!/usr/bin/env node
// The files of TABS (../TABS, only read, at the commit uids.json declares) that ContractMgr2 holds as copies (npm run tabs-copy), and the requirements of
// the tasks they implement, requirements/tasks.sdoc.
//
// What is read is what TABS has committed at `at`, never its working folder, so that TABS can move on without turning
// this project's tests red. `later` takes single files (by their path in TABS) or single requirements (by their id in
// TABS) from another commit, while the rest waits to be brought over.
// A copy differs from its original only in the ids of requirements: both projects number the areas STO, UI, SEC and
// SYN, and some of TABS's ids mean something else here. uids.json says:
//   at            the commit of TABS everything is taken from
//   later         path or id -> the commit it is taken from instead
//   renamed       TABS's id -> the id it has here
//   reviewed      ids with another title here that were read and mean the same
//   dropped       TABS's ids of behaviour that is not brought over (its restricted folders): their @relation lines are
//                 left out of the copies
//   restated      id -> [[TABS's words, the words here]] of its statement, where it speaks of what is not brought over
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
const { execFileSync } = require('node:child_process');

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

const has = (object, key) => Object.prototype.hasOwnProperty.call(object || {}, key);

// git in TABS, only to read. A commit is a whole hash, so that nothing of uids.json can pass for an option of git.
function git(commit, args) {
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error('Not the whole hash of a commit: ' + commit);
  try {
    return execFileSync('git', ['-C', TABS].concat(args), { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    throw new Error('TABS does not give ' + args[args.length - 1] + ' (commit ' + commit + '): ' + String(e.stderr || e.message).trim());
  }
}

const show = (commit, file) => git(commit, ['show', commit + ':' + file]);
const commitOf = (uids, key) => (has(uids.later, key) ? uids.later[key] : uids.at);
const source = (file, uids = UIDS) => show(commitOf(uids, file), file);

// {uid: {title, text}} of the requirements written in these texts
function parse(texts) {
  const out = new Map();
  for (const text of texts) {
    for (const block of text.split('[REQUIREMENT]\n').slice(1)) {
      out.set(/^UID: (\S+)$/m.exec(block)[1], { title: /^TITLE: (.*)$/m.exec(block)[1], text: '[REQUIREMENT]\n' + block.trim() + '\n' });
    }
  }
  return out;
}

// The requirements of a project as its folder has them
function requirements(root) {
  const dir = path.join(root, 'requirements');
  return parse(fs.readdirSync(dir).filter((x) => x.endsWith('.sdoc')).sort().map((f) => fs.readFileSync(path.join(dir, f), 'utf8')));
}

function requirementsAt(commit) {
  const files = git(commit, ['ls-tree', '--name-only', commit, 'requirements/']).split('\n').filter((x) => x.endsWith('.sdoc')).sort();
  return parse(files.map((f) => show(commit, f)));
}

const isId = (key) => /^[A-Z]{2,4}-\d{4}$/.test(key);

// The requirements of TABS as they are taken: those of `at`, and those `later` names from their own commit
function theirs(uids = UIDS) {
  const out = requirementsAt(uids.at), read = new Map();
  for (const [key, commit] of Object.entries(uids.later || {})) {
    if (!isId(key)) continue;
    if (!read.has(commit)) read.set(commit, requirementsAt(commit));
    if (!read.get(commit).has(key)) throw new Error(key + ' is not a requirement of TABS');
    out.set(key, read.get(commit).get(key));
  }
  return out;
}

function tasks(uids = UIDS) {
  const of = theirs(uids);
  return ['[DOCUMENT]\nTITLE: Tasks (from TABS; written by npm run tabs-copy)\n'].concat(uids.requirements.map((id) => {
    if (!of.has(id)) throw new Error(id + ' is not a requirement of TABS');
    return rename(replaced(of.get(id).text, (uids.restated || {})[id], id), uids);
  })).join('\n');
}

// The text with each [from, to] applied. One that is not there any more is a change of TABS to look at.
function replaced(text, pairs, where) {
  return (pairs || []).reduce((t, [from, to]) => {
    if (!t.includes(from)) throw new Error(where + ' no longer says: ' + from);
    return t.split(from).join(to);
  }, text);
}

// What a copy says in another way: the browser's storage must not be shared with TABS, which may be published at the same
// address (another path), and the words on the page are this application's (INT-0014).
const WORDS = [/\b([Ww]hile|of|need|with) TABS\b/g, '$1 ContractMgr'];
const SAID = {
  // this repository's words for a file that is not its calendar
  'tests/tabs/services-alerts.test.js': [['is not a calendar that TABS wrote', 'is not a calendar of the tasks that this application wrote']],
  'app/js/idb.js': [["var DB = 'tabs'", "var DB = 'contractmgr2-alerts'"]],
  // the messages of the worker are this application's. A page whose alerts are closed (no tasks, or their folder not
  // readable yet) still says whether it shows the data folder of a notification: 'closed', so that a Snooze is left to
  // the worker (INT-0015)
  'app/js/alerts.js': [["showNotification('TABS',", "showNotification('ContractMgr',"],
    ["postMessage(!cur ? 'none' : cur.key === d.folder ? 'here' : 'other')", "postMessage(cur ? (cur.key === d.folder ? 'here' : 'other') : !env.folder || !env.folder() ? 'none' : env.folder() === d.folder ? 'closed' : 'other')"],
    ['d.tabs ===', 'd.cm ===']],
  // one folder: a list is always named; and a copy is told by the words of this application
  'tests/tabs/journal.test.js': [["test('names: a list of another restricted folder is not named, one of the base or of the same folder is', () => {", "test('names: a list and a person by what they are called, by the id when they are gone', () => {"],
    [", file('b', lists('2', 'Board')), file('h', lists('3', 'Pay')), io", ', io'], ["],\n    [{ key: 'b', label: 'B' }, { key: 'h', label: 'H' }]);", ']);'],
    ["  const all = (folder) => ['1', '2', '3', '4'].map(J.namesOf(m, folder).list);\n", ''],
    ["assert.deepEqual([all(''), all('b'), all('h')], [['Work', '', '', '4'], ['Work', 'Board', '', '4'], ['Work', '', 'Pay', '4']]);", "assert.deepEqual(['1', '4'].map(J.namesOf(m, '').list), ['Work', '4']);"],
    ["[['list', '', '']], 'that it changed is still said'", "[['list', '3', '']], 'that it changed is still said'"],
    ['compare it with the task it copies', 'compare it with the record it copies']],
  'tests/tabs/alerts.test.js': [["{ tabs: '", "{ cm: '"]],
  'app/js/ui/pages/alerts.js': [["Save in the data folder</button>`}", "Save in the ${ctx.apart ? 'tasks' : 'data'} folder</button>`}"],
    [": 'the data folder') + '.'", ": ctx.apart ? 'the tasks folder' : 'the data folder') + '.'"], [": 'the data folder'} (${IO.CALENDAR})", ": ctx.apart ? 'the tasks folder' : 'the data folder'} (${IO.CALENDAR})"]]
};

const pair = (f) => (Array.isArray(f) ? f : [f, f]);

// What a copy at `to` differs in besides the ids.
function adapt(text, to) {
  let out = replaced(text, SAID[to], to).replace(/require\('((?:\.\.?\/)+(?:[a-z-]+\/)*)common\.js'\)/g, (all, dir) => (/(^\.\/$|services\/$)/.test(dir) ? "require('" + dir + "task-common.js')" : all));
  if (/(^|\/)(ui\/pages\/alerts\.js|ui-alerts\.test\.js|alerts\.test\.js)$/.test(to)) out = out.replace(...WORDS);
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
    out[to] = adapt(rename(drop(source(from, uids), uids), uids), to);
  }
  for (const key of Object.keys(uids.later || {})) if (!isId(key) && !uids.files.some((f) => pair(f)[0] === key)) throw new Error('later names what is not copied: ' + key);
  return out;
}

// The ids the copied files relate to that are not known to mean the same here: neither renamed, nor of the tasks, nor
// with the same title in both projects, nor reviewed. ["file: id"]
function unknown(uids = UIDS, texts = null) {
  const of = theirs(uids), ours = requirements(ROOT), out = [];
  const known = (id) => id in uids.renamed || uids.requirements.includes(id) || uids.reviewed.includes(id) || (uids.dropped || []).includes(id) || (of.has(id) && ours.has(id) && of.get(id).title === ours.get(id).title);
  for (const [f, text] of Object.entries(texts || Object.fromEntries(uids.files.map((f) => [pair(f)[0], source(pair(f)[0], uids)])))) {
    for (const [, id] of text.matchAll(/@relation\(([A-Z]+-\d{4})/g)) if (!known(id)) out.push(f + ': ' + id);
  }
  return out;
}

module.exports = { ROOT, TABS, UIDS, ID, rename, adapt, drop, source, requirements, theirs, build, unknown };

if (require.main === module) {
  if (!fs.existsSync(path.join(TABS, '.git'))) { console.error('No repository of TABS at ' + TABS); process.exit(1); }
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
