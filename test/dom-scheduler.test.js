const test = require("node:test");
const assert = require("node:assert/strict");

const { createDomChangeScheduler } = require("../src/content/dom-scheduler");

test("dom change scheduler coalesces repeated WhatsApp mutations", async () => {
  let calls = 0;
  const scheduler = createDomChangeScheduler(() => {
    calls += 1;
  }, { delayMs: 5 });

  scheduler.schedule();
  scheduler.schedule();
  scheduler.schedule();

  assert.equal(calls, 0);
  await new Promise((resolve) => setTimeout(resolve, 15));
  assert.equal(calls, 1);
});

test("dom change scheduler can flush or cancel pending work", async () => {
  let calls = 0;
  const scheduler = createDomChangeScheduler(() => {
    calls += 1;
  }, { delayMs: 20 });

  scheduler.schedule();
  scheduler.flush();
  assert.equal(calls, 1);

  scheduler.schedule();
  scheduler.cancel();
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(calls, 1);
});
