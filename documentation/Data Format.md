# Data Format

Every record of ContractMgr2 is a text file in the data folder that the person chooses. This document describes each file and each field, the rules of the writer, and what the reader does with a file that is wrong. It is the reference for the migration (M2), for anyone who edits a file by hand, and for the code: the fields are declared once, in `SCHEMAS` of `app/js/toml-io.js`, and `tests/data-format.test.js` fails when a field is missing here.

A complete folder that uses every field and relation is in [`example/`](../example/settings.toml). It is the conversion of a synthetic export of the original's database, `tools/oracle/fixture.json` ([Migration](Migration%20from%20ContractMgr.md#the-example-folder)). The tasks that go with it are in [`example-tasks/`](../example-tasks/README.md).

## The folder

```
<data folder>/
  settings.toml          organisation, counters of generated contract numbers, roles of people
  scopes.toml            the scope tree: each scope names its parent
  scopes-history.toml    moves of scopes, for Undo
  suppliers.toml
  people.toml            titles and key people
  tender-types.toml      procedure types
  highlights.toml        notes of the Activity report
  wabs-sync.toml         which facts of WABS instances fill which fields of a tender (optional, written by hand)
  contracts/<id>.toml    a contract with its charges, its journal and its changes of state
  tenders/<id>.toml      a tender with its phases, its journal and its changes of state
  images/<id>.<ext>      pictures of journal notes: png, jpg, gif or webp
  tasks/tasks.toml       the lists of the tasks (optional, as all of tasks/)
  tasks/items/<id>.toml  a task with its checklist, reminders and completions
  tasks/journal/<id>.toml  what happened to that task, once something did (optional; not read with the folder)
  tasks/calendar.ics     the tasks as a calendar, written when asked and never read
```

