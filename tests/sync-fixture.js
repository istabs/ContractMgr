// The files of the sync with WABS that the example folder does not have (example/ is the conversion of the original's
// fixture, STO-0018, which knows nothing of WABS): a binding file and a tender marked for sync, in the canonical
// layout, and an instance file of WABS as WABS writes it. Used by the tests of the format and of the sync.
// @relation(SYN-0001, scope=file)
// @relation(SYN-0002, scope=file)
// @relation(SYN-0019, scope=file)

// The data folder's files (canonical: written back byte for byte)
const DATA = {
  'wabs-sync.toml': `schema = 1
url = "https://istabs.github.io/WABS/"

[[bindings]]
workflow = "cprev-template"
from = "activities.Activity_1ubgbsy.done"
to = "phases.start.real_on"
type = "date"

[[bindings]]
workflow = "cprev-template"
from = "activities.Activity_075jb38.done"
to = "phases.reqs.real_on"
type = "date"
`,
  'tenders/s1.toml': `schema = 1
reference = "12/UMC/2026"
aka = "Fornecimento de mobiliário"
state = "modelacao"
sync = true
sync_workflow = "cprev-template"
sync_instance = "2026-12-14-fornecimento-de-mobiliario"
sync_title = "Fornecimento de mobiliário"
synced_at = 2026-12-14T10:00:00Z

[phases]
start = { real_on = 2026-12-14 }

[synced]
"phases.start.real_on" = "2026-12-14"
`,
  // not marked any more: what it received stays (SYN-0010, SYN-0021)
  'tenders/s9.toml': `schema = 1
aka = "Já importado"
state = "lead"

[synced]
"journal.jmbx2k4w1" = "Activity_1ubgbsy"

[[journal]]
id = "n0mbx2k4w1a7f3q"
date = 2026-12-14
author_name = "Ana Ferreira"
created_at = 2026-12-14T09:40:00Z
description = "Esclarecimentos pedidos à UMC"
source = "wabs:cprev-template/2026-12-14-fornecimento-de-mobiliario/Activity_1ubgbsy/jmbx2k4w1"
body = "<p>Por telefone.</p>"
`
};

// The binding of the journal of the activities (SYN-0020), to add to a wabs-sync.toml
const JOURNAL_BINDING = `
[[bindings]]
workflow = "cprev-template"
from = "activities.*.journal"
to = "journal"
type = "journal"
`;

// An instance file of WABS: `done` {element: instant}, `journal` [{el, id, at, by, by_name, text, body}] (a value of
// each is JSON, `at` as written), the rest as WABS writes it
function instance({ id = '2026-12-14-fornecimento-de-mobiliario', workflow = 'cprev-template', title = 'Fornecimento de mobiliário', done = {}, journal = [], extra = '' } = {}) {
  return `schema = 1
id = ${JSON.stringify(id)}
workflow = ${JSON.stringify(workflow)}
title = ${JSON.stringify(title)}
created = 2026-12-14T09:00:00Z
updated = 2026-12-15T12:05:00Z
cancelled = false
${extra}
[gateways]
Gateway_031bpnx = "Flow_0b02b23"
` + Object.keys(done).map((el) => `
[activities.${el}]
done = ${done[el]}
`).join('') + journal.map((e) => `
[[activities.${e.el}.journal]]
` + ['id', 'at', 'by', 'by_name', 'text', 'body'].filter((k) => e[k] !== undefined).map((k) => k + ' = ' + (k === 'at' ? e.at : JSON.stringify(e[k])) + '\n').join('')).join('') + `
[[log]]
at = 2026-12-14T09:00:00Z
event = "create"
`;
}

module.exports = { DATA, JOURNAL_BINDING, instance };
