// Loaded after the task code: its pages become pages of this application, and a link of a task or of its notes to a
// contract, a tender, a supplier or a scope opens that record (TABS's LNK-0006). With a folder of its own for the tasks
// (INT-0007) those records are of the contracts' model, which the shell gives (CM.shell.records), and a person of that
// folder has no page here: the People page is the data folder's.
// @relation(INT-0001, scope=file)
// @relation(INT-0007, scope=file)
(function (root) {
  'use strict';
  var CM = root.CM, TABS = root.TABS;
  var NAMES = ['alerts', 'today', 'upcoming', 'overdue', 'done', 'tasks:list', 'tasks:create', 'tasks:detail', 'tasks:edit', 'board', 'calendar',
    'lists:list', 'lists:create', 'lists:edit'];
  CM.taskPages = Object.create(null);
  NAMES.forEach(function (name) { CM.pages[name] = TABS.pages[name]; CM.taskPages[name] = true; });

  var own = TABS.taskLinks.target;
  TABS.taskLinks.target = function (m, kind, key) {
    var records = CM.shell && CM.shell.records ? CM.shell.records() : null; // null: all in one folder
    if (kind === 'person' && records) return own(m, kind, key) ? { external: true } : null;
    if (kind !== 'contract' && kind !== 'tender' && kind !== 'supplier' && kind !== 'scope') return own(m, kind, key);
    var found = CM.journalLinks.target(kind, key, lookup(records || m));
    if (!found) return null;
    var route = CM.router.parse(found[0]);
    return { name: route.name, params: route.params, title: found[1], archived: found[2] };
  };
  function lookup(m) {
    return {
      contract: function (number) {
        var want = String(number).toLowerCase();
        var c = m.contracts.filter(function (x) { return String(x.number).toLowerCase() === want; })[0] || m.contract.get(String(number));
        return c ? { id: c.id, title: CM.journalLinks.contract_title(c), archived: !!c.archived } : null;
      },
      tender: function (id) { var t = m.tender.get(id); return t ? { title: CM.journalLinks.tender_title(t), archived: !!t.archived } : null; },
      supplier: function (id) { var s = m.supplier.get(id); return s ? { name: s.name } : null; },
      scope: function (id) { var s = m.scope.get(id); return s ? { name: s.name } : null; }
    };
  }
})(self);
