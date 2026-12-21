# Training

The course is written in M10, when the application is complete. Its modules follow the roles, which in ContractMgr2 decide what is shown and are not access control.

| Module for | Will teach |
|---|---|
| Reader (viewer) | finding scopes, contracts and tenders; reading the dashboard and reports |
| Editor | creating and changing contracts, tenders, journal entries and todos; budgeting; a tender's plan |
| Administrator | managing the scope tree, people, deletions and the data folder |

## Module 0: check that the computer can do it

1. Open `index.html` in Chrome or Edge.
2. Press **Choose a folder…**, pick an empty folder and allow the browser to view and edit it.
3. Result to expect: the menubar (Dashboard, Contracts, Tenders, Todos, Settings) and no message about problems.
4. Open **Settings**, type the name of your organisation and press **Save**: a toast says *Saved the settings.*, the name appears in the menubar and `settings.toml` appears in the folder.
5. To practise without a folder, open `index.html?demo` (the demonstration: nothing is saved).

## Module 1: who am I, roles and problems

1. In **Who am I?** at the top right choose yourself; your role shows beside your name. In a new folder everyone is an administrator until roles are given.
2. In **Settings → Roles** an administrator gives each person a role; at least one must stay an administrator.
3. If the menubar shows **⚠ problems**, open it: each line names the file and what is wrong; fix the file and come back to the window.
4. If the menubar says **roles unknown**, `settings.toml` has a problem: the problems list names it. Everyone reads; a person whose role it does not give changes nothing until it is fixed.
5. If a red message says the data folder is **no longer there**, reconnect the drive or put the folder back, or press **Choose the folder again…**. Nothing is lost: the page keeps what it read and saves nothing meanwhile.

## Module 2: suppliers, the model of every list (editor, administrator)

Practise in the demonstration (`index.html?demo`), choosing an administrator in **Who am I?**.

1. Open **Settings → Suppliers** and click the small ▾ beside **Contracts**, then the header **Name**. Result to expect: after ▾ the supplier with most contracts first; after Name the names A to Z, with ▲1 on Name and ▼2 on Contracts (the first click is kept as the second criterion); the address ends in `?sort=name%2C-contracts`.
2. Click a supplier's name. Result to expect: its page with the chart of monthly prices and the contracts it won by year, newest first. Press **‹ Back**: the list comes back with the same sort.
3. Press **New supplier**, type the name of an existing supplier in capitals and press **Save**. Result to expect: the form comes back with *There is already a supplier called '…'.* under the name. Type a new name and save: a toast *Saved '…'.* and the list as you left it.
4. Press **Delete** in the row of the supplier you added and accept. Result to expect: *Deleted '…'.* Open the Edit page of a supplier with contracts and press **Delete**: the refusal names its contracts as links.
5. Choose a viewer in **Who am I?**. Result to expect: no New, Edit or Delete; the New supplier address shows *403 Forbidden*.

## Module 3: contracts (editor, administrator)

Practise in the demonstration (`index.html?demo`), choosing an administrator in **Who am I?**.

1. Open **Contracts**, type a supplier's name in the search box, choose *All* in *State* and press **Filter**. Result to expect: only that supplier's contracts, the count and total above the table, the choices in the address. Click the header **Value**: the sort stays.
2. Switch **Open as** to *Side panel* and click a number. Result to expect: the contract opens beside the list. Press **Archive** in the panel: the panel stays, shows *archived* and the button becomes **Restore**; restore it.
3. Press **New contract**. Result to expect: the number is already filled with ctr-YYYY-xxx. Type `-5` as the value and an end date before the start, then **Save**: the form comes back with what you typed and a message under each field. Correct and save: *Saved '…'.* and the new contract's page.
4. On that page tick a todo of the journal, if it has one: it turns to done and the journal stays open. Press **Edit**, write a real number and save: the contract is now *active*.
5. Press **Delete** and accept. Result to expect: *Deleted '…'.* and the list. Choose a viewer: no Edit, Archive or Delete, and the New contract address shows *403 Forbidden*.

## Module 4: the journal, notes and todos (editor, administrator)

Practise in the demonstration (`index.html?demo`), choosing an administrator in **Who am I?**.

1. Open a contract and press **+** on *Journal* without opening it. Result to expect: a window dated today, the cursor in Description and you as the author. Type a description, tick **This is a todo**, choose an owner and a due date in the past, then press **Enter**. Result to expect: the window closes, *Journal entry added.*, the journal open with the new line first, marked *overdue*, and the number beside **Todos** in the menubar one higher.
2. Press **+** again, leave the description empty and press **Save**: the window stays with the reason. Press **Esc**: nothing is saved.
3. Click **Notes** on a line. Write a heading (press **H2**), a list, a bold word; under **Link to…** choose *Contract*, type part of a number and click a result. Take a screenshot and paste it into the editor. Press **Save**. Result to expect: *Notes saved.*, the line's *Notes* fold-out with the formatting, the link to the contract and the picture; the data folder has a new file in `images/`.
4. Open **Todos**. Result to expect: your todo under *Open* and *Overdue*, about the contract (a link). Press **Done**: it leaves the list and the number in the menubar goes down; *Done* shows it with **Reopen**.
5. Archive and restore the contract, then press **Edit** on the *Archived* line of its journal, change the time and save. Press **Delete** on a line and accept. Result to expect: *Change of state saved.*, *Journal entry deleted.* Choose an editor: no Delete and no Edit on the changes of state; choose a viewer: no +, the boxes greyed and the Notes address shows *403 Forbidden*.

## Module 5: tenders (editor, administrator)

Practise in the demonstration (`index.html?demo`), choosing an administrator in **Who am I?**.

