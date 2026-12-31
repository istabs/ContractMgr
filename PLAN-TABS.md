# The copies of TABS are behind TABS 1.5.0

Found on 2026-12-31, while the journal of WABS's activities was being built ([PLAN.md](PLAN.md#the-journal-of-wabs-activities)). It is work of its own, for a branch of its own. Nothing of it was caused by that change: the same two tests failed on `main` (`045f184`) before it.

## In short

- `npm test` has two failures, both in `tests/tabs-copies.test.js`, and only where `../TABS` is beside this project. On GitHub, where it is not, those tests are skipped and the run is green.
- **There is no defect to fix in TABS.** TABS moved on, from the version copied here (`81d6553`, 2026-12-28) to 1.5.0 (`1698e0d`, 2026-12-29), and ContractMgr2's copies did not follow. Everything below is done in ContractMgr2; `../TABS` stays read-only.
- `npm run tabs-copy` alone does not solve it: it stops at ids it does not know, and the new task code needs parts of the journal of the tasks that do not exist here.
- The application works meanwhile. What people see is under [Until it is done](#until-it-is-done).

## Failure 1: "every id that TABS and ContractMgr2 both use has the same title, is renamed or was reviewed"

`tools/tabs/uids.json` gives TABS's `STO-0052` the number `STO-0057` here. TABS has since used `STO-0057` for a requirement of its own, *A restricted folder that does not answer*. The test asks that a number given by a rename is not one TABS uses for something else, unless that one is renamed too.

**To do:** add `"STO-0057": "STO-0062"` to `renamed` in `tools/tabs/uids.json`. `STO-0062` is free in both projects, and with this line the test's condition holds (tried in memory). The requirement is about restricted folders, which are not brought over, so also add `STO-0057` to `dropped`, as `STO-0050` and `STO-0053` are.

## Failure 2: "every copy is what the tool writes (npm run tabs-copy)"

15 of the 74 copies are no longer what TABS has. They come from two changes of TABS.

### A. A fix of the reminders (independent, small)

A task all of whose reminders fall before it was created never reminded: one added a day ahead with "1 day before", for example. Now it reminds at its due moment. This is worth having soon.

| File | Lines |
|---|---|
| `app/js/domain/tasks/alerts-plan.js` | +11 −5 |
| `tests/tabs/alerts-plan.test.js` | +47 |
| `requirements/tasks.sdoc` (the statement about alerts) | part of +10 −4 |

It needs nothing else of TABS. But the tool copies everything or nothing, so it comes with B, unless B is postponed by naming in `copy.js` the version each file is taken from.

### B. The journal of a task (TABS's M11: `TSK-0016` to `TSK-0022`)

Each task has a history in a file of its own, `tasks/journal/<id>.toml`: what people wrote (`[[entries]]`) and what was changed (`[[changes]]`).

| File here | Lines | Why it can't simply be copied |
|---|---|---|
| `app/js/services/tasks.js` | +69 −31 | requires `./journal.js` (`J.acting`, `J.noteOf`, `J.leaving`, `J.movedNote`) and calls `repo.removeJournal`, which `repo.js` here does not have |
| `app/js/ui/pages/task-form.js` | +15 −25 | requires `./journal.js` of TABS (`JV.section`, `JV.mount`, `JV.forms`, `JV.actions`) |
| `app/js/ui/pages/task-views.js` | +18 −3 | gains `linkHtml` and `notesHtml`, moved from `task-form.js`; needs `domain/tasks/links.js`, already here |
| `app/js/domain/tasks/demo-dates.js` | +6 −2 | moves the dates inside a journal; harmless without one |
| `app/css/tasks.css` | +16 | uses the class `.journal`, which the journals of contracts and tenders already have here (`table.data.journal`): check that `max-width: 60rem` does not narrow them |
| `app/js/services/task-common.js` | +2 −1 | a comment |
| `example-tasks/tasks/items/1.toml`, `tests/tabs/example/tasks/items/1.toml` | +1 −1 each | the example |
| `tests/tabs/example.js`, `pages.js`, `services-tasks.test.js`, `ics.test.js` | a few | follow the above |
| `requirements/tasks.sdoc` | the rest | statements that now name `TSK-0016` and `TSK-0020` |

The test also lists the ids it does not know, in `app/js/services/tasks.js`: `TSK-0017` once and `TSK-0020` three times.

**Two name clashes to settle first.** `app/js/services/journal.js` and `app/js/ui/pages/journal.js` already exist here and are the journals of contracts and tenders. TABS's files need other names, as `services/common.js` became `task-common.js`: `services/task-journal.js` and `ui/pages/task-journal.js`, with a rule in `adapt()` of `tools/tabs/copy.js` for the `require` lines, and other names in the namespace `CM`.

**What is to be brought over:**

1. `toml-io.js`: the kind `journal` (`tasks/journal/<id>.toml`), `NOTED`, the folder in `FOLDERS`, the role `journal` of `roleOf` (known by its name, not read with the folder). `tests/tasks-format.test.js` compares the schemas with TABS's.
2. `domain/tasks/journal.js`, copied.
3. `repo.js`: `journal`, `changeJournal`, `removeJournal`, `unnoted`, and the `note` of a change given to `save`. This is the delicate part: the journal is written after the task, never makes a save fail, and what can't be written is tried again. `repo.js` here is not a copy, so it is merged by hand.
4. `model.js`: the warning about a journal without its task (`checkJournal`), without the part on restricted folders.
5. The services and the page of the journal, under their new names; the scripts in `index.html` and `sw.js`.
6. `services/todo-tasks.js`, which moves todos to tasks through `save_task`, tested again: it must not note the creation twice.
7. `uids.json`: `TSK-0016` to `TSK-0019`, `TSK-0021` and `TSK-0022` in `requirements`; `TSK-0020` (a task that goes to another folder) in `dropped`, unless its rule for a removed copy is wanted; `restated` for the sentences about restricted folders in `TSK-0016` and `TSK-0018`. The new files in `files`.
8. Documents (Tasks, Data Format, Architecture, Differences, User Manual, Training, Presentation) and the acceptance tests of the journal.

TABS's own list of what this needs is in its *Plugging into ContractMgr2*, section "The journals of the tasks".

## Suggested milestones

| | What | Branch | `/model`, effort |
|---|---|---|---|
| J1 | failure 1; format, model and repository of the journals (1 to 4) | `feat/task-journal-format` | Opus, high |
| J2 | services, page, copies and documents (5 to 8); the fix of the reminders comes with the copies | `feat/task-journal-pages` | Opus, medium |
| J3 | security review of both, by a separate agent | | Fable, high |

`npm test` is green again only at the end of J2, so J1 and J2 are best merged together.

**If the journal of the tasks is not wanted here**, the short way is to make the tool read TABS at a fixed commit (`git -C ../TABS show 81d6553:<file>`) instead of its working folder. Both failures go away, the fix of the reminders is then taken by hand, and new versions of TABS are followed only when someone changes that commit.

## Until it is done

- **A folder of tasks used by TABS 1.5.0 too** (the same `tasks/`): ContractMgr2 lists the folder `tasks/journal` among its problems, as an error ("is a folder: the application reads no folder inside tasks/ but its own, so what it holds is left out"), and goes on reading and writing the tasks.
- What is changed in ContractMgr2 is not noted in those journals.
- A task deleted in ContractMgr2 leaves its journal behind; TABS then warns of a journal without its task.
- Reminders set earlier than the creation of the task do not fire (A).

## Verification

1. `npm run tabs-copy` ends without a message, and running it again changes nothing.
2. `npm test` with `../TABS` beside the project: no failure. Without it: no failure either.
3. One folder opened by TABS 1.5.0 and by ContractMgr2 in turn: a change made in each shows in the journal in the other.
