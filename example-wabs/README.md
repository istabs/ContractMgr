# The demonstration's WABS folder

The example folder (`example/`) is the conversion of the original's data and knows nothing of WABS (STO-0018). The
demonstration (`?demo`) adds what this folder holds, embedded in `app/js/example-data.js` by `npm run gen-example`:

- `data/`: files added to the demonstration's data folder: `wabs-sync.toml`, the bindings of the workflow
  `cprev-template` (Start → Início, Modelação → Requisitos, Publicitação → Tramitação) and the journal of its activities.
- `wabs/`: the demonstration's WABS folder, read only: instances of `cprev-template` that fit the example's tenders
  2 and 3 ("Outsystems — lote 1" and "lote 2"), and one that fits none.

Marking tender 2 for sync with `2026-01-05-outsystems-lote-1` shows a conflict (Início typed on 30 January, completed
in WABS on the 29th) and an update (Requisitos, completed in WABS on 18 February),
and two journal entries to import (28 January, 12 February). The instance of lote 2 has one entry.
