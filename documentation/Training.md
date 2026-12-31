# Training

The course for ContractMgr2 1.11.1. Its modules follow the roles, which in ContractMgr2 decide what is shown and are not access control. Every module from 2 on is practised in the demonstration (`index.html?demo`, nothing is saved, reloading the page starts again), so nobody can spoil real data while learning; the *result to expect* after each step is what the example data shows. Do Module 0 and Module 1 first, then the modules for your role in any order. The [User Manual](User%20Manual.md) has the full description of each page.

| Module for | Will teach |
|---|---|
| Reader (viewer) | finding scopes, contracts and tenders; reading the dashboard and reports |
| Editor | creating and changing contracts, tenders, journal entries and todos; budgeting; a tender's plan |
| Administrator | managing the scope tree, people, titles, procedure types, roles, deletions and the data folder |

## Module 0: check that the computer can do it

First follow [Installation](Installation.md) as far as *Open the application*: a browser (Chrome or Edge to edit) and, for the local server, Node 20 or later.

1. Open `index.html` in Chrome or Edge.
2. Press **Choose a folder…**, pick an empty folder and allow the browser to view and edit it.
3. Result to expect: the menubar (the version beside *ContractMgr*, then Dashboard, Contracts, Tenders, Todos, Settings) and no message about problems. Widen the window: the page widens with it, to the right edge.
4. Open **Settings**, type the name of your organisation and press **Save**: a toast says *Saved the settings.*, the name appears in the menubar and `settings.toml` appears in the folder.
5. To practise without a folder, open `index.html?demo` (the demonstration: nothing is saved).
6. To work with your organisation's records, choose the data folder that holds them (**Choose a folder…**, or **Reopen folder** next time). A folder made from ContractMgr's database is prepared as in [Migration from ContractMgr](Migration%20from%20ContractMgr.md). Result to expect: the menubar with the organisation's name, the Dashboard with its numbers, and no **⚠ problems**; if the browser says it cannot edit, you are in a browser that reads only.
7. Served from a web address (`npm start` or the published site), install it: the install button in the address bar of Chrome or Edge. Result to expect: ContractMgr opens in its own window with its icon. Close and open it again: it starts at once, also with the network off. When a new version is published, the app shows *A new version of ContractMgr is ready* with **Reload** at the top a moment after it opens (or, left open, within the hour), and reloads only when you press it (it asks first if a form has unsaved changes).

## Module 1: who am I, roles and problems

1. In **Who am I?** at the top right choose yourself; your role shows beside your name. In a new folder everyone is an administrator until roles are given.
2. In **Settings → Roles** an administrator gives each person a role; at least one must stay an administrator.
3. If the menubar shows **⚠ problems**, open it: each line names the file and what is wrong; fix the file and come back to the window.
4. If the menubar says **roles unknown**, `settings.toml` has a problem: the problems list names it. Everyone reads; a person whose role it does not give changes nothing until it is fixed.
5. If a red message says the data folder is **no longer there**, reconnect the drive or put the folder back, or press **Choose the folder again…**. Nothing is lost: the page keeps what it read and saves nothing meanwhile.
6. In the demonstration (`index.html?demo`), as an administrator, open a contract's **Edit**, change a word and press **Tenders** in the menubar. Result to expect: the page asks before it leaves. Answer **Cancel**: the form is as you left it.

## Module 2: suppliers, the model of every list (editor, administrator)

Practise in the demonstration (`index.html?demo`), choosing an administrator in **Who am I?**.

