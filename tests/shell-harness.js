// The shell (app/js/main.js) under Node over a small stand-in of the document: what main-shell.test.js and
// main-shell-typed.test.js drive. The pure modules are the real ones; the parts that need a browser (the dialog, the
// side panel, the folder chooser) and the pages are stand-ins, and what is asked of them is recorded.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { MemoryStorage, FolderStorage } = require('../app/js/storage.js');

const MAIN = fs.readFileSync(path.join(__dirname, '../app/js/main.js'), 'utf8');
const H = require('../app/js/ui/html.js');
const tick = () => new Promise((r) => setTimeout(r, 0));
async function settle() { for (let i = 0; i < 20; i++) await tick(); }

class El {
  constructor(tag, id) {
    this.tagName = String(tag || 'div').toUpperCase(); this.id = id || ''; this.hidden = false; this.className = ''; this.title = '';
    this.attrs = {}; this.kids = []; this._html = ''; this.events = []; this.parent = null; this._outer = null;
    const cls = new Set();
    this.classList = { add: (c) => cls.add(c), remove: (c) => cls.delete(c), contains: (c) => cls.has(c) };
    this.style = { setProperty: (k, v) => { this.style[k] = v; } };
  }
  set innerHTML(t) { this._html = String(t); this.kids = []; }
  get innerHTML() { return this._html + this.kids.map((k) => k.outerHTML).join(''); }
  set textContent(t) { this._html = String(t); this.kids = []; }
  get textContent() { return this.innerHTML.replace(/<[^>]*>/g, ''); }
  get outerHTML() { return this._outer !== null ? this._outer : this.innerHTML; }
  get firstChild() { const n = new El('p'); n._outer = this._html; return n; }
  appendChild(n) { n.parent = this; this.kids.push(n); return n; }
  remove() { if (this.parent) this.parent.kids = this.parent.kids.filter((k) => k !== this); }
  dispatchEvent(ev) { this.events.push(ev); return true; }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  removeAttribute(k) { delete this.attrs[k]; }
  getBoundingClientRect() { return { height: 52 }; }
  contains(n) { return !!n && n.inView === true; }
  // `find(selector)`: what a test puts in the element
  querySelector(q) { return this.find ? this.find(q)[0] || null : null; }
  querySelectorAll(q) { return this.find ? this.find(q) : []; }
}

// A target of a click or of a change: an element with these attributes (`data-action`, `data-confirm`, `href`).
function target(attrs, tag) {
  return {
    tagName: tag || 'BUTTON', attrs, value: attrs.value,
    getAttribute: (k) => (k in attrs ? attrs[k] : null), hasAttribute: (k) => k in attrs,
    matches: (sel) => (tag === 'SELECT' && 'data-who' in attrs && sel === 'select[data-who]') || (tag === 'INPUT' && 'data-action' in attrs && sel.startsWith('input[data-action]')),
    closest(sel) {
      if (sel === 'a[href]') return 'href' in attrs ? this : null;
      if (sel === '[data-action]') return 'data-action' in attrs ? this : null;
      return null;
    }
  };
}
// A form of the view: `data-form` name, its fields {name: value now, or [value drawn, value now]}; `more`: data-confirm,
// or more attributes ({class, data-keep, hidden: {name: value}}).
function formEl(name, fields, more) {
  const attrs = Object.assign({ 'data-form': name }, typeof more === 'string' ? { 'data-confirm': more } : more);
  const cls = String(attrs.class || '').split(' '), hidden = attrs.hidden || {};
  const record = name !== 'table-filter' && !cls.includes('filters') && !cls.includes('todo-check') && !('data-keep' in attrs);
  const el = {
    tagName: 'FORM', attrs, elements: Object.entries(hidden).map(([n, v]) => ({ name: n, type: 'hidden', tagName: 'INPUT', value: v, defaultValue: v }))
      .concat(Object.entries(fields || {}).map(([n, v]) => Object.assign({ name: n, type: 'text', tagName: 'INPUT' }, Array.isArray(v) ? { defaultValue: v[0], value: v[1] } : { defaultValue: v, value: v }))),
    matches: (sel) => sel === 'form[data-form]' || (sel === '.todo-check' && cls.includes('todo-check')),
    getAttribute: (k) => (k in attrs ? attrs[k] : null), hasAttribute: (k) => k in attrs,
    closest: (sel) => (sel.startsWith('#view form[data-form]') && record ? el : null)
  };
  return el;
}

