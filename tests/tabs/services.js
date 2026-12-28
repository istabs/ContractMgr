// A small data folder with its repository, for the tests of the services.
const assert = require('node:assert/strict');
const { Repo } = require('../../app/js/repo.js');
const { MemoryStorage } = require('../../app/js/storage.js');

const ADMIN = { person: '1', role: 'admin' };
const EDITOR = { person: '2', role: 'editor' };
const VIEWER = { person: '3', role: 'viewer' };
const NOBODY = [VIEWER, { person: '4', role: null }, null, undefined, {}, { person: '1', role: 'Admin' }, { person: '1', role: 'constructor' }];

const PEOPLE = 'schema = 1\n\n[[titles]]\nid = "1"\nname = "Eng."\n\n[[titles]]\nid = "2"\nname = "Dr."\n\n' +
  '[[people]]\nid = "1"\nref = "CSA"\nname = "Carla"\ntitle = "1"\n\n[[people]]\nid = "2"\nref = "JPM"\n\n[[people]]\nid = "3"\nref = "RMS"\n\n[[people]]\nid = "4"\nref = "ANA"\n';
const SETTINGS = 'schema = 1\norganisation = "Org"\ntime_zone = "Europe/Lisbon"\n\n[counters]\n2026 = 7\n\n[roles]\n1 = "admin"\n2 = "editor"\n3 = "viewer"\n';
const LISTS = 'schema = 1\n\n[[lists]]\nid = "1"\nname = "Work"\nposition = 1024\n\n[[lists]]\nid = "2"\nname = "Home"\nposition = 2048\n';
const NOW = '2027-01-05T10:00:00Z'; // a Tuesday

// {repo, storage, writes}: `files` replaces or adds files (null: no such file); `tasks`: {id: the lines of its file}
async function world(files = {}, tasks = {}) {
  const all = Object.assign({ 'people.toml': PEOPLE, 'settings.toml': SETTINGS, 'tasks/tasks.toml': LISTS }, files);
  for (const id of Object.keys(tasks)) all['tasks/items/' + id + '.toml'] = 'schema = 1\ntitle = "Task ' + id + '"\n' + tasks[id];
  for (const k of Object.keys(all)) if (all[k] === null) delete all[k];
  const storage = new MemoryStorage(all), writes = [], write = storage.write.bind(storage), remove = storage.remove.bind(storage);
  storage.write = async (p, t) => { if (storage.fail && storage.fail(p, writes.length)) throw new Error('disk full'); writes.push(p); return write(p, t); };
  storage.remove = async (p) => { if (storage.fail && storage.fail(p, writes.length)) throw new Error('disk full'); writes.push('-' + p); return remove(p); };
  let t = Date.parse(NOW), n = 0;
  const w = { storage, writes, at: (iso) => { t = Date.parse(iso); } };
  w.repo = new Repo(storage, { now: () => t, random: (k) => { n++; return Uint8Array.from({ length: k }, (_, i) => Math.floor(n / 36 ** (k - 1 - i)) % 36); } });
  await w.repo.load();
  w.text = (id) => (storage.files['tasks/items/' + id + '.toml'] || {}).text;
  // a change made by another program or person
  w.outside = (p, text) => write(p, text);
  return w;
}

// The repository with every save forced: what the page runs a service on again when the person chooses "Overwrite"
// after a conflict (the shell of M4, as ContractMgr2's main.js).
function forcing(repo) {
  const p = Object.create(repo);
  p.save = (changes, opts) => repo.save(changes, Object.assign({}, opts, { force: true }));
  p.refresh = (opts) => repo.refresh(opts);
  p.load = () => repo.load();
  return p;
}

const refused = (name, re) => (e) => {
  assert.equal(e.name, name, e.stack);
  if (re) assert.match(e.message, re);
  return true;
};
const code = (c) => (e) => { assert.equal(e.code, c, e.stack); return true; };
// The errors of a form: field -> what its message must match
const form = (errors) => (e) => {
  assert.equal(e.name, 'FormError', e.stack);
  assert.deepEqual(Object.keys(e.errors).sort(), Object.keys(errors).sort(), e.message);
  for (const k of Object.keys(errors)) assert.match(e.errors[k].join(' '), errors[k]);
  return true;
};
// Every action is refused to who may not do it, and nothing is written.
async function forbidden(w, actions, actors = NOBODY) {
  for (const actor of actors) for (const f of actions) await assert.rejects(f(actor), refused('Forbidden'), JSON.stringify(actor) + ' ' + f);
  assert.deepEqual(w.writes, []);
}

module.exports = { forcing, ADMIN, EDITOR, VIEWER, NOBODY, PEOPLE, SETTINGS, LISTS, NOW, world, refused, code, form, forbidden };