1. Open **Settings → Suppliers** and click the small ▾ beside **Contracts**, then the header **Name**. Result to expect: after ▾ the supplier with most contracts first; after Name the names A to Z, with ▲1 on Name and ▼2 on Contracts (the first click is kept as the second criterion); the address ends in `?sort=name%2C-contracts`.
2. Click a supplier's name. Result to expect: its page with the chart of monthly prices and the contracts it won by year, newest first. Press **‹ Back**: the list comes back with the same sort.
3. Press **New supplier**, type the name of an existing supplier in capitals and press **Save**. Result to expect: the form comes back with *There is already a supplier called '…'.* under the name. Type a new name and save: a toast *Saved '…'.* and the list as you left it.
4. Press **Delete** in the row of the supplier you added and accept. Result to expect: *Deleted '…'.* Open the Edit page of a supplier with contracts and press **Delete**: the refusal names its contracts as links.
5. Choose a viewer in **Who am I?**. Result to expect: no New, Edit or Delete; the New supplier address shows *403 Forbidden*.

## Module 3: scopes, the tree (administrator; editors and viewers only read)

Practise in the demonstration (`index.html?demo`), choosing an administrator in **Who am I?** (the example gives the first person that role).

1. Open **Settings → Scopes**. Result to expect: the tree *Comunicações*, *DGA*, *DSCI* (siblings alphabetically, ignoring capitals and accents); the small number beside *DGA* is 2 (*Apps* and *Formação*); *Comunicações* shows its dates `2021-03-01 → 2025-12-31`.
2. Click the **▾** beside *DGA*. Result to expect: everything under it is hidden and the button turns to **▸**. Reload the page: it is still collapsed (the browser remembers it for this data folder). Press **Expand all**, then **Collapse all**, then **Expand all** again.
3. In the box *New top-level scope* type `Training` and press **Add**. Result to expect: *Created 'Training'.* and the scope in the tree. Type `  training` (capitals and extra spaces) and press **Add** again: refused, a red message says the name is taken. Press **Add** on *Training*, type `Room 1`: *Created 'Room 1'.* under it.
4. Press **Dates** on *Room 1*, give the end `2026-01-01` and the start `2026-02-01`, save. Result to expect: refused, the end can't be before the start; swap them and save: *Dates of 'Room 1' saved.* and the dates beside the name. Press **Rename**, change it to `Room A`: *Renamed.*
5. Press **Move** on *Room A* and choose *DGA*. Result to expect: *Moved 'Room A'.*, the scope under *DGA*. Choose **Move** again and try *Room A* itself or one of its own sub-scopes, or a parent that already has a *Room A*: refused, nothing moves.
6. Drag the **⠿** handle of *Room A* onto *Training*, then onto **Drop here to make top-level**. Result to expect: after each drop the target opens and the message says where it went. Tick the boxes of *Room A* and *Training* (*2 selected*), drag one onto *DSCI*: they go together. Press **Undo**: *Undid: …* and the last move is reverted; press it again for the one before, until it is greyed out.
7. Press **Delete** on *Training* while it holds a sub-scope: refused, *'Training' still has 1 sub-scope.* Undo or move the sub-scope away, delete both empty scopes and accept: *Deleted '…'.* Try *Adobe*: refused, *'Adobe' is still used by …* (the contracts).
8. Click the name *Adobe*. Result to expect: the scope's page with its contracts by year. Choose an editor or a viewer in **Who am I?**: the tree has no handles and none of the buttons above; the tree still collapses.

## Module 4: people, titles and procedure types (administrator and editor)

Practise in the demonstration (`index.html?demo`), choosing an administrator in **Who am I?**.

