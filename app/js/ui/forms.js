/*
 * Forms as the original's templates draw them (lookup_form.html, _form_actions.html): a <p class="field"> per field
 * with its label and widget as Django renders them (id "id_<name>", maxlength, required), and, when the service
 * refused the form (a FormError), "has-error" and a <span class="field-error"> per message under the field, as a
 * bound Django form shows them. Pure except values(), which reads a form of the page.
 *
 *   field(spec, value, errors)     spec: {name, label, type: text|textarea|select|multiselect|date|dateinput|number|
 *                                  time, checkbox, max, required, options: [{value, label}], help (helpClass: its class),
 *                                  rows (of a textarea), blank: label of the empty choice}; dateinput is the
 *                                  browser's date picker, date a text box; multiselect takes a list of ids
 *   form(opts)                     <form class="stack narrow" id="record-form" data-form="..."> with its fields;
 *                                  opts: {id, name, fields, values, errors, cls}
 *   actions(opts)                  _form_actions.html: Save, and Delete (administrators, existing records) tied to a
 *                                  form of its own with data-confirm; opts: {form, canDelete, deleteMessage}
 *   values(form)                   {name: value} of a form of the page (browser): text as typed, a checkbox
 *                                  present only when ticked, a multiple select as a list
 *   changes(form, also)            {name: value} of the fields changed since the form was drawn (browser)
 *   putBack(form, given)           puts what changes() gave into the same form drawn again (UI-0032)
 *   initial(form)                  the same for what the form held when it was drawn, whatever was typed since
 *   merged(typed, base, now)       a form drawn again on newer records: what the person changed (typed is not base) as
 *                                  typed, everything else as it is now (STO-0045)
 *   keepStored(options, stored, labelOf)  the choices with the stored links that are not among them (STO-0040)
 */
