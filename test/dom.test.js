const test = require("node:test");
const assert = require("node:assert/strict");

const {
  extractVisibleMessages,
  findDraftEditorFromRoot,
  findMessageNodeFromSelection,
  getVisibleIncomingMessageItems,
  getVisibleMessageItems,
  insertCustomerTranslation,
  getMessageCacheKey,
  removeCustomerTranslation,
  removeVisibleCustomerTranslations,
  readEditorText,
  restoreCustomerTranslations,
  replaceEditorText,
  syncMessageTranslateButtonStates,
  upsertMessageTranslateButtons
} = require("../src/content/dom");

function element(tagName, attrs = {}, textContent = "") {
  return {
    tagName: tagName.toUpperCase(),
    attrs,
    textContent,
    children: [],
    parentElement: null,
    style: {},
    dataset: {},
    getBoundingClientRect() {
      return this.attrs.rect || { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 };
    },
    getAttribute(name) {
      return this.attrs[name] || null;
    },
    setAttribute(name, value) {
      this.attrs[name] = String(value);
    },
    addEventListener(type, handler) {
      this.listeners = this.listeners || {};
      this.listeners[type] = handler;
    },
    matches(selector) {
      if (selector === "footer") {
        return this.tagName === "FOOTER";
      }
      if (selector.startsWith("footer ")) {
        const childSelector = selector.slice("footer ".length);
        let parent = this.parentElement;
        while (parent && parent.tagName !== "FOOTER") parent = parent.parentElement;
        return Boolean(parent) && this.matches(childSelector);
      }
      if (selector === "[contenteditable=\"true\"][aria-label][role=\"textbox\"]") {
        return this.attrs.contenteditable === "true" && this.attrs.role === "textbox" && Boolean(this.attrs["aria-label"]);
      }
      if (selector === "[contenteditable=\"true\"][aria-label]") {
        return this.attrs.contenteditable === "true" && Boolean(this.attrs["aria-label"]);
      }
      if (selector === "[contenteditable=\"true\"]") {
        return this.attrs.contenteditable === "true";
      }
      if (selector === "[contenteditable=\"true\"][role=\"textbox\"]") {
        return this.attrs.contenteditable === "true" && this.attrs.role === "textbox";
      }
      if (selector === "[data-testid=\"conversation-compose-box-input\"]") {
        return this.attrs["data-testid"] === "conversation-compose-box-input";
      }
      if (selector === ".message-out") {
        return String(this.attrs.class || "").split(/\s+/).includes("message-out");
      }
      if (selector === ".message-in") {
        return String(this.attrs.class || "").split(/\s+/).includes("message-in");
      }
      if (selector === "[data-testid=\"quoted-message\"]") {
        return this.attrs["data-testid"] === "quoted-message";
      }
      if (selector === "[data-quoted-message-id]") {
        return Boolean(this.attrs["data-quoted-message-id"]);
      }
      if (selector === "[aria-label=\"Quoted message\"]") {
        return this.attrs["aria-label"] === "Quoted message";
      }
      return false;
    },
    querySelectorAll(selector) {
      const results = [];
      const visit = (node) => {
        if (node.matches && node.matches(selector)) results.push(node);
        node.children.forEach(visit);
      };
      this.children.forEach(visit);
      return results;
    },
    closest(selector) {
      let current = this;
      while (current) {
        if (current.matches && current.matches(selector)) return current;
        current = current.parentElement;
      }
      return null;
    },
    appendChild(child) {
      child.parentElement = this;
      this.children.push(child);
      return child;
    },
    remove() {
      if (!this.parentElement) return;
      this.parentElement.children = this.parentElement.children.filter((child) => child !== this);
      this.parentElement = null;
    },
    focus() {
      this.focused = true;
    },
    dispatchEvent(event) {
      this.events = this.events || [];
      this.events.push(event.type);
      if (event.type === "paste" && this.onPaste) {
        this.onPaste(event);
      }
      return true;
    },
    contains(target) {
      if (target === this) return true;
      return this.children.some((child) => child.contains && child.contains(target));
    }
  };
}

test("findDraftEditorFromRoot chooses the footer compose textbox", () => {
  const root = element("div");
  root.appendChild(element("div", { contenteditable: "true", role: "textbox" }, "search"));
  const footer = root.appendChild(element("footer"));
  const draft = footer.appendChild(element("div", { contenteditable: "true", role: "textbox" }, "你好"));

  assert.equal(findDraftEditorFromRoot(root), draft);
});

