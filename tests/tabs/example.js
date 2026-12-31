// Reads a data folder from disk as the loader does: every file through toml-io. Used by the tests.
const fs = require('node:fs');
const path = require('node:path');
const io = require('../../app/js/toml-io.js');

const EXAMPLE = path.join(__dirname, 'example');

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
}

// {relative path: text} of the TOML files of a folder
function texts(dir = EXAMPLE) {
  const out = {};
  for (const file of walk(dir)) {
    const rel = path.relative(dir, file).split(path.sep).join('/');
    if (['toml', 'journal'].includes(io.roleOf(rel))) out[rel] = fs.readFileSync(file, 'utf8');
  }
  return out;
}

// What the loader gives the model: the parsed files; `override` replaces the text of some (null leaves one out)
function files(dir = EXAMPLE, override = {}) {
  const all = Object.assign(texts(dir), override);
  return Object.keys(all).filter((p) => all[p] !== null).map((p) => io.parseFile(p, all[p]));
}

module.exports = { EXAMPLE, texts, files };

// A model of tasks given as objects of the fields that matter: {id, ...fields}; `opts`: {zone, remind_at, remind_before, people}
const M = require('../../app/js/model.js');
function task(fields) {
  const { id = 't', ...rest } = fields;
  const empty = io.parseFile('tasks/items/t.toml', 'schema = 1\ntitle = "x"\n').data;
  return Object.assign(empty, { title: 'Task ' + id }, rest, { id, repeat: rest.repeat ? repeat(rest.repeat) : null });
}
function repeat(r) { return Object.assign({ every: 1, unit: 'days', weekdays: [], day: null, from: 'due', until: null }, r); }
function model(tasks, opts = {}) {
  const m = M.build([]);
  m.timeZone = opts.zone || 'Europe/Lisbon';
  if (opts.remind_at) m.defaults.remind_at = opts.remind_at;
  if (opts.remind_before !== undefined) m.defaults.remind_before = opts.remind_before;
  (opts.people || []).forEach((id) => m.person.set(id, { id }));
  m.tasks = tasks.map(task);
  m.tasks.forEach((t) => m.task.set(t.id, t));
  return m;
}
Object.assign(module.exports, { task, repeat, model });
