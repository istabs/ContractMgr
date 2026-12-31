# User manual

ContractMgr2 is ContractMgr (the application that needed a server and a database) as a page that keeps your organisation's records as text files in a folder you choose. Everything the original did, you do here, with the same pages; what differs is in [Differences from ContractMgr](Differences%20from%20ContractMgr.md). To learn it by doing, follow the [Training](Training.md) in the demonstration; to install it, see [Installation](Installation.md). This manual is for version 1.0.0.

| Chapter | About |
|---|---|
| Opening a data folder, The menubar, Who am I? and roles, Settings | starting and your place in it |
| Suppliers, Scopes, People, Titles, Procedure types | the lists everything else chooses from |
| Contracts, Budgeting a contract | the contract pages and their budget |
| Tenders, The journal, Notes and pictures, Todos | procurement procedures and what is written about them |
| The Dashboard and the reports | the dashboard and its seven reports |
| Opening a record: page or side panel, Problems of the folder, Working with others | how the pages and the folder behave |
| Forms and questions, Messages, Dates, Theme, Install it as an app | small things |

## Opening a data folder

ContractMgr2 has no sign-in and no server to log in to: your organisation's records are text files in a **data folder** on your computer (or in a folder that OneDrive, Dropbox or a similar service keeps in step with other computers). The first page asks which folder to use.

- **Choose a folder…** (Chrome and Edge): pick the data folder and allow the browser to *view and edit* it. An empty folder starts a new organisation.
- **Reopen folder "name"**: the next time, the last folder you used is offered with one click. If the browser still has your permission it opens by itself; otherwise the click asks for the permission again. **Choose another folder…** picks a different one; the browser remembers each folder you chose, and what you chose in *Who am I?* for each of them.
- **Open a folder (read only)…** (Safari, Firefox, phones and tablets): these browsers can't write a folder, so the folder opens for **reading only**. A banner says so on every page and no button that changes a record is shown. These browsers read the files once, when you choose the folder: a change made to the folder afterwards shows only once you choose it again, and reloading the page asks for the folder again. To edit, open the folder in Chrome or Edge.
- **Try it with the example data**: a **demonstration** with made-up contracts, tenders and people. You can change anything; nothing is saved anywhere, and reloading the page starts again from the example. A banner says so, with a link to leave it. The address of the demonstration ends in `?demo`.

To use another folder, open **Settings** and press **Close the folder** (or **Leave the demonstration**).

The browser remembers your folders for the address the application was opened from (`http://localhost:8437`, the published site, or a file opened by double click). Other pages served from that same address could ask for them, so open nothing else there, and when the application was opened by double click don't choose "Allow on every visit" (see [Installation](Installation.md)).

Whoever can open the data folder can change anything in it, with this application or with a text editor: the roles below decide what the pages show, they do not protect the files. Keep the folder where only the right people can reach it.

## The menubar

