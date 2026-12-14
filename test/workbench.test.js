const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const dir = path.join(__dirname, "../workbench");
const html = fs.readFileSync(path.join(dir, "index.html"), "utf8");
const js = fs.readFileSync(path.join(dir, "workbench.js"), "utf8");

test("工作台页面符合扩展限制：没有内嵌脚本和 on* 属性", () => {
  assert.doesNotMatch(html, /<script>/);
  assert.doesNotMatch(html, /<[^>]+\son[a-z]+=/);
});

test("仓库里不含任何公司默认资料", () => {
  const block = js.split("/* COMPANY-START */")[1].split("/* COMPANY-END */")[0];
  assert.doesNotMatch(block, /: "[^"]+"/);
  assert.doesNotMatch(html + js, /lingyuan|灵源|TRIPPLE|EASYLIFE/i);
});

test("跟进清单：未收款排在最前，暂缓不提醒", () => {
  const src = js.split("/* WB-PURE-START */")[1].split("/* WB-PURE-END */")[0];
  const { buildFollowupList } = new Function(src + "return {buildFollowupList};")();
  const now = Date.parse("2026-12-14T12:00");
  const list = buildFollowupList(
    [{ id: "a", name: "a", stage: "新询盘", updatedAt: now - 3 * 86400000 }, { id: "b", name: "b", stage: "暂缓", updatedAt: 1 }],
    [{ customerId: "b", payStatus: "deposit_paid", totalAmount: 10, paidAmount: "4" }],
    now
  );
  assert.deepStrictEqual(list.map(x => [x.customerName, x.kind]), [["b", "receivable"], ["a", "stale"]]);
});

test("打开就是今日首页，不先闪出单据页", () => {
  assert.match(html, /<body class="view-today">/);
  assert.match(html, /view-tab active" id="tabViewToday"/);
});