1. Open **Settings → People**. Result to expect: the people *CSA*, *JPM*, *RMS* with their title, organisation and role in the organisation, and the column **Backlinks**. Click a number: the list of the contracts and tenders that point at the person; click a link to go there. Click a header, then the small ▾ of another: the sort composes as in Suppliers.
2. Click the reference *JPM*. Result to expect: the person's page with Save (and, for administrators, Delete). Change the *Organisation*, press **Save**: *Saved '…'.* and the list as you left it.
3. In the grid double-click the *Organisation* cell of a row, type a new text and press Enter. Result to expect: saved at once. Press Esc in another cell: nothing changes. Select two cells of the same column (drag or Shift-click), paste a value (Ctrl/Cmd-V): both change, or a red message says what was refused and nothing changes.
4. Press **New person**, write the reference `csa` (lower case) and press **Save**. Result to expect: the form comes back with *There is already a person with the reference 'CSA'.* under the reference. Write `ZZZ`, a name and save.
5. Press **Delete** in the row of *ZZZ* and accept: *Deleted '…'.* Try it on *CSA*: refused, with the role it has in **Settings → Roles** or the contracts that name it as links; a person with backlinks can't be deleted either.
6. Open **Titles** (from Settings). Result to expect: *Director*, *Eng.*, *Dr.* with how many people hold each. **New title** `Prof.`: *Saved 'Prof.'.* Rename *Dr.* to `Doctor`: the people who hold it show the new name. Try to add `director`: refused, there is already a title. Delete *Director*: refused with links to the people who hold it; delete *Prof.*: *Deleted 'Prof.'.*
7. Open **Tenders → Types**. Result to expect: *cPub* (Concurso público) and *AD* (Ajuste direto, largest base price 20 000) with their days. Press **New procedure type**, leave the code empty and save: *The code can't be empty.* Write `TEST`, a description and save; delete it. Try to delete *cPub*: refused, tenders use it (links).
8. As an editor: People and Titles can be added to and changed, nothing can be deleted, and the Types list has no New or Edit (the addresses show *403 Forbidden*). As a viewer nothing can be changed anywhere.

## Module 5: contracts (editor, administrator)

Practise in the demonstration (`index.html?demo`), choosing an administrator in **Who am I?**.

1. Open **Contracts**, type a supplier's name in the search box, choose *All* in *State* and press **Filter**. Result to expect: only that supplier's contracts, the count and total above the table, the choices in the address. Click the header **Value**: the sort stays.
2. Switch **Open as** to *Side panel* and click a number. Result to expect: the contract opens beside the list. Press **Archive** in the panel: the panel stays, shows *archived* and the button becomes **Restore**; restore it.
3. Press **New contract**. Result to expect: the number is already filled with ctr-YYYY-xxx. Type `-5` as the value and an end date before the start, then **Save**: the form comes back with what you typed and a message under each field. Correct and save: *Saved '…'.* and the new contract's page.
4. On that page tick a todo of the journal, if it has one: it turns to done and the journal stays open. Press **Edit**, write a real number and save: the contract is now *active*.
5. Press **Delete** and accept. Result to expect: *Deleted '…'.* and the list. Choose a viewer: no Edit, Archive or Delete, and the New contract address shows *403 Forbidden*.

## Module 6: the journal, notes and todos (editor, administrator)

Practise in the demonstration without tasks (`index.html?demo&tasks=off`), choosing an administrator in **Who am I?**. With tasks, a new entry offers a task and not a todo: that is Module 6b.

1. Open a contract and press **+** on *Journal* without opening it. Result to expect: a window dated today, the cursor in Description and you as the author. Type a description, tick **This is a todo**, choose an owner and a due date in the past, then press **Enter**. Result to expect: the window closes, *Journal entry added.*, the journal open with the new line first, marked *overdue*, and the number beside **Todos** in the menubar one higher.
2. Press **+** again, leave the description empty and press **Save**: the window stays with the reason. Press **Esc**: nothing is saved.
3. Click **Notes** on a line. Write a heading (press **H2**), a list, a bold word; under **Link to…** choose *Contract*, type part of a number and click a result. Take a screenshot and paste it into the editor. Press **Save**. Result to expect: *Notes saved.*, the line's *Notes* fold-out with the formatting, the link to the contract and the picture; the data folder has a new file in `images/`.
4. Open **Todos**. Result to expect: your todo under *Open* and *Overdue*, about the contract (a link). Press **Done**: it leaves the list and the number in the menubar goes down; *Done* shows it with **Reopen**.
5. Archive and restore the contract, then press **Edit** on the *Archived* line of its journal, change the time and save. Press **Delete** on a line and accept. Result to expect: *Change of state saved.*, *Journal entry deleted.* Choose an editor: no Delete and no Edit on the changes of state; choose a viewer: no +, the boxes greyed and the Notes address shows *403 Forbidden*.

