const test = require("node:test");
const assert = require("node:assert/strict");

const {
  buildOwnMessagePrompt,
  buildCustomerMessagePrompt,
  buildTranslationPrompt,
  clampContextLimit,
  normalizeSettings
} = require("../src/shared/prompt");

test("clampContextLimit keeps context between 0 and 10 messages", () => {
  assert.equal(clampContextLimit(-2), 0);
  assert.equal(clampContextLimit(5), 5);
  assert.equal(clampContextLimit(99), 10);
  assert.equal(clampContextLimit("7"), 7);
});

test("normalizeSettings applies safe defaults", () => {
  const settings = normalizeSettings({});

  assert.equal(settings.baseUrl, "https://api.deepseek.com");
  assert.equal(settings.model, "deepseek-flash");
  assert.equal(settings.targetLanguage, "English");
  assert.equal(settings.contextLimit, 5);
  assert.equal(settings.style, "balanced");
  assert.equal(settings.promptMode, "append");
  assert.equal(settings.customPrompt, "");
  assert.equal(settings.autoReadContext, true);
  assert.equal(settings.enableTripleSpace, false);
});

test("normalizeSettings accepts only built-in target languages", () => {
  assert.equal(normalizeSettings({ targetLanguage: "Spanish" }).targetLanguage, "Spanish");
  assert.equal(normalizeSettings({ targetLanguage: "Arabic" }).targetLanguage, "Arabic");
  assert.equal(normalizeSettings({ targetLanguage: "Made up language" }).targetLanguage, "English");
});

test("normalizeSettings accepts OpenAI-compatible base URLs and models", () => {
  const settings = normalizeSettings({
    baseUrl: " https://openrouter.ai/api/v1/ ",
    model: " deepseek-flash "
  });

  assert.equal(settings.baseUrl, "https://openrouter.ai/api/v1");
  assert.equal(settings.model, "deepseek-flash");
});

test("normalizeSettings accepts custom prompt mode and trims custom instructions", () => {
  const settings = normalizeSettings({
    promptMode: "append",
    customPrompt: "  我的产品是工业风扇，回复要简短清楚。  "
  });

  assert.equal(settings.promptMode, "append");
  assert.equal(settings.customPrompt, "我的产品是工业风扇，回复要简短清楚。");
});

test("buildTranslationPrompt can append custom instructions to the default trade prompt", () => {
  const prompt = buildTranslationPrompt({
    draftText: "我确认一下库存",
    contextMessages: [],
    settings: {
      promptMode: "append",
      customPrompt: "我的产品是工业风扇，回复要简短清楚。"
    }
  });

  assert.match(prompt, /American English sales professional/);
  assert.match(prompt, /Additional user instructions/);
  assert.match(prompt, /我的产品是工业风扇，回复要简短清楚。/);
  assert.match(prompt, /我确认一下库存/);
});

test("buildTranslationPrompt can use only the custom prompt", () => {
  const prompt = buildTranslationPrompt({
    draftText: "这个价格可以",
    contextMessages: ["Customer: Any discount?"],
    settings: {
      promptMode: "custom",
      customPrompt: "只翻译成非常简短的美国 WhatsApp 英文。"
    }
  });

  assert.match(prompt, /只翻译成非常简短的美国 WhatsApp 英文。/);
  assert.match(prompt, /Customer: Any discount\?/);
  assert.match(prompt, /这个价格可以/);
  assert.doesNotMatch(prompt, /American English sales professional/);
});

test("buildTranslationPrompt includes WhatsApp trade style without asking to auto-send", () => {
  const prompt = buildTranslationPrompt({
    draftText: "这个价格可以，但是你要多少数量？",
    contextMessages: ["Customer: Can you do wholesale?", "Me: 可以的"],
    settings: { style: "casual", contextLimit: 5 }
  });

  assert.match(prompt, /WhatsApp/i);
  assert.match(prompt, /American English/i);
  assert.match(prompt, /international trade/i);
  assert.match(prompt, /Only output the translated English text/i);
  assert.doesNotMatch(prompt, /send.*message/i);
  assert.match(prompt, /Customer: Can you do wholesale\?/);
  assert.match(prompt, /这个价格可以/);
});

