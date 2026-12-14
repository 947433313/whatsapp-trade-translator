const test = require("node:test");
const assert = require("node:assert/strict");
require("../src/shared/assist.js");
const { quoteText, advisorPrompt, scrub } = globalThis.WorkbenchAssist;

test("quote uses library prices, totals and cartons", () => {
  const text = quoteText([{ model: "F05", price: "40.7", unit: "set", qty: 160, pcsPerCtn: "16" }, { model: "B1", price: "2", qty: 10 }]);
  assert.equal(text, "Quotation (RMB)\nF05: 40.70 RMB/SET x 160 = 6,512.00 RMB (10 CTN)\nB1: 2.00 RMB/PCS x 10 = 20.00 RMB\nTotal: 6,532.00 RMB");
});

test("a missing price or quantity can never be quoted", () => {
  assert.throws(() => quoteText([{ model: "X", price: "", qty: 5 }]), /缺价格/);
  assert.throws(() => quoteText([{ model: "X", price: "3", qty: 0 }]), /数量/);
});

test("phone numbers and emails are removed, prices stay", () => {
  assert.equal(scrub("call +234 803 123 4567 or a@b.com, 43 RMB x 1600"), "call [电话] or [邮箱], 43 RMB x 1600");
});

test("advisor question carries the scene, the business and the scrubbed message", () => {
  const prompt = advisorPrompt("bargain", "too expensive, a@b.com", { bizProducts: "太阳能风扇" });
  assert.match(prompt, /三种回复/);
  assert.match(prompt, /太阳能风扇/);
  assert.match(prompt, /too expensive, \[邮箱\]/);
});
