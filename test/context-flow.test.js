const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../src/content/content-script.js"), "utf8");

function runFunction(startMarker, endMarker, dependencies) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start);
  assert.ok(start >= 0 && end > start);
  const context = vm.createContext(dependencies);
  vm.runInContext(source.slice(start, end), context);
  return context;
}

test("a message request reads context before its target bubble", async () => {
  const target = { text: "Good morning" };
  let request;
  const context = runFunction("  function sendCustomerTranslationRequest(", "  async function translateCustomerSelection()", {
    document: {},
    dom: { extractVisibleMessages: (_root, _limit, node) => node === target ? ["Me: hello, sir"] : ["Customer: How are you"] },
    chrome: { runtime: { sendMessage: (message, callback) => { request = message; callback({ ok: true, translation: {} }); } } }
  });

  await context.sendCustomerTranslationRequest("Good morning", { autoReadContext: true, contextLimit: 5 }, "customer", target);

  assert.deepEqual(Array.from(request.contextMessages), ["Me: hello, sir"]);
});

test("full translation passes each message bubble as its own context boundary", async () => {
  const first = { text: "Good morning" };
  const second = { text: "How are you" };
  const targets = [];
  const context = runFunction("  async function translateVisibleCustomerMessages()", "  function cancelVisibleTranslations()", {
    isCustomerTranslating: false,
    document: {},
    dom: {
      getVisibleIncomingMessageItems: () => [{ node: first, text: first.text }, { node: second, text: second.text }],
      insertCustomerTranslation: () => true,
      syncMessageTranslateButtonStates: () => {}
    },
    hasCustomerTranslation: () => false,
    refreshSettings: async () => ({ autoReadContext: true }),
    sendCustomerTranslationRequest: async (_text, _settings, _speaker, node) => { targets.push(node); return {}; },
    rememberCustomerTranslation: () => {},
    updateButtonState: () => {},
    setStatus: () => {},
    describeCaughtError: (error) => error.message
  });

  await context.translateVisibleCustomerMessages();

  assert.deepEqual(targets, [first, second]);
});
