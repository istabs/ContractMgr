// Forms drawn as the original's templates draw them, with the errors of a refused form under each field.
// @relation(UI-0010, scope=file)
// @relation(SEC-0003, scope=file)
// @relation(UI-0021, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../app/js/ui/forms.js');

const s = (x) => String(x);

test('a text field as Django renders it: id_<name>, maxlength, required; the value escaped', () => {
  const out = s(F.field({ name: 'name', label: 'Name', max: 200, required: true }, '"><script>x</script>', {}));
  assert.match(out, /^<p class="field">/);
  assert.match(out, /<label for="id_name">Name<\/label><input type="text" name="name" value="&quot;&gt;&lt;script&gt;x&lt;\/script&gt;" maxlength="200" required id="id_name">/);
  assert.doesNotMatch(out, /field-error/);
});

test('errors: has-error and one span per message, only for that field', () => {
  const errors = { name: ['Este campo é obrigatório.', 'Second <b>'], group: ['other'] };
  const out = s(F.field({ name: 'name', label: 'Name' }, '', errors));
  assert.match(out, /<p class="field has-error">/);
  assert.equal(out.match(/class="field-error"/g).length, 2);
  assert.match(out, /Second &lt;b&gt;/);
  assert.doesNotMatch(out, /other/);
  assert.doesNotMatch(s(F.field({ name: 'constructor', label: 'C' }, '', {})), /field-error/, 'a key of every object is no error');
});

test('values: absent, empty, zero, null', () => {
  assert.match(s(F.field({ name: 'n', label: 'N' }, null)), /value=""/);
  assert.match(s(F.field({ name: 'n', label: 'N' }, undefined)), /value=""/);
  assert.match(s(F.field({ name: 'n', label: 'N', type: 'number' }, 0)), /value="0"/);
});

test('a choice: Django\'s empty choice unless required, the current one selected, labels escaped', () => {
  const spec = { name: 'title', label: 'Title', type: 'select', options: [{ value: '1', label: 'Dr.' }, { value: '2', label: '<Eng>' }] };
  const out = s(F.field(spec, '2'));
  assert.match(out, /<option value="">---------<\/option>/);
  assert.match(out, /<option value="2" selected>&lt;Eng&gt;<\/option>/);
  assert.doesNotMatch(out, /value="1" selected/);
  assert.match(s(F.field(spec, '')), /<option value="" selected>---------/);
  assert.doesNotMatch(s(F.field(Object.assign({}, spec, { required: true }), '1')), /---------/);
  assert.match(s(F.field(Object.assign({}, spec, { required: true, blank: 'Any' }), '1')), /<option value="">Any<\/option>/);
  assert.match(s(F.field(Object.assign({}, spec, { options: [] }), '')), /<select name="title" id="id_title">\n  <option value="" selected>---------<\/option>\n<\/select>/);
});

test('other widgets: text area, check box, date, number', () => {
  assert.match(s(F.field({ name: 'notes', label: 'Notes', type: 'textarea' }, '</textarea><script>')), /<textarea name="notes" cols="40" rows="10" id="id_notes">\n&lt;\/textarea&gt;&lt;script&gt;<\/textarea>/);
  assert.match(s(F.field({ name: 'archived', label: 'Archived', type: 'checkbox' }, true)), /<input type="checkbox" name="archived" id="id_archived" checked>/);
  assert.doesNotMatch(s(F.field({ name: 'archived', label: 'Archived', type: 'checkbox' }, false)), /checked/);
  assert.match(s(F.field({ name: 'd', label: 'D', type: 'date' }, '2026-01-05')), /value="2026-01-05" placeholder="YYYY-MM-DD"/);
  assert.match(s(F.field({ name: 'n', label: 'N', type: 'number', min: 0, maxValue: 9 }, 3)), /min="0" max="9"/);
  assert.match(s(F.field({ name: 'n', label: 'N', help: 'A <hint>' }, '')), /<small>A &lt;hint&gt;<\/small>/);
});

test('a form: the fields in order with their values and errors, named for the shell', () => {
  const fields = [{ name: 'name', label: 'Name' }, { name: 'group', label: 'Group' }];
  const out = s(F.form({ name: 'supplier', fields, values: { name: 'Acme', group: 'DGA' }, errors: { group: ['Bad.'] } }));
  assert.match(out, /^<form method="post" class="stack narrow" id="record-form" data-form="supplier">/);
  assert.ok(out.indexOf('id_name') < out.indexOf('id_group'));
  assert.match(out, /value="Acme"/);
  assert.match(out, /<span class="field-error">Bad.<\/span>/);
  assert.deepEqual(F.names(fields), ['name', 'group']);
  assert.match(s(F.form({ name: 'x', fields: [], id: 'other', cls: 'stack' })), /class="stack" id="other" data-form="x"/);
});

test('_form_actions.html: Save; Delete only when allowed, tied to a form of its own that asks first', () => {
  const plain = s(F.actions({}));
  assert.match(plain, /<button type="submit" form="record-form">Save<\/button>/);
  assert.doesNotMatch(plain, /Delete|record-delete-form/);
  const del = s(F.actions({ canDelete: true, deleteMessage: 'Delete "this"?' }));
  assert.match(del, /<button type="submit" form="record-delete-form" class="danger">Delete<\/button>/);
  assert.match(del, /<form id="record-delete-form" method="post" data-form="delete" data-confirm="Delete &quot;this&quot;\?"><\/form>/);
  assert.match(s(F.actions({ canDelete: true })), /data-confirm="Delete this record\?"/, 'the original\'s wording');
  assert.match(s(F.actions({ form: 'x' })), /form="x">Save/);
});

