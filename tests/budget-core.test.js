// @relation(BUD-0002, scope=file)
// @relation(BUD-0003, scope=file)
// @relation(BUD-0004, scope=file)
// @relation(FUL-0002, scope=file)
const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("../app/js/budget-core.js");

const flat = (v) => Array(12).fill(v);
const levels = (...names) => names.map((n, i) => ({ key: names.slice(0, i + 1).join("/"), name: n }));
const contract = (nr, lv, months, extra = {}) => ({
  nr, aka: nr, supplier: "", levels: lv, months, amount: months.reduce((a, b) => a + b, 0), outside: [], lines: [], ...extra,
});

test("views: counts, default and fallback", () => {
  assert.deepEqual(core.VIEWS.map((v) => v.count), [1, 2, 3, 4, 12]);
  assert.equal(core.viewOf("month").count, 12);
  assert.equal(core.viewOf("nonsense").key, "quarter");
  assert.equal(core.viewOf(undefined).key, "quarter");
});

test("period labels", () => {
  assert.equal(core.label(core.viewOf("year"), 0, 2027), "2027");
  assert.equal(core.label(core.viewOf("quarter"), 2, 2027), "Q3");
  assert.equal(core.label(core.viewOf("half"), 1, 2027), "H2");
  assert.equal(core.label(core.viewOf("third"), 0, 2027), "T1");
  assert.equal(core.label(core.viewOf("month"), 3, 2027), "Apr");
});

test("months group into periods", () => {
  assert.deepEqual(core.periods(flat(100), 4, 1200), [300, 300, 300, 300]);
  assert.deepEqual(core.periods(flat(100), 1, 1200), [1200]);
  assert.deepEqual(core.periods(flat(100), 12, 1200), flat(100));
  assert.deepEqual(core.periods(flat(0), 4, 0), [0, 0, 0, 0]);
});

test("the cents left by rounding go to the last period with a charge, so they add up", () => {
  const months = flat(100 / 3);
  const parts = core.periods(months, 12, 400);
  assert.equal(core.round(parts.reduce((a, b) => a + b, 0)), 400);
  const early = [10, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  assert.deepEqual(core.periods(early, 4, 10.01), [10.01, 0, 0, 0]);
});

test("search ignores case and accents and needs every word", () => {
  const c = contract("1/2026", levels("DGA", "Formação"), flat(1), { aka: "Licenças Adobe", supplier: "Acme" });
  assert.ok(core.matches(c, core.words("formacao")));
  assert.ok(core.matches(c, core.words("ADOBE acme")));
  assert.ok(core.matches(c, core.words("")));
  assert.ok(!core.matches(c, core.words("adobe zzz")));
  assert.deepEqual(core.words("  a   b "), ["a", "b"]);
});

test("the tree subtotals add up and 'No scope' goes last", () => {
  const list = [
    contract("a", levels("DGA", "Apps"), flat(100)),
    contract("b", levels("DGA"), flat(50)),
    contract("c", [{ key: "none", name: "No scope" }], flat(10)),
    contract("d", levels("Beta"), flat(5)),
  ];
  const tree = core.buildTree(list, 4, new Set());
  assert.deepEqual(tree.nodes.map((n) => n.name), ["Beta", "DGA", "No scope"]);
  const dga = tree.nodes[1];
  assert.equal(dga.amount, 1800);
  assert.deepEqual(dga.parts, [450, 450, 450, 450]);
  assert.equal(tree.amount, 1800 + 60 + 120);
  assert.equal(tree.maxDepth, 2);
  assert.equal(tree.list.length, 4);
});

test("a suppressed scope stays in the tree but out of every subtotal, with what is below it", () => {
  const list = [contract("a", levels("DGA", "Apps"), flat(100)), contract("b", levels("DGA"), flat(50)), contract("d", levels("Beta"), flat(5))];
  const tree = core.buildTree(list, 1, new Set(["DGA/Apps"]));
  const dga = tree.nodes.find((n) => n.name === "DGA");
  assert.equal(dga.amount, 600);
  assert.equal(dga.nodes[0].off, true);
  assert.equal(dga.nodes[0].contracts[0].off, true);
  assert.equal(dga.nodes[0].amount, 0 + dga.nodes[0].contracts[0].amount); // its own subtotal still counts its contracts
  const all = core.buildTree(list, 1, new Set(["DGA"]));
  assert.equal(all.amount, 60);
  assert.equal(all.nodes.find((n) => n.name === "DGA").nodes[0].off, true); // below a suppressed one: off too
});

test("an empty list gives an empty tree", () => {
  const tree = core.buildTree([], 4, new Set());
  assert.deepEqual([tree.nodes.length, tree.amount, tree.maxDepth, tree.parts], [0, 0, 0, [0, 0, 0, 0]]);
});

test("formats", () => {
  assert.equal(core.euros(1234.5).replace(/\s/g, " "), "1.234,50 €");
  assert.equal(core.eurosAxis(2500).replace(/\s/g, " "), "2.500 €");
  assert.equal(core.eurosShort(1230000).replace(/\s/g, " "), "1,23 M€");
  assert.equal(core.eurosShort(123400).replace(/\s/g, " "), "123 k€");
  assert.equal(core.eurosShort(50).replace(/\s/g, " "), "50 €");
});

test("nice steps", () => {
  assert.equal(core.niceStep(1000, 4), 250);
  assert.equal(core.niceStep(1, 4), 0.25);
  assert.equal(core.niceStep(130000, 4), 50000);
});

test("the plan has subtotals of its own, null where nothing below has one (FUL-0002)", () => {
  // @relation(FUL-0002, scope=function)
  const list = [
    contract("a", levels("DGA", "Apps"), flat(100), { plan: 1500 }),
    contract("b", levels("DGA"), flat(50), { plan: 100 }),
    contract("c", levels("Beta"), flat(5), { plan: null }),
    contract("d", levels("Gamma", "X"), flat(5)),
  ];
  const tree = core.buildTree(list, 4, new Set());
  const by = Object.fromEntries(tree.nodes.map((n) => [n.name, n]));
  assert.equal(by.DGA.plan, 1600);
  assert.equal(by.DGA.nodes[0].plan, 1500);
  assert.equal(by.Beta.plan, null);
  assert.equal(by.Gamma.plan, null);
  assert.equal(tree.plan, 1600);
  const off = core.buildTree(list, 4, new Set(["DGA/Apps"]));
  assert.equal(off.nodes.find((n) => n.name === "DGA").plan, 100);
  assert.equal(core.buildTree([], 4, new Set()).plan, null);
});
