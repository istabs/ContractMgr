# Plan — ContractMgr without a server or a database

## Context

ContractMgr (`../ContractMgr`) manages public-procurement contracts: scopes, contracts, tenders, journals, todos, a dashboard and seven reports. It is Django 5.2 on PostgreSQL, with server-rendered templates, HTMX and hand-written JavaScript.

ContractMgr2 must offer the same functionality, presentation and behaviour with the architecture of WABS (`../WABS`): a static page, no application server, no database. All records are text files in a folder the person chooses; the browser reads and writes them.

`../ContractMgr` and `../WABS` are **read-only references** (the workspace file marks them so). Nothing in this plan changes them; tools that need the original run it or import from it, and write only inside this project.

The plan is written to be executed one milestone per session. Each session starts by reading this file and the parts of the original named in its milestone.

### What the original is, in numbers

| | |
|---|---|
| Python, without tests and migrations | about 8,200 lines in 6 apps |
| Python tests | about 13,800 lines (699 tests, of which 55 are Node tests of browser logic) |
| Django templates | about 2,100 lines |
| JavaScript already written without a build step | about 3,200 lines (13 pure cores with Node tests, plus page wiring) |
| CSS | about 2,200 lines |
| Requirements | 16 StrictDoc files, areas `SCP CTR TND DSH GNT WFL PRI BUD FUL DUR JTD JRN ACT TOD UI SEC` |
| Live data | 1 tenant, 1 user, 269 contracts, 46 tenders, 163 scopes, 104 suppliers, 413 journal entries, 473 charges, no pictures |

Two consequences. The data are small, so loading every file into memory at start is comfortable. And a third of the browser code and all of the CSS can be reused unchanged, which is what keeps the presentation identical.

## Decisions taken (defaults chosen while planning; change them before M1 if any is wrong)

| # | Topic | Decision | Why |
|---|---|---|---|
| D1 | Storage | A local folder through the File System Access API; TOML files; a serializer of our own with a fixed layout | Same as WABS: readable, stable diffs, works in OneDrive, Dropbox or git |
| D2 | Browsers | Editing in Chrome and Edge. Safari, Firefox and iOS open the folder read-only | Only Chromium has `showDirectoryPicker`. **This is the largest change for users**: the original was checked in Safari and is reachable from other devices on the LAN |
| D3 | Tenants | One data folder is one customer. Changing customer is changing folder. `/t/<slug>/` disappears | There is no server to isolate tenants; the folder is the boundary |
| D4 | Sign-in and roles | No sign-in. "Who am I?" in the header picks a person of the folder; it signs journal entries and changes of state. A role (administrator, editor, viewer) per person in `settings.toml` decides which controls are shown | Keeps the role-dependent screens and their acceptance tests. **It is not access control**: whoever can write the folder can write everything |
| D5 | Django admin | Dropped. Its scope list duplicates the Scopes page; tenants and memberships no longer exist | |
| D6 | Obsidian importers | Not ported. Data arrive once, from the PostgreSQL database | The vault was already imported; the database is the current truth |
| D7 | Several people at once | Through a synchronised folder. A save checks that the file was not changed meanwhile and asks "reload or overwrite"; the page reloads changed files when the window regains focus | WABS's mechanism; replaces row locks |
| D8 | Language | Interface in English, texts in the code, as the original. No translation layer | |
| D9 | Process | The original's rules carry over: requirements in StrictDoc with stable UIDs, `@relation` traceability in code and tests, tests for border conditions, documentation and UAT updated in the same change, one branch per change | Confirmed by the user: all required documentation is part of the work |

## Architecture

### Constraints (from WABS, obligatory)

- No build step at run time, no framework. HTML, CSS and JavaScript in **classic scripts** (ES modules do not load on `file://`). One global namespace, `CM`.
- Libraries in `vendor/` at a pinned version, with their licence: `smol-toml 1.9.1` (copy `../WABS/vendor/smol-toml/`). HTMX is not used.
- Logic lives in **pure modules** with no DOM, loaded by the browser and by Node (`node --test`, no dependencies), using the WABS wrapper:
  ```js
  (function (root, factory) {
    var api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else (root.CM = root.CM || {}).money = api;
  })(typeof self !== 'undefined' ? self : globalThis, function () { return {}; });
  ```
- A Content-Security-Policy in a `<meta>` tag: no inline script, no `eval`; `img-src 'self' blob:` for journal pictures.
- Everything read from the folder is **untrusted input** (a file may be edited by hand or by another program): validated when loaded, escaped when shown, and journal HTML passes the allow-list sanitiser every time it is shown.

### Layers

```
ui/*        pages: build the same markup as the Django templates, call services, re-render
services/*  business rules and invariants (the only code that writes); raise domain errors with a message
repo.js     loads every file, keeps the model and its indexes in memory, saves with conflict detection
model.js    [pure] normalisation, validation, derived values (scope paths, back-references)
toml-io.js  [pure] parse (smol-toml) and write (own serializer, canonical layout)
storage.js  folder adapters: read-write folder, read-only file list, memory/OPFS for the demo
domain/*    [pure] money, dates, sorting, workflow, replanning, forecast, charges, charts, reports
```

This mirrors the original's rule "view → service → model": pages never change an invariant themselves.

### Where each part of the original goes

