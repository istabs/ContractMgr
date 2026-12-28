# Tasks

The tasks of TABS (`../TABS`) inside ContractMgr2, since 1.12.0. A task has a title, notes, a list, a status, a priority, an assignee, start and due dates, a repetition, tags, a checklist, reminders and links.

## On and off

A data folder keeps tasks when it has `tasks/tasks.toml` or a file in `tasks/items/`. An administrator turns them on with **Settings → Keep tasks in this folder**. In a folder without them nothing changes: the menu has **Todos**, and the addresses of the tasks say *Not Found* (INT-0003). Todos stay in the journals either way; turning them into tasks comes in 1.14.0.

## The pages

**Tasks** in the menu opens **Today**. A second row has **Today**, **Upcoming**, **Tasks**, **Board**, **Calendar** and **Lists**. The number beside *Tasks* is what is overdue or due today for the person chosen in *Who am I?*.

- **Today, Upcoming, Overdue** (`#/overdue`) show your tasks and those of nobody; **Show everyone's** shows all.
- **Add a task** in one line: `Call the supplier !high #legal ^work @CSA due:tomorrow 14:00`. What can't be understood stays in the title and is said.
- **Tasks** has search, filters, sorting and groups, all kept in the address. **Done** holds what was completed.
- **Board** has a column per status; **Calendar** shows the month or the week. Drag a task, or use its arrows.
- A task that **repeats** moves to its next date when ticked; **Undo** takes it back.
- A task's **links** name records as `contract:1`, `tender:2`, `supplier:1`, `scope:3`, `person:2` or `task:4`; in the notes, `[[contract:12/DGA/2025|the Adobe contract]]`. They open the record.
- `#/tasks/new?title=…&link=contract:1` opens a new task already filled in; `#/tasks?link=contract:1` lists those about that record.

## Who may do what

Viewers read. Editors add, change and complete. Administrators also delete, and change what a list is.

A person who is assigned to a task, or linked by one, cannot be deleted (INT-0006).

## Files

`tasks/tasks.toml` (the lists), `tasks/items/<id>.toml` (one per task) and `tasks/calendar.ics`: see [Data Format](Data%20Format.md). TABS opens the same folder.

## Not yet

Alerts and the bell (1.15.0), a tasks folder apart from the contracts (1.13.0), and the tasks shown on a contract's or tender's page (1.14.0).

## How it is built

The files are copies of TABS's (`npm run tabs-copy`), see [Architecture](Architecture.md#the-tasks-of-tabs-t1). The demonstration's tasks are in `example-tasks/`; `index.html?demo&tasks=off` is the demonstration without them (INT-0005).
