(function () {
  const fields = {
    baseUrl: document.getElementById("baseUrl"),
    apiKey: document.getElementById("apiKey"),
    model: document.getElementById("model"),
    contextLimit: document.getElementById("contextLimit"),
    targetLanguage: document.getElementById("targetLanguage"),
    style: document.getElementById("style"),
    promptMode: document.getElementById("promptMode"),
    customPrompt: document.getElementById("customPrompt"),
    autoReadContext: document.getElementById("autoReadContext"),
    enableTripleSpace: document.getElementById("enableTripleSpace"),
    reviewBeforeSend: document.getElementById("reviewBeforeSend"),
    autoTranslateIncoming: document.getElementById("autoTranslateIncoming"),
    bizProducts: document.getElementById("bizProducts"),
    bizMarkets: document.getElementById("bizMarkets"),
    bizTerms: document.getElementById("bizTerms"),
    bizWords: document.getElementById("bizWords"),
    bizAvoid: document.getElementById("bizAvoid"),
    resetPrompt: document.getElementById("resetPrompt"),
    testApi: document.getElementById("testApi"),
    testApiQuick: document.getElementById("testApiQuick"),
    testApiAdvanced: document.getElementById("testApiAdvanced"),
    copyShortcutUrl: document.getElementById("copyShortcutUrl"),
    status: document.getElementById("status"),
    apiStatus: document.getElementById("apiStatus"),
    currentModel: document.getElementById("currentModel"),
    currentTargetLanguage: document.getElementById("currentTargetLanguage"),
    currentContext: document.getElementById("currentContext"),
    dirtyState: document.getElementById("dirtyState"),
    form: document.getElementById("settings-form"),
    phraseTitle: document.getElementById("phraseTitle"),
    phraseCategory: document.getElementById("phraseCategory"),
    phraseBody: document.getElementById("phraseBody"),
    addPhrase: document.getElementById("addPhrase"),
    phraseList: document.getElementById("phraseList"),
    imageGroupTitle: document.getElementById("imageGroupTitle"),
    imageGroupCategory: document.getElementById("imageGroupCategory"),
    imageGroupFiles: document.getElementById("imageGroupFiles"),
    addImageGroup: document.getElementById("addImageGroup"),
    imageGroupList: document.getElementById("imageGroupList"),
    fileGroupTitle: document.getElementById("fileGroupTitle"),
    fileGroupCategory: document.getElementById("fileGroupCategory"),
    fileGroupFiles: document.getElementById("fileGroupFiles"),
    addFileGroup: document.getElementById("addFileGroup"),
    fileGroupList: document.getElementById("fileGroupList")
  };

  const languageLabels = {
    English: "英语",
    Spanish: "西班牙语",
    Arabic: "阿拉伯语",
    French: "法语",
    Portuguese: "葡萄牙语",
    Russian: "俄语",
    Indonesian: "印尼语",
    Vietnamese: "越南语",
    Thai: "泰语",
    Turkish: "土耳其语",
    German: "德语",
    Italian: "意大利语",
    Filipino: "菲律宾语",
    Hindi: "印地语",
    Urdu: "乌尔都语",
    Bengali: "孟加拉语",
    Malay: "马来语",
    Japanese: "日语",
    Korean: "韩语",
    Dutch: "荷兰语",
    Polish: "波兰语",
    Ukrainian: "乌克兰语",
    Romanian: "罗马尼亚语",
    Greek: "希腊语",
    Hebrew: "希伯来语",
    Persian: "波斯语",
    Swahili: "斯瓦希里语"
  };

  let isLoading = true;
  let materialLibrary = globalThis.WhatsAppTranslatorMaterials.normalizeMaterialLibrary({});

  function setStatus(message, isError) {
    fields.status.textContent = message;
    fields.status.dataset.error = isError ? "true" : "false";
    window.setTimeout(() => {
      if (fields.status.textContent === message) fields.status.textContent = "";
    }, 3200);
  }

  function markDirty() {
    if (isLoading) return;
    fields.dirtyState.textContent = "有未保存修改";
  }

  function markSaved() {
    fields.dirtyState.textContent = "当前没有未保存修改";
  }

  function collectFormSettings() {
    return globalThis.WhatsAppTranslatorPrompt.normalizeSettings({
      baseUrl: fields.baseUrl.value,
      model: fields.model.value,
      contextLimit: fields.contextLimit.value,
      targetLanguage: fields.targetLanguage.value,
      style: fields.style.value,
      promptMode: fields.promptMode.value,
      customPrompt: fields.customPrompt.value,
      autoReadContext: fields.autoReadContext.checked,
      enableTripleSpace: fields.enableTripleSpace.checked,
      reviewBeforeSend: fields.reviewBeforeSend.checked,
      autoTranslateIncoming: fields.autoTranslateIncoming.checked,
      bizProducts: fields.bizProducts.value,
      bizMarkets: fields.bizMarkets.value,
      bizTerms: fields.bizTerms.value,
      bizWords: fields.bizWords.value,
      bizAvoid: fields.bizAvoid.value
    });
  }

  function updateSummary() {
    const settings = collectFormSettings();
    const label = languageLabels[settings.targetLanguage] || settings.targetLanguage;

    fields.currentModel.textContent = settings.model;
    fields.currentTargetLanguage.textContent = label;
    fields.currentContext.textContent = settings.autoReadContext
      ? `读取 ${settings.contextLimit} 条`
      : "已关闭";
  }

  function switchSection(sectionName) {
    document.querySelectorAll("[data-section-target]").forEach((button) => {
      button.classList.toggle("is-active", button.dataset.sectionTarget === sectionName);
    });

    document.querySelectorAll("[data-section]").forEach((panel) => {
      panel.classList.toggle("is-active", panel.dataset.section === sectionName);
    });
  }

  async function loadSettings() {
    const data = await chrome.storage.local.get([
      "apiKey",
      "baseUrl",
      "model",
      "contextLimit",
      "targetLanguage",
      "style",
      "promptMode",
      "customPrompt",
      "autoReadContext",
      "enableTripleSpace",
      "reviewBeforeSend",
      "autoTranslateIncoming",
      "bizProducts",
      "bizMarkets",
      "bizTerms",
      "bizWords",
      "bizAvoid"
    ]);
    const settings = globalThis.WhatsAppTranslatorPrompt.normalizeSettings(data);

    fields.baseUrl.value = settings.baseUrl;
    fields.apiKey.value = data.apiKey || "";
    fields.model.value = settings.model;
    fields.contextLimit.value = settings.contextLimit;
    fields.targetLanguage.value = settings.targetLanguage;
    fields.style.value = settings.style;
    fields.promptMode.value = settings.promptMode;
    fields.customPrompt.value = settings.customPrompt;
    fields.autoReadContext.checked = settings.autoReadContext;
    fields.enableTripleSpace.checked = settings.enableTripleSpace;
    fields.reviewBeforeSend.checked = settings.reviewBeforeSend;
    fields.autoTranslateIncoming.checked = settings.autoTranslateIncoming;
    fields.bizProducts.value = settings.bizProducts;
    fields.bizMarkets.value = settings.bizMarkets;
    fields.bizTerms.value = settings.bizTerms;
    fields.bizWords.value = settings.bizWords;
    fields.bizAvoid.value = settings.bizAvoid;

    updateSummary();
    markSaved();
    isLoading = false;
  }

  async function loadMaterialLibrary() {
    const data = await chrome.storage.local.get(["materialLibrary"]);
    materialLibrary = globalThis.WhatsAppTranslatorMaterials.normalizeMaterialLibrary(data.materialLibrary);
    renderMaterialLibrary();
  }

  async function saveMaterialLibrary(message = "快捷素材已保存。") {
    materialLibrary = globalThis.WhatsAppTranslatorMaterials.normalizeMaterialLibrary(materialLibrary);
    await chrome.storage.local.set({ materialLibrary });
    renderMaterialLibrary();
    setStatus(message, false);
  }

  async function saveSettings() {
    const settings = collectFormSettings();

    await chrome.storage.local.set({
      apiKey: fields.apiKey.value.trim(),
      baseUrl: settings.baseUrl,
      model: settings.model,
      contextLimit: settings.contextLimit,
      targetLanguage: settings.targetLanguage,
      style: settings.style,
      promptMode: settings.promptMode,
      customPrompt: settings.customPrompt,
      autoReadContext: settings.autoReadContext,
      enableTripleSpace: settings.enableTripleSpace,
      reviewBeforeSend: settings.reviewBeforeSend,
      autoTranslateIncoming: settings.autoTranslateIncoming,
      bizProducts: settings.bizProducts,
      bizMarkets: settings.bizMarkets,
      bizTerms: settings.bizTerms,
      bizWords: settings.bizWords,
      bizAvoid: settings.bizAvoid
    });

    updateSummary();
    markSaved();
    setStatus("设置已保存。");
  }

  function setApiTestButtonsDisabled(disabled) {
    [fields.testApi, fields.testApiQuick, fields.testApiAdvanced].forEach((button) => {
      if (button) button.disabled = disabled;
    });
  }

  function testApiConnection() {
    const settings = collectFormSettings();
    setApiTestButtonsDisabled(true);
    fields.apiStatus.textContent = "测试中";
    setStatus("正在测试 API...", false);

    chrome.runtime.sendMessage({
      type: "TEST_API",
      apiKey: fields.apiKey.value.trim(),
      settings
    }, (response) => {
      setApiTestButtonsDisabled(false);

      if (chrome.runtime.lastError) {
        fields.apiStatus.textContent = "失败";
        setStatus(chrome.runtime.lastError.message || "API 测试失败。", true);
        return;
      }

      if (!response || !response.ok) {
        fields.apiStatus.textContent = "失败";
        setStatus((response && response.error) || "API 测试失败。", true);
        return;
      }

      const result = response.result || {};
      fields.apiStatus.textContent = "可用";
      setStatus(`API 可用，模型 ${result.model || settings.model}，耗时 ${result.latencyMs || 0}ms。`, false);
    });
  }

  async function copyShortcutUrl() {
    try {
      await navigator.clipboard.writeText("chrome://extensions/shortcuts");
      setStatus("快捷键地址已复制，请粘贴到 Chrome 地址栏打开。", false);
    } catch (error) {
      setStatus("请手动复制：chrome://extensions/shortcuts", true);
    }
  }

  function escapePreview(value, maxLength = 88) {
    const text = String(value || "").replace(/\s+/g, " ").trim();
    return text.length > maxLength ? `${text.slice(0, maxLength)}...` : text;
  }

  function fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        resolve({
          id: globalThis.WhatsAppTranslatorMaterials.makeId("file"),
          name: file.name,
          mimeType: file.type || "application/octet-stream",
          size: file.size || 0,
          dataUrl: String(reader.result || "")
        });
      };
      reader.onerror = () => reject(reader.error || new Error("读取文件失败。"));
      reader.readAsDataURL(file);
    });
  }

  async function readSelectedFiles(input) {
    const files = Array.from(input.files || []);
    return Promise.all(files.map(fileToDataUrl));
  }

  function createMaterialRow(item, collectionName, preview) {
    const row = document.createElement("div");
    row.className = "material-row";
    const usage = item.useCount > 0 ? `已使用 ${item.useCount} 次` : "未使用";
    row.innerHTML = `
      <strong></strong>
      <small></small>
      <div class="material-row-actions">
        <small></small>
        <button type="button" class="danger-button">删除</button>
      </div>
    `;
    row.querySelector("strong").textContent = item.title;
    row.querySelectorAll("small")[0].textContent = preview;
    row.querySelectorAll("small")[1].textContent = `${item.category || "未分类"} · ${usage}`;
    row.querySelector("button").addEventListener("click", async () => {
      if (!confirm(`删除「${item.title}」？删除后不能恢复。`)) return;
      materialLibrary[collectionName] = materialLibrary[collectionName].filter((candidate) => candidate.id !== item.id);
      await saveMaterialLibrary("已删除素材。");
    });
    return row;
  }

  function renderMaterialList(container, items, collectionName, previewForItem) {
    container.innerHTML = "";
    const visibleItems = globalThis.WhatsAppTranslatorMaterials
      .sortMaterialItems(items)
      .filter((item) => !item.isPlaceholder || item.files.length);
    if (!visibleItems.length) {
      const empty = document.createElement("p");
      empty.className = "material-row";
      empty.textContent = "暂无素材。";
      container.appendChild(empty);
      return;
    }
    visibleItems.forEach((item) => {
      container.appendChild(createMaterialRow(item, collectionName, previewForItem(item)));
    });
  }

  function renderMaterialLibrary() {
    renderMaterialList(
      fields.phraseList,
      materialLibrary.phrases,
      "phrases",
      (item) => escapePreview(item.body)
    );
    renderMaterialList(
      fields.imageGroupList,
      materialLibrary.imageGroups,
      "imageGroups",
      (item) => `${item.files.length} 张图片`
    );
    renderMaterialList(
      fields.fileGroupList,
      materialLibrary.fileGroups,
      "fileGroups",
      (item) => `${item.files.length} 个文件：${escapePreview(item.files.map((file) => file.name).join("、"))}`
    );
  }

  async function addPhrase() {
    const title = fields.phraseTitle.value.trim();
    const body = fields.phraseBody.value.trim();
    if (!title || !body) {
      setStatus("请填写话术标题和内容。", true);
      return;
    }
    materialLibrary.phrases.push({
      id: globalThis.WhatsAppTranslatorMaterials.makeId("phrase"),
      type: "phrase",
      title,
      category: fields.phraseCategory.value.trim() || "常用",
      body,
      note: "",
      useCount: 0,
      lastUsedAt: 0
    });
    fields.phraseTitle.value = "";
    fields.phraseCategory.value = "";
    fields.phraseBody.value = "";
    await saveMaterialLibrary("话术已添加。");
  }

  async function addFileGroup(kind) {
    const isImage = kind === "image";
    const titleField = isImage ? fields.imageGroupTitle : fields.fileGroupTitle;
    const categoryField = isImage ? fields.imageGroupCategory : fields.fileGroupCategory;
    const fileInput = isImage ? fields.imageGroupFiles : fields.fileGroupFiles;
    const collectionName = isImage ? "imageGroups" : "fileGroups";
    const title = titleField.value.trim();
    const files = await readSelectedFiles(fileInput);
    if (!title || !files.length) {
      setStatus(isImage ? "请填写图片组名称并选择图片。" : "请填写文件组名称并选择文件。", true);
      return;
    }
    materialLibrary[collectionName].push({
      id: globalThis.WhatsAppTranslatorMaterials.makeId(isImage ? "image-group" : "file-group"),
      type: isImage ? "imageGroup" : "fileGroup",
      title,
      category: categoryField.value.trim() || (isImage ? "图片" : "文件"),
      note: "",
      files,
      useCount: 0,
      lastUsedAt: 0
    });
    titleField.value = "";
    categoryField.value = "";
    fileInput.value = "";
    await saveMaterialLibrary(isImage ? "图片组已添加。" : "文件组已添加。");
  }

  fields.form.addEventListener("submit", async (event) => {
    event.preventDefault();
    await saveSettings();
  });

  document.querySelectorAll("[data-section-target]").forEach((button) => {
    button.addEventListener("click", () => switchSection(button.dataset.sectionTarget));
  });

  [
    fields.baseUrl,
    fields.apiKey,
    fields.model,
    fields.contextLimit,
    fields.targetLanguage,
    fields.style,
    fields.promptMode,
    fields.customPrompt,
    fields.autoReadContext,
    fields.enableTripleSpace,
    fields.reviewBeforeSend,
    fields.autoTranslateIncoming,
    fields.bizProducts,
    fields.bizMarkets,
    fields.bizTerms,
    fields.bizWords,
    fields.bizAvoid
  ].forEach((field) => {
    field.addEventListener("input", () => {
      updateSummary();
      markDirty();
    });
    field.addEventListener("change", () => {
      updateSummary();
      markDirty();
    });
  });

  [fields.testApi, fields.testApiQuick, fields.testApiAdvanced].forEach((button) => {
    if (button) button.addEventListener("click", testApiConnection);
  });
  if (fields.copyShortcutUrl) fields.copyShortcutUrl.addEventListener("click", copyShortcutUrl);

  fields.addPhrase.addEventListener("click", addPhrase);
  fields.addImageGroup.addEventListener("click", () => addFileGroup("image").catch((error) => setStatus(error.message || "添加图片组失败。", true)));
  fields.addFileGroup.addEventListener("click", () => addFileGroup("file").catch((error) => setStatus(error.message || "添加文件组失败。", true)));

  fields.resetPrompt.addEventListener("click", () => {
    fields.promptMode.value = globalThis.WhatsAppTranslatorPrompt.DEFAULT_SETTINGS.promptMode;
    fields.customPrompt.value = globalThis.WhatsAppTranslatorPrompt.DEFAULT_SETTINGS.customPrompt;
    updateSummary();
    markDirty();
    setStatus("已恢复默认提示词，记得保存设置。");
  });

  // 聊天面板里改了话术，这里要跟着更新，否则保存时会把它盖掉
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !changes.materialLibrary) return;
    materialLibrary = globalThis.WhatsAppTranslatorMaterials.normalizeMaterialLibrary(changes.materialLibrary.newValue);
    renderMaterialLibrary();
  });

  loadSettings();
  loadMaterialLibrary();
})();

