# Installation

## What you need

- Chrome or Edge to edit. No installation is needed to open the page.
- Node 20 or later only for the local server and the tests.
- StrictDoc (0.30 or later) only to build the requirements site.

## Open the application

1. **By double click:** open `index.html` of the project folder in Chrome or Edge.
2. **From the local server:** in the project folder run `npm start`, or `node serve.js 8080` for another port. It listens on this computer only. Served this way the application also opens offline after the first visit and can be installed from the address bar.

At this stage (M0) the page only writes `contractmgr-proof.toml` into the folder you choose and reads it back. Choose an empty folder.

## Run the tests

`npm test` runs every test with Node alone; there is nothing to install.

## Requirements and traceability

`strictdoc export . --output-dir /tmp/strictdoc-out` builds the site; open its Traceability screen.

## Troubleshooting

| What you see | What to do |
|---|---|
| The button is disabled | The browser cannot write folders: use Chrome or Edge. |
| `Port 8000 is in use` | Stop the other program or give another port. |
| The page looks old after an update | Reload once while the server is running. |

Publishing on GitHub Pages and the oracle tools are described here when M10 and M2 add them.
