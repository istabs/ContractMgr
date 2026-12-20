# Architecture

As built. The intended design and the reasons are in [PLAN.md](../PLAN.md).

## Constraints

A static page with no application server and no database: HTML, CSS and classic scripts, no build step, no framework. Logic is in pure modules loaded both by the browser and by Node.

## What exists (M0, M1)

| File | Content |
|---|---|
| `index.html` | the proof page, the Content-Security-Policy and the order of the scripts |
| `app/js/storage.js` | folder adapters: a real folder and memory (tests) |
| `app/js/proof.js`, `app/js/main.js` | the write-and-read-back check and its page wiring; replaced in M5 |
| `app/js/version.js`, `app/js/sw-register.js` | version; registration of the service worker |
| `sw.js`, `manifest.webmanifest` | offline opening and installation; only the application's own files are cached |
| `serve.js` | local server: loopback only, GET and HEAD, application files only |
| `vendor/smol-toml/` | TOML parser, 1.9.1 |
| `app/js/util.js` | pure helpers: ids, money as integer cents, days, moments, how names are compared |
| `app/js/toml-io.js` | the files of the data folder: `SCHEMAS` declares every file and field once; reading (type and format checks, problems) and the canonical writer |
| `app/js/model.js` | the folder in memory: indexes by id, the derived scope tree and reverse relations, the rules across fields and records |
| `example/` | a hand-written data folder that uses every field and relation; the demonstration (M5) and the tests read it |

## Reused from ContractMgr, unchanged

`app/css/`, `assets/icons/` and, in `app/js/`: `gantt-core`, `budget-core`, `priority-core`, `activity-core`, `plan-edit-core`, `people-grid-core`, `richtext-core`, `return-to-core`, `journal-link-core`, `scope-tree`, `toast` and `theme`, with their tests in `tests/` (only the paths in the tests differ) and `tests/vectors/plan_vectors.json`. They publish their own global names (for example `BudgetCore`), not `CM`. They are not loaded by the page yet, except `theme`.

## From WABS, adapted

`storage.js` (English messages, `CM` namespace, paths with `.` or `..` refused) and `serve.js`.

## Reading the data folder

```
file text ──toml-io.parseFile──▶ {kind, id, data, problems, blocked} ──model.build──▶ model
model + changed record ──toml-io.serialize──▶ file text
```

`toml-io` checks what a single value can be (type, format, length); `model` checks what involves several fields or records (references, uniqueness, the tree). Neither changes a record: a broken rule is a warning and the value is kept, so that saving never loses what a person or another program wrote. A file with an error (something left out) is in `model.blocked`, and the repository (M4a) must not write it. The format and the rules are in [Data Format](Data%20Format.md).

The vendored TOML parser turns an impossible day (2026-02-30) into another one silently; `toml-io.impossibleDate` scans the text first, outside strings and comments, and refuses the file.

The folder is untrusted, so reading it must not be steered by its content:

- maps whose keys come from a file (`[counters]`, `[roles]`, the head of a file) are objects without a prototype, and sets of names are `Set`s, so a key such as `constructor` or `__proto__` is just a key, and an unknown one is an error like any other;
- the scope tree is derived in time proportional to the number of scopes (each chain is walked once, with a `Set` of the scopes on it), and cut at `MAX_DEPTH` (32) levels, so a deep or cyclic chain written by hand can't make loading slow;
- a file is limited to `toml-io.MAX_FILE` (5 MB) in UTF-8 bytes, twice: `storage.read(path, max)` checks the size on disk before reading the text (the loader of M4a must always pass `MAX_FILE`), and `parseFile` counts the bytes of the text it is given;
- the time zone of the organisation (`settings.toml` `time_zone`, `Europe/Lisbon` by default) is checked with `Intl.DateTimeFormat` and kept as `model.timeZone`.

## Conventions

The wrapper of a pure module is that of `app/js/storage.js`. A file of the page is listed in `index.html` and in `sw.js` (a test checks it).
