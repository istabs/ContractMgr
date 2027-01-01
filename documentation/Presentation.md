## ContractMgr2

Public-procurement contract management without a server or a database.

---

## Why

Same functions as ContractMgr, with nothing to host: a page and a folder of text files.

---

## Where the data live

In a folder you choose, one TOML file per contract and per tender. It can be synchronised or versioned.

---

## What stays

Scopes, contracts, tenders, journals, todos, the dashboard and the seven reports, with the same look.

---

## What changes: browsers

Editing needs Chrome or Edge; Safari, Firefox and iOS read only.

---

## What changes: access

No sign-in. Roles decide what is shown; they do not protect the folder.

---

## What changes: working together

Through a synchronised folder; a save asks before overwriting another person's change, or that of another tab. A file that holds many records (settings, people, suppliers, scopes) is never written over: the page reloads it and keeps what was typed, to save again. The copies a synchronisation client leaves are reported, not ignored. A deletion looks at the folder as it is at that moment, and waits while a file that may use the record can't be read yet. A save reads the folder again first, so it never picks a record deleted meanwhile nor gives a contract number twice; a folder that disappears (an unplugged drive, a share not connected) is said so and never shown empty; a reference to a missing record is kept until someone changes it. Two limits remain, said in the User Manual: a change landing in the milliseconds between the check and the write, and a file cut exactly between two blocks.

---

## Moving the data

One export of the database, converted by `npm run convert` and checked by counts and references (milestone M2). The cut-over (a final export, the checks, a day of use in parallel with the original, then the original archived) is done once, with the people who use it.

---

## How sameness is checked

Vectors and report outputs produced by the original code, page pictures side by side, the acceptance suite.

---

## Status: version 1.16.2

Since 1.2.0 ContractMgr2 has one thing ContractMgr does not: tenders can take the real dates of their phases from the WABS instance that runs their procedure ([WABS Sync](WABS%20Sync.md)). It is manual and reviewed: a person marks a tender and names its instance, presses *Sync* on the tender or *Check now* on the page of all marked tenders, reads what would change, chooses for each date changed in both places, and applies. A second folder, WABS's, is only read; nothing in WABS changes, and none of its code runs here. A folder without `wabs-sync.toml` and tenders not marked are exactly as before. A heavier design (a plugin mechanism, a live panel, WABS's engine inside ContractMgr2, two-way sync) was rejected.

### Release 1.16.2

- **A task added late still reminds**: one whose reminders would all fall before it was created now reminds at the moment it is due.
- **A folder of tasks also used by TABS 1.5.0** no longer lists the folder of the journals of the tasks among its problems, and warns of a journal whose task is gone. This version does not yet show those journals, nor note in them what is changed here.

### Release 1.16.1

- A new version number only: the application behaves as in 1.16.0.

### Release 1.16.0

- **What is written in WABS reaches the tender's journal**: the review of the sync also lists the entries of the journals of the WABS activities, and the ticked ones become lines of the tender's journal, with their day, author and notes and a mark *WABS* that opens the instance (SYN-0019 to SYN-0023). Each is imported once, and WABS is still only read. It is off until `wabs-sync.toml` binds the journal.

### Release 1.15.1

- **Fixes to reminders**: another tasks folder starts with nothing dismissed, disconnecting one closes its notifications, choices typed on the Alerts page are not lost without a question, and a task with an unusual id no longer stops the browser from saving reminders.

### Release 1.15.0

- **Reminders**, in a folder that keeps tasks: a bell in the menubar, a page of what waits and what is coming, notifications of the system once allowed, and a calendar file for calendar programs, also kept in the folder. Nothing goes through a server.

### Release 1.14.0

- **Tasks in place of todos**, in a folder that keeps tasks: the page of a contract or a tender shows its tasks, to tick or add there, and a journal entry can add one. The todos written before are moved to tasks in one page, one by one if wanted, and their entries stay in the journal as notes. A folder without tasks keeps its todos as they were.

### Release 1.13.0

- **Tasks in a folder of their own**: a team that already keeps its tasks in a TABS folder connects it, and works on them beside the contracts. Its people and roles stay its own; each person is recognised by reference. If one folder is unavailable, the other goes on working.

### Release 1.12.0

- **Tasks** in a folder that asks for them: today, upcoming, a board, a calendar, lists, repetition and links to contracts and tenders, from TABS. A folder without them is as before.

- **What was typed is not lost without a question**: the page asks before a link, another person or closing the page takes away changes that are not saved, and after *Reload* it offers to put them back (UI-0032).
- **The folder is read again each minute** while the page is seen, never over something being typed or dragged (STO-0051).

### Release 1.11.1

- **A file that holds many records is never written over** (settings, people, suppliers, scopes, procedure types, highlights): *Overwrite* could lose records added on another computer and take back a contract number given there. Only *Reload* is offered, and the form keeps what was typed, to save again (STO-0044, STO-0045).

### Release 1.11.0

