# Differences from ContractMgr

What changes for the people who use ContractMgr, and why. The decisions are numbered as in [PLAN.md](../PLAN.md). Completed in M9.

| # | Change | Why |
|---|---|---|
| D1 | Records are TOML files in a folder you choose | readable, comparable, works in OneDrive, Dropbox or git |
| D2 | Editing only in Chrome and Edge; Safari, Firefox and iOS read only | only Chromium can write a folder |
| D3 | One data folder is one customer; `/t/<slug>/` disappears | there is no server to keep tenants apart |
| D4 | No sign-in. "Who am I?" picks a person; roles only decide which controls are shown. **This is not access control**. The accounts of the original are not migrated: a user's role goes to the key person whose ref is the username ([Migration](Migration%20from%20ContractMgr.md)) | whoever can write the folder can write everything |
| D5 | No Django administration site | its scope list repeats the Scopes page |
| D6 | The Obsidian importers are not ported | the vault was already imported |
| D7 | Several people work through a synchronised folder; a save asks before overwriting | there are no row locks |
| D8 | The interface is in English, and Django's own form messages ("Este campo é obrigatório.") in Portuguese | as the original, whose language setting is pt-pt (UI-0024) |

## Pages drawn differently

| Page | Original | ContractMgr2 |
|---|---|---|
| Not Found (an address that is no page) | Django's bare 404 page: white, serif, no menubar, white in the dark theme too | the same two lines inside the application, with the menubar, the theme and a link to the Dashboard (UI-0019): a static page has no server page to fall back to |
| Save and Delete of every form | prints the text of a template comment above the buttons (`{# Save, and (for an existing record, administrators only) Delete beside it. … #}`): Django's `{# #}` comments end at the end of the line | not printed; the buttons stand right under the fields |

## Where the original fails

Some inputs make the original raise an exception (a server error page). The port gives a result instead:

| Input | Original | ContractMgr2 |
|---|---|---|
| A supplier or scope whose priced contracts are all worth 0 € | the price chart divides by zero | no chart (CTR-0030) |
| A journal link whose key has digits of another script that are not decimal, such as `[[tender:²]]` | `int()` fails | not found, as any other missing record |
| A move of scopes whose summary is longer than 300 characters (two long names) | the database refuses the history row | the summary is cut, ending with `…` |
| A generated contract number whose sequence passes 2147483647, such as `ctr-2026-99999999999` | the database refuses the counter | refused, "That number is too large." (CTR-0010) |
| Replan with an offset that puts a due day after the year 9999 | `OverflowError` | refused, nothing changed (TND-0007) |
| *Push* or *Squeeze* of a plan that ends in the year 9999, putting a due day after it | `OverflowError` | refused in the review, "The due date of … would be after the year 9999.", nothing changed (TND-0018) |
| A change of state corrected to a day and time outside the years 1 to 9999 once in UTC, such as 9999-12-31 23:59 in New York | `OverflowError` | refused, "That day and time is outside the years 1 to 9999 once turned into UTC." (CTR-0028, TND-0019) |
| A tender whose dates reach the end of the year 9999, such as a due date of 9999-12-31 (the workflow Gantt's axis passes the last month) | `OverflowError` | the chart is drawn up to 9999-12-31 (TND-0015) |
| A budget field named with digits that are not decimal, such as `forecast-²` (only a hand-made request sends one) | `int()` fails | ignored, as any other name that is not a field |
| Undo a move after someone moved the old parent inside the moved scope | the scopes are put back and their paths no longer agree | refused, and the move is removed from the history (SCP-0010) |
| A contract created after another was renumbered by hand to the next generated number (`ctr-2026-002` while the counter is at 1) | the database refuses the repeat (`IntegrityError`, `uniq_generated_number`) | the next free number is given, `ctr-2026-003`, and the counter moves to it (CTR-0010) |
| Duration by procedure type: a type whose estimated or average days add up to 0 with some not 0 (negative offsets) | divides by zero | the bar is drawn without the days written in it (DUR-0003) |
| Dashboard: a contract in force ending in the last 30 days of the year 9999, looked at for continuity | `OverflowError` | the limit is held to 9999-12-31 (DSH-0004) |
| Dashboard and Gantt: a "today", contract or tender whose months or next day pass the years 1 to 9999 | `OverflowError` | held to 0001-01-01 or 9999-12-31 (DSH-0004, GNT-0002) |
| Activity: a custom period that ends on 9999-12-31 | `OverflowError` stepping past the last bar | the last bar is the one of 9999-12-31 (ACT-0003) |
| Priority map: a "go by" day before the year 1 (a need early in the year 1 and a long procedure) | `OverflowError` | 0001-01-01 (PRI-0003) |
| `?year=` of the Budget, Fulfilment Plan or Priority map with digits that are not decimal, such as `²` | `int()` fails | ignored, as a year that is not given (BUD-0001) |

## Stricter than the original

A link in the notes to a page address with a backslash, such as `/\example.com`, is dropped and its text kept (JRN-0003): a browser reads it as `//example.com`, another site, or from a file a network share. The original keeps it.

A scope, supplier, key person, procedure type, contract or tender can't be deleted while a contract or tender file that may use it is not fully known: not understood (a synchronisation client's conflicted copy), read with a part left out (a reference written without quotes), or held by another program for a moment (STO-0022); nor a key person while `settings.toml` is (STO-0021), nor a tender whose own file was read with a part left out (TND-0024). An entry common to all the lots waits for the tender files that may hold a lot (TND-0025). The original has no such files: its foreign keys always know what uses a record. Every delete reads the folder again first (STO-0030).

