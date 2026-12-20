const test = require("node:test");
const assert = require("node:assert");
const { shouldFollow } = require("../app/js/row-link.js");

// @relation(UI-0009, scope=file)
const plain = { button: 0, modifier: false, selectionText: "", onInteractive: false };
test("a plain click on the cell follows the link", () => assert.strictEqual(shouldFollow(plain), true));
test("a click on the link itself is left to the browser", () => assert.strictEqual(shouldFollow({ ...plain, onInteractive: true }), false));
test("modifier keys and other buttons keep the browser's behaviour", () => {
  assert.strictEqual(shouldFollow({ ...plain, modifier: true }), false);
  assert.strictEqual(shouldFollow({ ...plain, button: 1 }), false);
  assert.strictEqual(shouldFollow({ ...plain, button: 2 }), false);
});
test("selecting text in the cell does not open it", () => assert.strictEqual(shouldFollow({ ...plain, selectionText: "ab" }), false));