| Original | ContractMgr2 |
|---|---|
| URL `/t/<slug>/contracts/12/` | hash route `#/contracts/<id>`; list filters, sort and page in the hash query |
| Django template | a page module that emits **the same elements, ids and classes**, so the CSS applies unchanged |
| `hx-post` / `fetch` (26 places) | a handler that calls a service and re-renders the same region |
| Django messages | the same toasts (`toast.js` unchanged) |
| `services.py`, `forms.py` | `services/*.js` (rules and validation) |
| Pure Python (`workflow`, `replanning`, `forecast`, `execution`, `money`, `price_chart`, `by_year`, `workflow_map`, `richtext`, sorting) | `domain/*.js`, same function names, tested against vectors produced by the Python |
| Report builders over the ORM (`dashboard/*.py`) | `domain/reports/*.js` over the in-memory model, tested against the Python's output for the same data |
| ORM, `PROTECT`, `transaction.atomic`, row locks | `repo.js` indexes; "in use, cannot be deleted" computed from back-references; conflict check on save |
| Materialised scope `path` | not stored: only `parent` is stored and the path is derived on load, so it cannot be corrupted |
| `JournalImage` bytes in PostgreSQL | files in `images/`, shown through `blob:` URLs |
| `request.user` | the person chosen in "Who am I?" |
| Pagination, sorting, search on the server | the same page size and rules, in the browser |
| Service worker that caches nothing | caches the application's own files (never data), so the app opens offline, as WABS |
| Static files with `?v=<mtime>` (UI-0002) | withdrawn; the service worker was network-first, and since 1.2.0 answers from its cache with a fingerprint of the files bringing each change (UI-0028, UI-0029) |

### Reuse

**Rule: copy before writing.** A file of the original that can run in the page is copied, and changed only where it touches the server or has to run again after navigation. The report builders produce the same data shape the Django pages embed, so the drawing scripts need no other change. Python cannot run in the page and is ported, with the same function names.

| | Files |
|---|---|
| Copy unchanged | all of `code/static/css/`, `code/static/icons/`; the pure cores `gantt-core`, `budget-core`, `priority-core`, `activity-core`, `plan-edit-core`, `people-grid-core`, `richtext-core`, `return-to-core`, `journal-link-core`, `scope-tree`, `toast`, `theme` and their tests in `code/scopes/tests/js/` |
| Copy and change the data source | `gantt-scopes`, `budget`, `priority-map`, `plan-edit`, `scope-dnd`, `detail-panel`, `return-to`, `people-grid`, `journal-modal`, `richtext`, `activity`, `forms`, `row-link`, `topbar`, `todo-check` |
| From WABS, adapted | `storage.js`, `repo.js` (stamps and conflicts), `toml-io.js` (serializer helpers), `util.js`, `ui/dialog.js`, `ui/router.js`, `serve.js`, `sw.js`, `tools/bump.js`, `tools/gen-exemplo.js`, `.github/workflows/pages.yml` |
| Ported from Python | services, forms, the pure modules and the report builders above |
| New | data format, migration tool, oracle tools, folder chooser, "Who am I?" |
| Dropped | `tenants/`, sign-in, admin site, importers, Keycloak, gunicorn/WhiteNoise, startup scripts |

### Data folder

```
<data folder>/
  settings.toml          organisation name, roles of people, counters of generated contract numbers
  scopes.toml            the tree: id, name, parent, started, ended
  scopes-history.toml    batches of moves, for Undo
  suppliers.toml   people.toml (with the titles)   tender-types.toml   highlights.toml
  contracts/<id>.toml    the contract, its charges, its journal and its changes of state
  tenders/<id>.toml      the tender, its phases, its history and its journal
  images/<id>.<ext>      pictures of journal notes
```

Rules for the format, to be fixed in detail in M1 and written in `documentation/Data Format.md`:

1. `schema = 1` in every file. The file name is the id; an id never changes and is never derived from a field a person can edit. Migrated records keep their database key inside the id, so existing `[[contract:…]]` links in journal text keep working.
2. **Every relation is stored on one side only** and the other side is derived on load (a contract names its scope, supplier, manager, tender and the contracts it inherits from; lots of a tender are stored on one of the two). Almost every action is then a single-file write, which matters because there are no transactions.
3. The few actions that write two files do so in a fixed order that leaves a readable state if the second write fails (counter before contract; picture before the entry that shows it). The loader reports what does not add up instead of failing.
4. A tender journal entry may belong to several tenders: it is stored once, in the file of its first tender, with the list of the others.
5. Money is written as a decimal string with two places; dates as TOML dates; date-times in UTC without milliseconds. Empty optional fields are omitted. Key order is fixed, journals and histories last.
6. Hand-written comments do not survive a save (as in WABS).

### Fidelity: how "the same" is checked

The original is the specification and it is executable, so each layer is checked against it rather than against a reading of it.

