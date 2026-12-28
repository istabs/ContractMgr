// A stand-in of the shell's context for the tests of the pages, over the real repository and services (services.js).
// ctx.seen behaves as the shell's: asked while the page is drawn, or it throws when the form is sent.
const R = require('../../app/js/ui/router.js');
const W = require('../../app/js/ui/who.js');
const E = require('../../app/js/ui/errors.js');
const { world, NOW } = require('./services.js');

const HOSTILE = '<img src=x onerror=alert(1)>"\'&';

// {w, open(hash, {person, readOnly, panel}) -> view}; view: {html, ctx, render(), send(form, values), act(name, attrs)}
async function pages(table, files, tasks) {
  const w = await world(files, tasks);
  const drawn = {};
  function open(hash, opts = {}) {
    const route = R.parse(hash);
    let typed = opts.form || null, drawing = false;
    const view = { said: [], went: [], route };
    const texts = drawn[route.url] = {};
    const context = () => {
      const m = w.repo.model, actor = W.actor(m, opts.person === undefined ? '1' : opts.person);
      return {
        repo: w.repo, model: m, route, actor, can: W.permissions(actor, !!opts.readOnly), canEdit: (r) => W.canEdit(m, actor, !!opts.readOnly, opts.folders || (w.repo.folders ? w.repo.folders() : []), r), readOnly: !!opts.readOnly, demo: false,
        folderName: opts.folderName || 'data', folderKey: 'f', folders: opts.folders || [], canAttach: !!opts.canAttach, version: '0.0.0', panel: !!opts.panel, redraw: false,
        now: Date.parse(NOW), today: () => '2027-01-05', form: typed,
        fill: (name, stored) => !typed || typed.name !== name ? stored : typed.values,
        errors: (name) => typed && typed.name === name ? typed.errors : {},
        seen: (kind, id) => {
          const key = kind + ':' + (id || '');
          if (Object.hasOwn(texts, key)) return texts[key];
          if (!drawing) throw new Error('not asked when drawn: ' + key);
          return (texts[key] = w.repo.seen(kind, id));
        },
        shown: (kind, id) => (view.over ? w.repo.seen(kind, id, view.over) : undefined),
        href: R.href, withQuery: (c, keep) => R.withQuery(route, c, keep), back: (h) => h, backTo: (h) => h,
        run: async (fn, o = {}) => {
          try { const r = await fn(w.repo); return r === undefined ? true : r; } catch (e) {
            const d = E.describe(e, w.repo.model);
            if (e.name === 'FormError') typed = { name: o.form, values: o.values, errors: d.errors };
            view.said.push(d.text); view.refused = e;
            return false;
          }
        },
        done: (text, to, tag, button) => { if (text) view.said.push(text); if (to) view.went.push(to); view.button = button; view.tag = tag; view.over = new Map(w.repo.files); /* the shell draws again */ },
        say: (t) => view.said.push(t), go: (h) => view.went.push(h), render: () => {}
      };
    };
    view.page = table[route.name];
    view.render = () => {
      const c = context();
      drawing = true;
      view.over = new Map(w.repo.files);
      try { view.title = view.page.title(c); view.html = view.page.render(c).text; } finally { drawing = false; }
      return view.html;
    };
    view.send = async (name, values) => { delete view.refused; await view.page.forms[name](context(), values, { reset: () => { view.reset = true; } }); return view; };
    view.act = async (name, attrs = {}, more = {}) => {
      const el = Object.assign({ getAttribute: (k) => (k in attrs ? attrs[k] : null) }, more);
      delete view.refused;
      await view.page.actions[name](context(), el);
      return view;
    };
    view.ctx = context;
    view.render();
    return view;
  }
  return { w, open, table };
}

// Nothing of the folder became markup.
function clean(assert, html) {
  assert.doesNotMatch(html, /<img/);
}

module.exports = { pages, clean, HOSTILE };
