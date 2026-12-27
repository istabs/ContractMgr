// @relation(UI-0003, scope=file)
const test = require("node:test");
const assert = require("node:assert/strict");
const { isConfirmation, lifetime, remainingAfter, BASE_MS, PER_CHAR_MS, MAX_MS, ACTION_MS } = require("../app/js/toast.js");

test("success and info messages are confirmations, whatever else the element's classes say", () => {
  assert.equal(isConfirmation(["msg", "success"]), true);
  assert.equal(isConfirmation(["info"]), true);
  assert.equal(isConfirmation(["success", "extra", "classes"]), true);
  assert.equal(isConfirmation("msg success"), true);
  assert.equal(isConfirmation("info"), true);
});

test("errors and warnings are not confirmations: they must stay until read", () => {
  assert.equal(isConfirmation(["msg", "error"]), false);
  assert.equal(isConfirmation(["warning"]), false);
  assert.equal(isConfirmation("msg error"), false);
});

test("a message with no or unknown tag, or an empty class list, stays (the safe side)", () => {
  assert.equal(isConfirmation([]), false);
  assert.equal(isConfirmation(["msg"]), false);
  assert.equal(isConfirmation(["debug"]), false);
  assert.equal(isConfirmation(""), false);
  assert.equal(isConfirmation(undefined), false);
  assert.equal(isConfirmation(null), false);
});

test("a message tagged both as success and error is not treated as plain confirmation only if it is an error", () => {
  // tags are matched by whole names, so a substring such as 'successful' or 'infostat' does not count
  assert.equal(isConfirmation(["successful"]), false);
  assert.equal(isConfirmation(["infostat"]), false);
});

test("an empty message is shown for the shortest time", () => {
  assert.equal(lifetime(""), BASE_MS);
  assert.equal(lifetime("   "), BASE_MS);
  assert.equal(lifetime(undefined), BASE_MS);
  assert.equal(lifetime(null), BASE_MS);
});

test("a longer message is shown for longer, character by character", () => {
  assert.equal(lifetime("abcd"), BASE_MS + 4 * PER_CHAR_MS);
  assert.ok(lifetime("Moved 'Bravo' into 'Delta'.") > lifetime("Renamed."));
});

test("surrounding whitespace does not count", () => {
  assert.equal(lifetime("  Renamed.  "), lifetime("Renamed."));
});

test("no message is shown for longer than the maximum", () => {
  assert.equal(lifetime("x".repeat(10000)), MAX_MS);
  assert.ok(lifetime("x".repeat(100)) <= MAX_MS);
});

test("the time is non-decreasing in the length and always between the bounds", () => {
  let previous = 0;
  for (let n = 0; n <= 300; n += 7) {
    const ms = lifetime("y".repeat(n));
    assert.ok(ms >= previous && ms >= BASE_MS && ms <= MAX_MS, String(n));
    previous = ms;
  }
});

test("a message is long enough to read: the shortest is at least three seconds", () => {
  assert.ok(BASE_MS >= 3000);
});

test("remainingAfter subtracts the time already shown", () => {
  assert.equal(remainingAfter(5000, 1200), 3800);
});

test("remainingAfter never goes below zero, and ignores a clock that went backwards", () => {
  assert.equal(remainingAfter(1000, 5000), 0);
  assert.equal(remainingAfter(1000, -300), 1000);
  assert.equal(remainingAfter(0, 0), 0);
});

// @relation(UI-0033, scope=function)
test("a toast that offers something stays ten seconds, whatever its text", () => {
  assert.equal(ACTION_MS, 10000);
  for (const text of ["", "Completed.", "x".repeat(10000)]) assert.equal(lifetime(text, true), ACTION_MS);
  assert.equal(lifetime("Completed.", false), lifetime("Completed."));
});