## Module 6b: tasks (editor, administrator)

Practise in the demonstration (`index.html?demo`), choosing an editor in **Who am I?**.

1. Press **Tasks**, type `Call the supplier !high due:today` in the box and press Enter. Result to expect: the task shows under Today.
2. Tick a task that repeats (↻). Result to expect: the message names its next date. Press **Undo**.
3. Open **Board** and drag a task to *Doing*; open **Calendar** and drag one to another day.
4. Open *Preparar a reunião com o fornecedor* and press the link to the contract. Result to expect: the contract opens.
5. Open `index.html?demo&tasks=off`, then **Settings → Connect a tasks folder…**. Result to expect: *Tasks* takes the place of *Todos*, and the second row says *tasks demonstration* and who you are there. Press **Disconnect** in Settings: *Todos* is back.
6. Back in `index.html?demo`, as an administrator, open a contract and press **+** on *Journal*. Write a description, tick **Also add a task**, choose an assignee and press **Save**. Result to expect: *Journal entry and task added.*, and the task in the block **Tasks** under the journal. Tick it there, then press **Undo**.
7. Open **Settings** and, under *Tasks*, press the link beside *3 todos are still in the journals*. Press **Move todos to tasks…**. Untick one and press **Move the ticked todos**. Result to expect: *Moved 2 todos to tasks.*, and only the one you left is still listed. Open the contract of one that was moved: its line is in the journal without a box, and the task is under **Tasks**.

8. Open **Tasks**, **+ Task** or a task's **Edit**, add a reminder a minute from now and save. Result to expect: the bell shows 1 and a message *Reminder: …* appears. Press the bell, then **10 min**, and look under **Coming**. On **Alerts**, press **Download** to get `tasks.ics`.

## Module 7: tenders (editor, administrator)

Practise in the demonstration (`index.html?demo`), choosing an administrator in **Who am I?**.

1. Open **Tenders**. Result to expect: the open tenders, the earliest completion due first, with their count and the total of their base prices. Choose *All* in the group list, a type in *Any type* and press **Filter**: the list narrows and the choices are in the address. Click the header **State**: the tenders in workflow order. The first column, **Identifier**, shows the reference of a tender or, without one, its identifier. Click the name with a small triangle (*Adobe CC*): its description shows under it; click again to hide it. Click the triangle beside the header **Name**: every description of the list shows; click it again. Open that tender: the description stands between the reference and the scope. Go back to **Tenders**.
2. Press **New tender**, give an identifier, a short name, a scope and, as base price, `abc`; in **Workflow** give a due date to *Go*. Press **Save**. Result to expect: the form comes back with what you typed and a message under the base price. Write `10.000,50`, choose another tender under **Lots of the same procedure** and save: *Saved '…'.* and the new tender's page, *Lead*, with that tender under *Lots*; open the lot: it lists the new tender too.
3. In the workflow box choose **Go** and press **Change**. Result to expect: *'…' is now Go.*, the badge *Go*, the journal line *Lead → Go* with your name. Press **Edit**, give a real date to *Go* and save: the **Workflow** chart appears. Hover a row: its dates and durations.
4. Press **Replan due dates** and accept. Result to expect: without a procedure type a red message says to choose one first; give the tender the type *cPub* (Edit) and replan again: the due dates follow the real Go date.
5. Press **Archive**, then **Restore**: the page stays, the badge and the button change, and the journal has both lines. Open a tender that a contract comes from and press **Delete**: the refusal links to the contract. Delete the new tender: *Deleted '…'.* and the list. Choose a viewer: no workflow box, Edit, Archive or Delete, and the New tender address shows *403 Forbidden*.

