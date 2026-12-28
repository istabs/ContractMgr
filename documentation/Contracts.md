# Contracts

How a contract is kept and changed. Adapted from the original's `Contracts.md`; the rules and messages are the original's (`contracts/services.py`, `contracts/forms.py` and the parts of `contracts/views.py` that decide what is saved), the storage is one file per contract ([Data Format](Data%20Format.md#contractsidtoml)). The pages came with M6b, M6c and M7.

## The record

`contracts/<id>.toml` holds the contract with everything that belongs only to it: its charges by period, its journal and its changes of state. Scope, supplier, manager and tender are ids; the reverse relations (the contracts of a scope, a supplier, a person, a tender, and the contracts that inherit from one) are derived when the folder is read. Almost every change writes this one file.

Everything is in `app/js/services/contracts.js`, with the original's function names; the journal parts shared with tenders are in `services/journal.js`. Each change checks the role of the person acting first (STO-0007): editors and administrators create, edit, archive, budget and write the journal; only administrators delete a contract or a journal entry and correct a change of state.

## The pages (CTR-0031 to CTR-0033)

`app/js/ui/pages/contracts.js` draws the list, the page and the form from the original's templates and calls the functions below; it never writes. The list keeps its choices in the address (CTR-0033); the form suggests the next number (`suggest_number`) and the refusals come back under their fields. Archive, Restore, Delete, the todo box and the Delete of a journal line are the services' functions (`archive_contract`, `restore_contract`, `delete_contract`, the journal's).

## Create and edit (CTR-0004)

`save_contract(repo, actor, id, fields)` takes the values as typed and cleans them as the original's form: text without blanks at the ends and within the lengths of the file, days `YYYY-MM-DD` (as Python's `strptime` reads them: `2026-1-5` too), the value as euros (`1.250,50 €`, not negative, at most two decimals and twelve digits), a scope without sub-scopes, a supplier, a manager, a tender and inherited contracts that exist (not itself), and each end not before its start. A refusal is a `FormError` with Django's message for each field. An edit keeps what the form does not hold: charges, journal, changes of state, the forecast distribution and the moment of creation. The Archived box of the form changes the flag without a line in the journal, as in the original.

## The number (CTR-0001, CTR-0002, CTR-0010)

A contract starts with a fictitious number `ctr-YYYY-xxx`: YYYY is the year of its contract date, else today's; xxx its sequence in that year, at least three digits. A contract is *planned* while its number is generated (or empty), *active* once it has its real one, *archived* when archived; the state is derived, never stored.

- The counters are `[counters]` of `settings.toml`, the last sequence given in each year. They only grow, so a number is never given twice, even after the contract was renumbered or deleted.
- A counter can still be behind the contracts: a contract renumbered by hand to the next number (edits move no counter, as in the original), or a `settings.toml` missing or older than the contracts after a synchronisation. The next number therefore skips every sequence of its year that a contract has, in any case, with blanks, with leading zeros or in another script's digits (`Ctr-2026-002 `, `ctr-2026-0002`, `ctr-2026-٠٠٢`), and the counter ends at the number given. The original's database refuses a repeat (`uniq_generated_number`); here it is never made.
- `suggest_number(model, year)` gives the next number without using it up, skipping the same ones.
- When a contract is created, `settle_number` decides its number: none (or blanks) gets the next of its year; a generated number another contract already has, in any case, gets the next free one of *its* year, never that one again; a free generated number is kept and moves the counter past it, never back; a real number is kept and uses nothing up.
- Creating a contract with a generated number writes `settings.toml` first and the contract second. If the second write fails, the number stays used up and the error says which file was saved.
- On edit the number is required, and a generated number of another contract is refused. Real numbers may repeat.
- Digits of any script count, as Python's `\d` reads them (`ctr-٢٠٢٦-٠٠٧` is the seventh of 2026). A sequence past 2147483647, the largest counter, is refused, where the original fails.

## Archive and the changes of state (CTR-0005, CTR-0028)

`set_archived` writes a line in the journal (`[[events]]`) with the moment, the person of "Who am I?" (their reference, empty with nobody chosen), the state before and after (`active`, `planned` or `archived`) and the text `Archived` or `Restored`. Archiving twice writes nothing. An administrator corrects such a line with `update_event`: day, time (empty keeps the time it had), author and text; the states never change. Moments are kept in UTC and shown in the organisation's time zone (STO-0016).

## Delete (CTR-0006)

Only an administrator deletes a contract. The folder is read again first and the delete is decided on what it finds, so a contract that arrived meanwhile and inherits from it loses that link too (STO-0030). It waits while another contract file is not fully known (not understood, read with a part left out, or in use by another program for a moment), as it may inherit from it; the refusal names the files and says to fix them or to try again (STO-0022). Its own file may have a problem: nothing in a contract file belongs to another record (the links to it are stored by the contracts that inherit), so what was left out of it goes with it. The contracts that inherit from it lose that link: they are written first, then the contract's file is removed, so a failure leaves the contract in place.

Saving a contract keeps a link to a record that can't be checked for now (STO-0023): its supplier while `suppliers.toml` is not fully known, its manager while `people.toml` is not, its scope while `scopes.toml` is not, its tender or an inherited contract while that record's file is not. The form can't offer the record, so sending none keeps the link and sending it back is accepted; any other id is refused as before. A record file read with a part left out still holds its record, which the form offers and checks as usual; a list file read in part may have left out the very entry, so a record it does not show can't be checked. The author and the owner of a journal entry are kept the same way while `people.toml` is not fully known (the owner while the entry stays a todo); a new entry has nothing stored, so an author or an owner that can't be checked is refused.

## Budgeting (CTR-0014 to CTR-0016)

The arithmetic is the port of the original's (`domain/budgeting.js`, M3b); the services apply it and save the contract.

- `set_budget(repo, actor, id, values)`: the table of the years. `values` holds `forecast-2026`, `plan-2026`, `real-2026` as typed. Only amounts that differ from the stored ones change, in order of year and then field, and all of them or none. For the forecast and the plan, what is missing to reach the value goes to the next year of the term; if the other years already pass the value, nothing changes.
- `set_periods(repo, actor, id, values)`: quarters, months and effort periods (`2026-Q2`, `2026-M04`, `-e`). Deletions, changes (`p:<key>:<field>`) and one new period (`new_key`, `new_forecast`...) are applied together or not at all. A key written another way (`2026-m4-E`) is the same period and is stored in its canonical form.
- `distribute_forecast(repo, actor, id, mode)`: spreads the value over the years of the term (`9x5`, `24x7`, `monthly`, `annual`) and keeps the mode; `manual` only records it.

Each returns the original's notice ("Saved the budget.", "Nothing changed.", "Spread the value over 2 years as forecast."); a refusal is a `BudgetError` with the original's message, prefixed by the year and field (`2027 real: Write the value like 1.250,50.`).

### The budgeting area (CTR-0034, M7)

The page of a contract and its side panel draw the original's `_budget.html`. For editors and administrators it has three forms, each an action of the page that calls one function above and draws the area again where it stands:

- **the distribution**: a button per mode, the chosen one pressed; when a year of the table has a forecast, the form asks "Replace the forecast the years already have?" first (cancelling sends nothing), for every button, Manual included, as the original's `onsubmit`;
- **the years**: a box per amount, holding the stored amount as the original writes it (`1234,50`: a decimal comma, no thousands separator); Save budget sends every box and the service applies only those that differ, so a box left as it was is no change;
- **the periods**: a row per period with its boxes and a Delete button, and an empty row to add one; Save periods (and each Delete) sends every row, so a change typed in another row is saved with a deletion, and a period deleted and changed in the same save is deleted.

The notice is a toast; a `BudgetError` is shown at the top of the area (`<p class="msg error" role="alert">`), once, and nothing of the save is kept; the role, a file changed outside and a failed write are refused as for any action ([Architecture](Architecture.md#the-shell-m5)). Viewers, a person without a role and a folder open for reading get the amounts as text and the mode as a line.

Every step of the sequences of `tools/oracle/view_cases.py` (balancing, too much, decimals, the largest amount and over, each distribution over 13 months that cross a year and over twelve years, half cents to even, periods added, changed, deleted and refused, the role) posts what the original's page posts and gives the same message, area and charges (`tests/budget-views-vectors.test.js`).

## Journal (CTR-0017, CTR-0018, CTR-0021, JTD-0001 to JTD-0004)

An entry is `[[journal]]` of the contract: day, author, description (required, at most 300 characters, blanks collapsed), optional notes, and, for a todo, owner, due day and when it was done ([Todos](Todos.md)).

- `add_journal_entry(repo, actor, id, fields, {modal})`: the author is one of the people, or none; with none, the reference of the person of "Who am I?" signs it, as the original's user name. `modal` is the Log button: the entry is dated today whatever was sent.
- `update_journal_entry`: the notes stay unless new ones are given; a new author signs it, and choosing none keeps the name already there. Without `todo` the entry keeps its kind.
- `update_journal_notes`, `complete_journal_todo`, `delete_journal_entry` (administrators).
- `journal_rows(model, id, today)`: entries and changes of state together, newest first, each change with its time in the organisation's zone.

The pages (M6c) are `app/js/ui/pages/journal.js`: the journal block of the detail (`CM.parts.journal.section`), the Log window, the entry form, the notes page and the correction of a change of state; [Architecture](Architecture.md#the-helpers-of-every-page-appjsui).

Notes are cleaned by the sanitiser every time they are saved (JRN-0002, JRN-0006): at most 100 000 characters of HTML. A picture for the notes (`add_journal_image`) is checked by its first bytes (PNG, JPEG, GIF or WebP, never SVG; at most 2 MB, inclusive) and written as `images/<id>.<ext>` before the entry that shows it.

**Where tasks are on** (T5) the page has a **Tasks** block under the journal, with the tasks that link to the contract (INT-0012). A new entry offers *Also add a task* in place of the todo: `services/todo-tasks.js` `add_entry` writes the task, then the entry through `add_journal_entry`, and takes the task back if the entry fails (INT-0011). The question before a delete counts the tasks that link to the contract; they do not hold it back (INT-0013). See [Todos](Todos.md#where-tasks-are-on-t5).
