const test = require("node:test");
const assert = require("node:assert/strict");

const {
  describeCaughtError,
  describeRuntimeError
} = require("../src/shared/runtime-error");

test("describeRuntimeError explains invalidated extension contexts in Chinese", () => {
  assert.equal(
    describeRuntimeError("Extension context invalidated."),
    "扩展刚刚重新加载，请刷新 WhatsApp Web 页面后再使用。"
  );
});

test("describeRuntimeError keeps a fallback for unknown runtime errors", () => {
  assert.equal(
    describeRuntimeError("Could not establish connection."),
    "Could not establish connection."
  );
  assert.equal(describeRuntimeError(""), "翻译失败。");
});

test("describeCaughtError explains synchronously thrown invalidated extension errors", () => {
  assert.equal(
    describeCaughtError(new Error("Extension context invalidated."), "上下文读取失败。"),
    "扩展刚刚重新加载，请刷新 WhatsApp Web 页面后再使用。"
  );
});
