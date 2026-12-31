// The formatted notes of a journal entry (contracts/richtext.py, JRN-0001...): bold and italic, headings, lists, links,
// pictures, tables. Notes are kept as HTML, but never as it was written: clean() rebuilds them from an allow-list of
// tags and attributes, so what is shown can't carry a script, an event handler, a style or a foreign picture; text is
// always escaped. This is a security boundary: everything read from the data folder goes through it every time it is
// shown. It is a port of the original's _Cleaner over a port of Python's html.parser (3.13: the tokenizer of the HTML
// standard for tags, attributes, comments and raw text) and html.unescape, with no DOM, so Node tests it and the page
// never parses the notes as HTML before they are clean.
// The only difference is where pictures live: images/<id>.<ext> in the data folder (Data Format), not the server's
// address; the pattern is a parameter so that the original's cases can be replayed.
// @relation(JRN-0002, scope=file)
// @relation(JRN-0003, scope=file)
// @relation(JRN-0005, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('./entities-data.js') : root.CM.entitiesData, node ? require('./days.js') : root.CM.days);
  if (node) module.exports = api;
  else (root.CM = root.CM || {}).richtext = api;
})(typeof self !== 'undefined' ? self : globalThis, function (ENTITIES, D) {
  'use strict';

  var NOTES_MAX = 100000; // characters of stored HTML

  // @relation(JRN-0002, scope=line)
  var HEADINGS = { h1: 'h2', h2: 'h2', h3: 'h3', h4: 'h4', h5: 'h4', h6: 'h4' }; // h1 is the page's: notes start at h2
  var ALIASES = { b: 'strong', i: 'em', strike: 's', del: 's', div: 'p' };
  var KEPT = set(['p', 'br', 'strong', 'em', 'u', 's', 'code', 'pre', 'blockquote', 'hr', 'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tr',
    'th', 'td', 'a', 'img', 'h2', 'h3', 'h4']);
  var VOID = set(['br', 'hr', 'img']);
  var DROP_WITH_CONTENT = set(['script', 'style', 'iframe', 'object', 'embed', 'template', 'noscript', 'svg', 'math', 'textarea', 'select',
    'title', 'head']);
  // The only pictures a note may show (JRN-0005): those of the data folder. The original's were its server's.
  var IMAGE_SRC = /^images\/[a-z0-9][a-z0-9-]{0,39}\.(?:png|jpg|gif|webp)$/;
  var ORIGINAL_IMAGE_SRC = /^\/t\/[A-Za-z0-9_-]{1,50}\/contracts\/images\/\p{Nd}{1,9}\/$/u;
  var AUTOCLOSE = { li: set(['li']), p: set(['p']), td: set(['td', 'th']), th: set(['td', 'th']), tr: set(['tr', 'td', 'th']) };
  var SPAN = /^[1-9]\p{Nd}?$/u; // Python's \d is any decimal digit

  function set(list) { var s = Object.create(null); list.forEach(function (x) { s[x] = true; }); return s; }
  var has = function (s, k) { return Object.prototype.hasOwnProperty.call(s, k) && s[k] === true; };
  var get = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined; };

  // Python's whitespace (str.isspace, and \s of its regular expressions): not JavaScript's (\x1c-\x1f and \x85 are,
  // U+FEFF is not)
  var PY_SPACE = D.SPACE;
  var strip = D.strip;
  var SPACES = new RegExp('[' + PY_SPACE + ']+', 'g');

  // A link the notes may keep (JRN-0003): http(s), mailto, a path of this site, a fragment. Python's re.IGNORECASE
  // also matches ſ for s, and İ and ı for i, in the scheme. Unlike the original, a path has no backslash: a browser
  // reads "/\host" as "//host", another site (or, from file://, a network share).
  // @relation(JRN-0003, scope=line)
  var NOT_URL = '[^' + PY_SPACE + '"\'<>]';
  var NOT_PATH = '[^' + PY_SPACE + '"\'<>\\\\]';
  var LINK_OK = new RegExp('^(?:[hH][tT][tT][pP][sSſ]?://' + NOT_URL + '+|[mM][aA][iIİı][lL][tT][oO]:' + NOT_URL + '+|/(?![/\\\\])' + NOT_PATH +
    '*|#' + NOT_URL + '*)$', 'u');

  // ---- html.escape and html.unescape of Python ----

  function escape(s, quote) {
    s = s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    if (quote !== false) s = s.replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
    return s;
  }

  var INVALID_CHARREFS = { 0x00: '\ufffd', 0x0d: '\r', 0x80: '\u20ac', 0x81: '\x81', 0x82: '\u201a', 0x83: '\u0192', 0x84: '\u201e',
    0x85: '\u2026', 0x86: '\u2020', 0x87: '\u2021', 0x88: '\u02c6', 0x89: '\u2030', 0x8a: '\u0160', 0x8b: '\u2039', 0x8c: '\u0152',
    0x8d: '\x8d', 0x8e: '\u017d', 0x8f: '\x8f', 0x90: '\x90', 0x91: '\u2018', 0x92: '\u2019', 0x93: '\u201c', 0x94: '\u201d',
    0x95: '\u2022', 0x96: '\u2013', 0x97: '\u2014', 0x98: '\u02dc', 0x99: '\u2122', 0x9a: '\u0161', 0x9b: '\u203a', 0x9c: '\u0153',
    0x9d: '\x9d', 0x9e: '\u017e', 0x9f: '\u0178' };
  function invalid_codepoint(n) {
    return (n >= 0x1 && n <= 0x8) || (n >= 0xe && n <= 0x1f) || (n >= 0x7f && n <= 0x9f) || (n >= 0xfdd0 && n <= 0xfdef) || n === 0xb ||
      (n <= 0x10ffff && (n & 0xfffe) === 0xfffe);
  }
  var CHARREF = /&(#[0-9]+;?|#[xX][0-9a-fA-F]+;?|[^\t\n\f <&#;]{1,32};?)/gu;
  var entity = function (name) { return Object.prototype.hasOwnProperty.call(ENTITIES, name) ? ENTITIES[name] : undefined; };

  function replace_charref(all, s) {
    if (s.charAt(0) === '#') {
      var digits = s.replace(/;$/, '');
      var num = s.charAt(1) === 'x' || s.charAt(1) === 'X' ? parseInt(digits.slice(2), 16) : parseInt(digits.slice(1), 10);
      if (Object.prototype.hasOwnProperty.call(INVALID_CHARREFS, num)) return INVALID_CHARREFS[num];
      if ((num >= 0xd800 && num <= 0xdfff) || num > 0x10ffff) return '\ufffd';
      if (invalid_codepoint(num)) return '';
      return String.fromCodePoint(num);
    }
    var whole = entity(s);
    if (whole !== undefined) return whole;
    var chars = Array.from(s); // the longest name that starts it (the standard's rule for names without ";")
    for (var x = chars.length - 1; x > 1; x--) {
      var v = entity(chars.slice(0, x).join(''));
      if (v !== undefined) return v + chars.slice(x).join('');
    }
    return '&' + s;
  }
  // @relation(JRN-0002, scope=function)
  function unescape(s) { return s.indexOf('&') < 0 ? s : s.replace(CHARREF, replace_charref); }

  // In an attribute value a name is read only when it is whole and not followed by "=" (html.parser)
  var ATTR_CHARREF = /&(#[0-9]+|#[xX][0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*)[;=]?/g;
  function unescape_attr(s) {
    return s.replace(ATTR_CHARREF, function (ref) {
      if (ref.slice(0, 2) === '&#') return unescape(ref);
      if (ref.charAt(ref.length - 1) !== '=' && entity(ref.slice(1)) !== undefined) return unescape(ref);
      return ref;
    });
  }

  // ---- the tokenizer of html.parser (convert_charrefs, the whole text then close) ----

  var STARTTAGOPEN = /<[a-zA-Z]/y;
  var ENDTAGOPEN = /<\/[a-zA-Z]/y;
  var COMMENTCLOSE = /--!?>/g;
  var COMMENTABRUPTCLOSE = /-?>/y;
  var TAGFIND = /([a-zA-Z][^\t\n\r\f />]*)(?:[\t\n\r\f ]|\/(?!>))*/y;
  var ATTRFIND = /((?<=['"\t\n\r\f /])[^\t\n\r\f />][^\t\n\r\f /=>]*)([\t\n\r\f ]*=[\t\n\r\f ]*('[^']*'|"[^"]*"|(?!['"])[^>\t\n\r\f ]*))?(?:[\t\n\r\f ]|\/(?!>))*/y;
  var LOCATETAGEND = /[a-zA-Z][^\t\n\r\f />]*[\t\n\r\f /]*(?:(?<=['"\t\n\r\f /])[^\t\n\r\f />][^\t\n\r\f /=>]*(?:[\t\n\r\f ]*=[\t\n\r\f ]*(?:'[^']*'|"[^"]*"|(?!['"])[^>\t\n\r\f ]*))?[\t\n\r\f /]*)*>?/y;
  var CDATA_CONTENT = set(['script', 'style', 'xmp', 'iframe', 'noembed', 'noframes']);
  var RCDATA_CONTENT = set(['textarea', 'title']);

  function at(re, text, i) { re.lastIndex = i; return re.exec(text); }

  // Calls h.starttag(tag, attrs), h.startendtag(tag, attrs), h.endtag(tag) and h.data(text); comments, declarations
  // and processing instructions are dropped, as the cleaner drops them. attrs is [[name, value or null]].
  function tokenize(raw, h) {
    var n = raw.length, i = 0, cdata = null, escapable = true, interesting = null;
    var data = function (text) { h.data(escapable ? unescape(text) : text); };

    function starttag(i) {
      var m = at(LOCATETAGEND, raw, i + 1), endpos = m.index + m[0].length;
      if (raw.charAt(endpos - 1) !== '>') return -1;
      var t = at(TAGFIND, raw, i + 1), k = t.index + t[0].length, tag = t[1].toLowerCase(), attrs = [];
      while (k < endpos) {
        var a = at(ATTRFIND, raw, k);
        if (!a) break;
        var value = a[3];
        if (!a[2]) value = null;
        else if ((value.charAt(0) === "'" && value.charAt(value.length - 1) === "'" && value.length >= 1) ||
          (value.charAt(0) === '"' && value.charAt(value.length - 1) === '"' && value.length >= 1)) value = value.slice(1, -1);
        if (value) value = unescape_attr(value);
        attrs.push([a[1].toLowerCase(), value]);
        k = a.index + a[0].length;
      }
      var end = strip(raw.slice(k, endpos));
      if (end !== '>' && end !== '/>') { h.data(raw.slice(i, endpos)); return endpos; }
      if (end.slice(-2) === '/>') h.startendtag(tag, attrs);
      else {
        h.starttag(tag, attrs);
        if (has(CDATA_CONTENT, tag) || tag === 'plaintext') { cdata = tag; escapable = false; }
        else if (has(RCDATA_CONTENT, tag)) { cdata = tag; escapable = true; }
        interesting = cdata === null || cdata === 'plaintext' ? null : new RegExp('</' + cdata + '(?=[\\t\\n\\r\\f />])', 'ig');
      }
      return endpos;
    }

    function bogus_comment(i) { var pos = raw.indexOf('>', i + 2); return pos < 0 ? -1 : pos + 1; }

    function endtag(i) {
      if (raw.indexOf('>', i + 2) < 0) return -1;
      if (!at(ENDTAGOPEN, raw, i)) return raw.charAt(i + 2) === '>' ? i + 3 : bogus_comment(i);
      var m = at(LOCATETAGEND, raw, i + 2), j = m.index + m[0].length;
      if (raw.charAt(j - 1) !== '>') return -1;
      h.endtag(at(TAGFIND, raw, i + 2)[1].toLowerCase());
      cdata = null; escapable = true; interesting = null;
      return j;
    }

    function comment(i) {
      var m = at(COMMENTABRUPTCLOSE, raw, i + 4);
      if (!m) { COMMENTCLOSE.lastIndex = i + 4; m = COMMENTCLOSE.exec(raw); if (!m) return -1; }
      return m.index + m[0].length;
    }

    function declaration(i) {
      if (raw.startsWith('<!--', i)) return comment(i);
      if (raw.startsWith('<![CDATA[', i)) { var j = raw.indexOf(']]>', i + 9); return j < 0 ? -1 : j + 3; }
      if (raw.slice(i, i + 9).toLowerCase() === '<!doctype') { var g = raw.indexOf('>', i + 9); return g < 0 ? -1 : g + 1; }
      return bogus_comment(i);
    }

    while (i < n) {
      var j;
      if (cdata === null) {
        j = raw.indexOf('<', i);
        if (j < 0) j = n;
      } else if (cdata === 'plaintext') {
        j = n;
      } else {
        interesting.lastIndex = i;
        var found = interesting.exec(raw);
        if (!found) break;
        j = found.index;
      }
      if (i < j) data(raw.slice(i, j));
      i = j;
      if (i === n) break;
      var k;
      if (at(STARTTAGOPEN, raw, i)) k = starttag(i);
      else if (raw.startsWith('</', i)) k = endtag(i);
      else if (raw.startsWith('<!--', i)) k = comment(i);
      else if (raw.startsWith('<?', i)) { var p = raw.indexOf('>', i + 2); k = p < 0 ? -1 : p + 1; }
      else if (raw.startsWith('<!', i)) k = declaration(i);
      else { h.data('<'); k = i + 1; }
      if (k < 0) { // not closed before the end of the text: dropped, but for a lone "</"
        if (!at(STARTTAGOPEN, raw, i) && raw.startsWith('</', i) && i + 2 === n) h.data('</');
        k = n;
      }
      i = k;
    }
    if (i < n) data(raw.slice(i, n));
  }

  // ---- the cleaner ----

  function run(html, options, text_filter) {
    var image_src = (options && options.image_src) || IMAGE_SRC;
    // open: the tags still open, innermost last; count: how many of each, so that a deep nesting costs no scan
    var out = [], open = [], count = Object.create(null), skip = 0;
    var push = function (tag) { open.push(tag); count[tag] = (count[tag] || 0) + 1; };
    var pop = function () { var tag = open.pop(); count[tag] -= 1; return tag; };
    var inside = function (tag) { return count[tag] > 0; };
    var h = {
      starttag: function (tag, list) {
        if (has(DROP_WITH_CONTENT, tag)) { skip += 1; return; }
        if (skip) return;
        tag = get(HEADINGS, tag) || get(ALIASES, tag) || tag;
        if (!has(KEPT, tag)) return; // an unknown tag is dropped, its text is kept
        var closes = get(AUTOCLOSE, tag);
        while (open.length && closes && has(closes, open[open.length - 1])) out.push('</' + pop() + '>');
        var attrs = Object.create(null); // the last of a repeated attribute wins, as dict()
        list.forEach(function (a) { attrs[a[0]] = a[1]; });
        if (tag === 'img') {
          var src = strip(attrs.src || '');
          if (image_src.test(src)) out.push('<img src="' + src + '" alt="' + escape(Array.from(attrs.alt || '').slice(0, 200).join(''), true) + '">');
          return;
        }
        if (tag === 'br' || tag === 'hr') { out.push('<' + tag + '>'); return; }
        if (tag === 'a') {
          var href = strip(attrs.href || '');
          if (!LINK_OK.test(href) || href.indexOf('[[') >= 0) return; // no link: the text stays
          var lower = href.toLowerCase();
          var ext = lower.startsWith('http') || lower.startsWith('mailto');
          out.push('<a href="' + escape(href, true) + '"' + (ext ? ' rel="noopener noreferrer" target="_blank"' : '') + '>');
        } else if (tag === 'td' || tag === 'th') {
          var span = ['colspan', 'rowspan'].filter(function (k) { return SPAN.test(strip(attrs[k] || '')); })
            .map(function (k) { return ' ' + k + '="' + strip(attrs[k]) + '"'; }).join('');
          out.push('<' + tag + span + '>');
        } else {
          out.push('<' + tag + '>');
        }
        push(tag);
      },
      startendtag: function (tag, list) {
        h.starttag(tag, list);
        if (!has(VOID, tag) && has(KEPT, tag) && !skip) h.endtag(tag);
      },
      endtag: function (tag) {
        if (has(DROP_WITH_CONTENT, tag)) { skip = Math.max(0, skip - 1); return; }
        if (skip) return;
        tag = get(HEADINGS, tag) || get(ALIASES, tag) || tag;
        if (has(VOID, tag) || !has(KEPT, tag) || !inside(tag)) return;
        while (open.length) { // close what is still open inside it
          var top = pop();
          out.push('</' + top + '>');
          if (top === tag) break;
        }
      },
      data: function (text) {
        if (skip) return;
        var escaped = escape(text, false);
        out.push(text_filter ? text_filter(escaped, inside) : escaped);
      }
    };
    tokenize(html === null || html === undefined ? '' : String(html), h);
    while (open.length) out.push('</' + pop() + '>');
    return out.join('');
  }

  // re.sub("<[^>]*>", " ", text) in linear time: a "<" with no ">" after it ends the matches, where the regular
  // expression would scan to the end again from every later "<".
  function drop_tags(text) {
    var out = '', from = 0;
    for (;;) {
      var a = text.indexOf('<', from), b = a < 0 ? -1 : text.indexOf('>', a);
      if (b < 0) return out + text.slice(from);
      out += text.slice(from, a) + ' ';
      from = b + 1;
    }
  }

  // The words of an HTML text (tags removed), for the empty test and for the size.
  function text_of(html) {
    return strip(strip(drop_tags(String(html || '')).replace(SPACES, ' ')).split('&nbsp;').join(' '));
  }

  // The notes as safe, tidy HTML, rebuilt from the allow-list; empty when there is no text and no picture.
  // options.image_src: the addresses of pictures that are kept (the data folder's by default).
  // @relation(JRN-0002, scope=function)
  // @relation(JRN-0003, scope=function)
  // @relation(JRN-0005, scope=function)
  function clean(html, options) {
    var result = run(html, options);
    return text_of(result) || result.indexOf('<img') >= 0 || result.indexOf('<table') >= 0 ? strip(result) : '';
  }

  function RichtextError(message) {
    var e = new Error(message);
    e.name = 'RichtextError';
    Object.setPrototypeOf(e, RichtextError.prototype);
    return e;
  }
  RichtextError.prototype = Object.create(Error.prototype, { constructor: { value: RichtextError } });

  // clean(html), or a RichtextError with a message for the person when the notes are too long.
  // @relation(JRN-0006, scope=function)
  function checked(html, options) {
    var notes = clean(html, options);
    // the original writes NOTES_MAX with a space for the thousands, and its replace(",", " ") takes the comma after
    // "characters" too: the message is the one people saw
    if (Array.from(notes).length > NOTES_MAX) throw RichtextError('The notes are too long: at most 100 000 characters  images apart.');
    return notes;
  }

  // Plain text (an old Details, an imported note) as notes: paragraphs at blank lines, line breaks inside.
  // It served JRN-0007, withdrawn in ContractMgr2 (the conversion was done in the database that is migrated); it now
  // turns the notes of an entry imported from WABS, which are plain text, into notes of the journal (SYN-0021).
  function from_plain(text) {
    text = strip(String(text || '').split('\r\n').join('\n').split('\r').join('\n'));
    if (!text) return '';
    return text.split(new RegExp('\\n[' + PY_SPACE + ']*\\n')).filter(function (p) { return strip(p); })
      .map(function (p) { return '<p>' + escape(strip(p), false).split('\n').join('<br>') + '</p>'; }).join('');
  }

  // The notes ready to show (JRN-0004): cleaned again, with the journal's [[kind:key]] tokens turned into links by
  // link(escaped_text) (journal-links.js) in the text only: never inside a link, pre or code.
  // @relation(JRN-0004, scope=function)
  function render(html, link, options) {
    return run(html, options, function (text, inside) {
      return inside('a') || inside('pre') || inside('code') ? text : link(text);
    });
  }

  return { NOTES_MAX: NOTES_MAX, IMAGE_SRC: IMAGE_SRC, ORIGINAL_IMAGE_SRC: ORIGINAL_IMAGE_SRC, RichtextError: RichtextError,
    escape: escape, unescape: unescape, tokenize: tokenize, clean: clean, checked: checked, text_of: text_of, from_plain: from_plain,
    render: render };
});
