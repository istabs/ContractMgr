// @relation(ACT-0005, scope=file)
const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("../app/js/activity-core.js");

const at = (index, extra = {}) => ({ index, goto: "", cover: null, ...extra });
const press = (state, key, count = 5, mods) => core.press(state, key, count, mods);

test("arrows, space and page keys move and stop at the first and last slide", () => {
  for (const k of ["ArrowRight", "ArrowDown", "PageDown", " "]) assert.equal(press(at(1), k).state.index, 2);
  for (const k of ["ArrowLeft", "ArrowUp", "PageUp"]) assert.equal(press(at(1), k).state.index, 0);
  assert.equal(press(at(4), "ArrowRight").state.index, 4);
  assert.equal(press(at(0), "ArrowLeft").state.index, 0);
});

test("one slide only: every move stays on it", () => {
  assert.equal(press(at(0), "ArrowRight", 1).state.index, 0);
  assert.equal(press(at(0), "Enter", 1).state.index, 0);
});

test("digits and Enter jump to a slide (1-based), clamped; four digits at most", () => {
  let r = press(at(0), "3");
  assert.equal(r.state.goto, "3");
  r = press(r.state, "Enter");
  assert.deepEqual(r.state, { index: 2, goto: "", cover: null });
  assert.equal(press(at(0, { goto: "99" }), "Enter").state.index, 4);
  assert.equal(press(at(2, { goto: "0" }), "Enter").state.index, 0);
  assert.equal(press(at(0, { goto: "1234" }), "5").state.goto, "1234");
  assert.equal(press(at(2), "Enter").state.index, 2); // Enter with nothing typed does nothing
});

test("Backspace erases a typed digit first, then goes back", () => {
  assert.equal(press(at(2, { goto: "12" }), "Backspace").state.goto, "1");
  assert.equal(press(at(2, { goto: "12" }), "Backspace").state.index, 2);
  assert.equal(press(at(2), "Backspace").state.index, 1);
});

test("moving clears a number being typed", () => {
  assert.equal(press(at(1, { goto: "4" }), "ArrowRight").state.goto, "");
});

test("b and w toggle the black and white screens", () => {
  let s = press(at(0), "b").state;
  assert.equal(s.cover, "black");
  s = press(s, "w").state;
  assert.equal(s.cover, "white");
  assert.equal(press(s, "W").state.cover, null);
});

test("Escape exits; other keys and ctrl/meta/alt combinations are not handled", () => {
  assert.deepEqual([press(at(0), "Escape").handled, press(at(0), "Escape").exit], [true, true]);
  assert.equal(press(at(0), "x").handled, false);
  for (const m of [{ ctrl: true }, { meta: true }, { alt: true }]) assert.equal(press(at(0), "ArrowRight", 5, m).handled, false);
  assert.equal(press(at(0), "ArrowRight", 5, { ctrl: true }).state.index, 0);
});

test("the state passed in is not changed", () => {
  const s = at(1);
  press(s, "ArrowRight");
  assert.deepEqual(s, at(1));
});
