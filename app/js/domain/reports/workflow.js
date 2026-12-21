// The Procurement Workflow page's data (dashboard/views.py workflow_map, WFL-0001 to WFL-0003): the number of tenders
// that are not archived in each state, the diagram of domain/workflow-map.js drawn from it, and the list of tenders
// each state opens.
// @relation(WFL-0001, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../workflow.js') : root.CM.workflow, node ? require('../workflow-map.js') : root.CM.workflowMap);
  if (node) module.exports = api;
  else ((root.CM = root.CM || {}).reports = root.CM.reports || {}).workflow = api;
})(typeof self !== 'undefined' ? self : globalThis, function (W, WM) {
  'use strict';

  // {state: number of tenders that are not archived}, only the states that have one (a GROUP BY state)
  // @relation(WFL-0001, scope=function)
  function counts(m) {
    var out = {};
    m.tenders.forEach(function (t) {
      if (t.archived) return;
      out[t.state] = Object.prototype.hasOwnProperty.call(out, t.state) ? out[t.state] + 1 : 1;
    });
    return out;
  }

  // What the page draws: the diagram, each node with the query of the tenders list it opens (WFL-0003), and the total.
  // @relation(WFL-0001, scope=function)
  // @relation(WFL-0003, scope=function)
  function build(m) {
    var n = counts(m), diagram = WM.build(n);
    diagram.nodes.forEach(function (node) {
      node.query = '?state=' + node.code + '&group=' + (W.is_closed(node.code) ? 'closed' : 'open');
    });
    var total = Object.keys(n).reduce(function (t, k) { return t + n[k]; }, 0);
    return { diagram: diagram, total: total };
  }

  return { counts: counts, build: build };
});
