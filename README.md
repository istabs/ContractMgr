# ContractMgr2

Public-procurement contract management (scopes, contracts, tenders, journals, todos, the dashboard and seven reports) without an application server or a database. It is a static page; the records are text files in a folder you choose. It does what [ContractMgr](documentation/Differences%20from%20ContractMgr.md) does, with the same pages and behaviour, and can take a tender's real dates and journal entries from the WABS instance that runs its procedure ([WABS Sync](documentation/WABS%20Sync.md)).

**Version 1.16.1.** Every page of the original is built and has been checked against it (see the [Parity Audit](documentation/Parity%20Audit.md)). A folder can also keep [tasks](documentation/Tasks.md) with [reminders](documentation/Alerts.md), in place of the todos. Moving the real data from ContractMgr's database is the cut-over described in [Migration from ContractMgr](documentation/Migration%20from%20ContractMgr.md).

## Open it

- Double click `index.html` in Chrome or Edge, or
- run `npm start` (Node 20 or later, no installation of packages) and use http://localhost:8437 (`NO_OPEN=1 npm start` does not open the browser; `node serve.js 8080` uses another port), or
- use the published site when the project is published on GitHub Pages ([Installation](documentation/Installation.md)).

The first page asks for the data folder: **Choose a folder…** (an empty one starts a new organisation), **Reopen folder**, or **Try it with the example data** (`index.html?demo`, a demonstration in memory: nothing is saved). Served from a web address the application can be installed as an app from the browser; after the first visit it starts from its own copy of its files, at once and also offline, and says when a new version is ready.

## Browsers

| Browser | What it can do |
|---|---|
| Chrome, Edge (desktop) | read and edit: they can write a folder |
| Safari, Firefox, iOS, Android | read only: the folder is read once when chosen |

## Learn it

[User Manual](documentation/User%20Manual.md), [Training](documentation/Training.md) (modules with exercises on the example data), [Presentation](documentation/Presentation.md) (status and decisions). Everything is indexed in [documentation](documentation/README.md); the requirements are in `requirements/` and the acceptance tests in `uat/uat-checklist.html`.

## Commands

| Command | What it does |
|---|---|
| `npm start` | local server at http://localhost:8437 |
| `npm test` | all tests (Node's built-in runner, Node 20 or later, nothing to install) |
| `npm run bump -- patch\|minor\|major\|X.Y.Z` | raise the version (and stamp) |
| `npm run stamp` | write the fingerprint of the application's files into `sw.js` and `app/js/build.js`, after any change to them, so that installed apps update (a test fails until it is done) |
| `npm run convert -- <dump.json> <empty folder>` | convert an export of ContractMgr's database |
| `npm run tabs-copy` | take again from the declared commit of `../TABS` what is copied from it (`tools/tabs/`) |
| `npm run gen-example` | rebuild the embedded example after changing `example/` |
| `npm run oracle` | recompute `tests/vectors/` from the original's Python |
| `npm run visual -- [pages…]` | photograph the original's pages and ours side by side |

The oracle, the visual comparison and the ZAP baseline need the original and other tools: see [Installation](documentation/Installation.md).

## Limits and security

- Editing needs Chrome or Edge on a computer. Other browsers open the folder read-only.
- There is no sign-in and no access control. *Who am I?* and the roles decide what the pages show; they do not protect the files: whoever can write the data folder can change everything, with this application or a text editor. Keep the folder where only the people who may edit it can reach it.
- Several people work through a folder that a synchronisation service shares. A save asks before it overwrites a change made elsewhere, and never overwrites a file that holds many records. Two limits remain (the milliseconds between the check and the write; a file cut exactly between two blocks): the [User Manual](documentation/User%20Manual.md) says what to do.
- Everything read from the folder is untrusted: validated on load, escaped when shown, journal HTML sanitised every time; the page has a Content-Security-Policy and no inline script. The browser remembers the folders for the address the page was opened from, so serve nothing else on that address, and when opening by double click do not choose "Allow on every visit".
- The local server listens on this computer only and serves only the application's files.
- Never put the real data or database dumps in git: `data/` is ignored.

## Licence

- **The software** (`app/`, `sw.js`, `serve.js`, `tools/`, `tests/`, `uat/`, `example/` and the other files that run or test the application) is licensed under the [European Union Public Licence v. 1.2](LICENSE) (EUPL-1.2).
- **The documentation** (`README.md`, `documentation/` and the requirements in `requirements/`) is licensed under [Creative Commons Attribution 4.0 International](documentation/LICENSE-CC-BY-4.0.txt) (CC BY 4.0): use and adapt it freely, with credit.
- The library in `vendor/` keeps its own licence, below.

## Third-party software

[smol-toml](vendor/smol-toml/LICENSE) 1.9.1, BSD-3-Clause, in `vendor/smol-toml/`: the only library. The pages' scripts and styles are the original ContractMgr's, adapted where they touched the server ([Architecture](documentation/Architecture.md)).
