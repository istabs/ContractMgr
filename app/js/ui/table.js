/*
 * The sortable, filterable and paged table of the list pages, as the original's lists build it (contracts/list.html,
 * lookup_list.html, _sort_header.html). Pure: it reads the route and returns markup, so Node tests it. Its state is
 * in the route's query, as the original keeps it in the address: "sort" (up to three keys, "-" for descending:
 * list-sorting.js), "q" (the search box), "page" (a number, or "all"), so that a reload and "‹ Back" keep it.
 *
 *   state(route, columns)                {keys, q, page}
 *   order(list, rows, keys)              the rows in the original's order: list-orders.js for its lists (contracts,
 *                                        tenders, suppliers, people, titles), with the collations of the original
 *   search(rows, q, textsOf)             the rows each of whose words is in one of textsOf(row), ignoring case as
 *                                        PostgreSQL's icontains (UPPER(x) LIKE UPPER('%word%'))
 *   paginate(rows, page, size, maxAll)   {rows, page, pages, count, all, capped} as Django's Paginator.get_page
 *   headers(route, keys, columns, numeric)  [columns, clearSortHref] with the route's hash addresses
 *   sortHeader(column)                   the <th> of _sort_header.html
 *   filterBox(route, opts)               the search form (<form class="filters" data-form="table-filter">)
 *   pager(route, paged)                  the <nav class="pager"> of list.html
 *   table(opts)                          a complete <table class="data">, with headers, rows and an empty text
 */