6. Back in **Tenders** choose *All*, press **Filter** and then **Real dates**. Result to expect: the same tenders, with a column per phase; hover a date to see the planned one. Click an empty cell, type `16/11/2026` and press Enter: *Saved 1 date.*, the cell shows `2026-11-16` and the one below is selected. Type `31/02/2026` and press Enter: the message says it is not a date and the cell stays open; press Escape. Copy two columns of dates from a spreadsheet, click a cell and paste: they fall in place. Press Ctrl/Cmd-Z twice: the dates are as they were. Choose a viewer: the same table, without editing.

## Module 7b: syncing tenders with WABS (editor, administrator)

For tenders whose procedure runs in WABS. Practise in the demonstration (`index.html?demo`) as an administrator; it has a WABS folder of its own.

1. Open the tender *Outsystems — lote 1* and press **Edit**. Under **Sync with WABS** press **Choose…**. Result to expect: the workflow `cprev-template` with three instances and their folders. Click `2026/2026-01-05-outsystems-lote-1`: both fields fill and the box is ticked. **Save**. Result to expect: the page has a line **WABS** with the workflow and instance as a link, *never synced*, and **Sync**.
2. Press **Sync**. Result to expect: a table with *Início* in conflict (WABS 2026-01-29, the tender 2026-01-30) and *Requisitos* taking 2026-02-18, and below it *Journal entries from WABS (2)*, both ticked. Open **Notes** in the second one, then untick it. Press **Apply** without choosing: the browser asks for a choice. Choose **WABS** and press **Apply**: *Synced '…' with WABS. 1 journal entry imported.*, the dates are as WABS says and the line shows *last synced*.
   Open the tender's journal: a line *Synced with WABS (…): Início (real date): … → …* records what Apply changed, and the entry by Ana Ferreira has the mark **WABS**, which opens the instance. Press **Sync** again: only the entry you unticked is offered. Press **Apply**, then **Sync** once more: *In sync with WABS: nothing to change.*
3. Mark a second tender the same way (*Outsystems — lote 2 (formação)*, instance `2026-01-05-outsystems-lote-2`). Go to **Tenders**: a small ⇄ follows the identifier of each marked tender, and the button **Sync with WABS** is there only because tenders are marked. Open it and press **Check now**. Result to expect: how many need sync, how many are in sync and, with the reason, any that could not be compared. Untick one tender, choose for each conflict and press **Apply**: only the ticked tenders are written; *Synced N tenders with WABS.*
4. Choose a viewer: the tender's line is shown without **Sync**, and the page's address shows *403 Forbidden*.
5. With a real folder (Chrome or Edge): the first **Choose…** or **Sync** asks for the WABS folder and the browser asks permission to *view* it, never to change it. Check the folder is not touched.

## Module 8: budgeting a contract (editor, administrator)

Practise in the demonstration (`index.html?demo`), choosing an editor in **Who am I?**.

1. Open a contract with a value and start and end dates in different years, and find **Budgeting** at the end. Result to expect: a row for every year of the term. Type a forecast in the first year and press **Save budget**. Result to expect: *Saved the budget.*, the page stays where it was, the next year has the value less the other years, and *Missing to the value* shows 0,00 € for the forecast.
2. Type in the first year a forecast larger than the value and save. Result to expect: a red message at the top of the area says the next year would need a negative forecast; nothing changed.
3. Press **Monthly**. Result to expect: a question, because the years have a forecast; *Cancel* changes nothing; press it again and *OK*: *Spread the value over N years as forecast.*, **Monthly** highlighted, the plan and the real untouched. Open the contract in the side panel: the same, and saving there keeps the panel open.
4. In the last row of *Quarters, months and effort* type `2026-q2` and a plan, and press **Save periods**. Result to expect: *Saved the periods.* and the row `2026-Q2`. Add `2026-M4-e`, then press **Delete** on `2026-Q2`; try `2026-Q5`: refused, nothing saved.
5. Choose a viewer. Result to expect: the amounts as text, the mode as a line, no boxes or buttons.

