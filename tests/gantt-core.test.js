// @relation(GNT-0002, scope=file)
// @relation(GNT-0005, scope=file)
// @relation(GNT-0006, scope=file)
// @relation(GNT-0007, scope=file)
// @relation(GNT-0008, scope=file)
const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("../app/js/gantt-core.js");

const d = core.toDay;
const model = (extra = {}) => core.prepare({ today: "2026-03-01", scopes: [], contracts: [], tenders: [], ...extra });
const contract = (id, start, last, extra = {}) => ({
  id, nr: String(id), aka: "", description: "", scope: 1, archived: false, kind: "run", risk: null, inherits: [],
  start, last, solid_start: start, solid_end: last, lead: null, gap: null, ...extra,
});

test("dates become day numbers and back; anything else is null", () => {
  assert.equal(core.iso(d("2026-03-01")), "2026-03-01");
  assert.equal(d("2026-03-02") - d("2026-03-01"), 1);
  for (const bad of [null, undefined, "", "soon", "03/01/2026"]) assert.equal(d(bad), null);
});

test("lanes: contracts that follow each other share one, overlapping ones open another", () => {
  const m = model({ contracts: [contract(1, "2025-01-01", "2025-12-31"), contract(2, "2026-01-01", "2026-12-31"), contract(3, "2025-06-01", "2026-06-01")] });
  const lanes = core.packLanes(m.contracts);
  assert.deepEqual(lanes.map((l) => l.map((c) => c.id)), [[1, 2], [3]]);
});

test("lanes: a contract starting the day the previous one ends shares its lane; empty, one and undated", () => {
  const m = model({ contracts: [contract(1, "2025-01-01", "2025-12-31"), contract(2, "2025-12-31", "2026-06-01"), contract(3, null, null)] });
  assert.deepEqual(core.packLanes(m.contracts).map((l) => l.map((c) => c.id)), [[1, 2]]);
  assert.deepEqual(core.packLanes([]), []);
  assert.deepEqual(core.packLanes(model({ contracts: [contract(1, "2025-01-01", null)] }).contracts).length, 1);
});

test("lanes: the order inside is by start, then name", () => {
  const m = model({ contracts: [contract(2, "2025-01-01", "2025-02-01", { aka: "b" }), contract(1, "2025-01-01", "2025-02-01", { aka: "a" })] });
  assert.deepEqual(core.packLanes(m.contracts).map((l) => l[0].id), [1, 2]);
});

test("scopes shown: by name, 'No scope' last, archived hidden unless asked, 'Scope' hides the unscoped", () => {
  const scopes = [{ id: 1, name: "Zeta", trail: [] }, { id: 2, name: "Alfa", trail: [] }];
  const m = model({
    scopes,
    contracts: [contract(1, "2025-01-01", "2025-02-01", { scope: 1 }), contract(2, "2025-01-01", "2025-02-01", { scope: 2 }),
      contract(3, "2025-01-01", "2025-02-01", { scope: null }), contract(4, "2025-01-01", "2025-02-01", { scope: 2, archived: true })],
  });
  assert.deepEqual(core.shownScopes(m, {}).map((s) => s.label), ["Alfa", "Zeta", core.NO_SCOPE]);
  assert.equal(core.shownScopes(m, {})[0].contracts.length, 1);
  assert.equal(core.shownScopes(m, { showAttic: true })[0].contracts.length, 2);
  assert.deepEqual(core.shownScopes(m, { scopedOnly: true }).map((s) => s.label), ["Alfa", "Zeta"]);
  assert.deepEqual(core.shownScopes(model(), {}), []);
});

test("the tree: groups are the ancestors, nested, sorted by name", () => {
  const scopes = [
    { key: "scope:3", label: "Outsystems", trail: [[1, "DGA"], [2, "Apps"]] },
    { key: "scope:4", label: "Formação", trail: [[1, "DGA"]] },
    { key: "scope:5", label: "Solo", trail: [] },
  ];
  const tree = core.buildTree(scopes);
  assert.deepEqual(tree.scopes.map((s) => s.label), ["Solo"]);
  const [dga] = core.sortedGroups(tree);
  assert.equal(dga.label, "DGA");
  assert.deepEqual(dga.scopes.map((s) => s.label), ["Formação"]);
  assert.deepEqual(core.groupKeys(tree), ["group:/1", "group:/1/2"]);
  assert.deepEqual(core.groupScopes(dga).map((s) => s.label), ["Outsystems", "Formação"]);
});

