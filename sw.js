// @relation(UI-0015, scope=file)
// @relation(UI-0028, scope=file)
// @relation(UI-0029, scope=file)
/* Service worker: the application's own files from the cache of this version, the network only for one it does not
 * have, so that the page starts without waiting for the network (UI-0029). It keeps only those files, listed below
 * (tests/shell.test.js checks the list against index.html); never anything of the data folder.
 * BUILD is the fingerprint of those files (npm run stamp, tools/stamp.js; tests/pwa.test.js fails while it is stale):
 * a change to any file changes this file, so the browser installs the new worker, which replaces the old cache.
 * At the end it also answers the buttons of a notification, and shows what came due while no page was open. */
var BUILD = 'fa6476c2ce899386';
var CACHE = 'contractmgr-' + BUILD;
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
  'app/css/dashboard.css',
  'app/css/tasks.css',
  'app/css/gantt-scopes.css',
  'app/css/budget.css',
  'app/css/priority-map.css',
  'app/css/activity.css',
  'app/css/durations.css',
  'app/css/workflow.css',
  'app/js/theme.js',
  'vendor/smol-toml/smol-toml.js',
  'app/js/version.js',
  'app/js/build.js',
  'app/js/util.js',
  'app/js/plan-edit-core.js',
  'app/js/gantt-core.js',
  'app/js/budget-core.js',
  'app/js/priority-core.js',
  'app/js/activity-core.js',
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
  'app/js/domain/sync.js',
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
  'app/js/services/sync.js',
  'app/js/example-data.js',
  'app/js/toast.js',
  'app/js/row-link.js',
  'app/js/scope-tree.js',
  'app/js/scope-dnd.js',
  'app/js/people-grid-core.js',
  'app/js/people-grid.js',
  'app/js/tender-dates-core.js',
  'app/js/tender-dates.js',
  'app/js/ui/html.js',
  'app/js/ui/router.js',
  'app/js/ui/who.js',
  'app/js/ui/errors.js',
  'app/js/ui/table.js',
  'app/js/ui/forms.js',
  'app/js/ui/dialog.js',
  'app/js/ui/detail-panel.js',
  'app/js/ui/folders.js',
  'app/js/ui/wabs-folder.js',
  'app/js/ui/tasks-folder.js',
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
  'app/js/gantt-scopes.js',
  'app/js/budget.js',
  'app/js/priority-map.js',
  'app/js/activity.js',
  'app/js/ui/pages/todos.js',
  'app/js/tabs-bridge.js',
  'app/js/domain/tasks/status.js',
  'app/js/domain/tasks/recurrence.js',
  'app/js/domain/tasks/board.js',
  'app/js/domain/tasks/calendar.js',
  'app/js/domain/tasks/filters.js',
  'app/js/domain/tasks/links.js',
  'app/js/domain/tasks/journal.js',
  'app/js/domain/tasks/quick-add.js',
  'app/js/domain/tasks/alerts-plan.js',
  'app/js/domain/tasks/ics.js',
  'app/js/domain/tasks/demo-dates.js',
  'app/js/idb.js',
  'app/js/alerts-device.js',
  'app/js/services/task-common.js',
  'app/js/services/tasks.js',
  'app/js/services/lists.js',
  'app/js/services/todo-tasks.js',
  'app/js/services/alerts.js',
  'app/js/ui/drag.js',
  'app/js/ui/pages/task-views.js',
  'app/js/ui/pages/record-tasks.js',
  'app/js/ui/pages/task-lists.js',
  'app/js/ui/pages/task-form.js',
  'app/js/ui/pages/board.js',
  'app/js/ui/pages/calendar.js',
  'app/js/ui/pages/lists.js',
  'app/js/ui/pages/alerts.js',
  'app/js/tabs-pages.js',
  'app/js/alerts.js',
  'app/js/ui/pages/tender-sync.js',
  'app/js/ui/pages/tender-dates.js',
  'app/js/ui/pages/procedure-types.js',
  'app/js/ui/pages/reports.js',
  'app/js/main.js',
  'app/js/sw-register.js',
  'assets/icons/icon-192.png',
  'assets/icons/icon-512.png',
  'assets/icons/icon-maskable-512.png'
];

