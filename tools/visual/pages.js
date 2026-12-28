// The pages of the side-by-side comparison (documentation/Visual Comparison.md) and the arguments of run.js. Pure:
// tested in tests/visual.test.js.
// @relation(STO-0036, scope=file)
'use strict';

const TENANT = 'exemplo'; // the fixture's organisation, Ministério Exemplo (tools/oracle/fixture.json)

// One entry per page photographed: `name` (the file names), `title`, `milestone` (when ContractMgr2 builds the page),
// `original` (the path under /t/<tenant>/ of the original, without the tenant prefix) and `route` (ContractMgr2's
// address, Architecture.md "Routes"), and `action`: 'empty-name' submits the form with an empty Name on both sides;
// 'edit-plan' presses Edit plan above a tender's chart; 'plan-review' also moves the end of the first editable bar a
// week later with the arrow keys and presses Enter, so that the review window is open.
// Supplier 1 (Adobe Systems Ireland) has contracts won in 2022 and 2025. 2 (Outsystems) and 3 (Segurança & Cª) each
// have one contract, a planned one (3's without dates or value): a supplier's page lists the contracts won without the
// planned ones (the original's supplier_detail, by_year(..., include_planned=False)), so both pages show "Contracts
// won — No contracts." The fixture has no supplier with exactly one contract won.
const PAGES = [
  { name: 'suppliers', title: 'Suppliers', milestone: 'M5', original: 'contracts/suppliers/', route: '#/contracts/suppliers' },
  { name: 'supplier-1', title: 'Supplier with contracts in two years', milestone: 'M5', original: 'contracts/suppliers/1/', route: '#/contracts/suppliers/1' },
  { name: 'supplier-2', title: 'Supplier whose only contract is planned (no contracts won)', milestone: 'M5', original: 'contracts/suppliers/2/', route: '#/contracts/suppliers/2' },
  { name: 'supplier-3', title: 'Supplier whose only contract is planned, without dates or value', milestone: 'M5', original: 'contracts/suppliers/3/', route: '#/contracts/suppliers/3' },
  { name: 'supplier-new', title: 'New supplier', milestone: 'M5', original: 'contracts/suppliers/new/', route: '#/contracts/suppliers/new' },
  { name: 'supplier-new-error', title: 'New supplier, empty name submitted', milestone: 'M5', original: 'contracts/suppliers/new/', route: '#/contracts/suppliers/new', action: 'empty-name' },
  { name: 'supplier-edit', title: 'Edit supplier', milestone: 'M5', original: 'contracts/suppliers/1/edit/', route: '#/contracts/suppliers/1/edit' },
  { name: 'supplier-edit-error', title: 'Edit supplier, empty name submitted', milestone: 'M5', original: 'contracts/suppliers/1/edit/', route: '#/contracts/suppliers/1/edit', action: 'empty-name' },
  { name: 'settings', title: 'Settings', milestone: 'M5', original: 'settings/', route: '#/settings' },
  { name: 'not-found', title: 'A page that does not exist', milestone: 'M5', original: 'no-such-page/', route: '#/no-such-page' },
  // the pages of the later milestones (all built since M8b): photographed when named or with --all
  { name: 'scopes', title: 'Scopes', milestone: 'M6a', original: 'scopes/', route: '#/scopes' },
  { name: 'scope-3', title: 'Scope', milestone: 'M6a', original: 'scopes/3/', route: '#/scopes/3' },
  { name: 'people', title: 'People', milestone: 'M6a', original: 'contracts/people/', route: '#/contracts/people' },
  { name: 'titles', title: 'Titles', milestone: 'M6a', original: 'contracts/titles/', route: '#/contracts/titles' },
  { name: 'tender-types', title: 'Procedure types', milestone: 'M6a', original: 'tenders/types/', route: '#/tenders/types' },
  { name: 'person-edit', title: 'Edit person', milestone: 'M6a', original: 'contracts/people/1/edit/', route: '#/contracts/people/1/edit' },
  { name: 'title-edit', title: 'Edit title', milestone: 'M6a', original: 'contracts/titles/1/edit/', route: '#/contracts/titles/1/edit' },
  { name: 'tender-type-edit', title: 'Edit procedure type', milestone: 'M6a', original: 'tenders/types/1/edit/', route: '#/tenders/types/1/edit' },
  { name: 'contracts', title: 'Contracts', milestone: 'M6b', original: 'contracts/', route: '#/contracts' },
  { name: 'contract-1', title: 'Contract', milestone: 'M6b', original: 'contracts/1/', route: '#/contracts/1' },
  { name: 'contract-1-edit', title: 'Edit contract', milestone: 'M6b', original: 'contracts/1/edit/', route: '#/contracts/1/edit' },
  { name: 'contract-new', title: 'New contract', milestone: 'M6b', original: 'contracts/new/', route: '#/contracts/new' },
  { name: 'contract-2', title: 'Planned contract with a generated number', milestone: 'M6b', original: 'contracts/2/', route: '#/contracts/2' },
  { name: 'contract-3', title: 'Archived contract', milestone: 'M6b', original: 'contracts/3/', route: '#/contracts/3' },
  { name: 'contract-4', title: 'Contract without dates or value', milestone: 'M6b', original: 'contracts/4/', route: '#/contracts/4' },
  { name: 'contract-2-edit', title: 'Edit a planned contract', milestone: 'M6b', original: 'contracts/2/edit/', route: '#/contracts/2/edit' },
  { name: 'contract-4-edit', title: 'Edit a contract without dates or value', milestone: 'M6b', original: 'contracts/4/edit/', route: '#/contracts/4/edit' },
  { name: 'tenders', title: 'Tenders', milestone: 'M6c', original: 'tenders/', route: '#/tenders' },
  { name: 'tender-1', title: 'Tender', milestone: 'M6c', original: 'tenders/1/', route: '#/tenders/1' },
  { name: 'tender-2', title: 'Tender in progress with a lot, a contract and a running phase', milestone: 'M6c', original: 'tenders/2/', route: '#/tenders/2' },
  { name: 'tender-3', title: 'Lot of a tender, without dates', milestone: 'M6c', original: 'tenders/3/', route: '#/tenders/3' },
  { name: 'tender-new', title: 'New tender', milestone: 'M6c', original: 'tenders/new/', route: '#/tenders/new' },
  { name: 'tender-1-edit', title: 'Edit an archived tender', milestone: 'M6c', original: 'tenders/1/edit/', route: '#/tenders/1/edit' },
  { name: 'tender-2-edit', title: 'Edit a tender with lots', milestone: 'M6c', original: 'tenders/2/edit/', route: '#/tenders/2/edit' },
  { name: 'todos', title: 'Todos', milestone: 'M6c', original: 'todos/', route: '#/todos' },
  { name: 'contract-1-journal-new', title: 'New journal entry of a contract', milestone: 'M6c', original: 'contracts/1/journal/new/', route: '#/contracts/1/journal/new' },
  { name: 'contract-1-journal-edit', title: 'Edit a journal entry of a contract (a note with a picture)', milestone: 'M6c', original: 'contracts/1/journal/1/edit/', route: '#/contracts/1/journal/1/edit' },
  { name: 'contract-1-journal-todo', title: 'Edit a todo of a contract', milestone: 'M6c', original: 'contracts/1/journal/2/edit/', route: '#/contracts/1/journal/2/edit' },
  { name: 'contract-1-journal-notes', title: 'Notes of a journal entry with a picture', milestone: 'M6c', original: 'contracts/1/journal/1/notes/', route: '#/contracts/1/journal/1/notes' },
  { name: 'contract-1-event-edit', title: 'Edit a change of state of a contract', milestone: 'M6c', original: 'contracts/1/journal/event/1/edit/', route: '#/contracts/1/journal/event/1/edit' },
  { name: 'tender-2-journal-new', title: 'New journal entry of a tender with lots', milestone: 'M6c', original: 'tenders/2/journal/new/', route: '#/tenders/2/journal/new' },
  { name: 'tender-2-journal-edit', title: 'Edit a journal entry of a lot', milestone: 'M6c', original: 'tenders/2/journal/2/edit/', route: '#/tenders/2/journal/2/edit' },
  { name: 'tender-2-journal-notes', title: 'Notes of a journal entry of a tender', milestone: 'M6c', original: 'tenders/2/journal/2/notes/', route: '#/tenders/2/journal/2/notes' },
  { name: 'tender-1-event-edit', title: 'Edit a change of state of a tender', milestone: 'M6c', original: 'tenders/1/journal/event/1/edit/', route: '#/tenders/1/journal/event/1/edit' },
  { name: 'tender-2-edit-plan', title: 'Tender with Edit plan pressed (Push, M7)', milestone: 'M6c', original: 'tenders/2/', route: '#/tenders/2', action: 'edit-plan' },
  { name: 'tender-2-plan-review', title: 'Tender: the review window after a push of the first bar that can change by a week (M7)', milestone: 'M6c', original: 'tenders/2/', route: '#/tenders/2', action: 'plan-review' },
  { name: 'dashboard', title: 'Dashboard', milestone: 'M8b', original: '', route: '#/' },
  { name: 'activity', title: 'Activity', milestone: 'M8b', original: 'activity/', route: '#/activity' },
  { name: 'budget', title: 'Budget', milestone: 'M8b', original: 'budget/', route: '#/budget' },
  { name: 'gantt', title: 'Gantt', milestone: 'M8b', original: 'gantt/', route: '#/gantt' },
  { name: 'priority', title: 'Priority', milestone: 'M8b', original: 'priority/', route: '#/priority' },
  { name: 'workflow', title: 'Workflow', milestone: 'M8b', original: 'workflow/', route: '#/workflow' },
  { name: 'durations', title: 'Durations', milestone: 'M8b', original: 'durations/', route: '#/durations' },
  { name: 'fulfilment', title: 'Fulfilment', milestone: 'M8b', original: 'fulfilment/', route: '#/fulfilment' },
  { name: 'highlights', title: 'Highlights of the Activity report', milestone: 'M8b', original: 'activity/highlights/', route: '#/activity/highlights' }
];

