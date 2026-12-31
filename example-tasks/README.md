# The tasks of the example

The example folder (`example/`) is the conversion of the original's data and has no tasks (STO-0018). This folder holds
the tasks that go with it: put together, the two are one data folder with contracts and tasks (INT-0001).

- `tasks/tasks.toml`: four lists and what the folder says about reminders.
- `tasks/items/`: ten tasks that use every field, every status, priority and unit of repetition, and link to the people
  and contracts of `example/`.

- `tasks/journal/1.toml`: the history of a task, with every field; no page shows it yet.

They are the tasks of TABS's own example, unchanged (`tests/tasks-format.test.js` reads both). The tests read them from
here (`tests/example.js`, `withTasks`); the demonstration does not show them yet (milestone T3 of [PLAN.md](../PLAN.md)).
