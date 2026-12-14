const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const requiredFiles = [
  "manifest.json",
  "src/shared/prompt.js",
  "src/shared/materials.js",
  "src/shared/response-parser.js",
  "src/background/service-worker.js",
  "src/content/dom.js",
  "src/content/space-trigger.js",
  "src/content/content-script.js",
  "src/content/content.css",
  "src/content/product-panel.js",
  "src/shared/catalog.js",
  "sidepanel/panel.html",
  "sidepanel/panel.js",
  "sidepanel/advisor.js",
  "sidepanel/follow.js",
  "src/shared/assist.js",
  "src/background/catalog-bridge.js",
  "options/options.html",
  "options/options.js",
  "options/options.css",
  "workbench/index.html",
  "workbench/workbench.js",
  "workbench/extension.js",
  "workbench/intake.js",
  "workbench/ui.js",
  "src/shared/draft-result.js",
  "options/eval.html",
  "options/eval.js",
  "workbench/ui.css",
  "README.md"
];

for (const file of requiredFiles) {
  const fullPath = path.join(root, file);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Missing required file: ${file}`);
  }
}

const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));

if (manifest.manifest_version !== 3) {
  throw new Error("manifest.json must use Manifest V3.");
}
if (!manifest.content_scripts?.[0]?.matches?.includes("https://web.whatsapp.com/*")) {
  throw new Error("WhatsApp Web content script match is missing.");
}
if (!manifest.host_permissions?.includes("<all_urls>")) {
  throw new Error("OpenAI-compatible API host permission is missing.");
}
if (!manifest.commands?.["translate-draft"]) {
  throw new Error("Shortcut command is missing.");
}

const background = fs.readFileSync(path.join(root, "src/background/service-worker.js"), "utf8");
if (!background.includes("chrome.storage.local.get([\"apiKey\"]")) {
  throw new Error("API key must be read from chrome.storage.local.");
}
if (/chrome\.storage\.local\.set\([^)]*draftText/s.test(background)) {
  throw new Error("Draft text must not be stored.");
}

console.log("Extension structure looks valid.");