## Module 9: editing a tender's plan (editor, administrator)

Practise in the demonstration (`index.html?demo`), choosing an editor in **Who am I?**.

1. Open the tender *DGA-2026-001* and press **Replan due dates**, then *OK*. Result to expect: *Replanned: 9 due dates set.*, the page stays and every phase of the chart has its planned bar.
2. Press **Edit plan** above the chart. Result to expect: **Push** chosen, **Squeeze**, the hint, a handle at the end of each bar that can still change (not *Início*, already done) and the button reads **Done**. Drag the end of *Requisitos* a week to the right. Result to expect: while dragging, a tip with the day and `(+7 d)` and the bars after it moving along; when you let go, the window *You are updating base plan.*. Press **Cancel**: the bars go back and nothing is saved.
3. Drag it again and press **Apply**. Result to expect: *Due dates replaced: 7 changed.*; under *Due and real dates* the due dates from *Requisitos* on are a week later, the real dates as they were.
4. Press **Edit plan**, then **Squeeze**, click the *Requisitos* bar (*Selected: Requisitos. Now drag the end of the plan.*) and drag the end of the plan two weeks to the left; **Apply**. Result to expect: *Início* unchanged, the plan ends on the day chosen, every bar in whole days and in order. Drag the end of the plan to just after *Início*: the hint turns red, *The plan can't end so early: …*, and nothing is asked.
5. Click a handle and press the right arrow, Shift + right arrow, the left arrow, then Enter. Result to expect: the tip says `(+7 d)` and the window asks; press Escape. Choose a viewer: the chart has no **Edit plan** and no handles.

## Module 10: the dashboard and the reports (everyone)

Practise in the demonstration (`index.html?demo`).

1. Open **Dashboard**. Result to expect: *as of 2026-12-10 (w50)*, five cards (*2 in force · 2 active tenders*, *4.500,00 € in 2027*, *1 open · 0 overdue*), the funnel with 2 in *Tramitação*, one contract ending without continuity.
2. Click **Contracts Gantt**. Click the scope *Adobe*, then press *Expand*. Choose *Side panel* and click the bar of *12/DGA/2025*. Result to expect: the contract opens beside the chart, which marks it. Press **Archive** in the panel, then **Restore**: the chart stays where it was scrolled and the panel open; switch to another window and back: the same. *Page* again replaces the chart.
3. Open **Budget**, choose *View: Month*, untick a scope, type *adobe* in the search. Result to expect: the chart and totals follow; *Include all* brings the scope back. Switch to another window and back: the search and the scopes stay. Choose another *Year*: the address changes and *‹ Back* returns.
4. Open **Procurement Priority**, click the bubble, then *Planned dates*. Open **Duration by procedure type** and click another type: the averages are written as the original's, `141,0`.
5. Open **Activity report**, choose *Custom* and the dates 0001-01-01 to 9999-12-31. Result to expect: the page answers at once and the summary has at most 120 bars, under *Entries per 84 years*. Press *Present*, move with the arrows, press Esc.
6. As an editor press **Highlights**, add a note, change it with *Edit*. Choose a viewer: no form. As an administrator delete it.

## After the course

1. Open the real data folder (**Reopen folder** or **Choose a folder…**) and look at the menubar: your organisation's name, the number of open todos, and no **⚠ problems** (if there are, the list names the file; see Module 1).
2. In **Who am I?** choose yourself. Read the Dashboard and one report.
3. Make one real change that you can undo by hand (a todo in a journal, marked done) and check in the folder that one file changed.

Questions the course does not answer are in the [User Manual](User%20Manual.md); what is different from ContractMgr is in [Differences from ContractMgr](Differences%20from%20ContractMgr.md).
