const test = require("node:test");
const assert = require("node:assert");
const { insertToken } = require("../app/js/journal-link-core.js");

// @relation(CTR-0019, scope=file)
test("inserts at the cursor", () => assert.deepStrictEqual(insertToken("ab", 1, 1, "[[x]]"), { text: "a[[x]]b", caret: 6 }));
test("replaces the selection", () => assert.strictEqual(insertToken("abcd", 1, 3, "T").text, "aTd"));
test("empty text and missing cursor append", () => {
  assert.strictEqual(insertToken("", 0, 0, "T").text, "T");
  assert.strictEqual(insertToken("ab", null, null, "T").text, "abT");
  assert.strictEqual(insertToken(null, 0, 0, "T").text, "T");
});
test("out-of-range and reversed positions are clamped", () => {
  assert.strictEqual(insertToken("ab", 9, 12, "T").text, "abT");
  assert.strictEqual(insertToken("abc", 2, 1, "T").text, "abTc");
});