The scope tree is at most 32 levels deep: creating, moving or undoing a move that would make it deeper is refused (SCP-0016). The original has no limit; here a deeper chain, which a file written by hand could hold, is shown at the top level so that it can't make the page slow.

A save is refused when a file it would write is larger than 5 MB (STO-0026), so that the application never writes a file it then refuses to read. The original's database has no limit on the notes of a contract or on its journal; in practice a record reaches it only with very long pasted notes.

In a folder where nobody has a role yet, everyone is an administrator, so that the first person can give the roles (STO-0031); once any role is given, a person without a role (or nobody chosen) reads only, and Settings refuses a change of roles that leaves no administrator (STO-0032). The original creates the first administrator on the command line.

A key person who holds a role in the data folder can't be deleted until the role is changed in Settings (STO-0021). The original keeps roles on user accounts, apart from the people, so a deletion there never takes away anyone's access.

## Scopes, people and types (M6a)

The collapsed state of the scope tree is kept per data folder, not per tenant: per folder chosen, so two folders of the same name keep their own (STO-0043, M9). Undo needs a person chosen in Who am I?, since there is no sign-in. A refusal of the people grid is shown in the message area of the page as well as "Not saved." beside the grid. The grid's cell input has an `aria-label`. The form of a procedure type is opened only by administrators (403 for the others); the list is open to all.

## Contracts (M6b)

**Filter** on the contracts list keeps the sort (the original dropped it); the filters are in the address. The original's *Edit* page prints a stray template comment under the buttons; it is not reproduced.

## Budgeting of a contract (M7)

The area is the original's and gives the same amounts, messages and boxes after every step (checked step by step against the original's pages). The question before replacing a forecast is the application's dialog instead of the browser's *confirm*. A refusal shows at the top of the area until the next drawing of the page (the original's stayed until the next save of the area). A save that the original answered with a page error because of the role, a file changed outside or a failed write shows its message at the top of the page, as for any other action.

## Editing a tender's plan (M7)

*Edit plan*, *Push*, *Squeeze*, the handles with their keys, the hint, the review window *You are updating base plan.* with **Apply** and **Cancel**, the forecast and **Replan due dates** are the original's and give the same due dates, review windows and messages after every step (checked step by step against the original's pages, TND-0028). What differs:

