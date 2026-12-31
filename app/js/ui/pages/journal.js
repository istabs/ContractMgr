/*
 * The journals of contracts and tenders (M6c): the original's views journal_add, journal_edit, journal_done,
 * journal_notes_edit, event_edit, journal_delete and journal_link_search of contracts/views.py and tenders/views.py,
 * drawn as its templates draw them (_journal_modal.html, _journal_todo.html, journal_form.html of both apps,
 * journal_notes.html, event_form.html, _link_picker.html, _link_results.html, and the journal block of both
 * _detail.html). One file for both kinds: what differs (the service, the title, the shared entries of tenders, the
 * box "Common to all the lots") is chosen by the route's prefix (contracts: or tenders:).
 *
 * Pure (Node tests them):
 *   kindOf(route)                          'contract' or 'tender'
 *   recordOf(m, kind, id), entryOf(m, kind, id, entryId), eventOf(m, kind, id, eventId)   or null
 *   journalLookup(m)                       what a [[kind:key]] token names, over the folder (CTR-0019)
 *   linkedText(text, lookup)               {{ r.text|links }}
 *   folderPictures(clean)                  cleaned notes with their pictures as <img data-folder-src> (JRN-0009)
 *   richNotes(body, lookup)                {{ r.body|rich }}: cleaned again, tokens as links, pictures of the folder
 *   editorNotes(body)                      what the notes editor opens with: cleaned, tokens as written
 *   linkSearch(m, kind, q, limit)          journal_links.search: [[token, label]] for the link picker
 *   entryFields(ctx, kind, record, entry)  the fields of JournalForm (and "Common to all the lots")
 *   entryValues(ctx, kind, record, entry)  what the form opens with
 *   eventFields(), eventValues(m, event)   EventForm
 *   section(ctx, kind, record, rows, lookup)   the journal block of the detail (<details id="journal">)
 *   modalHtml(ctx, kind, record, values, errors)   _journal_modal.html
 *   linkPicker(), linkResults(found)       _link_picker.html, _link_results.html
 *
 * Published as CM.parts.journal for the detail pages (the contract's here, the tender's in tenders.js):
 *   section, forms ({'todo-done', 'journal-delete', 'journal-modal'}: merge them into the detail page's forms),
 *   actions ({'journal-log': the "+" opens the Log modal}: merge into its actions), stay (an action that leaves the
 *   detail where it is, the side panel and the Journal open again), lookup (journalLookup), linkedText, richNotes.
 * The pages are CM.pages['contracts:journal-add'] … ['tenders:journal-notes'].
 */
