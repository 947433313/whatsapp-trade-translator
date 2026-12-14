const test = require("node:test");
const assert = require("node:assert/strict");
const m = require("../src/shared/materials.js");

test("pinned phrases stay above more used ones and survive saving", () => {
  const library = m.normalizeMaterialLibrary({ phrases: [
    { id: "a", title: "A", body: "a", useCount: 9 },
    { id: "b", title: "B", body: "b", pinned: true },
    { id: "c", title: "C", body: "c", useCount: 2 }
  ] });
  assert.deepEqual(m.sortMaterialItems(library.phrases).map(p => p.id), ["b", "a", "c"]);
  assert.equal(m.normalizeMaterialLibrary(m.registerMaterialUse(library, "phrase", "b")).phrases[1].pinned, true);
});
