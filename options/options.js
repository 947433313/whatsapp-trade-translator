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
    resetPrompt: document.getElementById("resetPrompt"),
    testApi: document.getElementById("testApi"),
    testApiQuick: document.getElementById("testApiQuick"),
    testApiAdvanced: document.getElementById("testApiAdvanced"),
    status: document.getElementById("status"),
    apiStatus: document.getElementById("apiStatus"),
    currentModel: document.getElementById("currentModel"),
    currentTargetLanguage: document.getElementById("currentTargetLanguage"),
    currentContext: document.getElementById("currentContext"),
    dirtyState: document.getElementById("dirtyState"),
    form: document.getElementById("settings-form")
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
      enableTripleSpace: fields.enableTripleSpace.checked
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
      "enableTripleSpace"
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

    updateSummary();
    markSaved();
    isLoading = false;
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
      enableTripleSpace: settings.enableTripleSpace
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
    fields.enableTripleSpace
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

  fields.resetPrompt.addEventListener("click", () => {
    fields.promptMode.value = globalThis.WhatsAppTranslatorPrompt.DEFAULT_SETTINGS.promptMode;
    fields.customPrompt.value = globalThis.WhatsAppTranslatorPrompt.DEFAULT_SETTINGS.customPrompt;
    updateSummary();
    markDirty();
    setStatus("已恢复默认提示词，记得保存设置。");
  });

  loadSettings();
})();
