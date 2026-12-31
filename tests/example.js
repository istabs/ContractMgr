// Reads a data folder from disk as the loader will (M4a): every file through toml-io. Used by the tests.
const fs = require('node:fs');
const path = require('node:path');
const io = require('../app/js/toml-io.js');

const EXAMPLE = path.join(__dirname, '..', 'example');

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
}

// The tasks of the example (T1): kept apart from example/, which stays what the original's data converts to; the two
// together are one data folder.
const TASKS = path.join(__dirname, '..', 'example-tasks');

// {relative path: text} of the TOML files of a folder
function texts(dir = EXAMPLE) {
  const out = {};
  for (const file of walk(dir)) {
    const rel = path.relative(dir, file).split(path.sep).join('/');
    if (['toml', 'journal'].includes(io.roleOf(rel))) out[rel] = fs.readFileSync(file, 'utf8');
  }
  return out;
}

// What the loader gives the model: the parsed TOML files and the pictures (a journal of a task is not read with them)
function files(dir = EXAMPLE, override = {}) {
  const all = Object.assign(texts(dir), override);
  const out = Object.keys(all).filter((p) => all[p] !== null && io.roleOf(p) !== 'journal').map((p) => io.parseFile(p, all[p]));
  for (const file of walk(dir)) {
    const rel = path.relative(dir, file).split(path.sep).join('/');
    if (io.roleOf(rel) === 'image') out.push(io.imageFile(rel));
  }
  return out;
}

// The example with its tasks, as one folder
const withTasks = () => Object.assign(texts(), texts(TASKS));

module.exports = { EXAMPLE, TASKS, texts, files, withTasks };
