(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.WhatsAppTranslatorRuntimeError = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function describeRuntimeError(message, fallback = "翻译失败。") {
    const text = String(message || "").trim();
    if (!text) return fallback;
    if (/extension context invalidated/i.test(text)) {
      return "扩展刚刚重新加载，请刷新 WhatsApp Web 页面后再使用。";
    }
    return text;
  }

  function describeCaughtError(error, fallback = "翻译失败。") {
    if (!error) return fallback;
    const message = typeof error === "string" ? error : error.message || String(error);
    return describeRuntimeError(message, fallback);
  }

  return {
    describeCaughtError,
    describeRuntimeError
  };
});
