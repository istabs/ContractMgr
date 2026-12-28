# Visual Comparison

How the pages of ContractMgr2 are checked against the original's: the "Presentation" row of PLAN.md's *Fidelity* table and item 3 of its *Verification, end to end*. The tool is `tools/visual/` (STO-0036); it is not part of the application and nothing of it is served.

## Running it

```
npm run visual                          # the pages of M5 (suppliers, settings, Not Found), light and dark
npm run visual -- supplier-1 settings   # only these pages
npm run visual -- --all                 # every page in the list (55; every page exists since M8b)
npm run visual -- --theme dark          # one theme
```

Options: `--original-port N` (default 8771, or `VISUAL_ORIGINAL_PORT`), `--app-port N` (8772, or `VISUAL_APP_PORT`), `--out DIR` (default `tools/visual/out/`), `--width N` and `--height N` (the window, 1280 × 900). A port that is in use is refused, and 8000 always is: another server of the person's may run there, and the tool never connects to it.

Open `tools/visual/out/index.html`: for each page and theme, the original on the left, ContractMgr2 on the right, and a figure of the pixels that differ in red over a faded copy of the original, with their share. The demonstration's banner (a deliberate difference) moves ContractMgr2's page down; the figure compares a second picture taken without it. `original.log` and `app.log` are the two servers' output.

**What the share measures, and what it does not.** It is the part of the pixels, over the larger of the two pictures, whose colour is not exactly the same at the same position. The pictures are not shifted to line up: ContractMgr2's menubar is 2 px taller (its *Who am I?* box), so everything under it stands 2 px lower (12 px on *Not Found*), and every line of text then differs at its edges. The share of a page that is the same pixel for pixel once shifted is therefore 2 % to 12 %, according to how much text it has; it does not say how much differs, and two pages with the same share may differ in nothing or in one word. A real difference is found by looking at the pictures, and at the red of the figure below the menubar in places where there is no text, not by the figure's number. The M9 audit found the differences of the pages by shifting ContractMgr2's picture by the 2 px and listing the bands of rows that still differed ([Parity Audit](Parity%20Audit.md#how-m9-was-done)).

## What it needs

- The original's code at `../ContractMgr/code` (or `CONTRACTMGR=<folder of ContractMgr>`) with its virtual environment (`.venv/bin/python`, or `VISUAL_PYTHON`), and its PostgreSQL server, as for `npm run oracle`.
- Google Chrome (`/Applications/Google Chrome.app`, or `CHROME=<executable>`). The tool drives it headless through its DevTools protocol over a WebSocket, with Node's own `WebSocket` (Node 22 or later); nothing is installed, and Playwright is not used.
- Node; the PNG pictures are decoded and compared by `tools/visual/png.js`, without a dependency.

## What it does

1. `original.py`, run with the original's Python as `python -I -B` (and `sys.dont_write_bytecode`), creates a database of its own, `contractmgr2_visual`, loads `tools/oracle/fixture.json`, opens a session for the fixture's administrator (`csa`) and serves the original with Django's development server on 127.0.0.1, without the reloader. Its settings (`visual_settings.py`) are the original's with: `DEBUG` off, so that a missing page is Django's *Not Found* page as in production, not its debugging page; cookies without TLS and no redirect to HTTPS; the static files read from the original's `static/`; and a fixed "today".
2. ContractMgr2's `serve.js` on its own port, opened with `?demo&tasks=off`: the example data, which is the fixture converted (`example/`, STO-0018, tested byte for byte in `tests/migrate.test.js`). The fixture's organisation `exemplo` (*Ministério Exemplo*) is the folder's `organisation`; its users `csa`, `jpm`, `rms` (administrator, editor, viewer) are the people CSA, JPM, RMS with the same roles in `settings.toml`. "Who am I?" is set to CSA.
3. Chrome, headless, with a profile of its own in a temporary folder (`VISUAL_TMP` or the system's), the same window and a device pixel ratio of 1 for both apps. Before each document the tab sets `localStorage.theme` (both apps keep the theme there, with the same `theme.js`), the colour scheme the system reports, and replaces `Date` so that ContractMgr2's "today" is the original's.
4. For each page: a blank page, then the address in each app; the pages with the action `empty-name` empty the Name field and press Save with the browser's own checks off, so that the server's (or the service's) refusal is drawn; `edit-plan` presses *Edit plan* above a tender's chart, and `plan-review` also moves the end of the first bar that can change a week later with the arrow keys and presses Enter, so that the window *You are updating base plan.* is open (M7). Each picture is the whole page.

**Today** is 2026-12-10 at 12:00 in Lisbon (the oracle's `TODAY`; `VISUAL_NOW` changes it), moving on with the clock from the start of the run. The original reads the day with `django.utils.timezone.localdate()`, which calls `timezone.now()`: `visual_settings.py` replaces `timezone.now`, which reaches every use (the price chart's "today" line, the Todos badge), without touching the original's files.

**The pages** are listed in `tools/visual/pages.js`, each with the original's path under `/t/exemplo/` and ContractMgr2's route of the same path ([Architecture](Architecture.md#routes)); `tests/visual.test.js` checks that every route exists and belongs to the milestone named. Every page of the list exists since M8b; without names or `--all` only those of M5 are photographed.

## What it never does

- It writes nothing in the original's folder: `-I -B`, `sys.dont_write_bytecode`, no reloader, and the outputs only under `--out`, which may not be in that folder.
- It uses no port and no database but its own: never port 8000, never the person's databases. A run that left `contractmgr2_visual` behind is cleaned by the next run (it is created again) or by `python -I -B tools/visual/original.py --drop`.
- It stops what it started, and only that, by process id: Chrome (closed through the protocol, then `SIGTERM`, then `SIGKILL`), `serve.js` and the original, whose `SIGTERM` handler stops the server and drops the database (`DROP DATABASE … WITH (FORCE)`); if the original had to be killed, the database is dropped by a second call. This happens on success, on an error and on `Ctrl+C`, `SIGTERM` or `SIGHUP`; an interrupted run still writes the index of what it photographed.
- `tools/visual/out/` is not in git (`.gitignore`).

## Reading the result

A difference is one of three things: a bug of ContractMgr2, a deliberate difference (recorded in [Differences from ContractMgr](Differences%20from%20ContractMgr.md)), or a difference of the data (none so far: the demo is the fixture). Known on every page: the demonstration banner, the *Who am I?* box in place of the original's user and *Sign out*, the menubar 2 px taller, and on every form the original's template comment printed above the buttons. On the Gantt, the list of items without dates is titled *No dates (not in the chart): N* where the original's title is an empty line (GNT-0006).

The fixture's suppliers 2 and 3 each have only a planned contract, which a supplier's page leaves out of the contracts won: both pages show *Contracts won — No contracts.* So the page of a supplier without contracts won is photographed (twice), and that of a supplier with exactly one contract won is not.
