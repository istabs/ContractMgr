/*
 * The escaping template of every page: html`<p class="${cls}">${text}</p>` gives a SafeHtml whose every interpolated
 * value was escaped, so that nothing read from the data folder (untrusted: SEC-0001, STO-0014) can become markup.
 *
 *   html`...`        a SafeHtml; each ${value} is escaped for where it stands:
 *                      - text and quoted attributes: & < > " ' escaped;
 *                      - href / src / action / formaction / xlink:href: also checked by safeUrl (below);
 *                      - an unquoted attribute value, an on* attribute, or a value between attributes (other
 *                        than attr()): refused (an Error: a bug of the page);
 *                    null, undefined and false give nothing; true gives "true"; an array gives its items, each
 *                    escaped unless it is a SafeHtml; a SafeHtml is put as it is.
 *   attr(name, value)  an attribute that may be absent, to put between the attributes of a tag:
 *                    html`<th${attr('class', num && 'num')}>`; the only value accepted there.
 *   raw(text)        a SafeHtml of text already safe (markup written in the code, or the sanitiser's output). Never
 *                    for a value read from the folder.
 *   escape(text)     the text escaped, as a string.
 *   safeUrl(url, kind)  the address as it may stand in an attribute, or BLOCKED ('about:invalid'):
 *                    'href' accepts a route of the page (#...), a relative path, http:, https: and mailto:;
 *                    'src' a relative path and blob: (the pictures of the folder). No javascript:, data:, vbscript:,
 *                    file:, no protocol-relative "//host" nor "/\host", whatever the case, blanks or control characters.
 *   put(element, safe)  the one way a page puts markup into the document: only a SafeHtml is accepted.
 */