// The shell started over `files` ({path: text}), as a demonstration when `demo`, else on the start view.
async function shell(files, opts = {}) {
  const ids = {};
  for (const id of ['view', 'messages', 'banner', 'update', 'version', 'main-nav', 'tenant', 'who', 'problems-link', 'nav-todos', 'task-nav', 'bell', 'bell-count']) ids[id] = new El('div', id);
  const header = new El('header');
  const body = new El('body'), root = new El('html');
  const docListeners = {}, winListeners = {};
  const on = (map) => (type, fn) => { (map[type] = map[type] || []).push(fn); };
  const fire = (map) => async (type, ev = {}) => {
    const e = Object.assign({ type, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } }, ev);
    await Promise.all((map[type] || []).map((fn) => fn(e)));
    await settle();
    return e;
  };
  const document = {
    getElementById: (id) => ids[id] || null, createElement: (tag) => new El(tag), addEventListener: on(docListeners), activeElement: null,
    querySelector: (q) => (q === 'header.top' ? header : q === 'dialog[open]' ? (w.dialogOpen ? {} : null) : null),
    body, documentElement: root, title: '', visibilityState: 'visible', contains: () => true
  };
  const session = {}, local = Object.assign({}, opts.local);
  const store = (o) => ({ getItem: (k) => (k in o ? o[k] : null), setItem: (k, v) => { o[k] = String(v); }, removeItem: (k) => { delete o[k]; } });
  const asked = [], askedOptions = [], answers = [], scrolls = [], log = [], reopened = [], reloads = [];
  const conflicts = [], waited = [], choices = [], intervals = [], picks = [], closed = [], hold = { on: false, end: null, closes: true }; // hold: a question left open
  const storage = opts.storage || new MemoryStorage(files, 'example');
  const panel = { reopen: (url, o) => { reopened.push(url); log.push('reopen ' + url); return true; }, state: () => null, close() {} };
  const pageCalls = [];
  const behaviour = { action: null, form: null, render: null };
  const generic = {
    render(ctx) { pageCalls.push({ name: ctx.route.name, url: ctx.route.url, ctx }); return behaviour.render ? behaviour.render(ctx) : H.html`<p>${ctx.route.name}</p>`; },
    actions: { act: (ctx, el) => (behaviour.action ? behaviour.action(ctx, el) : null) },
    forms: { f: (ctx, values, form) => (behaviour.form ? behaviour.form(ctx, values, form) : null) }
  };
  const CM = {
    version: '9.9.9',
    html: H, router: require('../app/js/ui/router.js'), who: require('../app/js/ui/who.js'), errors: require('../app/js/ui/errors.js'),
    forms: require('../app/js/ui/forms.js'), repo: require('../app/js/repo.js'), names: require('../app/js/domain/names.js'),
    services: { common: require('../app/js/services/common.js'), todos: require('../app/js/services/todos.js'), settings: require('../app/js/services/settings.js') },
    dialog: {
      close: () => { closed.push(1); if (hold.end && hold.closes) hold.end(null); },
      confirm: (text, o) => {
        asked.push(text); askedOptions.push(o || null);
        if (hold.on) return new Promise((r) => { hold.end = (v) => { hold.end = null; r(v === true); }; });
        return Promise.resolve(answers.length ? answers.shift() : false);
      },
      conflict: (text, overwrite) => {
        conflicts.push([text, overwrite]); waited.push(body.classList.contains('working'));
        if (hold.on) return new Promise((r) => { hold.end = (v) => { hold.end = null; r(v); }; });
        return Promise.resolve(choices.length ? choices.shift() : null);
      }
    },
    detailPanel: { wire: () => (opts.panel ? panel : null), bar: () => H.html`` },
    tasksFolder: require('../app/js/ui/tasks-folder.js'),
    folders: { load: () => Promise.resolve(opts.remembered ? [opts.remembered] : []), pick: () => { picks.push(1); return Promise.reject(Object.assign(new Error('x'), { name: 'AbortError' })); }, permission: () => Promise.resolve(opts.permission || 'prompt') },
    storage: { canPick: opts.canPick !== false, demoStorage: opts.demoStorage || (() => storage), MemoryStorage, FolderStorage },
    exampleData: opts.exampleData || {},
    pages: Object.assign({ placeholder: generic, notfound: generic }, opts.pages)
  };
  if (opts.taskPages) CM.taskPages = opts.taskPages;
  let hashNow = opts.hash || '';
  // `w.auto`: a new address is told to the page, as a browser does
  const location = { get hash() { return hashNow; }, set hash(x) { hashNow = x; if (w.auto) fire(winListeners)('hashchange'); }, search: opts.demo === false ? '' : opts.search || '?demo', pathname: '/index.html', href: '', reload: () => reloads.push(1) };
  const w = {
    CM, ReturnToCore: require('../app/js/return-to-core.js'), document, location, history: { scrollRestoration: 'auto' },
    sessionStorage: store(session), localStorage: store(local), scrollY: 0, innerWidth: 1400,
    scrollTo: (x, y) => { scrolls.push(y); log.push('scroll ' + y); }, addEventListener: on(winListeners),
    TABS: { taskStatus: require('../app/js/domain/tasks/status.js'), demoDates: require('../app/js/domain/tasks/demo-dates.js') },
    CustomEvent, URLSearchParams, console, setTimeout, clearTimeout, dialogOpen: false, auto: false,
    setInterval: (fn, ms) => { intervals.push([fn, ms]); }
  };
  w.window = w;
  Object.assign(w.TABS, opts.tabs);
  vm.runInNewContext(MAIN, w);
  await settle();
  const messages = () => ids.messages.kids.map((k) => k.outerHTML);
  return {
    w, ids, CM, body, root, storage, asked, askedOptions, answers, scrolls, log, reopened, reloads, pageCalls, behaviour, messages,
    conflicts, waited, choices, intervals, picks, closed, hold, location, local,
    change: (attrs, tag) => fire(docListeners)('change', { target: target(attrs, tag) }),
    key: () => fire(docListeners)('keydown'), unload: () => fire(winListeners)('beforeunload'),
    minute: async () => { intervals.forEach(([fn]) => fn()); await settle(); },
    updateReady: () => fire(docListeners)('cm-update'),
    click: (attrs) => fire(docListeners)('click', { target: target(attrs), button: 0 }),
    submit: (form) => fire(docListeners)('submit', { target: form }),
    input: (form) => fire(docListeners)('input', { target: form }),
    hash: (h) => { location.hash = h; return fire(winListeners)('hashchange'); },
    focus: () => fire(winListeners)('focus'),
    last: () => pageCalls[pageCalls.length - 1]
  };
}

module.exports = { El, target, formEl, shell, settle, H };
