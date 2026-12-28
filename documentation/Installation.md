# Installation

For version 1.15.0. Nothing is installed to *use* ContractMgr2: it is a page and a folder. Everything else here is for whoever serves, publishes or tests it.

## What you need

- Chrome or Edge to edit. No installation is needed to open the page.
- Node 20 or later only for the local server and the tests.
- StrictDoc (0.30 or later) only to build the requirements site.
- Java 17 or later and OWASP ZAP only for the security baseline (below).
- The original ContractMgr, its virtual environment and its PostgreSQL server only for the oracle and the migration.

## Open the application

1. **By double click:** open `index.html` of the project folder in Chrome or Edge.
2. **From the local server:** in the project folder run `npm start` (http://localhost:8437), or `node serve.js 8080` for another port. It listens on this computer only. Served this way the application also opens offline after the first visit and can be installed from the address bar.

The folders a browser remembers, and the permission to edit them, belong to the address the application was opened from (SEC-0005). Any other page served from the same address could ask the browser for them, and with "Allow on every visit" it would get them without a question. So the server uses port 8437, which other local tools leave alone: don't serve anything else on the same port. Opened by double click, every HTML file on the computer shares one address in Chrome, so a downloaded HTML file opened the same way could ask for them too: prefer the local server or the published site, and don't allow "on every visit" when opening by double click.

The first page asks for the data folder: **Choose a folder…** (an empty folder starts a new organisation), **Reopen folder** for the last one, or **Try it with the example data** (`index.html?demo`, nothing saved). Safari and Firefox open a folder for reading only. See the [User Manual](User%20Manual.md).

**Browsers.** Chrome and Edge on a computer can write a folder, so they edit. Safari, Firefox, iOS and Android can't: they open the folder read only. Installing as an app (below) does not change this.

**First use.** Follow [Training](Training.md), Module 0: open the page, choose an empty folder, save the settings. To work on the organisation's real records, convert them first ([Migration from ContractMgr](Migration%20from%20ContractMgr.md)) and choose the converted folder.

## Install it as an app

Opened from a web address (`npm start` or the published site), Chrome and Edge offer **Install ContractMgr** in the address bar (or menu); Safari on a Mac has *File → Add to Dock* and on an iPhone *Share → Add to Home Screen*. The service worker (`sw.js`) keeps the application's own files and starts the page from them, without asking the network, so the app opens at once, also offline (UI-0029); it never keeps anything of the data folder, and it is not registered when the page is opened by double click.

**Updates.** The installed app follows the files it is served from: after a change (a new `git pull` behind `npm start`, or a new publication of the site) the next opening starts with the version it has and finds the new one within a second or two; an app left open finds it within the hour or as soon as its window is shown again. It then says *A new version of ContractMgr is ready* with a **Reload** button (on the first page, where nothing is open, it reloads by itself). Nothing has to be uninstalled or cleared. For this, `sw.js` carries a fingerprint of the files it keeps: whoever changes a file of the application runs `npm run stamp` (`npm run bump` does it too), and `npm test`, so also the Pages workflow, fails until they do.

**While developing** behind `npm start`, the page runs the copy its worker keeps: after editing a file, run `npm run stamp` and press **Reload** when the page offers it, or reload with **Shift** held down (⇧⌘R), which skips the worker. Opened by double click, the page always runs the files on the disk.

## Publish it on GitHub Pages

The site is the static files of the application: `index.html`, `manifest.webmanifest`, `sw.js` and the folders `app`, `vendor`, `assets` and `example` (what `serve.js` serves). Every address in them is relative, so the site works from a sub-path such as `https://<owner>.github.io/<repository>/`. The workflow `.github/workflows/pages.yml` runs `npm test` and then publishes them. Once the repository has a remote on GitHub:

1. Push `main`.
2. In the repository, **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Push to `main` again (or run the *Pages* workflow from the **Actions** tab). The address is shown in the workflow run and in Settings → Pages.

The data are never on the site: each person chooses a folder on their own computer. Anyone who can open the site can use it, but with the data folder they choose. The site's address also holds the folders the browser remembers (see above), so use a repository of its own. A change to the list of public files needs the same change in `serve.js`, `sw.js` and the workflow: `tests/pages.test.js` checks that the workflow and `serve.js` agree.

## Run the tests

`npm test` runs every test with Node alone (20 or later); there is nothing to install. It includes the docs test, which fails on a broken link, a document missing from [the index](README.md), or a requirement or acceptance test that is named but does not exist. The acceptance tests that a person walks are in `uat/uat-checklist.html`.

## The oracle

The ports of the original's rules are tested against what the original's own Python returns (STO-0017). `tools/oracle/oracle.py` computes those results and writes them to `tests/vectors/*.json`, which are committed, so `npm test` needs no Python. Run it again only when its inputs, the fixture or the original change:

```sh
npm run oracle
```

It runs with the original's virtual environment (`../ContractMgr/code/.venv`; set `CONTRACTMGR` when the original is elsewhere) and its PostgreSQL server. It creates a database of its own, `contractmgr2_oracle`, loads `tools/oracle/fixture.json`, runs the cases and drops the database; it writes nothing in the original's folder. A run takes about half a minute and gives the same files every time: `git diff tests/vectors` shows what the original now does differently.

It also writes three tables of the page: `app/js/domain/collation-data.js`, the weights of the database's collation and PostgreSQL's lower and upper case (STO-0019); `app/js/domain/fold-data.js`, Python's case folding and combining marks, for the order of the scope tree; and `app/js/domain/entities-data.js`, Python's HTML character references. The collation is the C library's `en_US.UTF-8` of the original's server, which is macOS; run on another system, the oracle stops when its model of the collation disagrees with the database, rather than write different tables.

It connects with the original's database settings (`DB_HOST`, `DB_USER`...) and replaces any database already named `contractmgr2_oracle` on that server. Run it against a development server, never with the production environment loaded.

## The second folder: syncing with WABS

Only to sync tenders with WABS ([WABS Sync](WABS%20Sync.md)). Nothing is installed: the WABS folder is the data folder of a WABS instance, and the application chooses it itself.

1. Put `wabs-sync.toml` in the data folder (hand written: [Data Format](Data%20Format.md#wabs-synctoml)). Keep it there: version 1.2.0 and earlier advise moving it out, and that must not be followed while anyone uses 1.3.0 or later.
2. In Chrome or Edge, press **Choose…** in a marked tender's form or **Sync** on its page. The browser asks for the WABS folder and then for permission to *view* it. It is remembered for this data folder; after a restart the browser may ask again on the click.
3. The WABS folder may be on the same synchronised drive as the data folder. The application never writes there (SYN-0009); to be sure, give the person only read access to it.
4. Safari, Firefox and a folder opened for reading only have no second folder: Sync and Choose… are not offered there.
5. Several people sharing one data folder each choose the WABS folder on their own computer; the choice is not stored in the data folder.

## A folder for the tasks

Only to keep the tasks apart from the contracts ([Tasks](Tasks.md#a-folder-of-their-own)). Nothing is installed.

1. In Chrome or Edge, press **Settings → Connect a tasks folder…** and choose it. The browser asks for permission to *edit* it: the application adds and changes tasks there.
2. Each person does this on their own computer; the choice is not stored in either folder. Closing the browser may take the permission away: **Reconnect** asks again.
3. Give each person who works on tasks the same reference in the `people.toml` of both folders, and a role in the `settings.toml` of the tasks folder.
4. TABS opens the same folder, also at the same time.

## The example and the migration

`example/` is the conversion of `tools/oracle/fixture.json`, and `app/js/example-data.js` embeds it for the demonstration (`npm run gen-example`). Converting a real database is described in [Migration from ContractMgr](Migration%20from%20ContractMgr.md).

## Requirements and traceability

`strictdoc export . --output-dir <a folder outside the project>` builds the site; open its Traceability screen.

## The visual comparison

`npm run visual -- --all` photographs the original's pages and ours side by side, light and dark (needs the original and its database; it uses ports of its own and never 8000). See [Visual Comparison](Visual%20Comparison.md).

## Security check with OWASP ZAP

The M9 baseline ([Parity Audit](Parity%20Audit.md)) used ZAP 2.17.1 and the automation plan `tools/zap/baseline.yaml`. Repeat it after a change that touches untrusted input or the server.

1. Unpack the ZAP 2.17.1 *Core* zip (zaproxy.org/download) into a folder of its own, outside the project. ZAP needs Java 17 or later. With Homebrew's keg-only `openjdk`, point to it first: `export JAVA_HOME=/opt/homebrew/opt/openjdk` (the folder that holds `bin/java`).
2. Choose a free port (not 8000, which belongs to another tool, and not 8437 if you use the application there) and start the server on it: `NO_OPEN=1 node serve.js 8785`.
3. Fill the two placeholders of the plan, `__PORT__` and `__REPORT_DIR__` (an existing folder outside the project):
   `sed -e 's/__PORT__/8785/g' -e 's|__REPORT_DIR__|/tmp/zap-report|g' tools/zap/baseline.yaml > /tmp/zap-plan.yaml`
4. Run ZAP with a home folder of its own; the first run downloads the add-ons the plan uses and needs the network and Chrome:
   `<zap folder>/zap.sh -dir /tmp/zap-home -cmd -addoninstall automation -addoninstall spiderAjax -addoninstall pscanrules -addoninstall selenium -autorun /tmp/zap-plan.yaml`
5. Read `zap-report.md`. Stop the server. The result accepted at 1.0.0: no high and no low alert; the informational *Suspicious Comments* is accepted. After 1.4.0 the plan is unchanged: the new page `#/tenders/sync` is reached by the spider only through the application's own scripts, so the baseline checks the files and headers that serve it.

The scan only reads; it targets the port you gave and nothing else.

## Troubleshooting

| What you see | What to do |
|---|---|
| Only **Open a folder (read only)…** is offered | The browser cannot write folders: use Chrome or Edge to edit. |
| **Reopen folder** asks again for permission | The browser forgets it when it closes; allow *view and edit* again. |
| `Port 8437 is in use` | Stop the other program or give another port. |
| The page looks old after an update | Wait for *A new version of ContractMgr is ready* and press **Reload**, or reload with Shift held down. If it still does, `npm test` says whether the fingerprint was stamped (`npm run stamp`). |
| The page stays on *Loading…* | It downloads its files only on the first visit (a second or more on a slow network); after that it starts from its copy. If it is slow every time, the data folder itself is slow to read (a synchronised folder whose files are not on the computer): ask the synchronisation client to keep the folder on the computer. |
| *A new version of ContractMgr is ready* | Save or leave the form you are in, then press **Reload**; the page may ask to reopen the data folder. |

## Licences

The software is under the EUPL-1.2 ([LICENSE](../LICENSE)); this documentation and the requirements are under CC BY 4.0 ([text](LICENSE-CC-BY-4.0.txt)). The only library, [smol-toml](../vendor/smol-toml/LICENSE) 1.9.1 (BSD-3-Clause), is in `vendor/`, pinned with its licence. ZAP, StrictDoc and the original are tools you install yourself and are not part of the application.