const BUILT = ['M5']; // the milestones photographed by default (every page exists since M8b; the others: named or --all)
const THEMES = ['light', 'dark'];
const FORBIDDEN_PORT = 8000; // another server of the person's may run there: never used, never connected to

const originalUrl = (port, page) => 'http://localhost:' + port + '/t/' + TENANT + '/' + page.original;
// ?demo: the example data (the fixture converted, STO-0018) in memory; without tasks, as the original has none (INT-0005)
const appUrl = (port, page) => 'http://localhost:' + port + '/?demo&tasks=off' + page.route;

function portOf(flag, value) {
  const n = Number(value);
  if (!/^\d+$/.test(String(value)) || n < 1024 || n > 65535) throw new Error(flag + ': a port from 1024 to 65535');
  if (n === FORBIDDEN_PORT) throw new Error(flag + ': never ' + FORBIDDEN_PORT);
  return n;
}

// run.js's arguments: [page names…] [--all] [--theme light|dark] [--original-port N] [--app-port N] [--out DIR]
// [--width N] [--height N]. Unknown names and options are errors, listed with the names that exist.
function parseArgs(argv, env = {}) {
  const o = { pages: [], themes: THEMES.slice(), originalPort: 8771, appPort: 8772, out: null, width: 1280, height: 900, all: false };
  if (env.VISUAL_ORIGINAL_PORT) o.originalPort = portOf('VISUAL_ORIGINAL_PORT', env.VISUAL_ORIGINAL_PORT);
  if (env.VISUAL_APP_PORT) o.appPort = portOf('VISUAL_APP_PORT', env.VISUAL_APP_PORT);
  const value = (i, flag) => {
    if (i + 1 >= argv.length || argv[i + 1].startsWith('--')) throw new Error(flag + ' needs a value');
    return argv[i + 1];
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--all') o.all = true;
    else if (a === '--theme') {
      const t = value(i++, a);
      if (!THEMES.includes(t)) throw new Error('--theme: light or dark');
      o.themes = [t];
    } else if (a === '--original-port') o.originalPort = portOf(a, value(i++, a));
    else if (a === '--app-port') o.appPort = portOf(a, value(i++, a));
    else if (a === '--out') o.out = value(i++, a);
    else if (a === '--width' || a === '--height') {
      const n = Number(value(i++, a));
      if (!Number.isInteger(n) || n < 320 || n > 4000) throw new Error(a + ': from 320 to 4000');
      o[a.slice(2)] = n;
    } else if (a.startsWith('--')) throw new Error('Unknown option ' + a);
    else if (!o.pages.includes(a)) o.pages.push(a);
  }
  if (o.originalPort === o.appPort) throw new Error('--original-port and --app-port must differ');
  return o;
}