test("the window: whole months around the data, or the dates chosen (the last day included)", () => {
  const m = model({ contracts: [contract(1, "2025-02-10", "2026-05-20")] });
  const shown = core.shownScopes(m, {});
  const auto = core.chartWindow(m, shown, "", "");
  assert.equal(core.iso(auto.t0), "2025-02-01");
  assert.equal(core.iso(auto.t1), "2026-06-01");
  const chosen = core.chartWindow(m, shown, "2025-06-15", "2025-06-30");
  assert.equal(core.iso(chosen.t0), "2025-06-15");
  assert.equal(core.iso(chosen.t1), "2025-07-01");
  const backwards = core.chartWindow(m, shown, "2026-01-10", "2025-01-01");
  assert.ok(backwards.t1 > backwards.t0);
});

test("positions are percent of the window and clipped to it", () => {
  const win = { t0: d("2026-01-01"), t1: d("2026-01-11") };
  assert.equal(core.position(win, d("2026-01-01")), 0);
  assert.equal(core.position(win, d("2026-01-06")), 50);
  assert.equal(core.position(win, d("2025-01-01")), 0);
  assert.equal(core.position(win, d("2030-01-01")), 100);
});

test("the axis: finer steps when there is room, coarser when there is not; the year labels the first January", () => {
  const win = { t0: d("2025-01-01"), t1: d("2027-01-01"), months: 24 };
  const wide = core.axisLayout(win, 4000, 1, 400);
  assert.equal(wide.step, 1);
  assert.equal(wide.ticks[0].label, "2025");
  assert.equal(wide.ticks[1].label, "02");
  const narrow = core.axisLayout(win, 700, 1, 400);
  assert.ok(narrow.step > 1);
  const tiny = core.axisLayout({ t0: d("2000-01-01"), t1: d("2030-01-01"), months: 360 }, 500, 1, 200);
  assert.equal(tiny.step, 60);
  assert.ok(tiny.ticks.filter((t) => t.label).every((t) => t.year));
  assert.ok(core.axisLayout(win, 700, 4, 400).step < narrow.step); // zoom gives room
});

test("the first label that is not a January carries the year", () => {
  const win = { t0: d("2025-03-01"), t1: d("2025-09-01"), months: 6 };
  assert.equal(core.axisLayout(win, 4000, 1, 400).ticks[0].label, "03/25");
});

test("the width of the names column: automatic between 180 and 440, or the chosen one kept inside the chart", () => {
  assert.equal(core.labelWidthFor(300, null), 180);
  assert.equal(core.labelWidthFor(1000, null), 360);
  assert.equal(core.labelWidthFor(5000, null), 440);
  assert.equal(core.labelWidthFor(1000, 10), 80);
  assert.equal(core.labelWidthFor(1000, 5000), 880);
  assert.equal(core.labelWidthFor(1000, 300), 300);
});

test("a succession arrow: an arc on the same row, an S curve between rows, down or up", () => {
  const same = core.inheritGeometry(22, 22, true, 22, 18);
  assert.equal(same.kind, "arc");
  assert.equal(same.top, 22 + 22 - 2);
  const down = core.inheritGeometry(22, 66, false, 22, 18);
  assert.equal(down.kind, "curve");
  assert.equal(down.flip, false);
  assert.ok(down.tipDown && down.height > 0 && down.first > 0 && down.first <= down.height);
  const up = core.inheritGeometry(66, 22, false, 22, 18);
  assert.equal(up.flip, true);
  assert.equal(up.tipDown, false);
});

test("search matches ignore case, need a non-blank query and look in the whole text", () => {
  assert.equal(core.matches("Contrato Formação\nSupplier: Acme", "formação"), true);
  assert.equal(core.matches("Contrato", "  "), false);
  assert.equal(core.matches("Contrato", ""), false);
  assert.equal(core.matches("", "x"), false);
  assert.equal(core.matches("abc", "abd"), false);
});

test("keysHolding names the groups and the scope that hide an item", () => {
  const scope = (key, trail, contracts, tenders = []) => ({ key, label: key, trail, contracts, tenders });
  const tree = core.buildTree([
    scope("scope:1", [["a", "A"], ["b", "B"]], [{ url: "/c/1/" }]),
    scope("scope:2", [["a", "A"]], [], [{ url: "/t/9/" }]),
    scope("scope:3", [], [{ url: "/c/3/" }]),
  ]);
  assert.deepEqual(core.keysHolding(tree, "/c/1/"), ["group:/a", "group:/a/b", "scope:1"]);
  assert.deepEqual(core.keysHolding(tree, "/t/9/"), ["group:/a", "scope:2"]);
  assert.deepEqual(core.keysHolding(tree, "/c/3/"), ["scope:3"]);
});
test("keysHolding finds nothing for an unknown, empty or missing address", () => {
  const tree = core.buildTree([{ key: "scope:1", label: "S", trail: [], contracts: [{ url: "/c/1/" }], tenders: [] }]);
  for (const bad of ["/c/2/", "", null, undefined]) assert.equal(core.keysHolding(tree, bad), null, String(bad));
  assert.equal(core.keysHolding(core.buildTree([]), "/c/1/"), null);
});
