importScripts(
  "/src/shared/prompt.js",
  "/src/shared/response-parser.js",
  "/src/shared/draft-result.js",
  "/src/shared/catalog.js",
  "/src/background/catalog-bridge.js",
  "/src/background/attachment-bridge.js"
);

const STORAGE_KEYS = [
  "apiKey",
  "baseUrl",
  "model",
  "targetLanguage",
  "contextLimit",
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
];

const MAX_REQUEST_ATTEMPTS = 2;
const RETRY_DELAY_MS = 650;
const REQUEST_TIMEOUT_MS = 30000;

async function getStoredSettings() {
  const data = await chrome.storage.local.get(STORAGE_KEYS);
  return globalThis.WhatsAppTranslatorPrompt.normalizeSettings(data);
}

function shouldDisableThinking(settings) {
  const baseUrl = settings.baseUrl.toLowerCase();
  const model = settings.model.toLowerCase();
  return baseUrl.includes("deepseek.com") || model.startsWith("deepseek-");
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransientStatus(status) {
  return status === 408 || status === 409 || status === 425 || status === 429 || status >= 500;
}

function shouldRetryRequest(error, attempt) {
  return attempt < MAX_REQUEST_ATTEMPTS - 1 && error && error.retryable === true;
}

function buildRequestBody({ normalized, prompt, system, maxTokens = 700, temperature }) {
  const body = {
    model: normalized.model,
    messages: [
      {
        role: "system",
        content: system
      },
      {
        role: "user",
        content: prompt
      }
    ],
    temperature: typeof temperature === "number"
      ? temperature
      : normalized.style === "professional" ? 0.35 : 0.55,
    top_p: 0.9,
    max_tokens: maxTokens
  };

  if (shouldDisableThinking(normalized)) {
    body.thinking = { type: "disabled" };
  }

  return body;
}

async function translateDraft({ draftText, contextMessages, settings, thinking }) {
  const normalized = globalThis.WhatsAppTranslatorPrompt.normalizeSettings(settings);
  const prompt = globalThis.WhatsAppTranslatorPrompt.buildTranslationPrompt({
    draftText,
    contextMessages,
    settings: normalized
  });
  const format = `Reply with strict JSON only, with two string keys: "english" (the ${normalized.targetLanguage} message) and "chinese" (a literal Simplified Chinese back-translation of what you wrote in "english", word-faithful, keeping its pronouns; do not copy the original draft).`;
  const text = await requestChatCompletion({
    normalized,
    prompt: `${prompt}\n\nOutput format (overrides any earlier output instruction):\n${format}`,
    system: `You are a precise translator of a seller's WhatsApp drafts from Chinese into ${normalized.targetLanguage}. Accuracy comes before style: who does what to whom must not change. ${format}`,
    temperature: 0.2,
    maxTokens: thinking ? 6000 : 1200,
    thinking
  });
  return globalThis.WorkbenchDraftResult.parseDraftResult(text);
}

async function resolveApiKey(apiKeyOverride) {
  const apiKey = String(apiKeyOverride || "").trim();
  if (apiKey) return apiKey;
  const stored = await chrome.storage.local.get(["apiKey"]);
  return String(stored.apiKey || "").trim();
}

async function fetchChatCompletion({ endpoint, apiKey, body, normalized }) {
  const controller = new AbortController();
  let timer;
  const timeout = new Promise((_resolve, reject) => {
    timer = setTimeout(() => {
      const error = new Error("API 请求超时（30 秒），请检查网络后重试。");
      error.retryable = true;
      reject(error);
      controller.abort();
    }, body.thinking?.type === "enabled" ? REQUEST_TIMEOUT_MS * 3 : REQUEST_TIMEOUT_MS);
  });
  let response;
  let data;
  try {
    ({ response, data } = await Promise.race([
      (async () => {
        const response = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${apiKey}`
          },
          body: JSON.stringify(body),
          signal: controller.signal
        });
        const data = await response.json().catch(() => ({}));
        return { response, data };
      })(),
      timeout
    ]));
  } catch (error) {
    error.retryable = true;
    throw error;
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    const message = data && data.error && data.error.message
      ? data.error.message
      : `API 请求失败，HTTP 状态码：${response.status}。`;
    const error = new Error(`模型 ${normalized.model} 请求失败：${message}`);
    error.retryable = isTransientStatus(response.status);
    throw error;
  }

  const text = globalThis.WhatsAppTranslatorResponseParser.extractChatCompletionText(data);
  if (!text) {
    const error = new Error(globalThis.WhatsAppTranslatorResponseParser.describeEmptyChatCompletion(data));
    error.retryable = true;
    throw error;
  }
  return text;
}

async function requestChatCompletion({ normalized, prompt, system, apiKeyOverride, maxTokens, temperature, thinking }) {
  const apiKey = await resolveApiKey(apiKeyOverride);
  if (!apiKey) {
    throw new Error("请先在扩展设置页填写 API 密钥。");
  }

  const endpoint = `${normalized.baseUrl}/chat/completions`;
  const body = buildRequestBody({
    normalized,
    prompt,
    system,
    maxTokens,
    temperature
  });
  if (thinking) body.thinking = { type: "enabled" };

  let lastError;
  for (let attempt = 0; attempt < MAX_REQUEST_ATTEMPTS; attempt += 1) {
    try {
      return await fetchChatCompletion({ endpoint, apiKey, body, normalized });
    } catch (error) {
      lastError = error;
      if (!shouldRetryRequest(error, attempt)) break;
      await delay(RETRY_DELAY_MS);
    }
  }

  throw lastError;
}

async function translateCustomerMessage({ messageText, contextMessages, settings, speaker }) {
  const normalized = globalThis.WhatsAppTranslatorPrompt.normalizeSettings(settings);
  const isOwnMessage = speaker === "me";
  const promptBuilder = isOwnMessage
    ? globalThis.WhatsAppTranslatorPrompt.buildOwnMessagePrompt
    : globalThis.WhatsAppTranslatorPrompt.buildCustomerMessagePrompt;
  const prompt = promptBuilder({
    messageText,
    contextMessages,
    settings: normalized
  });
  const text = await requestChatCompletion({
    normalized,
    prompt,
    system: isOwnMessage
      ? "You translate the seller's own WhatsApp messages into Chinese and check expression quality. Output strict JSON with precise and reading only."
      : "You translate and interpret customer WhatsApp messages into Chinese. Output strict JSON with precise and reading only.",
    temperature: 0.1,
    maxTokens: 1500
  });
  const parsed = globalThis.WhatsAppTranslatorResponseParser.parseCustomerTranslation(text);
  if (!parsed.precise && !parsed.reading) {
    throw new Error("API 返回了空的客户消息翻译。");
  }
  return parsed;
}

async function testApiConnection({ settings, apiKey }) {
  const normalized = globalThis.WhatsAppTranslatorPrompt.normalizeSettings(settings);
  const startedAt = Date.now();
  const sample = await requestChatCompletion({
    normalized,
    apiKeyOverride: apiKey,
    system: "You are an API connection test. Reply with OK only.",
    prompt: "Reply with OK only.",
    temperature: 0,
    maxTokens: 20
  });

  return {
    baseUrl: normalized.baseUrl,
    model: normalized.model,
    latencyMs: Math.max(0, Date.now() - startedAt),
    sample: sample.slice(0, 80)
  };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.type) return false;

  if (message.type === "ATTACH_MATERIAL_FILES") {
    if (!sender.tab?.id || sender.frameId !== 0 ||
        !sender.url?.startsWith("https://web.whatsapp.com/")) {
      sendResponse({ ok: false, error: "只能从 WhatsApp 聊天页面添加素材。" });
      return false;
    }
    chrome.scripting.executeScript({
      target: { tabId: sender.tab.id, frameIds: [0] },
      world: "MAIN",
      func: transferWhatsAppAttachment,
      args: [message.files, message.kind, message.editorLabel]
    }).then((results) => sendResponse(results[0]?.result || { ok: false, error: "附件入口未响应。" }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message.type === "EVAL_TRANSLATE") {
    if (!sender.url?.startsWith(chrome.runtime.getURL(""))) return false;
    getStoredSettings()
      .then((settings) => translateDraft({
        draftText: message.draftText,
        contextMessages: [],
        settings: { ...settings, model: message.model || settings.model },
        thinking: message.thinking
      }))
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message.type === "GET_SETTINGS") {
    getStoredSettings()
      .then((settings) => sendResponse({ ok: true, settings }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message.type === "TRANSLATE_DRAFT") {
    translateDraft(message)
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message.type === "TRANSLATE_CUSTOMER_MESSAGE") {
    translateCustomerMessage(message)
      .then((translation) => sendResponse({ ok: true, translation }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message.type === "TEST_API") {
    testApiConnection(message)
      .then((result) => sendResponse({ ok: true, result }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  return false;
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== "translate-draft") return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id || !tab.url || !tab.url.startsWith("https://web.whatsapp.com/")) return;
  chrome.tabs.sendMessage(tab.id, { type: "RUN_TRANSLATION" });
});

// 点扩展图标打开工作台（测试环境没有 chrome.action，跳过）
chrome.action?.onClicked.addListener(() => {
  chrome.action.setBadgeText({ text: "" });
  chrome.tabs.create({ url: chrome.runtime.getURL("workbench/index.html") });
});

// 网页图片右键「存到外贸工作台」：先放进待归档区，在工作台里选型号
const WB_MENU_ID = "wb-save-image";

// 每次后台启动都登记一次；已存在时读掉 lastError 即可
chrome.contextMenus?.create(
  { id: WB_MENU_ID, title: "存到外贸工作台产品", contexts: ["image"] },
  () => void chrome.runtime.lastError
);

async function saveImageToInbox(srcUrl) {
  const res = await fetch(srcUrl);
  const blob = await res.blob();
  const type = blob.type.split(";")[0];
  const ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" }[type];
  if (!res.ok || !ext) throw new Error("这个地址不是可保存的图片");
  if (blob.size > 10 * 1024 * 1024) throw new Error("图片超过 10MB");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const { wbInbox = [] } = await chrome.storage.local.get("wbInbox");
  await chrome.storage.local.set({ wbInbox: [...wbInbox, { id, name: `web-${id}.${ext}`, type, dataUrl: `data:${type};base64,${btoa(binary)}` }] });
  return wbInbox.length + 1;
}

// 串行保存，避免连续右键时互相覆盖
let inboxQueue = Promise.resolve();
chrome.contextMenus?.onClicked.addListener(info => {
  if (info.menuItemId !== WB_MENU_ID || !info.srcUrl) return;
  inboxQueue = inboxQueue.then(async () => {
    try {
      const count = await saveImageToInbox(info.srcUrl);
      chrome.action.setBadgeText({ text: String(count) });
    } catch (error) {
      console.warn("保存图片失败", error.message);
      chrome.action.setBadgeText({ text: "!" });
    }
  });
});
