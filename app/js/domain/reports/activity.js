// The data of the Activity report (dashboard/activity.py, ACT-0001 to ACT-0008): what a person did in the tenders'
// journal in a period, as the slides of a deck (cover, summary, activity by state, one section per tender, changes of
// state, the tenders assigned to the person that saw no activity), the same for the contracts' journal (Project
// Management, ACT-0006) and the highlights of the period (ACT-0008). `build(m, today, user, key, sel)`; records are
// given as they are in the model (a tender, a contract, a journal entry, a highlight).
// @relation(ACT-0001, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../days.js') : root.CM.days, node ? require('../names.js') : root.CM.names,
    node ? require('../workflow.js') : root.CM.workflow, node ? require('../../model.js') : root.CM.model,
    node ? require('./common.js') : root.CM.reports.common);
  if (node) module.exports = api;
  else ((root.CM = root.CM || {}).reports = root.CM.reports || {}).activity = api;
})(typeof self !== 'undefined' ? self : globalThis, function (D, N, W, M, C) {
  'use strict';

  var PERIODS = { last7: 'Last 7 days', week: 'This week', prev: 'Last week', month: 'Month', quarter: 'Quarter', year: 'Year', custom: 'Custom' };
  var DEFAULT_PERIOD = 'last7';
  var WEEKLY = ['last7', 'week', 'prev']; // the periods of a week: the chapter is then "of the week"
  var N_MONTHS = 24, N_QUARTERS = 12, N_YEARS = 6; // offered, from the current one backwards
  var LINES_PER_SLIDE = 9; // lines (journal entries, changes of state, idle tenders) that fit on a slide
  var DAY_MAX = 31, WEEK_MAX = 120; // a bar per day up to this many days, per week up to this many, then per month
  var NO_STATE = 'No state';
  var CONTRACT_STATES = ['active', 'planned', 'archived']; // the order of the contract slides and bars
  // strftime's %a, %b and %B in the C locale, as the original's server writes them
  var DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  var MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  var own = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };
  var FIRST = D.number('0001-01-01'), LAST = D.number('9999-12-31');

  function chunks(items, size) {
    var out = [];
    for (var i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
    return out;
  }

  function month_start(day, back) {
    var index = D.year(day) * 12 + D.month(day) - 1 - (back || 0);
    var year = Math.floor(index / 12);
    return D.make(year, index - year * 12 + 1, 1);
  }
  function month_end(day) { return D.add(month_start(day, -1), -1); }
  var dm = function (day) { return day.slice(8, 10) + '/' + day.slice(5, 7); };
  var month_name = function (day) { return MONTH_NAMES[D.month(day) - 1]; };

  // The months, quarters and years offered, as [key, text], the current one first.
  // @relation(ACT-0002, scope=function)
  function choices(today) {
    var months = [], quarters = [], years = [];
    for (var i = 0; i < N_MONTHS; i++) {
      var d = month_start(today, i);
      months.push([d.slice(0, 7), month_name(d) + ' ' + d.slice(0, 4)]);
    }
    var quarter_start = month_start(today, (D.month(today) - 1) % 3);
    for (var j = 0; j < N_QUARTERS; j++) {
      var q = month_start(quarter_start, 3 * j), n = Math.floor((D.month(q) - 1) / 3) + 1;
      quarters.push([D.year(q) + '-Q' + n, 'Q' + n + ' ' + D.year(q)]);
    }
    for (var k = 0; k < N_YEARS; k++) years.push([String(D.year(today) - k), String(D.year(today) - k)]);
    return { month: months, quarter: quarters, year: years };
  }

  var utf8_length = function (s) {
    var n = 0;
    for (var ch of s) { var c = ch.codePointAt(0); n += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4; }
    return n;
  };
  var is_leap = function (y) { return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; };

  // date.fromisoformat of Python 3.13 (its C implementation): YYYY-MM-DD, YYYYMMDD, YYYY-Www, YYYYWww, YYYY-Www-D and
  // YYYYWwwD with ASCII digits, of 7, 8 or 10 bytes in UTF-8 (what follows the date is not looked at). The day, or null
  // where the original raises ValueError.
  function fromisoformat(text) {
    if (typeof text !== 'string' || /[\uD800-\uDFFF]/.test(text.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, ''))) return null;
    var len = utf8_length(text);
    if (len !== 7 && len !== 8 && len !== 10) return null;
    var i = 0;
    var digits = function (n) {
      var v = 0;
      for (var k = 0; k < n; k++, i++) {
        var c = text.charCodeAt(i);
        if (!(c >= 48 && c <= 57)) return null;
        v = v * 10 + c - 48;
      }
      return v;
    };
    var year = digits(4);
    if (year === null || year < 1) return null;
    var sep = text[i] === '-';
    if (sep) i++;
    if (text[i] === 'W') {
      i++;
      var week = digits(2), wd = 1;
      if (week === null) return null;
      if (i < len) {
        if (sep && text[i++] !== '-') return null;
        wd = digits(1);
        if (wd === null) return null;
      }
      var jan1 = D.number(D.make(year, 1, 1)), first_weekday = D.weekday(D.make(year, 1, 1));
      if (week <= 0 || week >= 53) {
        if (!(week === 53 && (first_weekday === 3 || (first_weekday === 2 && is_leap(year))))) return null;
      }
      if (wd <= 0 || wd >= 8) return null;
      var monday = jan1 - first_weekday + (first_weekday > 3 ? 7 : 0);
      var n = monday + (week - 1) * 7 + wd - 1;
      return n < FIRST || n > LAST ? null : D.iso(n);
    }
    var month = digits(2);
    if (month === null) return null;
    if (sep && text[i++] !== '-') return null;
    var day = digits(2);
    if (day === null || month < 1 || month > 12 || day < 1) return null;
    var made = D.make(year, month, day);
    return D.iso(D.number(made)) === made ? made : null;
  }

  function parse_day(text, fallback) { var d = fromisoformat(text); return d === null ? fallback : d; }

  // [first day, last day] of a period; `sel` holds the month, quarter, year, from and to that the person chose. A choice
  // that is missing or invalid falls back to the current one; a custom range back to front is turned round.
  // @relation(ACT-0002, scope=function)
  function period(key, today, sel) {
    sel = sel || {};
    var options = choices(today), pick = {};
    Object.keys(options).forEach(function (k) {
      var v = own(sel, k) ? sel[k] : null;
      pick[k] = options[k].some(function (o) { return o[0] === v; }) ? v : options[k][0][0];
    });
    if (key === 'month') { var start = pick.month + '-01'; return [start, month_end(start)]; }
    if (key === 'quarter') {
      var p = pick.quarter.split('-Q'), first = D.make(+p[0], (+p[1] - 1) * 3 + 1, 1);
      return [first, month_end(month_start(first, -2))];
    }
    if (key === 'year') return [D.make(+pick.year, 1, 1), D.make(+pick.year, 12, 31)];
    if (key === 'custom') {
      var a = parse_day(own(sel, 'from') ? sel.from : null, D.add(today, -29)), b = parse_day(own(sel, 'to') ? sel.to : null, today);
      return b < a ? [b, a] : [a, b];
    }
    if (key === 'week' || key === 'prev') {
      var monday = D.add(today, -D.weekday(today) - (key === 'prev' ? 7 : 0));
      return [monday, D.add(monday, 6)];
    }
    return [D.add(today, -6), today]; // last7, and anything unknown
  }

  function grain_of(start, end) {
    var days = D.between(start, end) + 1;
    return days <= DAY_MAX ? 'day' : days <= WEEK_MAX ? 'week' : 'month';
  }

  // The bars of the summary: [first day, label, weekend].
  // @relation(ACT-0003, scope=function)
  function buckets(start, end, grain) {
    var out = [], d = start;
    if (grain === 'week') d = D.add(start, -D.weekday(start));
    else if (grain === 'month') d = start.slice(0, 8) + '01';
    while (d <= end) {
      if (grain === 'day') {
        out.push([d, DAY_NAMES[D.weekday(d)] + ' ' + dm(d), D.weekday(d) >= 5]);
        if (d === '9999-12-31') break;
        d = D.add(d, 1);
      } else if (grain === 'week') {
        out.push([d, 'Wk ' + dm(d), false]);
        if (D.number(d) + 7 > LAST) break;
        d = D.add(d, 7);
      } else {
        out.push([d, MONTH_NAMES[D.month(d) - 1].slice(0, 3) + ' ' + d.slice(0, 4), false]);
        if (d >= '9999-12-01') break;
        d = month_start(d, -1);
      }
    }
    return out;
  }

  // The bar of a day: the last whose first day is not after it (the first when none)
  function bucket_index(list, day) {
    var lo = 0, hi = list.length - 1, index = 0;
    while (lo <= hi) {
      var mid = (lo + hi) >> 1;
      if (list[mid][0] <= day) { index = mid; lo = mid + 1; } else hi = mid - 1;
    }
    return index;
  }

  // Who wrote an entry: the ref of its author, or the name kept with it (an author that no longer exists)
  function author_of(m, e) { var ref = C.personRef(m, e.author); return ref !== null ? ref : e.author_name || ''; }

  // Who wrote journal entries, is the focal point NP of a tender, manages a contract or has highlights, by name, sorted,
  // one name whatever its letter case (the report matches users ignoring it). Of two names that differ only in case,
  // the original keeps either (the order of a Python set); here the first in code point order.
  // @relation(ACT-0001, scope=function)
  function users(m) {
    var names = new Set();
    C.tenderEntries(m).forEach(function (x) { names.add(author_of(m, x.entry)); });
    m.contracts.forEach(function (c) { (c.journal || []).forEach(function (e) { names.add(author_of(m, e)); }); }); // ACT-0006
    m.tenders.forEach(function (t) { var r = C.personRef(m, t.focal_np); if (r !== null) names.add(r); });
    m.contracts.forEach(function (c) { var r = C.personRef(m, c.manager); if (r !== null) names.add(r); });
    m.highlights.forEach(function (h) { names.add(h.user); }); // ACT-0008
    var seen = new Set(), unique = [];
    C.sorted(Array.from(names).filter(Boolean), function (a, b) { return C.compareFolded(a, b) || D.compare(a, b); }).forEach(function (n) {
      var k = N.casefold(n);
      if (!seen.has(k)) { seen.add(k); unique.push(n); }
    });
    return unique;
  }

  // The user whose name matches the one given (ignoring case), else the first.
  function default_user(names, login) {
    var k = N.casefold(login || '');
    for (var i = 0; i < names.length; i++) if (N.casefold(names[i]) === k) return names[i];
    return names.length ? names[0] : '';
  }

  function state_of(code) { return own(W.STATES, code) ? W.label(code) : NO_STATE; }
  function tender_name(t) { return t.aka || C.tenderTitle(t); }
  function contract_name(c) { return c.aka || c.number || C.contractTitle(c); }
  var capitalize = function (s) { return s.charAt(0).toUpperCase() + s.slice(1); };
  // Matchers of the user, folded once (the name comes from the address and may be long): `same` ignores case as the
  // report does, `iexact` is Django's iexact, UPPER(a) = UPPER(b) in the database.
  function matcher(user) {
    var folded = N.casefold(user), upper = N.upper(user);
    return { same: function (a) { return N.casefold(a) === folded; }, iexact: function (a) { return a !== null && N.upper(a) === upper; } };
  }
  // The largest of 1 and the numbers (Math.max.apply fails on a long list)
  function top_of(values) { var top = 1; values.forEach(function (v) { if (v > top) top = v; }); return top; }

  // The Project Management section: the contracts the person wrote journal entries about in the period (counted in
  // per_bucket too) and the ones they manage with none (ACT-0006).
  // @relation(ACT-0006, scope=function)
  function contract_section(m, start, end, user, per_bucket, list) {
    var entries = [], match = matcher(user);
    m.contracts.forEach(function (c) {
      (c.journal || []).forEach(function (e) { if (e.date >= start && e.date <= end) entries.push({ contract: c, entry: e }); });
    });
    entries.sort(function (a, b) { return C.dateThenId(a.entry, b.entry); });
    var mine = user ? entries.filter(function (x) { return match.same(author_of(m, x.entry)); }) : [];
    var by_contract = new Map();
    mine.forEach(function (x) {
      per_bucket[bucket_index(list, x.entry.date)] += 1;
      if (!by_contract.has(x.contract.id)) by_contract.set(x.contract.id, [x.contract, []]);
      by_contract.get(x.contract.id)[1].push(x.entry);
    });
    var rows = C.sorted(by_contract.values(), function (a, b) {
      return CONTRACT_STATES.indexOf(M.contractState(a[0])) - CONTRACT_STATES.indexOf(M.contractState(b[0])) ||
        C.compareFolded(contract_name(a[0]), contract_name(b[0]));
    }).map(function (x) {
      var c = x[0];
      return { contract: c, name: contract_name(c), detail: C.supplierName(m, c), state: capitalize(M.contractState(c)),
        value: c.value === undefined ? null : c.value, ends: c.ends_on || null, count: x[1].length, pages: chunks(x[1], LINES_PER_SLIDE) };
    });
    var by_state = new Map();
    rows.forEach(function (row) {
      if (!by_state.has(row.state)) by_state.set(row.state, [0, 0]);
      by_state.get(row.state)[0] += row.count;
      by_state.get(row.state)[1] += 1;
    });
    var bars = C.sorted(by_state.entries(), function (a, b) {
      return CONTRACT_STATES.indexOf(a[0].toLowerCase()) - CONTRACT_STATES.indexOf(b[0].toLowerCase());
    }).map(function (kv) { return { label: kv[0] + ' (' + kv[1][1] + ' contract' + (kv[1][1] === 1 ? '' : 's') + ')', value: kv[1][0] }; });
    var idle = [];
    if (user) {
      C.contracts(m).forEach(function (c) {
        if (c.archived || c.real_ends_on || !match.iexact(C.personRef(m, c.manager)) || by_contract.has(c.id)) return;
        idle.push({ contract: c, name: contract_name(c), detail: C.supplierName(m, c), state: capitalize(M.contractState(c)), ends: c.ends_on || null });
      });
      idle = C.sorted(idle, function (a, b) { return C.compareFolded(a.name, b.name); });
    }
    return { rows: rows, entries: mine.length, bars: bars, idle: idle };
  }

  var width = function (value, top) { return D.round(value / top * 100, 1); };

  // The report of `user` for a period.
  // @relation(ACT-0001, scope=function)
  // @relation(ACT-0003, scope=function)
  // @relation(ACT-0007, scope=function)
  // @relation(ACT-0008, scope=function)
  function build(m, today, user, key, sel) {
    user = user || '';
    key = own(PERIODS, key) ? key : DEFAULT_PERIOD;
    var match = matcher(user);
    var range = period(key, today, sel), start = range[0], end = range[1];
    var grain = grain_of(start, end), list = buckets(start, end, grain);
    var per_bucket = list.map(function () { return 0; });

    var entries = C.tenderEntries(m).filter(function (x) { return x.entry.date >= start && x.entry.date <= end; });
    entries.sort(function (a, b) { return C.dateThenId(a.entry, b.entry); });
    var mine = user ? entries.filter(function (x) { return match.same(author_of(m, x.entry)); }) : [];
    var by_tender = new Map();
    mine.forEach(function (x) {
      per_bucket[bucket_index(list, x.entry.date)] += 1;
      C.entryTenders(m, x.tender, x.entry).forEach(function (t) { // an entry common to several lots counts in each
        if (!by_tender.has(t.id)) by_tender.set(t.id, [t, []]);
        by_tender.get(t.id)[1].push(x.entry);
      });
    });

    var order = Object.keys(W.STATES);
    var tender_rows = C.sorted(by_tender.values(), function (a, b) {
      var x = order.indexOf(a[0].state), y = order.indexOf(b[0].state);
      return (x < 0 ? 99 : x) - (y < 0 ? 99 : y) || C.compareFolded(tender_name(a[0]), tender_name(b[0]));
    }).map(function (x) {
      var t = x[0];
      return { tender: t, name: tender_name(t), detail: t.aka ? C.tenderTitle(t) : '', state: state_of(t.state),
        price_base: t.price_base === undefined ? null : t.price_base, due: t.state_due || null, count: x[1].length,
        pages: chunks(x[1], LINES_PER_SLIDE) };
    });

    var by_state = new Map();
    tender_rows.forEach(function (row) { by_state.set(row.state, (by_state.get(row.state) || 0) + row.count); });
    var labels = order.map(W.label);
    var rank = function (label) { var i = labels.indexOf(label); return i < 0 ? 99 : i; };
    var state_bars = C.sorted(by_state.entries(), function (a, b) { return rank(a[0]) - rank(b[0]); }).map(function (kv) {
      var n = tender_rows.filter(function (r) { return r.state === kv[0]; }).length;
      return { label: kv[0] + ' (' + n + ' tenders)', value: kv[1] };
    });
    var top = top_of(state_bars.map(function (b) { return b.value; }));

    // changes of state in the tenders the person is the focal point NP of (the events have no author)
    var events = [];
    if (user) {
      var zone = m.timeZone || 'Europe/Lisbon';
      var first = D.instant(start, '00:00:00', zone), last = D.instant(end, '23:59:59', zone);
      var found = [];
      m.tenders.forEach(function (t) {
        if (!match.iexact(C.personRef(m, t.focal_np))) return;
        (t.events || []).forEach(function (ev) { if (ev.to_state && ev.at >= first && ev.at <= last) found.push([t, ev]); });
      });
      found.sort(function (a, b) { return (a[1].at < b[1].at ? -1 : a[1].at > b[1].at ? 1 : 0) || C.byId(a[1], b[1]); });
      events = found.map(function (x) {
        return { date: D.parts(x[1].at, zone).date, tender: x[0], name: tender_name(x[0]),
          from: x[1].from_state ? state_of(x[1].from_state) : '?', to: state_of(x[1].to_state) };
      });
    }

    var idle = [];
    if (user) {
      C.tenders(m).forEach(function (t) {
        if (t.archived || !match.iexact(C.personRef(m, t.focal_np)) || W.is_closed(t.state) || by_tender.has(t.id)) return;
        idle.push({ tender: t, name: tender_name(t), detail: t.aka ? C.tenderTitle(t) : '', state: state_of(t.state), due: t.state_due || null });
      });
      idle = C.sorted(idle, function (a, b) { return C.compareFolded(a.name, b.name); });
    }

    // independent of the tenders and contracts (ACT-0008)
    var notes = user ? C.sorted(m.highlights.filter(function (h) { return h.date >= start && h.date <= end && match.same(h.user); }), C.dateThenId) : [];

    var pm = contract_section(m, start, end, user, per_bucket, list);
    var top_pm = top_of(pm.bars.map(function (b) { return b.value; }));
    var maximum = top_of(per_bucket);
    return {
      user: user, key: key, start: start, end: end, grain: grain,
      summary: { tenders: tender_rows.length, entries: mine.length, changes: events.length, contracts: pm.rows.length,
        contract_entries: pm.entries, total_entries: mine.length + pm.entries },
      highlights: chunks(notes, LINES_PER_SLIDE), highlights_count: notes.length,
      highlights_title: WEEKLY.indexOf(key) >= 0 ? 'Highlights of the week' : 'Highlights',
      contracts: pm.rows,
      contract_bars: pm.bars.map(function (b) { return Object.assign({}, b, { width: width(b.value, top_pm) }); }),
      contract_idle: chunks(pm.idle, LINES_PER_SLIDE), contract_idle_count: pm.idle.length,
      bars: list.map(function (b, i) { return { label: b[1], value: per_bucket[i], weekend: b[2], width: width(per_bucket[i], maximum) }; }),
      state_bars: state_bars.map(function (b) { return Object.assign({}, b, { width: width(b.value, top) }); }),
      tenders: tender_rows,
      events: chunks(events, LINES_PER_SLIDE),
      idle: chunks(idle, LINES_PER_SLIDE), idle_count: idle.length
    };
  }

  return { PERIODS: PERIODS, DEFAULT_PERIOD: DEFAULT_PERIOD, WEEKLY: WEEKLY, LINES_PER_SLIDE: LINES_PER_SLIDE, NO_STATE: NO_STATE,
    CONTRACT_STATES: CONTRACT_STATES, chunks: chunks, choices: choices, fromisoformat: fromisoformat, period: period, buckets: buckets,
    author_of: author_of, users: users, default_user: default_user, build: build };
});