1. Open **Tenders**. Result to expect: the open tenders, the earliest completion due first, with their count and the total of their base prices. Choose *All* in the group list, a type in *Any type* and press **Filter**: the list narrows and the choices are in the address. Click the header **State**: the tenders in workflow order.
2. Press **New tender**, give an identifier, a short name, a scope and, as base price, `abc`; in **Workflow** give a due date to *Go*. Press **Save**. Result to expect: the form comes back with what you typed and a message under the base price. Write `10.000,50`, choose another tender under **Lots of the same procedure** and save: *Saved '…'.* and the new tender's page, *Lead*, with that tender under *Lots*; open the lot: it lists the new tender too.
3. In the workflow box choose **Go** and press **Change**. Result to expect: *'…' is now Go.*, the badge *Go*, the journal line *Lead → Go* with your name. Press **Edit**, give a real date to *Go* and save: the **Workflow** chart appears. Hover a row: its dates and durations.
4. Press **Replan due dates** (M7) and accept. Result to expect: without a procedure type a red message says to choose one first; give the tender the type *cPub* (Edit) and replan again: the due dates follow the real Go date.
5. Press **Archive**, then **Restore**: the page stays, the badge and the button change, and the journal has both lines. Open a tender that a contract comes from and press **Delete**: the refusal links to the contract. Delete the new tender: *Deleted '…'.* and the list. Choose a viewer: no workflow box, Edit, Archive or Delete, and the New tender address shows *403 Forbidden*.

## Module 6: budgeting a contract (editor, administrator)

Practise in the demonstration (`index.html?demo`), choosing an editor in **Who am I?**.

1. Open a contract with a value and start and end dates in different years, and find **Budgeting** at the end. Result to expect: a row for every year of the term. Type a forecast in the first year and press **Save budget**. Result to expect: *Saved the budget.*, the page stays where it was, the next year has the value less the other years, and *Missing to the value* shows 0,00 € for the forecast.
2. Type in the first year a forecast larger than the value and save. Result to expect: a red message at the top of the area says the next year would need a negative forecast; nothing changed.
3. Press **Monthly**. Result to expect: a question, because the years have a forecast; *Cancel* changes nothing; press it again and *OK*: *Spread the value over N years as forecast.*, **Monthly** highlighted, the plan and the real untouched. Open the contract in the side panel: the same, and saving there keeps the panel open.
4. In the last row of *Quarters, months and effort* type `2026-q2` and a plan, and press **Save periods**. Result to expect: *Saved the periods.* and the row `2026-Q2`. Add `2026-M4-e`, then press **Delete** on `2026-Q2`; try `2026-Q5`: refused, nothing saved.
5. Choose a viewer. Result to expect: the amounts as text, the mode as a line, no boxes or buttons.

## Module 7: editing a tender's plan (editor, administrator)

Practise in the demonstration (`index.html?demo`), choosing an editor in **Who am I?**.

1. Open the tender *DGA-2026-001* and press **Replan due dates**, then *OK*. Result to expect: *Replanned: 9 due dates set.*, the page stays and every phase of the chart has its planned bar.
2. Press **Edit plan** above the chart. Result to expect: **Push** chosen, **Squeeze**, the hint, a handle at the end of each bar that can still change (not *Início*, already done) and the button reads **Done**. Drag the end of *Requisitos* a week to the right. Result to expect: while dragging, a tip with the day and `(+7 d)` and the bars after it moving along; when you let go, the window *You are updating base plan.*. Press **Cancel**: the bars go back and nothing is saved.
3. Drag it again and press **Apply**. Result to expect: *Due dates replaced: 7 changed.*; under *Due and real dates* the due dates from *Requisitos* on are a week later, the real dates as they were.
4. Press **Edit plan**, then **Squeeze**, click the *Requisitos* bar (*Selected: Requisitos. Now drag the end of the plan.*) and drag the end of the plan two weeks to the left; **Apply**. Result to expect: *Início* unchanged, the plan ends on the day chosen, every bar in whole days and in order. Drag the end of the plan to just after *Início*: the hint turns red, *The plan can't end so early: …*, and nothing is asked.
5. Click a handle and press the right arrow, Shift + right arrow, the left arrow, then Enter. Result to expect: the tip says `(+7 d)` and the window asks; press Escape. Choose a viewer: the chart has no **Edit plan** and no handles.

## Module 8: the dashboard and the reports (everyone)

Practise in the demonstration (`index.html?demo`).

1. Open **Dashboard**. Result to expect: *as of 2026-12-10 (w50)*, five cards (*2 in force · 2 active tenders*, *4.500,00 € in 2027*, *1 open · 0 overdue*), the funnel with 2 in *Tramitação*, one contract ending without continuity.
2. Click **Contracts Gantt**. Click the scope *Adobe*, then press *Expand*. Choose *Side panel* and click the bar of *12/DGA/2025*. Result to expect: the contract opens beside the chart, which marks it. Press **Archive** in the panel, then **Restore**: the chart stays where it was scrolled and the panel open; switch to another window and back: the same. *Page* again replaces the chart.
3. Open **Budget**, choose *View: Month*, untick a scope, type *adobe* in the search. Result to expect: the chart and totals follow; *Include all* brings the scope back. Switch to another window and back: the search and the scopes stay. Choose another *Year*: the address changes and *‹ Back* returns.
4. Open **Procurement Priority**, click the bubble, then *Planned dates*. Open **Duration by procedure type** and click another type: the averages are written as the original's, `141,0`.
5. Open **Activity report**, choose *Custom* and the dates 0001-01-01 to 9999-12-31. Result to expect: the page answers at once and the summary has at most 120 bars, under *Entries per 84 years*. Press *Present*, move with the arrows, press Esc.
6. As an editor press **Highlights**, add a note, change it with *Edit*. Choose a viewer: no form. As an administrator delete it.
