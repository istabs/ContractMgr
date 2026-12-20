const test = require("node:test");
const assert = require("node:assert");
const { rangeBetween, parseClipboard, pasteTargets, copyText } = require("../app/js/people-grid-core.js");

// @relation(CTR-0025, scope=file)
test("a range is inclusive and order-free", () => {
  assert.deepStrictEqual(rangeBetween(1, 3, 10), [1, 2, 3]);
  assert.deepStrictEqual(rangeBetween(3, 1, 10), [1, 2, 3]);
  assert.deepStrictEqual(rangeBetween(2, 2, 10), [2]);
});
test("a range is clamped to the rows and empty without rows", () => {
  assert.deepStrictEqual(rangeBetween(-5, 2, 10), [0, 1, 2]);
  assert.deepStrictEqual(rangeBetween(8, 99, 10), [8, 9]);
  assert.deepStrictEqual(rangeBetween(0, 0, 0), []);
});
test("clipboard: empty, one value, lines, CRLF, trailing break, tabs", () => {
  assert.deepStrictEqual(parseClipboard(""), []);
  assert.deepStrictEqual(parseClipboard(null), []);
  assert.deepStrictEqual(parseClipboard("x"), ["x"]);
  assert.deepStrictEqual(parseClipboard("a\nb\n"), ["a", "b"]);
  assert.deepStrictEqual(parseClipboard("a\r\nb"), ["a", "b"]);
  assert.deepStrictEqual(parseClipboard("a\t1\nb\t2"), ["a", "b"]);
  assert.deepStrictEqual(parseClipboard("a\n\nb"), ["a", "", "b"]);
  assert.deepStrictEqual(parseClipboard("\n"), [""]);
});
test("one value is pasted to every selected cell", () => {
  assert.deepStrictEqual(pasteTargets([2, 0, 1], 5, ["X"]), [{ index: 0, value: "X" }, { index: 1, value: "X" }, { index: 2, value: "X" }]);
  assert.deepStrictEqual(pasteTargets([4], 5, ["X"]), [{ index: 4, value: "X" }]);
});
test("several values go one per selected cell", () => {
  assert.deepStrictEqual(pasteTargets([1, 2, 3], 9, ["a", "b"]), [{ index: 1, value: "a" }, { index: 2, value: "b" }]);
  assert.deepStrictEqual(pasteTargets([1, 2], 9, ["a", "b", "c"]), [{ index: 1, value: "a" }, { index: 2, value: "b" }]);
});
test("several lines on one cell spread down and stop at the last row", () => {
  assert.deepStrictEqual(pasteTargets([3], 5, ["a", "b", "c"]), [{ index: 3, value: "a" }, { index: 4, value: "b" }]);
});
test("nothing selected or nothing pasted changes nothing", () => {
  assert.deepStrictEqual(pasteTargets([], 5, ["a"]), []);
  assert.deepStrictEqual(pasteTargets([1], 5, []), []);
});
test("copy joins with line breaks", () => {
  assert.strictEqual(copyText(["a", "b"]), "a\nb");
  assert.strictEqual(copyText([]), "");
});
