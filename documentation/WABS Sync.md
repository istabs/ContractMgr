# WABS Sync

How the real dates of a tender's phases come from the WABS instance that runs its procedure, without tying the two applications together. WABS keeps how the procedure runs, step by step; ContractMgr2 keeps the tender in the portfolio. The sync is manual: a person asks for it, sees what would change, and applies it.

The rules are SYN-0001 to SYN-0023 (`requirements/sync.sdoc`). The format is in [Data Format](Data%20Format.md#wabs-synctoml). The code is `app/js/domain/sync.js` (pure), `app/js/services/sync.js` (the only part that writes) and the sync fields of `save_tender` in `app/js/services/tenders.js`; the screens are in `app/js/ui/pages/tenders.js` and `app/js/ui/wabs-folder.js`.

Status: the format, the adapter and the services (milestone S1 of [PLAN.md](../PLAN.md#sync-with-wabs)) and the screens of one tender (S2, version 1.3.0) are built: the WABS folder, the form's group, the tender page's line, Sync, the review and Apply. The page for many tenders at once (S3, version 1.4.0) is built too. The binding file is still written by hand.

The import of the activities' journal is built too (B1 and B2 of [PLAN.md](../PLAN.md#the-journal-of-wabs-activities), version 1.16.0).

## Two folders, one direction

- **The data folder** of ContractMgr2 holds the tenders and the binding file, `wabs-sync.toml`.
- **The WABS folder** holds WABS's workflows and instances. ContractMgr2 only lists and reads it: it never writes, creates or removes anything there (SYN-0009). The services take it as any storage of `storage.js` (`list`, `read`); they never call `write` or `remove` on it, and a test gives them a WABS folder whose `write` and `remove` throw.
- **WABS → tender only.** Nothing of the tender goes to WABS. WABS's code is not used and not changed: an instance file is read for stored facts only, with smol-toml, and every value is checked before it is used.

## The tender (SYN-0001, SYN-0010)

A tender is marked for sync with `sync = true` and names its instance with `sync_workflow` and `sync_instance` (the instance id is unique within its workflow). After a sync it also holds `sync_title` (the instance's title as last read), `synced_at` (the moment of the last sync) and `[synced]`, the value each bound field received from WABS at that sync. All of these are optional and left out when empty, so a tender that has never been marked is written exactly as before.

`save_tender` accepts `sync`, `sync_workflow` and `sync_instance`, but only when the form sends `sync_workflow`. A form without the sync fields keeps what the tender has, so the form of version 1.2.0, which does not show them, can't unmark a tender. A marked tender needs both names. Each name must be a WABS id (below), and is refused with "Enter a WABS id: …" otherwise. A stored name sent back unchanged is kept as written (STO-0040), whatever it is. Naming another workflow or instance clears `[synced]`, `sync_title` and `synced_at`: what was copied from one instance says nothing about another. Unmarking keeps them, so marking again carries on where it stopped.

## The binding file (SYN-0002, SYN-0003)

`wabs-sync.toml`, at the top of the data folder, says which fact of a workflow's instances fills which field of a tender, and how to translate it. It is written by hand in a text editor; the application reads it, checks it as any other file (its problems are in the Settings page's list) and never writes it.

```toml
schema = 1
url = "https://istabs.github.io/WABS/"

[[bindings]]
workflow = "cprev-template"
from = "activities.Activity_1ubgbsy.done"
to = "phases.start.real_on"
type = "date"
```

The adapter is driven by a table of what it can translate. This version has two rows:

| `type` | `from` | `to` | Translation |
|---|---|---|---|
| `date` | `activities.<element>.done` | `phases.<phase>.real_on` | the moment the activity was completed, as a day in the organisation's time zone (`settings.toml`, Europe/Lisbon by default; `days.parts`). An activity never completed, reopened or skipped is empty |
| `journal` | `activities.*.journal` | `journal` | each entry of the journals of all the activities, as a note of the tender's journal ([below](#the-journal-of-the-activities-syn-0019-to-syn-0021)) |

WABS writes a completion moment for a skipped activity too, with `skipped = true`. The step did not happen, so it gives an empty date. A forced activity (`forced = true`) counts as completed. A cancelled instance is compared as any other: the steps completed before it was cancelled did happen. These three were decided with the user after the review of S1.

`<element>` is the id of a BPMN activity of the workflow. To find it, open `workflows/<workflow>.toml` in the WABS folder: each `[activities.<element>]` has the `name` shown in WABS (`Activity_1ubgbsy` might be "Start"). The element ids are also in the `id` attributes of `workflows/<workflow>.bpmn`. `<phase>` is one of `go`, `start`, `reqs`, `ismn`, `prep`, `tramit`, `contr`, `done`, `handover`.

A binding outside the table (another `type`, `from` or `to`) is a warning, "which this version does not support; it is left out". So is a binding whose `workflow` is not a WABS id. A second binding of the same field of the same workflow is a warning and is ignored: the first one counts. Two bindings from the same activity to two phases are allowed. The table is the place where later versions add the deliverable values, the tender's state, and other translations, each as a new row.

If an element is deleted or recreated in WABS, it gets a new id and its binding points at nothing. The instance then has no such activity, so the WABS value is empty, and the review proposes clearing the date. Nothing is applied without the person.

## Names and addresses (SYN-0004)

A WABS id, from a tender or from the binding file, is used to build a path only when it is made of letters, digits, `.`, `_` and `-`, does not start with a dot or a hyphen, has no `..` and has at most 200 characters. That covers what WABS gives (a slug of the name, with the date first for an instance) and leaves out `/`, `\`, spaces and control characters. A tender with any other name is reported (a warning of its file) and is not compared, before anything of the WABS folder is asked for. ContractMgr2's own ids (at most 40 characters) are not used here: WABS's instance ids are often longer.

`url`, the address of WABS for "Open in WABS", is used only when it is an `http` or `https` address, or a path relative to the application (`../WABS/`). It must be printable ASCII, with no backslash and no character reference such as `&colon;`, and must not start with `//`. These are refused rather than cleaned: browsers drop a tab inside `java\tscript:`, bidi controls disguise an address, and an attribute reads `&colon;` as `:`. Any other address is a warning and no link is given. The link to an instance is WABS's own route, `<url>#/w/<workflow>/i/<instance>`, with the names encoded and any fragment of `url` dropped (`sync.instanceLink`).

## Finding and reading an instance (SYN-0005)

The instance is searched as WABS's `scanInstances` does. It may be at the top of `instances/<workflow>/` or in any folder inside it. In each folder, the files come before the folders, both in the order of their names, and folders whose name starts with a dot are skipped. When an id is found again in another folder, the first one counts. A hostile WABS folder can't hang the page: the search stops at 32 levels and at 10 000 folders per workflow, so a huge workflow stops only its own tenders. The folders of a workflow are walked once per check, however many tenders use it. The WABS folder itself is listed first, once per check. A folder inside it that is missing lists as empty, so without this a WABS folder that was moved or is not connected would read as "instance not found".

The file is read with the same 5 MB limit as the data folder's files, so a larger one is never loaded into memory. Of its contents, only `schema` (a missing one is 1, as WABS reads it), `id`, `workflow`, `title`, `updated`, `activities.<element>.done` and, when it is bound, `activities.<element>.journal` are used. `done` must be a date and time with its zone, as WABS writes it (or the same as text, or empty text). A day alone, a local time, a number, a list or a table is refused. A key named `__proto__`, `constructor` or `toString` is an activity like any other.

A tender that can't be compared is listed with its reason, and nothing is written for it:

| Reason | Said |
|---|---|
| no `wabs-sync.toml` | "There is no wabs-sync.toml in the data folder: it says which fields come from WABS." |
| `wabs-sync.toml` not understood | "wabs-sync.toml is not understood: its problems say what is wrong." |
| the tender is not marked, names no workflow or instance, or one that is not a WABS id | said so, with the tender's title |
| no binding for the tender's workflow | "wabs-sync.toml binds nothing of workflow …" |
| the tender's file has an error | it must be fixed first, as for any save |
| the tender changed while the instances were read (a refresh on focus re-pointed or marked it) | "… changed while it was being checked. Check again." |
| the WABS folder is no longer there | "The WABS folder "…" is no longer there: …" |
| the instance is not found | "Instance … of workflow … is not in the WABS folder (instances/…/)." |
| the WABS folder or the file can't be read | the browser's reason |
| there are journal entries to import and another tender file is not fully known | "The journal entries of WABS can't be imported into '…' while … : it may hold one of them, shared with this tender." |
| the file is larger than 5 MB, not TOML, has another schema, names another id or workflow, has an impossible day, or a bound value of the wrong type | the path of the file and what is wrong |

## The verdict (SYN-0006, SYN-0007)

For each bound field: **S** is the WABS value translated, **B** the value remembered in `[synced]` (empty before the first sync), and **T** the tender's value now. All three are text, empty when there is none.

| S vs B | T vs B | Verdict | On Apply |
|---|---|---|---|
| equal | equal | in sync | — |
| equal | different | edited here | nothing; shown as information |
| different | equal | **update** | T and B become S |
| different | different, T = S | in sync | B becomes S |
| different | different, T ≠ S | **conflict** | the person chooses WABS (T and B become S) or keep (B becomes S, T stays) |

A tender **needs sync** when any field is *update* or *conflict*. At the first sync B is empty. A date typed by hand that equals WABS's is in sync. One that differs is a conflict. A date typed for an activity WABS has not completed is "edited here". So a typed date is never overwritten without being shown. After "keep", B is WABS's value, and the next check says "edited here" until WABS changes again.

## The journal of the activities (SYN-0019 to SYN-0021)

WABS (3.31.0 or later) keeps a journal in each activity of an instance. Each application writes only in its own folder: WABS keeps the entry in its instance file, and ContractMgr2 imports it in the sync. WABS also reads the tenders, to say of each entry whether it has reached the tender's journal, so what follows is a contract between the two (it is in WABS's README too).

```toml
# instances/<workflow>/.../<instance>.toml, written by WABS
[[activities.Activity_1ubgbsy.journal]]
id = "jmbx2k4w1"
at = 2026-12-31T10:15:00Z
by_name = "Ana Ferreira"
text = "Esclarecimentos pedidos à UMC"
body = "Por telefone."

# tenders/<id>.toml, written by ContractMgr2 on Apply
[synced]
"journal.jmbx2k4w1" = "Activity_1ubgbsy"

[[journal]]
id = "n0mbx2k4w1a7f3q"
date = 2026-12-31
author_name = "Ana Ferreira"
created_at = 2026-12-31T10:15:00Z
description = "Esclarecimentos pedidos à UMC"
source = "wabs:<workflow>/<instance>/Activity_1ubgbsy/jmbx2k4w1"
body = "<p>Por telefone.</p>"
```

It is asked for by one more binding per workflow in `wabs-sync.toml`. Without it the entries are not even read, and everything is as it was:

```toml
[[bindings]]
workflow = "cprev-template"
from = "activities.*.journal"
to = "journal"
type = "journal"
```

**An entry is imported once and is then the tender's.** It has no S, B and T: the only question is whether the tender has received it. It has when `[synced]` remembers its id, or when an entry of the tender's journal (its own, or one another lot shares with it) has it as `source`. Otherwise it is a row of the review with the verdict `new`, after the dates, and the tender needs sync. Changing or deleting an entry afterwards, in WABS or here, changes nothing on the other side, and an entry deleted here does not come back. Pointing the tender at another instance clears `[synced]` (SYN-0010). If it is pointed back, the entries still in its journal are known by their `source`, but those deleted from it are offered again.

**While another tender file is not fully known**, the entries wait. A file that is not understood, was read with an entry or a field left out, or is held by another program may hold an entry shared with the tender, and importing would then add it a second time. So a tender with entries to import is not compared, dates included, and the reason names the file: *The journal entries of WABS can't be imported into '…' while tenders/b.toml is not understood: it may hold one of them, shared with this tender. Fix or remove that file first.* A tender with nothing to import syncs its dates as usual. It is the rule of an entry common to all the lots (TND-0025).

**What is written.** `date` is the day of `at` in the organisation's time zone, `created_at` is `at`, `description` is `text`, and `author_name` is `by_name`, or the person who applies when there is none; `by`, an id of WABS's people, is not used, and the entry has no `author`. `body` is plain text in WABS: it is escaped, made into paragraphs and passed through the sanitiser of the notes, so markup in it is shown, not obeyed. The one thing that works is the journal's own notation: a link written `[[kind:key]]` or `[[kind:key|label]]` in the text or the notes becomes a link once imported, as in an entry typed here, and only to a page of this application (a record that does not exist reads *Not found*). The review shows it as it was written. The line *Synced with WABS…* (SYN-0018) is still about dates only.

**What is refused.** An instance with an entry that is not as WABS writes it is not compared at all, dates included, and the reason gives its place: no id (or one that is not up to 40 lower-case letters, digits and hyphens), no text, a moment without its zone, a value of another type, notes that would pass the 100 000 characters of the journal, an id used twice, an activity whose name is not a BPMN id, or more than 2 000 entries. Nothing is dropped in silence.

**Several tenders of one instance** (lots) each receive their own copy.

**The ids.** Each imported entry gets a new id of the data folder. A first sync can make hundreds in one millisecond, where only five random characters tell two ids apart, so Apply draws again while the id is one a tender's journal has or one it has just made.

## The review and Apply (SYN-0008)

**The journal (SYN-0018).** When Apply changes a date of a tender, the same write adds a line to the tender's journal (an event without states, signed by the person acting, as *Archived* is): *Synced with WABS (workflow / instance): Início (real date): 2026-12-10 → 2026-12-14*, with a `; `-separated part for each date, and *kept <date> (WABS <date>)* for a conflict whose choice was to keep. A tender whose dates don't change (only what is remembered does) gets no line. The line is cut at 300 characters, the size of the text of an event.

`services/sync.js`:

- `check(repo, wabs, ids)` reads the data folder again, then each instance. It then compares on the model of that moment, so one review sees one state of the folder. A tender whose workflow or instance changed while its instance was read fails, so it is never compared with another instance's values. `ids` null means every tender marked for sync and not archived. Named ids are checked even when archived. It returns `{at, tenders}`; each entry has its `status` (`needs-sync`, `in-sync` or `failed`), its `reason`, its `rows` (`to`, `from`, `wabs`, `synced`, `tender`, `verdict`), the instance's `title` and `path`, and `writes`, whether Apply would change the file. Apply can change the file even when the tender is in sync: B catching up, or a new title. Nothing is written by a check.
- `apply(repo, wabs, actor, review, picks)` takes `picks`, `[{id, choices: {field: 'wabs'|'keep'}}]`, and needs an editor or an administrator. A pick may also have `journal`, the list of the ids (in WABS) of the entries to import; without it all those of the review are. It is refused, with nothing written, when a pick is not in the review or could not be compared, a conflict has no choice, or an entry to import is not in the review. It reads both folders again and compares as `check` does. If any value compared (S, B or T of a row, anything of a journal entry, the instance's title or path, the status) differs from the review, it is refused with nothing written: "… changed since the check, in the data folder or in WABS, so nothing was saved. Check again." (`Stale`, with the paths of the tenders).
- Each tender that changes is then one `repo.save`, in the order of the picks. A tender that would not change is not written (`unchanged`). The dates written are days the form would accept (`translate` refuses any other), and `synced_at` is the moment of the review. When a write fails, the tenders written before it stay written. The error is `SyncFailed` when none was written, or `SyncPartial` when some were; it gives `written` and `failed` and says, for example, "tenders/a.toml saved, but tenders/b.toml could not be saved: …". Trying again finds the written ones in sync and writes only the rest. A refresh between two saves that changes a tender still to write is caught too. Just before its save, the tender must still be marked for the same workflow and instance, with the values compared. Otherwise it stops there, as a failure in the middle. The repository's own conflict check also refuses a file changed outside.

## The screens (S2, SYN-0011 to SYN-0014)

**The WABS folder** (`ui/wabs-folder.js`, SYN-0011). It is chosen with the browser's folder chooser for reading only (`showDirectoryPicker({mode: 'read'})`), the first time a person presses *Choose…* or *Sync*, and remembered per data folder in the browser's IndexedDB (the store of `ui/folders.js`, under `wabs:<key of the data folder>`). It is forgotten when its data folder drops off the list of folders remembered. The next time its permission is asked again from the click if the browser has forgotten it. *Use another WABS folder…* chooses a different one. The storage the services get is wrapped by `readOnly()`, whose `write` and `remove` throw: a second guard after the services, which never call them. A browser that can't choose a folder (Safari, Firefox, a folder opened for reading only) has no WABS folder, so neither *Choose…* nor *Sync* is offered there. The demonstration has its own WABS folder in memory.

**The form** (SYN-0012). The tender's form has a group *Sync with WABS* (the mark, the workflow and the instance) when the data folder has a `wabs-sync.toml`, read or not, or when the tender already has a sync field. Otherwise the form is exactly as before. For editors with a WABS folder available, *Choose…* lists each workflow of the WABS folder that has an `instances/<workflow>/` folder, says when `wabs-sync.toml` binds nothing of it, and lists its instances with their folders. The search stops at 500 instances, 200 workflows or 10 000 folders in all (one budget for the whole list, so a huge or hostile WABS folder can't hold the page), and says that more are not listed. Clicking one fills the workflow and the instance and ticks the mark. Nothing is saved until *Save*.

**The tender page** (SYN-0014). Only a marked tender has the line **WABS**: the instance's title as last read (before the first sync, the workflow and instance ids) as a link to the instance in WABS (`<url>#/w/<workflow>/i/<instance>`, a new tab, `rel="noopener noreferrer"`, and the whole address in its hover title, since the title and the address both come from the data folder), when `wabs-sync.toml`'s `url` is a safe address (SYN-0004), and *last synced <moment>* or *never synced*. Editors and administrators of a folder open for writing, with a WABS folder available, also get **Sync**; its action, *Choose…* and *Use another WABS folder…* do nothing for anyone else, even if pressed by other means. A tender not marked is drawn byte for byte as before (a test compares it).

**Sync, the review and Apply.** *Sync* calls `check` for this tender and shows the review below the facts, in place; nothing is written. The review is a table with one row per bound field: the WABS value, this tender's, the one of the last sync, and the verdict (*In sync*, *Changed here; stays as it is*, *Takes the WABS date*, *Changed in both: choose*). Each conflict has two required choices, *WABS* and *Keep this tender's*. **Apply** is offered only when the file would change; otherwise the review says *In sync with WABS: nothing to change.* A tender that can't be compared shows the reason. Apply calls `apply` with the choices and says *Synced '<title>' with WABS.*; a stale review, a missing choice or a role that can't write is the service's message, and nothing is written. The review is kept per data folder and tender while the page is drawn again, until Apply, *Cancel*/*Close* or the next *Sync*.

**The journal entries in the review** (SYN-0022, here and on the page for all marked tenders). Below the dates, the table *Journal entries from WABS (n)* has a row per entry to import: a tick box (ticked), its day, its activity, its author and its text, with the notes folded under it. The activity is its BPMN id, because the instance file has no names. When only the journal is bound there is no table of dates. **Apply** imports the ticked entries and adds *N journal entries imported.* to its message; an unticked one is offered again by the next *Sync*. When nothing is written because all were unticked, it says *Nothing changed in '<title>': no journal entry was ticked.*

**The mark in the journal** (SYN-0023). An imported entry has a small *WABS* after its text. Its hover text names the instance and the activity, and it is a link to the instance, in a new tab, when `url` is a safe address. Every role sees it.

**The demonstration** (SYN-0013). `example/` stays the converted fixture (STO-0018). `example-wabs/data/wabs-sync.toml` is added to the demonstration's files, and `example-wabs/wabs/` is its WABS folder, with three instances of `cprev-template`. `tools/gen-example.js` puts both into `app/js/example-data.js` (`CM.exampleData.wabs`). In the demo, mark *Outsystems — lote 1*, choose `2026-01-05-outsystems-lote-1` and press Sync: *Início* is a conflict (the tender has 2026-01-30, WABS 2026-01-29) and *Requisitos* takes the WABS date. Two journal entries wait to be imported, one of them with notes; lote 2's instance has one more.

## The page for all marked tenders (S3, SYN-0015, SYN-0016)

The tender list has a button **Sync with WABS** for administrators and editors, but only when at least one tender is marked for sync and not archived; otherwise the list is as before. It opens `#/tenders/sync` (`ui/pages/tender-sync.js`):

- **Check now** calls `check` with no ids: every marked tender that is not archived, against its instance, in one pass. Nothing is written. The result has three parts: the tenders that **need sync**, each with its rows and its journal entries (as the single tender's review), a tick box (ticked) and a choice for each conflict; the tenders **in sync**, as a count; and those that **could not be compared**, each with the reason (an instance not in the WABS folder, a bad file, and the rest of the reasons of `check`).
- **Apply** takes the ticked tenders, their choices and their ticked entries (the entries of a tender not ticked are left) and calls `apply` once. It refuses, with nothing written, when nothing is ticked, when a conflict of a ticked tender has no choice, and when anything compared changed since the check (the same rules as for one tender). Each tender is its own file write. When one fails, the ones before it stay written and the message says which was saved and which was not; the review is dropped, and *Check now* shows what is left.
- Only administrators and editors open the page (viewers get *403 Forbidden*). In a folder open for reading or a browser without a WABS folder it says so and offers nothing.
- A tender in sync whose file would still change (a date typed equal to WABS's, which only Apply remembers, or a new title) is listed with the ones that need sync, so Apply can write it. A tender whose id is `sync`, `new` or `types` can't be opened by its address, because `#/tenders/sync` is this page (as `new` and `types` already were).
- A `wabs-sync.toml` that is only partly read (a binding with an error) is not used: every tender says so.
- The review is kept per data folder until Apply, *Close* or the next check; *Use another WABS folder…* chooses again and checks.

## Older versions

Version 1.2.0 and earlier do not know the sync fields or the binding file:

- A marked tender is shown with its problems ("is not a field of this file") and is not written, so nothing is lost.
- `wabs-sync.toml` is reported as "not a file of the application", with the advice to move it out of the data folder. That advice must not be followed while others use 1.3.0 or later: their sync stops without the file, and their forms lose the *Sync with WABS* group.

Up to version 1.15.1 the journal binding and `source` are not known:

- the binding is a warning, "which this version does not support; it is left out", and the dates sync as before;
- a tender with an imported entry is shown with a problem (`source` "is not a field of this file") and is not written, so nothing is lost, but it can't be edited there. Everyone who shares the folder should update before the journal is bound.

The installed application updates itself (UI-0028).

## Tests

`tests/sync.test.js` covers the format, the bindings, the adapter and the services over folders in memory. `tests/sync-fixture.js` holds a binding file and a marked tender (`example/` is the conversion of the original's data and has no sync; the demonstration's sync is in `example-wabs/`) and builds instance files as WABS writes them. `tests/ui-sync.test.js` covers the screens: the read-only WABS folder, the form's group shown or not, *Choose…* (nested folders, unbound workflows, the limit, a hostile folder name), the page's line for each role, a folder open for reading and a browser without a WABS folder, unsafe addresses and hostile titles, Sync and Apply, a conflict resolved each way, a missing or forged choice, a stale review, an instance not found, the journal entries (ticked, unticked, only the journal bound, hostile text), the mark *WABS* for each role and address, a link written `[[kind:key]]` in WABS, and the demonstration's data; `tests/ui-sync-list.test.js` covers the page for all marked tenders. `tests/sync.test.js` covers:

- the format: the round trip byte for byte; an unmarked tender with none of the fields;
- the bindings: none, one and many; two for the same field; every unsupported kind;
- the verdicts: every row of the table;
- days: just before and after midnight in summer and in winter, and another time zone;
- activities: never done, reopened, and a first sync over typed dates;
- every reason a tender can't be compared;
- hostile input: ids with `/` or `..` (refused before the WABS folder is asked for anything), `javascript:` and other addresses (character references, bidi controls), an instance file that is not TOML, is larger than 5 MB, has `__proto__` keys or values of the wrong type, an endless or very wide tree of folders, a review not made by `check`;
- races: a tender re-pointed or marked while the instances are read; a tender changed, re-pointed, unmarked or deleted between two saves of Apply;
- skipped, forced and cancelled steps of WABS;
- Apply: each choice, a stale review for each thing that can change, and a failed write first and in the middle;
- the WABS folder: never written;
- `save_tender`: the sync fields with each role;
- the journal of the activities: the format of `source`; the binding, and nothing read without it; zero, one and many entries; imported once, then edited or deleted on either side; known by `source` alone; another instance and back; lots, with their own copies and with a shared entry; a choice of entries; every way an entry is refused; markup, long texts and names of object members; a stale review for each part of an entry; an entry received between two saves; a failed write first and in the middle; another tender file that is not understood, partly read, or broken between two saves; ids that repeat within one Apply, with the tender's own journal and with another tender's.
