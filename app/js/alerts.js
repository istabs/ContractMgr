/*
 * Alerts while the application is open (DOM): looks for what came due when its moment comes, at every change, when the
 * window gets the focus and each minute, and shows it: a toast to a person who is looking at the page, else a system
 * notification through the service worker. Keeps the number on the icon, the notifications no longer needed closed, and
 * what the worker needs while no page is open. Which alerts exist: domain/tasks/alerts-plan.js; what is kept, and how a
 * notification reads: alerts-device.js. Nothing is sent anywhere.
 *
 * create(env) -> the alerts of the shell (main.js), given to the pages as ctx.alerts.
 * env: {root (window), now() (a moment), say (the shell's), open(hash) (go there, asking first when something typed would
 * be lost), changed(n) (n alerts wait: the bell, the title, the page of alerts), minute() (the clock moved)}
 */
// @relation(ALR-0004, scope=file)
// @relation(ALR-0007, scope=file)
// @relation(ALR-0008, scope=file)
// @relation(ALR-0009, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('./domain/tasks/alerts-plan.js') : root.TABS.alertsPlan, node ? require('./alerts-device.js') : root.TABS.alertsDevice,
    node ? require('./idb.js') : root.TABS.idb);
  if (node) module.exports = api;
  else (root.TABS = root.TABS || {}).alerts = api;
})(typeof self !== 'undefined' ? self : globalThis, function (P, V, I) {
  'use strict';

  var MINUTE = 60000, HOUR = 60 * MINUTE;

  function create(env) {
    var root = env.root, doc = root.document, nav = root.navigator || {}, worker = nav.serviceWorker;
    var cur = null, timer = null, reg = null, periodic = false;

    /* ---------- what this browser can do ---------- */

    // 'granted', 'denied', 'default' (not asked yet), or 'none': no worker or no notifications here (file://)
    function permission() { return reg && root.Notification && typeof reg.showNotification === 'function' ? root.Notification.permission : 'none'; }

    // How to show an alert now: a toast to who looks at the page; a notification to who does not; a toast in a window
    // that shows behind another; null when nobody would see it, and then it waits.
    // @relation(ALR-0008, scope=function)
    function way() {
      var visible = doc.visibilityState === 'visible';
      if (visible && doc.hasFocus()) return 'toast';
      if (permission() === 'granted') return 'system';
      return visible ? 'toast' : null;
    }

    /* ---------- what is kept ---------- */

    // The browser's storage, or this page's memory while that does not work: full, blocked, or slow after the computer
    // slept. It is tried again after a minute, and then gets what this page noted meanwhile, so that nothing shown,
    // dismissed or put off is lost, nor the worker left with an old snapshot.
    // @relation(ALR-0004, scope=function)
    function keeper(me) {
      var memory = I.memory(), again = null, key = V.keyOf(me.key);
      function ready() { return again === null || Date.parse(env.now()) >= again; }
      function lost() { if (again === null) me.chose = false; again = Date.parse(env.now()) + MINUTE; }
      return {
        get: async function (k) {
          try { return await I.get(k); } catch (e) { await memory.put(key, me.record); lost(); throw e; }
        },
        put: async function (k, value) {
          if (again !== null) throw new Error('The browser\'s storage did not work a moment ago.');
          await I.put(k, value);
        },
        update: async function (k, fn) {
          if (ready()) {
            var mine = again === null ? null : await memory.get(key);
            try {
              await I.update(k, function (kept) {
                if (!mine) return fn(kept);
                var both = V.merge(kept, mine, env.now(), me.chose), next = fn(both);
                return next === undefined ? both : next;
              });
              again = null;
              return;
            } catch (e) {
              if (again === null) await memory.put(key, me.record);
              lost();
            }
          }
          await memory.update(k, fn);
        }
      };
    }

    /* ---------- the folder open ---------- */

    // folder: {repo, key, demo, person() (the id of "Who am I?" or null)}
    async function open(folder) {
      cur = Object.assign({}, folder, { ready: false, record: V.record(null, env.now()), waiting: [], coming: [], waited: new Set(), snapshot: null, badge: null });
      var me = cur;
      me.store = folder.demo ? I.memory() : keeper(me);
      try { me.record = V.record(await me.store.get(V.keyOf(me.key)), env.now()); } catch (e) { /* in memory for now */ }
      if (cur !== me) return;
      me.ready = true;
      await look();
      await register();
    }

    // The folder was closed: nothing is counted any more. What came for it still comes, as when the page is closed.
    function close() {
      root.clearTimeout(timer);
      if (cur && !cur.demo) badge(cur, 0);
      cur = null;
      env.changed(0);
    }

    // The restricted folders attached (workspace.js), by their keys, and those of them of which nothing can be shown.
    function folders(me) {
      var all = me.repo.folders ? me.repo.folders() : [], keys = function (l) { return l.map(function (f) { return f.key; }); };
      return { all: keys(all), away: keys(all.filter(function (f) { return !f.shown; })) };
    }

    // The alerts of the person and of everybody; planned again only when the tasks, the person or the choices changed.
    function planned(me) {
      var m = me.repo.model, person = me.person(), r = me.record, p = me.planned;
      if (p && p.model === m && p.person === person && p.whose === r.whose && p.before === r.before) return p;
      // chosen anew: whose the alerts kept of a folder that is away are is no longer known
      if (p && (p.person !== person || p.whose !== r.whose || p.before !== r.before)) me.rechosen = true;
      var all = p && p.model === m && p.before === r.before ? p.all : P.plan(m, { whose: 'all', before: r.before });
      me.planned = { model: m, person: person, whose: r.whose, before: r.before, all: all, mine: P.ofPerson(m, all, person, r.whose) };
      return me.planned;
    }

    // Look for what came due and show it, then wait for the next. Called again while it runs, each call looks: what is
    // kept is read and written in one step, so nothing is shown twice. A look that fails is said in the console and
    // tried again in a minute: one that stopped here would lose every reminder after it without a word.
    // First what another tab attached or detached (env.follow): a hidden tab looks too, and would put back for the worker
    // the titles of a folder that is no longer attached.
    // @relation(ALR-0008, scope=function)
    async function look() {
      if (env.follow) { try { await env.follow(); } catch (e) { root.console.error(e); } }
      try { await once(); } catch (e) {
        root.console.error(e);
        if (cur) wait(null);
      }
    }
    async function once() {
      var me = cur;
      if (!me || !me.ready) return; // the choices of this device are being read: open() looks then
      var p = planned(me), now = env.now(), how = way(), f = folders(me);
      var out = await V.claim(me.store, me.key, p.mine, now, { can: !!how, all: f.away.length ? undefined : p.all, away: f.away.length > 0, folders: f.all });
      if (cur !== me) return; // what was counted as shown still waits under the bell
      me.record = out.record;
      if (planned(me) !== p) { // another tab changed the choices, or the tasks changed
        // what was counted as shown is shown, unless it is no longer to be
        await show(me, me.planned.mine.filter(function (a) { return out.show.some(function (x) { return x.key === a.key; }); }), how);
        await once();
        return;
      }
      me.waiting = P.waiting(p.mine, me.record.state, now);
      me.waiting.forEach(function (x) { me.waited.add(x.alert.key); });
      me.coming = P.coming(p.mine, me.record.state, now);
      wait(out.next, now);
      env.changed(me.waiting.length);
      await show(me, out.show, how);
      var n = P.counts(me.repo.model, { now: now, person: p.person, whose: me.record.whose });
      if (!me.demo) badge(me, n.overdue + n.today);
      await tidy(me);
      await keepSnapshot(me, p);
    }

    function wait(next, now) {
      root.clearTimeout(timer);
      timer = root.setTimeout(function () { try { env.minute(); } catch (e) { root.console.error(e); } look(); }, Math.min(MINUTE, next ? Math.max(0, Date.parse(next) - Date.parse(now)) : MINUTE));
    }

    // @relation(ALR-0008, scope=function)
    async function show(me, list, how) {
      if (!list.length) return;
      if (how === 'system') {
        try {
          var all = V.notices(list, me.key, me.demo);
          for (var i = 0; i < all.length; i++) await reg.showNotification(all[i][0], all[i][1]);
          return;
        } catch (e) { /* refused after all: in the page, and under the bell */ }
      }
      if (list.length > V.MANY) {
        env.say(list.length + ' reminders came due.', 'info', null, false, { label: 'Show', run: function () { env.open('#/alerts'); } });
        return;
      }
      list.forEach(function (a) {
        env.say('Reminder: ' + V.titleOf(a) + (a.due ? ' · ' + P.dueText(a) : ''), 'info', null, false, { label: 'Open', run: function () { env.open('#/tasks/' + encodeURIComponent(a.task)); } });
      });
    }

    // The number on the icon of the installed application: overdue and due today.
    // @relation(ALR-0009, scope=function)
    function badge(me, n) {
      if (me.badge === n || typeof nav.setAppBadge !== 'function') return;
      me.badge = n;
      (n ? nav.setAppBadge(n) : nav.clearAppBadge()).catch(function () { /* not installed */ });
    }

    // A notification whose alert no longer waits (the task was completed, moved or dismissed) says something untrue.
    // A hidden page knows the tasks as it last read them: it closes only what it knew, not what another page shows now.
    // @relation(ALR-0008, scope=function)
    async function tidy(me) {
      if (permission() === 'none') return;
      var hidden = doc.visibilityState !== 'visible', all = folders(me).all, away = folders(me).away, regroup = me.regroup;
      me.regroup = false;
      try {
        (await reg.getNotifications()).forEach(function (n) {
          if (!n.data || n.data.folder !== me.key || n.data.test) return;
          if (n.data.alert && away.indexOf(n.data.alert.folder) >= 0) return; // whether it still waits is not known
          var named = !n.data.key && Array.isArray(n.data.folders) ? n.data.folders.filter(Boolean) : null;
          if (named && named.some(function (k) { return all.indexOf(k) < 0; })) { n.close(); return; } // it names tasks of a folder that was detached
          if (named && named.some(function (k) { return away.indexOf(k) >= 0; })) return;
          if (regroup && !n.data.key && !named) { n.close(); return; } // of an earlier version: it may
          if (hidden && (n.data.key ? !me.waited.has(n.data.key) : !me.waited.size)) return;
          if (n.data.key ? !me.waiting.some(function (x) { return x.alert.key === n.data.key; }) : !me.waiting.length) n.close();
        });
      } catch (e) { /* they stay until the person closes them */ }
    }

    /* ---------- while no page is open: the worker, when the browser wakes it ---------- */

    // Kept only where the worker may show something, and not of the demonstration.
    // @relation(ALR-0010, scope=function)
    // @relation(SEC-0006, scope=function)
    async function keepSnapshot(me, p) {
      if (me.demo || permission() === 'none') return;
      var may = permission() === 'granted', kept = null;
      if (may && !me.rechosen && folders(me).away.length) {
        try { kept = await me.store.get(V.SNAPSHOT); } catch (e) { return; } // tried again at the next look
      }
      // a look that began before a folder was detached must not write its titles again after the one that took them out
      if (cur !== me || planned(me) !== p) return;
      var now = may ? V.snapshot(me.key, p.mine, me.record.state, kept, folders(me).away) : null, text = JSON.stringify(now);
      if (me.snapshot === text) { me.rechosen = false; return; }
      me.snapshot = text;
      try { await me.store.put(V.SNAPSHOT, now); me.rechosen = false; } catch (e) { me.snapshot = null; }
    }

    // @relation(ALR-0010, scope=function)
    async function register() {
      if (!cur || cur.demo || permission() !== 'granted' || !reg.periodicSync) return;
      try { await reg.periodicSync.register(V.SYNC, { minInterval: HOUR }); periodic = true; } catch (e) { periodic = false; } // not installed, or not granted
      if (cur) env.changed(cur.waiting.length); // the page of alerts says it
    }

    // What the worker asks: does this page show the folder of a notification? And to open what it is about.
    // @relation(ALR-0008, scope=function)
    function told(ev) {
      var d = ev.data;
      if (!d || typeof d !== 'object') return;
      if (d.cm === 'which' && ev.ports && ev.ports[0]) ev.ports[0].postMessage(cur ? (cur.key === d.folder ? 'here' : 'other') : !env.folder || !env.folder() ? 'none' : env.folder() === d.folder ? 'closed' : 'other');
      else if (d.cm === 'open' && typeof d.hash === 'string' && d.hash.indexOf('#/') === 0) env.open(d.hash);
      else if (d.cm === 'snooze' && typeof d.key === 'string') putOff(d.key, d.alert, new Date(Date.parse(env.now()) + V.SNOOZE * MINUTE));
    }
    // From a notification: one of a folder that is away is given back to the worker, for this page can't plan it.
    async function putOff(key, alert, until) {
      var me = cur;
      if (me && alert && typeof alert === 'object' && folders(me).away.indexOf(alert.folder) >= 0) {
        try { await me.store.update(V.SNAPSHOT, function (kept) { return V.withAlert(kept, me.key, alert); }); } catch (e) { /* it waits under the bell once the folder is back */ }
      }
      await snooze(key, until);
    }
    if (worker && root.location && /^https?:$/.test(root.location.protocol)) {
      worker.addEventListener('message', told);
      worker.ready.then(function (r) { reg = r; if (cur) env.changed(cur.waiting.length); return look(); }).then(register);
    }

    /* ---------- what the pages do ---------- */

    // Changes what is kept and looks again; `fn(record)` gives the new one.
    async function change(fn) {
      var me = cur;
      if (!me) return;
      me.record = await V.change(me.store, me.key, env.now(), fn);
      await look();
    }

    // @relation(ALR-0007, scope=function)
    function snooze(key, until) { return change(function (r) { return V.putOff(r, key, until, env.now()); }); }

    return {
      open: open, close: close, look: look, snooze: snooze,
      // The same data folder through another repository: a restricted folder was attached to it, or the last one
      // detached. What this device keeps about its alerts is under the same key.
      use: function (repo) { if (cur) { cur.repo = repo; cur.regroup = true; } },
      // The restricted folder `key` is detached: its titles go from what is kept for the worker, now. False when the
      // browser could not.
      // @relation(SEC-0006, scope=function)
      forget: async function (key) {
        if (!cur || cur.demo || !I.here()) return true; // nothing is kept
        try { await I.update(V.SNAPSHOT, function (kept) { return V.withoutFolder(kept, key); }); return true; } catch (e) { return false; }
      },
      // {waiting, coming: [{alert, at}], whose, before, permission, periodic}
      view: function () {
        return { waiting: cur ? cur.waiting : [], coming: cur ? cur.coming : [], whose: cur ? cur.record.whose : 'mine', before: cur ? cur.record.before : undefined,
          permission: permission(), periodic: periodic };
      },
      // @relation(ALR-0007, scope=function)
      dismiss: function (tasks) {
        return change(function (r) { tasks.forEach(function (t) { r.state = P.dismiss(r.state, t, env.now()); }); return r; });
      },
      // @relation(ALR-0003, scope=function)
      choose: function (whose, before) {
        return change(function (r) {
          if (cur) cur.chose = true;
          var out = { whose: whose, state: r.state }; if (before !== undefined) out.before = before; return out; });
      },
      // Asks the browser (needs a click); the answer is the new permission.
      ask: async function () {
        if (permission() === 'none') return 'none';
        await root.Notification.requestPermission();
        await look();
        await register();
        return permission();
      },
      test: function () {
        return reg.showNotification('ContractMgr', { body: 'Notifications work on this device.', tag: 'tabs:test', renotify: true, icon: 'assets/icons/icon-192.png', data: { folder: cur.key, demo: !!cur.demo, test: true, hash: '#/alerts' } });
      },
      // Gives the person a text as a file to download.
      // @relation(ALR-0011, scope=function)
      download: function (name, type, text) {
        var a = doc.createElement('a'), url = root.URL.createObjectURL(new root.Blob([text], { type: type }));
        a.href = url;
        a.download = name;
        a.click();
        root.setTimeout(function () { root.URL.revokeObjectURL(url); }, MINUTE);
      }
    };
  }

  return { create: create };
});