test("findDraftEditorFromRoot ignores non-compose editable textboxes", () => {
  const root = element("div");
  root.appendChild(element("div", { contenteditable: "true", role: "textbox" }, "search"));

  assert.equal(findDraftEditorFromRoot(root), null);
});

test("readEditorText normalizes whitespace", () => {
  const editor = element("div", {}, "  你好\n\n客户  ");
  assert.equal(readEditorText(editor), "你好\n客户");
});

test("readEditorText reads native input values", () => {
  const input = element("input", {}, "");
  input.value = "  你好客户  ";

  assert.equal(readEditorText(input), "你好客户");
});

test("extractVisibleMessages returns the latest visible messages with speaker labels", () => {
  const root = element("div");
  root.appendChild(element("div", { class: "message-in", "data-pre-plain-text": "[10:01] A:" }, "Hello"));
  root.appendChild(element("div", { class: "message-out", "data-pre-plain-text": "[10:02] Me:" }, "你好"));
  root.appendChild(element("div", { "data-pre-plain-text": "[10:03] A:" }, "  "));
  root.appendChild(element("div", { class: "message-in", "data-pre-plain-text": "[10:04] A:" }, "Price?"));

  assert.deepEqual(extractVisibleMessages(root, 2), ["Me: 你好", "Customer: Price?"]);
});

test("extractVisibleMessages for a historical message excludes that message and future replies", () => {
  const root = element("main");
  root.appendChild(element("div", { class: "message-out", "data-pre-plain-text": "[11:59] Me:" }, "hello, sir"));
  const greeting = root.appendChild(element("div", { class: "message-in", "data-pre-plain-text": "[13:16] Customer:" }, "Good morning"));
  root.appendChild(element("div", { class: "message-out", "data-pre-plain-text": "[23:31] Me:" }, "How's it going with this order?"));
  root.appendChild(element("div", { class: "message-in", "data-pre-plain-text": "[00:18] Customer:" }, "How are you"));

  assert.deepEqual(extractVisibleMessages(root, 3, greeting), ["Me: hello, sir"]);
});

test("getVisibleMessageItems returns message nodes with stable text", () => {
  const root = element("main");
  const first = root.appendChild(element("div", { "data-pre-plain-text": "[10:01] Customer:" }, "Can you do 1k pcs?"));
  root.appendChild(element("div", { "data-pre-plain-text": "[10:02] Me:" }, "可以"));
  const last = root.appendChild(element("div", { "data-pre-plain-text": "[10:03] Customer:" }, "Need best offer ASAP"));

  const items = getVisibleMessageItems(root, 2);

  assert.deepEqual(items.map((item) => item.text), ["可以", "Need best offer ASAP"]);
  assert.equal(items[1].node, last);
  assert.notEqual(items[0].node, first);
});

test("getVisibleMessageItems keeps repeated short messages as separate context", () => {
  const root = element("main");
  root.appendChild(element("div", { class: "message-in", "data-pre-plain-text": "[10:01] Customer:" }, "Ok"));
  root.appendChild(element("div", { class: "message-in", "data-pre-plain-text": "[10:02] Customer:" }, "Ok"));
  root.appendChild(element("div", { class: "message-in", "data-pre-plain-text": "[10:03] Customer:" }, "RMB"));

  const items = getVisibleMessageItems(root, 10);

  assert.deepEqual(items.map((item) => item.text), ["Ok", "Ok", "RMB"]);
});

test("getVisibleIncomingMessageItems excludes my own messages from full translation", () => {
  const root = element("main");
  root.appendChild(element("div", { class: "message-in", "data-pre-plain-text": "[10:01] Customer:" }, "Can you do 1k pcs?"));
  root.appendChild(element("div", { class: "message-out", "data-pre-plain-text": "[10:02] Me:" }, "可以，稍等"));
  root.appendChild(element("div", { class: "message-in", "data-pre-plain-text": "[10:03] Customer:" }, "Need best offer ASAP"));

  const items = getVisibleIncomingMessageItems(root, 10);

  assert.deepEqual(items.map((item) => item.text), ["Can you do 1k pcs?", "Need best offer ASAP"]);
});

test("getVisibleIncomingMessageItems applies the limit after excluding my replies", () => {
  const root = element("main");
  root.appendChild(element("div", { class: "message-in", "data-pre-plain-text": "[10:01] Customer:" }, "First customer question"));
  root.appendChild(element("div", { class: "message-out", "data-pre-plain-text": "[10:02] Me:" }, "My first reply"));
  root.appendChild(element("div", { class: "message-out", "data-pre-plain-text": "[10:03] Me:" }, "My second reply"));

  assert.deepEqual(getVisibleIncomingMessageItems(root, 1).map((item) => item.text), ["First customer question"]);
});

