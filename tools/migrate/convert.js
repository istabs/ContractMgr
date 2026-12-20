// Converts a dump of ContractMgr's database (`manage.py dumpdata ... --natural-foreign`) into a data folder.
// Usage: node tools/migrate/convert.js <dump.json> <empty output folder> [--tenant <slug>]
// The steps and the checks are in documentation/Migration from ContractMgr.md.
// @relation(STO-0008, scope=file)
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const U = require('../../app/js/util.js');
const io = require('../../app/js/toml-io.js');
const M = require('../../app/js/model.js');

// Every field of every model that is converted, and what becomes of it. A field that is not listed
// stops the conversion: the format would lose it without a word.
const DROPPED = ['tenant', 'legacy_path', 'updated_at'];
const MODELS = {
  'tenants.tenant': ['slug', 'name', 'is_active', 'created_at'],
  'tenants.membership': ['user', 'tenant', 'role'],
  'scopes.scope': ['name', 'parent', 'path', 'started', 'ended', 'created_at'],
  'scopes.movebatch': ['user', 'summary', 'created_at', 'undone_at'],
  'scopes.moveentry': ['batch', 'scope_pk', 'scope_name', 'old_parent_pk', 'new_parent_pk'],
  'contracts.supplier': ['name', 'group'],
  'contracts.title': ['name'],
  'contracts.keyperson': ['ref', 'name', 'title', 'organisation', 'role'],
  'contracts.contract': ['number', 'contract_date', 'aka', 'description', 'value', 'scope', 'supplier', 'manager', 'tender_ref',
    'tender', 'starts_on', 'ends_on', 'real_starts_on', 'real_ends_on', 'notes', 'forecast_dist', 'archived', 'inherits', 'created_at'],
  'contracts.contractnumbersequence': ['year', 'last'],
  'contracts.contractcharge': ['contract', 'key', 'forecast', 'plan', 'real'],
  'contracts.contractjournalentry': ['contract', 'date', 'author', 'author_name', 'description', 'body', 'created_at',
    'kind', 'owner', 'due', 'done_at'],
  'contracts.journalimage': ['name', 'content_type', 'data', 'created_at'],
  'contracts.contractevent': ['contract', 'at', 'user', 'author', 'from_state', 'to_state', 'text'],
  'tenders.tendertype': ['code', 'description', 'max_price', 'min_entities', 'days_go_to_ismn', 'days_prep_to_done', 'days_total',
    'months', 'phase_offsets'],
  'tenders.tender': ['internal_id', 'reference', 'aka', 'description', 'scope', 'tender_type', 'price_base', 'state', 'state_due',
    'focal_np', 'focal_nac', 'focal_umc', 'lots', 'notes', 'archived', 'created_at'],
  'tenders.tenderphase': ['tender', 'phase', 'due_on', 'real_on'],
  'tenders.tenderevent': ['tender', 'at', 'user', 'author', 'from_state', 'to_state', 'text'],
  'tenders.tenderjournalentry': ['tenders', 'date', 'author', 'author_name', 'description', 'body', 'created_at',
    'kind', 'owner', 'due', 'done_at'],
  'dashboard.highlight': ['user', 'date', 'text', 'created_at'],
};
// The apps of ContractMgr: a model of theirs that is not above can't be converted. Other apps (auth, sessions...) are ignored.
const APPS = ['tenants', 'scopes', 'contracts', 'tenders', 'dashboard', 'todos'];
// The models whose key is the id of a record of the folder.
const KEYED = ['scopes.scope', 'scopes.movebatch', 'contracts.supplier', 'contracts.title', 'contracts.keyperson', 'contracts.contract',
  'contracts.contractjournalentry', 'contracts.journalimage', 'contracts.contractevent', 'tenders.tendertype', 'tenders.tender',
  'tenders.tenderevent', 'tenders.tenderjournalentry', 'dashboard.highlight'];
const IMAGE_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };

class ConvertError extends Error {}

