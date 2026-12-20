// The escaping template of the pages: every value read from the folder is text, whatever it holds.
// @relation(SEC-0001, scope=file)
// @relation(SEC-0003, scope=file)
// @relation(STO-0014, scope=file)
// @relation(SEC-0004, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const { html, raw, attr, escape, safeUrl, isSafe, join, put, BLOCKED } = require('../app/js/ui/html.js');
const H = require("../app/js/ui/html.js");

const s = (x) => String(x);

test('text: the five characters of HTML are escaped; nothing else changes', () => {
  assert.equal(s(html`<p>${'<script>alert("x")</script> & \'y\''}</p>`), '<p>&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;y&#39;</p>');
  assert.equal(s(html`<p>${'Ação — 😀 #1 \\ \u0000'}</p>`), '<p>Ação — 😀 #1 \\ \u0000</p>');
  assert.equal(escape('&amp;'), '&amp;amp;', 'an entity typed in a name is shown as typed');
});

test('null, undefined and false give nothing; 0, true and numbers are written', () => {
  assert.equal(s(html`<p>${null}${undefined}${false}</p>`), '<p></p>');
  assert.equal(s(html`<p>${0} ${true} ${-1.5} ${''}</p>`), '<p>0 true -1.5 </p>');
  assert.equal(s(html``), '');
  assert.equal(s(html`plain`), 'plain');
});

test('arrays: empty, one, many; each item escaped unless it is markup made by html``', () => {
  assert.equal(s(html`<ul>${[]}</ul>`), '<ul></ul>');
  assert.equal(s(html`<ul>${['<a>']}</ul>`), '<ul>&lt;a&gt;</ul>');
  assert.equal(s(html`<ul>${['a', html`<li>${'<b>'}</li>`, null, [1, [2]]]}</ul>`), '<ul>a<li>&lt;b&gt;</li>12</ul>');
});

test('markup made by html`` or raw() is put as it is; a string that looks like markup is not', () => {
  const inner = html`<b>${'x'}</b>`;
  assert.ok(isSafe(inner));
  assert.equal(s(html`<p>${inner}</p>`), '<p><b>x</b></p>');
  assert.equal(s(html`<p>${raw('<i>ok</i>')}</p>`), '<p><i>ok</i></p>');
  assert.equal(s(html`<p>${{ text: '<i>' }}</p>`), '<p>[object Object]</p>', 'an object with the shape of SafeHtml is not SafeHtml');
  assert.equal(s(raw(null)), '');
});

test('quoted attributes: a quote can not end the value, in either kind of quotes', () => {
  assert.equal(s(html`<p class="${'a" onclick="x'}">`), '<p class="a&quot; onclick=&quot;x">');
  assert.equal(s(html`<p title='${"a' onclick='x"}'>`), "<p title='a&#39; onclick=&#39;x'>");
  assert.equal(s(html`<p title="${'a>b<c'}">${'t'}</p>`), '<p title="a&gt;b&lt;c">t</p>');
  assert.equal(s(html`<p class="x ${'y'} z">`), '<p class="x y z">');
  // a literal ">" inside a value does not end the tag for the scanner
  assert.equal(s(html`<a title="1 > 0" href="${'javascript:x'}">`), '<a title="1 > 0" href="' + BLOCKED + '">');
});

test('a value in an unquoted attribute, in an event handler or between attributes is a bug of the page', () => {
  assert.throws(() => html`<p class=${'x'}>`, /must be quoted/);
  assert.throws(() => html`<p class = ${'x'}>`, /must be quoted/);
  assert.throws(() => html`<p onclick="${'x'}">`, /event handler/);
  assert.throws(() => html`<p ONMOUSEOVER="${'x'}">`, /event handler/);
  assert.throws(() => html`<p ${'hidden'}>`, /quoted value of an attribute/);
  assert.throws(() => html`<p ${raw('hidden')}>`, /quoted value of an attribute/, 'not even markup: only attr()');
});

test('attr(): present, absent or without a value; escaped; addresses checked; no handler name', () => {
  assert.equal(s(html`<th${attr('class', 'num')}${attr('aria-sort', null)}>`), '<th class="num">');
  for (const v of [null, undefined, false, '']) assert.equal(s(html`<p${attr('title', v)}>`), '<p>');
  assert.equal(s(html`<input${attr('disabled', true)}>`), '<input disabled>');
  assert.equal(s(html`<p${attr('title', '"><script>')}>`), '<p title="&quot;&gt;&lt;script&gt;">');
  assert.equal(s(html`<a${attr('href', 'javascript:alert(1)')}>`), '<a href="' + BLOCKED + '">');
  assert.equal(s(html`<p${attr('data-n', 0)}>`), '<p data-n="0">');
  for (const bad of ['onclick', 'a b', '"x', '', 'x>']) assert.throws(() => attr(bad, 'v'), /not an attribute name/, bad);
});