test("getVisibleIncomingMessageItems excludes right-aligned sent messages without message-out class", () => {
  const originalWindow = global.window;
  global.window = {
    innerWidth: 1200,
    getComputedStyle() {
      return { visibility: "visible" };
    }
  };

  try {
    const root = element("main");
    root.appendChild(element("div", {
      "data-pre-plain-text": "[10:01] Customer:",
      rect: { left: 90, right: 430, top: 20, bottom: 70, width: 340, height: 50 }
    }, "How much per one"));
    root.appendChild(element("div", {
      "data-pre-plain-text": "[10:02] You:",
      rect: { left: 720, right: 1120, top: 90, bottom: 150, width: 400, height: 60 }
    }, "Do you need the price quoted in US dollars or RMB?"));

    const items = getVisibleIncomingMessageItems(root, 10);

    assert.deepEqual(items.map((item) => item.text), ["How much per one"]);
  } finally {
    global.window = originalWindow;
  }
});

test("getVisibleIncomingMessageItems excludes quoted self text from an incoming reply body", () => {
  const root = element("main");
  const message = root.appendChild(element("div", { class: "message-in", "data-pre-plain-text": "[10:03] Customer:" }, ""));
  message.appendChild(element("div", { "data-testid": "quoted-message" }, "You Do you need the price quoted in US dollars or RMB?"));
  message.appendChild(element("span", {}, "RMB"));

  const items = getVisibleIncomingMessageItems(root, 10);

  assert.deepEqual(items.map((item) => item.text), ["RMB"]);
});

test("findMessageNodeFromSelection ignores my own sent messages", () => {
  const message = element("div", { class: "message-out", "data-pre-plain-text": "[10:02] Me:" }, "");
  const textNode = message.appendChild(element("span", {}, "可以，稍等"));
  const selection = {
    rangeCount: 1,
    anchorNode: textNode,
    toString() {
      return "稍等";
    }
  };

  assert.equal(findMessageNodeFromSelection(selection), null);
});

test("getVisibleMessageItems ignores generic WhatsApp rows that are not message bubbles", () => {
  const root = element("main");
  root.appendChild(element("div", { role: "row" }, "Chat list or media row"));
  root.appendChild(element("div", { "data-pre-plain-text": "[10:03] Customer:" }, "Need best offer ASAP"));

  const items = getVisibleMessageItems(root, 10);

  assert.deepEqual(items.map((item) => item.text), ["Need best offer ASAP"]);
});

test("findMessageNodeFromSelection finds the selected message container", () => {
  const message = element("div", { "data-pre-plain-text": "[10:01] Customer:" }, "");
  const textNode = message.appendChild(element("span", {}, "Need best offer ASAP"));
  const selection = {
    rangeCount: 1,
    anchorNode: textNode,
    toString() {
      return "best offer";
    }
  };

  assert.equal(findMessageNodeFromSelection(selection), message);
});

test("findMessageNodeFromSelection ignores selected text outside real message bubbles", () => {
  const row = element("div", { role: "row" }, "");
  const textNode = row.appendChild(element("span", {}, "Not an actual message bubble"));
  const selection = {
    rangeCount: 1,
    anchorNode: textNode,
    toString() {
      return "actual message";
    }
  };

  assert.equal(findMessageNodeFromSelection(selection), null);
});

test("insertCustomerTranslation renders precise translation and customer reading under a message", () => {
  const message = element("div", { "data-pre-plain-text": "[10:01] Customer:" }, "Need best offer ASAP");

  insertCustomerTranslation(message, {
    precise: "需要最有竞争力的报价，越快越好。",
    reading: "客户在催报价，语气比较急，但不是生气。"
  });

  assert.equal(message.children.length, 1);
  assert.match(message.children[0].textContent, /精准翻译：需要最有竞争力的报价，越快越好。/);
  assert.match(message.children[0].textContent, /客户解读：客户在催报价，语气比较急，但不是生气。/);
});

test("insertCustomerTranslation marks precise and reading lines for visual hierarchy", () => {
  const doc = {
    createElement(tagName) {
      return element(tagName);
    }
  };
  const message = element("div", { "data-pre-plain-text": "[10:01] Customer:" }, "Need best offer ASAP");
  message.ownerDocument = doc;

  insertCustomerTranslation(message, {
    precise: "需要最有竞争力的报价，越快越好。",
    reading: "客户在催报价，语气比较急，但不是生气。"
  });

  const translation = message.children[0];

  assert.equal(translation.children[0].className, "wgtt-message-translation-line wgtt-message-translation-line--precise");
  assert.equal(translation.children[1].className, "wgtt-message-translation-line wgtt-message-translation-line--reading");
});

