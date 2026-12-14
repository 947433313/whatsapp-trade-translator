(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.WhatsAppTranslatorDom = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const EDITOR_SELECTORS = [
    "[data-testid=\"conversation-compose-box-input\"]",
    "footer [contenteditable=\"true\"][aria-label][role=\"textbox\"]",
    "footer [contenteditable=\"true\"][role=\"textbox\"]",
    "footer [contenteditable=\"true\"][aria-label]",
    "footer [contenteditable=\"true\"]"
  ];

  function isProbablyVisible(node) {
    if (!node) return false;
    if (typeof window === "undefined" || typeof node.getBoundingClientRect !== "function") {
      return true;
    }
    const rect = node.getBoundingClientRect();
    const style = window.getComputedStyle ? window.getComputedStyle(node) : null;
    return rect.width > 0 && rect.height > 0 && (!style || style.visibility !== "hidden");
  }

  function findDraftEditorFromRoot(root) {
    if (!root || typeof root.querySelectorAll !== "function") return null;

    for (const selector of EDITOR_SELECTORS) {
      const candidates = Array.from(root.querySelectorAll(selector)).filter(isProbablyVisible);
      const composeCandidates = candidates.filter((node) => {
        if (typeof node.closest !== "function") return selector.startsWith("footer ");
        return !!node.closest("footer");
      });
      if (composeCandidates.length) return composeCandidates[composeCandidates.length - 1];
    }

    return null;
  }

  function readEditorText(editor) {
    if (!editor) return "";
    return String(typeof editor.value === "string" ? editor.value : editor.innerText || editor.textContent || "")
      .replace(/\u00a0/g, " ")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{2,}/g, "\n")
      .trim();
  }

  function createEvent(editor, eventName, options) {
    const view = editor && editor.ownerDocument && editor.ownerDocument.defaultView;
    const EventCtor = view && view.Event ? view.Event : typeof Event !== "undefined" ? Event : null;
    if (!EventCtor) return { type: eventName, ...options };
    return new EventCtor(eventName, options);
  }

  function createInputEvent(editor, options) {
    const view = editor && editor.ownerDocument && editor.ownerDocument.defaultView;
    const InputEventCtor = view && view.InputEvent
      ? view.InputEvent
      : typeof InputEvent !== "undefined"
        ? InputEvent
        : null;
    if (!InputEventCtor) return createEvent(editor, "input", options);
    return new InputEventCtor("input", options);
  }

  function dispatchInputEvents(editor, includeChange) {
    if (!editor || typeof editor.dispatchEvent !== "function") return;
    editor.dispatchEvent(createInputEvent(editor, {
      bubbles: true,
      composed: true,
      inputType: "insertText",
      data: typeof editor.value === "string" ? editor.value : readEditorText(editor)
    }));
    if (includeChange) {
      editor.dispatchEvent(createEvent(editor, "change", { bubbles: true, composed: true }));
    }
  }

  function squashWhitespace(value) {
    return String(value || "").replace(/\s+/g, " ").trim();
  }

  function wasReplaced(editor, value, before) {
    const now = squashWhitespace(readEditorText(editor));
    const wanted = squashWhitespace(value);
    const prior = squashWhitespace(before);
    if (!wanted) return false;
    if (now === wanted) return true;
    return now.includes(wanted) && (!prior || wanted === prior || !now.includes(prior));
  }

  function setNativeValue(editor, value) {
    const view = editor && editor.ownerDocument && editor.ownerDocument.defaultView;
    const textarea = view && view.HTMLTextAreaElement && editor instanceof view.HTMLTextAreaElement;
    const input = view && view.HTMLInputElement && editor instanceof view.HTMLInputElement;
    const proto = textarea
      ? view.HTMLTextAreaElement.prototype
      : input
        ? view.HTMLInputElement.prototype
        : null;
    const setter = proto && Object.getOwnPropertyDescriptor(proto, "value")?.set;
    if (setter) setter.call(editor, value);
    else editor.value = value;
    dispatchInputEvents(editor, true);
  }

  function selectAllContent(editor) {
    if (!editor) return false;
    if (typeof editor.focus === "function") editor.focus();
    const doc = editor.ownerDocument;
    const win = doc && doc.defaultView;
    if (!doc || typeof doc.createRange !== "function" || !win || typeof win.getSelection !== "function") {
      return false;
    }
    const range = doc.createRange();
    range.selectNodeContents(editor);
    const selection = win.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    return true;
  }

  function dispatchSyntheticPaste(editor, value) {
    const view = editor && editor.ownerDocument && editor.ownerDocument.defaultView;
    const DataTransferCtor = view && view.DataTransfer ? view.DataTransfer : typeof DataTransfer !== "undefined" ? DataTransfer : null;
    const ClipboardEventCtor = view && view.ClipboardEvent
      ? view.ClipboardEvent
      : typeof ClipboardEvent !== "undefined"
        ? ClipboardEvent
        : null;

    const clipboardData = DataTransferCtor
      ? new DataTransferCtor()
      : {
          data: {},
          setData(type, text) {
            this.data[type] = text;
          },
          getData(type) {
            return this.data[type] || "";
          }
        };
    clipboardData.setData("text/plain", value);

    const event = ClipboardEventCtor
      ? new ClipboardEventCtor("paste", { clipboardData, bubbles: true, cancelable: true, composed: true })
      : { type: "paste", clipboardData, bubbles: true, cancelable: true, composed: true };
    return editor.dispatchEvent(event);
  }

  async function replaceContentEditableText(editor, value) {
    const before = readEditorText(editor);
    if (squashWhitespace(before) === squashWhitespace(value)) return true;

    try {
      selectAllContent(editor);
      // 等编辑器记下选区，否则粘贴会接在原文后面或被忽略
      await new Promise((resolve) => setTimeout(resolve, 30));
      dispatchSyntheticPaste(editor, value);
      if (wasReplaced(editor, value, before)) return true;
      await new Promise((resolve) => setTimeout(resolve, 30));
      if (wasReplaced(editor, value, before)) return true;
    } catch {
      // Try the next strategy.
    }

    try {
      selectAllContent(editor);
      const doc = editor.ownerDocument;
      if (doc && typeof doc.execCommand === "function" && doc.execCommand("insertText", false, value)) {
        if (wasReplaced(editor, value, before)) return true;
      }
    } catch {
      // Try the final DOM fallback.
    }

    // WhatsApp 的富文本编辑器不接受直接改内容，硬改会把输入框弄坏
    if (editor.getAttribute?.("data-lexical-editor") === "true") return false;

    if (editor.ownerDocument && typeof editor.ownerDocument.createTextNode === "function") {
      while (editor.firstChild && typeof editor.removeChild === "function") {
        editor.removeChild(editor.firstChild);
      }
      if (typeof editor.appendChild === "function") {
        editor.appendChild(editor.ownerDocument.createTextNode(value));
      } else {
        editor.textContent = value;
      }
    } else {
      editor.textContent = value;
      if ("innerText" in editor) editor.innerText = value;
    }
    dispatchInputEvents(editor, false);
    return wasReplaced(editor, value, before);
  }

  async function replaceEditorText(editor, value) {
    if (!editor) return false;
    if (typeof editor.value === "string") {
      if (editor.value !== value) setNativeValue(editor, value);
      return true;
    }
    return replaceContentEditableText(editor, value);
  }

  function collectByAttribute(root, attributeName) {
    const collected = [];
    const visit = (node) => {
      if (!node) return;
      if (typeof node.getAttribute === "function" && node.getAttribute(attributeName) !== null) {
        collected.push(node);
      }
      Array.from(node.children || []).forEach(visit);
    };
    visit(root);
    return collected;
  }

  function isTranslationNode(node) {
    if (!node) return false;
    if (node.className === "wgtt-message-translation") return true;
    return typeof node.matches === "function" && node.matches(".wgtt-message-translation");
  }

  function isMessageTranslateButton(node) {
    if (!node) return false;
    if (node.className === "wgtt-inline-message-translate-button") return true;
    return typeof node.matches === "function" && node.matches(".wgtt-inline-message-translate-button");
  }

  function safelyMatches(node, selector) {
    try {
      return typeof node?.matches === "function" && node.matches(selector);
    } catch {
      return false;
    }
  }

  function isQuotedReplyNode(node) {
    if (!node || typeof node.matches !== "function") return false;
    const selectors = [
      "[data-testid=\"quoted-message\"]",
      "[data-quoted-message-id]",
      "[aria-label=\"Quoted message\"]",
      "[aria-label*=\"Quoted\"]",
      "[aria-label*=\"引用\"]",
      "blockquote",
      ".quoted-message",
      ".quoted-mention"
    ];
    return selectors.some((selector) => safelyMatches(node, selector));
  }

  function collectTextWithoutTranslations(node) {
    if (!node || isTranslationNode(node) || isMessageTranslateButton(node) || isQuotedReplyNode(node)) return "";
    if (node.nodeType === 3) return node.nodeValue || "";

    const childNodes = Array.from(node.childNodes || []);
    if (childNodes.length) {
      return childNodes.map(collectTextWithoutTranslations).join(" ");
    }

    const childElements = Array.from(node.children || []);
    const childText = childElements.map(collectTextWithoutTranslations).join(" ");
    return `${node.textContent || node.innerText || ""} ${childText}`;
  }

  function normalizeMessageText(node) {
    return String(collectTextWithoutTranslations(node))
      .replace(/\s+/g, " ")
      .trim();
  }

  function hasClosestMatch(node, selector) {
    if (!node) return false;
    if (typeof node.closest === "function") return Boolean(node.closest(selector));
    let current = node;
    while (current) {
      if (typeof current.matches === "function" && current.matches(selector)) return true;
      current = current.parentElement || current.parentNode || null;
    }
    return false;
  }

  function getViewportWidth(node) {
    const view = node?.ownerDocument?.defaultView || (typeof window !== "undefined" ? window : null);
    const doc = node?.ownerDocument || (typeof document !== "undefined" ? document : null);
    return Number(
      view?.innerWidth ||
      doc?.documentElement?.clientWidth ||
      doc?.body?.clientWidth ||
      0
    );
  }

  function getStableMessageRect(node) {
    let current = node;
    let depth = 0;
    while (current && depth < 4) {
      if (typeof current.getBoundingClientRect === "function") {
        const rect = current.getBoundingClientRect();
        if (rect && rect.width > 0 && rect.height > 0) return rect;
      }
      current = current.parentElement || current.parentNode || null;
      depth += 1;
    }
    return null;
  }

  function isRightAlignedMessageNode(node) {
    const viewportWidth = getViewportWidth(node);
    const rect = getStableMessageRect(node);
    if (!viewportWidth || !rect) return false;
    return rect.left >= viewportWidth * 0.35 && rect.right >= viewportWidth * 0.82;
  }

  function hasOutgoingMessageMetadata(node) {
    const metadata = typeof node?.getAttribute === "function"
      ? String(node.getAttribute("data-pre-plain-text") || "")
      : "";
    return /\]\s*(me|you)\s*:/i.test(metadata);
  }

  function isOutgoingMessageNode(node) {
    if (hasClosestMatch(node, ".message-out")) return true;
    if (hasClosestMatch(node, ".message-in")) return false;
    if (hasOutgoingMessageMetadata(node)) return true;
    return isRightAlignedMessageNode(node);
  }

  function getMessageSpeakerLabel(node) {
    return isOutgoingMessageNode(node) ? "Me" : "Customer";
  }

  // WhatsApp 的列表行也带 data-pre-plain-text（值是项目符号）；真正的消息以 [时间, 日期] 开头且不嵌在别的消息里
  function isMessageRoot(node) {
    const metadata = node.getAttribute?.("data-pre-plain-text");
    if (metadata != null && !/^\s*\[[^\]]*\d[^\]]*\]/.test(metadata)) return false;
    for (let parent = node.parentElement; parent; parent = parent.parentElement) {
      if (parent.getAttribute?.("data-pre-plain-text") != null) return false;
    }
    return true;
  }

  function uniqueMessageNodes(root) {
    if (!root || typeof root.querySelectorAll !== "function") return [];
    const selectors = [
      "[data-pre-plain-text]"
    ];
    const seen = new Set();
    const nodes = [];

    selectors.forEach((selector) => {
      let found = Array.from(root.querySelectorAll(selector));
      if (selector === "[data-pre-plain-text]" && found.length === 0) {
        found = collectByAttribute(root, "data-pre-plain-text");
      }
      found.forEach((node) => {
        if (!node || seen.has(node) || !isMessageRoot(node)) return;
        const text = normalizeMessageText(node);
        if (!text || text.length > 1200) return;
        seen.add(node);
        nodes.push(node);
      });
    });

    return nodes;
  }

  function getVisibleMessageItems(root, limit) {
    const capped = Math.min(50, Math.max(0, Number.parseInt(limit, 10) || 0));
    const nodes = uniqueMessageNodes(root);
    const items = [];

    nodes.forEach((node) => {
      const text = normalizeMessageText(node);
      if (!text) return;
      items.push({ node, text });
    });

    return capped ? items.slice(-capped) : items;
  }

  function getVisibleIncomingMessageItems(root, limit) {
    const capped = Math.min(50, Math.max(0, Number.parseInt(limit, 10) || 0));
    const incoming = getVisibleMessageItems(root, 0).filter((item) => !isOutgoingMessageNode(item.node));
    return capped ? incoming.slice(-capped) : incoming;
  }

  function getMessageCacheKey(messageNode) {
    if (!messageNode || typeof messageNode.getAttribute !== "function") return "";
    const metadata = messageNode.getAttribute("data-pre-plain-text") || "";
    const text = normalizeMessageText(messageNode);
    if (!metadata || !text) return "";
    return `${metadata}|${text}`;
  }

  function readCachedTranslation(cache, key) {
    if (!cache || !key) return null;
    if (typeof cache.get === "function") return cache.get(key) || null;
    return cache[key] || null;
  }

  function extractVisibleMessages(root, limit, beforeMessageNode) {
    const capped = Math.min(10, Math.max(0, Number.parseInt(limit, 10) || 0));
    if (!root || capped === 0 || typeof root.querySelectorAll !== "function") return [];

    const items = getVisibleMessageItems(root, 0);
    const end = beforeMessageNode ? items.findIndex((item) => item.node === beforeMessageNode) : items.length;
    if (end < 0) return [];
    return items.slice(0, end).slice(-capped).map((item) => {
      return `${getMessageSpeakerLabel(item.node)}: ${item.text}`;
    });
  }

  function findMessageNodeFromSelection(selection) {
    if (!selection || selection.rangeCount === 0 || !String(selection.toString() || "").trim()) return null;
    let node = selection.anchorNode || null;
    if (node && node.nodeType === 3) node = node.parentElement || node.parentNode;
    while (node) {
      const getAttr = typeof node.getAttribute === "function" ? node.getAttribute.bind(node) : null;
      if (
        getAttr &&
        getAttr("data-pre-plain-text") !== null &&
        isMessageRoot(node)
      ) {
        if (isOutgoingMessageNode(node)) return null;
        return node;
      }
      node = node.parentElement || node.parentNode || null;
    }
    return null;
  }

  function createTranslationNode(doc, precise, reading, labels) {
    const preciseLabel = labels?.precise || "精准翻译";
    const readingLabel = labels?.reading || "客户解读";
    const missingPrecise = labels?.missingPrecise || `未返回${preciseLabel}。`;
    const missingReading = labels?.missingReading || `未返回${readingLabel}。`;

    if (doc && typeof doc.createElement === "function") {
      const wrapper = doc.createElement("div");
      wrapper.className = "wgtt-message-translation";

      const preciseNode = doc.createElement("div");
      preciseNode.className = "wgtt-message-translation-line wgtt-message-translation-line--precise";
      preciseNode.textContent = `${preciseLabel}：${precise || missingPrecise}`;
      wrapper.appendChild(preciseNode);

      const readingNode = doc.createElement("div");
      readingNode.className = "wgtt-message-translation-line wgtt-message-translation-line--reading";
      readingNode.textContent = `${readingLabel}：${reading || missingReading}`;
      wrapper.appendChild(readingNode);

      return wrapper;
    }

    return {
      className: "wgtt-message-translation",
      textContent: `${preciseLabel}：${precise || missingPrecise}\n${readingLabel}：${reading || missingReading}`,
      children: [],
      parentElement: null,
      matches(selector) {
        return selector === ".wgtt-message-translation";
      },
      remove() {
        if (!this.parentElement) return;
        this.parentElement.children = this.parentElement.children.filter((child) => child !== this);
      },
      contains(target) {
        return target === this;
      }
    };
  }

  function removeExistingCustomerTranslation(messageNode) {
    let removed = 0;
    const children = Array.from(messageNode?.children || []);
    children.forEach((child) => {
      if (
        child?.className === "wgtt-message-translation" ||
        (typeof child?.matches === "function" && child.matches(".wgtt-message-translation"))
      ) {
        if (typeof child.remove === "function") child.remove();
        else if (messageNode.children) {
          messageNode.children = messageNode.children.filter((candidate) => candidate !== child);
        }
        removed += 1;
      }
    });
    return removed;
  }

  function removeCustomerTranslation(messageNode, cache) {
    const key = getMessageCacheKey(messageNode);
    const removed = removeExistingCustomerTranslation(messageNode) > 0;
    if (cache && key) {
      if (typeof cache.delete === "function") cache.delete(key);
      else if (Object.prototype.hasOwnProperty.call(cache, key)) delete cache[key];
    }
    syncMessageTranslateButtonState(messageNode);
    return removed;
  }

  function removeVisibleCustomerTranslations(root, cache) {
    let removedCount = 0;
    getVisibleMessageItems(root, 0).forEach((item) => {
      if (!hasCustomerTranslation(item.node)) return;
      if (removeCustomerTranslation(item.node, cache)) removedCount += 1;
    });
    return removedCount;
  }

  function insertCustomerTranslation(messageNode, translation) {
    if (!messageNode || typeof messageNode.appendChild !== "function") return false;
    removeExistingCustomerTranslation(messageNode);
    const doc = messageNode.ownerDocument || (typeof document !== "undefined" ? document : null);
    const labels = isOutgoingMessageNode(messageNode)
      ? {
          precise: "原文译意",
          reading: "表达检查",
          missingPrecise: "未返回原文译意。",
          missingReading: "未返回表达检查。"
        }
      : null;
    const node = createTranslationNode(doc, translation?.precise, translation?.reading, labels);
    messageNode.appendChild(node);
    syncMessageTranslateButtonState(messageNode);
    return true;
  }

  function hasCustomerTranslation(messageNode) {
    return Array.from(messageNode?.children || []).some(isTranslationNode);
  }

  function setMessageTranslateButtonState(button, isTranslated) {
    if (!button) return;
    const state = isTranslated ? "cancel" : "translate";
    const label = isTranslated ? "取消这条消息的翻译" : "翻译这条消息为中文";
    button.textContent = isTranslated ? "×" : "中";
    if (button.dataset) button.dataset.state = state;
    else if (typeof button.setAttribute === "function") button.setAttribute("data-state", state);
    if (typeof button.setAttribute === "function") {
      button.setAttribute("aria-label", label);
      button.setAttribute("title", label);
    } else if (button.attrs) {
      button.attrs["aria-label"] = label;
      button.attrs.title = label;
    }
  }

  function createFallbackMessageTranslateButton(onClick, messageNode) {
    return {
      tagName: "BUTTON",
      className: "wgtt-inline-message-translate-button",
      textContent: "中",
      children: [],
      parentElement: null,
      dataset: {},
      attrs: {
        type: "button",
        "aria-label": "翻译这条消息为中文",
        title: "翻译这条消息为中文"
      },
      matches(selector) {
        return selector === ".wgtt-inline-message-translate-button";
      },
      addEventListener(type, handler) {
        this.listeners = this.listeners || {};
        this.listeners[type] = handler;
      },
      remove() {
        if (!this.parentElement) return;
        this.parentElement.children = this.parentElement.children.filter((child) => child !== this);
      }
    };
  }

  function createMessageTranslateButton(doc, onClick, messageNode) {
    const button = doc && typeof doc.createElement === "function"
      ? doc.createElement("button")
      : createFallbackMessageTranslateButton(onClick, messageNode);
    button.className = "wgtt-inline-message-translate-button";
    button.type = "button";
    setMessageTranslateButtonState(button, hasCustomerTranslation(messageNode));
    if (typeof button.addEventListener === "function") {
      button.addEventListener("click", (event) => {
        if (event && typeof event.preventDefault === "function") event.preventDefault();
        if (event && typeof event.stopPropagation === "function") event.stopPropagation();
        onClick(messageNode);
      });
    }
    return button;
  }

  function markMessageButtonPosition(messageNode, button) {
    const side = isOutgoingMessageNode(messageNode) ? "outgoing" : "incoming";
    if (button?.dataset) button.dataset.side = side;
    else if (typeof button?.setAttribute === "function") button.setAttribute("data-side", side);

    if (!messageNode || !messageNode.style) return;
    const currentPosition = String(messageNode.style.position || "").trim();
    if (!currentPosition || currentPosition === "static") {
      messageNode.style.position = "relative";
    }
    if (!messageNode.style.overflow) messageNode.style.overflow = "visible";
  }

  function hasMessageTranslateButton(messageNode) {
    return Array.from(messageNode?.children || []).some(isMessageTranslateButton);
  }

  function syncMessageTranslateButtonState(messageNode) {
    const button = Array.from(messageNode?.children || []).find(isMessageTranslateButton);
    if (!button) return false;
    setMessageTranslateButtonState(button, hasCustomerTranslation(messageNode));
    return true;
  }

  function syncMessageTranslateButtonStates(root) {
    let synced = 0;
    getVisibleMessageItems(root, 0).forEach((item) => {
      if (syncMessageTranslateButtonState(item.node)) synced += 1;
    });
    return synced;
  }

  function upsertMessageTranslateButtons(root, onClick) {
    if (typeof onClick !== "function") return 0;
    let added = 0;
    getVisibleMessageItems(root, 0).forEach((item) => {
      if (!item.node) return;
      if (hasMessageTranslateButton(item.node)) {
        syncMessageTranslateButtonState(item.node);
        return;
      }
      const doc = item.node.ownerDocument || (typeof document !== "undefined" ? document : null);
      const button = createMessageTranslateButton(doc, onClick, item.node);
      markMessageButtonPosition(item.node, button);
      item.node.appendChild(button);
      added += 1;
    });
    return added;
  }

  function restoreCustomerTranslations(root, cache) {
    let restored = 0;
    getVisibleMessageItems(root, 0).forEach((item) => {
      if (Array.from(item.node?.children || []).some(isTranslationNode)) return;
      const key = getMessageCacheKey(item.node);
      const translation = readCachedTranslation(cache, key);
      if (translation && insertCustomerTranslation(item.node, translation)) restored += 1;
    });
    return restored;
  }

  return {
    extractVisibleMessages,
    findMessageNodeFromSelection,
    findDraftEditorFromRoot,
    getMessageCacheKey,
    getVisibleIncomingMessageItems,
    getVisibleMessageItems,
    getMessageText: normalizeMessageText,
    hasCustomerTranslation,
    isOutgoingMessageNode,
    insertCustomerTranslation,
    readEditorText,
    removeCustomerTranslation,
    removeVisibleCustomerTranslations,
    restoreCustomerTranslations,
    replaceEditorText,
    syncMessageTranslateButtonStates,
    upsertMessageTranslateButtons
  };
});