// 提示词模板：填进「我的补充要求」，并保留默认准确性规则
(function () {
  const TEMPLATES = {
    daily: "日常批发沟通：语气友好、直接，像熟悉的供应商。回复简短，一次只问一个问题。",
    price: "报价和议价：价格、币种、数量、起订量、含不含运费要分行写清楚。客户砍价时礼貌坚定，不道歉，不主动让价。",
    payment: "催定金和尾款：客气但明确，写清金额、原定时间和下一步。不指责客户，不用威胁语气。",
    service: "售后和投诉：先表示理解，再说事实和解决办法。原话没有承认责任或答应赔偿时，不要替我承认或答应。",
    newbie: "开发新客户：简短自然，不堆形容词，不用 Dear friend 和群发腔，结尾问一个容易回答的问题。"
  };
  const select = document.getElementById("promptTemplate");
  const custom = document.getElementById("customPrompt");
  const mode = document.getElementById("promptMode");
  const warning = document.getElementById("promptWarning");
  const check = () => { warning.hidden = !/广告|Meta|营销|投放/i.test(custom.value); };

  select.addEventListener("change", () => {
    if (!select.value) return;
    const mine = custom.value.trim();
    if (mine && !Object.values(TEMPLATES).includes(mine) && !confirm("用模板替换现在的补充要求？原来写的内容会被覆盖。")) {
      select.value = "";
      return;
    }
    custom.value = TEMPLATES[select.value];
    mode.value = "append";
    custom.dispatchEvent(new Event("input", { bubbles: true }));
    mode.dispatchEvent(new Event("change", { bubbles: true }));
  });
  custom.addEventListener("input", check);
  document.getElementById("resetPrompt").addEventListener("click", () => setTimeout(check));
  chrome.storage.local.get(["customPrompt"]).then(() => setTimeout(check, 300));
})();
