// Port of the original's contracts/tests/test_people_contracts.py, UI-0011 part (lines 79-93): the People table has
// no Edit links or Delete buttons in its rows, for any role, while Suppliers keep theirs; a person is still reached
// by the reference link and deleted from the Edit form.
// @relation(UI-0011, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./m6a-helpers.js');
const P = require('../app/js/ui/pages/people.js');
const S = require('../app/js/ui/pages/suppliers.js');

const m = H.model(H.folder({ suppliers: [{ id: 's1', name: 'Acme' }] }));
const page = (pg, hash, opts) => String(pg.render(H.ctx(m, Object.assign({ hash }, opts))));

test('the People table has no Edit links or Delete buttons, for every role, but suppliers keep theirs', () => {
  for (const who of ['a', 'e', 'v', null]) {
    const people = page(P.people, '#/contracts/people', { who });
    assert.doesNotMatch(people, />Edit</, String(who));
    assert.doesNotMatch(people, />Delete</, String(who));
    assert.doesNotMatch(people, /row-actions/, String(who));
    const head = /<thead>([\s\S]*?)<\/thead>/.exec(people)[1];
    assert.equal((head.match(/<th[ >]/g) || []).length, 6, 'five columns and the count, no blank actions header: ' + who);
  }
  const suppliers = page(S.list, '#/contracts/suppliers', { who: 'a' });
  assert.match(suppliers, />Edit</);
  assert.match(suppliers, />Delete</);
});

test('a person is still reached from the reference link and deleted from the Edit form', () => {
  assert.match(page(P.people, '#/contracts/people', { who: 'a' }), /href="#\/contracts\/people\/a\/edit"/);
  const form = page(P.personEdit, '#/contracts/people/a/edit', { who: 'a' });
  assert.match(form, /<button type="submit" form="record-delete-form" class="danger">Delete<\/button>/);
  assert.match(form, /<form id="record-delete-form" method="post" data-form="delete" data-confirm="Delete this record\?"><\/form>/);
});
