# Migration from ContractMgr

**Not written yet.** This document is written in milestone M2 of [PLAN.md](../PLAN.md). It will say:

- how to export the PostgreSQL database;
- how to run the converter and where to keep the dump, which never enters git;
- how the notes are rewritten: addresses of the ContractMgr server (`/t/<tenant>/...`) in links and pictures become `#/...` addresses and `images/<id>.<ext>`, because they open nothing in a folder; the reader warns about any that remain (see [Data Format](Data%20Format.md));
- the time zone of the organisation (`TIME_ZONE`, `Europe/Lisbon`) is written as `time_zone` in `settings.toml`;
- how to check the result: counts of records, references that resolve, no warnings on load.

Until then the reference is the original project (`../ContractMgr`) and the requirements in `requirements/`.
