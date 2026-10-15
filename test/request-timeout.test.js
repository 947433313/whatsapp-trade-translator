const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../src/background/service-worker.js"), "utf8");
const start = source.indexOf("async function fetchChatCompletion(");
const end = source.indexOf("async function requestChatCompletion(", start);

test("a stalled API request times out instead of leaving translation busy forever", async () => {
  const context = vm.createContext({
    REQUEST_TIMEOUT_MS: 30000,
    AbortController,
    setTimeout: (callback) => setTimeout(callback, 1),
    clearTimeout,
    fetch: (_endpoint, options) => new Promise((_resolve, reject) => {
      options.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
    })
  });
  vm.runInContext(source.slice(start, end), context);

  await assert.rejects(
    Promise.race([
      context.fetchChatCompletion({ endpoint: "https://api.deepseek.com/chat/completions", apiKey: "test", body: {}, normalized: { model: "deepseek-flash" } }),
      new Promise((_resolve, reject) => setTimeout(() => reject(new Error("request never completed")), 50))
    ]),
    /请求超时/
  );
});
