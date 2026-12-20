// @relation(SCP-0005, scope=file)
// @relation(SCP-0006, scope=file)
const test = require("node:test");
const assert = require("node:assert/strict");
const { ancestorsOf, hiddenRows, prune, toggled, without, allCollapsed } = require("../app/js/scope-tree.js");

// DGA            /1/        *
//   Apps         /1/2/      *
//     Outsystems /1/2/3/
//   Formação     /1/4/
// DSCI           /5/
const node = (id, path, hasChildren) => ({ id, ancestors: ancestorsOf(path, id), hasChildren });
const rows = [
  node("1", "/1/", true),
  node("2", "/1/2/", true),
  node("3", "/1/2/3/", false),
  node("4", "/1/4/", false),
  node("5", "/5/", false),
];
const set = (...ids) => new Set(ids);

test("ancestorsOf drops the scope itself and keeps the ids above it, in order", () => {
  assert.deepEqual(ancestorsOf("/1/", "1"), []);
  assert.deepEqual(ancestorsOf("/1/2/3/", "3"), ["1", "2"]);
});

test("ancestorsOf tolerates a missing or empty path and ids given as numbers", () => {
  assert.deepEqual(ancestorsOf("", "7"), []);
  assert.deepEqual(ancestorsOf(undefined, "7"), []);
  assert.deepEqual(ancestorsOf("/1/2/", 2), ["1"]);
});

test("ancestorsOf keeps the whole path when the last id is not the scope's own", () => {
  assert.deepEqual(ancestorsOf("/1/2/", "9"), ["1", "2"]);
});

test("nothing collapsed hides nothing", () => {
  assert.deepEqual(hiddenRows(rows, set()), [false, false, false, false, false]);
});

test("an empty list has nothing to hide", () => {
  assert.deepEqual(hiddenRows([], set("1")), []);
});

test("collapsing a top-level node hides all its descendants at any depth, and nothing else", () => {
  assert.deepEqual(hiddenRows(rows, set("1")), [false, true, true, true, false]);
});

test("collapsing a middle node hides only its own subtree", () => {
  assert.deepEqual(hiddenRows(rows, set("2")), [false, false, true, false, false]);
});

test("a collapsed node inside a collapsed node changes nothing", () => {
  assert.deepEqual(hiddenRows(rows, set("1", "2")), hiddenRows(rows, set("1")));
});

test("a leaf in the collapsed set is ignored", () => {
  assert.deepEqual(hiddenRows(rows, set("3", "4", "5")), [false, false, false, false, false]);
});

test("an unknown id in the collapsed set is ignored", () => {
  assert.deepEqual(hiddenRows(rows, set("999")), [false, false, false, false, false]);
});

test("several top-level nodes collapse independently", () => {
  const list = [node("1", "/1/", true), node("2", "/1/2/", false), node("3", "/3/", true), node("4", "/3/4/", false)];
  assert.deepEqual(hiddenRows(list, set("3")), [false, false, false, true]);
  assert.deepEqual(hiddenRows(list, set("1", "3")), [false, true, false, true]);
});

test("a deep chain collapses from any level", () => {
  const chain = [1, 2, 3, 4, 5, 6, 7].map(n => node(String(n), "/" + Array.from({ length: n }, (_, i) => i + 1).join("/") + "/", n < 7));
  assert.deepEqual(hiddenRows(chain, set("4")), [false, false, false, false, true, true, true]);
});

test("the result does not depend on the order of the rows (sorted descending, say)", () => {
  const reversed = [...rows].reverse();
  assert.deepEqual(hiddenRows(reversed, set("1")), [false, true, true, true, false].reverse());
});

test("a filtered list: rows whose parent is not listed are still hidden by a listed collapsed ancestor", () => {
  // Apps (/1/2/) is filtered out; DGA and Outsystems (/1/2/3/) remain
  const list = [node("1", "/1/", true), node("3", "/1/2/3/", false)];
  assert.deepEqual(hiddenRows(list, set("1")), [false, true]);
});

test("a filtered list: an unrelated row is never hidden by a collapsed row it does not descend from", () => {
  // X (/6/) is not listed; its child Y (/6/7/) sits right after the collapsed DGA row
  const list = [node("1", "/1/", true), node("7", "/6/7/", false)];
  assert.deepEqual(hiddenRows(list, set("1")), [false, false]);
});

test("a collapsed scope whose children are not on the page hides nothing there", () => {
  assert.deepEqual(hiddenRows([node("1", "/1/", true), node("5", "/5/", false)], set("1")), [false, false]);
});

test("ids are compared as strings, so a number does not collapse anything", () => {
  assert.deepEqual(hiddenRows(rows, new Set([1])), [false, false, false, false, false]);
});

test("a row without a path is never hidden", () => {
  assert.deepEqual(hiddenRows([node("9", "", false)], set("1", "9")), [false]);
});

test("prune drops ids of deleted scopes and of scopes that lost their children", () => {
  assert.deepEqual([...prune(set("1", "3", "999"), rows)], ["1"]);
  assert.deepEqual([...prune(set(), rows)], []);
  assert.deepEqual([...prune(set("1"), [])], []);
});

test("toggled adds then removes, without changing its input", () => {
  const start = set("1");
  const added = toggled(start, "2");
  assert.deepEqual([...added].sort(), ["1", "2"]);
  assert.deepEqual([...start], ["1"]);
  assert.deepEqual([...toggled(added, "2")], ["1"]);
});

test("without removes one id, and an absent id is harmless", () => {
  assert.deepEqual([...without(set("1", "2"), "1")], ["2"]);
  assert.deepEqual([...without(set("1"), "9")], ["1"]);
});

test("allCollapsed picks exactly the nodes that have children", () => {
  assert.deepEqual([...allCollapsed(rows)].sort(), ["1", "2"]);
  assert.deepEqual([...allCollapsed([])], []);
  assert.deepEqual(hiddenRows(rows, allCollapsed(rows)), [false, true, true, true, false]);
});
