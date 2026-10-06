const test = require("node:test");
const assert = require("node:assert/strict");

const {
  parseCustomerTranslation,
  extractChatCompletionText,
  describeEmptyChatCompletion
} = require("../src/shared/response-parser");

test("extractChatCompletionText reads normal OpenAI-compatible message content", () => {
  const text = extractChatCompletionText({
    choices: [
      {
        message: {
          content: "Hi, for 1,000 units, our price without the fan is 50 RMB."
        }
      }
    ]
  });

  assert.equal(text, "Hi, for 1,000 units, our price without the fan is 50 RMB.");
});

test("extractChatCompletionText reads array content returned by some compatible providers", () => {
  const text = extractChatCompletionText({
    choices: [
      {
        message: {
          content: [
            { type: "text", text: "Hello," },
            { type: "text", text: " the 10-cell option is available." }
          ]
        }
      }
    ]
  });

  assert.equal(text, "Hello, the 10-cell option is available.");
});

test("describeEmptyChatCompletion explains empty reasoning-only responses", () => {
  const message = describeEmptyChatCompletion({
    choices: [
      {
        finish_reason: "stop",
        message: {
          reasoning_content: "I should translate this sentence."
        }
      }
    ]
  });

  assert.match(message, /思考内容但没有最终译文/);
});

test("parseCustomerTranslation reads strict JSON output", () => {
  const parsed = parseCustomerTranslation('{"precise":"你们能做 1000 件吗？","reading":"客户在确认数量可做性，语气比较急。"}');

  assert.deepEqual(parsed, {
    precise: "你们能做 1000 件吗？",
    reading: "客户在确认数量可做性，语气比较急。"
  });
});

test("parseCustomerTranslation falls back to labeled Chinese text", () => {
  const parsed = parseCustomerTranslation([
    "精准翻译：你们能给最好的报价吗？",
    "客户解读：客户在砍价，希望你给更低价格。"
  ].join("\n"));

  assert.equal(parsed.precise, "你们能给最好的报价吗？");
  assert.equal(parsed.reading, "客户在砍价，希望你给更低价格。");
});
