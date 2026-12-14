const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

function read(file) {
  return fs.readFileSync(path.join(root, file), "utf8");
}

test("background uses OpenAI-compatible chat completions without Gemini helpers", () => {
  const worker = read("src/background/service-worker.js");

  assert.match(worker, /\/chat\/completions/);
  assert.match(worker, /Authorization/);
  assert.match(worker, /Bearer/);
  assert.doesNotMatch(worker, /gemini-api|generateContent|x-goog-api-key|buildModelCandidates/);
});

test("background loads custom prompt settings from storage", () => {
  const worker = read("src/background/service-worker.js");

  assert.match(worker, /targetLanguage/);
  assert.match(worker, /promptMode/);
  assert.match(worker, /customPrompt/);
});

test("background disables DeepSeek thinking mode for translation requests", () => {
  const worker = read("src/background/service-worker.js");

  assert.match(worker, /shouldDisableThinking/);
  assert.match(worker, /thinking/);
  assert.match(worker, /disabled/);
});

test("background supports API diagnostics from the options page", () => {
  const worker = read("src/background/service-worker.js");

  assert.match(worker, /TEST_API/);
  assert.match(worker, /testApiConnection/);
  assert.match(worker, /latencyMs/);
});

test("background retries transient translation failures once", () => {
  const worker = read("src/background/service-worker.js");

  assert.match(worker, /MAX_REQUEST_ATTEMPTS\s*=\s*2/);
  assert.match(worker, /shouldRetryRequest/);
  assert.match(worker, /await delay/);
});

test("background imports shared scripts with extension-root paths", () => {
  const worker = read("src/background/service-worker.js");

  assert.match(worker, /importScripts\(\s*"\/src\/shared\/prompt\.js"/);
  assert.match(worker, /"\/src\/shared\/response-parser\.js"/);
  assert.match(worker, /"\/src\/background\/attachment-bridge\.js"\s*\)/);
  assert.doesNotMatch(worker, /\.\.\/shared\//);
});

test("a draft reply carries the English and its Chinese meaning from one request", () => {
  require("../src/shared/draft-result.js");
  const parse = globalThis.WorkbenchDraftResult.parseDraftResult;
  assert.deepEqual(parse('```json\n{"english":"Hi boss","chinese":"老板好"}\n```'), { translation: "Hi boss", meaning: "老板好" });
  assert.deepEqual(parse('"Just plain English"'), { translation: "Just plain English", meaning: "" });
  assert.throws(() => parse('{"english":"cut off'), /格式/);
});
