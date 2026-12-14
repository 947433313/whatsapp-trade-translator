const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../src/content/content-script.js"), "utf8");
const code = source.slice(source.indexOf("  const autoAttempted"), source.indexOf("  async function translateVisibleCustomerMessages()"));

function setup(enabled, texts) {
  const sent = [];
  const context = vm.createContext({
    cachedSettings: { autoTranslateIncoming: enabled },
    dom: {
      getVisibleIncomingMessageItems: (_root, limit) => texts.map((text) => ({ text, node: { key: text } })).slice(-limit),
      getMessageCacheKey: (node) => node.key,
      insertCustomerTranslation: () => true,
      syncMessageTranslateButtonStates: () => {}
    },
    hasCustomerTranslation: () => false,
    rememberCustomerTranslation: () => {},
    sendCustomerTranslationRequest: async (text) => { sent.push(text); if (text === "boom") throw new Error("x"); return {}; },
    setStatus: () => {},
    document: {}
  });
  vm.runInContext(code, context);
  return { sent, run: context.autoTranslateIncoming };
}

test("off by default: nothing is sent to the AI", async () => {
  const flow = setup(false, ["how much?"]);
  await flow.run();
  assert.deepEqual(flow.sent, []);
});

test("only the latest three customer messages, once each, skipping Chinese", async () => {
  const flow = setup(true, ["old", "boom", "好的", "how much?"]);
  await flow.run();
  await flow.run();
  assert.deepEqual(flow.sent, ["boom", "how much?"]);
});