// @relation(STO-0008, scope=function)
function convert(dump, options = {}) {
  if (!Array.isArray(dump)) throw new ConvertError('The dump is not a list of records: was it made by manage.py dumpdata?');
  const notes = [];
  // maps keyed by what the dump says: without a prototype, so that __proto__ or constructor are ordinary keys
  const by = Object.create(null);
  const ignored = Object.create(null);
  const users = Object.create(null);
  for (const r of dump) {
    if (!r || typeof r.model !== 'string' || !r.fields || typeof r.fields !== 'object') throw new ConvertError('A record of the dump has no model or fields');
    const model = r.model.toLowerCase();
    if (model === 'auth.user' && typeof r.fields.username === 'string') users[r.pk] = r.fields.username;
    if (!Object.hasOwn(MODELS, model)) {
      if (APPS.includes(model.split('.')[0])) throw new ConvertError(`The dump has ${model}, which the converter does not know; the format would lose it`);
      ignored[model] = (ignored[model] || 0) + 1;
      continue;
    }
    for (const k of Object.keys(r.fields)) {
      if (!MODELS[model].includes(k) && !DROPPED.includes(k)) throw new ConvertError(`${model} ${r.pk} has a field ${k} that the converter does not know`);
    }
    // the key becomes an id, and the name of a file for a contract, a tender or a picture
    if (KEYED.includes(model) && !U.isId(String(r.pk))) throw new ConvertError(`${model} ${JSON.stringify(r.pk)} has a key that is not an id`);
    (by[model] = by[model] || []).push(r);
  }
  for (const [model, n] of Object.entries(ignored).sort()) notes.push(`${model}: ${n} records not converted (not part of the data folder)`);
  const all = (model) => by[model] || [];

  // ---- the tenant
  const tenants = all('tenants.tenant');
  let tenant;
  if (options.tenant) tenant = tenants.find((t) => t.fields.slug === options.tenant);
  else if (tenants.length === 1) tenant = tenants[0];
  if (!tenant) {
    const slugs = tenants.map((t) => t.fields.slug).sort();
    throw new ConvertError(options.tenant ? `No tenant ${options.tenant} in the dump; it has: ${slugs.join(', ') || 'none'}`
      : `The dump has ${slugs.length} tenants (${slugs.join(', ') || 'none'}): choose one with --tenant <slug>`);
  }
  const slug = tenant.fields.slug;
  const mine = (model) => all(model).filter((r) => r.fields.tenant === undefined || r.fields.tenant === tenant.pk
    || (Array.isArray(r.fields.tenant) && r.fields.tenant[0] === slug));
  const others = Object.keys(MODELS).filter((m) => m !== 'tenants.tenant')
    .reduce((n, m) => n + all(m).length - mine(m).length, 0);
  if (others) notes.push(`${others} records of other tenants were left out`);

  // ---- values
  // The writer refuses a value that is not what its field holds (a "day" that would write a table of its own):
  // the conversion stops, naming the file.
  const write = (where, kind, data) => {
    try {
      return io.serialize(kind, data);
    } catch (e) {
      throw new ConvertError(`${where}: ${e.message}`);
    }
  };
  const list = (r, field) => {
    const v = r.fields[field];
    if (v === null || v === undefined) return [];
    if (!Array.isArray(v)) throw new ConvertError(`${r.model} ${r.pk}: ${field} is not a list`);
    return v;
  };
  const id = (v) => (v === null || v === undefined ? undefined : String(Array.isArray(v) ? v[0] : v));
  const text = (v) => (v === null || v === undefined ? '' : String(v));
  const day = (v) => v || undefined;
  // a value that can't be read is passed on as it is, so that the writer refuses it and names the field
  const moment = (v) => (v ? U.instantOf(v) || String(v) : undefined);
  const money = (v) => (v === null || v === undefined || v === '' ? undefined : U.centsOf(v) ?? String(v));
  const int = (v) => (v === null || v === undefined ? undefined : v);
  const clean = (o) => {
    for (const k of Object.keys(o)) if (o[k] === undefined || o[k] === '' || o[k] === false) delete o[k];
    return o;
  };

  // ---- people and users: a user is the key person whose ref is the username, ignoring case
  const people = mine('contracts.keyperson');
  const personOf = (user) => {
    const name = Array.isArray(user) ? user[0] : typeof user === 'number' ? users[user] : user;
    if (typeof name !== 'string') return undefined;
    const p = people.find((x) => x.fields.ref.toLowerCase() === name.toLowerCase());
    return p ? String(p.pk) : undefined;
  };
  const userName = (user) => (Array.isArray(user) ? user[0] : typeof user === 'number' ? users[user] || '#' + user : user);

  // ---- pictures, which the notes name by the address of the original
  const files = Object.create(null);
  const images = Object.create(null);
  for (const r of mine('contracts.journalimage')) {
    const ext = Object.hasOwn(IMAGE_TYPES, String(r.fields.content_type).toLowerCase()) ? IMAGE_TYPES[String(r.fields.content_type).toLowerCase()] : undefined;
    if (!ext) { notes.push(`picture ${r.pk} is ${r.fields.content_type}, which the application does not show: left out`); continue; }
    images[r.pk] = ext;
    files[`images/${r.pk}.${ext}`] = Buffer.from(r.fields.data || '', 'base64');
  }
  const IMG = new RegExp('^/t/[A-Za-z0-9_-]{1,50}/contracts/images/(\\d{1,9})/$');
  const SERVER = /^\/t\/[^/"]+\/([^"?#]*?)\/?([?#][^"]*)?$/;
  const body = (html, where) => text(html).replace(/\b(href|src)="([^"]*)"/g, (all, attr, url) => {
    const img = IMG.exec(url);
    if (attr === 'src' && img) {
      if (images[img[1]]) return `src="images/${img[1]}.${images[img[1]]}"`;
      notes.push(`${where}: shows picture ${img[1]}, which the dump does not have`);
      return all;
    }
    const s = SERVER.exec(url);
    if (attr === 'href' && s) return `href="#/${s[1]}${s[2] || ''}"`;
    return all;
  });

  // ---- settings
  const roles = Object.create(null);
  for (const r of mine('tenants.membership')) {
    const p = personOf(r.fields.user);
    if (p) roles[p] = r.fields.role;
    else notes.push(`user ${userName(r.fields.user)} (${r.fields.role}) is no key person: add one with that ref and give it the role in settings.toml`);
  }
  const counters = Object.create(null);
  for (const r of mine('contracts.contractnumbersequence')) counters[String(r.fields.year)] = r.fields.last;
  const out = Object.create(null);
  out['settings.toml'] = write('settings.toml', 'settings', clean({ organisation: text(tenant.fields.name),
    time_zone: options.timeZone || io.DEFAULT_TIME_ZONE, counters, roles }));

  // ---- lists
  out['scopes.toml'] = write('scopes.toml', 'scopes', { scopes: mine('scopes.scope').map((r) => clean({ id: id(r.pk), name: text(r.fields.name),
    parent: id(r.fields.parent), started: day(r.fields.started), ended: day(r.fields.ended), created_at: moment(r.fields.created_at) })) });
  const entries = Object.create(null);
  for (const r of mine('scopes.moveentry').sort((a, b) => a.pk - b.pk)) {
    (entries[r.fields.batch] = entries[r.fields.batch] || []).push(clean({ scope: id(r.fields.scope_pk), name: text(r.fields.scope_name),
      from: id(r.fields.old_parent_pk), to: id(r.fields.new_parent_pk) }));
  }
  out['scopes-history.toml'] = write('scopes-history.toml', 'history', { moves: mine('scopes.movebatch').map((r) => {
    const p = personOf(r.fields.user);
    if (!p) notes.push(`move ${r.pk} was made by ${userName(r.fields.user)}, who is no key person: it has no author`);
    return clean({ id: id(r.pk), by: p, summary: text(r.fields.summary), created_at: moment(r.fields.created_at),
      undone_at: moment(r.fields.undone_at), entries: entries[r.pk] || [] });
  }) });
  out['suppliers.toml'] = write('suppliers.toml', 'suppliers', { suppliers: mine('contracts.supplier').map((r) => clean({ id: id(r.pk),
    name: text(r.fields.name), group: text(r.fields.group) })) });
  out['people.toml'] = write('people.toml', 'people', {
    titles: mine('contracts.title').map((r) => ({ id: id(r.pk), name: text(r.fields.name) })),
    people: people.map((r) => clean({ id: id(r.pk), ref: text(r.fields.ref), name: text(r.fields.name), title: id(r.fields.title),
      organisation: text(r.fields.organisation), role: text(r.fields.role) })),
  });
  out['tender-types.toml'] = write('tender-types.toml', 'types', { types: mine('tenders.tendertype').map((r) => {
    const offsets = Object.create(null);
    for (const [k, v] of Object.entries(r.fields.phase_offsets || {})) offsets[k] = v;
    return clean({ id: id(r.pk), code: text(r.fields.code), description: text(r.fields.description), max_price: money(r.fields.max_price),
      min_entities: int(r.fields.min_entities), days_go_to_ismn: int(r.fields.days_go_to_ismn), days_prep_to_done: int(r.fields.days_prep_to_done),
      days_total: int(r.fields.days_total), months: int(r.fields.months), phase_offsets: offsets });
  }) });
  out['highlights.toml'] = write('highlights.toml', 'highlights', { highlights: mine('dashboard.highlight').map((r) => clean({ id: id(r.pk),
    user: text(r.fields.user), date: day(r.fields.date), created_at: moment(r.fields.created_at), text: text(r.fields.text) })) });

  // ---- contracts
  const journal = (r, where) => clean({ id: id(r.pk), date: day(r.fields.date), author: id(r.fields.author), author_name: text(r.fields.author_name),
    kind: r.fields.kind === 'note' ? undefined : r.fields.kind, owner: id(r.fields.owner), due: day(r.fields.due), done_at: moment(r.fields.done_at),
    created_at: moment(r.fields.created_at), description: text(r.fields.description), body: body(r.fields.body, where) });
  const event = (r) => clean({ id: id(r.pk), at: moment(r.fields.at), author: text(r.fields.author), from_state: text(r.fields.from_state),
    to_state: text(r.fields.to_state), text: text(r.fields.text) });
  const children = (model, field) => {
    const map = Object.create(null);
    for (const r of mine(model)) (map[r.fields[field]] = map[r.fields[field]] || []).push(r);
    return (pk) => map[pk] || [];
  };
  const chargesOf = children('contracts.contractcharge', 'contract');
  const cJournalOf = children('contracts.contractjournalentry', 'contract');
  const cEventsOf = children('contracts.contractevent', 'contract');
  for (const r of mine('contracts.contract')) {
    const c = r.fields;
    out[io.pathOf('contract', id(r.pk))] = write(io.pathOf('contract', id(r.pk)), 'contract', clean({
      number: text(c.number), contract_date: day(c.contract_date), aka: text(c.aka), description: text(c.description), value: money(c.value),
      scope: id(c.scope), supplier: id(c.supplier), manager: id(c.manager), tender: id(c.tender), tender_ref: text(c.tender_ref),
      starts_on: day(c.starts_on), ends_on: day(c.ends_on), real_starts_on: day(c.real_starts_on), real_ends_on: day(c.real_ends_on),
      inherits: list(r, 'inherits').map(id), forecast_dist: c.forecast_dist === 'manual' ? undefined : c.forecast_dist, archived: !!c.archived,
      created_at: moment(c.created_at), notes: text(c.notes),
      charges: chargesOf(r.pk).map((x) => clean({ key: text(x.fields.key), forecast: money(x.fields.forecast), plan: money(x.fields.plan),
        real: money(x.fields.real) })),
      journal: cJournalOf(r.pk).map((x) => journal(x, `contracts/${r.pk}.toml journal ${x.pk}`)),
      events: cEventsOf(r.pk).map(event),
    }));
  }

  // ---- tenders: a pair of lots and a shared entry are stored in the tender that comes first
  const first = (ids) => ids.slice().sort(U.compareIds)[0];
  const phasesOf = children('tenders.tenderphase', 'tender');
  const tEventsOf = children('tenders.tenderevent', 'tender');
  const tJournal = Object.create(null);
  for (const x of mine('tenders.tenderjournalentry')) {
    const ids = list(x, 'tenders').map(id);
    if (!ids.length) { notes.push(`tender journal entry ${x.pk} belongs to no tender: left out`); continue; }
    const home = first(ids);
    (tJournal[home] = tJournal[home] || []).push(Object.assign(journal(x, `tenders/${home}.toml journal ${x.pk}`),
      { also: ids.filter((t) => t !== home) }));
  }
  for (const r of mine('tenders.tender')) {
    const t = r.fields;
    const tid = id(r.pk);
    const phases = Object.create(null);
    for (const p of phasesOf(r.pk)) {
      const dates = clean({ due_on: day(p.fields.due_on), real_on: day(p.fields.real_on) });
      if (Object.keys(dates).length) phases[p.fields.phase] = dates;
    }
    out[io.pathOf('tender', tid)] = write(io.pathOf('tender', tid), 'tender', clean({
      internal_id: text(t.internal_id), reference: text(t.reference), aka: text(t.aka), description: text(t.description), scope: id(t.scope),
      tender_type: id(t.tender_type), price_base: money(t.price_base), state: t.state, state_due: day(t.state_due), focal_np: id(t.focal_np),
      focal_nac: id(t.focal_nac), focal_umc: id(t.focal_umc), lots: list(r, 'lots').map(id).filter((x) => U.compareIds(tid, x) < 0),
      archived: !!t.archived, created_at: moment(t.created_at), notes: text(t.notes), phases,
      journal: tJournal[tid] || [], events: tEventsOf(r.pk).map(event),
    }));
  }
  for (const p of Object.keys(out)) files[p] = out[p];
  return { files, notes, counts: countsOf(by, mine) };
}

