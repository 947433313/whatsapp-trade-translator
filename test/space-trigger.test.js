const test = require("node:test");
const assert = require("node:assert/strict");

const { createTripleSpaceTracker } = require("../src/content/space-trigger");

test("triple-space tracker fires only after three quick spaces", () => {
  const tracker = createTripleSpaceTracker({ windowMs: 1000 });

  assert.equal(tracker.recordKey({ key: " ", timeStamp: 100 }), false);
  assert.equal(tracker.recordKey({ key: " ", timeStamp: 300 }), false);
  assert.equal(tracker.recordKey({ key: " ", timeStamp: 500 }), true);
});

test("triple-space tracker resets after non-space keys", () => {
  const tracker = createTripleSpaceTracker({ windowMs: 1000 });

  assert.equal(tracker.recordKey({ key: " ", timeStamp: 100 }), false);
  assert.equal(tracker.recordKey({ key: "a", timeStamp: 200 }), false);
  assert.equal(tracker.recordKey({ key: " ", timeStamp: 300 }), false);
  assert.equal(tracker.recordKey({ key: " ", timeStamp: 400 }), false);
});

test("triple-space tracker ignores slow spaces", () => {
  const tracker = createTripleSpaceTracker({ windowMs: 500 });

  assert.equal(tracker.recordKey({ key: " ", timeStamp: 100 }), false);
  assert.equal(tracker.recordKey({ key: " ", timeStamp: 900 }), false);
  assert.equal(tracker.recordKey({ key: " ", timeStamp: 1000 }), false);
});
