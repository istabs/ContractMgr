# Todos

A todo is a journal entry of a contract or a tender with the kind `todo` (JTD-0001). Adapted from the original's `Todos.md`. The page and the number in the menubar are M6c's (below).

This holds in a folder without [tasks](Tasks.md). Where tasks are on they take the place of todos: see [Where tasks are on](#where-tasks-are-on-t5).

## Model

An entry is a note unless *This is a todo* is ticked. A todo may have an owner (a key person of the folder) and a due day, both optional; a note has neither, and an owner or a due day without the tick is refused (JTD-0002). Switching a todo back to a note forgets its owner, due day and completion (JTD-0003). Completing a todo records when it was first done; completing it again, or reopening an open one, changes nothing (JTD-0004). A note can't be completed.

Its status is *done* when completed, *overdue* when open and due before today, *open* otherwise (JTD-0005). "Today" is the day in the organisation's time zone (STO-0016).

When the owner is deleted, the todo stays, without an owner (the original's `SET NULL`).

## Layers

| Where | What |
|---|---|
| `domain/todos.js` (M3a) | status, the fields a journal row shows, the order of the list (`todos/sorting.py`) |
| `services/journal.js` | the entry form with its todo fields, ticking and unticking, shared by both journals |
| `services/contracts.js`, `services/tenders.js` | creating, changing, completing and deleting a todo, as any entry |
| `services/todo-tasks.js` (T5) | where tasks are on: `plan` (each todo as the task it becomes), `move`, `add_entry` (an entry with its task), `tasksOf` (the tasks that link to a record) |
| `services/todos.js` | reading only: `todo_rows(model, today, show)` lists every todo of both journals, filtered by `open` (overdue ones included), `overdue`, `done` or `all` (TOD-0009), in the original's order: the contracts' todos, then the tenders', each in the entries' default order (newest day, description in the database's collation, newest id; M8a), which decides the ties of the list's sorts; `counts(model, today)` gives open and overdue (TOD-0013) |

A todo common to the lots of a tender is one entry, so it is listed once, for the first of its tenders by id, as the original lists it for the tender with the smallest key.

## The page and the menubar (M6c)

`app/js/ui/pages/todos.js` draws `todos/list.html`: the filter `show` (open, overdue, done, all; anything else is open), the sort of the headers (`domain/todos.js` `COLUMNS` through `ui/table.js`; default due date, none last), and for editors **Done** / **Reopen** (a form `todo-done` naming the record's kind, id and the entry, sent to `complete_journal_todo` of the contract's or tender's service, TOD-0005) and **Edit** (the entry form of the journal, TOD-0006). The number beside **Todos** in the menubar is `services/todos.counts(model, today)[0]`, open ones with the overdue ones (TOD-0011), drawn by `main.js` `paintBar` after every action that succeeds and after a refresh of the folder.

## Where tasks are on (T5)

| In a folder without tasks | Where tasks are on |
|---|---|
| **Todos** in the menubar, with the open ones | **Tasks**, with what is overdue or due today for you |
| The *Todos* card of the Dashboard | the *Tasks* card |
| *This is a todo*, Owner and Due on a new entry | *Also add a task*, Assignee and Due (INT-0011) |
| `#/todos` | the same page, opened from *Settings*: the todos still in the journals, a link to the tasks and, for an administrator, **Move todos to tasks…** (INT-0010) |

A todo already written stays one until it is moved: its journal still has its box, it is edited with its owner and due date, and it is in `#/todos` with *Done* and *Edit*. A note can't be made a todo there (JTD-0002).

**Moving** (`#/todos/move`) lists every todo with the task it becomes, to be ticked one by one. It needs an administrator of the data folder who may also edit tasks. There is no Undo.

| The todo | The task |
|---|---|
| description | title, cut at 300 characters (the notes then have it whole). Links in it are written as words, as a title shows no links; the description as it was then goes to the notes |
| owner | assignee. In a tasks folder of its own, the person there with the same reference; nobody when there is none: the page says so and the notes say *Owner:* and the reference |
| due day, completion | due day; *Done* with its moment, or *To do* |
| the contract, or every tender it is common to | links |
| when it was written, and its author | when it was created, and by whom |

The journal entry stays with its date, author, description and notes, as a note (JTD-0003).

The task is written first, then the entry. If only the first is written, the todo is still listed, marked *Already a task*; moving it again finishes it and gives no second task, because the task's id is made of the entry's (`todo-c-…` for a contract, `todo-t-…` for a tender). When that task was changed or archived meanwhile, the page says in what it differs, and the todo is not ticked: moving it keeps the task as it is. A todo whose task changed after the page was drawn is not moved until it is looked at again. The move stops at the first todo that fails and says what was moved, what was not and why.
