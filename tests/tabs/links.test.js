// Links inside notes (domain/tasks/links.js).
// @relation(LNK-0003, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../../app/js/domain/tasks/links.js');
const M = require('../../app/js/model.js');
const R = require('../../app/js/ui/router.js');
const { files } = require('./example.js');

const whole = (text) => L.parse(text).map((p) => p.raw || p.text).join('');

test('the pieces of a text are the whole text', () => {
  const text = 'a [[task:1]] b [[person:CSA|the boss]][[contract: 2027-1 ]] c';
  assert.deepEqual(L.parse(text).filter((p) => p.kind).map((p) => [p.kind, p.key, p.label]), [['task', '1', ''], ['person', 'CSA', 'the boss'], ['contract', '2027-1', '']]);
  assert.equal(whole(text), text);
  assert.deepEqual(L.parse(''), []);
  assert.deepEqual(L.parse(null), []);
});

test('what is not a token stays text; a long or broken one is not cut', () => {
  for (const s of ['[[task]]', '[[task:]]', '[[task:  ]]', '[[unknown:1]]', '[[task:1', '[task:1]', '[[task:a\nb]]', '[[task:' + 'x'.repeat(81) + ']]']) {
    assert.deepEqual(L.parse(s), [{ text: s }], JSON.stringify(s));
  }
  assert.equal(L.parse('[[task:' + 'x'.repeat(80) + ']]')[0].kind, 'task');
  assert.equal(L.parse('[[[[task:1]]')[1].key, '1');
});

test('what a token names', () => {
  const m = M.build(files());
  const t = L.target(m, 'task', '1');
  assert.deepEqual([t.name, t.params.id], ['tasks:detail', '1']);
  assert.ok(R.href(t.name, t.params));
  const p = m.people[0], x = L.target(m, 'person', p.ref.toLowerCase());
  assert.equal(x.params.id, p.id);
  assert.ok(R.href(x.name, x.params));
  assert.equal(L.target(m, 'task', 'nothing'), null);
  assert.equal(L.target(m, 'task', 'constructor'), null);
  assert.equal(L.target(m, 'person', 'nobody'), null);
  assert.equal(L.target(m, 'person', '  '), null);
  assert.deepEqual(L.target(m, 'contract', '7'), { external: true });
  assert.equal(L.target(m, 'other', '7'), null);
});

test('5 000 opening brackets take no time', () => {
  const start = Date.now();
  L.parse('[[task:'.repeat(5000) + '[[task:x|'.repeat(5000));
  assert.ok(Date.now() - start < 1000);
});
