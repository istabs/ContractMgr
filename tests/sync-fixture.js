// The files of the sync with WABS that the example folder does not have (example/ is the conversion of the original's
// fixture, STO-0018, which knows nothing of WABS): a binding file and a tender marked for sync, in the canonical
// layout, and an instance file of WABS as WABS writes it. Used by the tests of the format and of the sync.
// @relation(SYN-0001, scope=file)
// @relation(SYN-0002, scope=file)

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
`
};

// An instance file of WABS: `done` {element: instant}, the rest as WABS writes it
function instance({ id = '2026-12-14-fornecimento-de-mobiliario', workflow = 'cprev-template', title = 'Fornecimento de mobiliário', done = {}, extra = '' } = {}) {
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
`).join('') + `
[[log]]
at = 2026-12-14T09:00:00Z
event = "create"
`;
}

module.exports = { DATA, instance };
