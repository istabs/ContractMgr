# Architecture

As built. The intended design and the reasons are in [PLAN.md](../PLAN.md).

## Constraints

A static page with no application server and no database: HTML, CSS and classic scripts, no build step, no framework. Logic is in pure modules loaded both by the browser and by Node.

## What exists (M0)

| File | Content |
|---|---|
| `index.html` | the proof page, the Content-Security-Policy and the order of the scripts |
| `app/js/storage.js` | folder adapters: a real folder and memory (tests) |
| `app/js/proof.js`, `app/js/main.js` | the write-and-read-back check and its page wiring; replaced in M5 |
| `app/js/version.js`, `app/js/sw-register.js` | version; registration of the service worker |
| `sw.js`, `manifest.webmanifest` | offline opening and installation; only the application's own files are cached |
| `serve.js` | local server: loopback only, GET and HEAD, application files only |
| `vendor/smol-toml/` | TOML parser, 1.9.1 |

## Reused from ContractMgr, unchanged

`app/css/`, `assets/icons/` and, in `app/js/`: `gantt-core`, `budget-core`, `priority-core`, `activity-core`, `plan-edit-core`, `people-grid-core`, `richtext-core`, `return-to-core`, `journal-link-core`, `scope-tree`, `toast` and `theme`, with their tests in `tests/` (only the paths in the tests differ) and `tests/vectors/plan_vectors.json`. They publish their own global names (for example `BudgetCore`), not `CM`. They are not loaded by the page yet, except `theme`.

## From WABS, adapted

`storage.js` (English messages, `CM` namespace, paths with `.` or `..` refused) and `serve.js`.

## Conventions

The wrapper of a pure module is that of `app/js/storage.js`. A file of the page is listed in `index.html` and in `sw.js` (a test checks it).
