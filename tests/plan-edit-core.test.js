const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const core = require("../app/js/plan-edit-core.js");

// @relation(TND-0016, scope=file)
// @relation(TND-0017, scope=file)
const vectors = JSON.parse(fs.readFileSync(path.join(__dirname, "vectors/plan_vectors.json"), "utf8"));
const num = (s) => (s === null ? null : core.parse(s));

for (const v of vectors) {
  test("vector: " + v.name, () => {
    const args = [num(v.go), v.dues.map(num), v.reals.map(num), v.i, num(v.new_end)];
    if (v.error) {
      assert.throws(() => core[v.op](...args), { name: "PlanError" });
    } else {
      assert.deepStrictEqual(core[v.op](...args).map((d) => (d === null ? null : core.format(d))), v.expect);
    }
  });
}

test("parse and format round-trip and reject impossible dates", () => {
  assert.strictEqual(core.format(core.parse("2026-02-28") + 1), "2026-03-01");
  assert.strictEqual(core.format(core.parse("2028-02-28") + 1), "2028-02-29"); // leap year
  for (const bad of ["2026-02-30", "2026-13-01", "26-01-01", "", null, undefined, "2026-01-01T10:00"]) assert.strictEqual(core.parse(bad), null, String(bad));
});

test("results are whole day numbers, whatever the drag", () => {
  const go = core.parse("2026-01-01");
  const dues = ["2026-01-11", "2026-01-21", "2026-02-10", "2026-03-12", "2026-05-01"].map(core.parse);
  const reals = [null, null, null, null, null];
  for (let end = go + 5; end < go + 400; end += 3) {
    for (let i = 0; i < 5; i++) {
      const s = i === 0 ? go : dues[i - 1];
      if (end < s + (5 - i)) continue;
      const out = core.squeeze(go, dues, reals, i, end);
      assert.ok(out.every((d) => Number.isInteger(d)));
      assert.strictEqual(out[4], end);
      const chain = [s, ...out.slice(i)];
      assert.ok(chain.every((d, k) => k === 0 || d > chain[k - 1]));
    }
  }
});

test("inputs are not changed", () => {
  const dues = [core.parse("2026-01-11"), core.parse("2026-01-21")];
  const copy = dues.slice();
  core.push(core.parse("2026-01-01"), dues, [null, null], 0, core.parse("2026-01-15"));
  core.squeeze(core.parse("2026-01-01"), dues, [null, null], 0, core.parse("2026-02-15"));
  assert.deepStrictEqual(dues, copy);
});
