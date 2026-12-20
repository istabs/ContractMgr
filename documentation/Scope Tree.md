# Scope Tree

How the scopes are stored, changed and ordered. Adapted from the original's `Multi-tenant Scope Tree.md`; the rules and messages are the original's, the storage is the data folder ([Data Format](Data%20Format.md)). The page of the tree is `app/js/ui/pages/scopes.js` (M6a).

## The page

- **Collapsing** is the original's: `scope-tree.js` holds the pure functions; the open or closed state of each scope is kept in `localStorage` under `scopeTree:<folder name>`, so each data folder has its own. The toggle, Collapse all and Expand all paint the page directly, so ticks and open forms survive. Adding or moving into a collapsed scope opens it.
- **Dragging** (`scope-dnd.js`): the drop fills the hidden button `#drop-move` (`data-ids`, `data-parent`) and clicks it, so the move goes through the page's `move-dropped` action and `move_scopes`. A drop that cannot succeed is refused by `canDrop` before it lights up, and by the service otherwise.
- **Move form**: a `<details>` whose list is filled when it opens, with the whole location of each scope; the current parent is selected.
- **Undo** is `undo_last_move` of the person chosen in Who am I?; its label comes from `next_undo`.
- **A scope's page**: data, contracts by year (`CM.parts.byYearTable`) and sub-scopes; an unknown id is Not Found.

## Storage

`scopes.toml` holds one record per scope with only its `parent`; the original's materialised `path` (`/3/17/42/`) is not stored but derived by `model.js` when the folder is read, so it can't be wrong. A group and a leaf are the same record, told apart by whether something has them as parent.

- `services.scopes.name_path(model, id)` gives the location as names (`/DGA/Apps/Adobe`, SCP-0001); wherever a screen shows where a scope is, it uses this, never the ids.
- A file written by hand can hold a parent that does not exist, a cycle of parents or a chain deeper than 32 levels. These are warnings, the scopes are shown at the top level, and nothing hangs: the tree is derived walking each chain once (`model.scopeTree`). The services never make such a chain (SCP-0016, below). The services still read the stored `parent`, so a scope whose parent is missing has no siblings for the uniqueness of its name, and is not inside any other scope.

## Who may change it

Only an administrator (the person of "Who am I?" whose role is `admin`) creates, renames, dates, moves, undoes and deletes scopes (SCP-0002). The original checks this in its views and lets its services trust the caller; here each service checks the role itself (STO-0007), as the page is the only caller. Everyone may read the tree.

## Changes

Everything goes through `app/js/services/scopes.js`, which has the original's function names. Each reads the model as it is at the call and writes through `repo.save`, so a file changed outside since it was read refuses the change and writes nothing ([Architecture](Architecture.md)).

- `create_scope`, `rename_scope`: the name is cleaned (blanks collapsed as Python's `split()` does, composed Unicode, SCP-0012), required, at most 200 characters, and unique among its siblings, the top level counting as one parent, compared as Django's `iexact` (PostgreSQL's `upper()`). Renaming to the same name in another case is allowed; no change writes nothing.
- `set_scope_dates`: a start and an end, each optional, written `YYYY-MM-DD`, years 1990 to 2100, the end not before the start (SCP-0013).
- `move_scopes(repo, actor, ids, parent)`: one all-or-nothing operation (SCP-0009). A selected scope with a selected ancestor travels with it; one already under the destination stays; the destination may not be inside any moved subtree. Name clashes are checked against the destination and among the selected scopes (with Python's `casefold()` of the composed name, as the original does on the names it stores) before anything is written. `move_scope` moves one scope through the same code.
- The tree is at most 32 levels deep (`model.MAX_DEPTH`; the top level is the first), the limit at which the reader puts a scope back at the top level. `create_scope` under a scope of the 32nd level is refused ("A scope can't be more than 32 levels deep: 'X' is at the deepest level."), and so is a move, or an undo, that would put any scope it carries, however far below the one moved, past it ("... 'Y' would be below the deepest level."). The check derives the tree as it would be with `model.scopeTree`, as the reader does; a tree written by hand already deeper does not stop other changes (SCP-0016).
- `delete_scope`: refused while the scope has sub-scopes or a contract or tender uses it (`ScopeNotEmpty`, naming what is left), and while a contract or tender file is not fully known, as it may use it (`Unreadable`, STO-0022). The folder is read again first, so a contract or a sub-scope that arrived meanwhile is seen (STO-0030). The history of moves does not count, so a scope in it can be deleted, and its name used again.

## Undo (SCP-0010)

With a person chosen, each effective move adds one entry to `scopes-history.toml`: who, a summary ("moved 'Apps' into 'DSCI'", "moved 2 scopes to the top level", cut to 300 characters with `…`), when, and one line per scope with its id, name, old and new parent. The scopes are plain ids, so the history never blocks a deletion. Each person keeps their latest 50 moves; without a person nothing is recorded.

`undo_last_move` reverts the person's newest move not yet undone, all or nothing, after checking that each scope still exists, is still under the parent the move gave it, that its old parent exists, and that the old parent is not now inside the scope (someone moved it there since; putting the scope back would make a cycle of parents, which the original does not check). If the tree moved on, the move is removed from the history and the refusal (`UndoImpossible`) says so, so that a stuck move does not block the older ones. A name taken meanwhile at the old place is only refused, because the person can fix it and try again; so is an old place that has become so deep that the scopes put back would pass the 32nd level (SCP-0016). An undo is not a new move; there is no redo. `next_undo` gives the move the Undo button would revert.

A move and an undo write `scopes.toml` first and `scopes-history.toml` second. If the second write fails, the move is made but can't be undone, or the undo is made but still offered; a second undo then finds the scopes moved and removes it from the history.

## Order (SCP-0004, STO-0019)

`tree_rows` lists the tree depth first, a scope right after its parent. Siblings are in the original's order of its Python `_sort_key`: the name in compatibility decomposition, case-folded, without accents; then the full folded name; then the database's collation; then the id, so that the order is stable. `names.tree_key` reproduces `_sort_key` from tables the oracle takes from Python ([Architecture](Architecture.md#the-order-of-names)); `tests/vectors/scopes.json` holds 495 names, hostile ones included, and Python's key for each. The lists that sort by a scope's location use the ICU collation of the name paths instead, as the original's SQL does; the two agree on ordinary names, and the tests keep them in step.

`leaf_choices` gives the leaves, in tree order, with their name paths: the choices of a contract's or tender's scope.
