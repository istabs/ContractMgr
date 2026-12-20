// @relation(PRI-0003, scope=file)
// @relation(PRI-0004, scope=file)
const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("../app/js/priority-core.js");

const item = (id, aka, extra = {}) => ({
  id, name: "n" + id, aka, ccp: "cPub", state: "Go", owner: "CSA", need: "2027-01-01", value: 1000,
  scenario: { est: { proj: "2027-03-01", delay: 59, carry: 0, short: 5000, impact: 5000 }, plan: { proj: null, delay: null, carry: 0, short: 0, impact: 0 } }, ...extra,
});

test("tiers follow the impact; without impact, a value means on time and none no data", () => {
  assert.equal(core.tierOf(100000, 0), "P1");
  assert.equal(core.tierOf(99999.99, 0), "P2");
  assert.equal(core.tierOf(20000, 0), "P2");
  assert.equal(core.tierOf(19999, 0), "P3");
  assert.equal(core.tierOf(0.01, 0), "P3");
  assert.equal(core.tierOf(0, 5), "ok");
  assert.equal(core.tierOf(0, 0), "nodata");
});

test("an item is seen in a scenario with its tier", () => {
  const i = item(1, "A");
  assert.equal(core.view(i, "est").tier, "P3");
  assert.equal(core.view(i, "plan").tier, "ok");
  assert.equal(core.view(item(2, "B", { value: 0 }), "plan").tier, "nodata");
});

test("visible: by tier and by words in the name, short name, type, state or owner, case ignored", () => {
  const items = [item(1, "Firewall"), item(2, "Licenças", { ccp: "ajD", owner: "XYZ" }), item(3, "Rede", { value: 0 })];
  const all = core.TIERS;
  assert.equal(core.visible(items, "est", all, "").length, 3);
  assert.deepEqual(core.visible(items, "est", all, "FIREwall").map((i) => i.id), [1]);
  assert.deepEqual(core.visible(items, "est", all, "ajd").map((i) => i.id), [2]);
  assert.deepEqual(core.visible(items, "est", all, "xyz").map((i) => i.id), [2]);
  assert.deepEqual(core.visible(items, "est", all, "go").length, 3);
  assert.deepEqual(core.visible(items, "est", ["P1"], ""), []);
  assert.deepEqual(core.visible(items, "plan", ["nodata"], "").map((i) => i.id), [3]);
  assert.deepEqual(core.visible([], "est", all, "x"), []);
  assert.deepEqual(core.visible(items, "est", all, "   ").length, 3);
});

test("sorting: by a column in either direction, ties by impact, missing delay lowest, unknown column by impact", () => {
  const rows = ["a", "b", "c"].map((n, k) => ({ ...core.view(item(k + 1, n), "est"), impact: [5, 9, 5][k], delay: [null, 10, 20][k] }));
  assert.deepEqual(core.sortRows(rows, "impact", -1).map((r) => r.aka), ["b", "a", "c"]);
  assert.deepEqual(core.sortRows(rows, "delay", -1).map((r) => r.aka), ["c", "b", "a"]);
  assert.deepEqual(core.sortRows(rows, "delay", 1).map((r) => r.aka), ["a", "b", "c"]);
  assert.deepEqual(core.sortRows(rows, "aka", -1).map((r) => r.aka), ["c", "b", "a"]);
  assert.deepEqual(core.sortRows(rows, "nonsense", -1).map((r) => r.aka), ["b", "a", "c"]);
  assert.deepEqual(core.sortRows([], "aka", 1), []);
});

test("scales go from 0 to 1 whatever the kind; an empty range is 0", () => {
  for (const kind of ["lin", "sqrt", "log", "other"]) {
    const s = core.scaleFn(kind, 1e6);
    assert.equal(s(0), 0);
    assert.ok(Math.abs(s(1e6) - 1) < 1e-9);
    assert.ok(s(1e5) < s(5e5));
  }
  assert.equal(core.scaleFn("lin", 0)(10), 0);
  assert.ok(core.scaleFn("sqrt", 100)(25) === 0.5);
});

test("the axes: delay from the first multiple of 30 below the data, bubbles between 6 and 26 px", () => {
  const plotted = [{ delay: -45, impact: 0, value: 0 }, { delay: 251, impact: 1e6, value: 4e6 }];
  const sc = core.chartScales(plotted, "sqrt", 1000, 600, { top: 16, left: 72 });
  assert.equal(sc.x0, -60);
  assert.equal(sc.x1, 270);
  assert.equal(sc.X(sc.x0), 72);
  assert.equal(sc.R(0), 6);
  assert.equal(sc.R(4e6), 26);
  assert.ok(sc.Y(1e6) < sc.Y(0));
  assert.deepEqual(sc.yTicks.slice(0, 2), [0, 10000]);
  const few = core.chartScales([{ delay: 5, impact: 0, value: 0 }], "lin", 800, 500, { top: 16, left: 72 });
  assert.equal(few.x1, 150); // at least twice the "Act now" delay is shown
  assert.ok(few.yTicks.includes(100000));
});

test("labels: the larger impact first, none over another, long ones cut, flipped near the right edge", () => {
  const p = (id, aka, cx, cy, impact) => ({ it: { id, aka, impact, value: 1 }, cx, cy, r: 8 });
  const out = core.placeLabels([p(1, "A very very long tender name indeed", 100, 100, 10), p(2, "Overlapped", 110, 102, 5), p(3, "Edge", 790, 300, 1)], 800);
  assert.deepEqual(out.map((l) => l.id), [1, 3]);
  assert.equal(out[0].text.length, 24);
  assert.ok(out[0].text.endsWith("…"));
  assert.equal(out[0].anchor, "start");
  assert.equal(out[1].anchor, "end");
  assert.deepEqual(core.placeLabels([], 800), []);
});

test("money: thousands with dots, short forms with a decimal comma, signed days", () => {
  assert.equal(core.euros(1234567.4), "1.234.567 €");
  assert.equal(core.euros(0), "0 €");
  assert.equal(core.eurosShort(1234567), "1,23 M€");
  assert.equal(core.eurosShort(45000), "45 k€");
  assert.equal(core.eurosShort(999), "999 €");
  assert.equal(core.signed(5), "+5");
  assert.equal(core.signed(-5), "−5");
  assert.equal(core.signed(0), "0");
});

test("the summary adds the impact, counts the tiers and finds the largest delay", () => {
  const list = [{ impact: 100, carry: 40, short: 60, tier: "P3", delay: 5 }, { impact: 0, carry: 0, short: 0, tier: "nodata", delay: 90 }, { impact: 7, carry: 7, short: 0, tier: "P3", delay: null }];
  const s = core.summary(list);
  assert.deepEqual([s.impact, s.carry, s.short, s.count("P3"), s.count("P1"), s.worst.delay], [107, 47, 60, 2, 0, 90]);
  const none = core.summary([]);
  assert.deepEqual([none.impact, none.worst], [0, null]);
});
