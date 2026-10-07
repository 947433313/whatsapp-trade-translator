(function () {
  const dom = globalThis.WhatsAppTranslatorDom;
  const domScheduler = globalThis.WhatsAppTranslatorDomScheduler;
  const promptTools = globalThis.WhatsAppTranslatorPrompt;
  const runtimeErrorTools = globalThis.WhatsAppTranslatorRuntimeError;
  const spaceTrigger = globalThis.WhatsAppTranslatorSpaceTrigger;

  const BUTTON_ID = "wgtt-translate-button";
  const TRANSLATE_ALL_BUTTON_ID = "wgtt-translate-all-button";
  const CANCEL_ALL_BUTTON_ID = "wgtt-cancel-all-button";
  const SELECTION_BUTTON_ID = "wgtt-selection-translate-button";
  const STATUS_ID = "wgtt-status";
  const tripleSpaceTracker = spaceTrigger.createTripleSpaceTracker({ windowMs: 1200 });
  let isTranslating = false;
  let isCustomerTranslating = false;
  let selectedCustomerText = "";
  let selectedMessageNode = null;
  let cachedSettings = promptTools.normalizeSettings({});
  const customerTranslationCache = new Map();
  const translatingMessageNodes = new WeakSet();

  function rememberCustomerTranslation(messageNode, translation) {
    const key = dom.getMessageCacheKey(messageNode);
    if (!key || !translation) return;
    customerTranslationCache.set(key, translation);
    while (customerTranslationCache.size > 120) {
      const oldestKey = customerTranslationCache.keys().next().value;
      customerTranslationCache.delete(oldestKey);
    }
  }

  function getRememberedCustomerTranslation(messageNode) {
    const key = dom.getMessageCacheKey(messageNode);
    if (!key) return null;
    return customerTranslationCache.get(key) || null;
  }

  function forgetCustomerTranslation(messageNode) {
    const key = dom.getMessageCacheKey(messageNode);
    if (key) customerTranslationCache.delete(key);
  }

  function getEditor() {
    return dom.findDraftEditorFromRoot(document);
  }

  function getStatusNode() {
    let status = document.getElementById(STATUS_ID);
    if (!status) {
      status = document.createElement("div");
      status.id = STATUS_ID;
      status.setAttribute("aria-live", "polite");
      document.documentElement.appendChild(status);
    }
    return status;
  }

  function setStatus(message, isError) {
    const status = getStatusNode();
    status.textContent = message || "";
    status.dataset.error = isError ? "true" : "false";
    if (message) {
      window.setTimeout(() => {
        if (status.textContent === message) status.textContent = "";
      }, isError ? 6000 : 2500);
    }
  }

  function describeLastRuntimeError(fallback) {
    const message = chrome.runtime.lastError && chrome.runtime.lastError.message;
    if (runtimeErrorTools && typeof runtimeErrorTools.describeRuntimeError === "function") {
      return runtimeErrorTools.describeRuntimeError(message, fallback);
    }
    return message || fallback || "翻译失败。";
  }

  function describeCaughtError(error, fallback) {
    if (runtimeErrorTools && typeof runtimeErrorTools.describeCaughtError === "function") {
      return runtimeErrorTools.describeCaughtError(error, fallback);
    }
    const message = typeof error === "string" ? error : error && error.message;
    return describeLastRuntimeError(message || fallback || "翻译失败。");
  }

  async function getSettings() {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage({ type: "GET_SETTINGS" }, (response) => {
        if (chrome.runtime.lastError || !response || !response.ok) {
          resolve(promptTools.normalizeSettings({}));
          return;
        }
        resolve(promptTools.normalizeSettings(response.settings));
      });
    });
  }

  async function refreshSettings() {
    cachedSettings = await getSettings();
    return cachedSettings;
  }

  async function translateDraft() {
    if (isTranslating) return;
    const editor = getEditor();
    const draftText = dom.readEditorText(editor);
    if (!editor || !draftText) {
      setStatus("请先输入中文。", true);
      return;
    }

    isTranslating = true;
    updateButtonState();
    setStatus("正在翻译...", false);

    try {
      const settings = await refreshSettings();
      const contextMessages = settings.autoReadContext
        ? dom.extractVisibleMessages(document, settings.contextLimit)
        : [];

      chrome.runtime.sendMessage({
        type: "TRANSLATE_DRAFT",
        draftText,
        contextMessages,
        settings
      }, (response) => {
        isTranslating = false;
        updateButtonState();

        if (chrome.runtime.lastError) {
          setStatus(describeLastRuntimeError("翻译失败。"), true);
          return;
        }
        if (!response || !response.ok) {
          setStatus((response && response.error) || "翻译失败。", true);
          return;
        }

        dom.replaceEditorText(editor, response.translation).then((replaced) => {
          setStatus(replaced ? "已翻译。" : "翻译完成，但写入输入框失败。", !replaced);
        });
      });
    } catch (error) {
      isTranslating = false;
      updateButtonState();
      setStatus(describeCaughtError(error, "翻译失败。"), true);
    }
  }

  function sendCustomerTranslationRequest(messageText, settings, speaker = "customer") {
    const contextMessages = settings.autoReadContext
      ? dom.extractVisibleMessages(document, settings.contextLimit)
      : [];

    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage({
        type: "TRANSLATE_CUSTOMER_MESSAGE",
        messageText,
        speaker,
        contextMessages,
        settings
      }, (response) => {
        if (chrome.runtime.lastError) {
          reject(new Error(describeLastRuntimeError("翻译失败。")));
          return;
        }
        if (!response || !response.ok) {
          reject(new Error((response && response.error) || "翻译失败。"));
          return;
        }
        resolve(response.translation);
      });
    });
  }

  async function translateCustomerSelection() {
    if (isCustomerTranslating || !selectedCustomerText || !selectedMessageNode) return;

    isCustomerTranslating = true;
    updateButtonState();
    hideSelectionButton();
    setStatus("正在翻译客户消息...", false);

    try {
      const settings = await refreshSettings();
      const translation = await sendCustomerTranslationRequest(selectedCustomerText, settings);
      const inserted = dom.insertCustomerTranslation(selectedMessageNode, translation);
      if (inserted) rememberCustomerTranslation(selectedMessageNode, translation);
      dom.syncMessageTranslateButtonStates(document);
      setStatus(inserted ? "客户消息已翻译。" : "翻译完成，但插入失败。", !inserted);
    } catch (error) {
      setStatus(describeCaughtError(error, "客户消息翻译失败。"), true);
    } finally {
      isCustomerTranslating = false;
      updateButtonState();
    }
  }

  async function translateMessageNode(messageNode) {
    if (!messageNode || translatingMessageNodes.has(messageNode)) return;
    const messageText = dom.getMessageText(messageNode);
    if (!messageText) {
      setStatus("这条消息没有可翻译的文字。", true);
      return;
    }

    if (hasCustomerTranslation(messageNode)) {
      const removed = dom.removeCustomerTranslation(messageNode, customerTranslationCache);
      forgetCustomerTranslation(messageNode);
      dom.syncMessageTranslateButtonStates(document);
      setStatus(removed ? "已取消这条消息的翻译。" : "这条消息没有可取消的翻译。", !removed);
      return;
    }

    const cachedTranslation = getRememberedCustomerTranslation(messageNode);
    if (cachedTranslation) {
      const restored = dom.insertCustomerTranslation(messageNode, cachedTranslation);
      setStatus(restored ? "已显示上次翻译。" : "翻译已缓存，但插入失败。", !restored);
      return;
    }

    translatingMessageNodes.add(messageNode);
    updateButtonState();
    setStatus("正在翻译这条消息...", false);

    try {
      const settings = await refreshSettings();
      const speaker = dom.isOutgoingMessageNode(messageNode) ? "me" : "customer";
      const translation = await sendCustomerTranslationRequest(messageText, settings, speaker);
      const inserted = dom.insertCustomerTranslation(messageNode, translation);
      if (inserted) rememberCustomerTranslation(messageNode, translation);
      dom.syncMessageTranslateButtonStates(document);
      setStatus(inserted ? "这条消息已翻译。" : "翻译完成，但插入失败。", !inserted);
    } catch (error) {
      setStatus(describeCaughtError(error, "消息翻译失败。"), true);
    } finally {
      translatingMessageNodes.delete(messageNode);
      updateButtonState();
    }
  }

  function hasCustomerTranslation(messageNode) {
    if (dom && typeof dom.hasCustomerTranslation === "function") {
      return dom.hasCustomerTranslation(messageNode);
    }
    return Array.from(messageNode?.children || []).some((child) => child?.className === "wgtt-message-translation");
  }

  async function translateVisibleCustomerMessages() {
    if (isCustomerTranslating) return;
    const items = dom.getVisibleIncomingMessageItems(document, 8)
      .filter((item) => item.text && !hasCustomerTranslation(item.node));

    if (!items.length) {
      setStatus("当前可见区域没有可翻译的新消息。", true);
      return;
    }

    isCustomerTranslating = true;
    updateButtonState();

    try {
      const settings = await refreshSettings();
      let translatedCount = 0;
      for (const item of items) {
        setStatus(`正在翻译客户消息 ${translatedCount + 1}/${items.length}...`, false);
        const translation = await sendCustomerTranslationRequest(item.text, settings);
        if (dom.insertCustomerTranslation(item.node, translation)) {
          rememberCustomerTranslation(item.node, translation);
          dom.syncMessageTranslateButtonStates(document);
          translatedCount += 1;
        }
      }
      setStatus(`已翻译当前可见消息 ${translatedCount} 条。`, false);
    } catch (error) {
      setStatus(describeCaughtError(error, "全文翻译失败。"), true);
    } finally {
      isCustomerTranslating = false;
      updateButtonState();
    }
  }

  function cancelVisibleTranslations() {
    const removedCount = dom.removeVisibleCustomerTranslations(document, customerTranslationCache);
    dom.syncMessageTranslateButtonStates(document);
    setStatus(
      removedCount ? `已取消当前可见翻译 ${removedCount} 条。` : "当前没有可取消的翻译。",
      !removedCount
    );
  }

  function createButton() {
    const button = document.createElement("button");
    button.id = BUTTON_ID;
    button.type = "button";
    button.title = "翻译中文草稿为自然美式外贸英语";
    button.setAttribute("aria-label", "翻译草稿");
    button.textContent = "译";
    button.addEventListener("click", translateDraft);
    return button;
  }

  function createTranslateAllButton() {
    const button = document.createElement("button");
    button.id = TRANSLATE_ALL_BUTTON_ID;
    button.type = "button";
    button.title = "翻译当前可见客户消息为中文";
    button.setAttribute("aria-label", "全文翻译客户消息");
    button.textContent = "全文译";
    button.addEventListener("click", translateVisibleCustomerMessages);
    return button;
  }

  function createCancelAllButton() {
    const button = document.createElement("button");
    button.id = CANCEL_ALL_BUTTON_ID;
    button.type = "button";
    button.title = "取消当前可见消息下方的所有翻译";
    button.setAttribute("aria-label", "全部取消当前可见翻译");
    button.textContent = "全取消";
    button.addEventListener("click", cancelVisibleTranslations);
    return button;
  }

  function createSelectionButton() {
    const button = document.createElement("button");
    button.id = SELECTION_BUTTON_ID;
    button.type = "button";
    button.title = "把选中的客户消息翻译成中文";
    button.setAttribute("aria-label", "翻译选中客户消息");
    button.textContent = "译中";
    button.addEventListener("mousedown", (event) => event.preventDefault());
    button.addEventListener("click", translateCustomerSelection);
    document.documentElement.appendChild(button);
    return button;
  }

  function getSelectionButton() {
    return document.getElementById(SELECTION_BUTTON_ID) || createSelectionButton();
  }

  function hideSelectionButton() {
    const button = document.getElementById(SELECTION_BUTTON_ID);
    if (!button) return;
    button.dataset.visible = "false";
  }

  function removePluginControls() {
    [BUTTON_ID, TRANSLATE_ALL_BUTTON_ID, CANCEL_ALL_BUTTON_ID, SELECTION_BUTTON_ID].forEach((id) => {
      const node = document.getElementById(id);
      if (node && typeof node.remove === "function") node.remove();
    });
  }

  function updateSelectionButton() {
    const selection = window.getSelection ? window.getSelection() : null;
    const text = String(selection?.toString() || "").replace(/\s+/g, " ").trim();
    const messageNode = dom.findMessageNodeFromSelection(selection);
    const editor = getEditor();

    if (!text || !messageNode || (editor && editor.contains(selection.anchorNode))) {
      selectedCustomerText = "";
      selectedMessageNode = null;
      hideSelectionButton();
      return;
    }

    selectedCustomerText = text;
    selectedMessageNode = messageNode;

    const button = getSelectionButton();
    const range = selection.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    button.style.left = `${Math.min(window.innerWidth - 72, Math.max(12, rect.right + 8))}px`;
    button.style.top = `${Math.max(12, rect.top - 4)}px`;
    button.dataset.visible = "true";
  }

  function updateButtonState() {
    const button = document.getElementById(BUTTON_ID);
    if (button) {
      button.disabled = isTranslating;
      button.dataset.loading = isTranslating ? "true" : "false";
      button.textContent = isTranslating ? "..." : "译";
    }

    const allButton = document.getElementById(TRANSLATE_ALL_BUTTON_ID);
    if (allButton) {
      allButton.disabled = isCustomerTranslating;
      allButton.dataset.loading = isCustomerTranslating ? "true" : "false";
      allButton.textContent = isCustomerTranslating ? "..." : "全文译";
    }

    const cancelAllButton = document.getElementById(CANCEL_ALL_BUTTON_ID);
    if (cancelAllButton) {
      cancelAllButton.disabled = isCustomerTranslating;
      cancelAllButton.dataset.loading = isCustomerTranslating ? "true" : "false";
    }
  }

  function placeButton() {
    const editor = getEditor();
    if (!editor) {
      removePluginControls();
      return;
    }

    const footer = editor.closest("footer") || editor.parentElement || document.body;
    if (!footer || footer.tagName !== "FOOTER") {
      removePluginControls();
      return;
    }
    if (!document.getElementById(BUTTON_ID)) footer.appendChild(createButton());
    if (!document.getElementById(TRANSLATE_ALL_BUTTON_ID)) footer.appendChild(createTranslateAllButton());
    if (!document.getElementById(CANCEL_ALL_BUTTON_ID)) footer.appendChild(createCancelAllButton());
    dom.upsertMessageTranslateButtons(document, translateMessageNode);
    dom.restoreCustomerTranslations(document, customerTranslationCache);
    dom.syncMessageTranslateButtonStates(document);
    updateButtonState();
  }

  document.addEventListener("keydown", async (event) => {
    const editor = getEditor();
    if (!editor || !editor.contains(event.target)) {
      tripleSpaceTracker.reset();
      return;
    }

    const shouldTranslate = tripleSpaceTracker.recordKey(event);
    if (!shouldTranslate) return;

    if (!cachedSettings.enableTripleSpace) return;

    event.preventDefault();
    translateDraft();
  }, true);

  document.addEventListener("mouseup", () => {
    window.setTimeout(updateSelectionButton, 20);
  }, true);

  document.addEventListener("scroll", hideSelectionButton, true);

  if (chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== "local") return;
      if (
        changes.enableTripleSpace ||
        changes.autoReadContext ||
        changes.contextLimit ||
        changes.baseUrl ||
        changes.model ||
        changes.style ||
        changes.promptMode ||
        changes.customPrompt
      ) {
        refreshSettings();
      }
    });
  }

  chrome.runtime.onMessage.addListener((message) => {
    if (message && message.type === "RUN_TRANSLATION") {
      translateDraft();
    }
  });

  const buttonScheduler = domScheduler && typeof domScheduler.createDomChangeScheduler === "function"
    ? domScheduler.createDomChangeScheduler(placeButton, { delayMs: 120 })
    : { schedule: placeButton, flush: placeButton };
  const observer = new MutationObserver(buttonScheduler.schedule);
  observer.observe(document.body || document.documentElement, { childList: true, subtree: true });
  refreshSettings();
  buttonScheduler.flush();
})();
