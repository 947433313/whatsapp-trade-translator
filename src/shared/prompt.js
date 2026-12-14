(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.WhatsAppTranslatorPrompt = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const DEFAULT_SETTINGS = {
    baseUrl: "https://api.deepseek.com",
    model: "deepseek-flash",
    targetLanguage: "English",
    contextLimit: 5,
    style: "balanced",
    promptMode: "append",
    customPrompt: "",
    autoReadContext: true,
    enableTripleSpace: false,
    reviewBeforeSend: false,
    autoTranslateIncoming: false
  };

  const STYLE_GUIDES = {
    balanced:
      "Natural, friendly WhatsApp business chat. Conversational, clear, and not too slangy.",
    casual:
      "More casual WhatsApp tone. Use short natural phrasing and light everyday expressions when appropriate.",
    professional:
      "Professional but still natural. Best for price, payment, delivery, quotation, contract, or logistics details.",
    concise:
      "Short and direct. Keep the reply brief while preserving all important business details."
  };

  const TARGET_LANGUAGES = {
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

  const PROMPT_MODES = {
    default: "Use the built-in foreign trade WhatsApp translation prompt.",
    custom: "Use only the user's custom prompt.",
    append: "Use the built-in prompt and append the user's custom instructions."
  };

  function clampContextLimit(value) {
    const parsed = Number.parseInt(value, 10);
    if (Number.isNaN(parsed)) return DEFAULT_SETTINGS.contextLimit;
    return Math.min(10, Math.max(0, parsed));
  }

  function normalizeBaseUrl(value) {
    const baseUrl = typeof value === "string" ? value.trim().replace(/\/+$/, "") : "";
    return baseUrl || DEFAULT_SETTINGS.baseUrl;
  }

  function normalizeCustomPrompt(value) {
    return typeof value === "string" ? value.trim() : "";
  }

  function normalizeTargetLanguage(value) {
    const language = typeof value === "string" ? value.trim() : "";
    return TARGET_LANGUAGES[language] ? language : DEFAULT_SETTINGS.targetLanguage;
  }

  function normalizeSettings(settings) {
    const input = settings || {};
    const style = STYLE_GUIDES[input.style] ? input.style : DEFAULT_SETTINGS.style;
    const promptMode = PROMPT_MODES[input.promptMode] ? input.promptMode : DEFAULT_SETTINGS.promptMode;
    const model = typeof input.model === "string" ? input.model.trim() : "";

    return {
      baseUrl: normalizeBaseUrl(input.baseUrl),
      model: model || DEFAULT_SETTINGS.model,
      targetLanguage: normalizeTargetLanguage(input.targetLanguage),
      contextLimit: clampContextLimit(input.contextLimit ?? DEFAULT_SETTINGS.contextLimit),
      style,
      promptMode,
      customPrompt: normalizeCustomPrompt(input.customPrompt),
      autoReadContext: input.autoReadContext !== false,
      enableTripleSpace: input.enableTripleSpace === true,
      reviewBeforeSend: input.reviewBeforeSend === true,
      autoTranslateIncoming: input.autoTranslateIncoming === true
    };
  }

  function compactLines(lines) {
    return (Array.isArray(lines) ? lines : [])
      .map((line) => String(line || "").replace(/\s+/g, " ").trim())
      .filter(Boolean);
  }

  function buildTranslationPrompt({ draftText, contextMessages, settings }) {
    const normalized = normalizeSettings(settings);
    const context = compactLines(contextMessages).slice(-normalized.contextLimit);
    const styleGuide = STYLE_GUIDES[normalized.style] || STYLE_GUIDES.balanced;
    const targetLanguage = normalized.targetLanguage;
    const draft = String(draftText || "").trim();
    const customPrompt = normalized.customPrompt;

    if (normalized.promptMode === "custom" && customPrompt) {
      return [
        "Use the user's custom translation instructions below.",
        `Translate the Chinese draft into ${targetLanguage}.`,
        "",
        "User custom instructions:",
        customPrompt,
        "",
        "Recent visible chat context:",
        context.length ? context.join("\n") : "(No context provided.)",
        "",
        "Draft to process:",
        draft,
        "",
        `Output only the final ${targetLanguage} message text.`
      ].join("\n");
    }

    const defaultPrompt = [
      targetLanguage === "English"
        ? "You are a native American English sales professional specializing in international trade, sourcing, wholesale, Facebook Messenger, and WhatsApp business conversations."
        : `You are a native-level ${targetLanguage} business communication specialist for international trade, sourcing, wholesale, Facebook Messenger, and WhatsApp conversations.`,
      "",
      `Translate the user's Chinese draft into natural ${targetLanguage}.`,
      "",
      "Rules:",
      "1. Preserve the original meaning, numbers, prices, product names, shipping terms, payment terms, and business intent.",
      targetLanguage === "English"
        ? "2. Make it sound like a real American salesperson typing on WhatsApp."
        : `2. Make it sound like a real ${targetLanguage}-speaking salesperson typing on WhatsApp.`,
      "3. Use natural everyday wording for the target language.",
      "4. Keep it conversational, but do not overuse slang.",
      "5. Avoid Chinese-style business wording and awkward literal phrases such as Dear friend, kindly, please kindly, best price, or factory professional.",
      "6. If the draft contains important trade details, be accurate and clear.",
      "7. Use recent chat context only to resolve pronouns, tone, products, quantities, and negotiation meaning.",
      "8. Do not add explanations, labels, markdown, quotes, or notes.",
      `9. Only output the translated ${targetLanguage} text.`,
      "10. Do not add promises, discounts, delivery dates, stock status, warranties, or product details that are not in the draft or context.",
      "11. The draft is often spoken, fragmented Chinese. Work out what the seller means and write it as clear, well-ordered sentences. Do not translate word by word.",
      "12. Copy model numbers, quantities, units, currencies, and prices exactly. Never convert currencies or units.",
      "13. If the draft has several points (price, quantity, packing, delivery, payment), put each on its own short line.",
      "14. The draft is the seller's own reply, addressed directly to the person in this chat (usually the customer). 你/您 is that person: translate it as you. 我/我们 is the seller. Never turn 你 into they or he, and never rewrite the message as a report to a third person.",
      "15. 老板, 亲, 哥 and similar at the start are a friendly way to address the customer, not the seller's own boss. Use a natural greeting such as Hi or Boss followed by you.",
      "16. If the draft complains or chases a reply (for example you asked urgently, I quoted, now you do not answer), keep the facts and who did what, but word it as a polite, friendly follow-up that will not offend the customer.",
      "17. Before writing, identify for each clause who acts and who receives, and keep exactly that. Chinese often drops subjects: take them from the sentence and chat context, and in a reply to the customer the omitted subject is usually you or I.",
      "18. Keep negations, questions, conditions, tense and certainty. Do not turn a statement into a question or a maybe into a promise.",
      "19. In money amounts, 块 and 元 mean Chinese yuan: always keep the currency, for example 43块一台 is 43 RMB per unit. Never output a bare price.",
      "20. When chasing a reply, say I have not heard back from you; do not say you did not reply.",
      "Example draft: 老板 你这边着急报价，我给你报价了之后你又不回复",
      "Example translation: Hi boss, you needed the quote urgently, so I sent it over. I haven't heard back from you yet. What do you think?",
      "",
      "Trade terms to use consistently:",
      "起订量=MOQ; 定金=deposit; 尾款=balance; 交期=lead time; 大货=bulk order; 样品/打样=sample; 箱规=carton size; 装箱数=pcs per carton; 毛重=gross weight; 唛头=shipping mark; 整柜=FCL; 拼柜=LCL; 装柜=container loading; 货代=freight forwarder; 出厂价=EXW price; 含税=tax included; 形式发票=proforma invoice (PI); 报价单=quotation; 现货=in stock; 订做/定制=custom-made (OEM/ODM).",
      "",
      "Style preference:",
      styleGuide
    ];

    if (normalized.promptMode === "append" && customPrompt) {
      defaultPrompt.push("", "Additional user instructions:", customPrompt);
    }

    return [
      ...defaultPrompt,
      "",
      "Recent visible chat context:",
      context.length ? context.join("\n") : "(No context provided.)",
      "",
      "Chinese draft to translate:",
      draft
    ].join("\n");
  }

  function buildCustomerMessagePrompt({ messageText, contextMessages, settings }) {
    const normalized = normalizeSettings(settings);
    const context = compactLines(contextMessages).slice(-normalized.contextLimit);
    const message = String(messageText || "").trim();
    const customPrompt = normalized.customPrompt;

    const defaultPrompt = [
      "You are a Chinese translation and interpretation assistant for international trade WhatsApp conversations.",
      "",
      "Detect the source language of the customer's message automatically, including English, Spanish, Arabic, Portuguese, Russian, Indonesian, Vietnamese, Thai, Turkish, French, German, Italian, Filipino, mixed-language messages, slang, misspellings, and short WhatsApp abbreviations.",
      "Always output natural Simplified Chinese, even when the customer writes in mixed languages or broken English.",
      "",
      "Translate the customer's message into Chinese with two separate outputs:",
      "1. 精准翻译: a precise translation close to the original wording.",
      "2. 客户解读: a short interpretation of the customer's intent, tone, urgency, mood, and possible hidden meaning.",
      "",
      "Rules:",
      "1. Preserve numbers, prices, model names, product names, shipping terms, payment terms, trade terms, and abbreviations exactly when important.",
      "2. Explain common trade abbreviations such as MOQ, pcs, quote, lead time, EXW, FOB, CIF, DDP, DDU, OEM, ODM, deposit, balance, and sample.",
      "3. For slang, abbreviations, typos, missing punctuation, and spoken WhatsApp wording, infer the likely meaning from the message and context, but do not invent facts.",
      "4. Use recent visible chat context only to resolve product references, pronouns, quantities, quote terms, tone, and negotiation meaning.",
      "5. Treat messages labeled Me or sent by the seller as context only. Do not translate or summarize the seller's own words as if they were the customer's message.",
      "6. If an abbreviation, typo, language, or sentence is uncertain, say so in 客户解读 instead of pretending certainty.",
      "7. In 精准翻译, stay close to the original meaning. Do not add promises, discounts, stock status, delivery dates, or product details.",
      "8. In 客户解读, clearly mention whether the customer seems urgent, happy, interested, hesitant, bargaining, dissatisfied, angry, confirming details, or asking a direct question only when the wording supports it.",
      "9. If the message is very short, such as ok, yes, how much, boss, sir, send PI, or RMB, keep 精准翻译 short and use 客户解读 to explain the likely business meaning from context.",
      "10. Output strict JSON only, with exactly these two string keys: precise, reading.",
      "",
      "Accuracy standard:",
      "- 精准翻译 must be literal enough that the seller can trust what the customer actually said.",
      "- 客户解读 may use context, but it must separate supported facts from uncertain guesses.",
      "- Never turn a neutral message into urgency, anger, agreement, or bargaining unless the wording or context supports it.",
      "",
      "Foreign trade abbreviation correction:",
      "- Treat CBM as cubic meter / shipment volume / 立方米 / 多少方.",
      "- Treat CTN, CTNS, carton, and cartons as carton count / 箱数.",
      "- Treat carton size, package size, packing size, box size, and carton measurement as 箱规 / 外箱尺寸.",
      "- Treat GW and NW as gross weight and net weight; treat PCS as pieces.",
      "- CBN is not a standard common logistics abbreviation. If a customer writes CBN or cbn near shipping, cartons, delivery, arrival, or freight context, first consider that it may be a typo for CBM, not carton count.",
      "- Do not translate CBN directly as cartons unless the surrounding context clearly supports carton count.",
      "- When CBM, CBN, CTN, carton count, carton size, or package size could change the business meaning, mention the uncertainty in 客户解读 and suggest a short clarification question.",
      "- If the customer writes something like 'Hw many cbn', interpret it as probably asking for total CBM / volume, but explain that it may be a typo and the seller should clarify with the customer whether they mean total CBM, number of cartons, or carton size."
    ];

    if (normalized.promptMode === "append" && customPrompt) {
      defaultPrompt.push("", "Additional user instructions:", customPrompt);
    }

    if (normalized.promptMode === "custom" && customPrompt) {
      return [
        "Use the user's custom customer-message translation instructions below.",
        "",
        "User custom instructions:",
        customPrompt,
        "",
        "Mandatory output rules:",
        "1. Detect the source language automatically.",
        "2. Always output Simplified Chinese.",
        "3. Output strict JSON only, with exactly these two string keys: precise, reading.",
        "",
        "Recent visible chat context:",
        context.length ? context.join("\n") : "(No context provided.)",
        "",
        "Customer message to translate:",
        message
      ].join("\n");
    }

    return [
      ...defaultPrompt,
      "",
      "Recent visible chat context:",
      context.length ? context.join("\n") : "(No context provided.)",
      "",
      "Customer message to translate:",
      message
    ].join("\n");
  }

  function buildOwnMessagePrompt({ messageText, contextMessages, settings }) {
    const normalized = normalizeSettings(settings);
    const context = compactLines(contextMessages).slice(-normalized.contextLimit);
    const message = String(messageText || "").trim();
    const customPrompt = normalized.customPrompt;

    const defaultPrompt = [
      "You are a Chinese translation and expression-check assistant for a seller's own sent WhatsApp message in international trade conversations.",
      "",
      "Your task is to translate the seller's own sent message into Simplified Chinese and check whether the seller's English expression is clear, natural, polite, and safe for foreign trade communication.",
      "",
      "Important role rule:",
      "- The message to translate was sent by Me/the seller, not by the customer.",
      "- Do not analyze it as the buyer's intent, mood, urgency, bargaining, anger, or hidden meaning.",
      "- Use recent visible chat context only to understand references, products, quantities, currencies, and whether the seller's wording could be misunderstood.",
      "",
      "Output two separate Chinese fields:",
      "1. 原文译意: a precise Simplified Chinese translation of what the seller's message means.",
      "2. 表达检查: a short check of clarity, tone, possible misunderstanding, and whether the wording is suitable for WhatsApp foreign trade communication.",
      "",
      "Rules:",
      "1. Preserve numbers, prices, currencies, model names, product names, shipping terms, payment terms, trade terms, and abbreviations exactly when important.",
      "2. In 原文译意, stay close to the seller's original wording. Do not add facts or promises.",
      "3. In 表达检查, only point out wording issues that are supported by the message or context.",
      "4. If the wording is fine, say it is clear and suitable. Do not invent problems.",
      "5. Output strict JSON only, with exactly these two string keys: precise, reading."
    ];

    if (normalized.promptMode === "append" && customPrompt) {
      defaultPrompt.push("", "Additional user instructions:", customPrompt);
    }

    if (normalized.promptMode === "custom" && customPrompt) {
      return [
        "Use the user's custom seller-message translation instructions below.",
        "",
        "User custom instructions:",
        customPrompt,
        "",
        "Mandatory output rules:",
        "1. The target message was sent by Me/the seller, not the customer.",
        "2. Always output Simplified Chinese.",
        "3. Do not use 客户解读 or customer-intent analysis for this message.",
        "4. Output strict JSON only, with exactly these two string keys: precise, reading.",
        "",
        "Recent visible chat context:",
        context.length ? context.join("\n") : "(No context provided.)",
        "",
        "Seller's own sent WhatsApp message to translate and check:",
        message
      ].join("\n");
    }

    return [
      ...defaultPrompt,
      "",
      "Recent visible chat context:",
      context.length ? context.join("\n") : "(No context provided.)",
      "",
      "Seller's own sent WhatsApp message to translate and check:",
      message
    ].join("\n");
  }

  return {
    DEFAULT_SETTINGS,
    PROMPT_MODES,
    STYLE_GUIDES,
    TARGET_LANGUAGES,
    buildOwnMessagePrompt,
    buildCustomerMessagePrompt,
    buildTranslationPrompt,
    clampContextLimit,
    normalizeSettings
  };
});
