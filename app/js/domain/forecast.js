// The phases of a tender's chart and its forecast (tenders/forecast.py). `phases` is {key: [due, real]}.
// @relation(TND-0020, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('./workflow.js') : root.CM.workflow, node ? require('./days.js') : root.CM.days);
  if (node) module.exports = api;
  else (root.CM = root.CM || {}).forecast = api;
})(typeof self !== 'undefined' ? self : globalThis, function (W, D) {
  'use strict';

  var CHART_PHASES = Object.keys(W.PHASES).filter(function (k) { return k !== 'go'; }).map(function (k) { return [k, W.PHASES[k]]; });

  var pair = function (phases, key) { return (Object.prototype.hasOwnProperty.call(phases, key) && phases[key]) || [null, null]; };

  // One row per phase after Go, with planned and actual start and end and its state; null without a real Go date.
  function phase_rows(phases, today) {
    var due = function (k) { return pair(phases, k)[0]; };
    var real = function (k) { return pair(phases, k)[1]; };
    var go = real('go');
    if (go == null) return null;
    var rows = CHART_PHASES.map(function (p, i) {
      var key = p[0], prev = i ? CHART_PHASES[i - 1][0] : null;
      return { key: key, name: p[1], planned_start: prev ? due(prev) : go, planned_end: due(key),
        actual_start: prev ? real(prev) : go, actual_end: real(key) };
    });
    var running = rows.find(function (r) { return r.actual_start && !r.actual_end && r.actual_start <= today; });
    rows.forEach(function (r) { r.state = r.actual_start && r.actual_end ? 'done' : r === running ? 'running' : 'future'; });
    return rows;
  }

  // Sets `forecast` ([start, end] or null) on every row and returns the forecast end, null when no phase has one.
  // @relation(TND-0022, scope=function)
  function replay(rows, today) {
    var cursor = today, any = false;
    rows.forEach(function (r) {
      r.forecast = null;
      if (r.state === 'done') return;
      var bad = r.planned_start && r.planned_end && r.planned_end < r.planned_start;
      if (!(r.planned_start && r.planned_end) || bad) return; // no planned length to replay
      var length = D.between(r.planned_start, r.planned_end);
      if (r.state === 'running') length = Math.max(0, length - D.between(r.actual_start, today)); // what is left of it
      r.forecast = [cursor, D.add(cursor, length)];
      cursor = r.forecast[1];
      any = true;
    });
    return any ? cursor : null;
  }

  // The forecast end of a tender (TND-0022); null without a real Go date or with nothing left to replay.
  function forecast_end(phases, today) {
    var rows = phase_rows(phases, today);
    return rows ? replay(rows, today) : null;
  }

  return { CHART_PHASES: CHART_PHASES, phase_rows: phase_rows, replay: replay, forecast_end: forecast_end };
});
