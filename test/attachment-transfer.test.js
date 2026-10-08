const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../src/content/content-script.js"), "utf8");
const start = source.indexOf("  async function attachFilesToWhatsApp(");
const end = source.indexOf("\n  function ", start + 1);

test("attachment change exposes selected files through the native input getter", async () => {
  let nativeFiles = [];
  let receivedFiles;
  const events = [];
  class Input {
    get files() { return nativeFiles; }
    set files(value) { nativeFiles = value; }
    dispatchEvent(event) {
      events.push(event.type);
      if (event.type === "change") {
        receivedFiles = Object.getOwnPropertyDescriptor(Input.prototype, "files").get.call(this);
      }
    }
  }
  const input = new Input();
  const file = { name: "product.png", type: "image/png" };
  class Transfer {
    constructor() {
      this.files = [];
      this.items = { add: (item) => this.files.push(item) };
    }
  }
  const context = vm.createContext({
    HTMLInputElement: Input, DataTransfer: Transfer, Event,
    snapshotWhatsAppAttachmentPreview: () => new WeakSet(),
    openWhatsAppAttachmentMenu: () => true,
    waitForWhatsAppFileInput: async () => input,
    dataUrlToFile: () => file,
    document: { getElementById: () => null }, MATERIAL_DOCK_ID: "dock",
    setStatus: () => {}, describeCaughtError: (error) => error.message,
    waitForWhatsAppAttachmentPreview: async () => receivedFiles?.length === 1
  });
  vm.runInContext(source.slice(start, end), context);
  const result = await context.attachFilesToWhatsApp([file], "image");
  assert.equal(receivedFiles?.length, 1, "WhatsApp must receive real native files, not an isolated-world property");
  assert.equal(receivedFiles[0], file);
  assert.equal(Object.hasOwn(input, "files"), false);
  assert.deepEqual(events, ["input", "change"]);
  assert.equal(result, true);
});
