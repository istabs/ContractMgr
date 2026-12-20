# Training

The course is written in M10, when the application is complete. Its modules follow the roles, which in ContractMgr2 decide what is shown and are not access control.

| Module for | Will teach |
|---|---|
| Reader (viewer) | finding scopes, contracts and tenders; reading the dashboard and reports |
| Editor | creating and changing contracts, tenders, journal entries and todos; budgeting |
| Administrator | managing the scope tree, people, deletions and the data folder |

## Module 0: check that the computer can do it

1. Open `index.html` in Chrome or Edge.
2. Press **Choose a folder…**, pick an empty folder and allow the browser to view and edit it.
3. Result to expect: the menubar (Dashboard, Contracts, Tenders, Todos, Settings) and no message about problems.
4. Open **Settings**, type the name of your organisation and press **Save**: a toast says *Saved the settings.*, the name appears in the menubar and `settings.toml` appears in the folder.
5. To practise without a folder, open `index.html?demo` (the demonstration: nothing is saved).

## Module 1: who am I, roles and problems

1. In **Who am I?** at the top right choose yourself; your role shows beside your name. In a new folder everyone is an administrator until roles are given.
2. In **Settings → Roles** an administrator gives each person a role; at least one must stay an administrator.
3. If the menubar shows **⚠ problems**, open it: each line names the file and what is wrong; fix the file and come back to the window.

## Module 2: suppliers, the model of every list (editor, administrator)

Practise in the demonstration (`index.html?demo`), choosing an administrator in **Who am I?**.

1. Open **Settings → Suppliers** and click the small ▾ beside **Contracts**, then the header **Name**. Result to expect: after ▾ the supplier with most contracts first; after Name the names A to Z, with ▲1 on Name and ▼2 on Contracts (the first click is kept as the second criterion); the address ends in `?sort=name%2C-contracts`.
2. Click a supplier's name. Result to expect: its page with the chart of monthly prices and the contracts it won by year, newest first. Press **‹ Back**: the list comes back with the same sort.
3. Press **New supplier**, type the name of an existing supplier in capitals and press **Save**. Result to expect: the form comes back with *There is already a supplier called '…'.* under the name. Type a new name and save: a toast *Saved '…'.* and the list as you left it.
4. Press **Delete** in the row of the supplier you added and accept. Result to expect: *Deleted '…'.* Open the Edit page of a supplier with contracts and press **Delete**: the refusal names its contracts as links.
5. Choose a viewer in **Who am I?**. Result to expect: no New, Edit or Delete; the New supplier address shows *403 Forbidden*.