- The review window is drawn by the page from the tender as read from the folder (the original asked its server for `_plan_review.html`); the markup is the same. Asked by someone who is not an editor (only a hand-made request, or a role changed in another window), it shows "Only an editor or an administrator can do this." in the box, where the original answered *403 Forbidden*.
- **Apply** and **Replan due dates** read the tender's file again before they act, as the original read its database: a due date changed outside since the page was drawn refuses the Apply with the original's "The due dates were changed by someone else meanwhile. Reload the page and try again.", and a change elsewhere in the tender is kept; Replan uses the Go date and the procedure type as they are now in the folder.
- A refused **Apply** from the side panel stays in the panel with the reason at the top (the original opened the tender's page); an Apply that succeeds opens the tender's page with the toast, as the original.
- A Push or Squeeze that would put a due date after the year 9999 (a plan that already ends in 9999) is refused in the review with "The due date of *phase* would be after the year 9999." (TND-0018); the original's server failed (`OverflowError`).

## Journals, notes and todos (M6c)

- **Pictures** of the notes are files of the data folder, read by the page and shown from a `blob:` address (JRN-0009); nothing is asked of a server. A picture that is missing, unreadable, larger than 2 MB or not the kind its name says shows as an empty box with a title saying why (the original showed the browser's broken picture for a picture it could not serve). "Image" writes the file at once, as the original uploaded it at once; the status line says *Saving the picture…* instead of *Sending the picture…*.
- A picture can also be **pasted or dropped** into the notes editor (the original took pictures only from **Image**), and what is pasted or dropped is **cleaned before it enters the editor** (JRN-0010); the original let the browser paste anything and cleaned it on save.
- **Enter** in the search box of *Link to…* searches; in the original's Log window it sent the entry.
- After the **Log window** saves, the journal is shown open with the new line (the original reloaded the page at `#journal`); after the entry form, the notes page or the correction of a change of state, the record's journal is open as well.
- **Tenders** (second part): the workflow Gantt of a tender is drawn as the original's (editing it on the page arrived with M7: see [Editing a tender's plan](#editing-a-tenders-plan-m7)); the chart's axis keeps the room after the end of the plan that the original leaves for editors, so that the bars stand where the original draws them. The positions of the bars are written by the page from the numbers it computed (`place()`), the only `style` attribute a page writes. A tender's *Lots* lists the tenders of the pairs stored in either file, as the original's symmetrical relation did; a lot whose file is missing or can't be read is not listed on the page, and the form offers it, marked *(not found)*, and keeps it (STO-0023, STO-0040, TND-0026). **Filter** on the tender list keeps the sort, as on contracts.
- The **Todos** list links to the contract or tender page; the original's link also scrolled to its journal (`#journal`), which a hash address can't hold.

## Reports (M8a, the data)

The data of every report is the original's for the same records (checked against the original over the example and a generated set of about 450 cases: [Reports](Reports.md)). What a database could not hold and a folder can:

- A reference to a record that does not exist or whose file could not be read (a scope, supplier, person, procedure type or tender) counts as no reference in every report: the contract is under no scope, has no supplier, and so on.
- In the Activity report's list of people, two names that differ only in letter case are one person; the original keeps either, in an order Python does not fix, ContractMgr2 the first in code point order (`Ana` before `ana`).
- Amounts are added in integer cents, exact up to 90 071 992 547 409,91 € in all; the original's decimal sum has no such limit (the value of the contracts in force on the dashboard).

## Reports (M8b, the pages)

The Dashboard and the seven report pages look and behave as the original's (compared side by side in both themes with `npm run visual`: only the demonstration banner, the who-am-I box in the menubar and a 2 px taller menubar differ). What differs:

- **Activity bars.** A period of more than 120 bars (the original draws one per month for a period over 120 days) is drawn with at most 120: by year, or by runs of years labelled `0001–0084`, each bar the sum of the entries it covers. A custom period of 0001 to 9999 gave about 120 000 bars (ACT-0009).
- **Addresses.** The Year of the Budget, Fulfilment Plan and Priority map, the Type of the Durations and every selector of the Activity report are in the page's hash address; changing one goes to that address instead of reloading the page. The Highlights link and the form after a save go to `#/activity/highlights?user=…`.
- **The Gantt after a change in the side panel** is drawn again with the whole page (the original fetched its data again); folds, filters, search, zoom and scroll are kept, and the item opened stays marked where it is, the chart not scrolled to it (UI-0016, UI-0026).
- **Highlights.** Messages (*Highlight added.*, *saved.*, *deleted.*) are toasts, not lines in the page; Delete in the list and in the edit form asks first and is for administrators, as in the original.
- **The user of the Activity report** is the person chosen in *Who am I?* (the original used the login name) when the address names no user the folder knows.
- The dashboard's budget card is the total of next year's amounts in euros, formatted from cents rounded to the cent.

## Page behaviour (M9)

Found by the acceptance walk and the side-by-side comparison of M9:

- **The same view drawn again** keeps what was being looked at (UI-0026): when the page reads the folder again as the window comes back, after a change made in the side panel or in place, after another person is chosen in *Who am I?* or after *Reload* in a conflict, the side panel stays open on the same item, scrolled as it was, with its row selected; the Gantt keeps its search, the Budget and Fulfilment Plan their search and folds, the Priority map its choices and the tender pinned. The original never draws a page again by itself, and its side panel was replaced alone.
- **What the browser keeps about a folder** (the scope tree's collapsed scopes, the Gantt's folds and choices, the scopes left out of the Budget and the Fulfilment Plan) is kept for the folder chosen, as *Who am I?* is, not for its name: another folder, also one of the same name, starts from nothing (STO-0043). The original kept the Gantt and the Budget for the browser, which was right there because its ids are unique across tenants. The Gantt's choices and the scopes left out made before this version are forgotten once. The theme, *Page* or *Side panel* and the Budget's View and Detail stay for the browser, as in the original.
- The Gantt's list of the items without dates is titled **"No dates (not in the chart): N"**: the original's script passes that text where the class goes, so its summary is an empty line. A defect of the original, mended (GNT-0006).
- The heading of the Activity report's summary says what a bar covers when the bars are years or runs of years (*Entries per year*, *Entries per 84 years*, ACT-0009).
- The Durations report writes its decimal numbers as the original's page does in Portuguese: `141,0`, `+2,0`, `≈ 213,1 d` (DUR-0004).
- Two changes of state of the same second (an Archive and a Restore pressed quickly) are listed the later first, as the original's clock with microseconds lists them; the moments stay whole seconds in the files ([Data Format](Data%20Format.md)).
- A question (*Delete …?*, the conflict) is answered when its button or Escape is pressed, without waiting for the browser to draw the page (UI-0022).

Kept as the original, after a check:

- A refused *New top-level scope* empties its box: the original's form has `data-reset-on-success`, and HTMX counts its answer to a refusal (the tree with the message, status 200) as a success.
- The summary slide of the Activity report shows about ten bars: a year (12), a month (31 days) or more are cut at the foot of the slide, in the page and in *Present*. The markup and `activity.css` are the original's; not changed.
- At 1 400 px with the side panel open, the Gantt's Search box goes to a second line of the toolbar: its markup and `gantt-scopes.css` are the original's.

## The shell

The menubar is the original's, except that **Sign out** becomes **Who am I?** (a choice remembered by the browser for each folder, STO-0033) and that a **⚠ problems** link appears when the folder has files the application could not use (STO-0034). Settings also shows the organisation and its time zone (the original's tenant administration), the roles and the data folder, with **Close the folder**. When the window comes back, the page reads again what changed in the folder (STO-0035). A refused save that the original answered with a page of errors keeps the typed values and shows the reason under each field (UI-0021). Pages of later milestones say which version brings them. A New or Edit page opened by a role that can't use it is the original's *403 Forbidden*, with a line saying to choose oneself in *Who am I?* (UI-0023).

Saving a supplier, or deleting it from its Edit page, goes back to the Suppliers list as it was last left, with its sort and scroll position; the original goes to the list in its default order. A delete from the list draws the list again with its sort (UI-0014). Rows of a list that are equal in every key and in the default order are ordered by id (numbers first, by value, then the others as text), as the ids of a data folder are text (STO-0012); the original orders them by the database's whim.

## The data folder (M9)

What a folder can do that a database could not, found by the audit of M9 and answered so:

- A data folder that is **gone** (moved, renamed, deleted, a drive or share not connected) is said so, with *Choose the folder again…*; the page keeps what it read and saves nothing. It is never shown as an empty folder (STO-0037).
- A save that wrote some files and failed on another keeps the form as typed, with Reload; a file a failed write created empty is removed, and an empty record file is an error, not a record (STO-0020, STO-0038).
- A **reference to a record that does not exist** is kept by every save that does not change it, the record's form included, which offers it marked *(not found)*; the original's database could not hold such a reference (STO-0040).
- The saves that pick other records, and the one that gives a generated number, **read the folder again first**: a record deleted elsewhere meanwhile is refused under its field with the original's message, and a number taken elsewhere is skipped (STO-0039). The original's database checked both at the moment of writing.
- While `settings.toml` can't be read, the menubar says *roles unknown* and the pages say that file is the reason (STO-0041).
- Ids such as `constructor` or `none` are records like any other on every page, the Gantt and the Budget included (STO-0042).
- A text written in a file with a character a form field can't hold (`\u0000`) is kept as written by a save that did not change it.
- A scope that is its own parent is reported as such ("scope 4 is its own parent"), apart from cycles of several.
- In a browser that reads only, the banner says that the pages show the folder as it was when chosen.
- A journal link names a record made in ContractMgr2 by its id (`[[tender:n0mbx2k4w1a7f3q]]`, which *Link to…* gives); the original's keys were numbers only (CTR-0019).
- The **Scopes** page makes the forms of a row (Add, Rename, Dates, Move) when their fold is first opened, as the original already did for *Move*'s choices: it looks and works the same, and shows 2 400 scopes in half a second instead of five (SCP-0017).
- Two limits remain, said in the User Manual: a change that lands in the few milliseconds between a save's check and its write is overwritten, and a file cut by a synchronisation client exactly between two blocks reads as a complete file with fewer entries.
- The read-only contract page keeps an empty form around its budget table, as the original's `_budget.html` does; it writes nothing.

## Addresses

Every page has an address after `#`, the original's without `/t/<slug>`: `#/contracts/suppliers`, `#/tenders/5/edit`, `#/settings` (UI-0014, UI-0019); the full table is in [Architecture](Architecture.md#routes). The list of problems is the new `#/problems`.

Pictures in the notes are files of the data folder, `images/<id>.<ext>`, instead of `/t/<slug>/contracts/images/<id>/`; the migration rewrites them (JRN-0005). Journal links point to the page's own addresses, `#/contracts/<id>`, `#/tenders/<id>`..., instead of `/t/<slug>/…/`.

## Requirements

Withdrawn (marked so in `requirements/`, with the reason): SCP-0003, SCP-0006, SCP-0007, SCP-0008, SCP-0011, UI-0004 (administration site); CTR-0009, TND-0011 (importers); JRN-0007, JTD-0010 (one-time conversions); UI-0002, SEC-0002 (server).

Restated: SEC-0001 (the policy is in the page), UI-0015 (the application opens offline), SCP-0002 and SCP-0010 (the administrator and the history of moves are those of the person of "Who am I?"), SCP-0005 (what is collapsed is kept by the browser for each folder), SCP-0009 and CTR-0025 (the drop and the grid ask the page, which calls the service), CTR-0008 (one list per data folder), STO-0019 (the order of the scope tree), CTR-0010 (the counters in `settings.toml`), CTR-0018 and TND-0014 (the person of "Who am I?" signs), JTD-0009 (the owner is a person of the folder), JRN-0005 (pictures are files of the folder), CTR-0021 (the + window: no fallback page without JavaScript, the page has none), TND-0007 and TND-0009 (as above; TND-0007 again in M7: the replan reads the folder first and acts in place); TND-0018 (Apply reads the folder first; a due date past 9999 refused); CTR-0010 again (a generated number skips those in use); STO-0004 and STO-0005 (read only and the demonstration as built in M5), UI-0012 (Settings) and UI-0014 (hash addresses; after a save or a delete, the list as it was left); in M9, CTR-0019 (a journal link names any id), STO-0020 (the form survives a partial save), STO-0023 (the form offers the link), STO-0024 and STO-0035 (a folder that is gone), STO-0031 (the pages say why), SCP-0005 (the folder chosen, not its name), SEC-0001 (style attributes, no style element), STO-0009 (error answers are plain text), UI-0016 and GNT-0008 (the chart not scrolled when put back), UI-0022 (the answer at once), CTR-0017 and TND-0013 (the same second), JTD-0006 (a space after the box), GNT-0006 (the title of the items without dates), ACT-0009 (the heading).

New: the STO area (STO-0001 to STO-0043); UI-0019 to UI-0023 (addresses, the shell, refused forms, questions, a page the role may not open); SEC-0004 (values of the folder shown as text, the policy of links); TND-0023 to TND-0025 (deleting a tender and the entries common to the lots while files are not fully known); SCP-0016 (the depth of the tree); JRN-0009 and JRN-0010 (pictures read from the folder; pasting and dropping into the notes); CTR-0034 (saving the budgeting area in place); TND-0028 (editing the plan from the tender's page); SCP-0017 (the forms of the scope tree made when opened); in M9, UI-0026 (a view drawn again keeps what was looked at) and DUR-0004 (the numbers of the Durations).

The other requirements are carried over as written. Where they speak of a tenant, read the data folder; where they speak of signing in, of the server or of another tenant, they are revised or withdrawn by the milestone that implements them, at the latest in M9.

## Acceptance tests

Five ids of the original name two tests each (WEB-CTR-011, WEB-CTR-020, WEB-UI-006, WEB-UI-007, WEB-UI-015); they are kept. WEB-ACC-001 and WEB-ACC-002 are withdrawn; WEB-STO-001 to WEB-STO-020, WEB-UI-017 to WEB-UI-022, WEB-JRN-005, WEB-JRN-006, WEB-TOD-006 and WEB-TND-020 to WEB-TND-028 are new; WEB-JRN-002 checks the folder's images/ instead of the picture's address in a private window. In M9, WEB-STO-022 to WEB-STO-027, WEB-SCP-020, WEB-SCP-021, WEB-JRN-007, WEB-JRN-008 and WEB-RPT-008 to WEB-RPT-010 are new; WEB-DUR-003, WEB-PRI-004, WEB-GNT-007, WEB-GNT-013, WEB-RPT-003 and WEB-RPT-005 say what the fixes of the page behaviour changed.