test("buildTranslationPrompt uses configured target language for Chinese drafts", () => {
  const prompt = buildTranslationPrompt({
    draftText: "请问你需要多少数量？",
    contextMessages: ["Customer: Cuanto por 1000 pcs?"],
    settings: { targetLanguage: "Spanish", style: "balanced" }
  });

  assert.match(prompt, /Translate the user's Chinese draft into natural Spanish/i);
  assert.match(prompt, /Only output the translated Spanish text/i);
  assert.doesNotMatch(prompt, /American English sales professional/);
});

test("buildTranslationPrompt trims context to the configured limit", () => {
  const prompt = buildTranslationPrompt({
    draftText: "没问题，我确认一下库存",
    contextMessages: ["1", "2", "3", "4"],
    settings: { style: "professional", contextLimit: 2 }
  });

  assert.doesNotMatch(prompt, /\n1\n/);
  assert.doesNotMatch(prompt, /\n2\n/);
  assert.match(prompt, /\n3\n/);
  assert.match(prompt, /\n4\n/);
});

test("buildCustomerMessagePrompt asks for precise translation and customer reading", () => {
  const prompt = buildCustomerMessagePrompt({
    messageText: "Can you do 1k pcs? Need best offer ASAP.",
    contextMessages: ["Customer: Is battery included?", "Me: We have 5/10/15-cell options."],
    settings: { contextLimit: 2 }
  });

  assert.match(prompt, /精准翻译/);
  assert.match(prompt, /客户解读/);
  assert.match(prompt, /JSON/);
  assert.match(prompt, /preserve numbers, prices, model names/i);
  assert.match(prompt, /slang, abbreviations, typos/i);
  assert.match(prompt, /Can you do 1k pcs\?/);
  assert.match(prompt, /5\/10\/15-cell options/);
});

test("buildCustomerMessagePrompt auto-detects customer language and always returns Chinese", () => {
  const prompt = buildCustomerMessagePrompt({
    messageText: "Cuanto por 1000 pcs? necesito precio FOB",
    contextMessages: ["Me: We can quote 5-cell and 10-cell models."],
    settings: { contextLimit: 1 }
  });

  assert.match(prompt, /detect the source language/i);
  assert.match(prompt, /always output.*Chinese/i);
  assert.match(prompt, /Spanish|Arabic|Portuguese|Russian|Indonesian|Vietnamese|Thai|Turkish|French|English/);
  assert.match(prompt, /FOB/);
});

test("buildCustomerMessagePrompt can append custom instructions for customer translation", () => {
  const prompt = buildCustomerMessagePrompt({
    messageText: "ok boss send PI",
    contextMessages: [],
    settings: {
      promptMode: "append",
      customPrompt: "我的产品是户外电池风扇，PI 在这里表示形式发票，不要理解成人名。"
    }
  });

  assert.match(prompt, /Additional user instructions/);
  assert.match(prompt, /我的产品是户外电池风扇/);
  assert.match(prompt, /PI 在这里表示形式发票/);
});

test("buildCustomerMessagePrompt protects ambiguous logistics abbreviations from overconfident translation", () => {
  const prompt = buildCustomerMessagePrompt({
    messageText: "Hw many cbn",
    contextMessages: [
      "Me: Yes, it already shipped from our factory in Hebei today.",
      "Me: The goods have arrived. I'll count them accurately and get back to you"
    ],
    settings: { contextLimit: 2 }
  });

  assert.match(prompt, /CBM/);
  assert.match(prompt, /CBN/);
  assert.match(prompt, /CTN|CTNS/);
  assert.match(prompt, /carton size|package size|packing size/i);
  assert.match(prompt, /clarify with the customer/i);
  assert.match(prompt, /do not translate CBN directly as cartons/i);
  assert.match(prompt, /Hw many cbn/);
});

test("buildOwnMessagePrompt checks my sent message from seller perspective", () => {
  const prompt = buildOwnMessagePrompt({
    messageText: "Do you need the price quoted in US dollars or RMB?",
    contextMessages: ["Customer: RMB", "Me: Do you need the price quoted in US dollars or RMB?"],
    settings: { contextLimit: 2 }
  });

  assert.match(prompt, /seller's own sent WhatsApp message/i);
  assert.match(prompt, /表达检查/);
  assert.doesNotMatch(prompt, /客户解读/);
  assert.doesNotMatch(prompt, /customer's intent/i);
  assert.match(prompt, /Do you need the price quoted in US dollars or RMB\?/);
});

test("the draft prompt keeps who is speaking to whom", () => {
  const prompt = require("../src/shared/prompt.js").buildTranslationPrompt({ draftText: "老板 你怎么不回复", settings: {} });
  assert.match(prompt, /addressed directly to the person in this chat/);
  assert.match(prompt, /Never turn 你 into they/);
});

test("business details reach the prompt and are marked as background only", () => {
  const { buildTranslationPrompt } = require("../src/shared/prompt.js");
  const prompt = buildTranslationPrompt({ draftText: "有货", settings: { bizProducts: "太阳能风扇", bizMarkets: "尼日利亚", bizWords: "摇头扇=oscillating fan" } });
  assert.match(prompt, /太阳能风扇/);
  assert.match(prompt, /尼日利亚/);
  assert.match(prompt, /摇头扇=oscillating fan/);
  assert.match(prompt, /never add these facts/);
});

test("accuracy rules still apply when only the custom prompt is used", () => {
  const { buildTranslationPrompt } = require("../src/shared/prompt.js");
  const prompt = buildTranslationPrompt({ draftText: "有货", settings: { promptMode: "custom", customPrompt: "你是广告专家" } });
  assert.match(prompt, /Never turn 你 into they/);
});