| Layer | Check |
|---|---|
| Pure rules | `tools/oracle/` runs the original Python functions (with the original's virtual environment) over tables of inputs that include the border cases of its tests, and writes `tests/vectors/*.json`. The Node tests require identical output. The original already does this for replanning (`tenders/tests/plan_vectors.json`). |
| Reports | One synthetic dataset is loaded into the original's test database and converted to a data folder (`example/`). The oracle writes each report builder's output; the JavaScript builders must return the same from `example/`. |
| Services | The border conditions of the Python service tests are rewritten as Node tests over the in-memory storage. HTTP, permission-matrix and cross-tenant tests have no counterpart and are listed as withdrawn. |
| Presentation | A Node script (`tools/visual/`, `npm run visual`, not a runtime dependency) drives Google Chrome headless through its DevTools protocol, photographs every page of the original and of the new app with the same data, light and dark, and puts them side by side with a figure of the pixels that differ ([Visual Comparison](documentation/Visual%20Comparison.md)). |
| Behaviour | The UAT suite carried over from `uat/uat-web-data.js`, with ids kept, the access tests withdrawn and storage tests added. |

Three places where a faithful port is easy to get subtly wrong, each with vectors of its own:

- **Money.** Python uses `Decimal` and rounds half to even. JavaScript must compute in integer cents with the same rounding; never floating point.
- **Dates.** Domain dates are days, computed on `YYYY-MM-DD` without `Date` in local time (as `plan-edit-core.js` already does). "Today" is passed in, never read inside a rule.
- **Order of names.** The database sorts with ICU (`und-x-icu`); the browser must reproduce it with `Intl.Collator`, compared on real names.

## Documentation (part of every milestone, not an afterthought)

Each milestone ends with its documents written or updated **in the same branch** as the code. M0 creates the skeleton of all of them so that later milestones only fill and update.

| Document | Content | First written | Kept current by |
|---|---|---|---|
| `CLAUDE.md` | working rules: git, requirements, traceability, tests, documentation, UAT, commands | M0 | any change of process |
| `README.md` | what it is, how to open it, the files, limitations, security notes, licences of `vendor/` | M0, completed M10 | every user-visible change |
| `requirements/*.sdoc` | the 16 files of the original, UIDs kept. Requirements that no longer apply are marked **Withdrawn** with the reason, never deleted. New area `STO-` (folder, read-only mode, demo, conflicts, "Who am I?", migration) | M0 | every milestone, for what it implements |
| `@relation(UID, scope=…)` comments | in code and tests, plus the dangling-reference check | from M1 | every milestone |
| `documentation/Architecture.md` | as built: layers, modules, load and save, conventions | M0, grows | every milestone |
| `documentation/Data Format.md` | every file and field, with examples; rules of the serializer | M1 | any change of format |
| `documentation/Differences from ContractMgr.md` | what changed for people and why (D1–D9), requirement by requirement where withdrawn | M0, completed M9 | M9 |
| `documentation/Migration from ContractMgr.md` | how to export the database and convert it, and how to check the result | M2 | M10 |
| `documentation/Contracts.md`, `Tenders.md`, `Todos.md`, `Scope Tree.md` | the technical notes of the original, rewritten for the new model | with M4 | M6–M8 |
| `documentation/Reports.md` | what the dashboard and each report compute and what the pages receive; how they are checked against the original | M8a | M8b, any change of a report |
| `documentation/Parity Audit.md` | each requirement walked and recorded as met, withdrawn or missing; how M9 was done and what it found | M9 | any change of a requirement or of its tests |
| `documentation/Installation.md` | opening by double click, `npm start`, publishing on GitHub Pages, installing as an app, running the tests and the oracle | M0, completed M10 | any change of setup |
| `documentation/User Manual.md` | the original's manual, revised page by page | with M5–M8 | every user-visible change |
| `documentation/Training.md`, `Presentation.md` | modules and exercises with the result to expect; slides, status, decisions | M10 | every user-visible change |
| `documentation/README.md` | the index of the above | M0 | any new document |
| `uat/uat-web-data.js`, `uat/uat-checklist.html` | acceptance tests; ids stable and append-only | M0 (carried over), revised with M5–M8 | every user-visible change |
| `tests/docs.test.js` | port of `config/tests/test_docs.py`: broken links, documents missing from the index, references to requirements or UAT ids that do not exist | M0 | — |

Security testing replaces the Python tools: `/security-review` on each milestone that touches untrusted input (M1, M3b, M5, M6c), and an OWASP ZAP baseline against `serve.js` in M9.

## Milestones

One per session, in order unless marked parallel. A milestone is finished when its criteria are verified, `npm test` is green, its documents are updated and the branch is merged. Size is relative: S about half a session, L a long one that may need to be split.

### M0 — Skeleton and proofs · S
`git init`, `.gitignore`, `CLAUDE.md`, `package.json` (`start`, `test`, `bump`), `serve.js`, `sw.js`, manifest, `index.html` with the CSP and the script order. Copy `vendor/smol-toml`, the CSS, the icons, the reusable cores and their tests. Carry over `requirements/`, `uat/` and the documentation skeleton; write `tests/docs.test.js`.
*Criteria:* in Chrome, by double click and through `npm start`, a proof page chooses a folder, writes a file and reads it back; `npm test` runs the copied core tests green; the docs test passes.

### M1 — Data format, serializer and model · M
Read every model of the original (`*/models.py`) and its forms. Fix the format (rules above), write `documentation/Data Format.md`, then `util.js`, `toml-io.js`, `model.js` and a hand-written `example/` folder that uses every field and every relation.
*Criteria:* `serialize(parse(file)) === file` byte for byte for every example file; `parse(serialize(x))` equals `x`; strings with quotes, backslashes, line breaks, `#`, accents and composed/decomposed Unicode; a file reordered by hand is read correctly; every validation of the original's models and forms has a test; derived scope paths and back-references are tested, including a dangling reference and a cycle of parents.

**Gate A — review of the format.** A read-only review of `Data Format.md` against the original's models and requirements, looking for a field, a relation or a rule that the format cannot hold. Everything after this is built on the format and the user's real data will be written in it.

### M2 — Oracle, example data and migration · M
`tools/oracle/` (Python, run with the original's environment, reading the original's code by path): vectors for the pure modules; a synthetic dataset as a Django fixture; the report builders' outputs for it. `tools/migrate/convert.js`: `manage.py dumpdata` JSON → data folder. `tools/gen-example.js` embeds `example/` for the demo.
*Criteria:* the converter turns the fixture into `example/` reproducibly; run on a dump of the real database (kept out of git) it yields 269 contracts, 46 tenders, 163 scopes and the other counts of the table above, every reference resolves, and the model loads without a warning; `documentation/Migration from ContractMgr.md` describes the steps.

### M3a — Pure rules, direct ports · M · parallel with M3b
`domain/`: dates and formats, `workflow`, `replanning`, `forecast`, `tenders/gantt`, `by_year`, `workflow_map`, todo status and order, journal events, the parsing and headers of the contract and tender list sorting. Name order and the order of the list rows went to M3b (the two database collations are not what a browser gives), as did `price_chart` (it is built on `execution` and `money`).
*Criteria:* every module passes its vectors; function names match the Python so the two can be read side by side.

### M3b — Pure rules, delicate ports · M · parallel with M3a
name order (both of the original's collations) and the order of the list rows, `price_chart` (an empty chart where the original divides by zero: a scope whose priced contracts are all worth 0), `money` (parse and format euros), `execution` (periods, charges spread over months, Lisbon holidays, forecast distribution), the budgeting arithmetic of `contracts/services.py`, `richtext` (the allow-list sanitiser, as a pure tokenizer so Node can test it) and journal links (`[[kind:key|label]]`).
*Criteria:* vectors pass to the cent, including half-cent cases and distributions that must sum exactly to the contract value; the sanitiser passes the original's tests plus a corpus of hostile inputs (script, event handlers, `javascript:` and `data:` URLs, malformed nesting, foreign images); `/security-review` has no open finding.

### M4a — Repository, scopes and lookups · M
`storage.js`, `repo.js` (load all, indexes, stamps, conflicts, reload on focus). Services for scopes (create, rename, dates, move, move many, delete, undo with its history), suppliers, people, titles and procedure types, including "cannot be deleted, and here is what uses it" (CTR-0023) and unique sibling names in composed Unicode (SCP-0012).
*Criteria:* the border conditions of `scopes/tests/test_services.py`, `test_move_many.py`, `test_undo.py`, `test_ordering.py`, `test_unicode.py`, `test_name_path.py` and the lookup tests of contracts pass as Node tests; a file changed outside between load and save raises a conflict and nothing is written.

### M4b — Contracts, tenders, journals and todos · L
Services for contracts (create, edit, archive, delete, generated numbers `ctr-YYYY-xxx` never reused, budgeting, forecast distribution), tenders (create, edit, change of state with its history, phases, replan, apply an edited plan, archive, delete, lots, link to contracts), both journals (notes, todos, completion, changes of state as entries, entries shared by several tenders, pictures) and highlights.
*Criteria:* the border conditions of the `test_services`, `test_workflow`, `test_replanning`, `test_events`, `test_journal*`, `test_forecast` and `test_todos` files of the original pass as Node tests; every two-file action is tested with the second write failing.

**Gate B — review of the write side.** `/code-review` at high effort on `repo.js` and `services/`, plus a read-only review for lost updates, partial writes and invariants that the database used to guarantee.

### M5 — Shell, navigation and the patterns of a page · M
`index.html`, router, the fixed menubar, theme, toasts, the folder chooser and "Reopen folder", demo (`?demo`) and read-only modes, "Who am I?" and roles, the Settings page. The helpers every page uses: an escaping template helper, the sortable and filterable table (several columns, direction per column, paging), the detail as page or side panel, return to the view one came from, confirmations. One complete page as the model for the others: **Suppliers** (list, detail with contracts by year and the price chart, edit, delete).
*Criteria:* the supplier pages match the original side by side in both themes; the pattern is described in `Architecture.md` so that M6 can follow it; the User Manual has its first chapters.

### M6a — Scopes and settings pages · M · parallel with M6b, M6c, M8a
Scope tree (collapse, drag and drop, undo, dates, the chooser that shows the whole location), scope detail with contracts by year, People (inline grid), Titles, Procedure types.

### M6b — Contract pages · M · parallel
List with search, filters and sort; detail; form with delete; archive and restore in place; contracts of a person and backlinks.

### M6c — Tender, journal and todo pages · M · parallel
Tender list, detail and form; state change; both journals: the "+" modal, the notes page with the formatting editor, links and pictures, todo boxes, editing changes of state; the Todos list and the menu badge.

*Criteria for M6a–c:* each page matches the original side by side; the UAT tests of its section pass; the manual chapter is revised.

### M7 — Budgeting of a contract and editing a tender plan · M
The budgeting area (years that follow the term, forecast, plan and real, quarters and months, effort variants, "too much is refused", confirm before replacing a distribution). The workflow Gantt of a tender with push and squeeze by dragging, review and apply, the forecast, replanning in place.
*Criteria:* UAT sections "Budgeting of a contract" and the tender plan pass; the values after each interaction equal those of the original for the same steps.

### M8a — Report data · M · parallel with M6
`domain/reports/`: the dashboard overview (tenders by state, contracts in force, ending without continuity, at risk from a late tender), contracts Gantt, budget and fulfilment plan, priority, durations, activity.
*Criteria:* every builder returns exactly what the oracle recorded for `example/`.

### M8b — Dashboard and report pages · M
The dashboard and the seven pages (Contracts Gantt, Procurement Workflow, Procurement Priority, Budget, Fulfilment Plan, Durations, Activity with its presentation and highlights), wired to the existing drawing code.
*Criteria:* each matches the original side by side; search, folding, filters and the item open in the side panel behave as in the UAT suite.

### M9 — Parity audit and hardening · M
Run the visual comparison over every page and both themes; run the whole UAT suite; walk the requirements one by one and record each as met, withdrawn (with reason) or missing; test the storage scenarios (a file changed by a sync client, a folder permission revoked, a hand-edited invalid file, the read-only browsers, the real data's load time); ZAP baseline. Fix what is found.
*Criteria:* no requirement is "missing"; `Differences from ContractMgr.md` is complete; the traceability export has no dangling reference.
Done in M9 ([Parity Audit](documentation/Parity%20Audit.md)): the 55 pages in both themes and 11 further states side by side; the 228 acceptance tests walked in headless Chrome; the storage scenarios over real folders (load from choosing the folder to the Dashboard: 0.2 s, 1.4 s and 7.3 s at 500, 4 000 and 20 000 synthetic contracts); the ZAP 2.17.1 baseline (no high or low alert; the medium one cured by narrowing `style-src`). Fixed in three batches of commits: storage and data, page behaviour, and text, traceability and tests. 230 requirements: 206 met, 5 met with a test that can't see a browser-only clause (each walked by an acceptance test), 19 withdrawn, none missing. Left for a person: saves to a real disk folder and from `file://`, Safari, Firefox and Edge, a real synchronisation client, the install, printing, and the real data's load time.

### M10 — Documentation, cut-over and release · M
Complete the User Manual, Training and Presentation; final README and Installation; GitHub Pages workflow; version 1.0.0. Then, with the user: a final export of the database, conversion, the checks of M2, a day of use in parallel, and the original is archived.
*Criteria:* the docs test passes; a person following Installation and the first training module from nothing reaches a working folder with the real data.

## Sync with WABS

Added on 2026-12-22, after 1.2.0, with the user: the real dates of a tender's phases come from the WABS instance that runs its procedure, by a manual sync that is reviewed before anything is written. Only marked tenders take part; each names its WABS workflow and instance; a hand-written binding file (`wabs-sync.toml`) drives a typed adapter; "needs sync" compares WABS with what the last sync copied. WABS → tender only; the WABS folder is only read and WABS is not changed. A heavier design (a plugin mechanism, a live panel, WABS's engine inside ContractMgr2) was rejected. The design is described as built in [WABS Sync](documentation/WABS%20Sync.md); requirements SYN-0001 to SYN-0010.

One milestone per session; each ends with `npm test` green, `npm run stamp`, and its requirements, tests, documents and UAT in the same branch, merged `--no-ff`.

### S1 — Format and adapter · M · `feat/sync-adapter`
The tender fields and `wabs-sync.toml` in `toml-io.js` and `model.js`; `domain/sync.js`; `services/sync.js` over memory storages; `save_tender`. New `requirements/sync.sdoc` (area `SYN-`); `Data Format.md`; new `documentation/WABS Sync.md`; `Architecture.md`; these milestones in `PLAN.md`.
*Criteria:* the serializer round-trips the new fields byte for byte; every row of the verdict table and every "can't be compared" reason has a test; borders: no binding, one, many, two for the same field, an activity never done, reopened, an instant just before and after midnight in the time zone, first sync over typed dates; hostile input: ids with `/` or `..`, a `javascript:` address, an instance file that is not TOML, is huge, has `__proto__` keys or values of the wrong type; a failed write leaves the tender as it was.
Done in S1. Three choices differ from the plan:
- The two new scripts are already in `index.html` and `sw.js`, because `model.js` needs `domain/sync.js` and every module of the page is loaded (`tests/shell.test.js`).
- `apply` takes the WABS folder as well (`apply(repo, wabs, actor, review, picks)`). It compares the values again, not the instance file's time: a file touched without a change to a bound fact does not make the review stale.
- `save_tender` changes the sync fields only when the form sends `sync_workflow`, so the 1.2.0 form, which has none, can't unmark a tender.

The sync fields are covered by `tests/sync-fixture.js`, since `example/` must stay the converted fixture (STO-0018).

The review of S1 (Fable 5.2, high effort) found no high-severity defect. It found one medium race and several smaller defects, all fixed in S1, each with a test that failed first:
- the medium race: a tender re-pointed during a check or an Apply could be compared with the instance it named before;
- per-workflow folder limits;
- a WABS folder that is gone said so;
- defences that no test covered;
- `[synced]` keys that can name ids;
- a stricter WABS address.

Decided with the user: a skipped WABS activity is not done, a forced one is, and a cancelled instance is compared as usual. Left for S2: `Differences` and the User Manual say that 1.2.0 advises moving `wabs-sync.toml` out, which must not be done.

### S2 — The tender's form, page and review · M · `feat/sync-tender` · 1.3.0
`ui/wabs-folder.js` (choose the WABS folder read-only, remember it per data folder, ask again on a click), the form's "Sync with WABS" group and *Choose…*, the tender page's line (the instance's title as a link to WABS, the last sync), Sync, the review and Apply. Demo: a WABS folder in memory (`example-wabs/`, embedded by `tools/gen-example.js`) and a `wabs-sync.toml` added to the demo's files; `example/` itself is not touched. `Tenders.md`, User Manual, `Differences from ContractMgr.md`, README; UAT ids appended. Security review of the changed files by a separate agent.
*Criteria:* in the demo, marking a tender, choosing its instance, Sync, a conflict resolved each way, Apply; each role; the markup of an unmarked tender's page is byte for byte what it was; the security review has no open finding.

Done on 2026-12-22 (1.3.0), SYN-0011 to SYN-0014. The demo flow was driven in headless Chrome: mark, Choose…, Save, Sync (a conflict and an update), Apply, Sync again (in sync). The pages of every tender of the example, for each role and read-only, were compared with those of 1.2.0's `tenders.js`: identical without `wabs-sync.toml`; with it, only the editors' forms differ (the new group), as intended. Both 1.2.0 points (the advice to move `wabs-sync.toml` out) are in `Differences` and the User Manual.

The security review of S2 (Fable 5.2, high effort, given the changed files only) and `/security-review` found nothing high or medium. Four low findings and two hardening notes, each fixed with a test that failed first:
- *Choose…* searched every workflow whatever its limit: it now stops at 500 instances, 200 workflows and 10 000 folders shared by the whole call;
- `tools/gen-example.js` followed links and took hidden files: it refuses links and files over 5 MB and skips hidden names;
- the WABS folder of a data folder no longer remembered stayed in IndexedDB: it is forgotten with it;
- the WABS link hid its destination: its hover title is the whole address. Accepted: the address may be relative or on any host, as `wabs-sync.toml` says. A page of the app's own origin is reached as well by an absolute address, so refusing relative ones would not help; it needs someone able to put a page on the app's origin;
- Sync, *Use another WABS folder…* and *Choose…* check the role and the folder themselves; the review's labels are looked up as own properties only.

### S3 — The list, and closing · S–M · `feat/sync-list` · 1.4.0
`#/tenders/sync` with *Check now* (every marked tender not archived: those that need sync with their rows and a tick box, those in sync as a count, those that could not be compared with the reason), the combined review and Apply. Training and Presentation; `Installation.md` (the second folder); OWASP ZAP baseline against `npm start`.
*Criteria:* zero, one and many marked tenders; a failure in the middle of Apply; archived tenders skipped; the tender list with no marked tender is as before; ZAP has no new alert; the whole UAT suite passes.

### S3 done

Done on 2026-12-22 (1.4.0), SYN-0015 and SYN-0016: the list's button (only with a marked tender), the page `#/tenders/sync` with *Check now* and the combined *Apply*, tested for zero, one and many marked tenders, archived ones, a conflict each way, tick boxes, a failure in the middle, each role, a read-only folder and a browser without a WABS folder, and driven in headless Chrome in the demo. Training (module 7b), Presentation, Installation and the manuals are updated. The OWASP ZAP baseline (2.17.1, `tools/zap/baseline.yaml`, against `npm start` on a free port, 133 endpoints found, the spider and AJAX spider over the demo) was run afterwards on 1.4.0: 0 high, 0 medium, 0 low and one informational alert, *Suspicious Comments* (33 instances), the one accepted at 1.0.0. No new alert.

The final review (Fable 5.2, high effort) found no lost update, no write to the WABS folder and no change of markup for unmarked tenders (90 pages compared). Its defects were fixed, each with a test that failed first: Apply of many tenders dropped the review when a conflict had no choice; a kept review was drawn for a viewer; a failed scan was repeated for every tender; a read-only folder got *403* instead of the reason; a partly read `wabs-sync.toml` was used; an entry in sync whose file would still change could not be applied. Accepted and documented: a tender with the id `sync` can't be opened by address (as `new` and `types`).

| Session | `/model` | Effort | Tasks |
|---|---|---|---|
| S1 | opus | high | format, adapter, services, documents |
| S2 | opus | medium | the WABS folder, the form, the page, the review, the demo, documents |
| S3 | sonnet | medium | the list's review, Training, Presentation, Installation, ZAP, UAT (fixes that need judgement: a short session on opus, medium) |

Three reviews go to a separate agent on Fable 5.2 at high effort, given the changed files and not the author's conclusions:
- the format and the adapter, at the end of S1;
- the security review, in S2;
- a final `/code-review` of the three branches, in S3. It looks for lost updates, any path where the WABS folder could be written, and markup that changed for unmarked tenders.

## The journal of WABS activities

Added on 2026-12-31, after 1.15.1, with the user: what is written in the journal of an activity of WABS reaches the journal of the tender that names its instance. WABS keeps the entry in its own instance file (done there, WABS 3.31.0) and ContractMgr2 imports it in the sync that exists, after a review; each application writes only in its own folder. Only tenders. The contract between the two is in [WABS Sync](<documentation/WABS Sync.md#the-journal-of-the-activities-syn-0019-to-syn-0021>).

| | What | Branch | Version | `/model`, effort |
|---|---|---|---|---|
| B1 | format, adapter and services | `feat/sync-journal-adapter` | | Opus, high |
| B2 | the entries in the review, each with a tick box; the *WABS* label in the journal; the demonstration; User Manual, Training, Presentation, Tenders, UAT | `feat/sync-journal-screens` | 1.16.0 | Opus, medium |
| B3 | final review: `/code-review` of both branches (a write to the WABS folder, lost updates, markup changed for tenders without the binding) and a security review by a separate agent (text of WABS that becomes HTML of the journal) | | | Fable, high |

### B1 done

Done on 2026-12-31, SYN-0019 to SYN-0021. Without the new binding nothing of the journal is read and every file is written as before.

Changed from the plan:

- `source` has no maximum of 700 characters of its own: its form already limits it to 648.
- An entry that another lot shares with the tender counts as received, as WABS reads it.
- An instance with a malformed entry is not compared at all, dates included, as for any other bound value; WABS itself skips such an entry.

### B2 done

Done on 2026-12-31, version 1.16.0, SYN-0022 and SYN-0023: the entries in both reviews, the mark *WABS*, the demonstration and the documents. The *Activity* column shows the BPMN id, as the instance file has no names. B3 followed.

### B3 done

Done on 2026-12-31, on `fix/sync-journal-review`, still version 1.16.0. `/code-review` (high) of both branches found no write to the WABS folder and no markup changed without the binding, and three things, the first two fixed with a test that failed first:

- an entry shared with the tender in the file of another lot was offered again, and imported a second time, while that file was not fully known: a tender with entries to import now waits for it, as an entry common to the lots does;
- the ids of many entries imported at once could repeat (one millisecond, five random characters), and Apply then failed, or the copy of a second tender was ignored: Apply draws again;
- a link written `[[kind:key]]` in WABS works in the tender's journal. Kept, as it leads only to pages of the application and the review shows what was written; now said in WABS Sync and SYN-0021, and tested.

The security review, by a separate agent without the author's conclusions, found nothing: every value of an entry and of `source` is escaped or refused where it is shown, no path is built from an entry or an activity, and the WABS folder is only listed and read.

Two tests failed where `../TABS` is beside this project, and did before B1: the copies are behind TABS 1.5.0. They pass since the copies are compared with a declared commit of TABS; bringing over the rest is in [PLAN-TABS.md](PLAN-TABS.md).

## Tasks

Added on 2026-12-27, after 1.11.1, with the user: the tasks of TABS (`../TABS`) inside ContractMgr2, in place of todos where tasks are on. The base is TABS's guide, *Plugging into ContractMgr2*. Decided with the user: a folder without tasks keeps its todos as they are; old todos become tasks on request, and their entries stay as notes; the tasks may be in the contracts folder (`tasks/`, found by itself) or in a folder of their own, which is connected as the WABS folder is; with a folder of their own, people and roles are that folder's, and "Who am I?" is matched by reference.

One milestone per session, in this order. Each ends with `npm test` green, `npm run stamp`, requirements, tests, documents and UAT in the same branch, merged `--no-ff`; and each compares every page of `example/`, for each role, before and after.

| | What | Branch | Version | `/model`, effort |
|---|---|---|---|---|
| T1 | format, model and repository | `feat/tasks-format` | | Opus 5.6, high |
| T2 | the shell: what the task pages count on (`ctx.seen`, the refresh each minute, a toast with a button…); `changes` and `putBack` of `ui/forms.js` | `feat/tasks-shell` | | Opus 5.6, high |
| TB | in the TABS project: links to contracts followed, `#/tasks/new` given a link, its compatibility test and its guide | | | Sonnet 5.6, medium |
| T3 | the task pages, tasks in the contracts folder; TABS's `services/common.js` as `task-common.js` | `feat/tasks-pages` | 1.12.0 | Sonnet 5.6, medium |
| T4 | a folder of its own for the tasks | `feat/tasks-folder` | 1.13.0 | Opus 5.6, high |
| T5 | tasks in place of todos; *Move todos to tasks* | `feat/tasks-for-todos` | 1.14.0 | Opus 5.6, high |
| T6 | alerts and calendar; closing | `feat/tasks-alerts` | 1.15.0 | Sonnet 5.6, medium |

The security reviews (T1, T4) and the final review (T6) go to a separate agent on Fable 5.2 at high effort, given the changed files and not the author's conclusions.

### T1 done

Done on 2026-12-27. The two kinds of file, the model's lists, tasks, tags and relations, and the repository's walk of `tasks/` are merged from TABS and tested with TABS's own tests ([Architecture](documentation/Architecture.md#the-tasks-of-tabs-t1)). No page shows a task yet. What reading and writing gained from TABS holds for every file of the folder and is listed in [Differences](<documentation/Differences from ContractMgr.md#files-changed-or-saved-by-another-program-t1>). Every page of the example was compared before and after, for the three people and for nobody (91 addresses each): the same markup.

Changed from the plan:

- `services/common.js` is neither merged nor aliased: four of its functions have the same name in both projects and do different things. TABS's file comes in T3 as `services/task-common.js`, and TB says so in TABS's guide.
- `changes` and `putBack` of `ui/forms.js` move to T2, with the shell that uses them.
- The security review (a separate agent, Fable 5.2, high) found no loss of data in silence in about 700 000 generated files, one medium finding and five low ones, all fixed with a test that failed first: a note written by an earlier version with a line like a mark of a merge was refused with its whole file; the problems of many bad files were counted in quadratic time; keys of up to 32 parts still let 5 MB take 1 GB (now 4 parts); a folder such as `taſks`, which a disk takes for `tasks`, was not recognised; the writer left out a value of another type without a word; and the page was not told to draw itself again after a problem of the folder found while saving.
- `ui/errors.js` changed already: a save refused because its file is no longer understood, or in use, draws the page again and keeps what was typed. For a file in use the text typed was lost before.

### T2 done

Done on 2026-12-27. The shell gives the pages what the task pages count on, with TABS's tests for it and new ones for the pages here ([Architecture](documentation/Architecture.md#the-shell-m5)). `ctx.tasks` is `null`. Every page of the example was compared before and after as in T1, with the same markup, and the forms, conflicts, questions, grids and the refresh each minute were walked in headless Chrome.

Changed from the plan:

- After *Reload*, TABS always offers *Put back what I typed*. Here that holds for a file with one record; a file with many keeps the typed fields at once, as STO-0045 already asked.
- Forms of the same name in one page (a row each) are told apart by their hidden fields. TABS has no such page.
- The grids of dates and people save without drawing the page again. The shell therefore keeps apart what was read from outside (`shell.stale`), or their own save would be reported as made elsewhere.
- Left for later: the bell and the counts of tasks (T3, T6), and TABS's refusal to run inside another site's frame (its number 0007 of SEC).
- TABS began its own M9 (restricted folders) meanwhile, and gave four numbers of STO that are used here to it. They are renamed in `tools/tabs/uids.json`, with numbers reserved here. T3 copies a TABS that is committed, and looks first at what M9 changed in `model.js` and in the task services.
- For T3: TABS builds the address of its demonstration as `?` alone, not from `location.pathname`, which is wrong for an address that begins with two slashes. Take that with the demonstration of the tasks.

### T4 done

Done on 2026-12-28, version 1.13.0 ([Tasks](documentation/Tasks.md#a-folder-of-their-own), [Architecture](documentation/Architecture.md#a-folder-of-its-own-for-the-tasks-t4)). Every page of the example has the same markup as before, with tasks on and off. The pages of tasks, two folders of the browser's private file system, *Reconnect* and a folder gone were walked in headless Chrome. A real folder on disk was not tried.

Changed from the plan:

- *Connect a tasks folder…* and *Disconnect* are for any person, not administrators only: each browser remembers the folder for itself, and nothing is written in either. *Keep tasks in this folder* stays the administrator's.
- The security review (a separate agent, Fable 5.2, high) found nothing high, two medium findings and five low ones, all fixed with a test that failed first: a form of the tasks folder was written in the data folder when `tasks/` appeared there meanwhile; a tasks folder that does not answer held the data folder back; a folder whose last task was deleted elsewhere was taken for gone; a tick or an Undo that waited while another folder was connected ran on it; the chooser closed after *Lose them* left the form unprotected; a folder chosen while another data folder opened was remembered for that one; two messages named the wrong folder.

### T5 done

Done on 2026-12-28, version 1.14.0 ([Todos](documentation/Todos.md#where-tasks-are-on-t5), [Tasks](documentation/Tasks.md#in-place-of-todos), [Architecture](documentation/Architecture.md#tasks-in-place-of-todos-t5)). With tasks off, the 460 page views of the example match `main`'s before T5; with tasks on, only the pages of contracts and tenders, suppliers, scopes, todos and Settings differ. The pages were walked in headless Chrome with the tasks in the data folder and in one of their own. The todos of a real folder were not moved.

Changed from the plan:

- **Settings** says how many todos are left in the journals and leads to them, as the menu no longer does.
- The links written in a todo's description become words in the task's title, which shows no links; the description as it was goes to the task's notes.
- A todo moved half-way and changed meanwhile is not ticked, and the page says what differs.
- `npm run visual` opens the demonstration without tasks: since T3 it had compared the one with tasks with the original.
- The security review (a separate agent, Fable 5.2, high) found nothing high, one medium finding and five low ones, all fixed with a test that failed first: todos were moved to a tasks folder no longer read when `tasks/` came to the data folder and the page had not seen it yet; a todo became a note for a task that was archived, had another assignee or came after the page was drawn; a message said that a task was not added when a slow folder might still get it; a second task was made when the first id became free; a description over 300 characters gave a title over the limit; the owner who is not in the tasks folder was lost. One case stays: a task half moved whose link to the contract was taken out by hand is not recognised, and moving again makes another.

### T6 done

Done on 2026-12-28, version 1.15.0 ([Alerts](documentation/Alerts.md), [Architecture](documentation/Architecture.md#alerts-t6)). The alert code is TABS's, copied; with tasks off, every page of the example matches `main`'s except for the hidden bell in the menubar. The alerts were walked in headless Chrome, with a real folder, two tabs and the worker. The system notification of a reminder while no page is open (Periodic Background Sync) was not tried in an installed application, and the acceptance tests were not run by hand.

The final review of the six branches, by a separate agent, gave nine findings, fixed or documented before the merge: among them a task with the id `constructor` stopping the browser from keeping anything, a new tasks folder inheriting what was dismissed in the one before, and notifications left on screen after disconnecting. The first was in TABS too, and is fixed there.

Changed from the plan:

- The browser database of the alerts is ContractMgr2's own (`contractmgr2-alerts`): TABS keeps its one snapshot under a fixed key, and two applications published at one address would overwrite each other's.
- TABS's requirements for restricted folders (two of its ALR) are not brought over, and two others are reworded where they speak of them.
- `WEB-ALR` 001 to 009 are brought over; 010 to 014 are about restricted folders.

## Which model and effort for each milestone

Three rules behind the table:

- **Opus 5.5 is the working default.** Where a milestone's criteria are objective (vectors, side-by-side pages) and the work is translation, **Sonnet 5.5** does it for less. Where a mistake would be silent or expensive to undo (the file format, money, the sanitiser, writes without transactions), stay on Opus at high effort.
- **Fable 5.2 is for the places where finding the problem is the hard part**: this plan, the two review gates and the parity audit. It is not needed to write the code.
- **Raise effort only on evidence.** Start at the level in the table. If a milestone fails its criteria twice, repeat it one model up before raising effort; `xhigh` is for diagnosing a failed milestone, and `max` is not used.

| Milestone | Model | Effort | Why |
|---|---|---|---|
| Planning (this document) | Fable 5.2 | high | architecture and decisions that every milestone inherits |
| M0 Skeleton | Sonnet 5.5 | medium | copying and scaffolding with a clear checklist |
| M1 Data format | Opus 5.5 | high | design decisions that are costly to reverse once real data use them |
| Gate A | Fable 5.2 | high | read-only review; looks for what the format cannot express |
| M2 Oracle and migration | Opus 5.5 | high | must understand the Python well enough to choose the inputs that matter; data integrity |
| M3a Direct ports | Sonnet 5.5 | medium | mechanical, and the vectors decide |
| M3b Delicate ports | Opus 5.5 | high | exact money arithmetic and a security boundary |
| M4a Repository, scopes | Opus 5.5 | high | invariants and conflict handling |
| M4b Contracts, tenders, journals | Opus 5.5 | high | the largest body of rules; multi-file writes |
| Gate B | Fable 5.2 | high | read-only review of the write side, with `/code-review` |
| M5 Shell and patterns | Opus 5.5 | medium | sets the pattern that the Sonnet milestones copy |
| M6a, M6b Pages | Sonnet 5.5 | medium | template ports that follow M5's pattern, checked side by side |
| M6c Tenders, journals, todos | Opus 5.5 | medium | the editor, pictures and shared entries are less mechanical |
| M7 Budgeting and plan editing | Opus 5.5 | high | stateful interaction with exact results |
| M8a Report data | Opus 5.5 | high | ORM queries become filters over the model; subtle to get equal |
| M8b Report pages | Sonnet 5.5 | medium | the drawing code already exists |
| M9 Audit | Fable 5.2 | high | cross-cutting judgement; fixes go to Opus 5.5 at medium |
| M10 Documentation and cut-over | Sonnet 5.5 | medium | writing from finished code; the cut-over itself with Opus 5.5 at medium |

Haiku 5.5 leads no milestone. It is suitable for sub-agents that search the original, list template classes or run the dangling-reference check.

If one model is preferred throughout: Opus 5.5, at medium where the table says Sonnet and at high elsewhere, keeping Fable 5.2 for the two gates and M9.

## Risks

| Risk | Mitigation |
|---|---|
| People use Safari or a phone today (D2) | decide before M1; the read-only mode covers consultation, not editing |
| A cent of difference in budgets | integer cents, half-to-even, vectors (M3b) |
| Markup drifts from the original and the CSS stops fitting | CSS copied unchanged, pages emit the template's structure, side-by-side pictures per page |
| A write is interrupted between two files | single-sided relations, fixed order of writes, a loader that reports instead of failing, tests with the second write failing |
| A sync client produces conflicting copies | per-file conflict check, reload on focus, one record per file for contracts and tenders |
| A hostile or broken file in the folder | validation on load, escaping everywhere, sanitiser on display, CSP |
| The plan misses a behaviour that only the tests describe | the service tests are ported by file name (M4), and M9 walks every requirement |

## Verification, end to end

1. `npm test`: formats, model, rules against the vectors, services, reports against the oracle, the docs check.
2. `npm start`, open `http://localhost:8437/?demo` in Chrome: no error in the console; every page of the menu and of the dashboard opens.
3. `npm run visual -- --all` (`tools/visual/`): every page beside the original's, light and dark.
4. Open `index.html` by double click, choose a real folder, create a contract and a journal entry with a picture, close and reopen the browser: the folder reopens with one click and the files on disk match the screen.
5. Edit a contract's `.toml` in a text editor, return to the app: the change appears. Edit it while the app has unsaved changes to the same contract: the app asks.
6. Open the folder in Safari: read-only, no editing control.
7. The UAT checklist, complete.
8. `strictdoc export` and the dangling-reference check: no output.

### T3 done

Done on 2026-12-28, version 1.12.0 ([Tasks](documentation/Tasks.md), [Architecture](documentation/Architecture.md#the-task-pages-t3)). With tasks off, the 368 page views of the example match `main`'s before T3. The task pages were walked in headless Chrome in the demonstration.

Changed from the plan:

- TB was done first, in TABS; TABS had meanwhile released its restricted folders (1.2.0). The copies are of that version, with its lines about restricted folders dropped and the members its pages ask of a model of several folders given by this one.
- `alerts-plan.js` and `ics.js` are copied already: the task services write the calendar file and count with them. The bell and the alerts stay in T6.
- TABS's tests run in `tests/tabs/`, and `npm test` includes them.
- The settings of reminders (`remind_at`) have no control yet; WEB-LST-003 of TABS is withdrawn here.
- The refusal to delete a person whom tasks name (INT-0006) came forward from T5: the security review of T3 (a separate agent, no security finding) noted that tasks can already be written.

