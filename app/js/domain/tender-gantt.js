// The workflow Gantt of a tender (tenders/gantt.py), as plain data the page draws. Days are YYYY-MM-DD.
// @relation(TND-0015, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('./days.js') : root.CM.days, node ? require('./forecast.js') : root.CM.forecast,
    node ? require('./replanning.js') : root.CM.replanning);
  if (node) module.exports = api;
  else (root.CM = root.CM || {}).tenderGantt = api;
})(typeof self !== 'undefined' ? self : globalThis, function (D, F, R) {
  'use strict';

  var TICK_STEPS = [1, 2, 3, 6, 12, 24];
  var MIN_TICK_PX = 56;
  var NOMINAL_WIDTH_PX = 760; // the axis is drawn in percent; this only chooses how many labels fit
  var PAD_BEFORE = 0.02, PAD_AFTER = 0.08, PAD_AFTER_EDITING = 0.3; // room to drag the end of the plan later
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var STATUS_TEXT = { ok: 'done', late: 'done', running: 'running', overdue: 'overdue', future: '' };

  var plural = function (n) { return n + ' day' + (Math.abs(n) === 1 ? '' : 's'); };
  function add_months(day, months) {
    var index = D.year(day) * 12 + D.month(day) - 1 + months;
    return D.make(Math.floor(index / 12), (index % 12 + 12) % 12 + 1, 1);
  }
  var last = function (rows, test) { for (var i = rows.length - 1; i >= 0; i--) if (test(rows[i])) return rows[i]; return null; };

  // `phases` is {key: [due, real]}. null without a real Go date, the chart's origin. With `editing` the axis leaves
  // room after the end of the plan.
  function build(phases, today, editing) {
    var pair = function (k) { return (Object.prototype.hasOwnProperty.call(phases, k) && phases[k]) || [null, null]; };
    var due = function (k) { return pair(k)[0]; }, real = function (k) { return pair(k)[1]; };
    var go = real('go');
    if (go == null) return null;

    var rows = F.phase_rows(phases, today);
    var flags = R.editable(go, rows.map(function (r) { return r.planned_end; }), rows.map(function (r) { return r.actual_end; }));
    rows.forEach(function (r, i) { r.editable = flags[i]; }); // its planned end may be dragged (TND-0016)

    var running = rows.find(function (r) { return r.state === 'running'; }) || null;
    rows.forEach(function (r) {
      r.shown_end = r.state === 'done' ? r.actual_end : r.state === 'running' ? today : null;
      r.bad_planned = !!(r.planned_start && r.planned_end && r.planned_end < r.planned_start);
      r.bad_actual = !!(r.state === 'done' && r.actual_end < r.actual_start);
      if (!r.planned_end || !r.shown_end) r.slip = null;
      else if (r.state === 'done') r.slip = D.between(r.planned_end, r.actual_end);
      else r.slip = Math.max(0, D.between(r.planned_end, today));
      r.kind = r.state === 'done' ? (r.slip && r.slip > 0 ? 'late' : 'ok')
        : r.state === 'running' ? (r.slip && r.slip > 0 ? 'overdue' : 'running') : 'future';
    });

    // forecast (TND-0020): what is still missing is drawn as planned, from today on
    var forecast_end = F.replay(rows, today);

    var latest = last(rows, function (r) { return r.planned_end; });
    var planned_end = due('handover') || (latest ? latest.planned_end : null);
    var actual_end = real('handover');

    // scale
    var dates = [go, today];
    rows.forEach(function (r) {
      [r.planned_start, r.planned_end, r.actual_start, r.actual_end].forEach(function (d) { if (d) dates.push(d); });
      (r.forecast || []).forEach(function (d) { dates.push(d); });
    });
    dates.sort();
    var first = dates[0], end = dates[dates.length - 1];
    var span = Math.max(30, D.between(first, end));
    var t0 = D.add(first, -Math.ceil(span * PAD_BEFORE));
    var t1 = D.add(end, Math.ceil(span * (editing ? PAD_AFTER_EDITING : PAD_AFTER)));
    var total = D.between(t0, t1);
    var pos = function (day) { return D.round(D.between(t0, day) / total * 100, 3); };
    var bar = function (start, stop) {
      stop = stop > start ? stop : D.add(start, 1);
      return { left: pos(start), width: D.round(pos(stop) - pos(start), 3), end: pos(stop) };
    };

    rows.forEach(function (r) {
      var lines = [r.name];
      if (r.planned_start && r.planned_end) {
        var text = 'Planned: ' + r.planned_start + ' → ' + r.planned_end;
        lines.push(text + (r.bad_planned ? '' : ' (' + plural(D.between(r.planned_start, r.planned_end)) + ')'));
        r.planned_bar = r.bad_planned ? null : bar(r.planned_start, r.planned_end);
      } else {
        lines.push('Planned: no dates');
        r.planned_bar = null;
      }
      r.actual_bar = r.slip_left = null;
      if (r.state === 'future') {
        lines.push('Real: not started');
      } else {
        var end_text = r.state === 'done' ? r.actual_end : 'running';
        var span_text = r.bad_actual ? '' : ' (' + plural(D.between(r.actual_start, r.shown_end)) + ')';
        lines.push('Real: ' + r.actual_start + ' → ' + end_text + span_text);
        if (!r.bad_actual) {
          r.actual_bar = bar(r.actual_start, r.shown_end);
          if (r.slip) r.slip_left = pos(r.shown_end > r.actual_start ? r.shown_end : D.add(r.actual_start, 1));
        }
        if (r.slip !== null) {
          lines.push(r.slip === 0 ? 'Deviation: on time' : 'Deviation: ' + plural(Math.abs(r.slip)) + ' ' + (r.slip > 0 ? 'late' : 'early'));
        }
      }
      r.forecast_bar = null;
      if (r.forecast) {
        r.forecast_bar = bar(r.forecast[0], r.forecast[1]);
        lines.push('Forecast: ' + r.forecast[0] + ' → ' + r.forecast[1] + ' (' + plural(D.between(r.forecast[0], r.forecast[1])) + ')');
      }
      r.tooltip = lines.join('\n');
      r.slip_text = !r.slip ? '' : (r.slip > 0 ? '+' : '−') + Math.abs(r.slip) + ' d';
      r.status = STATUS_TEXT[r.kind];
    });

    // summary
    var facts = [];
    var last_done = last(rows, function (r) { return r.state === 'done' && r.slip !== null; });
    if (actual_end) facts.push(['State', 'Finished', 'ok']);
    else if (running) facts.push(['Running', running.name, running.kind]);
    else facts.push(['State', 'No phase running', '']);
    if (running && running.planned_end) facts.push(['Phase due', running.planned_end, '']);
    var slip = running && running.slip && running.slip > 0 ? running.slip : (last_done ? last_done.slip : null);
    if (slip !== null) facts.push(['Deviation', slip === 0 ? 'on time' : plural(Math.abs(slip)) + ' ' + (slip > 0 ? 'late' : 'early'),
      slip > 0 ? 'late' : 'ok']);
    facts.push(['Planned end', planned_end || '—', '']);
    if (actual_end) facts.push(['Real end', actual_end, '']);
    if (forecast_end && !actual_end) facts.push(['Forecast end', forecast_end, 'forecast']); // shown with the Forecast box (CSS)

    // axis
    var months = Math.max(1, total / 30.4375);
    var px_per_month = NOMINAL_WIDTH_PX / months;
    var found = TICK_STEPS.find(function (s) { return s * px_per_month >= MIN_TICK_PX; });
    var step = found || TICK_STEPS[TICK_STEPS.length - 1];
    var tick = D.make(D.year(t0), D.month(t0), 1);
    tick = add_months(tick, -((D.month(tick) - 1) % Math.min(step, 12)));
    var ticks = [];
    // a month past 9999-12 is written with five digits, which sorts before "9999-…" as text: it ends the axis (the
    // original fails there, M6c)
    while (tick.length === 10 && tick < t1) {
      if (tick >= t0) {
        var january = D.month(tick) === 1;
        ticks.push({ left: pos(tick), year: january, label: step >= 12 || january ? String(D.year(tick)) : MONTHS[D.month(tick) - 1] });
      }
      tick = add_months(tick, step);
    }

    var mark = function (day, title) { return day ? { left: pos(day), title: title + ': ' + day } : null; };
    return {
      facts: facts.map(function (f) { return { label: f[0], value: f[1], kind: f[2] }; }),
      ticks: ticks, rows: rows, t0: t0, days: total, go_date: go,
      go: mark(go, 'Go'),
      planned_end: mark(planned_end, 'Planned end'),
      actual_end: mark(actual_end, 'Real end'),
      forecast_end: mark(forecast_end, 'Forecast end'),
      today: mark(today, 'Today')
    };
  }

  return { TICK_STEPS: TICK_STEPS, MIN_TICK_PX: MIN_TICK_PX, NOMINAL_WIDTH_PX: NOMINAL_WIDTH_PX, PAD_BEFORE: PAD_BEFORE,
    PAD_AFTER: PAD_AFTER, PAD_AFTER_EDITING: PAD_AFTER_EDITING, MONTHS: MONTHS, STATUS_TEXT: STATUS_TEXT, build: build };
});