test('href: routes, relative paths, http, https and mailto pass; every other scheme is blocked', () => {
  for (const ok of ['#/contracts/12', '#', 'images/1.png', '?demo', 'https://example.com/a?b=1', 'http://x', 'mailto:a@b.pt', 'HTTPS://X', '/abs/path'])
    assert.equal(safeUrl(ok, 'href'), ok, ok);
  for (const bad of ['javascript:alert(1)', 'JavaScript:alert(1)', ' javascript:x', 'java\nscript:x', 'java\tscript:x', '\u0001javascript:x',
    'data:text/html,<script>', 'vbscript:x', 'file:///etc/passwd', 'blob:x', '//evil.com', '\\\\evil.com', '/\\evil.com', 'jav&#x61;script:x'.replace('&#x61;', 'a')])
    assert.equal(safeUrl(bad, 'href'), BLOCKED, JSON.stringify(bad));
  assert.equal(safeUrl('a\u0000b', 'href'), BLOCKED, 'a control character');
  assert.equal(safeUrl(null), '');
  assert.equal(safeUrl('   '), '');
});

test('src: relative paths and blob: (the pictures of the folder) pass; http and routes do not', () => {
  assert.equal(safeUrl('images/1.png', 'src'), 'images/1.png');
  assert.equal(safeUrl('blob:http://localhost/123', 'src'), 'blob:http://localhost/123');
  for (const bad of ['javascript:x', 'data:image/png;base64,AA', 'https://tracker/x.gif', '#x', '//host/x.png'])
    assert.equal(safeUrl(bad, 'src'), BLOCKED, bad);
});

test('an address in a template: checked when it starts the attribute; a later value can not make a scheme', () => {
  assert.equal(s(html`<a href="${'javascript:alert(1)'}">x</a>`), '<a href="' + BLOCKED + '">x</a>');
  assert.equal(s(html`<a href="#/contracts/${'12'}">x</a>`), '<a href="#/contracts/12">x</a>');
  assert.equal(s(html`<a href="#/contracts/${'a"b'}">x</a>`), '<a href="#/contracts/a&quot;b">x</a>');
  assert.equal(s(html`<a href="${'java'}${'script:alert(1)'}">x</a>`), '<a href="javascript%3Aalert(1)">x</a>');
  assert.equal(s(html`<a href="${''}${'javascript:alert(1)'}">x</a>`), '<a href="' + BLOCKED + '">x</a>', 'an empty start does not settle it');
  assert.equal(s(html`<a href="?q=${'a:b'}">x</a>`), '<a href="?q=a:b">x</a>');
  assert.equal(s(html`<img src="${'https://x/y.gif'}">`), '<img src="' + BLOCKED + '">');
  assert.equal(s(html`<a href="${html`javascript:x`}">x</a>`), '<a href="' + BLOCKED + '">x</a>', 'markup is no exception in an address');
  assert.equal(s(html`<form action="${'javascript:x'}">`), '<form action="' + BLOCKED + '">');
});

test('join: items one after the other with an escaped separator', () => {
  assert.equal(s(join([html`<a>1</a>`, '<b>'], ', ')), '<a>1</a>, &lt;b&gt;');
  assert.equal(s(join([], ', ')), '');
  assert.equal(s(join(undefined)), '');
  assert.equal(s(join(['a', 'b'], '<')), 'a&lt;b');
});

test('put: only markup made by html`` reaches the page', () => {
  const el = { innerHTML: '' };
  put(el, html`<p>${'<x>'}</p>`);
  assert.equal(el.innerHTML, '<p>&lt;x&gt;</p>');
  for (const bad of ['<p>x</p>', null, undefined, { text: '<p>' }, 3]) assert.throws(() => put(el, bad), /only markup made with html``/);
  assert.equal(el.innerHTML, '<p>&lt;x&gt;</p>');
});

test('a long hostile value is escaped in linear time', () => {
  const big = '<"\'&>'.repeat(200000);
  const t = Date.now();
  const out = s(html`<p title="${big}">${big}</p>`);
  assert.ok(Date.now() - t < 1000);
  assert.equal(out.indexOf('<', 1), out.indexOf('</p>'));
});

// ---- security review of M5: values split across an address, arrays, srcdoc and style
test('an address split after its leading slashes can\'t become another site; an array is checked whole', () => {
  const bad = [
    String(H.html`<a href="/${'/evil.com'}">x</a>`),
    String(H.html`<a href="${'/'}${'/evil.com'}">x</a>`),
    String(H.html`<a href="${['javascript', ':alert(1)']}">x</a>`),
    String(H.html`<a href="${['/', '/evil.com']}">x</a>`),
    String(H.html`<a href="\\${'\\evil.com'}">x</a>`),
  ];
  for (const t of bad) {
    const href = /href="([^"]*)"/.exec(t)[1];
    assert.ok(!/^[\s/\\]{2}|javascript:/i.test(href.replace(/&#x?[0-9a-f]+;/gi, '')), t);
  }
  // the ordinary uses still work
  assert.equal(String(H.html`<a href="/${'contracts'}/${'n0ab'}">x</a>`), '<a href="/contracts/n0ab">x</a>');
  assert.equal(String(H.html`<a href="#/contracts/${'n0ab'}">x</a>`), '<a href="#/contracts/n0ab">x</a>');
  assert.equal(String(H.html`<a href="${['#/a', '/b']}">x</a>`), '<a href="#/a/b">x</a>');
});

test('no value can go into srcdoc or style', () => {
  assert.throws(() => H.html`<iframe srcdoc="${'<b>x</b>'}"></iframe>`, /srcdoc/);
  assert.throws(() => H.html`<b style="${'color:red'}">x</b>`, /style/);
  assert.throws(() => H.html`<b STYLE="color: ${'red'}">x</b>`, /style/);
});
