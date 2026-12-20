// @relation(UI-0005, scope=file)
const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeMode, opensInPanel, MIN_WIDTH } = require("../app/js/ui/detail-panel.js");

const click = (extra = {}) => ({ button: 0, ...extra });

test("only the word panel selects the panel; anything else, or nothing, is the page", () => {
  assert.equal(normalizeMode("panel"), "panel");
  for (const raw of ["page", "", null, undefined, "PANEL", "side", 3]) assert.equal(normalizeMode(raw), "page");
});

test("a plain left click opens the panel in panel mode on a wide window", () => {
  assert.equal(opensInPanel("panel", click(), 1400), true);
  assert.equal(opensInPanel("panel", click(), MIN_WIDTH), true);
});

test("page mode, or an unknown mode, never opens the panel", () => {
  assert.equal(opensInPanel("page", click(), 1400), false);
  assert.equal(opensInPanel(null, click(), 1400), false);
  assert.equal(opensInPanel("garbage", click(), 1400), false);
});

test("a narrow window always follows the link", () => {
  assert.equal(opensInPanel("panel", click(), MIN_WIDTH - 1), false);
  assert.equal(opensInPanel("panel", click(), 320), false);
});

test("other buttons and modifier keys keep the browser's behaviour (new tab, new window, download)", () => {
  for (const extra of [{ button: 1 }, { button: 2 }, { metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }, { defaultPrevented: true }]) {
    assert.equal(opensInPanel("panel", click(extra), 1400), false, JSON.stringify(extra));
  }
});

test("a missing event is not a click", () => {
  assert.equal(opensInPanel("panel", null, 1400), false);
  assert.equal(opensInPanel("panel", undefined, 1400), false);
});
