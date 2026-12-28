// What the task code copied from TABS asks of its own namespace, given from this application's: loaded before it.
// services.common is not one of them: TABS's is services/task-common.js, which defines TABS.services.common itself.
// @relation(INT-0001, scope=file)
(function (root) {
  'use strict';
  var CM = root.CM, TABS = root.TABS = root.TABS || {};
  ['html', 'forms', 'router', 'table', 'detailPanel', 'util', 'days', 'names', 'tomlIo', 'model'].forEach(function (k) { TABS[k] = CM[k]; });
  // the pages the task pages answer with when there is no record, or the role may not
  TABS.pages = { notfound: CM.pages.notfound, forbidden: CM.pages.forbidden };
})(self);