test("getMessageCacheKey stays stable after a translation is inserted", () => {
  const message = element("div", { class: "message-in", "data-pre-plain-text": "[10:01] Customer:" }, "Need best offer ASAP");
  const before = getMessageCacheKey(message);

  insertCustomerTranslation(message, {
    precise: "需要最有竞争力的报价，越快越好。",
    reading: "客户在催报价。"
  });

  assert.equal(getMessageCacheKey(message), before);
});

test("insertCustomerTranslation renders seller labels for my own messages", () => {
  const message = element("div", { class: "message-out", "data-pre-plain-text": "[10:02] Me:" }, "Please check the price list.");

  insertCustomerTranslation(message, {
    precise: "请查看价格表。",
    reading: "表达清楚，语气中性，适合外贸沟通。"
  });

  assert.equal(message.children.length, 1);
  assert.match(message.children[0].textContent, /原文译意：请查看价格表。/);
  assert.match(message.children[0].textContent, /表达检查：表达清楚，语气中性，适合外贸沟通。/);
  assert.doesNotMatch(message.children[0].textContent, /客户解读/);
});

test("removeCustomerTranslation removes an inserted message translation", () => {
  const message = element("div", { class: "message-in", "data-pre-plain-text": "[10:01] Customer:" }, "Need best offer ASAP");

  insertCustomerTranslation(message, {
    precise: "需要最有竞争力的报价，越快越好。",
    reading: "客户在催报价。"
  });

  assert.equal(removeCustomerTranslation(message), true);
  assert.equal(message.children.length, 0);
  assert.equal(removeCustomerTranslation(message), false);
});

test("message translate button switches between translate and cancel states", () => {
  const root = element("main");
  const message = root.appendChild(element("div", { class: "message-in", "data-pre-plain-text": "[10:01] Customer:" }, "Need best offer ASAP"));

  upsertMessageTranslateButtons(root, () => {});
  assert.equal(message.children[0].textContent, "中");
  assert.equal(message.children[0].dataset.state, "translate");

  insertCustomerTranslation(message, {
    precise: "需要最有竞争力的报价，越快越好。",
    reading: "客户在催报价。"
  });
  syncMessageTranslateButtonStates(root);

  assert.equal(message.children[0].textContent, "×");
  assert.equal(message.children[0].dataset.state, "cancel");
});

test("restoreCustomerTranslations skips messages cancelled in the current page", () => {
  const cache = new Map([
    [
      "[10:01] Customer:|Need best offer ASAP",
      {
        precise: "需要最有竞争力的报价，越快越好。",
        reading: "客户在催报价。"
      }
    ]
  ]);
  const root = element("main");
  const message = root.appendChild(element("div", { class: "message-in", "data-pre-plain-text": "[10:01] Customer:" }, "Need best offer ASAP"));
  removeCustomerTranslation(message, cache);

  const restored = restoreCustomerTranslations(root, cache);

  assert.equal(restored, 0);
  assert.equal(message.children.length, 0);
});

test("removeVisibleCustomerTranslations removes all visible translations and clears cache", () => {
  const cache = new Map();
  const root = element("main");
  const first = root.appendChild(element("div", { class: "message-in", "data-pre-plain-text": "[10:01] Customer:" }, "Need best offer ASAP"));
  const second = root.appendChild(element("div", { class: "message-out", "data-pre-plain-text": "[10:02] Me:" }, "Please check the price list."));
  const untouched = root.appendChild(element("div", { class: "message-in", "data-pre-plain-text": "[10:03] Customer:" }, "Ok"));

  [first, second, untouched].forEach((message) => upsertMessageTranslateButtons(root, () => {}));
  insertCustomerTranslation(first, {
    precise: "需要最有竞争力的报价。",
    reading: "客户在催报价。"
  });
  insertCustomerTranslation(second, {
    precise: "请查看价格表。",
    reading: "表达清楚。"
  });
  cache.set(getMessageCacheKey(first), { precise: "需要最有竞争力的报价。", reading: "客户在催报价。" });
  cache.set(getMessageCacheKey(second), { precise: "请查看价格表。", reading: "表达清楚。" });
  cache.set(getMessageCacheKey(untouched), { precise: "好的。", reading: "客户确认。" });

  const removed = removeVisibleCustomerTranslations(root, cache);

  assert.equal(removed, 2);
  assert.equal(first.children.some((child) => child.className === "wgtt-message-translation"), false);
  assert.equal(second.children.some((child) => child.className === "wgtt-message-translation"), false);
  assert.equal(cache.has(getMessageCacheKey(first)), false);
  assert.equal(cache.has(getMessageCacheKey(second)), false);
  assert.equal(cache.has(getMessageCacheKey(untouched)), true);
  assert.equal(first.children[0].textContent, "中");
  assert.equal(second.children[0].textContent, "中");
});