// What the dump holds, to compare with what the data folder holds once read.
function countsOf(by, mine) {
  const n = (m) => mine(m).length;
  return {
    scopes: n('scopes.scope'), suppliers: n('contracts.supplier'), titles: n('contracts.title'), people: n('contracts.keyperson'),
    types: n('tenders.tendertype'), highlights: n('dashboard.highlight'), contracts: n('contracts.contract'), tenders: n('tenders.tender'),
    charges: n('contracts.contractcharge'), 'contract journal': n('contracts.contractjournalentry'),
    'tender journal': mine('tenders.tenderjournalentry').filter((x) => (x.fields.tenders || []).length).length,
    'contract events': n('contracts.contractevent'), 'tender events': n('tenders.tenderevent'), pictures: n('contracts.journalimage'),
    moves: n('scopes.movebatch'), 'moved scopes': n('scopes.moveentry'),
  };
}

// The same counts, from the data folder as the application reads it.
function countsOfModel(m) {
  const sum = (map, f) => [...map.values()].reduce((s, x) => s + f(x), 0);
  return {
    scopes: m.scope.size, suppliers: m.supplier.size, titles: m.title.size, people: m.person.size, types: m.type.size,
    highlights: m.highlights.length, contracts: m.contract.size, tenders: m.tender.size,
    charges: sum(m.contract, (c) => (c.charges || []).length), 'contract journal': sum(m.contract, (c) => (c.journal || []).length),
    'tender journal': sum(m.tender, (t) => (t.journal || []).length), 'contract events': sum(m.contract, (c) => (c.events || []).length),
    'tender events': sum(m.tender, (t) => (t.events || []).length), pictures: m.image.size,
    moves: m.moves.length, 'moved scopes': m.moves.reduce((s, x) => s + (x.entries || []).length, 0),
  };
}

