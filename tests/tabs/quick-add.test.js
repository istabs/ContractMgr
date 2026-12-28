// A task from one line of text (domain/tasks/quick-add.js).
// @relation(TSK-0009, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const Q = require('../../app/js/domain/tasks/quick-add.js');
const M = require('../../app/js/model.js');
const io = require('../../app/js/toml-io.js');

const m = M.build([
  io.parseFile('people.toml', 'schema = 1\n\n[[people]]\nid = "1"\nref = "abs"\n\n[[people]]\nid = "2"\nref = "Maria João"\n'),
  io.parseFile('tasks/tasks.toml', 'schema = 1\n\n[[lists]]\nid = "1"\nname = "work"\n\n[[lists]]\nid = "2"\nname = "Obras de casa"\n\n[[lists]]\nid = "3"\nname = "Old"\narchived = true\n'),
  io.parseFile('tasks/items/1.toml', 'schema = 1\ntitle = "x"\ntags = ["Legal"]\n')
]);
const TODAY = '2027-01-05'; // a Tuesday
const parse = (line) => Q.parse(m, line, TODAY);

test('the example of the plan', () => {
  assert.deepEqual(parse('Call the supplier !high #legal @abs ^work due:2027-01-08 14:00'), {
    title: 'Call the supplier', priority: 'high', tags: ['Legal'], assignee: '1', list: '1', due: '2027-01-08', due_time: '14:00', start: null, unknown: []
  });
});

test('empty, blank and plain text', () => {
  for (const line of ['', '   ', null, undefined]) assert.equal(parse(line).title, '');
  assert.equal(parse('  two \t blanks  ').title, 'two blanks');
  assert.equal(parse('Item #3 at a@b.com! 14:00 price: 5').title, 'Item #3 at a@b.com! 14:00 price: 5');
});

test('names with spaces, in quotes, whatever their case and accents', () => {
  const r = parse('x @"maria joão" ^"  obras DE casa" #"two  words"');
  assert.deepEqual([r.assignee, r.list, r.tags, r.title], ['2', '2', ['two words'], 'x']);
});

test('the same tag twice is one; the spelling of the folder wins', () => {
  assert.deepEqual(parse('#LEGAL #legal #New #new').tags, ['Legal', 'New']);
});

test('days: named, relative and written', () => {
  const day = (s) => parse('due:' + s).due;
  assert.equal(day('today'), '2027-01-05');
  assert.equal(day('Tomorrow'), '2027-01-06');
  assert.equal(day('tue'), '2027-01-05');
  assert.equal(day('mon'), '2027-01-11');
  assert.equal(day('+0d'), '2027-01-05');
  assert.equal(day('+2w'), '2027-01-19');
  assert.equal(day('2028-02-29'), '2028-02-29');
  assert.equal(Q.dayOf('+1d', '9999-12-31'), null);
});

test('start and the time of the due date only', () => {
  const r = parse('start:today due:tomorrow 09:30 go');
  assert.deepEqual([r.start, r.due, r.due_time, r.title], ['2027-01-05', '2027-01-06', '09:30', 'go']);
  assert.equal(parse('due:today 25:00').due_time, null);
  assert.equal(parse('due:today 25:00').title, '25:00');
  assert.equal(parse('start:today 09:00').title, '09:00');
  assert.equal(parse('due:today now 09:00').title, 'now 09:00');
});

test('what is not understood stays in the title and is said', () => {
  const r = parse('!urgente @nobody ^nowhere due:2027-02-30 !high !low @abs @"Maria João" due:today due:tomorrow ^work ^"Obras de casa"');
  assert.equal(r.title, '!urgente @nobody ^nowhere due:2027-02-30 !low @"Maria João" due:tomorrow ^"Obras de casa"');
  assert.deepEqual(r.unknown.map((u) => u.why), ['is not a priority', 'is not a person of the folder', 'is not a list of the folder',
    'is not a day', 'is a second priority', 'is a second person', 'is a second due date', 'is a second list']);
  assert.equal(r.priority, 'high');
});

test('marks alone, "!none", a long tag, and the backslash', () => {
  assert.equal(parse('! # @ ^ !none').title, '! # @ ^');
  const long = parse('#' + 'x'.repeat(51));
  assert.equal(long.tags.length, 0);
  assert.equal(long.unknown.length, 1);
  assert.equal(parse('#' + 'x'.repeat(50)).tags.length, 1);
  assert.equal(parse('\\#legal \\@abs \\due:today').title, '#legal @abs due:today');
  assert.equal(parse('\\').title, '\\');
});

test('an archived list can be named', () => {
  assert.equal(parse('^old').list, '3');
});

test('hostile text is only text', () => {
  const r = parse('<img onerror=alert(1)> #<b> ^constructor @__proto__');
  assert.equal(r.title, '<img onerror=alert(1)> ^constructor @__proto__');
  assert.deepEqual(r.tags, ['<b>']);
});