// @relation(CTR-0011, scope=file)
// @relation(CTR-0020, scope=file)
// @relation(CTR-0003, scope=file)
// @relation(UI-0008, scope=file)
// @relation(STO-0019, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('./html.js') : root.CM.html, node ? require('./router.js') : root.CM.router,
    node ? require('../domain/list-sorting.js') : root.CM.listSorting, node ? require('../domain/list-orders.js') : root.CM.listOrders,
    node ? require('../domain/names.js') : root.CM.names, node ? require('../util.js') : root.CM.util,
    node ? require('../domain/days.js') : root.CM.days);
  if (node) module.exports = api;
  else (root.CM = root.CM || {}).table = api;
})(typeof self !== 'undefined' ? self : globalThis, function (H, R, LS, LO, N, U, D) {
  'use strict';

  var html = H.html;
  var PAGE_SIZE = 50; // contracts/views.py and tenders/views.py PAGE_SIZE
  var MAX_ALL = 2000; // "Show all" shows at most this many (CTR-0003)

  // @relation(CTR-0011, scope=function)
  function state(route, columns) {
    return { keys: LS.parse_sort(R.get(route.query, 'sort'), columns), q: U.collapse(R.get(route.query, 'q')), page: R.get(route.query, 'page') };
  }

  // @relation(STO-0019, scope=function)
  function order(list, rows, keys) { return LO.order(list, rows, keys); }

  // @relation(CTR-0003, scope=function)
  function search(rows, q, textsOf) {
    var words = U.collapse(q === null || q === undefined ? '' : String(q)).split(' ').filter(Boolean).map(N.upper);
    if (!words.length) return rows.slice();
    return rows.filter(function (row) {
      var texts = textsOf(row).filter(function (t) { return t !== null && t !== undefined; }).map(function (t) { return N.upper(String(t)); });
      return words.every(function (w) { return texts.some(function (t) { return t.indexOf(w) >= 0; }); });
    });
  }

  // Django's Paginator.get_page, with the original's rules for the number asked: "all" (any case, blanks around)
  // shows every row up to maxAll; a page that is not a positive whole number is the first; past the last, the last.
  // The number is read as Python's isdigit() and int() read it: decimal digits of any script ("٢" is 2).
  // @relation(CTR-0003, scope=function)
  function paginate(rows, page, size, maxAll) {
    size = size || PAGE_SIZE;
    maxAll = maxAll || MAX_ALL;
    var count = rows.length, wanted = String(page === null || page === undefined ? '' : page);
    if (wanted.trim().toLowerCase() === 'all') {
      return { rows: rows.slice(0, maxAll), page: null, pages: Math.max(1, Math.ceil(count / size)), count: count, all: true, capped: count > maxAll };
    }
    var pages = Math.max(1, Math.ceil(count / size));
    var n = /^\p{Nd}+$/u.test(wanted) ? D.digits(wanted) : 0;
    if (!(n >= 1)) n = 1;
    if (n > pages) n = pages;
    return { rows: rows.slice((n - 1) * size, n * size), page: n, pages: pages, count: count, all: false, capped: false };
  }

  // The headers of list-sorting.js, whose addresses ("?sort=...") become the route's ("#/path?sort=...").
  // @relation(CTR-0011, scope=function)
  function headers(route, keys, columns, numeric) {
    var r = LS.headers(R.writeQuery(route.query), keys, columns, numeric);
    var to = function (h) { return h === null ? null : '#' + route.path + (h === '?' ? '' : h); };
    var cols = r[0].map(function (c) {
      return Object.assign({}, c, { href: to(c.href), asc_href: to(c.asc_href), desc_href: to(c.desc_href), remove_href: to(c.remove_href) });
    });
    return [cols, to(r[1])];
  }

  // contracts/_sort_header.html
  // @relation(UI-0008, scope=function)
  // @relation(CTR-0020, scope=function)
  function sortHeader(col) {
    var lower = col.label.toLowerCase(), added = col.direction ? '' : ', added to the sort';
    return html`<th scope="col"${H.attr('class', col.num && 'num')}${H.attr('aria-sort', col.aria)}>
  ${col.before || ''}<a class="sort" href="${col.href}" title="Sort by ${lower}">${col.label}</a>
  <span class="sort-dirs"><a class="sort-up${col.direction === 'asc' ? ' is-on' : ''}" href="${col.asc_href}" title="${col.label} ascending${added}" aria-label="${col.label} ascending">&#9652;</a><a class="sort-down${col.direction === 'desc' ? ' is-on' : ''}" href="${col.desc_href}" title="${col.label} descending${added}" aria-label="${col.label} descending">&#9662;</a></span>
  ${col.direction ? html`<span class="sort-mark" title="${col.direction === 'asc' ? 'Ascending' : 'Descending'}${col.priority ? ', key ' + col.priority : ''}">${col.direction === 'asc' ? '▲' : '▼'}${col.priority ? html`<sup>${col.priority}</sup>` : ''}</span><a class="sort-remove" href="${col.remove_href}" title="Remove ${lower} from the sort" aria-label="Remove ${lower} from the sort">×</a>` : ''}
</th>`;
  }

  // The search box of list.html: submitting it sets "q" and keeps the sort (the shell turns the form into the route's
  // address: data-form="table-filter"). opts: {q, placeholder, label, extra: SafeHtml of more filters, clear: href}
  function filterBox(route, opts) {
    opts = opts || {};
    return html`<form class="filters" data-form="table-filter" role="search">
  <input type="search" name="q" value="${opts.q || ''}" placeholder="${opts.placeholder || 'Search'}" aria-label="${opts.label || 'Search'}">
  ${opts.extra || ''}
  <button type="submit">Filter</button>
  <a href="${opts.clear || '#' + route.path}">Clear</a>
</form>`;
  }

  // list.html's pager: nothing when everything fits on one page.
  // @relation(CTR-0003, scope=function)
  function pager(route, paged, maxAll) {
    maxAll = maxAll || MAX_ALL;
    var at = function (page) { return R.withQuery(route, { page: page }, true); };
    if (paged.all) {
      return html`<nav class="pager" aria-label="Pages">
  <span>All ${paged.rows.length} shown${paged.capped ? `, the first ${maxAll} of ${paged.count}: narrow the filters to see the others` : ''}</span>
  <a href="${R.withQuery(route, {})}">Show in pages</a>
</nav>`;
    }
    if (paged.pages <= 1) return html``;
    return html`<nav class="pager" aria-label="Pages">
  ${paged.page > 1 ? html`<a href="${at(paged.page - 1)}">‹ Previous</a>` : ''}
  <span>Page ${paged.page} of ${paged.pages}</span>
  ${paged.page < paged.pages ? html`<a href="${at(paged.page + 1)}">Next ›</a>` : ''}
  <a href="${at('all')}">Show all ${paged.count}</a>
</nav>`;
  }

  // A <table class="data">: opts {columns (from headers), rows, row: r -> SafeHtml (<tr>...</tr>), after: SafeHtml of
  // more header cells (the empty <th> of the action column), id, empty: text when there is no row}.
  function table(opts) {
    if (!opts.rows.length) return html`<p class="muted">${opts.empty || 'Nothing here yet.'}</p>`;
    return html`<table class="data"${H.attr('id', opts.id)}>
  <thead><tr>
    ${opts.columns.map(sortHeader)}
    ${opts.after || ''}
  </tr></thead>
  <tbody>
  ${opts.rows.map(opts.row)}
  </tbody>
</table>`;
  }

  return { PAGE_SIZE: PAGE_SIZE, MAX_ALL: MAX_ALL, state: state, order: order, search: search, paginate: paginate, headers: headers,
    sortHeader: sortHeader, filterBox: filterBox, pager: pager, table: table };
});