// The pages to photograph: those named (in the list's order), or every page of a built milestone, or all with --all.
function select(opts, pages = PAGES) {
  const unknown = opts.pages.filter((n) => !pages.some((p) => p.name === n));
  if (unknown.length) throw new Error('Unknown page ' + unknown.join(', ') + '; the pages are: ' + pages.map((p) => p.name).join(' '));
  if (opts.pages.length) return pages.filter((p) => opts.pages.includes(p.name));
  return opts.all ? pages.slice() : pages.filter((p) => BUILT.includes(p.milestone));
}

const shotName = (page, app, theme) => page.name + '.' + app + '.' + theme + '.png';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// index.html: per page and theme, the original on the left and ContractMgr2 on the right, and the difference figure
// when there is one. `results`: [{page, theme, diff: {file, share, sameSize} | null, error}]
function indexHtml(results, meta) {
  const rows = results.map((r) => {
    const o = shotName(r.page, 'original', r.theme), n = shotName(r.page, 'cm2', r.theme);
    const d = r.diff ? `<figure><figcaption>Difference: ${(r.diff.share * 100).toFixed(2)} % of the pixels${r.diff.sameSize ? '' : ' (sizes differ)'}${r.diff.aligned ? ', without the demonstration banner' : ''}</figcaption><a href="${esc(r.diff.file)}"><img src="${esc(r.diff.file)}" alt="difference"></a></figure>` : '';
    return `<section id="${esc(r.page.name + '-' + r.theme)}" class="${esc(r.theme)}"><h2>${esc(r.page.title)} <small>${esc(r.page.name)} · ${esc(r.theme)} · ${esc(r.page.milestone)}</small></h2>
<p class="urls"><code>/t/${esc(TENANT)}/${esc(r.page.original)}</code> ↔ <code>${esc(r.page.route)}</code>${r.page.action ? ' · ' + esc(r.page.action) : ''}</p>
${r.error ? `<p class="error">${esc(r.error)}</p>` : ''}<div class="pair">
<figure><figcaption>ContractMgr (original)</figcaption><a href="${esc(o)}"><img src="${esc(o)}" alt="original"></a></figure>
<figure><figcaption>ContractMgr2</figcaption><a href="${esc(n)}"><img src="${esc(n)}" alt="ContractMgr2"></a></figure>
${d}</div></section>`;
  }).join('\n');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>ContractMgr vs ContractMgr2</title>
<style>
body { font: 14px system-ui, sans-serif; margin: 1rem; background: #f4f4f4; color: #222; }
section { margin: 0 0 2.5rem; } section.dark { background: #ddd; padding: .5rem; }
h2 { margin: .3rem 0; font-size: 1.1rem; } small { color: #666; font-weight: normal; }
.urls { margin: 0 0 .4rem; color: #555; } .error { color: #b00; }
.pair { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: .8rem; align-items: start; }
figure { margin: 0; } figcaption { font-weight: 600; margin-bottom: .2rem; }
img { width: 100%; border: 1px solid #999; background: #fff; }
nav a { margin-right: .6rem; }
</style></head><body>
<h1>ContractMgr (left) and ContractMgr2 (right)</h1>
<p>${esc(meta)}</p>
<nav>${results.map((r) => `<a href="#${esc(r.page.name + '-' + r.theme)}">${esc(r.page.name)} (${esc(r.theme)})</a>`).join(' ')}</nav>
${rows}
</body></html>
`;
}

module.exports = { PAGES, BUILT, THEMES, TENANT, FORBIDDEN_PORT, parseArgs, select, originalUrl, appUrl, shotName, indexHtml, esc };
