const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../src/content/content-script.js"), "utf8");
const start = source.indexOf("  async function attachFilesToWhatsApp(");
const end = source.indexOf("\n  function ", start + 1);

function selectInput(inputs, kind) {
  const selectionStart = source.indexOf("  function chooseFileInput(");
  const selectionEnd = source.indexOf("\n  function ", selectionStart + 1);
  const context = vm.createContext({
    document: { querySelectorAll: () => inputs },
    MATERIAL_DOCK_ID: "dock", ACTION_BAR_ID: "actions"
  });
  vm.runInContext(source.slice(selectionStart, selectionEnd), context);
  return context.chooseFileInput(kind);
}

function fileInput(accept, multiple = true, label = "") {
  return {
    multiple, disabled: false,
    getAttribute: (name) => name === "accept" ? accept : name === "aria-label" ? label : null,
    closest: () => null
  };
}

test("photos never use a later sticker input", () => {
  const photo = fileInput("image/*,video/mp4,video/3gpp,video/quicktime");
  const sticker = fileInput("image/*", false);
  assert.equal(selectInput([photo, sticker], "image"), photo);
});

test("unknown or sticker-only inputs fail closed", () => {
  assert.equal(selectInput([fileInput("image/*", false)], "image"), null);
  assert.equal(selectInput([fileInput("")], "image"), null);
  assert.equal(selectInput([fileInput("image/*,video/*", true, "Create sticker")], "image"), null);
});

test("document selection does not fall back to audio or stickers", () => {
  const doc = fileInput("*");
  assert.equal(selectInput([doc, fileInput("audio/*"), fileInput("image/*")], "file"), doc);
  assert.equal(selectInput([fileInput("audio/*")], "file"), null);
});

test("ambiguous media inputs fail closed", () => {
  assert.equal(selectInput([fileInput("image/*,video/*"), fileInput("image/*,video/*")], "image"), null);
});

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
