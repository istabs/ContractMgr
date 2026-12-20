# Tenders

How a tender is kept and changed. Adapted from the original's `Tenders.md`; the rules and messages are the original's (`tenders/services.py`, `tenders/forms.py`, the parts of `tenders/views.py` that decide what is saved, and the pure `workflow.py` and `replanning.py` ported in M3a), the storage is one file per tender ([Data Format](Data%20Format.md#tendersidtoml)). The pages and the Gantt come with M6 and M7 and will be described here then.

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

Only an administrator deletes a tender, and not one a contract comes from: the refusal names the contracts, and a contract or tender file that can't be read refuses it too, as it may come from it, share entries or hold it as a lot (STO-0022). The tender leaves its lots and the entries it shared, which stay with the other tenders. A shared entry stored in its file moves, with the other tenders in `also`, to the file of the first of them, unless that file already holds it (a retry after the removal failed, or a copy a synchronisation client left); a second copy the model ignores does not move. The files that change are written first and the tender's file is removed last.

Saving a tender keeps its lots whose file can't be read for now: the form can't offer them, and they come back when the file is fixed (STO-0023).

## Journal (TND-0013, TND-0014)

As for contracts ([Contracts](Contracts.md#journal-ctr-0017-ctr-0018-ctr-0021-jtd-0001-to-jtd-0004)), with one difference: an entry may belong to several tenders. It is stored once, in the file of the tender it was written in, with the others in `also`.

- `add_journal_entry(..., {common})`: for a tender with lots, `common` puts the entry in the journals of all of them. `common_default(tender)` says whether the box starts ticked: until the contract phase.
- Changing, completing, giving notes to or deleting a shared entry from any of its tenders writes the file that holds it, so it changes for all of them. An entry is reached only through one of its own tenders.
- `journal_rows(model, id, today)` lists the entries, shared ones included, with `shared`: the other tenders of each.