- **Real dates**, a page opened from the tender list: the real date of every phase of every tender in one table, edited as a spreadsheet, with blocks pasted from Excel, saving at once and undo (TND-0032 to TND-0034). The planned date shows on hover, and a late date is red.

### Release 1.10.0

- The header *Name* of the tender list shows or hides all descriptions; the triangles are small and grey (TND-0031).

### Release 1.9.0

- In the tender list, a name with a description opens to show it (TND-0030).

### Release 1.8.0

- The version is shown in the menubar, beside the name, as in WABS (UI-0030).

### Release 1.7.0

- The first column of the tender list is headed *Identifier* (TND-0008).
- A tender's page lists the description between the reference and the scope (TND-0029).

### Release 1.6.0

- Every sync that changes a date is written in the tender's journal, signed, with the old and new dates (SYN-0018).

### Release 1.5.0

- A small ⇄ in the tender list marks the tenders set up to sync (SYN-0017).

### Release 1.4.0

- The page **Sync with WABS** (`#/tenders/sync`, SYN-0015, SYN-0016): *Check now* for every marked tender that is not archived, one review with a tick box per tender and a choice per conflict, and *Apply* for the ticked ones. A failure in the middle leaves the earlier ones written and says which.

### Release 1.3.0

- The form's *Sync with WABS* group and *Choose…*, the tender page's WABS line, *Sync*, the review and *Apply*, the WABS folder chosen read-only and remembered per data folder, and a WABS folder in the demonstration (SYN-0011 to SYN-0014). The security review found nothing high or medium; four low findings were fixed.

### Status of 1.2.0

ContractMgr2 1.2.0 does what ContractMgr does, page for page: every page of the original, in both themes, was photographed beside the original's (55 pages and 11 further states), the 228 acceptance tests were walked in headless Chrome, and each of the 230 requirements was walked and recorded (206 met, 5 met with a clause that only a browser shows, 19 withdrawn with their reason, none missing). 1 062 automated tests pass. The documentation is complete: [User Manual](User%20Manual.md), [Training](Training.md) (eleven modules with exercises on the example data), [Installation](Installation.md) and the technical documents. It is published as a static site (GitHub Pages workflow ready; no remote yet).

What is left is the cut-over with the real data (Migration) and what only a person can check: saving to a real disk folder, opening from `file://`, Safari, Firefox and Edge, a real synchronisation client, installing the app, printing, and the load time of the real folder.

### Release 1.2.0

- The application starts at once (UI-0029). It stayed on *Loading…* for seconds: the browser asked for each of the 92 scripts only after the previous one had arrived, and the service worker asked the network first for every one, so the start took 92 round trips to the server. Now the scripts are deferred (fetched together, run in the same order; the theme still runs first), and the service worker starts the page from the cache of its version without any request (UI-0015 restated: cache first instead of network first). Measured in headless Chrome over the real folder (322 files), with 60 ms per request: 6.3 s before, 0.21 s after (1.3 s on the very first visit, which downloads the files); with 150 ms, 0.21 s. Reading and building the folder takes about 50 ms of it. A new version still arrives through the fingerprint (UI-0028): the first opening after a publication runs the version before and says *A new version of ContractMgr is ready* a moment later.

### Release 1.1.1

- The software is licensed under the EUPL-1.2 and the documentation and requirements under CC BY 4.0 (`LICENSE`, `documentation/LICENSE-CC-BY-4.0.txt`, README). The version is raised so that the installed app and the published site carry the licence; nothing else changed.

### Release 1.1.0

- The installed app updates when the application's files change (UI-0028). `sw.js` carries a fingerprint of every file it keeps (`npm run stamp`, also run by `npm run bump`; `npm test` fails while it is stale), so every change installs a new worker. The worker asks the server, not the browser's HTTP cache, so the published site's ten-minute cache neither keeps an old file nor mixes two versions. An app left open looks for a new version when its window is shown and every hour. It then says *A new version of ContractMgr is ready* with **Reload**, asking first when a form has unsaved changes or in the demonstration. On the first page, where nothing is open, it reloads by itself. Checked in headless Chrome against a copy of the site served with `max-age=600`: install, the notice, Reload into the new files, the first page reloading by itself, offline opening, and no notice when nothing changed.

### Release 1.0.1

- Every page uses the width of the window (UI-0027): the original holds its pages to 72rem (about 1,150 pixels) except the Contracts Gantt, the Budget and the Procurement Priority; at the cut-over the pages of the menu were found to leave the rest of a wide window empty. Forms keep their narrow width and journal text its reading width. The rule is in `app/css/shell.css`; the original's `app.css` stays as it is.

### Release 1.0.0

- The version is 1.0.0 in `package.json`, `app/js/version.js` (shown in Settings) and the service worker's cache name.
- Added in M10: the GitHub Pages workflow (`.github/workflows/pages.yml`: runs `npm test`, publishes the files of the application and the example), the ZAP automation plan (`tools/zap/baseline.yaml`), the final README and Installation, the Training modules for scopes, people, titles and procedure types, the manual without its "later version" notes.
- Before it: M0 skeleton and proofs; M1 data format; M2 oracle, example and migration; M3 the rules ported and checked against the original's own results; M4 repository and services; M5 shell and Suppliers; M6 the pages; M7 budgeting and the tender plan; M8 dashboard and reports; M9 audit and hardening (below).

