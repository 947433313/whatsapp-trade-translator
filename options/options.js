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
    status: document.getElementById("status"),
    form: document.getElementById("settings-form")
  };

  function setStatus(message, isError) {
    fields.status.textContent = message;
    fields.status.dataset.error = isError ? "true" : "false";
    window.setTimeout(() => {
      if (fields.status.textContent === message) fields.status.textContent = "";
    }, 2600);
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
  }

  fields.form.addEventListener("submit", async (event) => {
    event.preventDefault();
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
    setStatus("设置已保存。");
  });

  fields.testApi.addEventListener("click", async () => {
    const settings = collectFormSettings();
    fields.testApi.disabled = true;
    setStatus("正在测试 API...", false);

    chrome.runtime.sendMessage({
      type: "TEST_API",
      apiKey: fields.apiKey.value.trim(),
      settings
    }, (response) => {
      fields.testApi.disabled = false;

      if (chrome.runtime.lastError) {
        setStatus(chrome.runtime.lastError.message || "API 测试失败。", true);
        return;
      }

      if (!response || !response.ok) {
        setStatus((response && response.error) || "API 测试失败。", true);
        return;
      }

      const result = response.result || {};
      setStatus(`API 可用，模型 ${result.model || settings.model}，耗时 ${result.latencyMs || 0}ms。`, false);
    });
  });

  fields.resetPrompt.addEventListener("click", () => {
    fields.promptMode.value = globalThis.WhatsAppTranslatorPrompt.DEFAULT_SETTINGS.promptMode;
    fields.customPrompt.value = globalThis.WhatsAppTranslatorPrompt.DEFAULT_SETTINGS.customPrompt;
    setStatus("已恢复默认提示词，记得保存设置。");
  });

  loadSettings();
})();
