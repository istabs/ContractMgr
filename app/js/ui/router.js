/*
 * The routes of the page: one table, read from the address's hash so that it works on file:// (no History API is
 * needed for anything to be right). A route's path is the original's path without /t/<slug>/, so the addresses read
 * the same and journal links (#/contracts/12, #/contracts/suppliers) are routes; its name is the original's URL name
 * (contracts:supplier-detail, tenant-settings...). Architecture.md lists them.
 *
 *   parse(hash)                {name, params, query, path, url}: query is a Map name -> [values] read as Django's
 *                              QueryDict reads it; url is path + "?" + query (what return-to-core.js remembers)
 *   href(name, params, query)  "#/contracts/suppliers/12?sort=name": params escaped, a missing one an Error
 *   withQuery(route, changes)  the hash of the same route with some query values set ([] or null removes one)
 *
 * An unknown path, a malformed escape, or an id that is not one, gives the route 'notfound'. A trailing "/" is
 * accepted, as the original's addresses end with one.
 */
// @relation(UI-0014, scope=file)
// @relation(UI-0019, scope=file)
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.CM = root.CM || {}).router = api;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  // [name, path, milestone of its page]. Order matters: a fixed segment ("new", "suppliers") comes before ":id".
  var ROUTES = [
    ['home', '/', 'M8b'], // the Dashboard (tenant-home)
    ['tenant-settings', '/settings', 'M5'],
    ['problems', '/problems', 'M5'], // new: the problems of the data folder
    ['activity', '/activity', 'M8b'],
    ['activity-highlights', '/activity/highlights', 'M8b'],
    ['activity-highlight-edit', '/activity/highlights/:id/edit', 'M8b'],
    ['budget', '/budget', 'M8b'],
    ['durations', '/durations', 'M8b'],
    ['fulfilment', '/fulfilment', 'M8b'],
    ['gantt', '/gantt', 'M8b'],
    ['priority', '/priority', 'M8b'],
    ['workflow', '/workflow', 'M8b'],
    ['scopes:tree', '/scopes', 'M6a'],
    ['scopes:detail', '/scopes/:id', 'M6a'],
    ['contracts:list', '/contracts', 'M6b'],
    ['contracts:create', '/contracts/new', 'M6b'],
    ['contracts:suppliers', '/contracts/suppliers', 'M5'],
    ['contracts:supplier-new', '/contracts/suppliers/new', 'M5'],
    ['contracts:supplier-detail', '/contracts/suppliers/:id', 'M5'],
    ['contracts:supplier-edit', '/contracts/suppliers/:id/edit', 'M5'],
    ['contracts:people', '/contracts/people', 'M6a'],
    ['contracts:person-new', '/contracts/people/new', 'M6a'],
    ['contracts:person-edit', '/contracts/people/:id/edit', 'M6a'],
    ['contracts:titles', '/contracts/titles', 'M6a'],
    ['contracts:title-new', '/contracts/titles/new', 'M6a'],
    ['contracts:title-edit', '/contracts/titles/:id/edit', 'M6a'],
    ['contracts:detail', '/contracts/:id', 'M6b'],
    ['contracts:edit', '/contracts/:id/edit', 'M6b'],
    ['contracts:journal-add', '/contracts/:id/journal/new', 'M6c'],
    ['contracts:journal-edit', '/contracts/:id/journal/:entry/edit', 'M6c'],
    ['contracts:event-edit', '/contracts/:id/journal/event/:event/edit', 'M6c'],
    ['contracts:journal-notes', '/contracts/:id/journal/:entry/notes', 'M6c'],
    ['tenders:list', '/tenders', 'M6c'],
    ['tenders:create', '/tenders/new', 'M6c'],
    ['tenders:sync', '/tenders/sync', 'S3'],
    ['tenders:dates', '/tenders/dates', 'M10'], // new: the grid of real dates (TND-0032)
    ['tenders:types', '/tenders/types', 'M6a'],
    ['tenders:type-new', '/tenders/types/new', 'M6a'],
    ['tenders:type-edit', '/tenders/types/:id/edit', 'M6a'],
    ['tenders:detail', '/tenders/:id', 'M6c'],
    ['tenders:edit', '/tenders/:id/edit', 'M6c'],
    ['tenders:journal-add', '/tenders/:id/journal/new', 'M6c'],
    ['tenders:journal-edit', '/tenders/:id/journal/:entry/edit', 'M6c'],
    ['tenders:event-edit', '/tenders/:id/journal/event/:event/edit', 'M6c'],
    ['tenders:journal-notes', '/tenders/:id/journal/:entry/notes', 'M6c'],
    ['todos:list', '/todos', 'M6c'],
    ['todos:move', '/todos/move', 'T5'],
    // the pages of the tasks, under TABS's names, which its pages ask for; #/ is the Dashboard, so Today is #/today
    ['alerts', '/alerts', 'T6'],
    ['today', '/today', 'T3'],
    ['upcoming', '/upcoming', 'T3'],
    ['overdue', '/overdue', 'T3'],
    ['done', '/done', 'T3'],
    ['tasks:list', '/tasks', 'T3'],
    ['tasks:create', '/tasks/new', 'T3'],
    ['tasks:detail', '/tasks/:id', 'T3'],
    ['tasks:edit', '/tasks/:id/edit', 'T3'],
    ['board', '/board', 'T3'],
    ['calendar', '/calendar', 'T3'],
    ['lists:list', '/lists', 'T3'],
    ['lists:create', '/lists/new', 'T3'],
    ['lists:edit', '/lists/:id/edit', 'T3']
  ].map(function (r) { return { name: r[0], path: r[1], milestone: r[2], parts: r[1].split('/').filter(Boolean) }; });

  var BY_NAME = Object.create(null);
  ROUTES.forEach(function (r) { BY_NAME[r.name] = r; });

  // An id of a record (STO-0012): what a parameter of a route must be.
  var ID = /^[a-z0-9][a-z0-9-]{0,39}$/;

  // The query string as Django's QueryDict reads it ("+" is a space; a malformed escape is kept as written).
  function decode(s) {
    s = s.replace(/\+/g, ' ');
    try { return decodeURIComponent(s); } catch (e) { return s; }
  }
  function encode(s) {
    s = String(s).replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '\uFFFD');
    return encodeURIComponent(s).replace(/[!'()*]/g, function (c) { return '%' + c.charCodeAt(0).toString(16).toUpperCase(); }).replace(/%20/g, '+');
  }
  function readQuery(text) {
    var q = new Map();
    String(text || '').split('&').forEach(function (piece) {
      if (!piece) return;
      var at = piece.indexOf('='), name = decode(at < 0 ? piece : piece.slice(0, at)), value = at < 0 ? '' : decode(piece.slice(at + 1));
      if (!q.has(name)) q.set(name, []);
      q.get(name).push(value);
    });
    return q;
  }
  function writeQuery(q) {
    var out = [];
    q.forEach(function (values, name) { values.forEach(function (v) { out.push(encode(name) + '=' + encode(v)); }); });
    return out.join('&');
  }
  // The first value of `name` in a query Map, or '' (Django's QueryDict.get with a default of '').
  function get(q, name) { var v = q && q.get(name); return v && v.length ? v[v.length - 1] : ''; }

  function notFound(path, query) { return { name: 'notfound', params: {}, query: query, path: path, url: path + (query.size ? '?' + writeQuery(query) : '') }; }

  // @relation(UI-0014, scope=function)
  function parse(hash) {
    var text = String(hash === null || hash === undefined ? '' : hash).replace(/^#/, '');
    var at = text.indexOf('?'), path = at < 0 ? text : text.slice(0, at), query = readQuery(at < 0 ? '' : text.slice(at + 1));
    if (path === '') path = '/';
    if (path.charAt(0) !== '/') return notFound('/' + path, query);
    var parts;
    try { parts = path.split('/').filter(Boolean).map(decodeURIComponent); } catch (e) { return notFound(path, query); }
    var clean = '/' + parts.map(encodeURIComponent).join('/');
    for (var i = 0; i < ROUTES.length; i++) {
      var r = ROUTES[i];
      if (r.parts.length !== parts.length) continue;
      var params = {}, ok = true;
      for (var k = 0; k < parts.length && ok; k++) {
        if (r.parts[k].charAt(0) === ':') {
          if (ID.test(parts[k])) params[r.parts[k].slice(1)] = parts[k]; else ok = false;
        } else if (r.parts[k] !== parts[k]) ok = false;
      }
      if (ok) {
        var q = writeQuery(query);
        return { name: r.name, params: params, query: query, path: clean, url: clean + (q ? '?' + q : '') };
      }
    }
    return notFound(clean, query);
  }

  // `query`: a Map or a plain object name -> value or [values]; empty values are left out.
  function toMap(query) {
    if (query instanceof Map) return query;
    var q = new Map();
    Object.keys(query || {}).forEach(function (k) {
      var v = query[k], list = Array.isArray(v) ? v : [v];
      list = list.filter(function (x) { return x !== null && x !== undefined && x !== ''; }).map(String);
      if (list.length) q.set(k, list);
    });
    return q;
  }

  // Names the task pages ask for that are pages of another name here: a person is a person of the contracts.
  // @relation(INT-0001, scope=line)
  var ALIASES = { 'people:list': 'contracts:people', 'people:edit': 'contracts:person-edit' };

  function href(name, params, query) {
    var r = BY_NAME[Object.prototype.hasOwnProperty.call(ALIASES, name) ? ALIASES[name] : name];
    if (!r) throw new Error('No route ' + name);
    var path = '/' + r.parts.map(function (p) {
      if (p.charAt(0) !== ':') return p;
      var v = params && Object.prototype.hasOwnProperty.call(params, p.slice(1)) ? params[p.slice(1)] : undefined;
      if (v === undefined || v === null || v === '') throw new Error('Route ' + name + ' needs ' + p.slice(1));
      return encodeURIComponent(String(v));
    }).join('/');
    var q = writeQuery(toMap(query));
    return '#' + path + (q ? '?' + q : '');
  }

  // The same route with query values changed: {name: value | [values] | null}. "page" is dropped unless set, as the
  // original's sort and filter links drop it.
  function withQuery(route, changes, keepPage) {
    var q = new Map(route.query);
    if (!keepPage) q.delete('page');
    Object.keys(changes || {}).forEach(function (k) {
      var v = changes[k], list = v === null || v === undefined ? [] : (Array.isArray(v) ? v : [v]).map(String).filter(function (x) { return x !== ''; });
      if (list.length) q.set(k, list); else q.delete(k);
    });
    var text = writeQuery(q);
    return '#' + route.path + (text ? '?' + text : '');
  }

  function routeOf(name) { return BY_NAME[name] || null; }

  return { ROUTES: ROUTES, parse: parse, href: href, withQuery: withQuery, readQuery: readQuery, writeQuery: writeQuery,
    get: get, routeOf: routeOf, ID: ID };
});
