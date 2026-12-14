const test = require("node:test");
const assert = require("node:assert/strict");
const dom = require("../src/content/dom.js");

const node = (meta, text, parent = null) => ({
  parentElement: parent,
  textContent: text,
  getAttribute: name => (name === "data-pre-plain-text" ? meta : null)
});

test("list lines inside a message are not treated as messages of their own", () => {
  const message = node("[16:55, 12/14/2026] Me: ", "QUOTATION Color gift box Charger");
  const bullet = node("• ", "Color gift box", message);
  const numbered = node("[ ] ", "Charger", message);
  const orphan = node("- ", "Charger");
  const root = { querySelectorAll: () => [message, bullet, numbered, orphan] };
  assert.deepEqual(dom.getVisibleMessageItems(root, 0).map(item => item.node), [message]);
});