Hidden files (`.DS_Store`), files in other folders and files at the top that are not TOML (`notes.txt`, `README.md`) are ignored, and so are the calendar and the temporary file a browser keeps beside a file while it writes it (`1.toml.crswap`). Anything else inside those folders, such as `12 (conflicted copy).toml` left by a synchronisation client or a PDF kept beside the records, and a file at the top whose name ends in `.toml` (in any case) but is not exactly one of the names above, such as `suppliers (conflicted copy).toml`, `settings (1).toml` or `Suppliers.toml`, is reported (see [Problems](#problems)) and not read.

## Rules of every file

1. **Schema.** Every TOML file starts with `schema = 1`. A file with another number was written by a newer version of the application: it is not read, and never written.
2. **Ids.** An id is 1 to 40 lower-case letters, digits and hyphens, not starting with a hyphen (lower case because macOS and Windows do not tell `A1` from `a1` in file names). It never changes and is never reused. It is never derived from a field a person can edit.
   - Records migrated from ContractMgr keep their database key as id (`"12"`), so the journal links `[[tender:12]]`, `[[supplier:4]]` and `[[scope:7]]` keep working (`[[tender:012]]` too, as in ContractMgr). A journal link names any other record by its id as written (`[[tender:n0mbx2k4w1a7f3q]]`, which *Link to…* gives for a record made here; CTR-0019).
   - New records get `n`, then 9 base-36 digits of the moment of creation in milliseconds, then 5 random characters (`"n0mbx2k4w1a7f3q"`, 15 characters). Starting with a letter, they can't equal a migrated key; the random part makes them unique without a counter shared by several people; and they sort in the order the records were made, so lists that ContractMgr shows newest first (by database key) keep that order for new records.
   - The id of a contract, a tender or a task is its file name and is not written inside the file; the journal of a task has the name of its task. The others are written as `id`.
   - Journal entries and changes of state have ids that are unique among all the contracts, and among all the tenders; pictures have ids unique in `images/`.
3. **Relations are stored on one side only**, and the other side is derived when the folder is read (`app/js/model.js`):

   | Stored in | Field | Derived |
   |---|---|---|
   | a scope | `parent` | children, the location by ids (`/1/2/3/`) and by names (`/DGA/Apps/Adobe`), depth |
   | a contract | `scope`, `supplier`, `manager`, `tender` | the contracts of a scope, a supplier, a person, a tender |
   | a contract | `inherits` | the contracts that inherit from it |
   | a tender | `scope`, `tender_type`, `focal_np`, `focal_nac`, `focal_umc` | the tenders of a scope, a type, a person |
   | a tender | `lots` | lots are symmetrical: a pair is stored in the file of either tender and holds for both |
   | a tender journal entry | `also` | the entry is stored once, in its first tender, and belongs also to the tenders in `also` |
   | a person | `title` | the people who hold a title |
   | a task | `list`, `assignee`, `links` | the tasks of a list, of a person, and those that link to a record; the tags in use |

   Almost every action then writes a single file, which matters because a folder has no transactions.
4. **Types.**

   | Type | Written | Example | In memory |
   |---|---|---|---|
   | text | a string; over several lines when it has a line break | `aka = "Adobe CC"` | the string |
   | day | a TOML local date | `starts_on = 2025-04-01` | `"2025-04-01"` |
   | moment | a TOML date-time in UTC, whole seconds | `created_at = 2025-03-02T11:20:00Z` | `"2025-03-02T11:20:00Z"` |
   | money | a string with two decimals, at most 12 digits before the point | `value = "45000.00"` | integer cents, `4500000` |
   | whole number | a TOML integer | `months = 7` | the number |
   | time | a string `HH:MM`, 24 hours | `due_time = "14:30"` | the string |
   | texts | a list of strings | `tags = ["legal"]` | the list |
   | yes/no | `true`; false is not written | `archived = true` | `true` / `false` |
   | id, ids | a string; a list of strings | `inherits = ["3"]` | the string; the list |
   | choice | one of a fixed list of strings | `state = "tramitacao"` | the string |

   Money is never a floating-point number, in the file or in memory, so that a cent is never lost. The reader also accepts amounts written by hand as `45000`, `45000.5` or `"45000.5"`; days written as `"2025-04-01"`; and moments with any zone or fractions of a second, which are converted to UTC and rounded down to the second. A moment without a zone is refused, because it is not clear when it was.
5. **Canonical layout.** The writer always produces the same text for the same content, so that a file changes only where its content changed and synchronisation and `git diff` show exactly that:
   - `schema = 1`, then the fields in the order of the tables below, then the tables (`[phases]`, `[counters]`, `[roles]`), then the lists of tables (`[[charges]]`, `[[journal]]`, `[[events]]`) with a blank line between blocks;
   - empty fields are left out: empty text, no day, no amount, `false`, an empty list, and a choice equal to its default (`forecast_dist = "manual"`, `kind = "note"`);
   - lists of ids and of texts are sorted and without repeats (days of the week from Monday); lists of tables are sorted (journal entries by day, changes of state by moment, charges by the text of their key, ignoring case, completions of a task by moment, entries and changes of its journal by moment, the others by id), except the checklist of a task, which keeps the order of the person. Ids sort numbers by value first, then the others by their characters;
   - a text with a line break is written between `"""` lines, and its last line ends with a backslash (`\`) so that the line break before the closing `"""` is not part of the text. The text is exactly what TOML says it is: nothing is trimmed, so a text that ends with a line break, a carriage return or spaces keeps them. Line feeds and tabs are written as they are; quotes are written as they are except three in a row; the first character of a line that starts like a mark of a git merge (`<<<<<<<`, `>>>>>>>`) is escaped, so that such a line in a file was not written by this version of the application (STO-0052; those before 1.12 did not escape it, and their files are read); backslashes, carriage returns and other control characters are escaped;
   - a required field is always written, even when it is empty, so that the record is never lost on the next read (an empty required text is a warning, not a missing field);
   - the file ends with one line break and uses line feeds only.
6. **Text survives exactly.** Any text is read back exactly as it was written: quotes, backslashes, line breaks (including Windows `\r\n` typed in a text, which is written escaped; those that end the lines of a file, as git may give them, are the file's and not part of its texts), `#`, `"""`, accents in composed or decomposed Unicode, emoji and control characters. The one exception is half of a surrogate pair, which UTF-8 can't hold and becomes U+FFFD. Names are compared in composed Unicode (SCP-0012) but stored as written; the services store new names composed.
7. **Hand edits.** A file can be edited by hand. Keys and tables may be in any order and comments may be added, but comments do not survive the next save by the application, and the file is rewritten in the canonical layout.

## Problems

Everything read from the folder is untrusted. The reader never fails on a bad file; it reports a list of problems, each with the file, the place (`journal[id 55].owner`, `line 12`) and a message.

| Level | When | What happens |
|---|---|---|
| error | the file is not UTF-8 text (saved in another encoding: its accents can't be told); has the marks of an unfinished git merge (the three in their order, or any of them when the file is not valid TOML or is one of `tasks/`: STO-0052); has a key of more than 4 parts; is not valid TOML; is empty (a record file with no text at all, as a save interrupted half-way can leave: it is no record); has no `schema` line; has a date that is not a day of the calendar (2026-02-30); has another schema; its name is not an id; is larger than 5 MB (counted in bytes, before the file is read); could not be read (another program holds it); is not a file of the application (in `contracts/`, `tenders/`, `images/` or `tasks/`, or a `.toml` at the top); a folder of the application has its name in other capitals (`Contracts`), or a file is in its place; a required field is missing; a value has the wrong type or format; there is a key that is not a field (including names such as `constructor` or `__proto__`); two entries of a list have the same id | what was not understood is left out (the field, the entry, or the whole file). The file is **blocked**: the application does not write it until it is fixed, because writing it would lose what was left out |
| warning | a rule is broken (too long, blank, negative, end before start, a name used twice, a scope with sub-scopes where a leaf is needed, a note with an owner, notes that point at an address of the ContractMgr server); a reference names something that does not exist; a journal is of a task that is not here (`tasks/journal/`); a cycle of parents; a scope more than 32 levels deep, which is shown at the top level | the value is kept as written and saved again as it is, by every save, the record's own form included: the form offers a reference to a record that does not exist chosen and marked *(not found)*, and a save that does not change it keeps it (STO-0040). A reference that names nothing is left out of the derived relations; it is found again when the missing file arrives, for instance through synchronisation |

Of one file at most 100 errors and 100 warnings are listed, and one more line says how many there are besides.

The impossible date is checked by the application because the TOML library turns 2026-02-30 into 2026-03-02 without a word.

A file cut by a synchronisation client half-way is an error when the cut falls inside a line or a value; one cut exactly where a table (`[[journal]]`, `[[charges]]`) starts is a valid file with fewer entries, and nothing tells it from a complete one. A record file with fields but no `schema` line is still read as its record, blocked, so that it is not lost; an empty one is no record. A text written with an escape that a form field can't hold (`\u0000`) is kept as written by a save that did not change the field.

A data folder that is gone (moved, renamed, deleted, or on a drive or share that is not connected) is never read as an empty folder: the page says so, keeps what it read and saves nothing (STO-0037). A folder that had files and lists none is taken as gone too; an empty folder chosen as such starts a new organisation.

A file whose problem depends on its name alone is not read, only its size and time are asked, and a change to it is not a change of the records (STO-0028):

| File | Message |
|---|---|
| a record whose name is not an id, `contracts/12 (conflicted copy).toml` | has a name that is not an id: compare it with the record it copies, then remove or rename it |
| anything else in `contracts/`, `tenders/` or `images/`, `contracts/signed.pdf` | is not a file of the data folder |
| the same of a journal, `tasks/journal/12 (conflicted copy).toml` | has a name that is not an id: compare it with the journal it copies, then remove or rename it |
| anything else in `tasks/`, `tasks/items/` or `tasks/journal/`, `tasks/plan.pdf` | is not a file of the application and is not read: move it out of this folder |
| the name of one of the files above in other capitals, `Suppliers.toml` | is suppliers.toml written with other capitals, so it is not read: rename it to suppliers.toml |
| a `.toml` at the top whose name starts with the name of one of the files above (the longest that fits, ignoring case): the copies Dropbox (`suppliers (Ana's conflicted copy 2026-12-20).toml`), OneDrive (`suppliers-DESKTOP-7Q.toml`), Google Drive (`settings (1).toml`), iCloud (`people 2.toml`) and Syncthing (`scopes.sync-conflict-20261220-101500-ABCDEFG.toml`) leave; the same for `tasks/tasks (1).toml` | looks like a copy of suppliers.toml, such as a synchronisation client leaves when two people change it at once, and is not read: compare it with suppliers.toml, copy into that file what is missing, then remove the copy |
| any other `.toml` at the top, `backup.toml` | is not a file of the application and is not read: move it out of the data folder |

These files are blocked and counted among the files that could not be read (`model.unread`), as before. A copy at the top does not stop the application writing the file it copies (one with the same name in other capitals does: below), and no deletion waits for it: deletions wait only for the record files that may refer to the one deleted (below, STO-0022). A copy of a list file only holds what the person must merge by hand; a reference it makes to a record deleted meanwhile becomes a warning once merged, not a loss (STO-0029). A file in `contracts/` that is not a record, such as a PDF, holds no deletion back either.

A copy of a task whose name is still an id (`n0mbx2k4w1a7f3q-macbook.toml` beside `n0mbx2k4w1a7f3q.toml`) is read as a task, with a warning that it looks like a copy.

### What is never written over

A save checks each file it writes as it is at that moment. Besides a change made elsewhere, about which the person is asked (STO-0006, STO-0044), it is refused, asked or not, when

- the file is now one the application does not understand whole: another encoding, too large, not TOML, a newer schema, empty, or with a field this version does not know. The message says which file and why, and the folder is read again so that the problem shows (STO-0049);
- the folder has a problem where the file goes: `Contracts` for `contracts`, a file named `tasks`, a folder named `suppliers.toml`. On a disk that ignores capitals the file would go where the application never looks (STO-0048);
- another file has its name in other capitals (`Suppliers.toml` for `suppliers.toml`): such a disk would write over it (STO-0048).

### What waits for a file that is not fully known

A file is *not fully known* when it is not understood (left out whole: not TOML, a newer schema, a name that is not an id), when it was read with a field or an entry left out (blocked: a reference written without quotes is read as no reference), or when another program holds it for now. Such a file may name records the application does not see, so:

| Action | Waits for | Why |
|---|---|---|
| delete a supplier | the contract files | a contract names its supplier |
| delete a procedure type | the tender files | a tender names its type |
| delete a key person | the contract and tender files, and `settings.toml` | managers, focal points, roles (STO-0021); journal authors and owners do not count, as they may name a deleted person |
| delete a scope | the contract and tender files | they name their scope; sub-scopes are in `scopes.toml`, the file written |
| delete a contract | the other contract files | they hold `inherits` |
| delete a tender | the contract files and the other tender files; its own file when it was read with a part left out | contracts name it; tenders hold it as a lot or share entries; what was left out of its own file may be an entry it shares (TND-0024) |
| an entry common to all the lots | the tender files not understood, or whose `lots` was not understood | they may hold a lot pair (TND-0025) |

The refusal (`Unreadable`) names the files and says for each what to do: fix or remove a file not understood, fix one read in part (its problems say what is wrong), try again in a moment for one in use. A title needs no other file: it is named only in `people.toml`, the file the delete writes, which is not written while it has a problem. Every delete reads the folder again first and decides on what it finds (STO-0030).

Saving a record keeps a link it has to a record that can't be checked for now: the record is not among those read and the file that would hold it (`suppliers.toml`, `people.toml`, `scopes.toml`, `tender-types.toml`, or the record's own file in `contracts/` or `tenders/`) is not fully known. The form offers such a link chosen, marked *(not found)*, so it is accepted when it sends it back; it is also kept when it sends none; another id is refused (STO-0023, STO-0040). A record file read in part still holds its record, which is checked as usual; a list file read in part may have left out the very entry.

A file the browser can't read, because another program (a synchronisation client, an antivirus) holds it or it changed while it was read, is an error of that file only: the rest of the folder is read, the message names the file and gives the browser's reason, the file is blocked and counted among the files that can't be read, so deletions wait for it. It is read again each time the page reads the folder again, even when its time and size have not changed; a file read before whose reading now fails is no longer shown with the content last read. A save that would write it writes nothing and says that it could not be read just now and to try again in a moment, not that it must be fixed; the save reads the folder again at once, so that trying again works as soon as the other program lets go (STO-0025).

The journal author and the todo owner may name a person who was deleted: they read as nobody, without a warning (the database's `SET NULL`). The scopes of a move in `scopes-history.toml` may have been deleted too.

## settings.toml

```toml
schema = 1
organisation = "Ministério Exemplo"
time_zone = "Europe/Lisbon"

[counters]
2025 = 4
2026 = 1

[roles]
1 = "admin"
2 = "editor"
```

| Field | Type | Rules |
|---|---|---|
| `organisation` | text | at most 200; the tenant's name in ContractMgr |
| `time_zone` | text | at most 64; the IANA time zone in which moments are shown and "today" is decided (STO-0016), as `TIME_ZONE` in ContractMgr's settings. Missing means `Europe/Lisbon`; a name the browser does not know is a warning, and `Europe/Lisbon` is used |
| `[counters]` | year (4 digits) = whole number | the last sequence number given in each year to a generated contract number `ctr-YYYY-xxx` (CTR-0010); it only grows, so a number is never given twice. A warning when a contract has a generated number above its year's counter |
| `[roles]` | person id = `admin`, `editor` or `viewer` | the role of each person chosen in "Who am I?" (STO-0007). It decides which controls are shown; it is not access control. With no role at all everyone is an administrator (STO-0031); only an administrator changes them, and one always remains (STO-0032). While `settings.toml` has an error or can't be read, the roles read apply, a person without one reads only, and the pages that would change a record say that `settings.toml` must be fixed first (STO-0041). The migration gives each user's role to the key person whose `ref` is the username |

## scopes.toml

```toml
[[scopes]]
id = "3"
name = "Adobe"
parent = "2"
started = 2020-01-01
ended = 2025-12-31
created_at = 2025-11-02T10:00:00Z
```

| Field | Type | Rules |
|---|---|---|
| `id` | id | required |
| `name` | text | required; at most 200; not blank; unique among the scopes of the same parent (the top level counts as one parent), compared in composed Unicode ignoring case |
| `parent` | id of a scope | none for a top-level scope. A parent that does not exist, or a cycle of parents, is reported and the scope is shown at the top level. The tree has at most 32 levels: a scope deeper than that is reported and shown at the top level, with its sub-scopes under it |
| `started`, `ended` | day | between 1990 and 2100; `ended` not before `started` (SCP-0013) |
| `created_at` | moment | |

The location of a scope (`path`, stored by the database) is not stored here: it is derived from the parents and so can't be wrong.

## scopes-history.toml

The moves of scopes that can be undone (SCP-0010), newest last.

```toml
[[moves]]
id = "2"
by = "1"
summary = "Moved 2 scopes to the top level"
created_at = 2025-11-04T16:40:00Z
undone_at = 2025-11-04T16:41:12Z
entries = [
  { scope = "5", name = "Formação", from = "1" },
  { scope = "8", name = "Comunicações", from = "6" },
]
```

| Field | Type | Rules |
|---|---|---|
| `id` | id | required |
| `by` | id of a person | who made the move (the person of "Who am I?"); only that person undoes it |
| `summary` | text | at most 300; what the Undo button says. The application cuts a longer one, ending it with `…` |
| `created_at`, `undone_at` | moment | `undone_at` is set when the move was undone |
| `entries` | list of `{ scope, name, from, to }` | one per scope moved: its id (required), its name then (at most 200), the parent it left and the parent it went to; no `from` or `to` means the top level. These ids may name scopes since deleted |

## suppliers.toml

| Field of `[[suppliers]]` | Type | Rules |
|---|---|---|
| `id` | id | required |
| `name` | text | required; at most 200; not blank; unique, compared in composed Unicode ignoring case and blanks (CTR-0008) |
| `group` | text | at most 100; where it is filed (DGA, DSCI...) |

## people.toml

Two lists: the titles people can hold (CTR-0027) and the key people (CTR-0008).

| Field of `[[titles]]` | Type | Rules |
|---|---|---|
| `id` | id | required |
| `name` | text | required; at most 50; not blank; unique ignoring case |

| Field of `[[people]]` | Type | Rules |
|---|---|---|
| `id` | id | required |
| `ref` | text | required; at most 30; not blank; unique ignoring case. Journal links name a person by it: `[[person:CSA]]` |
| `name` | text | at most 200 |
| `title` | id of a title | |
| `organisation` | text | at most 100 |
| `role` | text | at most 100; the person's job, not the role of `settings.toml` |

## tender-types.toml

| Field of `[[types]]` | Type | Rules |
|---|---|---|
| `id` | id | required |
| `code` | text | required; at most 30; not blank; unique ignoring case (TND-0002) |
| `description` | text | at most 200 |
| `max_price` | money | not negative |
| `min_entities`, `days_go_to_ismn`, `days_prep_to_done`, `days_total`, `months` | whole number | 0 to 32767 |
| `phase_offsets` | `{ phase = days }` | the days after Go at which each phase is due, used by Replan (TND-0007). Phases: `go`, `start`, `reqs`, `ismn`, `prep`, `tramit`, `contr`, `done`, `handover`; days 0 or more |

```toml
phase_offsets = { go = 0, start = 10, contr = 45, handover = 60 }
```

## highlights.toml

The notes of the Activity report (ACT-0008), sorted by day.

| Field of `[[highlights]]` | Type | Rules |
|---|---|---|
| `id` | id | required |
| `user` | text | required; at most 150; not blank; the person the report is for, as named in the report |
| `date` | day | required |
| `created_at` | moment | |
| `text` | text | required; at most 500; not blank |

## contracts/&lt;id&gt;.toml

```toml
schema = 1
number = "12/DGA/2025"
contract_date = 2025-03-01
aka = "Adobe CC"
value = "45000.00"
scope = "3"
supplier = "1"
manager = "1"
tender = "1"
starts_on = 2025-04-01
ends_on = 2027-03-31
inherits = ["3"]
forecast_dist = "monthly"

[[charges]]
key = "2026-Q2"
plan = "4500.00"

[[journal]]
id = "2"
date = 2026-11-20
author = "2"
author_name = "JPM"
kind = "todo"
owner = "2"
due = 2026-12-15
description = "Pedir a faturação de novembro"

[[events]]
id = "1"
at = 2025-06-01T08:00:00Z
author = "CSA"
from_state = "active"
to_state = "archived"
text = "Archived"
```

| Field | Type | Rules |
|---|---|---|
| `number` | text | at most 60. A number `ctr-YYYY-xxx` was generated and means the contract is still planned; it is unique, ignoring case and blanks (CTR-0010). Journal links name a contract by its number: `[[contract:12/DGA/2025]]` |
| `contract_date` | day | |
| `aka` | text | at most 300; the short name |
| `description` | text | |
| `value` | money | not negative |
| `scope` | id of a scope | a scope without sub-scopes |
| `supplier` | id of a supplier | |
| `manager` | id of a person | |
| `tender` | id of a tender | the tender it came from |
| `tender_ref` | text | at most 200; the tender as free text (168/UMC/2022) |
| `starts_on`, `ends_on` | day | the contractual term; the end not before the start |
| `real_starts_on`, `real_ends_on` | day | the real term; the end not before the start |
| `inherits` | ids of contracts | the contracts this one continues; not itself |
| `forecast_dist` | `manual`, `9x5`, `24x7`, `monthly` or `annual` | how the value was spread over the years as forecast (CTR-0015); `manual` is not written |
| `archived` | yes/no | |
| `created_at` | moment | |
| `notes` | text | |

The state of a contract is not stored: it is archived when `archived`, planned when its number is empty or generated, and active otherwise (CTR-0002).

| Field of `[[charges]]` | Type | Rules |
|---|---|---|
| `key` | text | required; at most 12; a period: `2026`, `2026-Q2`, `2026-M04` (`M4` accepted), with `-e` at the end for the effort variant; each period once per contract, ignoring case (CTR-0012) |
| `forecast`, `plan`, `real` | money | each optional; negative amounts are kept if a file has them, the budgeting form refuses them |

| Field of `[[journal]]` | Type | Rules |
|---|---|---|
| `id` | id | required |
| `date` | day | required |
| `author` | id of a person | may name a person since deleted |
| `author_name` | text | at most 150; who wrote it, kept when the person is deleted |
| `kind` | `note` or `todo` | `note` is not written (JTD-0001) |
| `owner`, `due` | id of a person; day | only for a todo (JTD-0002) |
| `done_at` | moment | when a todo was first completed (JTD-0004) |
| `created_at` | moment | |
| `description` | text | at most 300; not blank |
| `body` | text | the formatted notes, as HTML that the sanitiser cleans again every time it is shown (JRN-0002). Pictures are `<img src="images/<id>.<ext>">` and links to records are `#/...` addresses or `[[tender:12]]` links; an `href` or `src` that still starts with `/t/`, an address of the ContractMgr server, opens nothing here and is a warning (the migration rewrites them) |

| Field of `[[events]]` | Type | Rules |
|---|---|---|
| `id` | id | required |
| `at` | moment | required. Two changes of the same second are shown in the order they were made, newest first, which the order of their ids gives (CTR-0017) |
| `author` | text | at most 150 |
| `from_state`, `to_state` | text | at most 12; `active`, `planned` or `archived` (CTR-0028) |
| `text` | text | at most 300 |

## tenders/&lt;id&gt;.toml

```toml
schema = 1
internal_id = "DGA-2026-001"
aka = "Outsystems — lote 1"
scope = "4"
tender_type = "1"
price_base = "100000.00"
state = "tramitacao"
focal_np = "2"
lots = ["3"]
sync = true
sync_workflow = "cprev-template"
sync_instance = "2026-01-05-outsystems-lote-1"
sync_title = "Outsystems — lote 1"
synced_at = 2026-01-06T09:00:00Z

[phases]
go = { due_on = 2026-01-05, real_on = 2026-01-05 }
reqs = { due_on = 2026-02-19 }

[synced]
"phases.go.real_on" = "2026-01-05"

[[journal]]
id = "2"
date = 2026-02-01
description = "Requisitos enviados à UMC"
also = ["3"]
body = "<p>Comum aos dois lotes.</p>"
```

| Field | Type | Rules |
|---|---|---|
| `internal_id` | text | at most 60 |
| `reference` | text | at most 80; the official reference |
| `aka` | text | at most 300 |
| `description` | text | |
| `scope` | id of a scope | a scope without sub-scopes |
| `tender_type` | id of a procedure type | |
| `price_base` | money | not negative |
| `state` | choice | required: `lead`, `go`, `start`, `modelacao`, `ismn`, `preparacao`, `tramitacao`, `contrato`, `tdc`, `base`, `sucesso`, `cancelado` or `perdido` (TND-0003) |
| `state_due` | day | the completion due |
| `focal_np`, `focal_nac`, `focal_umc` | id of a person | |
| `lots` | ids of tenders | the other lots of the same procedure; not itself |
| `archived` | yes/no | |
| `created_at` | moment | |
| `sync` | yes/no | marked for sync with a WABS instance (SYN-0001; [WABS Sync](WABS%20Sync.md)) |
| `sync_workflow`, `sync_instance` | text | at most 200; the WABS workflow and the instance the tender syncs with, both required when it is marked. Used only when each is a WABS id: letters, digits, `.`, `_` and `-`, not starting with a dot or a hyphen, no `..` (SYN-0004); another is a warning |
| `sync_title` | text | the instance's title as last read (at most 300 characters are kept) |
| `synced_at` | moment | the last sync |
| `notes` | text | |
| `[phases]` | `phase = { due_on, real_on }` | the nine phases `go`, `start`, `reqs`, `ismn`, `prep`, `tramit`, `contr`, `done`, `handover`, each with a due and a real day, both optional (TND-0004). A tender always has the nine; only those with a day are written |
| `[synced]` | `"field" = "value"` | what the last sync copied into each bound field of the tender, by its path (`"phases.go.real_on"`: a lower-case name, then up to three names or ids, joined by dots), as text; an empty value is not written. `"journal.<id>" = "<activity>"` remembers a journal entry imported from WABS, by its id there (SYN-0021). A key of another form, or a value that is not text, is an error. A date that is not a day is a warning. Naming another workflow or instance in the form clears it (SYN-0010) |

The fields of `[[journal]]` and `[[events]]` are those of a contract, with three differences: the `description` of a tender entry may be blank; an entry has `also`, the ids of the other tenders it belongs to (TND-0013); and an entry imported from WABS has `source`, where it came from: `source = "wabs:<workflow>/<instance>/<activity>/<entry>"` (SYN-0019), written between `also` and `body`. A `source` of another form is a warning, and is kept as written. `from_state` and `to_state` are workflow states; archiving and restoring leave them empty (TND-0019).

The sync fields are left out when empty: a tender never marked for sync has none of them, and its file is as it was before they existed. Version 1.2.0 and earlier do not know them: they show such a file's problems and do not write it, so nothing is lost. The same holds for `source` up to version 1.15.1.

## wabs-sync.toml

Which fact of a WABS workflow's instances fills which field of a tender, and how it is translated (SYN-0002, SYN-0003; [WABS Sync](WABS%20Sync.md)). Optional: without it, no tender can be synced. Written by hand; the application reads it and never writes it, so it keeps the layout it was given.

```toml
schema = 1
url = "https://istabs.github.io/WABS/"

[[bindings]]
workflow = "cprev-template"
from = "activities.Activity_1ubgbsy.done"
to = "phases.start.real_on"
type = "date"
```

| Field | Type | Rules |
|---|---|---|
| `url` | text | at most 2000; the address of WABS, for the link to an instance. Used only when it is an `http` or `https` address or a path relative to the application, with no blank, control character or backslash, not starting with `//` (SYN-0004); another is a warning and no link is given |

| Field of `[[bindings]]` | Type | Rules |
|---|---|---|
| `workflow` | text | required; at most 200; a WABS workflow id (as `sync_workflow`), or the binding is a warning and left out |
| `from` | text | required; at most 300; the fact of the instance: `activities.<element>.done`, the completion of a BPMN activity; or `activities.*.journal`, the journal of all the activities (SYN-0020) |
| `to` | text | required; at most 100; the field of the tender: `phases.<phase>.real_on`; or `journal`, for the journal of the activities |
| `type` | text | required; at most 30; the translation: `date` (the day of the moment in the organisation's time zone), or `journal` (entries become notes of the tender's journal) |

A binding this version does not support (another `type`, or a `from` or `to` of another form) is a warning and is left out. A second binding of the same `to` for the same `workflow` is a warning and is ignored: the first counts. Earlier versions do not know this file: they report it as "not a file of the application" and read nothing of it.

## images/&lt;id&gt;.&lt;ext&gt;

A picture of the notes of a journal entry (JRN-0005), with the extension of its type: `png`, `jpg`, `gif` or `webp`, never `svg`. Its bytes are read only when it is shown, and checked then by their first bytes. A picture is written before the entry that shows it, so that an interrupted save leaves at worst a picture nobody shows.

## tasks/tasks.toml

The lists of the tasks (LST-0001) and what the folder says about reminders (ALR-0002). `tasks/` is optional: a folder without it has no tasks and is read and written as before (INT-0001). Everything in it is TABS's format, unchanged, so TABS opens the same folder; TABS's own *Data Format* describes the same fields.

| Field | Type | Meaning |
|---|---|---|
| `remind_at` | time | the moment of the day that counts as due for a task with a due day and no time; 09:00 when absent |
| `remind_before` | whole number, 0 to 525600 | minutes before the due moment at which a task with no reminders of its own reminds; absent, such a task does not remind |

Each `[[lists]]`:

| Field | Type | Meaning |
|---|---|---|
| `id` | id, required | |
| `name` | text, required, at most 100 | not used by another list |
| `colour` | choice | `grey` (the default), `red`, `orange`, `yellow`, `green`, `teal`, `blue`, `purple`, `pink`: a name, so that each theme gives it a readable shade |
| `position` | whole number | the order of the lists; see [Positions](#positions) |
| `archived` | yes/no | the list is no longer offered; its tasks keep it |
| `created_at` | moment | |

```toml
# tasks/tasks.toml
schema = 1
remind_at = "09:00"
remind_before = 60

[[lists]]
id = "1"
name = "Work"
colour = "blue"
position = 1024
```

## tasks/items/&lt;id&gt;.toml

One task (TSK-0001). Its file changes only on the lines of what changed, so changes two people make to different fields can be merged (TSK-0005).

| Field | Type | Meaning |
|---|---|---|
| `title` | text, required, at most 300 | |
| `list` | id | a list; absent, the task is in none |
| `status` | choice | `todo` (the default), `doing`, `waiting`, `done` |
| `priority` | choice | `none` (the default), `low`, `medium`, `high`, `urgent` |
| `start` | day | not before this day; not after `due`. It moves with `due` when a repeating task is completed |
| `due` | day | |
| `due_time` | time | used only with `due` |
| `repeat` | table | see below; absent, the task does not repeat |
| `assignee` | id | a person |
| `tags` | texts, each at most 50 | "Legal" and "legal" are one tag |
| `links` | texts | each `kind:id`, with the kind `task`, `person`, `contract`, `tender`, `supplier` or `scope`. A task or a person that does not exist is a warning. The last four are not checked: the tasks may be in a folder apart from the contracts (LNK-0001) |
| `position` | whole number | the order on the board; see [Positions](#positions) |
| `archived` | yes/no | hidden from the lists |
| `created_at` | moment | |
| `created_by` | id | a person; one since deleted is nobody, without a warning. The same for `done_by` and `by` |
| `done_at` | moment | only when `status` is done |
| `done_by` | id | a person, only when `status` is done |
| `notes` | text | plain text, with links written `[[kind:key]]` or `[[kind:key\|label]]`, as in a journal: `task`, `tender`, `supplier` and `scope` by id, `person` by reference, `contract` by number (and `report` by name); HTML in it is shown as text |

`repeat = { every = 2, unit = "weeks", weekdays = ["mon", "thu"] }`. With anything wrong in it, all of it is left out. In memory a task that does not repeat has `repeat` null. Weeks start on Monday.

| Field | Type | Meaning |
|---|---|---|
| `every` | whole number, required, 1 to 999 | how many units between dates |
| `unit` | choice, required | `days`, `weeks`, `months`, `years` |
| `weekdays` | texts | with weeks counted from the due date only: `mon`, `tue`, `wed`, `thu`, `fri`, `sat`, `sun`; absent, the weekday of `due` |
| `day` | whole number, 1 to 31 | with months and years counted from the due date only: the day of the month aimed at. A shorter month uses its last day, and `day` is what brings the 31st back after February; absent, the day of `due` |
| `from` | choice | `due` (the default): the next date is the first of the pattern after the due date and after the day it was completed; `done`: the next date is the day it was completed plus the interval |
| `until` | day | the last day a date may fall on |

Each `[[checklist]]`, in the order of the person:

| Field | Type | Meaning |
|---|---|---|
| `id` | id, required | unique in the task |
| `text` | text, required, at most 300 | |
| `done` | yes/no | |

Each `[[reminders]]` has one of `before` and `at`:

| Field | Type | Meaning |
|---|---|---|
| `id` | id, required | unique in the task |
| `before` | whole number, 0 to 525600 | minutes before the due moment. Whole days (1440) are days of the calendar: the same time of the day, also when the clock changes in between |
| `at` | moment | a fixed moment. When a repeating task is completed it moves by as many days as `due`, at the same time of the day |

Each `[[completions]]` is one time a repeating task was completed:

| Field | Type | Meaning |
|---|---|---|
| `at` | moment, required | when |
| `by` | id | the person |
| `due` | day | the due date it had then |

```toml
# tasks/items/n0mbx2k4w1a7f3q.toml
schema = 1
title = "Monthly report"
list = "1"
priority = "high"
due = 2027-01-31
due_time = "17:00"
repeat = { every = 1, unit = "months", day = 31 }
tags = ["reports"]
links = ["contract:12"]
position = 1024
created_at = 2027-01-02T09:00:00Z

[[checklist]]
id = "c1"
text = "Collect the figures"

[[reminders]]
id = "r1"
before = 1440

[[completions]]
at = 2026-12-30T17:20:00Z
due = 2026-12-31
```

## tasks/journal/&lt;id&gt;.toml

The journal of the task `<id>` (TSK-0016): what people wrote about it, and what was changed in it, noted by the application. It is another thing than the journal of a contract or a tender, which is in the record's own file. The file is made with the first line, so a task nobody touched has none. It says nothing of the creation of the task, which the task's own file tells.

**No action of this version notes anything yet**: it knows the journals by name and leaves them as they are. They are written by TABS 1.5.0 and later in the same folder.

**It is never written over or thrown away unread.** It is written only by adding to what the file holds at that moment, never as one of the files of a save, and it is removed only when its task is deleted and the task's file is not in the folder, asked at that moment (INT-0016). It is neither written nor removed while another file has its name in other capitals (`A.toml` for `a.toml`, STO-0048).

**It is not read with the folder**, only when its task is shown or changed: thousands of journals do not make a folder slower to open. So what is wrong inside one shows with its task and not among the problems of the folder; what its name alone tells (a name that is not an id, a task that is not here) does. A `tasks/journal` that can't be listed is a problem too, and the rest of the folder is read and written without it.

Each `[[entries]]` is what a person wrote:

| Field | Type | Meaning |
|---|---|---|
| `id` | id, required | unique in the journal |
| `at` | moment, required | when it was written |
| `by` | id | the person; one since deleted is nobody, without a warning |
| `by_name` | text, at most 200 | the reference of that person when they wrote it, so that it can still be read then |
| `text` | text, required, at most 5000, not blank | plain text, with links as in the notes of a task |
| `edited_at` | moment | when it was last corrected; absent, never |
| `edited_by` | id | who corrected it last: the person who wrote it, or an administrator. Absent when it was never corrected, and when who corrected it had not said who they are |
| `edited_by_name` | text, at most 200 | the reference of that person then, as `by_name` |

Each `[[changes]]` is one thing that was changed. The changes of one save have the same moment and person:

| Field | Type | Meaning |
|---|---|---|
| `at` | moment, required | when |
| `by` | id | the person, as above |
| `by_name` | text, at most 200 | as above |
| `field` | choice, required | the field of the task: `title`, `list`, `status`, `priority`, `start`, `due`, `due_time`, `repeat`, `assignee`, `tags`, `links`, `archived`, `notes`, `checklist`, `reminders`; an item of the checklist `ticked` or `unticked`; a repeating task `completed`, which went on to its next date, or that `undone`; the task moved to another `folder` (written by TABS alone, which has restricted folders) |
| `from` | text, at most 300 | what it was, in words: the name of the list, the reference of the person, the day. Of `tags`, `links` and `reminders`, those removed; of `checklist`, the item before (absent: it is new). Always absent for `notes`, `ticked`, `unticked` and `folder` |
| `to` | text, at most 300 | what it became, in the same way. Of `tags`, `links` and `reminders`, those added; of `checklist`, the item after (absent: it was removed) |

A longer text is cut and ends with `…`. The names are copies, on purpose: they still say what they said when the list is renamed or the person is gone, and nothing in a journal keeps a list or a person from being deleted. A journal is no proof: whoever can write in the folder can edit the file.

```toml
# tasks/journal/n0mbx2k4w1a7f3q.toml
schema = 1

[[entries]]
id = "n0mc1a2b3c4d5e6"
at = 2027-01-04T15:30:00Z
by = "1"
by_name = "CSA"
text = "The figures of December come only on the 10th."

[[changes]]
at = 2027-01-04T15:32:00Z
by = "1"
by_name = "CSA"
field = "due"
from = "2027-01-08"
to = "2027-01-12"
```

## Positions

A position is any whole number between -9007199254740991 and 9007199254740991. Lower comes first; equal positions, and records without one (which come last), are ordered by id. A record put between two others takes a number between theirs, so only its own file changes. When two neighbours leave no number free between them, the application gives new positions to as many neighbours as it needs, and their files change too.

## The size limit when writing

The application never writes a file it would refuse to read: a save whose text for any file is larger than 5 MB, counted in UTF-8 bytes as on disk (an accented letter is two bytes, an emoji four), is refused before anything is written, naming the file and saying to make the notes or journal entries of the record shorter or to delete entries no longer needed. A file of exactly 5 MB is written (STO-0026). Nor does it write a value it would refuse to read: a number out of its range, a choice that is not one of its list, a key that is not valid, the same id twice in a list; in a file of the tasks, also a property that is no field.

## Actions that write two files

They write in a fixed order that leaves a readable folder if the second write fails. Nothing is written when either file was changed outside or has an error; if the second write fails, the page says which file was saved and which was not (STO-0020):

| Action | First | Then |
|---|---|---|
| move scopes, with a person chosen in "Who am I?" | `scopes.toml` | `scopes-history.toml` (if it fails, the move is made and can't be undone) |
| undo a move of scopes | `scopes.toml` | `scopes-history.toml` (if it fails, the move is undone but still offered: a second undo is refused, as the scopes are no longer where it left them, and drops it) |
| create a contract with a generated number | `settings.toml` (counter; the number given skips every number a contract already has, CTR-0010) | the contract |
| a journal note with a new picture | the picture | the contract or tender |
| delete a contract that others inherit from | the contracts that inherit | delete the contract |
| delete a tender | each other tender that receives one of its shared entries (the first of the entry's other tenders that is in the folder, by id; a tender whose file is not there stays in `also`) or loses a lot pair or an `also` naming it | delete the tender (if it fails, a moved entry is in two files: the reader uses the first and reports it; the change is made in that copy, and the retry replaces the other with it, TND-0023) |
| change the lots of a tender | the tender | each other tender that stored a pair now removed |

## Not carried over from the database

| Field | Why |
|---|---|
| `tenant` of every table | one data folder is one customer (D3) |
| `legacy_path` of every table | it served only the importers of the Obsidian vault (D6) |
| `updated_at` | written but never shown; it would make every save a change |
| `path` of a scope | derived from the parents |
| `user` of a change of state | there are no users; `author` already holds the name |
| `name` of a picture | the file name of the upload, never shown; the alternative text is in the note |
| `ContractNumberSequence`, `Membership`, `Tenant` | become `[counters]` and `[roles]` of `settings.toml` |