test("restoreCustomerTranslations reattaches cached visible translations after WhatsApp remounts messages", () => {
  const cache = new Map([
    [
      "[10:01] Customer:|Need best offer ASAP",
      {
        precise: "需要最有竞争力的报价，越快越好。",
        reading: "客户在催报价，语气比较急。"
      }
    ]
  ]);
  const root = element("main");
  const remounted = root.appendChild(element("div", { class: "message-in", "data-pre-plain-text": "[10:01] Customer:" }, "Need best offer ASAP"));
  root.appendChild(element("div", { class: "message-out", "data-pre-plain-text": "[10:02] Me:" }, "我马上确认"));

  const restored = restoreCustomerTranslations(root, cache);

  assert.equal(restored, 1);
  assert.equal(remounted.children.length, 1);
  assert.match(remounted.children[0].textContent, /精准翻译：需要最有竞争力的报价，越快越好。/);
});

test("restoreCustomerTranslations also reattaches cached translations for my own messages", () => {
  const cache = new Map([
    [
      "[10:02] Me:|Please check the price list.",
      {
        precise: "请查看价格表。",
        reading: "这是卖家发出的说明消息。"
      }
    ]
  ]);
  const root = element("main");
  const remounted = root.appendChild(element("div", { class: "message-out", "data-pre-plain-text": "[10:02] Me:" }, "Please check the price list."));

  const restored = restoreCustomerTranslations(root, cache);

  assert.equal(restored, 1);
  assert.equal(remounted.children.length, 1);
  assert.match(remounted.children[0].textContent, /原文译意：请查看价格表。/);
  assert.match(remounted.children[0].textContent, /表达检查：这是卖家发出的说明消息。/);
});

test("upsertMessageTranslateButtons adds persistent translate buttons to incoming and outgoing messages", () => {
  const root = element("main");
  const incoming = root.appendChild(element("div", { class: "message-in", "data-pre-plain-text": "[10:01] Customer:" }, "How much per one"));
  const outgoing = root.appendChild(element("div", { class: "message-out", "data-pre-plain-text": "[10:02] Me:" }, "Please check the price list."));

  const added = upsertMessageTranslateButtons(root, () => {});

  assert.equal(added, 2);
  assert.equal(incoming.children[0].className, "wgtt-inline-message-translate-button");
  assert.equal(outgoing.children[0].className, "wgtt-inline-message-translate-button");
  assert.equal(incoming.children[0].textContent, "中");
  assert.equal(outgoing.children[0].textContent, "中");
  assert.equal(incoming.children[0].dataset.side, "incoming");
  assert.equal(outgoing.children[0].dataset.side, "outgoing");
  assert.equal(incoming.style.position, "relative");
  assert.equal(outgoing.style.position, "relative");
});

test("message translate buttons are ignored when reading message text and cache keys", () => {
  const root = element("main");
  const message = root.appendChild(element("div", { class: "message-out", "data-pre-plain-text": "[10:02] Me:" }, "Please check the price list."));

  upsertMessageTranslateButtons(root, () => {});

  assert.deepEqual(getVisibleMessageItems(root, 10).map((item) => item.text), ["Please check the price list."]);
  assert.equal(getMessageCacheKey(message), "[10:02] Me:|Please check the price list.");
});

test("replaceEditorText replaces contenteditable text and dispatches input", async () => {
  const editor = element("div", { contenteditable: "true" }, "hello");

  assert.equal(await replaceEditorText(editor, "你好"), true);
  assert.equal(editor.textContent, "你好");
  assert.deepEqual(editor.events, ["paste", "input"]);
});

test("replaceEditorText accepts editor-owned paste replacement", async () => {
  const editor = element("div", { contenteditable: "true" }, "hello");
  editor.onPaste = (event) => {
    editor.textContent = event.clipboardData.getData("text/plain");
  };

  assert.equal(await replaceEditorText(editor, "你好"), true);
  assert.equal(editor.textContent, "你好");
  assert.deepEqual(editor.events, ["paste"]);
});

test("replaceEditorText updates native input value and dispatches input/change", async () => {
  const input = element("input", {}, "");
  input.value = "hello";

  assert.equal(await replaceEditorText(input, "你好"), true);
  assert.equal(input.value, "你好");
  assert.deepEqual(input.events, ["input", "change"]);
});