---

Milestone M9 (audit of parity and of the folder): the fixes of the audit: a folder that is gone, a save that fails half-way or leaves an empty file, references to missing records kept, saves that read the folder first, `settings.toml` problems named as the reason, ids such as `constructor` in the reports, journal links to records made here, the manifest only when served. Then the behaviour of the pages: the side panel and the reports' search, folds and choices kept when a page is drawn again (a refresh on focus, an action in the panel), the scope tree and the reports' folds kept per data folder, the Priority map's highlight, the Durations' numbers written as the original, the Activity heading per year, the supplier in the scope's price chart, the space after a todo's box, two changes of the same second in order, the Content-Security-Policy narrowed to inline style attributes. The record of the audit is the [Parity Audit](Parity%20Audit.md): of 230 requirements, 206 met, 5 met with a clause that only a browser shows (each walked by an acceptance test), 19 withdrawn, none missing; the acceptance tests revised (the administration site's withdrawn, no sign-in or tenants left), and 1 042 automated tests, among them the original's tests of its stylesheets, theme, manifest and menubar.

Milestone M8b: the **Dashboard and the seven report pages** (Contracts Gantt, Procurement Workflow, Procurement Priority, Budget, Fulfilment Plan, Duration by procedure type, Activity report with its slides, Present mode and highlights), drawn from the folder by the original's own scripts over the M8a data, side by side with the original in both themes; the Activity summary is limited to 120 bars for periods of centuries.

Milestone M8a: the **data of the dashboard and the reports** (Gantt, Budget, Fulfilment Plan, Priority map, Duration by procedure type, Activity, Procurement Workflow), computed from the folder in the browser and equal to the original's over its example and about 450 generated cases; a folder of 4 000 contracts takes at most a tenth of a second per report. The pages that draw them come with M8b.

Milestone M7 (second part): **editing a tender's plan** on its workflow Gantt, as in the original: *Edit plan*, *Push* (drag the end of a bar, or its handle with the arrow keys; the later bars move along) and *Squeeze* (select a bar, drag the end of the plan; the bars from it are scaled), the date tip while dragging, the review window *You are updating base plan.* with Apply and Cancel, and **Replan due dates** in place from the folder as it is now; the due dates, review windows and messages checked step by step against the original's pages.

Milestone M7 (first part): the **budgeting area** of a contract, editable as in the original: the years of the term with their boxes and the balance to the next year, the forecast distribution with the question before replacing a forecast, quarters, months and effort periods, refusals in the area, saves in place on the page and in the side panel; every step checked against the original's own pages.

Milestone M6c (second part): the **tender pages**: the list (group, state, scope and type filters, search, sorts, paging, count and base price total, side panel), the tender's page with the workflow box (change of state to the allowed states), facts, lots both ways, contracts, journal and the workflow Gantt (editing the plan on it and Replan due dates: M7), the form with the nine phases' dates, Archive and Restore in place, Delete by role.

Milestone M6c (first part): **both journals** (the *+* window dated today, the entry form, todos with their box, corrections of a change of state, deletion by role, entries shared by the lots of a tender), the **notes editor** with its toolbar, links and pictures written to the folder's `images/` and shown from it, and the **Todos** page with the number in the menubar.

Milestone M6a: **Scopes** (the tree with collapsing, dragging, moving several, Undo, dates and the scope's page), **People** (the inline grid and backlinks), **Titles** and **Procedure types**, with the roles and refusals of the original.

Milestone M6b: the **contract pages**: the list (search, filters, sorts, paging, count and total, side panel), the contract's page with its journal and budget summary, the form with the number suggested, Archive and Restore in place, Delete by role.

Milestone M5: the shell and the first page. Opening a folder (read-write, read only, or the demonstration), the original's menubar, Who am I and roles, Settings, the problems of the folder, refresh when the window comes back, the helpers every page is built with, and **Suppliers**: the list sorted by its headers, the supplier's page with its contracts by year and the price chart, the form, and deletion refused with links to what uses the supplier. The other pages say which milestone brings them.

---

## Decisions taken

- D1 records are TOML files in a folder; D2 editing only in Chrome and Edge, other browsers read only; D3 one folder is one organisation; D4 no sign-in (roles decide what is shown, not who may write the folder); D5 no administration site; D6 the Obsidian importers are not ported; D7 several people through a synchronised folder, a save asks before overwriting; D8 interface in English, Django's form messages in Portuguese as in the original. Reasons: [Differences from ContractMgr](Differences%20from%20ContractMgr.md).
- Open for the people who decide: who needs Safari or a phone today (D2); where the shared folder lives and who may write it (D4, D7).
- Next, with the people who use it: the cut-over, then archiving ContractMgr.
