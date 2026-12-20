# Tenders

How a tender is kept and changed. Adapted from the original's `Tenders.md`; the rules and messages are the original's (`tenders/services.py`, `tenders/forms.py`, the parts of `tenders/views.py` that decide what is saved, and the pure `workflow.py` and `replanning.py` ported in M3a), the storage is one file per tender ([Data Format](Data%20Format.md#tendersidtoml)). The pages are described at the end; editing the plan on the Gantt comes with M7.

Everything is in `app/js/services/tenders.js`; the journal parts shared with contracts are in `services/journal.js`. Editors and administrators create, edit, move through the workflow, replan, archive and write the journal; only administrators delete a tender or a journal entry and correct a change of state.

## The record and its phases (TND-0001, TND-0004, TND-0009)

`tenders/<id>.toml` holds the tender, its nine phases (`go`, `start`, `reqs`, `ismn`, `prep`, `tramit`, `contr`, `done`, `handover`, each with a due and a real day), its journal and its changes of state. A tender always has the nine phases; only those with a day are written.

`save_tender(repo, actor, id, fields)` cleans the values as the original's form: lengths, a base price in euros, a scope without sub-scopes, a type, focal points and lots that exist, and `due_<phase>` / `real_<phase>` days. The state is chosen when the tender is created; afterwards it changes only through the workflow, and an edit ignores it. The form holds the nine phases, so a phase left empty in an edit is emptied.

## Lots (TND-0013)

Lots are symmetrical: a pair is stored in the file of either tender and holds for both. When a tender is saved, the pairs it lists that the other tender does not already store are written in its file. A pair the form no longer lists is removed from whichever file holds it: the tender is written first, then each other tender that held a removed pair.

## The workflow (TND-0003, TND-0005, TND-0006)

`change_state(repo, actor, id, state)` moves the tender only along the transitions of the requirement. A refusal says what is allowed ("A tender in Lead can't go to Sucesso. Allowed: Go, Cancelado.", or "none (it is closed)") and writes nothing. Leaving a state sets the real day of its phase to today, in the organisation's time zone, when it is empty; `tdc` and `base` both close the `done` phase. Each change is recorded as `[[events]]`: moment, the reference of the person of "Who am I?", from, to, and the text `Lead → Go`. Archiving and restoring (`set_archived`) write a line without states (TND-0019), and an administrator corrects any line with `update_event`.

## Replanning (TND-0007)

`replan` sets the due day of each phase the procedure type gives an offset for to the real Go day plus that offset. It is refused, changing nothing, when there is no type, the type has no offsets, the Go phase has no real day, or a due day would fall after the year 9999 (where the original fails).

## The plan edited on the Gantt (TND-0018)

`plan_preview(model, id, mode, phase, end, base)` lists what moving the end of a planned bar would change: index, phase, old and new due day, and the change in days. `apply_plan` replaces those due days, all or none. `mode` is `push` (the end of the bar and every later due day move by the same number of days) or `squeeze` (the start of the bar stays, and it and every later bar are scaled in proportion to the new end, at least a day each, the last exactly on it); real days never change. `base` is `plan_base` of the tender as the page read it: if the due days changed meanwhile, the change is refused.

## Delete (TND-0009)

Only an administrator deletes a tender, and not one a contract comes from: the refusal names the contracts. The folder is read again first and the delete is decided on what it finds (STO-0030). Another contract or tender file that is not fully known (not understood, read with a part left out, or in use for a moment) refuses it too, as it may come from it, share entries or hold it as a lot (STO-0022); so does its own file when it was read with a part left out, as an entry it shares with other tenders may be what was left out (TND-0024). The tender leaves its lots and the entries it shared, which stay with the other tenders. A shared entry stored in its file moves to the file of the first of its other tenders that is in the folder, as it is now: if that file already holds a copy (a retry after the removal failed, or a copy a synchronisation client left), the copy is replaced, so a change made to the entry in between is kept. A second copy the model ignores does not move. The other tenders of the entry whose file is not in the folder (not arrived yet) stay in `also`, as the reader keeps them: the entry shows on such a tender when its file arrives; when none of its other tenders is there, the entry goes with the tender (TND-0023). The files that change are written first and the tender's file is removed last.

Saving a tender keeps a link to a record that can't be checked for now (STO-0023): its scope, procedure type and focal points while `scopes.toml`, `tender-types.toml` or `people.toml` is not fully known, and its lots while their file is not. The form can't offer them, so sending none keeps them and sending them back is accepted; any other id is refused as before, as in [Contracts](Contracts.md#delete-ctr-0006).

## Journal (TND-0013, TND-0014)

As for contracts ([Contracts](Contracts.md#journal-ctr-0017-ctr-0018-ctr-0021-jtd-0001-to-jtd-0004)), with one difference: an entry may belong to several tenders. It is stored once, in the file of the tender it was written in, with the others in `also`.

- `add_journal_entry(..., {common})`: for a tender with lots, `common` puts the entry in the journals of all of them. `common_default(tender)` says whether the box starts ticked: until the contract phase. A lot is known from the files that hold the pair, so an entry common to all the lots waits while a tender file is not understood, has a list of lots that was not understood, or is in use for a moment: the refusal names the files, as for a delete (TND-0025). An entry for the tender alone is written; the page should send `common` only for a tender with lots.
- Changing, completing, giving notes to or deleting a shared entry from any of its tenders writes the file that holds it, so it changes for all of them. An entry is reached only through one of its own tenders.
- `journal_rows(model, id, today)` lists the entries, shared ones included, with `shared`: the other tenders of each.

The journal pages of a tender are those of contracts (`app/js/ui/pages/journal.js`, M6c), chosen by the route's prefix: *Common to all the lots* is offered on a new entry of a tender with lots, and the entry form of a shared entry says it is in several journals. The tender's page includes the journal block with `CM.parts.journal.section(ctx, 'tender', tender, rows)` and merges `CM.parts.journal.forms` and `.actions` into its own.

## The pages (M6c)

`app/js/ui/pages/tenders.js` draws the original's `list.html`, `detail.html`/`_detail.html` and `form.html`, on the pattern of [Architecture](Architecture.md#how-a-page-is-built).

- **List** (TND-0008): `filtersOf` cleans the address as `_filtered`: the group (*open* by default; an unknown one is *open*; archived wins over closed), a state of the workflow, the words of the search (identifier, reference, short name, description, scope), a scope with its sub-scopes and a procedure type, by id; an id that is no record filters nothing. The rows are ordered by `list-orders.js` (completion due first, none last, then the newest id); the count and the base price total are those of the whole filtered list; 50 a page.
- **Detail**: the state's description; for editors the workflow box: a choice of `workflow.next_states` (each with its description as hover text) and **Change**, which calls `change_state` and shows the tender's page with "'<title>' is now <state>." (TND-0027); a closed tender says so. **Replan due dates** asks first and calls `replan` in place. The facts, the focal points by reference (TND-0021), the lots of the pairs stored in either file (`model.refs.lots`, TND-0026) and the contracts that come from the tender, in the orders of the models; the journal block (`CM.parts.journal.section`, its forms and actions merged into the page's); the Gantt of `tender-gantt.build(phases, today, can.edit)` and the phases' due and real dates.
- **Form**: TenderForm's fields in its order, the state only when creating (*Lead* first), then the nine phases' due and real dates in the same form; the lots open as `model.refs.lots` gives them, so a pair stored by the other tender is sent back and `save_tender` keeps it in that file. A refusal is drawn under its field, a phase's date too.
- **Archive / Restore** act in place (`stay`, UI-0016); **Delete** (administrators) goes back to the list as it was left; a refusal links to the contracts that come from the tender.

The Gantt is drawn read-only: *Edit plan*, *Push* and *Squeeze*, the handles and the review that `plan_preview` and `apply_plan` serve arrive with M7. The *Forecast* box works already: it is CSS (`.gw:has(.gw-forecast-toggle:checked)`).