// The files are asked of the server, not of the browser's HTTP cache (a published site lets it keep them for minutes):
// what is kept, and what an open page receives, is what the server has now.
// @relation(UI-0028, scope=function)
function fresh(url, mode) { return new Request(url, { cache: mode, credentials: 'same-origin' }); }

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE)
    .then(function (c) { return c.addAll(FILES.map(function (f) { return fresh(f, 'reload'); })); })
    .then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys()
    .then(function (keys) { return Promise.all(keys.filter(function (k) { return k !== CACHE && k.indexOf('contractmgr-') === 0; }).map(function (k) { return caches.delete(k); })); })
    .then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  var path = url.pathname.slice(new URL('./', location.href).pathname.length);
  if (FILES.indexOf(path || './') < 0) return;
  // the cache of this version only: never a file of another version, so the page runs one version whole (UI-0028)
  // @relation(UI-0029, scope=function)
  e.respondWith(caches.open(CACHE).then(function (c) {
    return c.match(req, { ignoreSearch: true }).then(function (hit) {
      return hit || fetch(fresh(req.url, 'no-cache')).then(function (res) {
        if (res.ok) c.put(req, res.clone());
        return res;
      });
    });
  }));
});
// The page asks which version this worker brings (app/js/sw-register.js): the answer is BUILD, nothing else.
// @relation(UI-0028, scope=function)
self.addEventListener('message', function (e) {
  if (e.data === 'build' && e.ports && e.ports[0]) e.ports[0].postMessage(BUILD);
});

/* ---------- alerts ---------- */

// Reminders that came due while no page is open, and the buttons of a notification (from TABS, ../TABS/sw.js). The
// code that decides about them is the page's own, so that the two never differ. Where the worker can't load scripts (a
// test of the files it keeps) there are no alerts.
// @relation(ALR-0008, scope=file)
// @relation(ALR-0010, scope=file)
// @relation(SEC-0006, scope=file)
if (typeof importScripts === 'function') {
  importScripts('app/js/util.js', 'app/js/domain/days.js');
  self.TABS = { util: self.CM.util, days: self.CM.days }; // what the files below ask of TABS's namespace
  importScripts('app/js/domain/tasks/status.js', 'app/js/domain/tasks/alerts-plan.js', 'app/js/idb.js', 'app/js/alerts-device.js');
}

// The browser wakes the worker now and then (it decides when, hours apart): what came due since is shown from the
// snapshot the page left. An open page has already counted what it showed, so nothing comes twice.
// @relation(ALR-0010, scope=function)
async function showDue() {
  var V = TABS.alertsDevice, kept = await TABS.idb.get(V.SNAPSHOT);
  if (!kept || !Array.isArray(kept.alerts) || !self.Notification || Notification.permission !== 'granted') return;
  var found = await V.claim(TABS.idb, kept.folder, kept.alerts, new Date(), { can: true });
  await Promise.all(V.notices(found.show, kept.folder, false).map(function (n) { return self.registration.showNotification(n[0], n[1]); }));
}
self.addEventListener('periodicsync', function (e) {
  if (e.tag === TABS.alertsDevice.SYNC) e.waitUntil(showDue());
});

// What a page shows: 'here' (the folder of the notification), 'closed' (that folder, without its reminders), 'none' (the start view), 'other', or null when it does not
// answer (a tab the browser put to sleep).
function which(client, folder) {
  return new Promise(function (resolve) {
    var channel = new MessageChannel();
    channel.port1.onmessage = function (e) { resolve(e.data); };
    setTimeout(function () { resolve(null); }, 500);
    client.postMessage({ cm: 'which', folder: folder }, [channel.port2]);
  });
}
// The open pages of the application (the demonstration, or a folder), and what each answers.
async function pagesFor(data) {
  var all = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).filter(function (c) {
    return c.url.indexOf(self.registration.scope) === 0 && new URL(c.url).searchParams.has('demo') === !!data.demo;
  });
  var says = await Promise.all(all.map(function (c) { return which(c, data.folder); }));
  return { all: all, first: function (answer) { return all[says.indexOf(answer)] || null; } };
}

// Open: the page that shows the folder, else one on its start view, else a new one.
// @relation(ALR-0008, scope=function)
async function openFrom(data) {
  // only an address of the application, whatever the notification carries (SEC-0006)
  var hash = typeof data.hash === 'string' && data.hash.indexOf('#/') === 0 ? data.hash : '#/';
  var pages = await pagesFor(data), page = pages.first('here') || pages.first('closed') || pages.first('none');
  if (!page) { await self.clients.openWindow(self.registration.scope + (data.demo ? '?demo' : '') + hash); return; }
  await page.focus();
  page.postMessage({ cm: 'open', hash: hash });
}
// Snooze: by the page that shows the folder, which sets its clock; with none open, noted for the next look.
// @relation(ALR-0007, scope=function)
async function snoozeFrom(data) {
  var V = TABS.alertsDevice, now = new Date(), until = new Date(now.getTime() + V.SNOOZE * 60000);
  var page = (await pagesFor(data)).first('here');
  if (page) page.postMessage({ cm: 'snooze', key: data.key, alert: data.alert });
  else if (!data.demo) {
    await V.change(TABS.idb, data.folder, now, function (r) { return V.putOff(r, data.key, until, now); });
    await TABS.idb.update(V.SNAPSHOT, function (kept) { return V.withAlert(kept, data.folder, data.alert); });
  }
}
self.addEventListener('notificationclick', function (e) {
  var data = e.notification.data;
  e.notification.close();
  if (!data) return;
  e.waitUntil(e.action === 'snooze' && data.key ? snoozeFrom(data) : openFrom(data));
});
