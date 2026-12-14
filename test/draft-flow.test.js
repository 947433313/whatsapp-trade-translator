const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../src/content/content-script.js"), "utf8");
const start = source.indexOf("  async function translateDraft() {");
const end = source.indexOf("  function sendCustomerTranslationRequest(", start);

function setup(options = {}) {
  const editor = { text: "原始草稿", value: "原始草稿" };
  let activeEditor = editor;
  let respond;
  const writes = [];
  const statuses = [];
  const context = vm.createContext({
    isTranslating: false,
    getEditor: () => activeEditor,
    dom: {
      readEditorText: (node) => node?.text || "",
      extractVisibleMessages: () => [],
      replaceEditorText: async (node, value) => {
        if (options.rejectWrite) throw new Error("输入框写入异常");
        if (options.failWrite) return false;
        writes.push([node, value]);
        node.text = value;
        node.value = value;
        return true;
      }
    },
    refreshSettings: async () => ({ autoReadContext: false, reviewBeforeSend: Boolean(options.review) }),
    showDraftMeaning: (english) => options.meanings?.push(english),
    showDraftReview: (request) => options.reviews.push(request),
    updateButtonState: () => {},
    setStatus: (...args) => statuses.push(args),
    chrome: { runtime: { sendMessage: (_message, callback) => { respond = callback; } } },
    describeLastRuntimeError: () => "runtime error",
    describeCaughtError: (error) => error.message,
    document: {},
    navigator: { clipboard: { writeText: async (text) => { options.copied?.push(text); } } }
  });
  vm.runInContext(source.slice(start, end), context);
  return {
    editor,
    writes,
    statuses,
    run: context.translateDraft,
    setActiveEditor: (value) => { activeEditor = value; },
    respond: (translation) => respond({ ok: true, translation })
  };
}

test("a completed draft translation preserves text edited while the API was running", async () => {
  const flow = setup();
  await flow.run();
  flow.editor.text = "用户后来修改的草稿";
  flow.editor.value = "用户后来修改的草稿";
  flow.respond("Translated old draft");
  await Promise.resolve();

  assert.equal(flow.editor.text, "用户后来修改的草稿");
  assert.equal(flow.writes.length, 0);
  assert.match(flow.statuses.at(-1)[0], /草稿.*变化/);
});

test("a whitespace-only draft edit is still preserved", async () => {
  const flow = setup();
  await flow.run();
  flow.editor.value = "原始草稿 ";
  flow.respond("Translated old draft");
  await Promise.resolve();

  assert.equal(flow.writes.length, 0);
  assert.equal(flow.editor.value, "原始草稿 ");
});

test("a completed draft translation never writes into a different chat", async () => {
  const flow = setup();
  await flow.run();
  flow.setActiveEditor({ text: "其他聊天的草稿" });
  flow.respond("Translated old draft");
  await Promise.resolve();

  assert.equal(flow.writes.length, 0);
});

test("an unchanged draft receives its translation", async () => {
  const flow = setup();
  await flow.run();
  flow.respond("Translated draft");
  await Promise.resolve();

  assert.equal(flow.editor.text, "Translated draft");
});

test("a failed editor write reports an error instead of losing the failure", async () => {
  const flow = setup({ rejectWrite: true });
  await flow.run();
  flow.respond("Translated draft");
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(flow.editor.text, "原始草稿");
  assert.match(flow.statuses.at(-1)[0], /输入框写入异常/);
  assert.equal(flow.statuses.at(-1)[1], true);
});

test("with review on, the draft stays Chinese until the user accepts", async () => {
  const reviews = [];
  const flow = setup({ review: true, reviews });
  await flow.run();
  flow.respond("Translated draft");
  await Promise.resolve();

  assert.equal(flow.writes.length, 0);
  assert.equal(reviews.length, 1);
  await reviews[0].accept();
  assert.equal(flow.editor.text, "Translated draft");
});

test("accepting a review after the draft changed does not overwrite it", async () => {
  const reviews = [];
  const flow = setup({ review: true, reviews });
  await flow.run();
  flow.respond("Translated draft");
  await Promise.resolve();
  flow.editor.value = "改过了";
  await reviews[0].accept();

  assert.equal(flow.writes.length, 0);
});

test("when the editor cannot be written, the translation is copied for manual paste", async () => {
  const copied = [];
  const flow = setup({ failWrite: true, copied });
  await flow.run();
  flow.respond("Translated draft");
  await new Promise((resolve) => setImmediate(resolve));

  assert.deepEqual(copied, ["Translated draft"]);
  assert.match(flow.statuses.at(-1)[0], /已复制/);
});

test("after a one-click translation the Chinese meaning is shown", async () => {
  const meanings = [];
  const flow = setup({ meanings });
  await flow.run();
  flow.respond("Translated draft");
  await new Promise((resolve) => setImmediate(resolve));

  assert.deepEqual(meanings, ["Translated draft"]);
});

test("a draft with no Chinese is left alone", async () => {
  const flow = setup();
  flow.editor.text = "Already English.";
  await flow.run();

  assert.match(flow.statuses.at(-1)[0], /没有中文/);
});
