const test = require("node:test");
const assert = require("node:assert");
require("../src/shared/catalog.js");
const { searchCatalog, specText } = globalThis.WorkbenchCatalog;

const fan = { model: "F05", category: "风扇", unit: "set", pcsPerCtn: "16", price: "40", cost: "31", desc: "",
  components: [{ type: "included", name: "Rotating Fan", cn: "摇头扇" }, { type: "addon", name: "Solar Panel" }] };

test("多个关键词都命中才算，能搜中文部件备注", () => {
  assert.equal(searchCatalog([fan], "f05 摇头").length, 1);
  assert.equal(searchCatalog([fan], "f05 灯").length, 0);
  assert.equal(searchCatalog([fan], "").length, 1);
});

test("发给客户的规格只含标配和包装，不含价格成本", () => {
  const text = specText(fan);
  assert.equal(text, "Art No.: F05\nRotating Fan × 1\nPacking: 16 SET/CTN");
});
