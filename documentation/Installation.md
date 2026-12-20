# Installation

## What you need

- Chrome or Edge to edit. No installation is needed to open the page.
- Node 20 or later only for the local server and the tests.
- StrictDoc (0.30 or later) only to build the requirements site.
- The original ContractMgr, its virtual environment and its PostgreSQL server only for the oracle and the migration.

## Open the application

1. **By double click:** open `index.html` of the project folder in Chrome or Edge.
2. **From the local server:** in the project folder run `npm start` (http://localhost:8437), or `node serve.js 8080` for another port. It listens on this computer only. Served this way the application also opens offline after the first visit and can be installed from the address bar.

The folders a browser remembers, and the permission to edit them, belong to the address the application was opened from (SEC-0005). Any other page served from the same address could ask the browser for them, and with "Allow on every visit" it would get them without a question. So the server uses port 8437, which other local tools leave alone: don't serve anything else on the same port. Opened by double click, every HTML file on the computer shares one address in Chrome, so a downloaded HTML file opened the same way could ask for them too: prefer the local server or the published site, and don't allow "on every visit" when opening by double click.

The first page asks for the data folder: **Choose a folder…** (an empty folder starts a new organisation), **Reopen folder** for the last one, or **Try it with the example data** (`index.html?demo`, nothing saved). Safari and Firefox open a folder for reading only. See the [User Manual](User%20Manual.md).

## Run the tests

`npm test` runs every test with Node alone; there is nothing to install.

## The oracle

The ports of the original's rules are tested against what the original's own Python returns (STO-0017). `tools/oracle/oracle.py` computes those results and writes them to `tests/vectors/*.json`, which are committed, so `npm test` needs no Python. Run it again only when its inputs, the fixture or the original change:

```sh
npm run oracle
```

It runs with the original's virtual environment (`../ContractMgr/code/.venv`; set `CONTRACTMGR` when the original is elsewhere) and its PostgreSQL server. It creates a database of its own, `contractmgr2_oracle`, loads `tools/oracle/fixture.json`, runs the cases and drops the database; it writes nothing in the original's folder. A run takes about half a minute and gives the same files every time: `git diff tests/vectors` shows what the original now does differently.

It also writes three tables of the page: `app/js/domain/collation-data.js`, the weights of the database's collation and PostgreSQL's lower and upper case (STO-0019); `app/js/domain/fold-data.js`, Python's case folding and combining marks, for the order of the scope tree; and `app/js/domain/entities-data.js`, Python's HTML character references. The collation is the C library's `en_US.UTF-8` of the original's server, which is macOS; run on another system, the oracle stops when its model of the collation disagrees with the database, rather than write different tables.

It connects with the original's database settings (`DB_HOST`, `DB_USER`...) and replaces any database already named `contractmgr2_oracle` on that server. Run it against a development server, never with the production environment loaded.

## The example and the migration

`example/` is the conversion of `tools/oracle/fixture.json`, and `app/js/example-data.js` embeds it for the demonstration (`npm run gen-example`). Converting a real database is described in [Migration from ContractMgr](Migration%20from%20ContractMgr.md).

## Requirements and traceability

`strictdoc export . --output-dir /tmp/strictdoc-out` builds the site; open its Traceability screen.

## Troubleshooting

| What you see | What to do |
|---|---|
| Only **Open a folder (read only)…** is offered | The browser cannot write folders: use Chrome or Edge to edit. |
| **Reopen folder** asks again for permission | The browser forgets it when it closes; allow *view and edit* again. |
| `Port 8437 is in use` | Stop the other program or give another port. |
| The page looks old after an update | Reload once while the server is running. |

Publishing on GitHub Pages is described here when M10 adds it.