// Reads the converted files as the application will: every problem, and the counts.
function check(files) {
  const m = M.build(Object.keys(files).sort().filter((p) => io.roleOf(p) !== 'ignore')
    .map((p) => (io.roleOf(p) === 'image' ? io.imageFile(p) : io.parseFile(p, files[p]))));
  return { model: m, problems: m.problems, counts: countsOfModel(m) };
}

// What the dump says is printed without its control characters: no escape sequence reaches the terminal.
const printable = (s) => String(s).replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '?');

function main(argv) {
  const log = (s = '') => console.log(printable(s));
  const fail = (s) => console.error(printable(s));
  const args = argv.slice(2);
  const t = args.indexOf('--tenant');
  const tenant = t >= 0 ? args.splice(t, 2)[1] : undefined;
  if (args.length !== 2) {
    fail('Usage: node tools/migrate/convert.js <dump.json> <empty output folder> [--tenant <slug>]');
    return 2;
  }
  const [dumpPath, outDir] = args;
  if (fs.existsSync(outDir) && fs.readdirSync(outDir).length) {
    fail(`${outDir} is not empty: the converter writes only into a new or empty folder`);
    return 2;
  }
  let result;
  try {
    result = convert(JSON.parse(fs.readFileSync(dumpPath, 'utf8')), { tenant });
  } catch (e) {
    if (e instanceof ConvertError || e instanceof SyntaxError) { fail(e.message); return 1; }
    throw e;
  }
  for (const [p, content] of Object.entries(result.files)) {
    fs.mkdirSync(path.join(outDir, path.dirname(p)), { recursive: true });
    fs.writeFileSync(path.join(outDir, p), content);
  }
  const { problems, counts } = check(result.files);
  log(`Wrote ${Object.keys(result.files).length} files to ${outDir}\n`);
  log('                     in the dump   in the folder');
  for (const k of Object.keys(result.counts)) {
    const mark = result.counts[k] === counts[k] ? '' : '   <-- differs';
    log(`  ${k.padEnd(18)} ${String(result.counts[k]).padStart(11)} ${String(counts[k]).padStart(15)}${mark}`);
  }
  for (const n of result.notes) log('note: ' + n);
  for (const p of problems) log(`${p.level}: ${p.file || ''} ${p.where || ''} ${p.message}`.replace(/\s+/g, ' '));
  const differ = Object.keys(result.counts).some((k) => result.counts[k] !== counts[k]);
  log(problems.length || differ ? '\nThe folder needs attention (see above).' : '\nNo problem: every count matches and every reference resolves.');
  return problems.some((p) => p.level === 'error') || differ ? 1 : 0;
}

module.exports = { convert, check, countsOfModel, ConvertError, MODELS };
if (require.main === module) process.exitCode = main(process.argv);
