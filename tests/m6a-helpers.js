// What the tests of the M6a pages (scopes, people, titles, procedure types) share: a folder made of TOML texts, the
// context the shell gives a page, and a shell that runs the services as main.js does (errors.describe).
const M = require('../app/js/model.js');
const io = require('../app/js/toml-io.js');
const R = require('../app/js/ui/router.js');
const W = require('../app/js/ui/who.js');
const E = require('../app/js/ui/errors.js');
const { Repo } = require('../app/js/repo.js');
const { MemoryStorage } = require('../app/js/storage.js');

const HOSTILE = '<img src=x onerror=alert(1)>"\'&';
const ESCAPED = '&lt;img src=x onerror=alert(1)&gt;&quot;&#39;&amp;';
const toml = (s) => JSON.stringify(s); // a TOML basic string is a JSON string for these values
const ROLES = 'schema = 1\n[roles]\na = "admin"\ne = "editor"\nv = "viewer"\n';
const PEOPLE = '[[people]]\nid = "a"\nref = "ADM"\n[[people]]\nid = "e"\nref = "EDI"\n[[people]]\nid = "v"\nref = "VIE"\n';

// [[kind, record-as-object]] -> TOML text: strings quoted, numbers and booleans as they are
function records(kind, list) {
  return list.map((o) => '[[' + kind + ']]\n' + Object.entries(o).filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => k + ' = ' + (typeof v === 'object' ? '{ ' + Object.entries(v).map(([a, b]) => a + ' = ' + b).join(', ') + ' }'
      : typeof v === 'string' ? toml(v) : v)).join('\n') + '\n').join('');
}
// opts: scopes [{id,name,parent,started,ended}], titles, people (besides the three of the roles), types, contracts
// {id: toml text fields}, tenders, history (text of scopes-history.toml)
function folder(opts = {}) {
  const t = { 'settings.toml': ROLES, 'people.toml': 'schema = 1\n' + records('titles', opts.titles || []) + PEOPLE + records('people', opts.people || []) };
  if (opts.scopes) t['scopes.toml'] = 'schema = 1\n' + records('scopes', opts.scopes);
  if (opts.types) t['tender-types.toml'] = 'schema = 1\n' + records('types', opts.types);
  if (opts.suppliers) t['suppliers.toml'] = 'schema = 1\n' + records('suppliers', opts.suppliers);
  if (opts.history) t['scopes-history.toml'] = opts.history;
  for (const [id, text] of Object.entries(opts.contracts || {})) t['contracts/' + id + '.toml'] = 'schema = 1\n' + text;
  for (const [id, text] of Object.entries(opts.tenders || {})) t['tenders/' + id + '.toml'] = 'schema = 1\n' + text;
  return Object.assign(t, opts.extra || {});
}
const model = (texts) => M.build(Object.entries(texts).map(([p, t]) => io.parseFile(p, t)));

function ctx(m, opts = {}) {
  const actor = W.actor(m, opts.who === undefined ? 'a' : opts.who);
  return { model: m, route: R.parse(opts.hash || '#/'), actor, can: W.permissions(actor, !!opts.readOnly), readOnly: !!opts.readOnly,
    form: opts.form || null, folderName: opts.folder || 'test', folderKey: opts.folderKey || opts.folder || 'test', redraw: !!opts.redraw,
    today: () => opts.today || '2026-06-01' };
}

// A shell over a folder in memory: `make(hash)` gives a context whose run/done/say/render do what main.js does, and
// `log` what they showed. `texts`: the folder; opts as ctx's.
async function shell(texts, opts = {}) {
  let t = Date.UTC(2026, 0, 1);
  const repo = new Repo(opts.storage || new MemoryStorage(texts), { now: () => (t += 1000) });
  await repo.load();
  const log = { done: [], messages: [], say: [], form: null, renders: 0 };
  const make = (hash) => Object.assign(ctx(repo.model, Object.assign({}, opts, { hash })), {
    repo,
    run: async (fn, o = {}) => {
      try { const r = await fn(repo); return r === undefined ? true : r; } catch (e) {
        const d = E.describe(e, repo.model);
        if (d.show === 'form' && o.form) log.form = { name: o.form, values: o.values, errors: d.errors }; else log.messages.push(d);
        return false;
      }
    },
    done: (text, h) => log.done.push([text, h === undefined ? null : h]),
    say: (text, tag) => log.say.push([text, tag]),
    render: () => { log.renders++; },
    backTo: (h) => opts.backTo ? opts.backTo(h) : h
  });
  return { repo, log, make };
}

module.exports = { HOSTILE, ESCAPED, toml, ROLES, folder, model, ctx, shell, records };
