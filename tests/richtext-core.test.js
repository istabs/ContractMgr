const test = require("node:test");
const assert = require("node:assert");
const { normalizeUrl, linkHtml, tableHtml, MAX_ROWS, MAX_COLS } = require("../app/js/richtext-core.js");

// @relation(JRN-0003, scope=file)
test("web addresses are kept", () => {
  assert.strictEqual(normalizeUrl("https://a.pt/x?y=1"), "https://a.pt/x?y=1");
  assert.strictEqual(normalizeUrl("  http://a.pt "), "http://a.pt");
  assert.strictEqual(normalizeUrl("mailto:a@b.pt"), "mailto:a@b.pt");
  assert.strictEqual(normalizeUrl("/t/x/contracts/"), "/t/x/contracts/");
  assert.strictEqual(normalizeUrl("#top"), "#top");
});
test("a bare domain gets https", () => {
  assert.strictEqual(normalizeUrl("example.com"), "https://example.com");
  assert.strictEqual(normalizeUrl("example.com/page?a=1"), "https://example.com/page?a=1");
});
test("dangerous, empty and odd input is refused", () => {
  for (const bad of ["javascript:alert(1)", "JaVaScRiPt:x", "data:text/html,x", "vbscript:x", "//evil.com", "", "   ", null, undefined,
    "two words", 'a"b.com', "<b>.com", "nodots", "a@b"]) {
    assert.strictEqual(normalizeUrl(bad), null, String(bad));
  }
});

// @relation(JRN-0002, scope=file)
test("a table has a header row and the asked rows and columns", () => {
  const html = tableHtml(3, 2);
  assert.strictEqual((html.match(/<tr>/g) || []).length, 3);
  assert.strictEqual((html.match(/<th>/g) || []).length, 2);
  assert.strictEqual((html.match(/<td>/g) || []).length, 4);
  assert.ok(html.endsWith("<p><br></p>"), "a paragraph after it, so the cursor can leave the table");
});
test("a one-row table is only its header; one cell is the smallest", () => {
  assert.strictEqual((tableHtml(1, 1).match(/<tr>/g) || []).length, 1);
  assert.strictEqual((tableHtml("1", "1").match(/<th>/g) || []).length, 1);
});
test("sizes are limited and must be whole numbers", () => {
  assert.strictEqual((tableHtml(999, 1).match(/<tr>/g) || []).length, MAX_ROWS);
  assert.strictEqual((tableHtml(1, 999).match(/<th>/g) || []).length, MAX_COLS);
  for (const bad of [0, -1, "x", "", null, undefined, NaN]) assert.strictEqual(tableHtml(bad, 2), "", String(bad));
  assert.strictEqual(tableHtml(2, 0), "");
});

// @relation(JRN-0008, scope=file)
test("a link shows its name", () => {
  assert.strictEqual(linkHtml("https://a.pt/x", "The supplier"), '<a href="https://a.pt/x">The supplier</a>');
  assert.strictEqual(linkHtml("example.com", "Site"), '<a href="https://example.com">Site</a>');
});
test("a blank or missing name shows the address", () => {
  for (const n of ["", "   ", null, undefined]) assert.strictEqual(linkHtml("https://a.pt", n), '<a href="https://a.pt">https://a.pt</a>');
});
test("the name is escaped and its blanks collapsed", () => {
  assert.strictEqual(linkHtml("https://a.pt", '<b>"x" & y</b>\n  z'), '<a href="https://a.pt">&lt;b&gt;&quot;x&quot; &amp; y&lt;/b&gt; z</a>');
});
test("a refused address makes no link", () => {
  for (const bad of ["javascript:alert(1)", "", null, "two words"]) assert.strictEqual(linkHtml(bad, "x"), "", String(bad));
});
