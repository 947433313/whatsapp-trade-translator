const test = require("node:test");
const assert = require("node:assert/strict");
require("../src/shared/assist.js");
const { quoteText, advisorPrompt, scrub } = globalThis.WorkbenchAssist;

test("quote is laid out as a titled list with a bold total", () => {
  const text = quoteText([{ model: "F05", price: "40.7", unit: "set", qty: 160, pcsPerCtn: "16" }, { model: "B1", price: "2", qty: 10 }], new Date(2026, 11, 14));
  assert.equal(text, "*QUOTATION*\nDate: 14 Dec 2026\n\n*1. F05*\n\nUnit price: RMB 40.70 / SET\nQuantity: 160 SET = 10 CTN\nPacking: 16 SET/CTN\nAmount: RMB 6,512.00\n\n*2. B1*\n\nUnit price: RMB 2.00 / PCS\nQuantity: 10 PCS\nAmount: RMB 20.00\n\n━━━━━━━━━━━━\n*TOTAL: RMB 6,532.00*");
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

const ly = { model: "LY-01", unit: "set", pcsPerCtn: "16", desc: "8\" Fan\nStrong wind", parts: [
  { name: "8\" Fan", sell: "20" }, { name: "8\" Oscillating Fan", sell: "24" }, { name: "Battery 12000mAh", sell: "15.5" }, { name: "Color box", sell: "" }] };

test("spec lists only the chosen parts plus other description lines", () => {
  const { specFor } = globalThis.WorkbenchAssist;
  assert.equal(specFor(ly, ["8\" Fan", "Battery 12000mAh"]),
    "Art No.: LY-01\nStrong wind\n8\" Fan × 1\nBattery 12000mAh × 1\nPacking: 16 SET/CTN");
});

test("unit price is the sum of chosen parts, unknown if any part has no price", () => {
  const { partsPrice } = globalThis.WorkbenchAssist;
  assert.equal(partsPrice(ly.parts, ["8\" Fan", "Battery 12000mAh"]), "35.50");
  assert.equal(partsPrice(ly.parts, ["8\" Fan", "Color box"]), "");
  assert.equal(partsPrice(ly.parts, []), "");
});

test("chosen parts are listed one per line", () => {
  const text = quoteText([{ model: "LY-01", parts: ["8\" Fan", "Battery  12000mAh"], price: "35.5", unit: "set", qty: 16, pcsPerCtn: "16" }]);
  assert.match(text, /\*1\. LY-01\*\n• 8" Fan\n• Battery 12000mAh\n\nUnit price: RMB 35\.50 \/ SET/);
});

test("USD quote converts the unit price once and totals from it", () => {
  const text = quoteText([{ model: "F05", price: "53", qty: 160, unit: "pcs" }], new Date(2026, 11, 14), { currency: "USD", rate: 7.1 });
  assert.match(text, /Unit price: USD 7\.46 \/ PCS/);
  assert.match(text, /\*TOTAL: USD 1,193\.60\*/);
  assert.throws(() => quoteText([{ model: "F05", price: "53", qty: 1 }], new Date(), { currency: "USD", rate: 0 }), /汇率/);
});

test("part counts flow into price, spec and quote", () => {
  const { specFor, partsPrice } = globalThis.WorkbenchAssist;
  const counts = { "Battery 12000mAh": 2 };
  assert.equal(partsPrice(ly.parts, ["8\" Fan", "Battery 12000mAh"], counts), "51.00");
  assert.match(specFor(ly, ["8\" Fan", "Battery 12000mAh"], counts), /8" Fan × 1\nBattery 12000mAh × 2/);
  assert.match(quoteText([{ model: "LY-01", parts: ["8\" Fan", "Battery 12000mAh"], counts, price: "51", qty: 1 }]), /• 8" Fan\n• Battery 12000mAh × 2\n/);
});
