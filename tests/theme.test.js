// @relation(UI-0013, scope=file)
const test = require("node:test");
const assert = require("node:assert/strict");
const { KEY, CHOICES, normalize, attributeFor, apply, load, save } = require("../app/js/theme.js");

const memory = (initial = {}) => {
  const data = { ...initial };
  return { data, getItem: k => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); }, removeItem: k => { delete data[k]; } };
};
const broken = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); }, removeItem() { throw new Error("blocked"); } };
const element = () => {
  const attrs = {};
  return { attrs, setAttribute: (k, v) => { attrs[k] = v; }, removeAttribute: k => { delete attrs[k]; } };
};

test("there are three choices and system is the first", () => {
  assert.deepEqual(CHOICES, ["system", "light", "dark"]);
});

test("normalize keeps the three choices and turns anything else into system", () => {
  for (const c of CHOICES) assert.equal(normalize(c), c);
  for (const bad of [null, undefined, "", "Dark", " dark", "auto", "blue", 1, {}]) assert.equal(normalize(bad), "system");
});

test("system has no attribute; light and dark have their own", () => {
  assert.equal(attributeFor("system"), null);
  assert.equal(attributeFor("light"), "light");
  assert.equal(attributeFor("dark"), "dark");
  assert.equal(attributeFor("junk"), null);
});

test("apply sets, replaces and removes data-theme (idempotent)", () => {
  const el = element();
  apply("dark", el); apply("dark", el);
  assert.deepEqual(el.attrs, { "data-theme": "dark" });
  apply("light", el);
  assert.deepEqual(el.attrs, { "data-theme": "light" });
  apply("system", el); apply("system", el);
  assert.deepEqual(el.attrs, {});
});

test("load reads the kept choice; missing or corrupted means system", () => {
  assert.equal(load(memory({ [KEY]: "dark" })), "dark");
  assert.equal(load(memory({ [KEY]: "light" })), "light");
  assert.equal(load(memory()), "system");
  assert.equal(load(memory({ [KEY]: "purple" })), "system");
});

test("save keeps light and dark, and forgets the choice for system", () => {
  const s = memory();
  save(s, "dark"); assert.equal(s.data[KEY], "dark");
  save(s, "light"); assert.equal(s.data[KEY], "light");
  save(s, "system"); assert.equal(KEY in s.data, false);
  save(s, "junk"); assert.equal(KEY in s.data, false);
});

test("unavailable storage never throws and means system", () => {
  assert.equal(load(broken), "system");
  assert.doesNotThrow(() => save(broken, "dark"));
});
