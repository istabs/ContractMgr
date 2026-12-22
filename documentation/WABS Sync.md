# WABS Sync

How the real dates of a tender's phases come from the WABS instance that runs its procedure, without tying the two applications together. WABS keeps how the procedure runs, step by step; ContractMgr2 keeps the tender in the portfolio. The sync is manual: a person asks for it, sees what would change, and applies it.

The rules are SYN-0001 to SYN-0010 (`requirements/sync.sdoc`). The format is in [Data Format](Data%20Format.md#wabs-synctoml). The code is `app/js/domain/sync.js` (pure), `app/js/services/sync.js` (the only part that writes) and the sync fields of `save_tender` in `app/js/services/tenders.js`.

Status: the format, the adapter and the services are built (milestone S1 of [PLAN.md](../PLAN.md#sync-with-wabs)). The screens are not built yet: the tender form, the tender page with its Sync button and review come in S2, and the tender list's Sync with WABS in S3. Until then a tender is marked, and the bindings written, by editing the files.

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

The adapter is driven by a table of what it can translate. This version has one row:

| `type` | `from` | `to` | Translation |
|---|---|---|---|
| `date` | `activities.<element>.done` | `phases.<phase>.real_on` | the moment the activity was completed, as a day in the organisation's time zone (`settings.toml`, Europe/Lisbon by default; `days.parts`). An activity never completed, reopened or skipped is empty |

WABS writes a completion moment for a skipped activity too, with `skipped = true`. The step did not happen, so it gives an empty date. A forced activity (`forced = true`) counts as completed. A cancelled instance is compared as any other: the steps completed before it was cancelled did happen. These three were decided with the user after the review of S1.

`<element>` is the id of a BPMN activity of the workflow. To find it, open `workflows/<workflow>.toml` in the WABS folder: each `[activities.<element>]` has the `name` shown in WABS (`Activity_1ubgbsy` might be "Start"). The element ids are also in the `id` attributes of `workflows/<workflow>.bpmn`. `<phase>` is one of `go`, `start`, `reqs`, `ismn`, `prep`, `tramit`, `contr`, `done`, `handover`.

A binding outside the table (another `type`, `from` or `to`) is a warning, "which this version does not support; it is left out". So is a binding whose `workflow` is not a WABS id. A second binding of the same field of the same workflow is a warning and is ignored: the first one counts. Two bindings from the same activity to two phases are allowed. The table is the place where later versions add the deliverable values, the tender's state, and other translations, each as a new row.

If an element is deleted or recreated in WABS, it gets a new id and its binding points at nothing. The instance then has no such activity, so the WABS value is empty, and the review proposes clearing the date. Nothing is applied without the person.

## Names and addresses (SYN-0004)

A WABS id, from a tender or from the binding file, is used to build a path only when it is made of letters, digits, `.`, `_` and `-`, does not start with a dot or a hyphen, has no `..` and has at most 200 characters. That covers what WABS gives (a slug of the name, with the date first for an instance) and leaves out `/`, `\`, spaces and control characters. A tender with any other name is reported (a warning of its file) and is not compared, before anything of the WABS folder is asked for. ContractMgr2's own ids (at most 40 characters) are not used here: WABS's instance ids are often longer.

`url`, the address of WABS for "Open in WABS", is used only when it is an `http` or `https` address, or a path relative to the application (`../WABS/`). It must be printable ASCII, with no backslash and no character reference such as `&colon;`, and must not start with `//`. These are refused rather than cleaned: browsers drop a tab inside `java\tscript:`, bidi controls disguise an address, and an attribute reads `&colon;` as `:`. Any other address is a warning and no link is given. The link to an instance is WABS's own route, `<url>#/w/<workflow>/i/<instance>`, with the names encoded and any fragment of `url` dropped (`sync.instanceLink`).

## Finding and reading an instance (SYN-0005)

The instance is searched as WABS's `scanInstances` does. It may be at the top of `instances/<workflow>/` or in any folder inside it. In each folder, the files come before the folders, both in the order of their names, and folders whose name starts with a dot are skipped. When an id is found again in another folder, the first one counts. A hostile WABS folder can't hang the page: the search stops at 32 levels and at 10 000 folders per workflow, so a huge workflow stops only its own tenders. The folders of a workflow are walked once per check, however many tenders use it. The WABS folder itself is listed first, once per check. A folder inside it that is missing lists as empty, so without this a WABS folder that was moved or is not connected would read as "instance not found".

The file is read with the same 5 MB limit as the data folder's files, so a larger one is never loaded into memory. Of its contents, only `schema` (a missing one is 1, as WABS reads it), `id`, `workflow`, `title`, `updated` and `activities.<element>.done` are used. `done` must be a date and time with its zone, as WABS writes it (or the same as text, or empty text). A day alone, a local time, a number, a list or a table is refused. A key named `__proto__`, `constructor` or `toString` is an activity like any other.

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

## The review and Apply (SYN-0008)

`services/sync.js`:

- `check(repo, wabs, ids)` reads the data folder again, then each instance. It then compares on the model of that moment, so one review sees one state of the folder. A tender whose workflow or instance changed while its instance was read fails, so it is never compared with another instance's values. `ids` null means every tender marked for sync and not archived. Named ids are checked even when archived. It returns `{at, tenders}`; each entry has its `status` (`needs-sync`, `in-sync` or `failed`), its `reason`, its `rows` (`to`, `from`, `wabs`, `synced`, `tender`, `verdict`), the instance's `title` and `path`, and `writes`, whether Apply would change the file. Apply can change the file even when the tender is in sync: B catching up, or a new title. Nothing is written by a check.
- `apply(repo, wabs, actor, review, picks)` takes `picks`, `[{id, choices: {field: 'wabs'|'keep'}}]`, and needs an editor or an administrator. It is refused, with nothing written, when a pick is not in the review or could not be compared, or a conflict has no choice. It reads both folders again and compares as `check` does. If any value compared (S, B or T of a row, the instance's title or path, the status) differs from the review, it is refused with nothing written: "… changed since the check, in the data folder or in WABS, so nothing was saved. Check again." (`Stale`, with the paths of the tenders).
- Each tender that changes is then one `repo.save`, in the order of the picks. A tender that would not change is not written (`unchanged`). The dates written are days the form would accept (`translate` refuses any other), and `synced_at` is the moment of the review. When a write fails, the tenders written before it stay written. The error is `SyncFailed` when none was written, or `SyncPartial` when some were; it gives `written` and `failed` and says, for example, "tenders/a.toml saved, but tenders/b.toml could not be saved: …". Trying again finds the written ones in sync and writes only the rest. A refresh between two saves that changes a tender still to write is caught too. Just before its save, the tender must still be marked for the same workflow and instance, with the values compared. Otherwise it stops there, as a failure in the middle. The repository's own conflict check also refuses a file changed outside.

## Older versions

Version 1.2.0 and earlier do not know the sync fields or the binding file:

- A marked tender is shown with its problems ("is not a field of this file") and is not written, so nothing is lost.
- `wabs-sync.toml` is reported as "not a file of the application", with the advice to move it out of the data folder. That advice must not be followed while others use a newer version: their sync stops without the file.

The installed application updates itself (UI-0028).

## Tests

`tests/sync.test.js` covers the format, the bindings, the adapter and the services over folders in memory. `tests/sync-fixture.js` holds a binding file and a marked tender (`example/` is the conversion of the original's data and has no sync) and builds instance files as WABS writes them. It covers:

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
- `save_tender`: the sync fields with each role.
