# Tasks

The tasks of TABS (`../TABS`) inside ContractMgr2, since 1.12.0. A task has a title, notes, a list, a status, a priority, an assignee, start and due dates, a repetition, tags, a checklist, reminders and links.

## On and off

A data folder keeps tasks when it has `tasks/tasks.toml` or a file in `tasks/items/`. An administrator turns them on with **Settings → Keep tasks in this folder**. They can also be in [a folder of their own](#a-folder-of-their-own). Without either nothing changes: the menu has **Todos**, and the addresses of the tasks say *Not Found* (INT-0003). Todos already written stay in the journals until [they are moved](#in-place-of-todos).

## The pages

**Tasks** in the menu opens **Today**. A second row has **Today**, **Upcoming**, **Tasks**, **Board**, **Calendar** and **Lists**. The number beside *Tasks* is what is overdue or due today for the person chosen in *Who am I?*.

- **Today, Upcoming, Overdue** (`#/overdue`) show your tasks and those of nobody; **Show everyone's** shows all.
- **Add a task** in one line: `Call the supplier !high #legal ^work @CSA due:tomorrow 14:00`. What can't be understood stays in the title and is said.
- **Tasks** has search, filters, sorting and groups, all kept in the address. **Done** holds what was completed.
- **Board** has a column per status; **Calendar** shows the month or the week. Drag a task, or use its arrows.
- A task that **repeats** moves to its next date when ticked; **Undo** takes it back.
- A task's **links** name records as `contract:1`, `tender:2`, `supplier:1`, `scope:3`, `person:2` or `task:4`; in the notes, `[[contract:12/DGA/2025|the Adobe contract]]`. They open the record.
- `#/tasks/new?title=…&link=contract:1` opens a new task already filled in; `#/tasks?link=contract:1` lists those about that record.

## In place of todos

Since 1.14.0, where tasks are on, what is to be done about a contract or a tender is a task.

- **On the page of a contract or a tender**, under the Journal, **Tasks** lists the tasks that link to it: the open ones by due date, then the last five completed. Tick one there. **+ Task** starts one already linked; **All** lists every one of them.
- **With a journal entry**: tick **Also add a task** in the *Log* window or the entry form, and give an assignee and a due date if you want. The description is also the task's title. An assignee or a date without the tick is refused.
- **Todos written before** stay in their journals. The menu no longer has *Todos*: **Settings**, under *Tasks*, says how many are left and opens them. There an administrator has **Move todos to tasks…**: a list to tick, each todo with the task it becomes. The entry stays in the journal as a note. More in [Todos](Todos.md#where-tasks-are-on-t5).
- **Deleting** a contract, tender, supplier or scope says how many tasks link to it. They stay, and their link opens nothing.

The Activity report lists journal entries, not tasks. An entry written with a task, or moved, is there as a note.

## A folder of their own

Since 1.13.0. The tasks need not be in the data folder: they can be in another one, such as a folder your team already uses with TABS. Chrome and Edge only.

1. Open **Settings → Connect a tasks folder…** and choose the folder. If it holds no task yet, the page asks before using it.
2. The menu has **Tasks** as above. The second row says, at the right, which folder it is and who you are in it.

**People and roles are that folder's.** Tasks are assigned to its people, and its roles say who may change them. You are the person there with **the same reference** as in *Who am I?* (capitals and spaces do not count; the first by id when two have it). When nobody has it you are nobody there, with no role: you read. If that folder gives no roles at all, everyone is an administrator in it. Change its people and roles in TABS, or in its `people.toml` and `settings.toml`: the pages *People* and *Settings* here are those of the contracts.

**Links** to contracts, tenders, suppliers and scopes open the records of the data folder. A person is shown by reference, without a link.

**The browser remembers the folder** for this data folder. Each person connects it on their own computer, whatever their role: nothing about it is written in either folder. When the browser has forgotten the permission, the pages of tasks show **Reconnect the tasks folder**. **Settings → Disconnect** forgets it and changes no file.

**Each folder fails on its own.** If the tasks folder is moved or its drive is off, the contracts go on working and the message says which folder it is; and the reverse. Its problems are listed apart, under its name, in *Problems*.

| Case | What happens |
|---|---|
| The data folder also has `tasks/` | its own tasks are used; the connected folder is kept but not read, and Settings says so |
| You choose the data folder itself | its tasks are kept in it, as with *Keep tasks in this folder* (administrator) |
| You choose `contracts/`, `tenders/`, `images/` or `tasks/` of the data folder | refused |
| You have different roles in the two folders | each applies to its own pages |

The demonstration has it at `index.html?demo&tasks=apart`.

## Who may do what

Viewers read. Editors add, change and complete. Administrators also delete, and change what a list is.

A person who is assigned to a task, or linked by one, cannot be deleted (INT-0006). This looks at the tasks of the same folder only.

## Files

`tasks/tasks.toml` (the lists), `tasks/items/<id>.toml` (one per task), `tasks/calendar.ics`, and `tasks/journal/<id>.toml` where TABS keeps the history of a task (this application leaves those as they are for now): see [Data Format](Data%20Format.md). TABS opens the same folder.

## Not yet

Nothing planned: alerts came in 1.15.0, see [Alerts](Alerts.md).

## How it is built

The files are copies of TABS's (`npm run tabs-copy`), see [Architecture](Architecture.md#the-tasks-of-tabs-t1). The demonstration's tasks are in `example-tasks/`; `index.html?demo&tasks=off` is the demonstration without them (INT-0005). The folder of their own is INT-0007 to INT-0009, in [Architecture](Architecture.md#a-folder-of-its-own-for-the-tasks-t4); the place of todos INT-0010 to INT-0013, in [Architecture](Architecture.md#tasks-in-place-of-todos-t5).
