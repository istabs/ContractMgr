# Todos

A todo is a journal entry of a contract or a tender with the kind `todo` (JTD-0001). Adapted from the original's `Todos.md`. The page and the number in the menubar are M6c's (below).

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
| `services/todos.js` | reading only: `todo_rows(model, today, show)` lists every todo of both journals, filtered by `open` (overdue ones included), `overdue`, `done` or `all` (TOD-0009), in the original's order: the contracts' todos, then the tenders', each in the entries' default order (newest day, description in the database's collation, newest id; M8a), which decides the ties of the list's sorts; `counts(model, today)` gives open and overdue (TOD-0013) |

A todo common to the lots of a tender is one entry, so it is listed once, for the first of its tenders by id, as the original lists it for the tender with the smallest key.

## The page and the menubar (M6c)

`app/js/ui/pages/todos.js` draws `todos/list.html`: the filter `show` (open, overdue, done, all; anything else is open), the sort of the headers (`domain/todos.js` `COLUMNS` through `ui/table.js`; default due date, none last), and for editors **Done** / **Reopen** (a form `todo-done` naming the record's kind, id and the entry, sent to `complete_journal_todo` of the contract's or tender's service, TOD-0005) and **Edit** (the entry form of the journal, TOD-0006). The number beside **Todos** in the menubar is `services/todos.counts(model, today)[0]`, open ones with the overdue ones (TOD-0011), drawn by `main.js` `paintBar` after every action that succeeds and after a refresh of the folder.
