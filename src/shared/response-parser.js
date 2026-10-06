(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.WhatsAppTranslatorResponseParser = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function extractTextPart(part) {
    if (typeof part === "string") return part;
    if (!part || typeof part !== "object") return "";
    if (typeof part.text === "string") return part.text;
    if (typeof part.content === "string") return part.content;
    return "";
  }

  function normalizeContent(content) {
    if (typeof content === "string") return content.trim();
    if (Array.isArray(content)) {
      return content.map(extractTextPart).join("").trim();
    }
    return "";
  }

  function extractChatCompletionText(data) {
    const choice = data?.choices?.[0] || {};
    const message = choice.message || {};

    return (
      normalizeContent(message.content) ||
      normalizeContent(choice.text) ||
      normalizeContent(data?.output_text)
    ).trim();
  }

  function describeEmptyChatCompletion(data) {
    const choice = data?.choices?.[0] || {};
    const message = choice.message || {};
    const finishReason = choice.finish_reason || choice.finishReason || "";

    if (message.reasoning_content || message.reasoning) {
      return "API 返回了思考内容但没有最终译文。请换用普通聊天模型，或把模型改成 deepseek-chat / deepseek-flash 后再试。";
    }

    if (finishReason === "content_filter") {
      return "API 没有返回译文，原因是服务商内容过滤拦截。可以把原文改得更明确一点，或换一个模型再试。";
    }

    if (finishReason === "length") {
      return "API 回复被长度限制截断，没有拿到完整译文。请把上下文条数调低，或稍后我帮你提高输出长度。";
    }

    if (finishReason) {
      return `API 返回为空，结束原因：${finishReason}。`;
    }

    return "API 返回了空翻译。请检查模型名称、额度、Base URL，或稍后重试。";
  }

  function stripMarkdownFence(text) {
    return String(text || "")
      .trim()
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();
  }

  function parseJsonObject(text) {
    const cleaned = stripMarkdownFence(text);
    const direct = cleaned.match(/^\s*\{[\s\S]*\}\s*$/);
    const objectText = direct ? direct[0] : (cleaned.match(/\{[\s\S]*\}/) || [])[0];
    if (!objectText) return null;

    try {
      const parsed = JSON.parse(objectText);
      if (!parsed || typeof parsed !== "object") return null;
      return parsed;
    } catch {
      return null;
    }
  }

  function pickString(value) {
    return typeof value === "string" ? value.trim() : "";
  }

  function parseLabeledCustomerTranslation(text) {
    const cleaned = stripMarkdownFence(text);
    const preciseMatch = cleaned.match(/(?:精准翻译|原文精准翻译|准确翻译)\s*[:：]\s*([\s\S]*?)(?=\n\s*(?:客户解读|解读|理解)\s*[:：]|$)/);
    const readingMatch = cleaned.match(/(?:客户解读|解读|理解)\s*[:：]\s*([\s\S]*)$/);

    return {
      precise: preciseMatch ? preciseMatch[1].trim() : "",
      reading: readingMatch ? readingMatch[1].trim() : ""
    };
  }

  function parseCustomerTranslation(text) {
    const parsed = parseJsonObject(text);
    if (parsed) {
      const precise = pickString(parsed.precise || parsed["精准翻译"] || parsed.translation);
      const reading = pickString(parsed.reading || parsed["客户解读"] || parsed.interpretation);
      if (precise || reading) return { precise, reading };
    }

    const labeled = parseLabeledCustomerTranslation(text);
    if (labeled.precise || labeled.reading) return labeled;

    return {
      precise: String(text || "").trim(),
      reading: ""
    };
  }

  return {
    describeEmptyChatCompletion,
    extractChatCompletionText,
    parseCustomerTranslation
  };
});
