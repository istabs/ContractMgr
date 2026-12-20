# ContractMgr2

Public-procurement contract management (scopes, contracts, tenders, journals, todos, dashboard and reports) without an application server or a database. It is a static page; the records are text files in a folder you choose.

**State: milestone M5 (in progress).** The page opens a data folder (or the demonstration with `?demo`), shows the menubar, Who am I and roles, Settings and the problems of the folder; the other pages say which milestone brings them. The application is built milestone by milestone as described in [PLAN.md](PLAN.md); until then use ContractMgr.

## Open it

- Double click `index.html` in Chrome or Edge, or
- run `npm start` (needs Node 20 or later) and use http://localhost:8000.

## Limits and security

- Editing needs Chrome or Edge. Other browsers will open the folder read-only.
- There is no sign-in and no access control: whoever can write the data folder can change everything.
- Keep the data folder where only the people who may edit it can reach it.

## Documentation

See [documentation](documentation/README.md), the requirements in `requirements/` and the acceptance tests in `uat/uat-checklist.html`.

## Third-party software

[smol-toml](vendor/smol-toml/LICENSE) 1.9.1, BSD-3-Clause, in `vendor/smol-toml/`.