// @relation(UI-0010, scope=file)
// @relation(SEC-0003, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('./html.js') : root.CM.html);
  if (node) module.exports = api;
  else (root.CM = root.CM || {}).forms = api;
})(typeof self !== 'undefined' ? self : globalThis, function (H) {
  'use strict';

  var html = H.html, attr = H.attr;
  var BLANK = '---------'; // Django's empty choice

  function str(v) { return v === null || v === undefined ? '' : String(v); }
  function list(v) { return (Array.isArray(v) ? v : v === null || v === undefined || v === '' ? [] : [v]).map(str); }

  function widget(spec, value) {
    var id = 'id_' + spec.name;
    switch (spec.type) {
      case 'textarea':
        return html`<textarea name="${spec.name}" cols="40" rows="${spec.rows || 10}"${attr('maxlength', spec.max)}${attr('required', !!spec.required)} id="${id}">${'\n' + str(value)}</textarea>`;
      case 'select':
        return html`<select name="${spec.name}"${attr('required', !!spec.required)} id="${id}">
${spec.required && !spec.blank ? '' : html`  <option value=""${attr('selected', str(value) === '')}>${spec.blank || BLANK}</option>
`}${(spec.options || []).map(function (o) { return html`  <option value="${o.value}"${attr('selected', str(o.value) === str(value))}>${o.label}</option>
`; })}</select>`;
      case 'multiselect': // Django's SelectMultiple: no empty choice, `value` is a list of ids
        return html`<select name="${spec.name}" id="${id}" multiple>
${(spec.options || []).map(function (o) { return html`  <option value="${o.value}"${attr('selected', list(value).indexOf(str(o.value)) >= 0)}>${o.label}</option>
`; })}</select>`;
      case 'checkbox':
        return html`<input type="checkbox" name="${spec.name}" id="${id}"${attr('checked', !!value)}>`;
      case 'dateinput': // Django's DateInput with input_type "date" (the original's ContractForm)
        return html`<input type="date" name="${spec.name}" value="${str(value)}"${attr('required', !!spec.required)} id="${id}">`;
      case 'time': // Django's TimeInput with input_type "time" (the original's EventForm)
        return html`<input type="time" name="${spec.name}" value="${str(value)}"${attr('required', !!spec.required)} id="${id}">`;
      case 'date':
        return html`<input type="text" name="${spec.name}" value="${str(value)}" placeholder="YYYY-MM-DD"${attr('required', !!spec.required)} id="${id}">`;
      case 'number':
        return html`<input type="number" name="${spec.name}" value="${str(value)}"${attr('min', spec.min)}${attr('max', spec.maxValue)}${attr('required', !!spec.required)} id="${id}">`;
      default:
        return html`<input type="text" name="${spec.name}" value="${str(value)}"${attr('maxlength', spec.max)}${attr('required', !!spec.required)} id="${id}">`;
    }
  }

  // @relation(UI-0010, scope=function)
// @relation(UI-0021, scope=file)
  function field(spec, value, errors) {
    var list = errors && Object.prototype.hasOwnProperty.call(errors, spec.name) ? errors[spec.name] : [];
    return html`<p class="field${list.length ? ' has-error' : ''}">
      <label for="id_${spec.name}">${spec.label}</label>${widget(spec, value)}
      ${spec.help ? html`<small${attr('class', spec.helpClass)}>${spec.help}</small>` : ''}${list.map(function (e) { return html`<span class="field-error">${e}</span>`; })}
    </p>`;
  }

  function form(opts) {
    var values = opts.values || {}, errors = opts.errors || {};
    return html`<form method="post" class="${opts.cls || 'stack narrow'}" id="${opts.id || 'record-form'}" data-form="${opts.name}">
  ${opts.fields.map(function (f) { return field(f, Object.prototype.hasOwnProperty.call(values, f.name) ? values[f.name] : '', errors); })}
</form>`;
  }

  // The choices of a select with the links the record holds that are not among them (a record that does not exist, a
  // scope with sub-scopes): offered, so that the form sends them back and a save keeps them as written (STO-0040).
  // `stored`: an id, a list of ids or nothing; `labelOf(id)`: the label of one, or nothing for "<id> (not found)".
  // @relation(STO-0040, scope=function)
  function keepStored(options, stored, labelOf) {
    var have = new Set(options.map(function (o) { return str(o.value); }));
    var extra = list(stored).filter(function (id) { return id && !have.has(id) && (have.add(id), true); });
    return options.concat(extra.map(function (id) { return { value: id, label: (labelOf && labelOf(id)) || id + ' (not found)' }; }));
  }

  // The names of the fields a form shows, for the errors of a FormError that none of them shows (errors.leftOver).
  function names(fields) { return fields.map(function (f) { return f.name; }); }

  // _form_actions.html. The delete form is tied to the button by the `form` attribute (forms can't be nested); the
  // shell asks data-confirm before it calls the page (SEC-0003).
  // @relation(UI-0010, scope=function)
  // @relation(SEC-0003, scope=function)
  function actions(opts) {
    opts = opts || {};
    return html`<p class="form-actions">
  <button type="submit" form="${opts.form || 'record-form'}">Save</button>
  ${opts.canDelete ? html`<button type="submit" form="record-delete-form" class="danger">Delete</button>` : ''}
</p>
${opts.canDelete ? html`<form id="record-delete-form" method="post" data-form="delete" data-confirm="${opts.deleteMessage || 'Delete this record?'}"></form>` : ''}`;
  }

  // Browser: what a form of the page holds.
  function values(formEl) {
    var out = {};
    Array.prototype.forEach.call(formEl.elements, function (el) {
      if (!el.name || el.disabled) return;
      if (el.type === 'checkbox') { if (el.checked) out[el.name] = el.value || 'on'; return; }
      if (el.type === 'radio') { if (el.checked) out[el.name] = el.value; return; }
      if (el.tagName === 'SELECT' && el.multiple) {
        out[el.name] = Array.prototype.filter.call(el.options, function (o) { return o.selected; }).map(function (o) { return o.value; });
        return;
      }
      if (el.type === 'submit' || el.type === 'button') return;
      out[el.name] = el.value;
    });
    return out;
  }

  // Browser: the fields the person changed since the form was drawn, {name: value}, with false for a box unticked and
  // `also` (names) counted as changed. What a form drawn again over a newer record puts back (UI-0032).
  // @relation(UI-0032, scope=function)
  function changes(formEl, also) {
    var now = values(formEl), out = {};
    Array.prototype.forEach.call(formEl.elements, function (el) {
      if (!el.name || el.disabled || el.type === 'submit' || el.type === 'button') return;
      var changed = el.type === 'checkbox' || el.type === 'radio' ? el.checked !== el.defaultChecked
        : el.tagName === 'SELECT' ? selectChanged(el) : el.value !== el.defaultValue;
      if (changed || (also && also.indexOf(el.name) >= 0)) out[el.name] = Object.prototype.hasOwnProperty.call(now, el.name) ? now[el.name] : false;
    });
    return out;
  }
  // Browser: puts values changed() gave back into the same form drawn again.
  // @relation(UI-0032, scope=function)
  function putBack(formEl, given) {
    Array.prototype.forEach.call(formEl.elements, function (el) {
      if (!el.name || el.disabled || !Object.prototype.hasOwnProperty.call(given, el.name)) return;
      var v = given[el.name];
      if (el.type === 'checkbox') el.checked = v !== false;
      else if (el.type === 'radio') el.checked = el.value === v;
      else if (el.tagName === 'SELECT' && el.multiple) Array.prototype.forEach.call(el.options, function (o) { o.selected = list(v).indexOf(o.value) >= 0; });
      else el.value = str(v);
    });
  }
  // A select whose markup selects nothing shows its first choice: that is what it was.
  function selectChanged(el) {
    var options = Array.prototype.slice.call(el.options), was = options.filter(function (o) { return o.defaultSelected; });
    if (!was.length && !el.multiple) was = options.slice(0, 1);
    return options.some(function (o) { return o.selected !== (was.indexOf(o) >= 0); });
  }

  // Browser: what a form of the page held when it was drawn (the default* of its controls), as values() gives it.
  // @relation(STO-0045, scope=function)
  function initial(formEl) {
    var out = {};
    Array.prototype.forEach.call(formEl.elements, function (el) {
      if (!el.name || el.disabled || el.type === 'submit' || el.type === 'button') return;
      if (el.type === 'checkbox' || el.type === 'radio') { if (el.defaultChecked) out[el.name] = el.value || 'on'; return; }
      if (el.tagName === 'SELECT') {
        var drawn = Array.prototype.filter.call(el.options, function (o) { return o.defaultSelected; }).map(function (o) { return o.value; });
        // a select drawn with none chosen shows its first option
        out[el.name] = el.multiple ? drawn : drawn.length ? drawn[drawn.length - 1] : el.options.length ? el.options[0].value : '';
        return;
      }
      out[el.name] = el.defaultValue;
    });
    return out;
  }

  // The values of a form drawn again after the folder was read again: a field the person did not change shows what the
  // folder has now, or saving again would undo what somebody else changed there. An absent name is a box not ticked.
  // @relation(STO-0045, scope=function)
  function merged(typed, base, now) {
    var has = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };
    var get = function (o, k) { return has(o, k) ? JSON.stringify(o[k]) : null; };
    var out = {};
    Object.keys(Object.assign({}, now, base, typed)).forEach(function (k) {
      var from = get(typed, k) === get(base, k) ? now : typed;
      if (has(from, k)) out[k] = from[k];
    });
    return out;
  }

  return { changes: changes, putBack: putBack, BLANK: BLANK, field: field, form: form, names: names, actions: actions, values: values, initial: initial, merged: merged, keepStored: keepStored };
});
