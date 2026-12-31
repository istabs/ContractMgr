// documentation/Data Format.md describes every field that app/js/toml-io.js declares, and the example covers them.
// @relation(STO-0011, scope=file)
// @relation(SYN-0001, scope=file)
// @relation(SYN-0002, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const io = require('../app/js/toml-io.js');
const { withTasks } = require('./example.js');

const doc = fs.readFileSync(path.join(__dirname, '..', 'documentation', 'Data Format.md'), 'utf8');
const all = (schema) => [].concat(schema.top || [], ...(schema.arrays || []).map((a) => a.fields),
  ...(schema.maps || []).map((m) => (m.value.fields || []))).concat((schema.arrays || []).flatMap((a) => a.fields).flatMap((f) => f.fields || []));

test('every file and every field is in Data Format.md', () => {
  const missing = [];
  for (const [kind, schema] of Object.entries(io.SCHEMAS)) {
    if (!doc.includes('## ' + schema.path.replace('<id>', '&lt;id&gt;'))) missing.push(schema.path);
    for (const f of all(schema).concat((schema.top || []).flatMap((x) => x.fields || []))) if (!doc.includes('`' + f.name + '`') && !doc.includes(f.name + ' =') && !doc.includes(', ' + f.name)) missing.push(kind + '.' + f.name);
    for (const m of schema.maps || []) if (!doc.includes(m.name)) missing.push(kind + '.' + m.name);
    for (const a of schema.arrays || []) if (!doc.includes('[[' + a.name + ']]')) missing.push(kind + '.[[' + a.name + ']]');
  }
  assert.deepEqual(missing, []);
});

test('the examples of the tasks in the document are read without an error and are canonical', () => {
  const blocks = [...doc.matchAll(/```toml\n# (tasks\/\S+)\n([\s\S]*?)```/g)];
  assert.equal(blocks.length, 3);
  for (const [, p, text] of blocks) {
    const r = io.parseFile(p, text);
    assert.deepEqual(r.problems, [], p);
    assert.equal(io.serialize(r.kind, r.data), text, p);
  }
});

test('the example folder gives every field a value', () => {
  // the files of the sync with WABS are not in the example, the original's data (tests/sync-fixture.js)
  const files = Object.entries(Object.assign(withTasks(), require('./sync-fixture.js').DATA)).map(([p, t]) => io.parseFile(p, t));
  const unused = [];
  for (const [kind, schema] of Object.entries(io.SCHEMAS)) {
    const data = files.filter((f) => f.kind === kind).map((f) => f.data);
    const used = (records, fields, where) => fields.forEach((f) => {
      const values = records.map((r) => r[f.name]);
      if (!values.some((v) => v !== null && v !== '' && v !== false && !(Array.isArray(v) && !v.length) && !(f.def && v === f.def))) unused.push(where + f.name);
      if (f.type === 'rows') used(values.flat(), f.fields, where + f.name + '.');
      if (f.type === 'inline' && f.orNull) used(values.filter(Boolean), f.fields, where + f.name + '.');
      // every value of the fixed sets of a task is seen in one
      if (kind === 'task' && f.type === 'enum') f.values.forEach((v) => { if (!values.includes(v)) unused.push(where + f.name + ' ' + v); });
    });
    used(data, schema.top || [], kind + '.');
    for (const a of schema.arrays || []) used(data.flatMap((d) => d[a.name]), a.fields, kind + '.' + a.name + '.');
    for (const m of schema.maps || []) if (!data.some((d) => Object.values(d[m.name]).some((v) => v && (typeof v !== 'object' || Object.values(v).some(Boolean))))) unused.push(kind + '.' + m.name);
  }
  assert.deepEqual(unused, []);
});
