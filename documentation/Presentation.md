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

Through a synchronised folder; a save asks before overwriting another person's change, or that of another tab. The copies a synchronisation client leaves are reported, not ignored. A deletion looks at the folder as it is at that moment, and waits while a file that may use the record can't be read yet. A save reads the folder again first, so it never picks a record deleted meanwhile nor gives a contract number twice; a folder that disappears (an unplugged drive, a share not connected) is said so and never shown empty; a reference to a missing record is kept until someone changes it. Two limits remain, said in the User Manual: a change landing in the milliseconds between the check and the write, and a file cut exactly between two blocks.

---

## Moving the data

One export of the database, converted and checked (milestone M2).

---

## How sameness is checked

Vectors and report outputs produced by the original code, page pictures side by side, the acceptance suite.

---

## Status

Milestone M9 (audit of parity and of the folder): the fixes of the audit: a folder that is gone, a save that fails half-way or leaves an empty file, references to missing records kept, saves that read the folder first, `settings.toml` problems named as the reason, ids such as `constructor` in the reports, journal links to records made here, the manifest only when served. Then the behaviour of the pages: the side panel and the reports' search, folds and choices kept when a page is drawn again (a refresh on focus, an action in the panel), the scope tree and the reports' folds kept per data folder, the Priority map's highlight, the Durations' numbers written as the original, the Activity heading per year, the supplier in the scope's price chart, the space after a todo's box, two changes of the same second in order, the Content-Security-Policy narrowed to inline style attributes. The record of the audit is the [Parity Audit](Parity%20Audit.md): of 230 requirements, 206 met, 5 met with a clause that only a browser shows (each walked by an acceptance test), 19 withdrawn, none missing; the acceptance tests revised (the administration site's withdrawn, no sign-in or tenants left), and 1 042 automated tests, among them the original's tests of its stylesheets, theme, manifest and menubar.

Milestone M8b: the **Dashboard and the seven report pages** (Contracts Gantt, Procurement Workflow, Procurement Priority, Budget, Fulfilment Plan, Duration by procedure type, Activity report with its slides, Present mode and highlights), drawn from the folder by the original's own scripts over the M8a data, side by side with the original in both themes; the Activity summary is limited to 120 bars for periods of centuries.

Milestone M8a: the **data of the dashboard and the reports** (Gantt, Budget, Fulfilment Plan, Priority map, Duration by procedure type, Activity, Procurement Workflow), computed from the folder in the browser and equal to the original's over its example and about 450 generated cases; a folder of 4 000 contracts takes at most a tenth of a second per report. The pages that draw them come with M8b.

Milestone M7 (second part): **editing a tender's plan** on its workflow Gantt, as in the original: *Edit plan*, *Push* (drag the end of a bar, or its handle with the arrow keys; the later bars move along) and *Squeeze* (select a bar, drag the end of the plan; the bars from it are scaled), the date tip while dragging, the review window *You are updating base plan.* with Apply and Cancel, and **Replan due dates** in place from the folder as it is now; the due dates, review windows and messages checked step by step against the original's pages.

Milestone M7 (first part): the **budgeting area** of a contract, editable as in the original: the years of the term with their boxes and the balance to the next year, the forecast distribution with the question before replacing a forecast, quarters, months and effort periods, refusals in the area, saves in place on the page and in the side panel; every step checked against the original's own pages.

Milestone M6c (second part): the **tender pages**: the list (group, state, scope and type filters, search, sorts, paging, count and base price total, side panel), the tender's page with the workflow box (change of state to the allowed states), facts, lots both ways, contracts, journal and the workflow Gantt (editing the plan on it and Replan due dates: M7), the form with the nine phases' dates, Archive and Restore in place, Delete by role.

Milestone M6c (first part): **both journals** (the *+* window dated today, the entry form, todos with their box, corrections of a change of state, deletion by role, entries shared by the lots of a tender), the **notes editor** with its toolbar, links and pictures written to the folder's `images/` and shown from it, and the **Todos** page with the number in the menubar.

Milestone M6b: the **contract pages**: the list (search, filters, sorts, paging, count and total, side panel), the contract's page with its journal and budget summary, the form with the number suggested, Archive and Restore in place, Delete by role.

Milestone M5: the shell and the first page. Opening a folder (read-write, read only, or the demonstration), the original's menubar, Who am I and roles, Settings, the problems of the folder, refresh when the window comes back, the helpers every page is built with, and **Suppliers**: the list sorted by its headers, the supplier's page with its contracts by year and the price chart, the form, and deletion refused with links to what uses the supplier. The other pages say which milestone brings them.

---

## Next

Milestone M6a: **Scopes** (the tree with collapsing, dragging, moving several, undo, the Move form and the scope page), **People** (inline grid), **Titles** and **Procedure types**, with the roles and refusals of the original.

M6 builds scopes, people, titles, procedure types, contracts and tenders on the pattern of the Suppliers pages (Architecture, "How a page is built").

---

## Decisions to confirm before M1

The choices D1 to D9 of the plan, above all D2: is losing editing in Safari and on phones acceptable?
