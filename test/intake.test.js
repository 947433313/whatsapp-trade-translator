const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const js = fs.readFileSync(path.join(__dirname, "../workbench/intake.js"), "utf8");
const src = js.split("/* INTAKE-PURE-START */")[1].split("/* INTAKE-PURE-END */")[0];
const { parseProductTable, toScanPaths } = new Function(src + "return {parseProductTable, toScanPaths};")();

test("表格：认中英文表头、带换行的单元格、重复型号取最后一行", () => {
  const r = parseProductTable('型号\t卖价(元)\t规格\t颜色\r\nA-1\t￥1,200.5\t"line1\nline2"\t红\r\nB\t\t\t\r\na-1\t9\t\t\r\n\t5\t\t\r\n');
  assert.strictEqual(r.error, "");
  assert.deepStrictEqual(r.ignored, ["颜色"]);
  assert.deepStrictEqual(r.products, [{ model: "a-1", price: "9" }, { model: "B" }]);
  const first = parseProductTable('Art No.\tPrice\tDescription\nX\t$3\t"say ""hi""\nok"');
  assert.deepStrictEqual(first.products, [{ model: "X", price: "3", desc: 'say "hi"\nok' }]);
});

test("表格：没有型号列或只有表头时报错", () => {
  assert.match(parseProductTable("名称\t价格\nx\t1").error, /型号/);
  assert.match(parseProductTable("型号").error, /表头/);
});

test("拖入路径归到型号文件夹", () => {
  assert.deepStrictEqual(toScanPaths(["F05/a.jpg", "F05/b.jpg"]), ["product-assets/F05/a.jpg", "product-assets/F05/b.jpg"]);
  assert.deepStrictEqual(toScanPaths(["图库/F05/a.jpg", "图库/readme.jpg"]), ["product-assets/F05/a.jpg", ""]);
  assert.deepStrictEqual(toScanPaths(["x/product-assets/F05/a.jpg"]), ["x/product-assets/F05/a.jpg"]);
});

test("按文件内容识别格式，不靠后缀", () => {
  const { sniffExt } = new Function(src + "return {sniffExt};")();
  const b = s => Uint8Array.from(Buffer.from(s, "latin1"));
  assert.strictEqual(sniffExt(b("\xff\xd8\xff\xe0xxxxxxxx")), "jpg");
  assert.strictEqual(sniffExt(b("\x89PNG\r\n\x1a\nxxxx")), "png");
  assert.strictEqual(sniffExt(b("GIF89axxxxxx")), "gif");
  assert.strictEqual(sniffExt(b("RIFFxxxxWEBP")), "webp");
  assert.strictEqual(sniffExt(b("\0\0\0\x18ftypmp42")), "mp4");
  assert.strictEqual(sniffExt(b("\0\0\0\x18ftypheic")), "");
  assert.strictEqual(sniffExt(b("garbage-bytes")), "");
});
