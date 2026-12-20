# Differences from ContractMgr

What changes for the people who use ContractMgr, and why. The decisions are numbered as in [PLAN.md](../PLAN.md). Completed in M9.

| # | Change | Why |
|---|---|---|
| D1 | Records are TOML files in a folder you choose | readable, comparable, works in OneDrive, Dropbox or git |
| D2 | Editing only in Chrome and Edge; Safari, Firefox and iOS read only | only Chromium can write a folder |
| D3 | One data folder is one customer; `/t/<slug>/` disappears | there is no server to keep tenants apart |
| D4 | No sign-in. "Who am I?" picks a person; roles only decide which controls are shown. **This is not access control**. The accounts of the original are not migrated: a user's role goes to the key person whose ref is the username ([Migration](Migration%20from%20ContractMgr.md)) | whoever can write the folder can write everything |
| D5 | No Django administration site | its scope list repeats the Scopes page |
| D6 | The Obsidian importers are not ported | the vault was already imported |
| D7 | Several people work through a synchronised folder; a save asks before overwriting | there are no row locks |
| D8 | The interface is in English | as the original |

## Requirements

Withdrawn (marked so in `requirements/`, with the reason): SCP-0003, SCP-0006, SCP-0007, SCP-0008, SCP-0011, UI-0004 (administration site); CTR-0009, TND-0011 (importers); JRN-0007, JTD-0010 (one-time conversions); UI-0002, SEC-0002 (server).

Restated: SEC-0001 (the policy is in the page), UI-0015 (the application opens offline).

New: the STO area (STO-0001 to STO-0010).

The other requirements are carried over as written. Where they speak of a tenant, read the data folder; where they speak of signing in, of the server or of another tenant, they are revised or withdrawn by the milestone that implements them, at the latest in M9.

## Acceptance tests

Five ids of the original name two tests each (WEB-CTR-011, WEB-CTR-020, WEB-UI-006, WEB-UI-007, WEB-UI-015); they are kept. WEB-ACC-001 and WEB-ACC-002 are withdrawn; WEB-STO-001 to WEB-STO-003 are new.
