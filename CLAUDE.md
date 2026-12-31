# ContractMgr2

ContractMgr (`../ContractMgr`) without an application server or a database: a static page whose records are text files in a folder the person chooses. Same functionality, presentation and behaviour as the original, with the architecture of WABS (`../WABS`). The plan, one milestone per session, is [PLAN.md](PLAN.md).

`../ContractMgr` and `../WABS` are **read-only references**: never write there. Tools that need the original run it or read it, and write only inside this project.

## Architecture rules

- No build step, no framework. HTML, CSS and **classic scripts** (no ES modules: they do not load on `file://`), one global namespace `CM`.
- Logic lives in pure modules without DOM, loaded by the browser and by Node, with the wrapper of `app/js/storage.js`.
- Libraries only in `vendor/`, pinned, with their licence.
- Layers: `ui/*` → `services/*` (the only code that writes) → `repo.js` → `model.js`, `toml-io.js`, `storage.js`; `domain/*` is pure.
- Everything read from the data folder is untrusted: validate on load, escape when shown, sanitise journal HTML every time.
- No inline script or event handler (the Content-Security-Policy forbids them). A new script, style or image of the page is added to `sw.js` too, and after any change to a file `sw.js` keeps, `npm run stamp` writes its new fingerprint (a test fails until it does; this is what updates the installed app).
- **Copy before writing:** reuse the original's file, changing only what touches the server or has to run again after navigation. The core modules copied unchanged (`app/js/*-core.js`, `scope-tree.js`, `theme.js`, `toast.js`) and `app/css/` stay identical to the original; a change to one is deliberate and recorded in `documentation/Architecture.md`.

## Git

- Never edit or commit on `main` (the initial commit is the only one made there). One branch per change: `feat/`, `fix/`, `docs/`, `refactor/`, `chore/`.
- Requirements, code, tests and documentation of one change are committed together. Run all tests before each commit; do not commit a red tree.
- Merge with `git merge --no-ff` when the change is verified. Push only when asked.

## Commands

- `npm start` — local server at http://localhost:8437 (`NO_OPEN=1` does not open the browser). The page runs its worker's cached copy: after an edit, `npm run stamp` and Reload, or Shift-reload
- `npm test` — all tests (Node's built-in runner, Node ≥ 20, no dependencies)
- `npm run bump -- patch|minor|major` — raise the version (it also stamps)
- `npm run stamp` — write the fingerprint of the application's files into `sw.js` and `app/js/build.js`
- `npm run oracle` — recompute `tests/vectors/` from the original's Python (its venv and PostgreSQL; writes nothing there)
- `npm run visual -- [pages…]` — photograph the original's pages and ours side by side, light and dark, into `tools/visual/out/` (its own database and ports, never 8000)
- `npm run convert -- <dump.json> <empty folder>` — migrate a database export; `npm run gen-example` after changing `example/`
- `npm run tabs-copy` — take again from `../TABS` (read only, at the commit `tools/tabs/uids.json` declares) what is copied from it, with the clashing requirement ids renamed (`tools/tabs/uids.json`)
- `strictdoc export . --output-dir <dir outside the project>` — requirements site and traceability

## Required with every change

- **Requirements:** one per implemented behaviour in `requirements/*.sdoc`, stable UID `<AREA>-<NNNN>`, never reused or renumbered; withdrawn ones are marked, not deleted.
- **Traceability:** `// @relation(<UID>, scope=file|function|line)` in code and tests. `tests/docs.test.js` fails on a UID that does not exist.
- **Tests:** all border conditions (empty, blank, maximum and over, duplicates by case and space, zero/one/many, missing ids, failed second write, each role, hostile input). A bug fix starts with a failing test.
- **Documentation:** update the affected files of `documentation/` in the same change; a new document is added to `documentation/README.md`. User-visible changes also update the User Manual, Training and Presentation.
- **Acceptance tests:** update `uat/uat-web-data.js`; ids are stable and append-only.
- **Security:** `/security-review` for changes that touch untrusted input (it needs a git remote; until the repository has one, give the same review to a separate agent with the changed files and without your conclusions); an OWASP ZAP baseline against `npm start` when plan mode is used and in M9.
- **Secrets and real data** (database dumps, data folders) never enter git.