// @relation(CTR-0017, scope=file)
// @relation(CTR-0018, scope=file)
// @relation(CTR-0019, scope=file)
// @relation(CTR-0021, scope=file)
// @relation(CTR-0028, scope=file)
// @relation(TND-0013, scope=file)
// @relation(TND-0014, scope=file)
// @relation(TND-0019, scope=file)
// @relation(JTD-0002, scope=file)
// @relation(JTD-0003, scope=file)
// @relation(JTD-0004, scope=file)
// @relation(JTD-0006, scope=file)
// @relation(JTD-0007, scope=file)
// @relation(JTD-0008, scope=file)
// @relation(JRN-0001, scope=file)
// @relation(JRN-0004, scope=file)
// @relation(JRN-0005, scope=file)
// @relation(JRN-0009, scope=file)
// @relation(UI-0014, scope=file)
// @relation(UI-0016, scope=file)
// @relation(UI-0023, scope=file)
// @relation(SEC-0004, scope=file)
// @relation(SYN-0023, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var CM = root.CM || {};
  var api = factory(node ? require('../html.js') : CM.html, node ? require('../router.js') : CM.router,
    node ? require('../forms.js') : CM.forms, node ? require('../../util.js') : CM.util,
    node ? require('../../domain/days.js') : CM.days, node ? require('../../domain/names.js') : CM.names,
    node ? require('../../domain/list-orders.js') : CM.listOrders, node ? require('../../domain/journal-links.js') : CM.journalLinks,
    node ? require('../../domain/richtext.js') : CM.richtext, node ? require('../../domain/journal-events.js') : CM.journalEvents,
    node ? require('../../services/journal.js') : CM.services.journal, node ? require('../../services/contracts.js') : CM.services.contracts,
    node ? require('../../services/tenders.js') : CM.services.tenders, node ? require('./shell-pages.js') : CM.pages,
    node ? require('../../domain/formats.js') : CM.formats, node ? require('./record-tasks.js') : CM.parts.recordTasks,
    node ? require('../../services/todo-tasks.js') : CM.services.todoTasks, node ? require('../../domain/sync.js') : CM.sync, root);
  if (node) module.exports = api;
  else {
    var pages = (root.CM = root.CM || {}).pages = root.CM.pages || {};
    ['contracts', 'tenders'].forEach(function (p) {
      pages[p + ':journal-add'] = api.add;
      pages[p + ':journal-edit'] = api.edit;
      pages[p + ':journal-notes'] = api.notes;
      pages[p + ':event-edit'] = api.event;
    });
    var parts = root.CM.parts = root.CM.parts || {};
    parts.journal = { section: api.section, forms: api.detailForms, actions: api.detailActions, stay: api.stay, lookup: api.journalLookup,
      linkedText: api.linkedText, richNotes: api.richNotes, linkResults: function (m, kind, q) { return api.linkResults(api.linkSearch(m, kind, q)); },
      folderPictures: api.folderPictures, entryNotFound: api.entryNotFound };
    parts.journalPage = api; // the whole module, for contracts.js and tenders.js
    parts.journalLookup = api.journalLookup;
    parts.linkedText = api.linkedText;
    parts.richNotes = api.richNotes;
  }
})(typeof self !== 'undefined' ? self : globalThis, function (H, R, F, U, D, N, LO, J, RT, JE, JS, CS, TS, P, FMT, TK, TT, SY, root) {
  'use strict';

  var html = H.html, attr = H.attr, raw = H.raw;
  var MAX_MB = JS.MAX_BYTES / (1024 * 1024);
  var ACCEPT = 'image/png,image/jpeg,image/gif,image/webp'; // contracts/images.py ACCEPT
  var KINDS = {
    contract: { prefix: 'contracts', service: CS, map: 'contract', title: J.contract_title },
    tender: { prefix: 'tenders', service: TS, map: 'tender', title: J.tender_title }
  };
  var byId = function (a, b) { return U.compareIds(a.id, b.id); };
  var text = function (v) { return v === null || v === undefined ? '' : String(v); };

  // A new entry has no todo where tasks are on: what is to be done is a task (JTD-0002, INT-0011).
  function todosOff(ctx, entry) { return !!ctx.tasks && !(entry && entry.kind === 'todo'); }

  /* ---------------- the records (pure) ---------------- */

  function kindOf(route) { return route && typeof route.name === 'string' && route.name.indexOf('tenders:') === 0 ? 'tender' : 'contract'; }
  function recordOf(m, kind, id) { return typeof id === 'string' ? m[KINDS[kind].map].get(id) || null : null; }
  function titleOf(kind, rec) { return KINDS[kind].title(rec); }
  function detailHref(kind, id) { return R.href(KINDS[kind].prefix + ':detail', { id: id }); }
  function routeOf(kind, what, params) { return R.href(KINDS[kind].prefix + ':' + what, params); }

  // The entry `entryId` of the journal of the record: a contract's own, a tender's own or shared with it (TND-0013).
  function entryOf(m, kind, id, entryId) {
    var rec = recordOf(m, kind, id);
    if (!rec || typeof entryId !== 'string') return null;
    if (kind === 'contract') return rec.journal.filter(function (e) { return e.id === entryId; })[0] || null;
    var hit = m.refs.journalOfTender.list(rec.id).filter(function (x) { return x.entry.id === entryId; })[0];
    return hit ? hit.entry : null;
  }
  function eventOf(m, kind, id, eventId) {
    var rec = recordOf(m, kind, id);
    if (!rec || typeof eventId !== 'string') return null;
    return rec.events.filter(function (e) { return e.id === eventId; })[0] || null;
  }
  // The tenders whose journal holds an entry (several when it is shared), or [].
  function tendersOf(m, entryId) { return m.refs.tendersOfEntry.get(entryId) || []; }

  /* ---------------- journal text (the filters `links` and `rich` of the original) ---------------- */

  var ordered = function (list) { return LO.order('contracts', list, []); };

  // What [[kind:key]] names: a contract by number (case ignored; of several, the first in the list's order), a person
  // by reference, a tender, supplier and scope by id.
  // @relation(CTR-0019, scope=function)
  function journalLookup(m) {
    var byNumber = null, byRef = null;
    return {
      contract: function (key) {
        if (!byNumber) {
          byNumber = new Map();
          ordered(m.contracts).forEach(function (c) { var k = N.upper(c.number); if (!byNumber.has(k)) byNumber.set(k, c); });
        }
        var c = byNumber.get(N.upper(key));
        return c ? { id: c.id, title: J.contract_title(c), archived: c.archived } : null;
      },
      person: function (key) {
        if (!byRef) {
          byRef = new Map();
          people(m).forEach(function (p) { var k = N.upper(p.ref); if (!byRef.has(k)) byRef.set(k, p); });
        }
        var p = byRef.get(N.upper(key));
        return p ? { label: J.person_label(p) } : null;
      },
      tender: function (id) { var t = m.tender.get(id); return t ? { title: J.tender_title(t), archived: t.archived } : null; },
      supplier: function (id) { var s = m.supplier.get(id); return s ? { name: s.name } : null; },
      scope: function (id) { var s = m.scope.get(id); return s ? { name: s.name } : null; }
    };
  }
  // KeyPerson's order: Lower("ref"), then the id
  function people(m) { return m.people.slice().sort(function (a, b) { return N.compare_lower_database(a.ref, b.ref) || byId(a, b); }); }

  // {{ r.text|links }}: escaped text with its tokens as links and its lines kept
  function linkedText(value, lookup) { return raw(J.render(value, lookup)); }

  // A picture of the notes is the data folder's (images/<id>.<ext>), which the page can't ask for as an address: its
  // `src` becomes `data-folder-src` and ui/pictures.js reads the file into a blob: address once the view is drawn.
  // The sanitiser lets through only this exact form of <img>, so the pattern can't be fooled; pictures.js checks the
  // path again before it reads anything (JRN-0009).
  // @relation(JRN-0009, scope=function)
  function folderPictures(clean) {
    return String(clean).replace(/<img src="(images\/[a-z0-9][a-z0-9-]{0,39}\.(?:png|jpg|gif|webp))"/g, '<img data-folder-src="$1"');
  }
  // {{ r.body|rich }}: the notes cleaned again every time they are shown, their tokens as links outside links and code
  // @relation(JRN-0004, scope=function)
  function richNotes(body, lookup) {
    return raw(folderPictures(RT.render(body, function (t) { return J.link_tokens(t, lookup); })));
  }
  // journal_notes.editor: richtext.clean(notes), the tokens as written
  // @relation(JRN-0001, scope=function)
  function editorNotes(body) { return raw(folderPictures(RT.clean(text(body)))); }

  /* ---------------- the link picker (journal_links.search) ---------------- */

  var BAD_KEY = /[\]|\n]/;
  // Up to `limit` [token, label] of the things of `kind` that match `q` (CTR-0019): reports by name or label; contracts
  // with a number, newest id first, by number or short name; people in their order by reference or name; tenders,
  // suppliers and scopes newest id first, by their names. The words are matched as PostgreSQL's icontains.
  // @relation(CTR-0019, scope=function)
  function linkSearch(m, kind, q, limit) {
    limit = limit || 10;
    q = Array.from(D.strip(text(q))).slice(0, 80).join('');
    var has = function (v) { return !q || N.upper(text(v)).indexOf(N.upper(q)) >= 0; };
    var newest = function (list) { return list.slice().sort(function (a, b) { return U.compareIds(b.id, a.id); }); };
    var rows;
    if (kind === 'report') {
      rows = Object.keys(J.REPORTS).filter(function (name) { return J.REPORTS[name].toLowerCase().indexOf(q.toLowerCase()) >= 0 || name.indexOf(q.toLowerCase()) >= 0; })
        .map(function (name) { return ['[[report:' + name + ']]', J.REPORTS[name]]; });
    } else if (kind === 'contract') {
      rows = newest(m.contracts.filter(function (c) { return c.number !== '' && (has(c.number) || has(c.aka)); })).slice(0, limit * 3)
        .filter(function (c) { return !BAD_KEY.test(c.number); }).map(function (c) { return ['[[contract:' + c.number + ']]', J.contract_title(c)]; });
    } else if (kind === 'person') {
      rows = people(m).filter(function (p) { return has(p.ref) || has(p.name); }).slice(0, limit * 3)
        .filter(function (p) { return !BAD_KEY.test(p.ref); }).map(function (p) { return ['[[person:' + p.ref + ']]', J.person_label(p)]; });
    } else if (kind === 'tender') {
      rows = newest(m.tenders.filter(function (t) { return has(t.reference) || has(t.internal_id) || has(t.aka); })).slice(0, limit)
        .map(function (t) { return ['[[tender:' + t.id + ']]', J.tender_title(t)]; });
    } else if (kind === 'supplier' || kind === 'scope') {
      rows = newest(m[kind === 'supplier' ? 'suppliers' : 'scopes'].filter(function (x) { return has(x.name); })).slice(0, limit)
        .map(function (x) { return ['[[' + kind + ':' + x.id + ']]', x.name]; });
    } else rows = [];
    return rows.slice(0, limit);
  }

  // _link_picker.html: the search runs as one types (notes-editor.js), as the original's hx-get
  function linkPicker() {
    return html`<fieldset class="link-picker" data-link-picker>
  <legend>Link to…</legend>
  <select name="kind" aria-label="Kind">
    <option value="contract">Contract</option><option value="tender">Tender</option><option value="supplier">Supplier</option>
    <option value="person">Person</option><option value="scope">Scope</option><option value="report">Report</option>
  </select>
  <input type="search" name="q" placeholder="Search…" autocomplete="off">
  <span id="link-results" class="link-results"></span>
  <small class="muted">Click a result to put [[kind:key]] where the cursor is.</small>
</fieldset>`;
  }
  // _link_results.html
  function linkResults(found) {
    return found.length ? html`${found.map(function (f) { return html`<button type="button" class="link" data-link-token="${f[0]}">${f[1]}</button>`; })}`
      : html`<span class="muted">Nothing found.</span>`;
  }

  /* ---------------- the journal block of a detail ---------------- */

  // After a journal form is saved the detail shows its Journal open, as the original's redirect to "…#journal"
  // (a one-shot mark for the next drawing of that record's journal, forgotten after a few seconds).
  var openNext = null;
  function markOpen(kind, id) { openNext = { key: kind + ':' + id, until: Date.now() + 5000 }; }
  function takeOpen(kind, id) {
    var o = openNext;
    if (!o || o.until < Date.now()) { openNext = null; return false; }
    if (o.key !== kind + ':' + id) return false;
    openNext = null;
    return true;
  }

  // _journal_todo.html: the completion box of a todo; for those who can't edit, a box that does nothing
  // @relation(JTD-0004, scope=function)
  // @relation(JTD-0006, scope=function)
  // the box is followed by a line break, as _journal_todo.html ends with one: a space before the text (JTD-0006)
  // @relation(JTD-0006, scope=function)
  function todoBox(ctx, r) {
    if (!ctx.can.edit) return html`<input type="checkbox"${attr('disabled', true)}${attr('checked', r.done)} aria-label="Done">`;
    return html`<form method="post" class="inline todo-check" data-form="todo-done"><input type="hidden" name="entry" value="${r.entry.id}"><input type="hidden" name="done" value="${r.done ? '0' : '1'}"><input type="checkbox" data-todo-check id="todo-${r.entry.id}"${attr('checked', r.done)} aria-label="Done"></form>`;
  }

  // The mark of an entry imported from WABS: a link to the instance it came from when wabs-sync.toml gives a safe
  // address, its activity in the hover text. Nothing for any other entry, nor for a source that is not one.
  // @relation(SYN-0023, scope=function)
  function sourceMark(m, entry) {
    var from = entry ? SY.parseSource(entry.source) : null;
    if (!from) return '';
    var link = SY.instanceLink(m.sync ? m.sync.url : '', from.workflow, from.instance), what = 'Imported from WABS: ' + from.instance + ', activity ' + from.element;
    return link ? html` <a class="muted" href="${link}" target="_blank" rel="noopener noreferrer" title="${what}. Opens ${link}">WABS</a>` : html` <span class="muted" title="${what}">WABS</span>`;
  }

  // The journal of both _detail.html: its lines newest first (`rows`: the service's journal_rows), the "+" for
  // editors, and the controls of each line; a tender's line shared with others says "(also …)".
  // @relation(CTR-0017, scope=function)
  // @relation(TND-0013, scope=function)
  // @relation(JTD-0006, scope=function)
  function section(ctx, kind, rec, rows, lookup) {
    var m = ctx.model, id = rec.id;
    lookup = lookup || journalLookup(m);
    var line = function (r) {
      var done = r.todo && r.done_at ? D.parts(r.done_at, m.timeZone).date : '';
      return html`<tr>
    <td class="nowrap">${r.date}</td>
    <td>${r.author || '—'}</td>
    <td>${r.todo ? html`${todoBox(ctx, r)}${'\n'}` : ''}${linkedText(r.text, lookup)}${r.shared && r.shared.length ? html` <span class="muted" title="Also in the journal of these tenders">(also ${H.join(r.shared.map(function (t) { return J.tender_title(t); }), ', ')})</span>` : ''}${sourceMark(m, r.entry)}
      ${r.todo ? html`<br><span class="todo-meta muted todo-${r.status}">Todo · ${r.status} · owner: ${r.owner || '—'}${r.due ? ' · due ' + r.due : ''}${done ? ' · done ' + done : ''}</span>` : ''}
      ${r.body ? html`<details><summary>Notes</summary><div class="journal-body rt-content">${richNotes(r.body, lookup)}</div></details>` : ''}
      ${r.event && ctx.can.admin ? html`<span class="actions-row"><a href="${routeOf(kind, 'event-edit', { id: id, event: r.event.id })}">Edit</a></span>` : ''}
      ${r.entry && ctx.can.edit ? html`<span class="actions-row">
        <a href="${routeOf(kind, 'journal-edit', { id: id, entry: r.entry.id })}">Edit</a>
        <a href="${routeOf(kind, 'journal-notes', { id: id, entry: r.entry.id })}">Notes</a>
        ${ctx.can.admin ? html`<form method="post" class="inline" data-form="journal-delete" data-confirm="Delete this journal entry?"><input type="hidden" name="entry" value="${r.entry.id}"><button type="submit" class="link danger">Delete</button></form>` : ''}
      </span>` : ''}</td>
  </tr>`;
    };
    // the fold's marker comes right after the title, before the count and the "+" (UI-0006; its look is app.css's)
    // @relation(UI-0006, scope=line)
    return html`<details class="collapsible" id="journal"${attr('open', takeOpen(kind, id))}>
<summary><h2>Journal</h2> <span class="muted">(${rows.length})</span>
  ${ctx.can.edit ? html`<a class="button" href="${routeOf(kind, 'journal-add', { id: id })}" data-journal-log data-action="journal-log" title="Log an entry" aria-label="Log an entry">+</a>` : ''}</summary>
${rows.length ? html`<table class="data journal">
  <thead><tr><th>Date</th><th>Author</th><th>Description</th></tr></thead>
  <tbody>${rows.map(line)}</tbody>
</table>` : html`<p class="muted">No journal entries yet.</p>`}
</details>`;
  }

  /* ---------------- the entry form (JournalForm of both apps) ---------------- */

  // The fields of JournalForm in its order (Meta.fields, then the declared ones): date, author, description, todo,
  // owner, due; a tender with lots, when the entry is new, also "Common to all the lots" (TND-0014).
  // @relation(CTR-0018, scope=function)
  // @relation(JTD-0002, scope=function)
  // @relation(TND-0014, scope=function)
  // Where tasks are on (`ctx.tasks`), only an entry that is a todo has the todo's fields, and a new one has "Also add a
  // task" with its assignee and its day.
  // @relation(INT-0011, scope=function)
  function entryFields(ctx, kind, rec, entry) {
    var m = ctx.model;
    var options = people(m).map(function (p) { return { value: p.id, label: J.person_label(p) }; });
    var fields = [
      { name: 'date', label: 'Date', type: 'dateinput', required: true },
      { name: 'author', label: 'Author', type: 'select', options: options },
      { name: 'description', label: 'Description', max: JS.DESCRIPTION_MAX, required: true }
    ].concat(todosOff(ctx, entry) ? (entry ? [] : TK.fields(ctx)) : [
      { name: 'todo', label: 'This is a todo', type: 'checkbox' },
      { name: 'owner', label: 'Owner', type: 'select', options: options, help: 'Who shall solve the todo' },
      { name: 'due', label: 'Due', type: 'dateinput' }
    ]);
    if (kind === 'tender' && !entry && rec && m.refs.lots.list(rec.id).length) fields.push({ name: 'common', label: 'Common to all the lots', type: 'checkbox' });
    return fields.map(function (f) { return Object.assign({ helpClass: 'muted' }, f); });
  }

  // What the form opens with: a new entry is dated today and signed by the person of "Who am I?"; a tender's is
  // common to its lots until the contract phase. An entry opens with what it is (JTD-0003).
  // @relation(JTD-0003, scope=function)
  function entryValues(ctx, kind, rec, entry) {
    if (!entry) {
      var v = { date: ctx.today ? ctx.today() || '' : '', author: ctx.actor && ctx.actor.person && ctx.model.person.has(ctx.actor.person) ? ctx.actor.person : '' };
      if (kind === 'tender' && rec) v.common = TS.common_default(rec);
      return v;
    }
    return { date: entry.date, author: entry.author || '', description: entry.description, todo: entry.kind === 'todo', owner: entry.owner || '', due: entry.due || '' };
  }

  // A box that is not ticked sends nothing; to the services that would mean "leave it" (JTD-0003): it is false.
  function boxes(values) {
    return Object.assign({}, values, { todo: values.todo ? values.todo : '', common: values.common ? values.common : '' });
  }

  // journal_form.html of contracts and of tenders
  // @relation(CTR-0018, scope=function)
  // @relation(TND-0014, scope=function)
  function renderEntryForm(ctx, kind, rec, entry) {
    var refused = ctx.form && ctx.form.name === 'journal-entry' ? ctx.form : null;
    var fields = entryFields(ctx, kind, rec, entry);
    var values = refused ? refused.values : entryValues(ctx, kind, rec, entry);
    var shared = kind === 'tender' && entry && tendersOf(ctx.model, entry.id).length > 1;
    return html`<p><a data-back href="${detailHref(kind, rec.id)}">‹ Back</a></p>
<h1>${entry ? 'Edit journal entry' : 'New journal entry'}</h1>
${linkPicker()}
<form method="post" class="stack" id="record-form" data-form="journal-entry">
  ${fields.map(function (f) { return F.field(f, Object.prototype.hasOwnProperty.call(values, f.name) ? values[f.name] : '', refused ? refused.errors : {}); })}
  ${shared ? html`<p class="muted">This entry is in the journal of several tenders; a change shows in all of them.</p>` : ''}
</form>${!entry && ctx.tasks ? TK.away(ctx) : ''}
${F.actions({ canDelete: !!entry && ctx.can.admin, deleteMessage: 'Delete this journal entry?' })}`;
  }

  /* ---------------- the Log modal (_journal_modal.html) ---------------- */

  // The modal for a new entry, dated today (CTR-0021): the date a hidden field (the service dates it today whatever
  // is sent), the other fields as the page form, the link picker, Save and Cancel. `errors`: a refused save.
  // @relation(CTR-0021, scope=function)
  function modalHtml(ctx, kind, rec, values, errors) {
    errors = errors || {};
    var fields = entryFields(ctx, kind, rec, null).filter(function (f) { return f.name !== 'date'; });
    var shown = fields.map(function (f) { return f.name; }).concat(['date']);
    var left = Object.keys(errors).filter(function (k) { return shown.indexOf(k) < 0; }).map(function (k) { return errors[k].join(' '); }).join(' ');
    var today = ctx.today ? ctx.today() || '' : '';
    return html`<dialog class="jmodal" data-journal-modal aria-labelledby="jmodal-title">
  <form method="post" data-journal-form data-form="journal-modal">
    <h2 id="jmodal-title">Log · ${titleOf(kind, rec)}</h2>
    <p class="muted">Today, ${today}</p>
    ${left || errors.date ? html`<p class="msg error">${[left].concat(errors.date || []).filter(Boolean).join(' ')}</p>` : ''}
    <input type="hidden" name="date" value="${today}" id="id_date">
    ${fields.map(function (f) { return F.field(f, Object.prototype.hasOwnProperty.call(values, f.name) ? values[f.name] : '', errors); })}${ctx.tasks ? TK.away(ctx) : ''}
    ${linkPicker()}
    <div class="jmodal-actions">
      <button type="submit">Save</button>
      <button type="button" data-journal-cancel>Cancel</button>
    </div>
  </form>
</dialog>`;
  }

  // Browser: the modal shown over the page, inside the detail whose "+" opened it (so that its form is that detail's,
  // in the side panel too); Cancel and Escape close it, saving nothing.
  function openModal(host, markup) {
    var doc = root.document;
    if (!doc || !host) return null;
    var holder = doc.createElement('div');
    H.put(holder, markup);
    var dialog = holder.querySelector('[data-journal-modal]');
    host.appendChild(dialog);
    dialog.addEventListener('cancel', function (e) { e.preventDefault(); closeModal(dialog); });
    dialog.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('[data-journal-cancel]')) closeModal(dialog); });
    if (dialog.showModal) dialog.showModal(); else dialog.setAttribute('open', '');
    var field = dialog.querySelector('.has-error input, .has-error textarea, .has-error select') || dialog.querySelector('#id_description');
    if (field) field.focus();
    return dialog;
  }
  function closeModal(dialog) {
    if (!dialog) return;
    if (dialog.open && dialog.close) dialog.close();
    dialog.remove();
    var shell = root.CM && root.CM.shell;
    if (shell && shell.settle) shell.settle(); // what was typed in it is given up: nothing is asked about it (UI-0032)
  }

  // The "+" of the journal: the Log modal (the link's own page, journal-add, when there is no document).
  // @relation(CTR-0021, scope=function)
  function logAction(ctx, el) {
    var kind = kindOf(ctx.route), rec = recordOf(ctx.model, kind, ctx.route.params.id);
    if (!ctx.can.edit || !rec) return;
    var host = el && el.closest ? el.closest('#detail-body') || el.closest('#view') : null;
    if (!host) { ctx.go(routeOf(kind, 'journal-add', { id: rec.id })); return; }
    openModal(host, modalHtml(ctx, kind, rec, entryValues(ctx, kind, rec, null), {}));
  }

  // A new entry, and its task when one was asked for: {entry, task}.
  // @relation(INT-0011, scope=function)
  async function added(ctx, repo, kind, id, values, opts) {
    TK.movedForm(ctx, values);
    if (!ctx.tasks) return { entry: await KINDS[kind].service.add_journal_entry(repo, ctx.actor, id, boxes(values), opts), task: null };
    return TT.add_entry(kind, repo, ctx.actor, id, boxes(values), opts, TK.side(ctx, repo));
  }
  function addedText(saved) { return saved.task ? 'Journal entry and task added.' : 'Journal entry added.'; }

  // Save in the modal: "Journal entry added." and the detail drawn again (the side panel too); a refused entry keeps
  // the modal open with the reasons under its fields (CTR-0021). Returns the errors, for the tests.
  // @relation(CTR-0021, scope=function)
  async function modalSubmit(ctx, values, formEl) {
    var kind = kindOf(ctx.route), id = ctx.route.params.id, errors = null;
    var saved = await ctx.run(async function (repo) {
      try {
        return await added(ctx, repo, kind, id, values, { modal: true });
      } catch (e) {
        if (e && e.name === 'FormError' && e.errors && Object.keys(e.errors).length) { errors = e.errors; return null; }
        throw e;
      }
    });
    var dialog = formEl && formEl.closest ? formEl.closest('[data-journal-modal]') : null;
    if (errors) {
      var rec = recordOf(ctx.model, kind, id);
      if (dialog && rec) {
        var host = dialog.parentNode;
        closeModal(dialog);
        openModal(host, modalHtml(ctx, kind, rec, values, errors));
        if (root.CM && root.CM.shell) root.CM.shell.dirty = true; // shown again as typed, and still not saved (UI-0032)
      }
      return { errors: errors };
    }
    closeModal(dialog);
    if (saved) { markOpen(kind, id); stay(ctx, addedText(saved)); }
    return { errors: null, saved: saved ? saved.entry : saved };
  }

  /* ---------------- the actions of the detail ---------------- */

  // An action of the detail that leaves the view where it is: drawn again (the shell keeps the side panel open on the
  // item when it was one: UI-0016, the original replaces the detail where it stands), and the Journal open when it was.
  // @relation(UI-0016, scope=function)
  function stay(ctx, message) {
    keepOpen(ctx, function () { ctx.done(message, null); });
  }
  // `draw()` draws the view again; the Journal of the record is left as it was.
  function keepOpen(ctx, draw) {
    var doc = root.document, journal = doc && doc.getElementById ? doc.getElementById('journal') : null, open = !!(journal && journal.open);
    if (open) markOpen(kindOf(ctx.route), ctx.route.params.id);
    draw();
    var now = open && doc.getElementById('journal');
    if (now) now.open = true;
  }

  // The box of a todo (JTD-0004), as journal_done: no message of its own.
  // @relation(JTD-0004, scope=function)
  async function todoDone(ctx, values) {
    var kind = kindOf(ctx.route), id = ctx.route.params.id;
    if (await ctx.run(function (repo) { return KINDS[kind].service.complete_journal_todo(repo, ctx.actor, id, values.entry, values.done === '1'); })) stay(ctx, null);
  }

  // "Journal entry deleted." (administrators), as journal_delete; a shared entry leaves every tender (TND-0014).
  // @relation(CTR-0018, scope=function)
  // @relation(JTD-0008, scope=function)
  async function journalDelete(ctx, values) {
    var kind = kindOf(ctx.route), id = ctx.route.params.id;
    if (await ctx.run(function (repo) { return KINDS[kind].service.delete_journal_entry(repo, ctx.actor, id, values.entry); })) stay(ctx, 'Journal entry deleted.');
  }

  var detailForms = { 'todo-done': todoDone, 'journal-delete': journalDelete, 'journal-modal': modalSubmit };
  var detailActions = { 'journal-log': logAction };

  /* ---------------- the pages ---------------- */

  // Where a journal form goes when it is saved: the view it was opened from (UI-0014), else the record's detail,
  // with its Journal open.
  function back(ctx, kind, id) {
    markOpen(kind, id);
    return ctx.back ? ctx.back(detailHref(kind, id)) : detailHref(kind, id);
  }

  // The checks of the original's views, in their order: the role (tenant_view: 403), then the record and the entry
  // (get_object_or_404).
  function guard(ctx, need, find) {
    if (!(need === 'admin' ? ctx.can.admin : ctx.can.edit)) return { page: P.forbidden };
    var kind = kindOf(ctx.route), rec = recordOf(ctx.model, kind, ctx.route.params.id);
    if (!rec) return { page: P.notfound };
    var item = find ? find(ctx.model, kind, rec) : null;
    if (find && !item) return { page: P.notfound };
    return { kind: kind, rec: rec, item: item };
  }
  function entryNotFound(ctx) { return P.notfound.render(ctx); }

  // @relation(CTR-0018, scope=function)
  // @relation(TND-0014, scope=function)
  async function saveEntry(ctx, values) {
    var kind = kindOf(ctx.route), id = ctx.route.params.id, entryId = ctx.route.params.entry || null, svc = KINDS[kind].service;
    var fields = F.names(entryFields(ctx, kind, recordOf(ctx.model, kind, id), entryId ? entryOf(ctx.model, kind, id, entryId) || {} : null));
    var saved = await ctx.run(function (repo) {
      return entryId ? svc.update_journal_entry(repo, ctx.actor, id, entryId, boxes(values)) : added(ctx, repo, kind, id, values);
    }, { form: 'journal-entry', values: values, fields: fields });
    if (saved) ctx.done(entryId ? 'Journal entry saved.' : addedText(saved), back(ctx, kind, id));
  }

  // @relation(CTR-0018, scope=function)
  async function removeEntry(ctx) {
    var kind = kindOf(ctx.route), id = ctx.route.params.id, entryId = ctx.route.params.entry;
    if (await ctx.run(function (repo) { return KINDS[kind].service.delete_journal_entry(repo, ctx.actor, id, entryId); })) ctx.done('Journal entry deleted.', back(ctx, kind, id));
  }

  var findEntry = function (ctx) { return function (m, kind, rec) { return entryOf(m, kind, rec.id, ctx.route.params.entry); }; };

  var add = {
    title: function (ctx) { var g = guard(ctx, 'edit'); return g.page ? g.page.title(ctx) : 'New journal entry'; },
    render: function (ctx) { var g = guard(ctx, 'edit'); return g.page ? g.page.render(ctx) : renderEntryForm(ctx, g.kind, g.rec, null); },
    forms: { 'journal-entry': saveEntry }
  };

  var edit = {
    title: function (ctx) { var g = guard(ctx, 'edit', findEntry(ctx)); return g.page ? g.page.title(ctx) : 'Edit journal entry'; },
    render: function (ctx) { var g = guard(ctx, 'edit', findEntry(ctx)); return g.page ? g.page.render(ctx) : renderEntryForm(ctx, g.kind, g.rec, g.item); },
    forms: { 'journal-entry': saveEntry, delete: removeEntry }
  };

  /* ---------------- the notes page (journal_notes.html) ---------------- */

  // @relation(JRN-0001, scope=function)
  // @relation(JRN-0002, scope=function)
  // @relation(JRN-0005, scope=function)
  // @relation(UI-0032, scope=function)
  function renderNotes(ctx, kind, rec, entry) {
    var typed = ctx.form && ctx.form.name === 'journal-notes' ? ctx.form : null; // written and not saved
    return html`<p><a data-back href="${detailHref(kind, rec.id)}">‹ Back</a></p>
<h1>Notes</h1>
<p class="muted">${titleOf(kind, rec)} · ${entry.date} · ${entry.description}</p>
${linkPicker()}
<form method="post" class="stack" id="record-form" data-form="journal-notes" data-rich-form>
  <input type="hidden" name="notes" value="" data-rt-input>
  <div class="rt-toolbar" role="toolbar" aria-label="Text formatting" data-rt-toolbar>
    <button type="button" data-rt="bold" title="Bold (⌘B)" aria-label="Bold"><b>B</b></button>
    <button type="button" data-rt="italic" title="Italic (⌘I)" aria-label="Italic"><i>I</i></button>
    <button type="button" data-rt="h2" title="Heading" aria-label="Heading">H2</button>
    <button type="button" data-rt="h3" title="Subheading" aria-label="Subheading">H3</button>
    <button type="button" data-rt="p" title="Normal text" aria-label="Normal text">¶</button>
    <button type="button" data-rt="ul" title="Bulleted list" aria-label="Bulleted list">• List</button>
    <button type="button" data-rt="ol" title="Numbered list" aria-label="Numbered list">1. List</button>
    <button type="button" data-rt="link" title="Link" aria-label="Link">Link</button>
    <button type="button" data-rt="unlink" title="Remove link" aria-label="Remove link">Unlink</button>
    <button type="button" data-rt="image" title="Insert a picture" aria-label="Insert a picture">Image</button>
    <button type="button" data-rt="table" title="Insert a table" aria-label="Insert a table">Table</button>
    <button type="button" data-rt="row" title="Add a row below the cursor" aria-label="Add a row">+ Row</button>
    <button type="button" data-rt="col" title="Add a column after the cursor" aria-label="Add a column">+ Column</button>
    <button type="button" data-rt="deltable" title="Delete the table under the cursor" aria-label="Delete the table">Delete table</button>
    <input type="file" accept="${ACCEPT}" hidden data-rt-file aria-label="Picture to insert">
  </div>
  <div class="rt-editor journal-body" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Notes" spellcheck="true"
       data-rt-editor data-max-mb="${MAX_MB}">${editorNotes(typed ? typed.values.notes : entry.body)}</div>
  <p class="muted" role="status" data-rt-status>Pictures: PNG, JPEG, GIF or WebP, up to ${MAX_MB} MB.</p>
</form>
${F.actions({})}`;
  }

  // POST: the notes, cleaned by the service; "Notes saved." and the view it came from. Refused (too long): the message,
  // and the editor keeps what was written (JRN-0006).
  // @relation(JRN-0001, scope=function)
  // @relation(JRN-0006, scope=function)
  async function saveNotes(ctx, values) {
    var kind = kindOf(ctx.route), id = ctx.route.params.id, entryId = ctx.route.params.entry;
    var notes = typeof values.notes === 'string' ? values.notes : '';
    if (await ctx.run(function (repo) { return KINDS[kind].service.update_journal_notes(repo, ctx.actor, id, entryId, notes); },
      { form: 'journal-notes', values: { notes: notes }, typed: ['notes'] })) ctx.done('Notes saved.', back(ctx, kind, id));
  }

  // A picture chosen, pasted or dropped in the editor (notes-editor.js gives its bytes): written to images/ by the
  // service, which checks the role, the size and the kind (JRN-0005). {src, id, ext}, or {error} for the line under
  // the editor; a refusal of another kind (the role, the folder) is shown as errors.js decides, and gives {error: ''}.
  // @relation(JRN-0005, scope=function)
  async function addPicture(ctx, el, bytes) {
    var refused = null;
    var r = await ctx.run(async function (repo) {
      try { return await CS.add_journal_image(repo, ctx.actor, bytes); } catch (e) {
        if (e && e.name === 'ContractsError') { refused = e.message; return null; }
        throw e;
      }
    });
    if (refused !== null) return { error: refused };
    return r && r.src ? r : { error: '' };
  }

  var notes = {
    title: function (ctx) {
      var g = guard(ctx, 'edit', findEntry(ctx));
      return g.page ? g.page.title(ctx) : 'Notes · ' + FMT.truncatechars(g.item.description, 60);
    },
    render: function (ctx) { var g = guard(ctx, 'edit', findEntry(ctx)); return g.page ? g.page.render(ctx) : renderNotes(ctx, g.kind, g.rec, g.item); },
    forms: { 'journal-notes': saveNotes },
    actions: { 'rt-picture': addPicture }
  };

  /* ---------------- correcting a change of state (event_form.html) ---------------- */

  // EventForm: date, time, author, text (labelled Description); the states can't be changed.
  // @relation(CTR-0028, scope=function)
  // @relation(TND-0019, scope=function)
  function eventFields() {
    return [
      { name: 'date', label: 'Date', type: 'dateinput', required: true },
      { name: 'time', label: 'Time', type: 'time' },
      { name: 'author', label: 'Author', max: JE.AUTHOR_MAX },
      { name: 'text', label: 'Description', max: JE.TEXT_MAX, required: true }
    ];
  }
  // EventForm.for_event: the local day and time (the seconds dropped), the author and the text
  function eventValues(m, ev) {
    var local = D.parts(ev.at, m.timeZone);
    return { date: local.date, time: local.time.slice(0, 5) + ':00', author: ev.author || '', text: ev.text || '' };
  }

  // @relation(CTR-0028, scope=function)
  function renderEvent(ctx, kind, rec, ev) {
    var refused = ctx.form && ctx.form.name === 'event' ? ctx.form : null;
    return html`<p><a data-back href="${detailHref(kind, rec.id)}">‹ Back</a></p>
<h1>Edit change of state</h1>
${ev.from_state || ev.to_state ? html`<p class="muted">${ev.from_state || '—'} → ${ev.to_state || '—'}: the states can't be changed.</p>` : ''}
${F.form({ name: 'event', cls: 'stack', fields: eventFields(), values: refused ? refused.values : eventValues(ctx.model, ev), errors: refused ? refused.errors : {} })}
${F.actions({})}`;
  }

  // "Change of state saved." and the view it came from
  // @relation(CTR-0028, scope=function)
  // @relation(TND-0019, scope=function)
  async function saveEvent(ctx, values) {
    var kind = kindOf(ctx.route), id = ctx.route.params.id, eventId = ctx.route.params.event;
    var saved = await ctx.run(function (repo) { return KINDS[kind].service.update_event(repo, ctx.actor, id, eventId, values); },
      { form: 'event', values: values, fields: F.names(eventFields()) });
    if (saved) ctx.done('Change of state saved.', back(ctx, kind, id));
  }

  var findEvent = function (ctx) { return function (m, kind, rec) { return eventOf(m, kind, rec.id, ctx.route.params.event); }; };
  var event = {
    title: function (ctx) { var g = guard(ctx, 'admin', findEvent(ctx)); return g.page ? g.page.title(ctx) : 'Edit change of state'; },
    render: function (ctx) { var g = guard(ctx, 'admin', findEvent(ctx)); return g.page ? g.page.render(ctx) : renderEvent(ctx, g.kind, g.rec, g.item); },
    forms: { event: saveEvent }
  };

  return { KINDS: KINDS, ACCEPT: ACCEPT, kindOf: kindOf, recordOf: recordOf, entryOf: entryOf, eventOf: eventOf, journalLookup: journalLookup,
    linkedText: linkedText, folderPictures: folderPictures, richNotes: richNotes, editorNotes: editorNotes, linkSearch: linkSearch,
    linkPicker: linkPicker, linkResults: linkResults, section: section, entryFields: entryFields, entryValues: entryValues,
    eventFields: eventFields, eventValues: eventValues, modalHtml: modalHtml, modalSubmit: modalSubmit, stay: stay, keepOpen: keepOpen,
    detailForms: detailForms, detailActions: detailActions, entryNotFound: entryNotFound, addPicture: addPicture,
    add: add, edit: edit, notes: notes, event: event };
});
