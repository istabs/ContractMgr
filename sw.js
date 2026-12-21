// @relation(UI-0015, scope=file)
/* Service worker: network first, the cache when the network is down. It keeps only the application's own files,
 * listed below (tests/shell.test.js checks the list against index.html); never anything of the data folder. */
var CACHE = 'contractmgr-m8a'; // a new name when the list changes, so the old cache is dropped
var FILES = [
  './',
  'index.html',
  'assets/icons/favicon.svg',
  'assets/icons/favicon-32.png',
  'assets/icons/apple-touch-icon.png',
  'manifest.webmanifest',
  'app/css/app.css',
  'app/css/toast.css',
  'app/css/scope-collapse.css',
  'app/css/scope-dnd.css',
  'app/css/shell.css',
  'app/js/theme.js',
  'vendor/smol-toml/smol-toml.js',
  'app/js/version.js',
  'app/js/util.js',
  'app/js/plan-edit-core.js',
  'app/js/return-to-core.js',
  'app/js/richtext-core.js',
  'app/js/journal-link-core.js',
  'app/js/domain/days.js',
  'app/js/domain/collation-data.js',
  'app/js/domain/fold-data.js',
  'app/js/domain/names.js',
  'app/js/domain/formats.js',
  'app/js/domain/money.js',
  'app/js/domain/workflow.js',
  'app/js/domain/replanning.js',
  'app/js/domain/forecast.js',
  'app/js/domain/execution.js',
  'app/js/domain/budgeting.js',
  'app/js/domain/entities-data.js',
  'app/js/domain/richtext.js',
  'app/js/domain/journal-links.js',
  'app/js/domain/journal-events.js',
  'app/js/domain/todos.js',
  'app/js/domain/list-sorting.js',
  'app/js/toml-io.js',
  'app/js/model.js',
  'app/js/domain/list-orders.js',
  'app/js/domain/by-year.js',
  'app/js/domain/price-chart.js',
  'app/js/domain/tender-gantt.js',
  'app/js/domain/workflow-map.js',
  'app/js/domain/reports/common.js',
  'app/js/domain/reports/dashboard.js',
  'app/js/domain/reports/gantt.js',
  'app/js/domain/reports/budget.js',
  'app/js/domain/reports/priority.js',
  'app/js/domain/reports/durations.js',
  'app/js/domain/reports/activity.js',
  'app/js/domain/reports/workflow.js',
  'app/js/storage.js',
  'app/js/repo.js',
  'app/js/services/common.js',
  'app/js/services/journal.js',
  'app/js/services/lookups.js',
  'app/js/services/scopes.js',
  'app/js/services/contracts.js',
  'app/js/services/tenders.js',
  'app/js/services/highlights.js',
  'app/js/services/todos.js',
  'app/js/services/settings.js',
  'app/js/example-data.js',
  'app/js/toast.js',
  'app/js/row-link.js',
  'app/js/scope-tree.js',
  'app/js/scope-dnd.js',
  'app/js/people-grid-core.js',
  'app/js/people-grid.js',
  'app/js/ui/html.js',
  'app/js/ui/router.js',
  'app/js/ui/who.js',
  'app/js/ui/errors.js',
  'app/js/ui/table.js',
  'app/js/ui/forms.js',
  'app/js/ui/dialog.js',
  'app/js/ui/detail-panel.js',
  'app/js/ui/folders.js',
  'app/js/ui/pictures.js',
  'app/js/ui/pages/shell-pages.js',
  'app/js/ui/pages/settings.js',
  'app/js/ui/pages/suppliers.js',
  'app/js/ui/pages/scopes.js',
  'app/js/ui/pages/people.js',
  'app/js/ui/pages/journal.js',
  'app/js/ui/pages/notes-editor.js',
  'app/js/ui/pages/contracts.js',
  'app/js/ui/pages/tenders.js',
  'app/js/plan-edit.js',
  'app/js/ui/pages/todos.js',
  'app/js/ui/pages/procedure-types.js',
  'app/js/main.js',
  'app/js/sw-register.js',
  'assets/icons/icon-192.png',
  'assets/icons/icon-512.png',
  'assets/icons/icon-maskable-512.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys()
    .then(function (keys) { return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); })); })
    .then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  var path = url.pathname.slice(new URL('./', location.href).pathname.length);
  if (FILES.indexOf(path || './') < 0) return;
  e.respondWith(fetch(req).then(function (res) {
    if (res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(req, copy); }); }
    return res;
  }).catch(function () { return caches.match(req, { ignoreSearch: true }); }));
});