// @relation(SEC-0001, scope=file)
// @relation(SEC-0003, scope=file)
// @relation(STO-0014, scope=file)
// @relation(SEC-0004, scope=file)
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.CM = root.CM || {}).html = api;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  var BLOCKED = 'about:invalid';

  function SafeHtml(text) { this.text = String(text); }
  SafeHtml.prototype.toString = function () { return this.text; };

  function isSafe(x) { return x instanceof SafeHtml; }

  // An attribute that is there or not: attr('aria-sort', x) is ` aria-sort="..."`, or nothing when x is null,
  // undefined, false or ''; true gives the attribute without a value (hidden, disabled). The name is written in the
  // code; it must be a plain name and no event handler. The value is escaped, and an address checked (safeUrl).
  function SafeAttr(text) { this.text = text; }
  SafeAttr.prototype.toString = function () { return this.text; };
  function attr(name, value) {
    if (!/^[a-zA-Z_:][-a-zA-Z0-9_:.]*$/.test(name) || /^on/i.test(name)) throw new Error('attr: not an attribute name: ' + name);
    if (value === null || value === undefined || value === false || value === '') return new SafeAttr('');
    if (value === true) return new SafeAttr(' ' + name);
    var v = isSafe(value) ? value.text : String(value);
    if (URL_ATTRS.test(name)) v = safeUrl(v, name.toLowerCase() === 'src' ? 'src' : 'href');
    return new SafeAttr(' ' + name + '="' + escape(v) + '"');
  }
  function raw(text) { return new SafeHtml(text === null || text === undefined ? '' : text); }

  var ENTITY = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function escape(text) { return String(text).replace(/[&<>"']/g, function (c) { return ENTITY[c]; }); }

  // The address without what a browser ignores in it (blanks and control characters at the ends, tabs and line
  // breaks anywhere: "java\nscript:" is "javascript:" to a browser).
  function cleanUrl(url) {
    // eslint-disable-next-line no-control-regex
    return String(url).replace(/[\t\n\r]/g, '').replace(/^[\u0000-\u0020]+|[\u0000-\u0020]+$/g, '');
  }

  // @relation(SEC-0001, scope=function)
  function safeUrl(url, kind) {
    if (url === null || url === undefined) return '';
    var u = cleanUrl(url);
    if (u === '') return '';
    // eslint-disable-next-line no-control-regex
    if (/[\u0000-\u001f\u007f]/.test(u)) return BLOCKED;
    var scheme = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(u);
    if (scheme) {
      var s = scheme[1].toLowerCase();
      var ok = kind === 'src' ? s === 'blob' : (s === 'http' || s === 'https' || s === 'mailto');
      return ok ? u : BLOCKED;
    }
    if (/^[/\\]{2}|^\/\\/.test(u)) return BLOCKED; // "//host", "\\host", "/\host": another site
    if (kind === 'src' && u.charAt(0) === '#') return BLOCKED;
    return u;
  }

  // Where an interpolation stands is read from the literal markup before it, by a small scanner of HTML that the
  // literal parts of the template go through in order (values never do: they are escaped, so they can't open or
  // close a tag or a quote). Modes: text, tag (between attributes), eq (after "="), value (inside quotes), unquoted.
  var URL_ATTRS = /^(?:href|src|action|formaction|xlink:href|poster|srcset)$/i;
  var BLANK = /[\s/]/;
  function scan(st, s) {
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      switch (st.mode) {
        case 'text': if (ch === '<') { st.mode = 'tag'; st.cur = ''; st.last = ''; } break;
        case 'tag':
          if (ch === '>') st.mode = 'text';
          else if (ch === '=') { st.attr = st.cur || st.last; st.cur = ''; st.mode = 'eq'; }
          else if (BLANK.test(ch)) { if (st.cur) st.last = st.cur; st.cur = ''; }
          else st.cur += ch;
          break;
        case 'eq':
          if (ch === '"' || ch === "'") { st.mode = 'value'; st.quote = ch; st.text = ''; }
          else if (ch === '>') st.mode = 'text';
          else if (!/\s/.test(ch)) st.mode = 'unquoted';
          break;
        case 'value':
          if (ch === st.quote) { st.mode = 'tag'; st.cur = ''; st.last = ''; } else st.text += ch;
          break;
        case 'unquoted':
          if (ch === '>') st.mode = 'text'; else if (/\s/.test(ch)) { st.mode = 'tag'; st.cur = ''; st.last = ''; }
          break;
      }
    }
  }
  function contextOf(st) {
    if (st.mode === 'text') return { kind: 'text' };
    if (st.mode === 'tag') return { kind: 'tag' }; // only attributes made with attr() may stand there (see one)
    if (st.mode !== 'value') throw new Error('html``: the value of attribute "' + st.attr + '" must be quoted');
    var name = String(st.attr).toLowerCase();
    if (/^on/.test(name)) throw new Error('html``: no value can go into an event handler (' + name + ')');
    // srcdoc is a document of its own once the browser decodes it; style can load addresses and hide or move things
    if (name === 'srcdoc' || name === 'style') throw new Error('html``: no value can go into ' + name);
    if (URL_ATTRS.test(name)) {
      // at the start, or after slashes only ("/" + "/evil.com" is another site): the address is checked whole
      if (/^[\s/\\]*$/.test(st.text)) return { kind: 'url', attr: name, prefix: st.text };
      // a value after the start of an address: until a "/", "?" or "#" settles it, a ":" could make a scheme of
      // what came before ("java" + "script:..."), so it is written as %3A
      if (!/[/?#]/.test(st.text)) return { kind: 'attr', attr: name, noColon: true };
    }
    return { kind: 'attr', attr: name };
  }

  // A value at the start of an address (after `prefix`, slashes only), checked with what is before it: one the check
  // refuses gives nothing, or the rest of it.
  function urlValue(value, ctx) {
    var kind = ctx.attr === 'src' ? 'src' : 'href';
    var s = isSafe(value) ? value.text : String(value);
    if (!ctx.prefix) return escape(safeUrl(s, kind));
    return safeUrl(ctx.prefix + s, kind) === BLOCKED ? '' : escape(s);
  }

  function one(value, ctx) {
    if (value === null || value === undefined || value === false) return '';
    if (Array.isArray(value)) {
      // the parts of an address are one address: joined first, then checked ("javascript" + ":..." is a scheme)
      if (ctx.kind === 'url') return urlValue(value.map(function (v) {
        return v === null || v === undefined || v === false ? '' : isSafe(v) ? v.text : String(v);
      }).join(''), ctx);
      return value.map(function (v) { return one(v, ctx); }).join('');
    }
    if (ctx.kind === 'tag') {
      // between attributes a value would write attributes of its own: only attr()'s are accepted
      if (value instanceof SafeAttr) return value.text;
      throw new Error('html``: a value inside a tag must be the quoted value of an attribute, or attr(name, value)');
    }
    if (isSafe(value)) {
      if (ctx.kind === 'text') return value.text;
      // markup in an attribute is text there: escaped like any other value
      if (ctx.kind === 'url') return urlValue(value, ctx); // markup in an address is text there
      return escape(ctx.noColon ? value.text.replace(/:/g, '%3A') : value.text);
    }
    if (ctx.kind === 'url') return urlValue(value, ctx);
    return escape(ctx.noColon ? String(value).replace(/:/g, '%3A') : value);
  }

  // @relation(SEC-0001, scope=function)
  function html(strings) {
    var st = { mode: 'text', cur: '', last: '', attr: '', quote: '', text: '' };
    var out = strings[0];
    scan(st, strings[0]);
    for (var i = 1; i < strings.length; i++) {
      var ctx = contextOf(st);
      var piece = one(arguments[i], ctx);
      if (ctx.kind !== 'text') st.text += piece; // a URL attribute is checked from its start (see contextOf)
      out += piece + strings[i];
      scan(st, strings[i]);
    }
    return new SafeHtml(out);
  }

  // Several SafeHtml (or values, escaped) one after the other.
  function join(items, sep) {
    return new SafeHtml((items || []).map(function (x) { return one(x, { kind: 'text' }); }).join(sep === undefined ? '' : escape(sep)));
  }

  // The only way markup enters the page (browser).
  // @relation(SEC-0003, scope=function)
  function put(element, safe) {
    if (!isSafe(safe)) throw new Error('put: only markup made with html`` can be put into the page');
    element.innerHTML = safe.text;
    return element;
  }

  return { html: html, raw: raw, attr: attr, escape: escape, safeUrl: safeUrl, isSafe: isSafe, join: join, put: put, SafeHtml: SafeHtml, BLOCKED: BLOCKED };
});
