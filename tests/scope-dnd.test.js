// @relation(SCP-0009, scope=file)
const test = require("node:test");
const assert = require("node:assert/strict");
const { draggedIds, canDrop } = require("../app/js/scope-dnd.js");

const n = (id, path) => ({ id, path });

test("dragging a scope that is not selected drags only that scope", () => {
  assert.deepEqual(draggedIds("5", ["1", "2"]), ["5"]);
  assert.deepEqual(draggedIds("5", []), ["5"]);
});

test("dragging a selected scope drags the whole selection", () => {
  assert.deepEqual(draggedIds("2", ["1", "2", "3"]), ["1", "2", "3"]);
});

test("the selection returned is a copy, not the caller's array", () => {
  const selection = ["1", "2"];
  const result = draggedIds("1", selection);
  result.push("9");
  assert.deepEqual(selection, ["1", "2"]);
});

test("a single selected scope dragged alone is itself", () => {
  assert.deepEqual(draggedIds("7", ["7"]), ["7"]);
});

test("nothing dragged can be dropped nowhere", () => {
  assert.equal(canDrop([], null), false);
  assert.equal(canDrop([], n("1", "/1/")), false);
});

test("anything can be dropped on the top level", () => {
  assert.equal(canDrop([n("2", "/1/2/")], null), true);
  assert.equal(canDrop([n("1", "/1/"), n("4", "/4/")], null), true);
});

test("a scope cannot be dropped on itself", () => {
  assert.equal(canDrop([n("1", "/1/")], n("1", "/1/")), false);
});

test("a scope cannot be dropped on its own descendant, at any depth", () => {
  assert.equal(canDrop([n("1", "/1/")], n("2", "/1/2/")), false);
  assert.equal(canDrop([n("1", "/1/")], n("3", "/1/2/3/")), false);
});

test("a scope can be dropped on its parent, a sibling or an unrelated scope (the server decides what is a no-op)", () => {
  assert.equal(canDrop([n("2", "/1/2/")], n("1", "/1/")), true);
  assert.equal(canDrop([n("2", "/1/2/")], n("4", "/1/4/")), true);
  assert.equal(canDrop([n("2", "/1/2/")], n("5", "/5/")), true);
});

test("one bad member makes the whole drop impossible", () => {
  assert.equal(canDrop([n("5", "/5/"), n("1", "/1/")], n("2", "/1/2/")), false);
  assert.equal(canDrop([n("5", "/5/"), n("6", "/6/")], n("2", "/1/2/")), true);
});

test("ids that merely share a prefix are not ancestors (12 is not inside 1)", () => {
  assert.equal(canDrop([n("1", "/1/")], n("12", "/12/")), true);
  assert.equal(canDrop([n("1", "/1/")], n("11", "/1/11/")), false);
});

// ---- tenants (the admin list shows several) and hidden rows (SCP-0011)
const t = (id, path, tenant) => ({ id, path, tenant });

test("scopes of different tenants are never dragged together", () => {
  assert.equal(canDrop([t("1", "/1/", "A"), t("9", "/9/", "B")], null), false);
  assert.equal(canDrop([t("1", "/1/", "A"), t("9", "/9/", "B")], t("5", "/5/", "A")), false);
});

test("a target in another tenant is not a target", () => {
  assert.equal(canDrop([t("1", "/1/", "A")], t("9", "/9/", "B")), false);
});

test("a target in the same tenant is a target", () => {
  assert.equal(canDrop([t("1", "/1/", "A"), t("2", "/2/", "A")], t("5", "/5/", "A")), true);
});

test("the top level is a target for scopes of any single tenant", () => {
  assert.equal(canDrop([t("1", "/1/", "A")], null), true);
  assert.equal(canDrop([t("9", "/9/", "B")], null), true);
});

test("rows without a tenant (the tenant's own tree) are judged by paths alone", () => {
  assert.equal(canDrop([n("1", "/1/")], t("5", "/5/", "A")), true);
  assert.equal(canDrop([t("1", "/1/", "A")], n("5", "/5/")), true);
  assert.equal(canDrop([n("1", "/1/")], n("2", "/1/2/")), false);
});

test("tenant ids are compared as given, so 1 and '1' are different tenants", () => {
  assert.equal(canDrop([t("1", "/1/", "1")], t("5", "/5/", 1)), false);
});

const { selectedVisible } = require("../app/js/scope-dnd.js");

test("only ticked rows are selected", () => {
  assert.deepEqual(selectedVisible([{ id: "1", checked: true, hidden: false }, { id: "2", checked: false, hidden: false }]), ["1"]);
});

test("a ticked row hidden by a collapsed ancestor is not part of what is dragged", () => {
  assert.deepEqual(selectedVisible([{ id: "1", checked: true, hidden: true }, { id: "2", checked: true, hidden: false }]), ["2"]);
});

test("nothing ticked, or nothing visible, selects nothing", () => {
  assert.deepEqual(selectedVisible([]), []);
  assert.deepEqual(selectedVisible([{ id: "1", checked: false, hidden: false }]), []);
  assert.deepEqual(selectedVisible([{ id: "1", checked: true, hidden: true }]), []);
});

test("the order of the page is kept", () => {
  const entries = ["3", "1", "2"].map(id => ({ id, checked: true, hidden: false }));
  assert.deepEqual(selectedVisible(entries), ["3", "1", "2"]);
});
