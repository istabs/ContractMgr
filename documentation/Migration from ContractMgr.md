# Migration from ContractMgr

How the data of a ContractMgr installation become a data folder of ContractMgr2 (STO-0008). The conversion is done once, at the cut-over (M10), and can be repeated as often as wanted before it: it never changes the database.

## What you need

- The ContractMgr project and its virtual environment (`code/.venv`), with its PostgreSQL server running.
- Node 20 or later.
- A place for the export outside git. In this project `data/` is ignored by git; use it.

The export holds the real data. It never enters git and is not sent anywhere.

## 1. Export the database

From the `code` folder of ContractMgr:

```sh
PYTHONDONTWRITEBYTECODE=1 DJANGO_DEBUG=1 .venv/bin/python manage.py dumpdata \
  tenants scopes contracts tenders dashboard --natural-foreign --indent 1 \
  -o ../../ContractMgr2/data/contractmgr.dump.json
```

- Only the apps of ContractMgr are exported. User accounts are not: `--natural-foreign` names a user by its username, so password hashes never leave the database.
- With production settings, load the production environment instead of `DJANGO_DEBUG=1` (`startup/prod.env`).
- `PYTHONDONTWRITEBYTECODE=1` keeps the command from writing anything in the ContractMgr folder.

## 2. Convert

From this project:

```sh
node tools/migrate/convert.js data/contractmgr.dump.json data/folder
```

- The output folder must be new or empty: the converter never writes over files.
- When the export holds several tenants, choose one with `--tenant <slug>`. Each tenant becomes its own data folder.
- The converter stops, writing nothing, when the export has something the format can't hold: a field or a model of ContractMgr that it does not know (a newer version of the original), or a key that is not an id. Nothing is lost without a word.

## 3. Check the result

The converter reads the folder it wrote exactly as the application will, and prints:

- a table of counts, in the export and in the folder, for scopes, suppliers, titles, people, procedure types, highlights, contracts, tenders, charges, both journals, both kinds of changes of state, pictures and scope moves. Every line must match; a line that differs is marked;
- **notes**: what was not taken over, and why;
- **problems**: what the application will report when it opens the folder, as described in [Data Format](Data%20Format.md#problems). An error blocks a file; a warning keeps the value as it was.

It ends with "No problem: every count matches and every reference resolves" or "The folder needs attention". The exit status is 1 when a count differs or a file has an error.

A warning usually means the data broke a rule of the original that its forms check but its database does not (for instance a contract that ends before it starts). Correct it in ContractMgr and convert again, or open the folder and correct it in ContractMgr2.

## What the converter does

| ContractMgr | Data folder |
|---|---|
| a tenant | `settings.toml`: its name as `organisation`, and `time_zone = "Europe/Lisbon"` (the original's `TIME_ZONE`) |
| `ContractNumberSequence` | `[counters]` of `settings.toml` |
| `Membership` (a user's role) | `[roles]` of `settings.toml`, for the **key person whose ref is the username**, ignoring case. A user who is no key person is reported in the notes: add a key person with that ref and give it the role by hand |
| `MoveBatch.user` | `by` of the move, by the same rule; without a match the move has no author and is reported |
| each record | its file and fields, as listed in [Data Format](Data%20Format.md). The database key becomes the id (`12` → `"12"`), so `[[tender:12]]` links keep working |
| a pair of lots | stored once, in the tender whose id comes first |
| a tender journal entry of several tenders | stored once, in the tender whose id comes first, with the others in `also` (as the original's Todos list shows it once, for its first tender) |
| phases with no date | left out (the application shows all nine) |
| moments | in UTC, to the second |
| `JournalImage` | `images/<id>.<ext>` with its bytes (`png`, `jpg`, `gif`, `webp`); any other type is left out and reported |
| `tenant`, `legacy_path`, `updated_at`, `path` of a scope, `user` of a change of state, the file name of a picture | not carried over (see [Data Format](Data%20Format.md#not-carried-over-from-the-database)) |

**Notes are rewritten** where they point at the ContractMgr server, which no longer exists:

- `<img src="/t/<tenant>/contracts/images/12/">` becomes `<img src="images/12.png">`. A picture the export does not have is reported, and the note keeps the old address.
- `<a href="/t/<tenant>/contracts/3/">` becomes `<a href="#/contracts/3">`, an address of the application; a query or a fragment is kept.
- Any other address (`https:`, `mailto:`, `#...`) and `[[kind:key]]` links are kept as they are.

The application warns about any `/t/` address that remains.

## The data of 2026-12-20

The conversion of the live database on 2026-12-20 gave every count of the export: 163 scopes, 104 suppliers, 7 titles, 30 people, 7 procedure types, 2 highlights, 269 contracts, 46 tenders, 473 charges, 42 contract and 371 tender journal entries, 1 contract and 104 tender changes of state, 26 scope moves, no pictures. All 6,673 texts, amounts, dates and scope locations compared were equal to the database's. The one user is a key person and kept the administrator role.

Two warnings remain, in the data and not in the conversion: contracts 834 and 849, imported from the Obsidian vault and archived, end the day before they start. The original refuses the same when a contract is saved through its forms (`Contract.clean` in `contracts/models.py`).

## The example folder

`example/` is not written by hand: it is the conversion of `tools/oracle/fixture.json`, a synthetic export (STO-0018). To change the example, change the fixture, then:

```sh
rm -rf example && node tools/migrate/convert.js tools/oracle/fixture.json example
npm run gen-example
```

and run the oracle again (see [Installation](Installation.md#the-oracle)), because its vectors are computed from the same fixture. `tests/migrate.test.js` fails when the example and the fixture disagree.