At the top of every page, and always visible while the page scrolls: **ContractMgr** (back to the Dashboard), the version of the application (such as v1.8.0), the name of your organisation, then **Dashboard**, **Contracts**, **Tenders**, **Todos** (with the number of open todos) and **Settings**. In a folder that keeps [tasks](#tasks), **Tasks** takes the place of Todos, with the number overdue or due today for you.

At the right: the number of **problems** found in the folder, if there are any (see below), the **theme**, and **Who am I?** with your role.

Every page has its own address (`…/index.html#/contracts/suppliers?sort=name`), so a page can be reloaded, bookmarked and reached with the browser's Back and Forward, also when `index.html` was opened by double click. An address that is no page shows *Not Found*.

Every page uses the whole width of the window; forms keep a narrow column and the notes of a journal entry a reading width.

## Who am I? and roles

There is no sign-in. In **Who am I?** at the top right choose yourself among the people of the folder (they are the *People* of Settings). Your choice signs the journal entries you write without an author and the changes of state you make, as your user name did in ContractMgr, and it is remembered by this browser for this folder only (never written in the folder).

Your **role** is shown beside your name and decides which controls you see:

| Role | Can |
| --- | --- |
| Administrator | Everything an editor can, and manage the scope tree, procedure types, roles and settings, delete records, and correct a change of state |
| Editor | Add and change contracts, tenders, journal entries, todos, suppliers, people and titles |
| Viewer | Read everything |

With nobody chosen, or a person without a role, you read like a viewer. While `settings.toml` has a problem (see [Problems of the folder](#problems-of-the-folder)), the roles can't be fully known: the roles it could read still apply, a person it gives none reads only (the menubar says *roles unknown* instead of *no role*), and the pages that change a record tell them that `settings.toml` must be fixed first. A new folder, where nobody has a role yet, makes **everyone an administrator** until roles are given in Settings, so that the first person can set them up.

## Settings

**Settings** in the menu is shown to everyone. It links to **Scopes**, **Suppliers**, **People** and **Titles**, and shows:

- **Organisation**: its name, shown in the menubar, and its **time zone** (for example `Europe/Lisbon`, the default when it is empty), which decides what "today" is and how times are shown. An administrator changes them and presses **Save**; a time zone that does not exist is refused under its field.
- **Roles**: each person with their role. An administrator chooses *Administrator*, *Editor*, *Viewer* or *No role* for each and presses **Save roles**. At least one person must stay an administrator while anyone has a role; taking every role away makes everyone an administrator again. A person who has a role can't be deleted from People until the role is taken away here.
- **Tasks**: where they are kept, if they are, and how many todos are still in the journals (see [Tasks](#tasks)).
- **Data folder**: its name, whether it is open for reading and writing, for reading only or as the demonstration, its problems and the version of the application; and **Close the folder**.

## Suppliers

**Suppliers** (under *Settings*) are the companies contracts are signed with. The list shows each supplier's **name**, the **group** it is filed under (DGA, DSCI…) and the number of its **contracts** in any state; click the number to see those contracts in the Contracts list. Click anywhere in the first cell of a row to open the supplier's page.

**Sorting.** The list starts in the order of the names (capitals and accents ignored). Click a column header to sort by it (▲ ascending); click it again to reverse it (▼). The small arrows ▴ and ▾ beside each header pick ascending or descending for that column directly; a column already in the sort keeps its place and only changes direction, a new one is added as the next criterion, up to three. With several criteria each header shows its order as a small number; **×** removes one criterion and **Clear sort** removes them all. Empty groups come last whichever way you sort, and the counts sort as numbers. The sort is part of the address, so a reload or **‹ Back** keeps it.

**A supplier's page** shows its name and group and the contracts it won (planned contracts are not included): a table with one block per year, newest first and contracts without a date last, each with the contract number (a link to the contract; an archived one is marked), a short description, the scope, the value and the period, a total for each year and a grand total with the number of contracts. A supplier with none says *No contracts.* Above the table a **chart** shows the average price per month of those contracts over time: each contract is a step from the start to the end of its term (its height is the value divided by the months, so the area is the value; with a plan of execution the step follows the periods), where several are in force together a red line adds their prices, and a dashed line marks today. Hover a step for the details, click it to open the contract. Under the chart: the years covered, the total value and the mean price per month. Contracts without a value or without start and end are not drawn.

**Adding and changing** (administrators and editors): **New supplier** on the list, or **Edit** on a row or on the supplier's page. The **name** can't be empty or longer than 200 characters, and must not be the name of another supplier ignoring capitals, extra spaces and the way accents are written; the **group** is optional, up to 100 characters. **Save** shows *Saved 'name'.* and goes back to the list as you left it (its sort and where you were in it). A name that is refused comes back with what you typed and the reason under the field.

**Deleting** (administrators only): **Delete** in the row, or beside **Save** on the Edit page, asks first (*Delete Acme?*, *Delete this record?*). A supplier that contracts use can't be deleted: its Delete in the list is greyed out (*Used by contracts*), and on the Edit page the refusal names those contracts as links (*Change it in: …*), so you can change them and try again. A deletion is also refused while a contract file of the folder can't be read, because it might use the supplier; the message names the files and says to fix them, or to try again in a moment when another program holds them. Otherwise *Deleted 'name'.* appears and the list is shown again.

Viewers see the list and the pages without New, Edit or Delete. The address of a New or Edit page opened by someone whose role can't use it shows *403 Forbidden*: choose yourself in **Who am I?**.

## Scopes

**Scopes** → the tree of scopes of your organisation. Groups and the scopes inside them are the same thing: any scope can have sub-scopes. Siblings are listed alphabetically, ignoring capital letters and accents. The small number next to a name is how many sub-scopes it has directly; start and end dates, when there are any, are shown as `YYYY-MM-DD → YYYY-MM-DD`.

Only an **administrator** sees the controls below:

- **New top-level scope** (box above the tree): type a name and press *Add*.
- **Add**: creates a sub-scope under that scope.
- **Dates**: sets the scope's start and end (YYYY-MM-DD, any may be left empty to clear it). The end can't be before the start, and both must be between 1990 and 2100; they appear next to the scope in the tree. 
- **Rename**: changes the name. Two scopes under the same parent cannot have the same name (capital letters and spacing do not count).
- **Move**: choose the new parent, or *top level*. The scope takes all its sub-scopes with it. A scope cannot be moved into itself or into one of its own sub-scopes, nor to a place where a scope with the same name already exists.
- **Delete**: only for empty scopes, that is without sub-scopes and not used by anything else. You are asked to confirm.

A message above the tree tells you what happened, or why something was refused.

### Moving by dragging, and Undo

Besides the *Move* form, administrators can drag scopes. Each scope has a **⠿** handle on its left:

- **Drag a scope onto another scope** to move it, with all its sub-scopes, inside that one. The target lights up while you drag; it opens afterwards so you see the result.
- **Drag onto "Drop here to make top-level"** to make it a top-level scope.
- **Several at once:** tick the boxes of the scopes you want ("N selected" appears; *Clear* unticks them) and drag the handle of any ticked one: they all move together, from whatever parents they were under. Dragging a scope that is not ticked moves only that one. If a scope and one of its sub-scopes are both ticked, the sub-scope simply goes along with its parent.
- The move is **all or nothing**: if any of the scopes cannot go there (you cannot drop a scope into itself or into one of its own sub-scopes, and two scopes under the same parent cannot have the same name), you get a message and nothing moves. Scopes that already are under the target are left where they are.

**Undo** (above the tree) reverts *your* most recent move (undo needs a person chosen in *Who am I?*) — made by dragging, by a group or by the *Move* form — and its label says which one. Press it again to go back through your earlier moves, newest first (the last 50 are kept, separately for each administrator). It is disabled when there is nothing to undo.

Undo refuses, and changes nothing, when things have changed since: a scope was deleted or moved elsewhere (that move is then forgotten, so the one before it can be undone), or its old parent no longer exists, or its name is now taken in the old place (rename the other scope and press Undo again).

Dragging needs a mouse or trackpad; on a touch screen use the *Move* form. Renaming, creating and deleting are not part of Undo.

### Collapsing the tree

Every scope that has sub-scopes has a **▾** button on its left: click it to hide all of its sub-scopes (at any depth); it turns into **▸**, and clicking again shows them. **Collapse all** and **Expand all** above the tree do it for every scope at once. Anyone can do this, whatever their role.

The tree remembers what you collapsed, for each organisation, on the browser you use (the data folder is the organisation): it stays that way when you reload the page or change the tree. Adding a sub-scope to a collapsed scope, or moving a scope under it, opens it so you can see the result. 

### A scope's page

Click a scope's name to open its page: its data, its **contracts by year** (with a Scope column when it has sub-scopes) and its sub-scopes. An address with an unknown number shows *Not Found*.


## People

**Suppliers** and **People** are the lists the contracts choose from (a person has a short reference such as CSA, a name, title, organisation and role). Administrators and editors add and edit them; only an administrator deletes, and only one that no contract uses. Names and references are unique ignoring capital letters and spaces. Viewers see everything and change nothing. **Inline editing in People** (editors and administrators; the rows have no Edit or Delete buttons: click the reference to open a person, whose page has Save and, for administrators, Delete): double-click a cell, or select it and press Enter, to type in it (Enter saves, Esc cancels). Click a cell to select it; drag, or Shift-click or Shift+arrow, to select several cells of the same column. Then paste (Ctrl/Cmd-V): one copied value fills every selected cell; several lines (for instance a column copied from a spreadsheet) fill the selected cells one each from the top, or, with only one cell selected, the cells below it. Ctrl/Cmd-C copies the selected values. A paste is saved all together or not at all; if something is refused (a reference that is empty or already used, a text that is too long) a red message says why and nothing changes. Viewers cannot edit. In **People**, the column **Backlinks** counts everything that points at the person: every contract they manage (in any state) and every tender where they are a focal point. Click the number to open a list of links to those contracts and tenders; click a link to go there. 0 means nothing refers to the person. The **Any manager** choice in the Contracts list still narrows contracts to a manager. A person with a backlink cannot be deleted. When a person is still in use elsewhere (for instance as a focal point of a tender), the refusal lists those tenders as links to their edit pages: change them there and delete again. In Suppliers, the column counts all the contracts of the supplier. Both tables sort like the Contracts list: click a header (or its small ▴ / ▾) to sort, add up to three criteria, **×** removes one and **Clear sort** removes all; text ignores capitals and accents, empty values come last, and the counts sort as numbers.

## Titles

**Titles** is the list of titles a person can hold (Director, Eng., Dr....). Open it from **Settings** in the menu (every member sees Settings; it links to Titles): it shows each title and how many people hold it. Administrators and editors add (**New title**) and rename them (renaming changes it for everyone who holds it); a title cannot be empty, longer than 50 characters or the same as another ignoring capitals and spaces. Only an administrator deletes a title, and only one nobody holds; otherwise the refusal links to the people who hold it. In a person's Edit page the Title is chosen from this list (or left empty); in the People table, type the title in its cell and pick it from the suggestions — a name that is not in the list is refused, so add it in Titles first.

## Procedure types

**Procedure types** (*Types* on the tenders page): code, description, the largest price, the fewest entities, the timeframes and the days after Go of each phase. Administrators add and change them and delete the ones no tender uses. Editors and viewers see the list only; the New and Edit pages show *403* to them. A type used by a tender is not deleted: the refusal links to those tenders.

## Contracts

**Contracts** lists the contracts of your organisation, newest contract date first. Type words in the search box to match the number, name, description, supplier or scope (every word must match somewhere), and use the lists to filter by **state** (*Active* by default, *Planned*, *Archived*, *All*), **scope** (a scope includes its sub-scopes), **supplier**, **manager** and **year** of the contract date. Press **Filter** to apply them; **Clear** goes back to the full list. The choices are kept in the address of the page, so a bookmark or the *Back* button brings them back. Above the table: how many contracts match and their total value. Long lists have pages of 50; under the table **Show all N** puts every contract on one page (a single page shows up to 2000 and says so, so narrow the filters).

**Sorting.** Click a column header to sort by it and again to reverse it; the small arrows ▴ and ▾ beside each header pick the direction. Sorts compose (up to three criteria), **×** removes one, **Clear sort** removes all. Text ignores capitals and accents; contracts without a value, date, supplier or scope come last whichever way you sort. **Filter keeps the sort** (the original dropped it).

Click a **supplier's name** or a **scope's name** to see only that supplier's or scope's contracts, in every state. Click the **Number** of a contract (or the dash when it has none) to open it: as a page, or in a side panel (see below).

**A contract's page** shows the number, state, date, value, scope (as a path whose every level is a link to the contracts under it), supplier, manager, the tender, the contractual and real periods, the description and notes, the contracts it inherits from and those that inherit from it, its **budget** ([Budgeting a contract](#budgeting-a-contract)) and its **journal** (lines newest first, with todos and their *done* box, notes, links to other records and the changes of state). Editors and administrators also see **Edit**, **Archive** or **Restore** and, for administrators, **Delete**; the journal is described in [The journal](#the-journal).

**Creating a contract** (administrators and editors): *New contract*. The number starts as **ctr-YYYY-xxx** (the year of the contract date, or this year, and the next free sequence number). While it is one of these the contract is **planned**; when it is really contracted, **Edit** it and write its real number: it becomes *active*. Real numbers may repeat; generated ones never do. The number can be changed but not emptied. Write the **value** as you like (`10000`, `10.000,50`, `10.000,00 €`); it cannot be negative or have more than two decimals, and the end of a period cannot be before its start. The **scope** must be one without sub-scopes; the list shows each with its whole location. A refused form comes back with what you typed and the reason under each field.

**Archive** hides a contract from the active list (it stays under *Archived*; **Restore** brings it back); it acts in place, also in the side panel. **Delete** (administrators) asks for confirmation; contracts that inherited from it just lose that link.

## Budgeting a contract

At the end of a contract's page (and of its side panel) the **Budgeting** area has a row per **year of the term**, from the year the contract starts to the year it ends (real dates, else contractual); change the dates and the years change. A contract without both dates has no years yet, and says so. Each year has **Forecast**, **Plan** and **Real** and the **Deviation** (real − plan); below, the totals and **what is missing to the contract value** (when it has one). Everyone can read it; editors and administrators type the amounts and press **Save budget**. Write amounts as you like (`300`, `1.000,00`, `2.500,5 €`); the boxes show them as `1000,00`. The area is saved where it stands: the page (or the panel) stays, a toast says *Saved the budget.* (or *Nothing changed.*), and a refusal appears in red at the top of the area.

- **Balance**: when you type the forecast or the plan of a year, the amount still missing to reach the contract value goes at once to the **next year** (if it is in the term and the contract has a value). If the other years already pass the value, the save is refused with a message and nothing changes, not even the other amounts of that save. The real is never balanced. Empty clears an amount.
- **Forecast distribution**: *Manual* (default), *9x5* (Lisbon working days), *Daily*, *Monthly* or *Annual* (one invoice a year, in the month the contract starts). It spreads the contract value over the years as forecast; December is paid in the next year, except in the last year; the last year takes the rounding. You are asked to confirm if the years already have a forecast (*Cancel* changes nothing). Plan and real are not touched. The chosen mode stays highlighted and **is saved with the contract**; typing amounts by hand does not change it. Without a value or without both dates it says so and changes nothing.
- Years outside the term that already have an amount are kept and flagged ⚠; their amounts can still be changed.
- **Quarters, months and effort** (below the years): periods written `2026-Q2`, `2026-M04`, with `-e` at the end for effort (`2026-M04-e`, `2026-e`). Type the amounts and press *Save periods*; to add one fill the last row (the key can be typed as `2026-q2` or `2026-M4`, it is stored as `2026-Q2` / `2026-M04`); *Delete* removes one (what you typed in the other rows is saved with it), and so does emptying all three amounts. A key that is no period, a plain year, a negative amount or more than two decimals is refused and nothing of that save is applied. A period is spread over its months while the contract is in force (effort by days) and **adds to the year** in the Budget report; it is not balanced into other periods or years. ⚠ means the period is outside the term. Viewers see them read-only.

Pressing **Enter** in a box of the periods presses the first button of that form, as in the original: the *Delete* of the first period. Use *Save periods*.

## Tenders

**Tenders** (between Contracts and Todos in the menubar) lists the procurement procedures of your organisation. By default it shows the *Open* ones, the earliest completion due first (those without one last). The lists above the table filter by **group** (*Open*, *Closed*, *Archived*, *All*; an archived tender is *Archived* whatever its state), **state**, **scope** (a scope includes its sub-scopes) and **procedure type**, and the search box matches the identifier, reference, name, description or scope (every word must match). Press **Filter** to apply them; **Clear** goes back to the open tenders. The choices are kept in the address of the page. Above the table: how many tenders match and the total of their base prices. Click a header to sort, as in Contracts (sorts compose; **×** removes one; **Clear sort**); *State* sorts in workflow order. Long lists have pages of 50 and **Show all N**. **Procedure types** at the top opens their list. The first column, **Identifier**, shows the reference of each tender or, when there is none, its identifier. Where a tender has a description, click the small triangle or its **Name** to show it under the name, and click again to hide it. The triangle beside the header **Name** shows or hides all the descriptions of the page at once.

Click the reference (or the identifier, when there is no reference) to open a tender, as a page or in the side panel. **A tender's page** shows its state and what that state means; for editors and administrators the **workflow box**; its facts: identifier, reference, description, scope (a path whose every level lists the tenders under it), procedure type, base price, completion due, the focal points by their reference (hover one for the name), **lots** and **contracts** (links), notes; then the **Journal** and the **Workflow**: a Gantt chart of the phases and, below it, their due and real dates (*Due and real dates* is closed at first: click it to open). Editors and administrators also see **Edit**, **Archive** or **Restore** and, for administrators, **Delete**.

**Changing the state** (administrators and editors): in the workflow box choose one of the states the tender can go to and press **Change**; only the allowed moves are offered (Lead → Go → Start → Modelação → ISMN → Preparação → Tramitação → Contrato → Sucesso, with Cancelado, Perdido, BASE and TdC at the points where they apply); hover a choice for what it means. *Sucesso*, *Cancelado* and *Perdido* are final: the box then says the tender is closed. A toast says *'…' is now Go.*; leaving a state fills the **real date** of its phase with today, if empty, and the journal records the change with your name. From the side panel the change takes you to the tender's page.

**Replan due dates** sets the due date of each phase to the real *Go* date plus the days the procedure type prescribes, after you confirm, and says *Replanned: N due dates set.* It needs a type with days and a real Go date (a red message says which is missing); real dates are not touched. It acts in place, also in the side panel, with the Go date and the type as they are in the folder at that moment (changed in another window or by another person, they count).

**Real dates of many tenders at once.** The button **Real dates** above the list opens a table with the tenders you were seeing, a row each, and the real date of each of the nine phases. It has the same filters, and every header sorts. Point at a date to see the planned one; a real date in red is after it. Administrators and editors edit it as a spreadsheet:

- **Select**: click a cell; drag, Shift-click or hold Shift with the arrow keys for several, across phases and tenders.
- **Type** to replace a date, or press Enter, F2 or double-click to edit it. Enter saves and goes down, Tab saves and goes right, Escape gives up. Delete empties the selected cells. Ctrl or Cmd and `;` puts today.
- **Copy and paste** (Ctrl/Cmd-C and Ctrl/Cmd-V), also from and to Excel. One date fills all the selected cells; a block goes from the first selected cell, and what does not fit in the table is left out. An empty cell of the block empties the date it falls on.
- **Dates** are read as `2026-11-16`, `16/11/2026`, `16-11-2026`, `16.11.2026` or `16/11/26`: the day before the month, never the American order. If one value of a pasted block is not a date, nothing is pasted and the message at the foot of the window says which.
- Each change is **saved at once** (*Saved 4 dates.*). Ctrl/Cmd-Z undoes the last change and Ctrl/Cmd-Shift-Z (or Ctrl-Y) redoes it, until you leave the page.
- If somebody changed the same date since the table was drawn, your change is refused and the table shows theirs. The reason stays at the foot of the window until you click in the table.

Changing a real date here does not change the state of the tender, its planned dates or its journal. A row keeps its place after a change even when the table is sorted by that date; click the header to sort again.

**Workflow chart.** One row per phase; the thin bar is the plan and the thick one what happened: green if the phase ended on time, red if late (with the days, `+5 d`), blue while it runs, orange when it runs past its due date. The red vertical line is today; the diamonds are Go and the end (outline = planned, filled = real). Hover a row for the dates and durations. Tick **Forecast** (at the right of the summary pills, only while a phase is unfinished) to see the missing phases as dashed bars with their planned length, laid out from the today line, with a **Forecast end** pill. The chart needs the real date of Go; without it a note says so.

**Editing the plan on the chart** (administrators and editors). Press **Edit plan** above the chart: it shows **Push** (chosen) and **Squeeze**, a hint, a small handle at the end of each planned bar that can still change (not those of finished phases), and becomes **Done**.

- **Push**: drag the handle at the end of a bar to its new due day; a tip shows the day and the difference (`2026-02-26 (+7 d)`) and the bars after it move along, keeping their length. Or click a handle (or reach it with Tab) and use the arrow keys, a day at a time (Shift: a week), and Enter.
- **Squeeze**: click a bar to select it (*Selected: …. Now drag the end of the plan.*), then drag the handle at the end of the plan: the selected bar and every bar after it are shortened or lengthened in proportion, in whole days, so that the plan ends on the day you chose.
- A move that can't be made turns the hint red with the reason (*A bar lasts at least one day: its end must be after its start.*, *The plan can't end so early: …*).
- When you let go (or press Enter) the window **You are updating base plan.** asks: **Apply** writes the new due dates and says *Due dates replaced: N changed.* (from the side panel it opens the tender's page); **Cancel** (or Escape) puts the bars back and writes nothing. A move that changes nothing says *Nothing changes: the dates are the same.* with **Close**.
- If the due dates were changed elsewhere since the page was drawn, Apply is refused (*The due dates were changed by someone else meanwhile. Reload the page and try again.*); the chart is drawn again with the dates as they are now, to edit again.

Viewers, and anyone while the folder is open for reading only, see the chart without these controls.

**Lots.** Tenders that are lots of the same procedure list each other under *Lots*, whichever of them was given the other in its form. In the form of either you see the same lots chosen; removing one there removes the pair for both. A journal line can be common to all the lots ([The journal](#the-journal)).

**New tender / Edit** (administrators and editors): everything is optional except the state, which is chosen only when creating (*Lead* by default) and later changes only through the workflow box. The base price is written like contract values (`10.000,50`); the scope must be one without sub-scopes, shown with its whole location; the **Workflow** table at the bottom holds the due and real dates of the nine phases. A refused form comes back with what you typed and the reason under each field (also under a phase's date). *Saved '…'.* and the tender's page.

**Sync with WABS** (version 1.3.0). When the procedure of a tender runs in WABS, its real dates can come from there instead of being typed. It needs a file `wabs-sync.toml` in the data folder, written by whoever administers the folder, which says which WABS step fills which phase ([WABS Sync](WABS%20Sync.md)). Then the tender's form has a group **Sync with WABS**:

- tick **Sync with WABS** and give the **WABS workflow** and **WABS instance**, or press **Choose…**: the first time, the browser asks for the WABS folder (it is only read, never changed) and remembers it for this data folder. Click an instance in the list to fill both fields; then **Save**.
- The tender's page then has a line **WABS**: the instance's title, which opens it in WABS in a new tab, and when it was last synced. Press **Sync** to compare: a table shows, for each bound phase, the WABS date, this tender's, the one of the last sync and what will happen. *Takes the WABS date* fills it; *Changed here; stays as it is* keeps a date you changed on purpose; *Changed in both: choose* asks you to pick **WABS** or **Keep this tender's**. **Apply** writes it (*Synced '…' with WABS.*); **Cancel** writes nothing. If the tender or the WABS instance changed in the meantime, Apply is refused: press Sync again.
- **In the list.** A small ⇄ after the identifier shows the tenders marked for sync.
- **The journal.** Whenever **Apply** changes a date, the tender's journal gets a line, signed by you, saying which dates were taken from WABS (old → new) and which conflicts you chose to keep.
- **Journal entries from WABS** (version 1.16.0). If `wabs-sync.toml` asks for it, the review also lists what was written in the journal of each activity in WABS, with a tick box each. Untick what you don't want in the tender and press **Apply**: the others become lines of the tender's journal, with their day, author and notes, and a small **WABS** that opens the instance. Each is imported once: you can then edit or delete it here, and later changes in WABS do not reach it. One you left unticked is offered again next time. While the file of another tender has a problem, entries are not offered and the message names the file: fix it first (it may already hold one of them). Everyone who shares the folder should have version 1.16.0 before the first import, because earlier versions can't save a tender with imported lines.
- **Many tenders at once.** When at least one tender is marked, the Tenders list has a button **Sync with WABS**. On its page press **Check now**: the tenders that need sync are listed with their dates and journal entries and a tick box each, with a choice for each conflict; how many are in sync is a count; and the ones that could not be compared say why. Untick the tenders you don't want to change and press **Apply**. If one cannot be saved the ones before it stay saved and the message says which; press **Check now** again to see what is left.
- *Use another WABS folder…* chooses a different folder. Sync and Choose… need Chrome or Edge and a role that can edit; viewers see the line only.
- **Keep `wabs-sync.toml` in the data folder.** Version 1.2.0 and earlier list it under *Problems of the folder* and advise moving it out. Don't: everyone on 1.3.0 or later would lose the sync.

**Archive** hides a tender from *Open* (it stays under *Archived*; **Restore** brings it back); both act in place and add a line to the journal. **Delete** (administrators) asks for confirmation; it is refused while a contract comes from the tender (the message links to those contracts: change their tender first) or while another tender or contract file can't be read. A contract is linked to a tender in the contract's own form; the tender's page then lists it.

## The journal

Every contract and every tender has a **Journal**, closed at first under the facts of the page, with its number of lines. Click **Journal** to open it: the lines newest first, with their date, author and description. A change of state (archived, restored, a tender moved to its next phase) is a line too, signed by whoever made it. A line with notes has a **Notes** fold-out; references written as `[[contract:12/2025]]`, `[[tender:5]]`, `[[person:JPM]]`, `[[supplier:3]]`, `[[scope:7]]` or `[[report:gantt]]` are links to what they name (a reference to something that does not exist is grey text).

**Logging a line** (editors and administrators): press **+** on the title of the journal, even without opening it. A window opens, dated today, with the cursor in **Description** and you as the author. Write what happened and press **Enter** or **Save**: the window closes and the line is first in the journal, which opens to show it. **Cancel** or **Esc** closes it saving nothing; an empty description keeps the window open with the reason. **Link to…** finds a contract, tender, supplier, person, scope or report as you type; click a result to put its reference where the cursor is. The + of a record open in the side panel works in the panel.

**A todo** is a line with **This is a todo** ticked: give it an **Owner** and a **Due** date if you want (both are optional; an owner or a date without the tick is refused). Its line has a box: tick it when it is done, untick it to open it again. Under the description: *open*, *overdue* (due before today, in your organisation's time zone) or *done*, the owner, the due date and the day it was done.

In a folder that keeps [tasks](#tasks), a new line offers **Also add a task** instead: tick it, choose an **Assignee** and a **Due** date if you want, and the description becomes a task linked to this record as well. Todos written before keep their box.

**Edit** on a line opens the whole form: the date, author, description and the todo's fields; saving keeps its notes. **Delete** (administrators) asks first. On a tender with lots, a new line can be **Common to all the lots** (ticked by default until the contract phase): it is one line shown in the journal of each, *(also …)* names the others, and a change made from any of them shows in all. Administrators also see **Edit** on a change of state, to correct its day, time, author or description; the states themselves can't be changed.

After saving a line you come back to where you were: the record's page or panel, the Todos list, or a list in side-panel mode.

## Notes and pictures

**Notes** on a line opens the page where its formatted notes are written. The toolbar gives **B**old, *I*talic, headings **H2** and **H3**, **¶** normal text, bulleted and numbered lists, **Link** (an address, then the text it shows; `javascript:` and other unsafe addresses are refused), **Unlink**, **Table** (rows and columns; then **+ Row**, **+ Column**, **Delete table** where the cursor is) and **Image**. **Link to…** above it puts a reference where the cursor is. Press **Save**: *Notes saved.* and you are back where you came from. An empty editor leaves the line without notes.

**Pictures**: press **Image** and choose a PNG, JPEG, GIF or WebP file of at most 2 MB, or paste a picture (a screenshot) or drag one onto the editor. It is written at once to the folder **images/** of the data folder and shows where the cursor was; anything else is refused in the line under the editor. Text pasted from a web page or a document keeps only what the toolbar can make (no colours, fonts or foreign pictures). A picture that is no longer in the folder shows as an empty box: hover it to see why.

## Todos

This is for a folder without tasks. In one that keeps them, see [Tasks](#tasks).

**Todos** in the menubar lists the todos of all contracts and tenders, with the number of open ones (overdue ones included) beside it; the number changes as soon as a todo is logged, done or reopened, and when the folder changes elsewhere. The page shows **Open** (the default), **Overdue**, **Done** or **All**; each todo with its date, description, owner, due date, the contract or tender it is about (a link to it) and its status. Click the headers to sort, as in the other lists; without a sort the earliest due date comes first and those without one last. Editors and administrators have **Done** (or **Reopen**) and **Edit** on each row. A todo common to the lots of a tender is listed once. New todos are written in a journal, with **+**.

## Tasks

A folder can keep **tasks** besides the journals: an administrator presses **Settings → Keep tasks in this folder**. The menu then has **Tasks** instead of **Todos**, with a second row: **Today**, **Upcoming**, **Tasks**, **Board**, **Calendar** and **Lists**. A task has a due date, an assignee, a list, a priority, a checklist, can repeat, and can link to a contract or tender (`contract:1`).

**On a contract or a tender**, under the Journal, **Tasks** shows the tasks about it. Tick one when it is done; **+ Task** adds one already linked to the record; **All** opens the whole list. You can also add a task while logging a line: see [The journal](#the-journal).

**Reminders.** A task can remind you: see [Alerts](Alerts.md). The bell in the menubar shows how many wait; its page puts them off or dismisses them, asks the browser for notifications and makes a calendar file. A task added after the moment its reminder would have come reminds when it is due.

**Todos you already have** stay in their journals and still work. To turn them into tasks, an administrator opens **Settings**, follows the link under *Tasks* that says how many are left, and presses **Move todos to tasks…**. The page lists each todo with the task it becomes; untick those to leave and press **Move the ticked todos**. Each line stays in its journal as a note. This has no Undo.

The tasks can also be in **a folder of their own**, for example one your team uses with TABS: **Settings → Connect a tasks folder…** (Chrome and Edge; anyone, each on their own computer). The people and roles of tasks are then that folder's, and you are the person there with your reference. When the browser asks again for permission, press **Reconnect the tasks folder**. More in [Tasks](Tasks.md#a-folder-of-their-own).

## The Dashboard and the reports

The first page of the menubar is the **Dashboard**: cards that open the maps (*Contracts Gantt*, *Procurement Workflow*, *Procurement Priority*, *Budget*, *Todos*) with a live summary, small buttons to the *Activity report*, *Fulfilment Plan* and *Duration by procedure type*, the number of active tenders and of contracts in force, the funnel of tenders by state (click it for the workflow), the contracts ending within six months with no continuity and the contracts at risk from a late tender. Every report reads the folder as it is now and is drawn again when the folder changes: drawn again where you are (coming back to the window, an action in the side panel), it keeps its search, what you folded or left out and the panel open on its item; opened anew from the menubar, it starts afresh.

- **Contracts Gantt**: contracts in a row per scope, tenders below, an arrow from each tender to its contract. Click a scope or group to fold it; the buttons *Scope*, *Archive* and *No dates* filter, *From* and *To* choose the window, *−*, *Fit* and *+* zoom, *Collapse*, *Scopes* and *Expand* fold everything; the search finds text and moves between results with Enter. *Open as: Side panel* opens a contract or tender beside the chart, which marks it and unfolds what hides it. What you fold and filter is remembered by the browser for each data folder.
- **Procurement Workflow**: the states of a tender with the number of tenders in each; click a box to list them.
- **Procurement Priority**: the tenders to treat first by their impact on next year's execution; choose the scenario, the scale and the tiers, filter, click a bubble or a row for its detail, *i* explains each figure. `?year=` in the address chooses another year.
- **Budget** and **Fulfilment Plan**: the charges of a year by scope and period. Choose the *Year*, the *View* (year, half, quarter, month), the *Detail* level; tick or untick a scope to leave it out (remembered for each data folder); search by words. Contracts open as a page or in the side panel.
- **Duration by procedure type**: one button per type; bars and table of the estimated and the verified days of each state.
- **Activity report**: choose the *User* and the *Period* (last 7 days, this week, last week, month, quarter, year, custom dates); the slides list the changes of state, the journal entries of tenders and contracts, the todos and the highlights. *Present* shows them full screen (arrows or space, a number and Enter, **b**/**w** for a black or white screen, Esc). A period of more than 120 bars is summed by year. *Highlights* lists the user's notes of the period; editors add and change them, administrators delete them.

## Opening a contract or a tender: page or side panel

The Contracts and Tenders lists have a switch, *Open as: Page / Side panel*, at the top right. With **Page** (the default) a click on the number of a contract or the reference of a tender replaces the list with its page. With **Side panel** it opens at the right of the list, so you can read one after another; **Open as page** in its bar opens it on its own, **✕** closes it. The choice is remembered by the browser. On a narrow window (under 900 px) items always open as pages. **Archive / Restore**, **Replan due dates**, the *done* box of a todo, **Delete** of a journal line and the **+** window act in place and leave the panel open, where it was scrolled; so does coming back to the window when the folder changed, and *Who am I?*; changing the state of a tender takes you to its page.

## Problems of the folder

The files of the folder may be changed by other programs or by hand, so the application checks everything it reads. What it can't use is reported, not hidden: when there are problems, the menubar shows **⚠ N problems** (red when one is an error). Click it for the list: each problem with its level, its file, the place in the file and what is wrong.

- An **error** means something was left out (a file that is not valid, a line the application does not understand, a copy left by a synchronisation client such as `suppliers (conflicted copy).toml`). The application does not write that file until it is fixed, and it does not delete a record that such a file might use.
- An **empty** record file (no text at all, as a save interrupted half-way can leave) is an error too: it is not counted as a record. Remove it, or put back its content from a copy.
- A **warning** is a rule the file breaks (a name used twice, a reference to a record that does not exist): the value is kept as written. In the record's form, such a reference is offered chosen and marked *(not found)*: saving without changing it keeps it, so that it works again when the missing record comes back; choose another (or none) to change it. A text the form can't show exactly as written (a control character written `\u0000` in the file) is kept as written too, unless you change it.

Fix the file in a text editor and come back to the page: it reads the folder again by itself.

## Working with others: changes made elsewhere

Several people can use the same folder through a synchronisation service. Each time you come back to the window, the page reads again what changed in the folder and, if anything did, shows it with a short message. The page also does this **each minute** while you look at it, except while you are typing, dragging something or answering a question. If you were typing in a form, the folder is not read again until you save or leave the form: your form keeps what it was drawn from, so that saving it notices a change someone else made to the same record meanwhile and asks you what to do.

When you save a record whose file was changed elsewhere since the page read it, nothing is written and you are asked: **Reload** reads the folder again and shows the other change (yours is not saved; the message offers **Put back what I typed**, which puts back only the fields you had changed, to check and save), **Overwrite** saves yours over it, **Cancel** does neither. If the record was **deleted** elsewhere, the question says so: **Overwrite** writes it again.

**Overwrite** is offered for contracts and tenders, which have a file each. The settings and roles, people and titles, suppliers, scopes, procedure types and highlights are kept many to a file, and writing over that file would lose what others added to it, so there you are offered only **Reload** and **Cancel**. After **Reload** the form keeps the fields you had changed and shows the others as they are now: check it and press Save again. If someone changed the same field as you, the form shows your text, and saving it replaces theirs.

Every save first reads again what changed in the folder: a supplier, person, scope, tender or contract you pick that someone deleted meanwhile is refused under its field, and a generated contract number is never one that a contract made elsewhere already took.

If a save wrote some files and failed on another (the drive filled up, a file was locked), the message says what was written and what was not, and the form keeps what you typed: press **Reload** to see the folder as it is, then save again.

If the data folder itself is **no longer there** (moved, renamed or deleted, or the drive or network share that holds it is not connected), the page never shows it as empty: a red message says so, nothing is saved, and the page keeps showing what it read before. Put the folder back, or press **Choose the folder again…** in the message to pick it where it is now.

A file that was changed elsewhere into something this application does not understand (by a newer version, in another encoding, with a mistake typed by hand) is **never written over**, and no question is asked: the message says which file and why, the ⚠ link in the menubar gives the problem, and your form keeps what you typed. Fix that file, or ask who changed it, then save again.

Some problems come from the programs that keep the folder:

- **Not UTF-8 text.** An editor saved the file with another encoding. Open it in that editor and save it again as UTF-8. Until then the file is left out, so that its accented letters are not spoiled.
- **Written with other capitals.** `Contracts` for `contracts`, or `Suppliers.toml` for `suppliers.toml`. macOS and Windows take both names for the same file, so nothing is saved there until you rename it as the message says.
- **The marks of a git merge.** Two changes met in the file and nobody chose between them. The problem gives the line: keep what is right and remove the lines that begin with `<<<<<<<`, `=======` and `>>>>>>>`. If such a line belongs to a text of yours, put a space before it.

What a folder without a server can't do, and you should know when you share one:

- **The check and the write are two steps.** A change that a colleague's save or a synchronisation client writes in the instant between the check and the write (a few milliseconds) is overwritten without a question, and a record deleted in that instant is written again. It is rare, but keep separate people on separate records where you can, and look at the journal of a record if something seems to have gone back.
- **A file cut exactly between two blocks** (a synchronisation client caught half-way through a file, at a line that starts a `[[journal]]` or `[[charges]]` block) is still a valid file: nothing tells it from a complete one, and the record simply shows fewer lines. A cut anywhere else is reported as a problem. If lines of a journal seem to be missing, compare the file with the copy of the synchronisation service before saving that record again.

## Forms and questions

When something you typed is refused (an empty name, a name already in use, a date that does not exist), the form comes back with what you typed and the reason under each field. Other refusals (a record still in use, a file that can't be read) appear as a red message at the top of the page, with links to the records to change first, and stay until your next action. The keyboard goes to the first field with a problem.

**What you typed is not lost without a question.** If a form has changes you did not save, the page asks before a link, another person in *Who am I?*, another folder or closing the page takes them away. Only the browser's own Back and Forward buttons do not ask. Searches and filters are not changes, so nothing is asked about them. On a page with several forms, saving one keeps what you typed in the others.

While something is being saved, a second press of the button does nothing. If it takes longer than a moment, a thin bar at the top shows that the page is working.

Before a deletion the page asks in a small window (*Delete this record?*): **OK** deletes, **Cancel** or the Escape key does nothing.

**‹ Back** at the top of a record's page or form goes back to the page you came from, as you left it (its sort, search, page and scroll position).

## Messages

A message that confirms what you just did (*Saved the settings.*) appears as a **toast** in the top right corner and disappears by itself after a few seconds (longer for longer messages). While your pointer is over it, or it has the keyboard focus, it stays; click it, or its ×, to close it at once. Several toasts stack.

A message that says something was **refused** or went wrong is not a toast: it stays in the page, above the page's content, until your next action.

Toasts follow the light or dark theme, and are readable in all of them.

## Dates

Every date is written `YYYY-MM-DD` (for example `2022-01-05`), and a date with a time `YYYY-MM-DD HH:MM`, in every language, in the time zone of the organisation.

## Theme: day, night or system

The selector at the right of the menubar, beside *Who am I?*, chooses how the application looks: **System** (the default) follows the light/dark setting of your computer, **Light** and **Dark** stay as chosen. The choice is kept in your browser, so it applies to every page and the next time you come back, but not to other browsers or computers.

## Install it as an app

Served from a web address (`npm start`, or a published site), ContractMgr2 can be installed so that it opens in its own window with its own icon: in Chrome or Edge use the install button in the address bar (or menu → *Install ContractMgr*); in Safari on a Mac *File → Add to Dock*, on an iPhone or iPad *Share → Add to Home Screen*. The application then opens without the network; your data stay in your data folder, never in the browser.

The application starts at once, also without the network: after the first visit it starts from its own copy of its files. It updates itself: when a new version is published, a second or two after you open the application (or, if the window stays open, within the hour or when you come back to the window) a line at the top says **A new version of ContractMgr is ready** with a **Reload** button. Nothing changes until you press it, so finish or save the form you are in first; if a form has unsaved changes, or you are in the demonstration, the page asks before it reloads. After the reload the page may ask you to reopen the data folder. On the first page, where no folder is open, the page reloads by itself.
