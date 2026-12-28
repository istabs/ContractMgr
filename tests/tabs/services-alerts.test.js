// The calendar file of the data folder (services/alerts.js, repo.saveCalendar): written when asked, by who may, and never
// over what is not the application's.
// @relation(ALR-0011, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const V = require('../../app/js/services/alerts.js');
const { world, ADMIN, EDITOR, VIEWER } = require('./services.js');

const PATH = 'tasks/calendar.ics';
const TASKS = { 1: 'due = 2027-01-08\nassignee = "1"\n', 2: 'due = 2027-01-09\nassignee = "2"\n', 3: 'due = 2027-01-09\nstatus = "done"\n' };
const text = async (w) => { const f = await w.storage.read(PATH, 1e9); return f && f.text; };
const refused = (p, name, re) => assert.rejects(p, (e) => { assert.equal(e.name === 'RepoError' ? e.code : e.name, name, e.message); if (re) assert.match(e.message, re); return true; });

test('saved with the tasks of everybody, as events or to-dos; the same again is not written; a change is', async () => {
  const w = await world({}, TASKS);
  assert.deepEqual(await V.save_calendar(w.repo, EDITOR, 'events'), { written: true });
  const first = await text(w);
  assert.equal(first.match(/BEGIN:VEVENT/g).length, 2);
  const at = (await w.storage.read(PATH, 0)).lastModified;
  assert.deepEqual(await V.save_calendar(w.repo, ADMIN, 'events'), { written: false });
  assert.equal((await w.storage.read(PATH, 0)).lastModified, at);
  assert.deepEqual(await V.save_calendar(w.repo, ADMIN, 'todos'), { written: true });
  assert.equal((await text(w)).match(/BEGIN:VTODO/g).length, 2);
  const model = w.repo.model; await w.repo.refresh();
  assert.equal(w.repo.model, model, 'the file is no part of the records');
});

test('a folder with no task still gets a calendar; an empty file left by a synchronisation is written', async () => {
  const w = await world();
  await w.storage.write(PATH, ' \n');
  assert.deepEqual(await V.save_calendar(w.repo, ADMIN, 'nonsense'), { written: true });
  assert.match(await text(w), /^BEGIN:VCALENDAR[\s\S]*END:VCALENDAR\r\n$/);
});

test('refused: a viewer, nobody, a folder for reading only; nothing is written', async () => {
  const w = await world({}, TASKS);
  for (const who of [VIEWER, null, {}]) await refused(V.save_calendar(w.repo, who, 'events'), 'Forbidden');
  w.repo.readOnly = true; await refused(V.save_calendar(w.repo, ADMIN, 'events'), 'read-only');
  assert.equal(await text(w), null);
});

test('refused: over a file that is not a calendar of TABS, or a folder that is not as it should be, or gone', async () => {
  const w = await world({}, TASKS);
  for (const other of ['BEGIN:VCALENDAR\nPRODID:-//Other//EN\n', 'x']) {
    await w.storage.write(PATH, other);
    await refused(V.save_calendar(w.repo, ADMIN, 'events'), 'blocked', /is not a calendar of the tasks that this application wrote/);
    assert.equal(await text(w), other);
  }
  const read = w.storage.read; w.storage.read = (p, max) => p === PATH ? Promise.resolve({ text: null, notText: true, size: 3, lastModified: 1 }) : read.call(w.storage, p, max);
  await refused(V.save_calendar(w.repo, ADMIN, 'events'), 'blocked'); w.storage.read = read;
  await w.storage.remove(PATH);
  await w.storage.write('Tasks/x.toml', '');
  await refused(V.save_calendar(w.repo, ADMIN, 'events'), 'blocked', /other capitals/);
  const g = await world({}, TASKS); g.storage.list = async () => [];
  await refused(V.save_calendar(g.repo, ADMIN, 'events'), 'gone');
  assert.equal(await text(g), null);
});

test('a read or a write that fails, and the other tabs that can\'t be held back, are said; the next one works', async () => {
  const w = await world({}, TASKS), s = w.storage, { read, write } = s;
  s.read = (p, max) => p === PATH ? Promise.reject(new Error('busy.')) : read.call(s, p, max);
  await refused(V.save_calendar(w.repo, ADMIN, 'events'), 'write', /could not be read to check it before saving, so nothing was saved: busy$/); s.read = read;
  s.write = async () => { throw new Error('disk full'); };
  await refused(V.save_calendar(w.repo, ADMIN, 'events'), 'write', /could not be saved: disk full/); s.write = write;
  const lock = w.repo.lock; w.repo.lock = () => Promise.reject(new Error('no lock'));
  await refused(V.save_calendar(w.repo, ADMIN, 'events'), 'lock'); w.repo.lock = lock;
  assert.deepEqual(await V.save_calendar(w.repo, ADMIN, 'events'), { written: true });
});

test('to download: the tasks and the default reminder of this device, any role', async () => {
  const w = await world({}, TASKS), c = (who, o) => V.calendar(w.repo, who, o);
  assert.equal(c(VIEWER, { whose: 'all' }).match(/BEGIN:VEVENT/g).length, 2);
  assert.equal(c(EDITOR, { whose: 'assigned', kind: 'todos' }).match(/BEGIN:VTODO/g).length, 1);
  assert.doesNotMatch(c(ADMIN, { whose: 'all' }), /VALARM/);
  assert.equal(c(ADMIN, { whose: 'all', before: 10 }).match(/BEGIN:VALARM/g).length, 2);
});
