// @relation(UI-0014, scope=file)
const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("../app/js/return-to-core.js");

const LIST = "/t/a/tenders/?state=go&page=3&sort=price";

test("leaving for another page remembers the view and the position", () => {
  assert.deepEqual(core.leave([], LIST, 840.4, "/t/a/tenders/7/"), [{ url: LIST, scroll: 840, inner: {}, panel: "" }]);
});
test("a link to the same page (sort, paging, anchor) remembers nothing", () => {
  assert.deepEqual(core.leave([], LIST, 100, "/t/a/tenders/?page=4"), []);
  assert.deepEqual(core.leave([], LIST, 100, "/t/a/tenders/#x"), []);
});
test("a view is on the stack once, with its latest position", () => {
  let s = core.leave([], LIST, 10, "/t/a/tenders/7/");
  s = core.leave(s, LIST, 99, "/t/a/tenders/8/");
  assert.deepEqual(s, [{ url: LIST, scroll: 99, inner: {}, panel: "" }]);
});
test("external, protocol-relative and missing targets are ignored", () => {
  for (const t of ["https://evil.example/", "//evil.example/", "", null, undefined]) assert.deepEqual(core.leave([], LIST, 5, t), []);
});
test("negative or odd scroll is stored as zero or rounded", () => {
  assert.equal(core.leave([], LIST, -20, "/x/")[0].scroll, 0);
  assert.equal(core.leave([], LIST, 0.5, "/x/")[0].scroll, 1);
});
test("the stack is capped at its newest entries", () => {
  let s = [];
  for (let i = 0; i < core.MAX + 5; i++) s = core.leave(s, "/p" + i + "/", i, "/q/");
  assert.equal(s.length, core.MAX);
  assert.equal(s[s.length - 1].url, "/p" + (core.MAX + 4) + "/");
});
test("arriving at a view we left restores its position and forgets what came after", () => {
  const s = core.clean([{ url: "/a/", scroll: 5 }, { url: LIST, scroll: 840 }, { url: "/t/a/tenders/7/", scroll: 30 }]);
  assert.deepEqual(core.arrive(s, LIST), { stack: [s[0]], scroll: 840, inner: {}, panel: "" });
});
test("arriving at an unknown view changes nothing", () => {
  const s = core.clean([{ url: LIST, scroll: 840 }]);
  assert.deepEqual(core.arrive(s, "/other/"), { stack: s, scroll: null, inner: {}, panel: "" });
  assert.deepEqual(core.arrive([], "/other/"), { stack: [], scroll: null, inner: {}, panel: "" });
});
test("the first and the only entry", () => {
  assert.deepEqual(core.arrive([{ url: LIST, scroll: 0 }], LIST), { stack: [], scroll: 0, inner: {}, panel: "" });
});
test("Back goes to the latest view left, whichever page it was", () => {
  const s = [{ url: LIST, scroll: 1 }, { url: "/t/a/contracts/?q=x", scroll: 2 }];
  assert.equal(core.backTarget(s, "/t/a/tenders/7/"), "/t/a/contracts/?q=x");
  assert.equal(core.backTarget([{ url: "/t/a/", scroll: 0 }], "/t/a/tenders/7/"), "/t/a/");
});
test("Back skips views of the page it is on, and keeps its address with nothing to go back to", () => {
  const s = [{ url: LIST, scroll: 1 }, { url: "/t/a/tenders/7/?x=1", scroll: 2 }];
  assert.equal(core.backTarget(s, "/t/a/tenders/7/"), LIST);
  assert.equal(core.backTarget([], "/t/a/tenders/7/"), null);
  assert.equal(core.backTarget([{ url: "/t/a/tenders/7/", scroll: 1 }], "/t/a/tenders/7/"), null);
});
test("a back link that names its page goes to the latest view of that page, with filters", () => {
  const s = [{ url: LIST, scroll: 1 }, { url: "/t/a/contracts/?q=x", scroll: 2 }];
  assert.equal(core.backTargetOwn(s, "/t/a/tenders/"), LIST);
  assert.equal(core.backTargetOwn(s, "/t/a/contracts/"), "/t/a/contracts/?q=x");
});
test("a named back link keeps its address when we did not come from its page", () => {
  assert.equal(core.backTargetOwn([{ url: "/t/a/", scroll: 1 }], "/t/a/tenders/"), null);
  assert.equal(core.backTargetOwn([], "/t/a/tenders/"), null);
});
test("garbage in the store is dropped", () => {
  assert.deepEqual(core.clean("x"), []);
  assert.deepEqual(core.clean(null), []);
  assert.deepEqual(core.clean([null, 1, { url: "//evil/", scroll: 1 }, { url: "https://e/", scroll: 1 }, { url: "/ok/", scroll: "a" }, { url: "/ok/", scroll: 3 }]),
    [{ url: "/ok/", scroll: 3, inner: {}, panel: "" }]);
});

test("the scroll of inner boxes (the Gantt chart) is remembered and given back", () => {
  const s = core.leave([], "/t/a/gantt/", 0, "/t/a/tenders/7/", { "gantt-chart": [120.6, 480] });
  assert.deepEqual(s[0].inner, { "gantt-chart": [121, 480] });
  assert.deepEqual(core.arrive(s, "/t/a/gantt/"), { stack: [], scroll: 0, inner: { "gantt-chart": [121, 480] }, panel: "" });
  assert.deepEqual(core.arrive(s, "/other/").inner, {});
});
test("odd inner scroll data is dropped", () => {
  assert.deepEqual(core.cleanInner({ a: [1, 2], b: [1], c: "x", d: [NaN, 1], e: [-5, 3] }), { a: [1, 2], e: [0, 3] });
  for (const bad of [null, undefined, "x", [1, 2], 5]) assert.deepEqual(core.cleanInner(bad), {});
});

test("the address open in the side panel is remembered and given back", () => {
  const s = core.leave([], "/t/a/gantt/", 0, "/t/a/contracts/3/journal/9/edit/", {}, "/t/a/contracts/3/");
  assert.equal(s[0].panel, "/t/a/contracts/3/");
  assert.equal(core.arrive(s, "/t/a/gantt/").panel, "/t/a/contracts/3/");
  assert.equal(core.leave([], "/t/a/gantt/", 0, "/x/")[0].panel, "");
});
test("a panel address that is not a path of this application is dropped", () => {
  for (const bad of ["https://evil.example/", "//evil.example/", "", null, undefined, 5]) assert.equal(core.cleanPanel(bad), "");
  assert.equal(core.cleanPanel("/ok/?a=1"), "/ok/?a=1");
  assert.equal(core.clean([{ url: "/a/", scroll: 1, panel: "//evil/" }])[0].panel, "");
});
