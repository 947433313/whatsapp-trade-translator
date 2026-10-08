const test = require("node:test");
const assert = require("node:assert/strict");

const {
  DEFAULT_MATERIAL_LIBRARY,
  normalizeMaterialLibrary,
  registerMaterialUse,
  sortMaterialItems
} = require("../src/shared/materials");

test("normalizeMaterialLibrary provides editable default phrase, image, and file groups", () => {
  const library = normalizeMaterialLibrary({});

  assert.equal(library.lastTab, DEFAULT_MATERIAL_LIBRARY.lastTab);
  assert.ok(library.phrases.length >= 3);
  assert.ok(library.imageGroups.length >= 1);
  assert.ok(library.fileGroups.length >= 1);
  assert.equal(library.phrases[0].type, "phrase");
  assert.equal(library.imageGroups[0].type, "imageGroup");
  assert.equal(library.fileGroups[0].type, "fileGroup");
});

test("normalizeMaterialLibrary keeps user materials and removes malformed records", () => {
  const library = normalizeMaterialLibrary({
    lastTab: "files",
    phrases: [
      { id: "p1", title: "催付款", body: "Please arrange the payment today.", category: "付款", useCount: "4" },
      { id: "bad", title: "", body: "" }
    ],
    imageGroups: [
      {
        id: "ig1",
        title: "风扇图片",
        category: "产品",
        files: [{ id: "img1", name: "fan.png", mimeType: "image/png", dataUrl: "data:image/png;base64,AA==" }]
      },
      { id: "empty", title: "空图组", files: [] }
    ],
    fileGroups: [
      {
        id: "fg1",
        title: "报价单",
        files: [{ id: "pdf1", name: "price.pdf", mimeType: "application/pdf", dataUrl: "data:application/pdf;base64,AA==" }]
      },
      { id: "empty-file", title: "空文件组", files: [] }
    ]
  });

  assert.deepEqual(library.phrases.map((item) => item.id), ["p1"]);
  assert.deepEqual(library.imageGroups.map((item) => item.id), ["ig1"]);
  assert.deepEqual(library.fileGroups.map((item) => item.id), ["fg1"]);
  assert.equal(library.phrases[0].useCount, 4);
  assert.equal(library.lastTab, "files");
});

test("registerMaterialUse updates usage memory without changing the selected tab", () => {
  const before = normalizeMaterialLibrary({
    lastTab: "images",
    phrases: [
      { id: "p1", title: "库存", body: "Let me check the stock first.", useCount: 1, lastUsedAt: 10 }
    ]
  });

  const after = registerMaterialUse(before, "phrase", "p1", 100);

  assert.equal(after.lastTab, "images");
  assert.equal(after.phrases[0].useCount, 2);
  assert.equal(after.phrases[0].lastUsedAt, 100);
});

test("sortMaterialItems places frequently and recently used items first", () => {
  const sorted = sortMaterialItems([
    { id: "new", title: "New", useCount: 1, lastUsedAt: 300 },
    { id: "popular", title: "Popular", useCount: 3, lastUsedAt: 10 },
    { id: "unused", title: "Unused", useCount: 0, lastUsedAt: 0 }
  ]);

  assert.deepEqual(sorted.map((item) => item.id), ["popular", "new", "unused"]);
});