test('values(): what a form holds, as the services take it', () => {
  const el = (o) => Object.assign({ name: '', type: 'text', value: '', disabled: false, tagName: 'INPUT' }, o);
  const form = { elements: [
    el({ name: 'name', value: ' Acme ' }), el({ name: 'on', type: 'checkbox', checked: true, value: 'on' }),
    el({ name: 'off', type: 'checkbox', checked: false }), el({ name: 'r', type: 'radio', checked: false, value: 'a' }),
    el({ name: 'r', type: 'radio', checked: true, value: 'b' }), el({ name: 'dis', value: 'x', disabled: true }),
    el({ name: 'many', tagName: 'SELECT', multiple: true, options: [{ value: '1', selected: true }, { value: '2', selected: false }, { value: '3', selected: true }] }),
    el({ name: '', value: 'no name' }), el({ name: 'go', type: 'submit', value: 'Save' }),
  ] };
  assert.deepEqual(F.values(form), { name: ' Acme ', on: 'on', r: 'b', many: ['1', '3'] });
  assert.deepEqual(F.values({ elements: [] }), {});
});

// M9 (STO-0040)
// @relation(STO-0040, scope=function)
test('keepStored: the stored ids that are not among the choices are added once, labelled; nothing for none', () => {
  const options = [{ value: 'a', label: 'A' }];
  assert.deepEqual(F.keepStored(options, null), options);
  assert.deepEqual(F.keepStored(options, ''), options);
  assert.deepEqual(F.keepStored(options, 'a'), options);
  assert.deepEqual(F.keepStored(options, []), options);
  assert.deepEqual(F.keepStored(options, 'b'), [options[0], { value: 'b', label: 'b (not found)' }]);
  assert.deepEqual(F.keepStored(options, ['a', 'c', 'b', 'c']), [options[0], { value: 'c', label: 'c (not found)' }, { value: 'b', label: 'b (not found)' }]);
  assert.deepEqual(F.keepStored(options, 'z', (id) => 'Z ' + id), [options[0], { value: 'z', label: 'Z z' }]);
  assert.deepEqual(F.keepStored(options, 'z', () => null), [options[0], { value: 'z', label: 'z (not found)' }]);
  assert.equal(options.length, 1, 'the choices given are not changed');
});

// ---- the form after a reload (STO-0045)

// @relation(STO-0045, scope=function)
test('initial: what a form held when it was drawn, each kind of field, whatever was typed since', () => {
  const opt = (value, defaultSelected) => ({ value, defaultSelected, selected: false });
  const elements = [
    { name: 'a', tagName: 'INPUT', type: 'text', value: 'typed', defaultValue: 'drawn' },
    { name: 't', tagName: 'TEXTAREA', type: 'textarea', value: 'typed', defaultValue: '' },
    { name: 'on', tagName: 'INPUT', type: 'checkbox', value: 'on', checked: false, defaultChecked: true },
    { name: 'off', tagName: 'INPUT', type: 'checkbox', value: 'on', checked: true, defaultChecked: false },
    { name: 'r', tagName: 'INPUT', type: 'radio', value: '1', checked: false, defaultChecked: true },
    { name: 'r', tagName: 'INPUT', type: 'radio', value: '2', checked: true, defaultChecked: false },
    { name: 's', tagName: 'SELECT', value: '', options: [opt('', false), opt('x', true)] },
    { name: 'first', tagName: 'SELECT', value: 'y', options: [opt('x', false), opt('y', false)] },
    { name: 'none', tagName: 'SELECT', value: '', options: [] },
    { name: 'm', tagName: 'SELECT', multiple: true, options: [opt('1', true), opt('2', false), opt('3', true)] },
    { name: 'dis', tagName: 'INPUT', type: 'text', disabled: true, defaultValue: 'x' },
    { name: 'go', tagName: 'BUTTON', type: 'submit', value: '1' }, { name: '', tagName: 'INPUT', type: 'text', defaultValue: 'x' }
  ];
  assert.deepEqual(F.initial({ elements }), { a: 'drawn', t: '', on: 'on', r: '1', s: 'x', first: 'x', none: '', m: ['1', '3'] });
});

// @relation(STO-0045, scope=function)
test('merged: the fields the person changed keep what was typed, the others show the folder as it is now', () => {
  const base = { mine: 'a', theirs: 'a', both: 'a', same: 'a', ticked: 'on', list: ['1'], list2: ['1'] };
  const typed = { mine: 'b', theirs: 'a', both: 'b', same: 'a', fresh: 'on', list: ['1', '2'], list2: ['1'] };
  const now = { mine: 'a', theirs: 'c', both: 'c', same: 'a', ticked: 'on', list: ['1'], list2: ['3'], role_new: 'x' };
  assert.deepEqual(F.merged(typed, base, now),
    { mine: 'b', theirs: 'c', both: 'b', same: 'a', fresh: 'on', list: ['1', '2'], list2: ['3'], role_new: 'x' }, 'a box unticked stays unticked');
  assert.deepEqual(F.merged({}, {}, {}), {});
  assert.deepEqual(F.merged({ constructor: 'x' }, {}, {}), { constructor: 'x' }, 'only own names count');
});
