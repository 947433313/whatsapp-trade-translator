(function () {
  const dom = globalThis.WhatsAppTranslatorDom;
  const domScheduler = globalThis.WhatsAppTranslatorDomScheduler;
  const promptTools = globalThis.WhatsAppTranslatorPrompt;
  const runtimeErrorTools = globalThis.WhatsAppTranslatorRuntimeError;
  const spaceTrigger = globalThis.WhatsAppTranslatorSpaceTrigger;
  const materialTools = globalThis.WhatsAppTranslatorMaterials;

  const BUTTON_ID = "wgtt-translate-button";
  const TRANSLATE_ALL_BUTTON_ID = "wgtt-translate-all-button";
  const CANCEL_ALL_BUTTON_ID = "wgtt-cancel-all-button";
  const SELECTION_BUTTON_ID = "wgtt-selection-translate-button";
  const ACTION_BAR_ID = "wgtt-action-bar";
  const MATERIAL_DOCK_ID = "wgtt-material-dock";
  const MATERIAL_STORAGE_KEY = "materialLibrary";
  const STATUS_ID = "wgtt-status";
  const REVIEW_ID = "wgtt-draft-review";
  const tripleSpaceTracker = spaceTrigger.createTripleSpaceTracker({ windowMs: 1200 });
  let isTranslating = false;
  let isCustomerTranslating = false;
  let selectedCustomerText = "";
  let selectedMessageNode = null;
  let cachedSettings = promptTools.normalizeSettings({});
  let materialLibrary = materialTools.normalizeMaterialLibrary({});
  let phraseCategory = "";
  let materialCloseTimer = 0;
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
    }
    const actionBar = document.getElementById(ACTION_BAR_ID);
    const parent = actionBar || document.documentElement;
    if (status.parentElement !== parent) parent.insertBefore(status, parent.firstChild);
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

  async function loadMaterialLibrary() {
    const data = await chrome.storage.local.get([MATERIAL_STORAGE_KEY]);
    materialLibrary = materialTools.normalizeMaterialLibrary(data[MATERIAL_STORAGE_KEY]);
    return materialLibrary;
  }

  async function saveMaterialLibrary(library) {
    materialLibrary = materialTools.normalizeMaterialLibrary(library);
    await chrome.storage.local.set({ [MATERIAL_STORAGE_KEY]: materialLibrary });
    return materialLibrary;
  }

  function setMaterialPanelTab(tab) {
    materialLibrary = materialTools.normalizeMaterialLibrary({ ...materialLibrary, lastTab: tab });
    chrome.storage.local.set({ [MATERIAL_STORAGE_KEY]: materialLibrary });
    renderMaterialPanel();
  }

  async function rememberMaterialUse(type, id) {
    await saveMaterialLibrary(materialTools.registerMaterialUse(materialLibrary, type, id));
    renderMaterialPanel();
  }

  // 译文先给用户核对：下面附回译，点「使用」才写进输入框
  function showDraftReview({ english, meaning, settings, accept, retry }) {
    const footer = getEditor()?.closest("footer");
    if (!footer) return;
    document.getElementById(REVIEW_ID)?.remove();
    const box = document.createElement("div");
    box.id = REVIEW_ID;
    const line = (label, text) => {
      const row = document.createElement("p");
      const tag = document.createElement("b");
      tag.textContent = label;
      const body = document.createElement("span");
      body.textContent = text;
      row.append(tag, body);
      box.appendChild(row);
      return body;
    };
    line("英文", english);
    const back = line("回译", "正在回译…");
    const buttons = document.createElement("div");
    [["使用", accept], ["重新翻", retry], ["取消", () => setStatus("已保留中文草稿。", false)]].forEach(([label, action]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      // 按按钮时不让输入框失去焦点，否则 WhatsApp 可能不认后面的写入
      button.addEventListener("mousedown", (event) => event.preventDefault());
      button.addEventListener("click", () => {
        box.remove();
        action();
      });
      buttons.appendChild(button);
    });
    box.appendChild(buttons);
    footer.appendChild(box);
    fillMeaning(back, english, settings, meaning);
  }

  // 中文含义随译文一起返回；AI 没给时才单独再请求一次
  function fillMeaning(node, english, settings, known) {
    if (known) {
      node.textContent = known;
      return;
    }
    sendCustomerTranslationRequest(english, settings, "me")
      .then((result) => { node.textContent = result?.precise || "没有返回中文"; })
      .catch((error) => { node.textContent = `获取中文失败：${error.message}`; });
  }

  // 译文已写进输入框，在上方附中文含义；不挡发送
  function showDraftMeaning(english, settings, known, restore) {
    const footer = getEditor()?.closest("footer");
    if (!footer) return;
    document.getElementById(REVIEW_ID)?.remove();
    const box = document.createElement("div");
    box.id = REVIEW_ID;
    box.dataset.english = english;
    const row = document.createElement("p");
    const tag = document.createElement("b");
    tag.textContent = "中文";
    const meaning = document.createElement("span");
    meaning.textContent = "正在翻回中文…";
    const close = document.createElement("button");
    close.type = "button";
    close.textContent = "×";
    close.setAttribute("aria-label", "关闭中文含义");
    close.addEventListener("click", () => box.remove());
    const undo = textButton("wgtt-restore-button", "改回中文", () => {
      box.remove();
      restore();
    });
    row.append(tag, meaning, undo, close);
    box.appendChild(row);
    footer.appendChild(box);
    fillMeaning(meaning, english, settings, known);
  }

  // 发出去了或改过内容，旧的中文含义就收掉
  function dropStaleMeaning() {
    const box = document.getElementById(REVIEW_ID);
    if (!box?.dataset.english) return;
    const squash = (text) => String(text || "").replace(/\s+/g, " ").trim();
    const editor = getEditor();
    if (!editor || squash(dom.readEditorText(editor)) !== squash(box.dataset.english)) box.remove();
  }

  async function translateDraft() {
    if (isTranslating) return;
    const editor = getEditor();
    const draftText = dom.readEditorText(editor);
    if (!editor || !draftText) {
      setStatus("请先输入中文。", true);
      return;
    }
    if (!/[\u3400-\u9fff]/.test(draftText)) {
      setStatus("输入框里没有中文，不用翻译。", true);
      return;
    }
    const readRawDraft = () => String(typeof editor.value === "string"
      ? editor.value
      : editor.innerText || editor.textContent || "");
    const originalDraft = readRawDraft();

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

        if (getEditor() !== editor || readRawDraft() !== originalDraft) {
          setStatus("草稿或聊天已变化，已保留当前内容；需要时请重新翻译。", true);
          return;
        }

        const copyInstead = (reason) => navigator.clipboard.writeText(response.translation)
          .then(() => setStatus(`${reason}英文已复制，请在输入框全选后按 ⌘V。`, true))
          .catch(() => setStatus(reason, true));
        const write = () => {
          if (getEditor() !== editor || readRawDraft() !== originalDraft) {
            setStatus("草稿或聊天已变化，已保留当前内容；需要时请重新翻译。", true);
            return Promise.resolve();
          }
          return dom.replaceEditorText(editor, response.translation).then((replaced) => {
            if (!replaced) return copyInstead("翻译完成，但写入输入框失败。");
            setStatus("已翻译。", false);
            return true;
          }).catch((error) => copyInstead(describeCaughtError(error, "翻译完成，但写入输入框失败。")));
        };
        if (!settings.reviewBeforeSend) {
          write().then((written) => {
            if (written) showDraftMeaning(response.translation, settings, response.meaning, () => dom.replaceEditorText(editor, draftText));
          });
          return;
        }
        setStatus("请核对后点「使用」。", false);
        showDraftReview({ english: response.translation, meaning: response.meaning, settings, accept: write, retry: translateDraft });
      });
    } catch (error) {
      isTranslating = false;
      updateButtonState();
      setStatus(describeCaughtError(error, "翻译失败。"), true);
    }
  }

  function sendCustomerTranslationRequest(messageText, settings, speaker = "customer", messageNode = null) {
    const contextMessages = settings.autoReadContext
      ? dom.extractVisibleMessages(document, settings.contextLimit, messageNode)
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
      const translation = await sendCustomerTranslationRequest(selectedCustomerText, settings, "customer", selectedMessageNode);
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
      const translation = await sendCustomerTranslationRequest(messageText, settings, speaker, messageNode);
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

  const autoAttempted = new Set();
  let autoRunning = false;

  // 开关打开时给最近几条客户消息自动出中文；每条只试一次，取消后不再自动翻
  async function autoTranslateIncoming() {
    if (!cachedSettings.autoTranslateIncoming || autoRunning) return;
    autoRunning = true;
    try {
      for (const item of dom.getVisibleIncomingMessageItems(document, 3)) {
        const key = dom.getMessageCacheKey(item.node);
        if (!key || autoAttempted.has(key) || !item.text || /[\u3400-\u9fff]/.test(item.text) || hasCustomerTranslation(item.node)) continue;
        autoAttempted.add(key);
        try {
          const translation = await sendCustomerTranslationRequest(item.text, cachedSettings, "customer", item.node);
          if (dom.insertCustomerTranslation(item.node, translation)) {
            rememberCustomerTranslation(item.node, translation);
            dom.syncMessageTranslateButtonStates(document);
          }
        } catch (error) {
          setStatus(`自动翻译失败：${error.message}`, true);
        }
      }
    } finally {
      autoRunning = false;
    }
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
      let done = 0;
      let failure = "";
      for (const item of items) {
        setStatus(`正在翻译客户消息 ${++done}/${items.length}...`, false);
        try {
          const translation = await sendCustomerTranslationRequest(item.text, settings, "customer", item.node);
          if (dom.insertCustomerTranslation(item.node, translation)) {
            rememberCustomerTranslation(item.node, translation);
            dom.syncMessageTranslateButtonStates(document);
            translatedCount += 1;
          }
        } catch (error) {
          failure = error.message;
        }
      }
      const failed = items.length - translatedCount;
      setStatus(failed ? `已翻译 ${translatedCount} 条，${failed} 条失败。${failure}` : `已翻译当前可见消息 ${translatedCount} 条。`, Boolean(failed));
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
    const button = buildTranslateButton();
    button.addEventListener("mousedown", (event) => event.preventDefault());
    return button;
  }

  function buildTranslateButton() {
    const button = document.createElement("button");
    button.id = BUTTON_ID;
    button.type = "button";
    button.title = "翻译中文草稿为自然美式外贸英语";
    button.setAttribute("aria-label", "翻译草稿");
    button.textContent = "译成英文";
    button.addEventListener("click", translateDraft);
    return button;
  }

  function createTranslateAllButton() {
    const button = document.createElement("button");
    button.id = TRANSLATE_ALL_BUTTON_ID;
    button.type = "button";
    button.title = "翻译当前可见客户消息为中文";
    button.setAttribute("aria-label", "全文翻译客户消息");
    button.textContent = "翻译可见消息";
    button.addEventListener("click", translateVisibleCustomerMessages);
    return button;
  }

  function createCancelAllButton() {
    const button = document.createElement("button");
    button.id = CANCEL_ALL_BUTTON_ID;
    button.type = "button";
    button.title = "取消当前可见消息下方的所有翻译";
    button.setAttribute("aria-label", "全部取消当前可见翻译");
    button.textContent = "取消全部译文";
    button.addEventListener("click", cancelVisibleTranslations);
    return button;
  }

  function createActionBar() {
    const bar = document.createElement("div");
    bar.id = ACTION_BAR_ID;
    bar.className = "wgtt-material-actions";
    bar.setAttribute("aria-label", "WhatsApp 外贸翻译工具条");
    return bar;
  }

  function textButton(id, label, onClick) {
    const button = document.createElement("button");
    button.id = id;
    button.type = "button";
    button.textContent = label;
    button.addEventListener("mousedown", (event) => event.preventDefault());
    button.addEventListener("click", onClick);
    return button;
  }

  // 工具栏：译成英文 · 产品库 · 话术素材 · ⋯
  function buildToolbar(bar, dock) {
    if (document.getElementById("wgtt-more-button")) return;
    const trigger = dock.querySelector(".wgtt-material-trigger");
    trigger.textContent = "话术";
    const send = (type) => {
      try {
        chrome.runtime.sendMessage({ type });
      } catch (error) {
        setStatus("扩展刚更新过，请刷新 WhatsApp 页面。", true);
      }
    };
    const menu = document.createElement("div");
    menu.className = "wgtt-more-menu";
    menu.append(createTranslateAllButton(), createCancelAllButton(), textButton("wgtt-options-button", "设置", () => send("OPEN_OPTIONS")));
    menu.addEventListener("click", () => { bar.dataset.more = "false"; });
    const more = textButton("wgtt-more-button", "⋯", () => { bar.dataset.more = bar.dataset.more === "true" ? "false" : "true"; });
    more.title = "更多";
    bar.append(createButton(), textButton("wgtt-product-button", "产品库", () => send("OPEN_PRODUCT_PANEL")), trigger, more, menu);
  }

  function getActionBar(parent) {
    let bar = document.getElementById(ACTION_BAR_ID);
    if (!bar) bar = createActionBar();
    if (bar.parentElement !== parent) parent.appendChild(bar);
    getStatusNode();
    return bar;
  }

  function createIcon() {
    const span = document.createElement("span");
    span.className = "wgtt-material-icon";
    span.setAttribute("aria-hidden", "true");
    return span;
  }

  function clearMaterialCloseTimer() {
    if (!materialCloseTimer) return;
    window.clearTimeout(materialCloseTimer);
    materialCloseTimer = 0;
  }

  function scheduleMaterialPanelClose() {
    clearMaterialCloseTimer();
    materialCloseTimer = window.setTimeout(() => {
      const dock = document.getElementById(MATERIAL_DOCK_ID);
      // 正在填新话术时，鼠标移开不关闭
      if (dock && !dock.querySelector(".wgtt-phrase-form")) dock.dataset.open = "false";
    }, 700);
  }

  function openMaterialPanel() {
    const dock = getMaterialDock();
    clearMaterialCloseTimer();
    dock.dataset.open = "true";
    renderMaterialPanel();
  }

  function getMaterialCollections() {
    return {
      phrases: materialTools.sortMaterialItems(materialLibrary.phrases),
      images: materialTools.sortMaterialItems(materialLibrary.imageGroups),
      files: materialTools.sortMaterialItems(materialLibrary.fileGroups)
    };
  }

  function createMaterialTabs(activeTab) {
    const tabs = document.createElement("div");
    tabs.className = "wgtt-material-tabs";
    [
      ["phrases", "话术"],
      ["images", "图片"],
      ["files", "文件"]
    ].forEach(([tab, label]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "wgtt-material-tab";
      button.dataset.active = activeTab === tab ? "true" : "false";
      button.textContent = label;
      button.addEventListener("click", () => setMaterialPanelTab(tab));
      tabs.appendChild(button);
    });
    return tabs;
  }

  function filterItems(items, keyword) {
    if (!keyword) return items;
    const normalized = keyword.toLowerCase();
    return items.filter((item) => {
      return [item.title, item.category, item.note, item.body]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(normalized));
    });
  }

  function appendTextToEditor(text) {
    const editor = getEditor();
    if (!editor) {
      setStatus("没有找到 WhatsApp 输入框。", true);
      return;
    }
    const current = dom.readEditorText(editor);
    const next = current ? `${current}\n${text}` : text;
    return dom.replaceEditorText(editor, next).then((replaced) => {
      setStatus(replaced ? "已插入，发送前请确认。" : "话术插入失败。", !replaced);
      if (replaced) {
        const dock = document.getElementById(MATERIAL_DOCK_ID);
        if (dock) dock.dataset.open = "false";
      }
      return replaced;
    });
  }

  function findAttachmentMenuButton() {
    const editor = getEditor();
    const footer = editor?.closest("footer");
    if (!footer) return null;
    const controls = Array.from(footer.querySelectorAll("button, [role=\"button\"]"));
    return controls.find((control) => {
      const label = [
        control.getAttribute("aria-label"),
        control.getAttribute("title"),
        control.getAttribute("data-testid"),
        control.textContent
      ].filter(Boolean).join(" ").toLowerCase();
      return (
        /attach|attachment|附件|附加|添加|\+/.test(label) ||
        control.querySelector("[data-icon*=\"plus\"], [data-icon*=\"attach\"], [data-testid*=\"attach\"]")
      );
    }) || null;
  }

  function openWhatsAppAttachmentMenu() {
    const button = findAttachmentMenuButton();
    if (!button) return false;
    button.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, view: window }));
    button.click();
    return true;
  }

  function getWhatsAppAttachmentPreviewCandidates(kind) {
    const selectors = [
      kind === "image" ? "img[src^=\"blob:\"], video[src^=\"blob:\"]" : "",
      "[role=\"dialog\"]",
      "[aria-modal=\"true\"]",
      "[data-testid*=\"media\"]",
      "[data-testid*=\"document\"]",
      "[data-testid*=\"preview\"]",
      "[data-testid*=\"drawer\"]",
      "[aria-label*=\"Add a caption\"]",
      "[aria-label*=\"添加说明\"]",
      "[aria-label*=\"添加标题\"]"
    ].filter(Boolean);
    return Array.from(new Set(selectors.flatMap((selector) => Array.from(document.querySelectorAll(selector)))));
  }

  function snapshotWhatsAppAttachmentPreview(kind) {
    return new WeakSet(getWhatsAppAttachmentPreviewCandidates(kind));
  }

  function findWhatsAppAttachmentPreview(kind, ignoredNodes = new WeakSet()) {
    const isPluginNode = (node) => {
      return Boolean(node && (
        node.closest(`#${MATERIAL_DOCK_ID}`) ||
        node.closest(`#${ACTION_BAR_ID}`) ||
        node.id === MATERIAL_DOCK_ID ||
        node.id === ACTION_BAR_ID
      ));
    };
    const isVisibleNode = (node) => {
      if (!node || ignoredNodes.has(node) || isPluginNode(node)) return false;
      if (node.closest("footer")) return false;
      if (node.closest("[data-testid=\"msg-container\"], .message-in, .message-out")) return false;
      const rect = node.getBoundingClientRect ? node.getBoundingClientRect() : null;
      return !rect || rect.width > 0 || rect.height > 0;
    };

    return getWhatsAppAttachmentPreviewCandidates(kind).find(isVisibleNode) || null;
  }

  function waitForWhatsAppAttachmentPreview(kind, baselinePreview, timeoutMs = 2200) {
    const startedAt = Date.now();
    return new Promise((resolve) => {
      const check = () => {
        if (findWhatsAppAttachmentPreview(kind, baselinePreview)) {
          resolve(true);
          return;
        }
        if (Date.now() - startedAt >= timeoutMs) {
          resolve(false);
          return;
        }
        window.setTimeout(check, 120);
      };
      check();
    });
  }

  let attachmentBusy = false;

  async function attachFilesToWhatsApp(fileRecords, kind) {
    if (attachmentBusy) return false;
    if (!fileRecords.length) {
      setStatus("这个素材组还没有添加文件，请先到设置页维护。", true);
      return false;
    }
    attachmentBusy = true;
    try {
      const editor = getEditor();
      if (!editor || !editor.closest("footer")) throw new Error("请先关闭已有预览，打开目标聊天后再添加素材。");
      const editorLabel = editor.getAttribute("aria-label");
      const baselinePreview = snapshotWhatsAppAttachmentPreview(kind);
      const labels = ["相片和影片", "照片和视频", "照片和影片", "Photos & videos", "Photos and videos", "文件", "文档", "Document", "Documents"];
      const menuSelector = labels.map((label) => `[role="menuitem"][aria-label="${label}"]`).join(",");
      if (!document.querySelector(menuSelector)) openWhatsAppAttachmentMenu();
      for (let attempt = 0; attempt < 20 && !document.querySelector(menuSelector); attempt++) {
        await new Promise((resolve) => window.setTimeout(resolve, 100));
      }
      if (getEditor() !== editor || editor.getAttribute("aria-label") !== editorLabel) {
        throw new Error("聊天窗口已变化，已取消本次上传。");
      }
      const response = await chrome.runtime.sendMessage({ type: "ATTACH_MATERIAL_FILES", files: fileRecords, kind, editorLabel });
      if (!response?.ok) throw new Error(response?.error || "附件入口未响应。");
      const dock = document.getElementById(MATERIAL_DOCK_ID);
      if (dock) dock.dataset.open = "false";
      setStatus("正在打开 WhatsApp 预览...", false);
      const previewOpened = await waitForWhatsAppAttachmentPreview(kind, baselinePreview, 8000);
      if (!previewOpened) {
        setStatus("尚未确认附件预览，请检查 WhatsApp 页面；不要连续重复添加。", true);
        return false;
      }
      setStatus(`已打开 WhatsApp 预览：${fileRecords.length} 个素材，请点 WhatsApp 发送按钮确认。`, false);
      return true;
    } catch (error) {
      setStatus(describeCaughtError(error, "素材文件读取失败。"), true);
      return false;
    } finally {
      attachmentBusy = false;
    }
  }

  function createMaterialThumbnailStrip(item, activeTab) {
    if (activeTab !== "images") return null;
    const imageFiles = (item.files || []).filter((file) => /^image\//i.test(file.mimeType || "") && file.dataUrl);
    if (!imageFiles.length) return null;

    const strip = document.createElement("span");
    strip.className = "wgtt-material-thumbs";
    imageFiles.slice(0, 3).forEach((file) => {
      const img = document.createElement("img");
      img.className = "wgtt-material-thumb";
      img.src = file.dataUrl;
      img.alt = file.name || "图片素材";
      strip.appendChild(img);
    });
    if (imageFiles.length > 3) {
      const more = document.createElement("span");
      more.className = "wgtt-material-thumb-more";
      more.textContent = `+${imageFiles.length - 3}`;
      strip.appendChild(more);
    }
    return strip;
  }

  function createMaterialItem(item, activeTab) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "wgtt-material-item";
    const meta = activeTab === "phrases"
      ? item.body
      : `${item.files.length} 个文件${item.note ? ` · ${item.note}` : ""}`;
    button.innerHTML = `
      <span class="wgtt-material-item-title"></span>
      <span class="wgtt-material-item-meta"></span>
    `;
    button.querySelector(".wgtt-material-item-title").textContent = item.title;
    button.querySelector(".wgtt-material-item-meta").textContent = meta;
    const thumbs = createMaterialThumbnailStrip(item, activeTab);
    if (thumbs) button.insertBefore(thumbs, button.querySelector(".wgtt-material-item-title"));
    button.addEventListener("click", async () => {
      if (activeTab === "phrases") {
        appendTextToEditor(item.body);
        await rememberMaterialUse("phrase", item.id);
      } else if (activeTab === "images") {
        if (await attachFilesToWhatsApp(item.files, "image")) await rememberMaterialUse("imageGroup", item.id);
      } else if (activeTab === "files") {
        if (await attachFilesToWhatsApp(item.files, "file")) await rememberMaterialUse("fileGroup", item.id);
      }
    });
    return button;
  }

  function renderMaterialPanel() {
    const panel = document.querySelector(`#${MATERIAL_DOCK_ID} .wgtt-material-panel`);
    if (!panel) return;
    // 图片、文件与产品库重复，这里只保留话术（以前存的数据不删）
    const activeTab = "phrases";
    const collections = getMaterialCollections();
    const items = collections[activeTab] || [];

    // 重画时保留正在搜的字和正在填的表单
    const keyword = panel.querySelector(".wgtt-material-search")?.value || "";
    const openForm = panel.querySelector(".wgtt-phrase-form");
    panel.innerHTML = "";
    const header = document.createElement("div");
    header.className = "wgtt-material-header";
    header.appendChild(createIcon());
    const title = document.createElement("strong");
    title.textContent = "常用话术";
    header.appendChild(title);
    const add = smallButton("wgtt-phrase-add", "＋ 存为话术", () => {
      if (!panel.querySelector(".wgtt-phrase-form")) header.after(createPhraseForm());
    });
    header.appendChild(add);
    panel.appendChild(header);

    const search = document.createElement("input");
    search.className = "wgtt-material-search";
    search.type = "search";
    search.placeholder = "搜索话术（中文或英文）";
    search.value = keyword;
    if (openForm) panel.appendChild(openForm);
    panel.appendChild(search);

    const categories = [...new Set(items.map((item) => item.category))];
    if (!categories.includes(phraseCategory)) phraseCategory = "";
    const chips = document.createElement("div");
    chips.className = "wgtt-phrase-chips";
    ["", ...categories].forEach((name) => {
      const chip = smallButton("wgtt-phrase-chip", name || "全部", () => {
        phraseCategory = name;
        chips.querySelectorAll("button").forEach((node) => { node.dataset.on = String(node === chip); });
        renderList();
      });
      chip.dataset.on = String(name === phraseCategory);
      chips.appendChild(chip);
    });
    panel.appendChild(chips);

    const list = document.createElement("div");
    list.className = "wgtt-material-list";
    panel.appendChild(list);

    function renderList() {
      list.innerHTML = "";
      const filtered = filterItems(items, search.value)
        .filter((item) => !phraseCategory || item.category === phraseCategory);
      if (!filtered.length) {
        const empty = document.createElement("div");
        empty.className = "wgtt-material-empty";
        empty.textContent = items.length ? "没有匹配的话术。" : "还没有话术，点上面的「存为话术」添加。";
        list.appendChild(empty);
        return;
      }
      filtered.forEach((item) => {
        const row = document.createElement("div");
        row.className = "wgtt-phrase-row";
        const star = smallButton("wgtt-phrase-pin", item.pinned ? "★" : "☆", () => togglePhrasePin(item.id));
        star.title = item.pinned ? "取消置顶" : "置顶";
        star.dataset.on = String(item.pinned);
        const change = smallButton("wgtt-phrase-edit", "✎", () => {
          panel.querySelector(".wgtt-phrase-form")?.remove();
          header.after(createPhraseForm(item));
        });
        change.title = "修改或删除";
        row.append(createMaterialItem(item, activeTab), star, change);
        list.appendChild(row);
      });
    }

    search.addEventListener("input", renderList);
    renderList();
  }

  function smallButton(className, label, onClick) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.textContent = label;
    button.addEventListener("click", onClick);
    return button;
  }

  async function togglePhrasePin(id) {
    await saveMaterialLibrary({
      ...materialLibrary,
      phrases: materialLibrary.phrases.map((item) => (item.id === id ? { ...item, pinned: !item.pinned } : item))
    });
    renderMaterialPanel();
  }

  // 新建：带上输入框里写好的话；传入 item 则是修改
  function createPhraseForm(item) {
    const form = document.createElement("form");
    form.className = "wgtt-phrase-form";
    const field = (tag, placeholder, value = "") => {
      const node = document.createElement(tag);
      node.placeholder = placeholder;
      node.value = value;
      form.appendChild(node);
      return node;
    };
    const name = field("input", "标题，例如：催定金", item?.title);
    const category = field("input", "分类，例如：催单", item?.category || phraseCategory || "常用");
    const body = field("textarea", "话术内容", item ? item.body : getEditor() ? dom.readEditorText(getEditor()) : "");
    body.rows = 3;
    const save = smallButton("wgtt-phrase-save", "保存", () => {});
    save.type = "submit";
    const cancel = smallButton("wgtt-phrase-cancel", "取消", () => form.remove());
    form.append(save, cancel);
    if (item) {
      // 删除不能恢复，要点两次
      const remove = smallButton("wgtt-phrase-delete", "删除这条话术", async () => {
        if (remove.dataset.sure !== "true") {
          remove.dataset.sure = "true";
          remove.textContent = "再点一次确认删除（不能恢复）";
          return;
        }
        form.remove();
        await saveMaterialLibrary({ ...materialLibrary, phrases: materialLibrary.phrases.filter((p) => p.id !== item.id) });
        renderMaterialPanel();
        setStatus("话术已删除。");
      });
      form.append(remove);
    }
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!name.value.trim() || !body.value.trim()) {
        setStatus("请填写标题和内容。", true);
        return;
      }
      const changes = { title: name.value, category: category.value, body: body.value };
      form.remove();
      await saveMaterialLibrary({
        ...materialLibrary,
        phrases: item
          ? materialLibrary.phrases.map((p) => (p.id === item.id ? { ...p, ...changes } : p))
          : [...materialLibrary.phrases, { id: materialTools.makeId("phrase"), ...changes }]
      });
      renderMaterialPanel();
      setStatus("话术已保存。");
    });
    return form;
  }

  function createMaterialDock() {
    const dock = document.createElement("div");
    dock.id = MATERIAL_DOCK_ID;
    dock.dataset.open = "false";
    dock.innerHTML = `
      <div class="wgtt-material-rail" title="快捷素材"></div>
      <button type="button" class="wgtt-material-trigger" title="快捷素材" aria-label="打开快捷素材"></button>
      <div class="wgtt-material-actions-slot"></div>
      <div class="wgtt-material-panel" role="dialog" aria-label="快捷素材"></div>
    `;
    dock.addEventListener("mouseenter", () => {
      clearMaterialCloseTimer();
      dock.dataset.hover = "true";
    });
    dock.addEventListener("mouseleave", () => {
      dock.dataset.hover = "false";
      scheduleMaterialPanelClose();
    });
    dock.querySelector(".wgtt-material-trigger").addEventListener("click", () => {
      const nextOpen = dock.dataset.open !== "true";
      dock.dataset.open = nextOpen ? "true" : "false";
      if (nextOpen) renderMaterialPanel();
    });
    return dock;
  }

  function getMaterialDock() {
    return document.getElementById(MATERIAL_DOCK_ID) || createMaterialDock();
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
    [ACTION_BAR_ID, BUTTON_ID, TRANSLATE_ALL_BUTTON_ID, CANCEL_ALL_BUTTON_ID, SELECTION_BUTTON_ID, MATERIAL_DOCK_ID, STATUS_ID].forEach((id) => {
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
      button.textContent = isTranslating ? "翻译中…" : cachedSettings.targetLanguage === "English" ? "译成英文" : "翻译";
    }

    const allButton = document.getElementById(TRANSLATE_ALL_BUTTON_ID);
    if (allButton) {
      allButton.disabled = isCustomerTranslating;
      allButton.dataset.loading = isCustomerTranslating ? "true" : "false";
      allButton.textContent = isCustomerTranslating ? "翻译中…" : "翻译可见消息";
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
    const existingDock = document.getElementById(MATERIAL_DOCK_ID);
    const dock = existingDock || createMaterialDock();
    if (dock.parentElement !== footer) footer.appendChild(dock);
    if (!existingDock) renderMaterialPanel();
    const actionBar = getActionBar(dock);
    buildToolbar(actionBar, dock);
    dom.upsertMessageTranslateButtons(document, translateMessageNode);
    dom.restoreCustomerTranslations(document, customerTranslationCache);
    dom.syncMessageTranslateButtonStates(document);
    updateButtonState();
    dropStaleMeaning();
    autoTranslateIncoming();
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

  document.addEventListener("input", dropStaleMeaning, true);

  // 点译文卡片展开或收起解读
  document.addEventListener("click", (event) => {
    const card = event.target.closest?.(".wgtt-message-translation");
    if (card) card.toggleAttribute("data-open");
  }, true);

  document.addEventListener("mouseup", () => {
    window.setTimeout(updateSelectionButton, 20);
  }, true);

  document.addEventListener("scroll", hideSelectionButton, true);

  if (chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== "local") return;
    if (
      changes[MATERIAL_STORAGE_KEY] ||
      changes.enableTripleSpace ||
        changes.targetLanguage ||
        changes.autoTranslateIncoming ||
        changes.reviewBeforeSend ||
        changes.autoReadContext ||
        changes.contextLimit ||
        changes.baseUrl ||
        changes.model ||
        changes.style ||
        changes.promptMode ||
        changes.customPrompt
    ) {
      refreshSettings().then(updateButtonState);
    }
    if (changes[MATERIAL_STORAGE_KEY]) {
      materialLibrary = materialTools.normalizeMaterialLibrary(changes[MATERIAL_STORAGE_KEY].newValue);
      renderMaterialPanel();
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
  // 产品面板（product-panel.js）复用这里的插入与附件通道
  globalThis.WhatsAppTranslatorActions = {
    hasEditor: () => Boolean(getEditor()),
    insertText: appendTextToEditor,
    attachFiles: attachFilesToWhatsApp
  };
  refreshSettings();
  loadMaterialLibrary().then(renderMaterialPanel).catch(() => {});
  buttonScheduler.flush();
})();
