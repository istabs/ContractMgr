# Reports

The data of the dashboard and of the reports (M8a): what each builder takes and returns. The pages that draw it are M8b (`app/js/ui/pages/reports.js`, below). The builders are the original's `dashboard/` services ported to `app/js/domain/reports/`, one classic script per report with the original's function names, published as `CM.reports.<name>`.

## Rules

- **Pure.** A builder reads the model (`model.js`) and its arguments and returns plain data. No DOM, no storage, nothing written, no clock: `today` is an argument (`YYYY-MM-DD`).
- **As the original.** Every builder returns what the original returns for the same records, compared case by case with the oracle's vectors (`tests/reports-vectors.test.js`). Rows come in the original's order: its querysets' default orderings (contracts by contract date, newest first, empty last, then newest id; tenders by state due date, empty last, then newest id; journal entries by day, newest first, then description in the database's collation, then newest id) and its Python sorts (`casefold()`, code point order).
- **Days** are `YYYY-MM-DD`, held to 0001-01-01 and 9999-12-31 where the original fails past them ([Differences](Differences%20from%20ContractMgr.md#where-the-original-fails)). **Money** is integer cents where the original keeps a `Decimal` (contract values, base prices, the dashboard's total), and euros in floating point where the original computes in `float` (Budget, Fulfilment Plan and Priority map), rounded as Python rounds (an exact tie to the even digit).
- **Untrusted folder.** A reference to a record that is not in the model (missing, or in a file that could not be read, `model.unread`) is no reference. Text is returned as it is; the pages escape it. Names such as `__proto__` are data, never keys of a plain object. Work grows with the records: a contract of 10 000 years, a scope name of a million characters or a user name of a million characters in the address cost no more than a few hundred milliseconds (`tests/reports-borders.test.js`).
- **Addresses.** Links are the page's own addresses (`#/contracts/<id>`, `#/tenders/<id>`); the tests turn them into the original's `/t/<slug>/…/` to compare.

## The builders

| Module | Original | Call | Returns |
|---|---|---|---|
| `common.js` | the querysets the reports share | — | the default orderings, `get` (a reference that exists or null), `phases(t)` as `{key: [due, real]}`, the tenders of a shared journal entry, titles and addresses |
| `dashboard.js` | `dashboard/services.py` | `overview(m, today)` | `funnel` (state, label, count, height), `active_count`, `lead_count`, `tramitacao_count`, `live_count`, `live_value` (cents), `horizon_months`, `ending` (at most 8 rows), `ending_total`, `ending_more`, `at_risk` (rows with `delay`, `estimated`, `tender`). A row: `contract`, `pk`, `nr`, `name`, `scope_id`, `scope` (`A › B › C`), `start`, `end`, `spans`, `planned`, `value` (cents), `archived`, `tender_id` (DSH-0001 to DSH-0005). Also the rules `add_months`, `estimate_end`, `continues` |
| `gantt.js` | `dashboard/gantt.py` | `build(m, today)` | `today`, `scopes` (`id`, `name`, `trail` of `[id, name]`), `contracts` (`start`, `last`, `solid_start`, `solid_end`, `lead`, `gap`, `kind`, `risk`, `inherits`, `title` the tooltip's lines…), `tenders` (`start`, `end`, `kind`, `concluded`, `overrun`, `contracts`, `title`…); the browser lays them out with the copied `gantt-core.js` (GNT-0001 to GNT-0005). Also `contract_span`, `tender_span`, `overrun_days` |
| `budget.js` | `dashboard/budget.py` | `build(m, today, year, source)` | `source` (`budget`, or `tracking` for the Fulfilment Plan), `year` (the one asked if it has charges, else the default), `years`, `contracts` (`levels` of the scope path, `amount`, `months`, `plan`, `real`, `outside`, `lines`…), `unplanned` (`value` in euros); `budget-core.js` groups and draws them (BUD-0001, FUL-0001). `total(data)` is the dashboard card's sum (DSH-0006); `year_param(text)` reads `?year=` as the views do (2000 to 2100, else null) |
| `priority.js` | `dashboard/priority.py` | `build(m, today, year)` | `year` (default next year), `items` (`name`, `aka`, `state`, `ccp`, `owner`, `need`, `value` in euros, `prorata`, `from_pb`, `contracts`, `go_by`, `scenario.est` and `.plan` each with `proj`, `delay`, `carry`, `short`, `impact`), `awarded` (PRI-0001 to PRI-0004). Also `pieces`, `lost_in`, `scenarios` |
| `durations.js` | `dashboard/durations.py` | `build(m, code)` | `buttons` (one per procedure type, with its number of tenders), `type` (null when `code` is no type), `summary`, `bars` (segments with `text`, `title`, `grow`), `rows` (DUR-0001 to DUR-0003) |
| `activity.js` | `dashboard/activity.py` | `users(m)`, `default_user(names, login)`, `build(m, today, user, key, sel)` | the period (`key` one of `PERIODS`, `sel` the address's `month`, `quarter`, `year`, `from`, `to`), `grain`, `bars` of the summary, `summary`, `tenders` and `contracts` sections paged by 12 lines, `state_bars`, `contract_bars`, `events` (changes of state in the organisation's time zone), `idle`, `contract_idle`, `highlights` (ACT-0001 to ACT-0003, ACT-0006 to ACT-0008). `author_of(m, entry)` is the author shown in a journal |
| `workflow.js` | `dashboard/views.py` `workflow_map` | `counts(m)`, `build(m)` | the tenders not archived by state; `diagram` (`workflow-map.js`, each node with the `query` of the Tenders list it opens) and `total` (WFL-0001, WFL-0003) |

The dashboard's todos are `services/todos.js` `todo_rows(m, today, show)` and `counts` (TOD-0009), already used by the Todos page; since M8a their rows come in the original's order (the contracts' todos, then the tenders', each in the entries' default order), which decides the ties of the list's sorts.

## The pages (M8b)

| Page (route) | Original | Data | Drawn by |
|---|---|---|---|
| Dashboard (`#/`) | `dashboard.html` | `dashboard.overview`, next year's `budget.total`, `todos.counts` | markup |
| Contracts Gantt (`#/gantt`) | `gantt.html` | `gantt.build` | `gantt-scopes.js`, `gantt-core.js` |
| Procurement Workflow (`#/workflow`) | `workflow.html` | `workflow.build` | markup (SVG); a box opens `#/tenders?state=…&group=…` |
| Procurement Priority (`#/priority?year=`) | `priority.html` | `priority.build` | `priority-map.js`, `priority-core.js` |
| Budget, Fulfilment Plan (`#/budget`, `#/fulfilment`, `?year=`) | `budget.html` | `budget.build` with source `budget` or `tracking` | `budget.js`, `budget-core.js` |
| Duration by procedure type (`#/durations?type=`) | `durations.html` | `durations.build` | markup |
| Activity report (`#/activity?user=&period=&month=&quarter=&year=&from=&to=`) | `activity.html`, `_activity_slides.html` | `activity.users`, `default_user`, `build` | markup, then `activity.js` (page numbers, Present) |
| Highlights (`#/activity/highlights?user=&from=&to=`, `…/:id/edit`) | `highlights.html`, `highlight_form.html` | `m.highlights`; `services/highlights.js` writes | markup and forms |

An address with a bad parameter is the original's default (a year outside 2000 to 2100, a user the folder does not know, a period that does not exist, a day that is none). The links the builders give are hash addresses, so a bar or a row opens a contract or tender as a page or in the side panel (UI-0005). The Activity summary draws at most 120 bars (ACT-0009): longer custom periods are summed by year, or by runs of years ([Differences](Differences%20from%20ContractMgr.md#reports-m8b-the-pages)). The heading of the summary slide names what a bar counts: *Entries per month*, *per year*, or *per 2 years* when years are summed (ACT-0009). The Durations write the averages and differences as the original's page does, a float in Portuguese (`141,0`, `0,5`, `1,5e+20`: `formats.floatText`, DUR-0004).

A report drawn again where it stands (a refresh on focus, a change in the side panel) keeps its search, its folds and its choices; reached by navigation it starts afresh, as the original's page (UI-0026). What it keeps in the browser about records is kept per data folder (STO-0043). `tests/ui-reports.test.js` draws every page from an empty folder, the example and hostile text, for each role.

## How they are checked

`tests/reports-vectors.test.js` runs every builder over two folders and compares with what the original returned (`npm run oracle`):

- `example/` with today 2026-12-10, against `tests/vectors/reports.json`: the 14 cases of the original's reports over its fixture.
- A generated set (`tests/vectors/reports-synthetic.json`, about 450 cases): the oracle builds a tenant of its own with a seeded random generator (39 tenders with random plans, lots and events, 52 contracts with charges and inheritance, 160 journal entries, highlights, names with accents and in lower case), runs every report over six days (2020 to 2031) and, for the reports of a year, the default year and six others, writes the cases and the tenant's records (`reports-synthetic-dump.json`, read with the migration's `convert.js`), and drops its database. It is byte for byte the same on every run.

The comparison turns only how a value is written, never what it is: an id is a number in the original and text in a folder; a record is `{$model, pk}`; a `Decimal` is its text (`moneyText`); an empty sum is the integer 0; an address is `/t/<slug>/…/`.

`tests/reports-borders.test.js` covers what the vectors do not reach: an empty folder, one record of each kind with nothing filled in, archived records, missing references and unreadable files, days at 0001-01-01 and 9999-12-31, a today before and after everything, the largest amounts, hostile text and parameters, Python's `date.fromisoformat` for the custom period, and a folder of 4 000 contracts and 600 tenders, each builder timed.
