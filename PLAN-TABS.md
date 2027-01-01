# Bringing the copies of TABS up to TABS 1.5.0

Found on 2026-12-31, while the journal of WABS's activities was being built ([PLAN.md](PLAN.md#the-journal-of-wabs-activities)). It is work of its own, for a branch of its own. Nothing of it was caused by that change: the same two tests failed on `main` (`045f184`) before it.

## In short

- TABS moved on, from the version copied here (`81d6553`, 2026-12-28) to 1.5.0 (`1698e0d`, 2026-12-29). There is no defect to fix in TABS: everything below is done in ContractMgr2, and `../TABS` stays read-only.
- `npm test` had two failures in `tests/tabs-copies.test.js`, only where `../TABS` is beside this project. **They are gone since step 0**: the copies are now compared with the commit of TABS that `tools/tabs/uids.json` declares (`at`), not with its working folder.
- What is left is to bring over the journal of a task, one step at a time ([Steps](#steps)). What is brought before the rest is named in `later` of `uids.json`; in step 5 `at` becomes `1698e0d` and `later` is emptied.
- The application works meanwhile. What people see is under [Until it is done](#until-it-is-done).

## Failure 1: "every id that TABS and ContractMgr2 both use has the same title, is renamed or was reviewed"

`tools/tabs/uids.json` gives TABS's `STO-0052` the number `STO-0057` here. TABS has since used `STO-0057` for a requirement of its own, *A restricted folder that does not answer*. The test asks that a number given by a rename is not one TABS uses for something else, unless that one is renamed too.

It does not fail while `at` is `81d6553`, which has no such requirement; it comes back with the commit of step 5.

**To do in step 5:** add `"STO-0057": "STO-0062"` to `renamed` in `tools/tabs/uids.json`. `STO-0062` is free in both projects, and with this line the test's condition holds (tried in memory). The requirement is about restricted folders, which are not brought over, so also add `STO-0057` to `dropped`, as `STO-0050` and `STO-0053` are.

## Failure 2: "every copy is what the tool writes (npm run tabs-copy)"

15 of the 74 copies are not what TABS 1.5.0 has. They come from two changes of TABS.

### A. A fix of the reminders (done in step 1)

A task all of whose reminders fall before it was created never reminded: one added a day ahead with "1 day before", for example. Now it reminds at its due moment.

| File | Lines |
|---|---|
| `app/js/domain/tasks/alerts-plan.js` | +11 −5 |
| `tests/tabs/alerts-plan.test.js` | +47 |
| `requirements/tasks.sdoc` (the statement about alerts) | part of +10 −4 |

It needed nothing else of TABS, and came first through `later`, with `tests/tabs/ics.test.js`.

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

## Steps

One step at a time, each on its branch, with `npm test` green, `npm run stamp`, requirements, tests and documents in the same commit, merged `--no-ff`. After each: report, name the next with its model and effort, and wait.

| Step | What | Done when | State |
|---|---|---|---|
| 0 | `copy.js` and its test read TABS at a declared commit, with exceptions by file or requirement | the tests are green and no copy changes | done 2026-12-31 (`cadfcc9`) |
| 1 | the fix of the reminders (A) | a task all of whose reminders fall before it was created reminds at its due moment | done 2026-12-31 (`74ee483`); WEB-ALR-010 to be walked by hand |
| 2 | format and model: the kind `journal`, `NOTED`, the folder and the role in `toml-io.js`; `domain/tasks/journal.js`; the names of the journals in the listing of `repo.js`; `checkJournal` in `model.js`; the example (1, 2, 4 and part of 3 above) | the schemas are those of TABS; a folder with journals opens without a problem | done 2026-12-31 (`feat/task-journal-format`); WEB-INT-019 to be walked by hand. TSK-0017 and TSK-0018 came with `domain/tasks/journal.js`, which names them: their effect is in steps 3 and 4 |
| 3 | repository: `journal`, `changeJournal`, `removeJournal`, `unnoted` and the `note` of `save`, merged by hand (3) | a journal that can't be written never makes a save fail, and is tried again | done 2026-12-31 (`feat/task-journal-repo`). For step 4: `forcing` of `main.js` must pass `journal`, `changeJournal` and `removeJournal` to the repository itself, as TABS's does, or a forced save would run them on its copy. For step 5: `changeJournal` and `removeJournal` have an error of code `folder`, new to `ui/errors.js` |
| Gate A | review of 2 and 3 by a separate agent, without the author's conclusions | each finding fixed or accepted by the owner | done 2027-01-01 (`fix/task-journal-gate-a`): no serious defect; six findings fixed (INT-0016, STO-0048). [Left for later steps](#left-by-gate-a) |
| 4 | services: `services/task-journal.js`, `services/tasks.js`, `todo-tasks.js`, the rules of `adapt()` (5 and 6) | a task made from a todo is noted once; a deleted task takes its journal along | |
| 5 | page: `ui/pages/task-journal.js`, form, views, route, styles, shell; `at` becomes `1698e0d`, `later` is emptied, `STO-0057` renamed (5 and 7) | `npm run tabs-copy` changes nothing; the journals of contracts and tenders look as before | |
| 6 | audit: security review, SAST and DAST, traceability of all of it | a report that says what was not run | |
| 7 | the fixes of the audit, each starting with a failing test | no high or medium finding left undecided | |
| 8 | documents, acceptance tests, version 1.17.0 (8) | one folder opened by both applications in turn: each shows in the journal what the other changed | |

| Step | Branch | Model | Effort |
|---|---|---|---|
| 0 Pin TABS | `chore/tabs-pin` | Sonnet 5.6 | medium |
| 1 Reminders | `fix/remind-all-early` | Sonnet 5.6 | medium |
| 2 Format and model | `feat/task-journal-format` | Opus 5.6 | high |
| 3 Repository | `feat/task-journal-repo` | Opus 5.6 | high |
| Gate A | | Fable 5.2 | high |
| 4 Services | `feat/task-journal-services` | Opus 5.6 | high |
| 5 Page | `feat/task-journal-pages` | Opus 5.6 | medium |
| 6 Audit | `docs/task-journal-audit` | Fable 5.2 | high |
| 7 Fixes | `fix/task-journal-audit` | Opus 5.6 | medium |
| 8 Documents and release | `docs/task-journal-release` | Sonnet 5.6 | medium |

### Left by Gate A

- **Step 4:** `TSK-0012` here is still the old one; that of `1698e0d` says that the journal is deleted with the task: bring it through `later`. `forcing()` of `main.js` passes `journal`, `changeJournal` and `removeJournal` to the repository itself. `changeJournal` also throws a plain `Error`, when the function given to it throws or returns what can't be written.
- **Step 5:** `repo.journal(id)` of a blocked file gives `blocked: true` with part of the data: the page offers no writing then. `unnoted[id].why` may be `''`. A `refresh` that writes lines that waited changes neither its result nor the model: the page needs a signal of its own. `text`, `by_name`, `edited_by_name`, `from` and `to` are any text, and `where` and `message` of a problem quote the file: all are escaped.
- **In TABS too** (for a session there): its plain `Repo` saves a journal as a file (only `workspace.js` refuses it), trusts the last reading in `removeJournal`, does not apply its rule of capitals to journals, and loses the kept reason in `_settle`.

**If the journal of the tasks is not wanted here after all**, stop: the copies stay at the commit of `at`, and the tests stay green.

## Until it is done

- **A folder of tasks used by TABS 1.5.0 too** (the same `tasks/`) opens without a problem since step 2: the journals are known by name and left as they are.
- What is changed in ContractMgr2 is not noted in those journals.
- A task deleted in ContractMgr2 leaves its journal behind; both applications then warn of a journal without its task.

## Verification

1. `npm run tabs-copy` ends without a message, and running it again changes nothing.
2. `npm test` with `../TABS` beside the project: no failure. Without it: no failure either.
3. One folder opened by TABS 1.5.0 and by ContractMgr2 in turn: a change made in each shows in the journal in the other.
