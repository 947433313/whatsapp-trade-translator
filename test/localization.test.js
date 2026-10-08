const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

function read(file) {
  return fs.readFileSync(path.join(root, file), "utf8");
}

test("manifest uses Chinese extension text and configured icons", () => {
  const manifest = JSON.parse(read("manifest.json"));

  assert.equal(manifest.name, "WhatsApp 外贸翻译助手");
  assert.match(manifest.description, /中文草稿转目标语言/);
  assert.match(manifest.description, /客户外语消息转中文解读/);
  assert.equal(manifest.action.default_title, "WhatsApp 外贸翻译助手");
  assert.equal(manifest.commands["translate-draft"].description, "翻译当前 WhatsApp 草稿");
  assert.equal(manifest.icons["16"], "icons/icon-16.png");
  assert.equal(manifest.icons["48"], "icons/icon-48.png");
  assert.equal(manifest.icons["128"], "icons/icon-128.png");
});

test("manifest loads the DOM scheduler before the WhatsApp content script", () => {
  const manifest = JSON.parse(read("manifest.json"));
  const scripts = manifest.content_scripts[0].js;

  assert.ok(
    scripts.indexOf("src/shared/runtime-error.js") > scripts.indexOf("src/shared/prompt.js"),
    "runtime error helper should load after shared prompt helpers"
  );
  assert.ok(
    scripts.indexOf("src/shared/runtime-error.js") < scripts.indexOf("src/content/content-script.js"),
    "runtime error helper should load before content-script"
  );
  assert.ok(
    scripts.indexOf("src/content/dom-scheduler.js") > scripts.indexOf("src/content/dom.js"),
    "dom-scheduler should load after DOM helpers"
  );
  assert.ok(
    scripts.indexOf("src/content/dom-scheduler.js") < scripts.indexOf("src/content/content-script.js"),
    "dom-scheduler should load before content-script"
  );
});

test("options page is localized to Chinese", () => {
  const html = read("options/options.html");
  const script = read("options/options.js");

  assert.match(html, /<html lang="zh-CN">/);
  assert.match(html, /WhatsApp 外贸翻译助手/);
  assert.match(html, /API 密钥/);
  assert.match(html, /Base URL/);
  assert.match(html, /https:\/\/api\.deepseek\.com/);
  assert.match(html, /deepseek-flash/);
  assert.match(html, /中文草稿目标语言/);
  assert.match(html, /英语/);
  assert.match(html, /西班牙语/);
  assert.match(html, /阿拉伯语/);
  assert.match(html, /翻译风格/);
  assert.match(html, /提示词模式/);
  assert.match(html, /默认提示词 \+ 我的补充要求/);
  assert.match(html, /自定义提示词/);
  assert.match(html, /恢复默认提示词/);
  assert.doesNotMatch(html, /常用模型|自定义模型|gemini-flash-latest|gemini-2\.0-flash/);
  assert.doesNotMatch(script, /customModel/);
  assert.match(script, /promptMode/);
  assert.match(script, /customPrompt/);
  assert.match(script, /targetLanguage/);
  assert.doesNotMatch(html, /自定义语言/);
  assert.match(html, /连续按 3 次空格/);
  assert.match(html, /Chrome 快捷键页面/);
  assert.match(html, /测试 API/);
  assert.match(html, /检查 API Key、Base URL、模型名和响应速度/);
  assert.match(html, /隐私说明/);
  assert.match(html, /快捷素材/);
  assert.match(html, /常用话术/);
  assert.match(html, /图片组合/);
  assert.match(html, /文件组合/);
  assert.match(script, /设置已保存/);
  assert.match(script, /materialLibrary/);
  assert.match(script, /TEST_API/);
});

test("options page groups settings into a professional sidebar layout", () => {
  const html = read("options/options.html");
  const css = read("options/options.css");
  const script = read("options/options.js");

  assert.match(html, /class="settings-shell"/);
  assert.match(html, /class="settings-sidebar"/);
  assert.match(html, /data-section-target="quick-start"/);
  assert.match(html, /data-section-target="api"/);
  assert.match(html, /data-section-target="draft"/);
  assert.match(html, /data-section-target="messages"/);
  assert.match(html, /data-section-target="prompts"/);
  assert.match(html, /data-section-target="materials"/);
  assert.match(html, /data-section-target="advanced"/);
  assert.match(html, /id="quick-start"/);
  assert.match(html, /id="api"/);
  assert.match(html, /id="draft"/);
  assert.match(html, /id="messages"/);
  assert.match(html, /id="prompts"/);
  assert.match(html, /id="materials"/);
  assert.match(html, /id="advanced"/);
  assert.match(html, /API 状态/);
  assert.match(html, /输入翻译/);
  assert.match(html, /消息翻译/);
  assert.match(html, /快捷素材/);
  assert.match(html, /高级维护/);
  assert.match(css, /\.settings-shell/);
  assert.match(css, /\.settings-sidebar/);
  assert.match(css, /\.settings-panel/);
  assert.match(script, /data-section-target/);
});

test("content script exposes a hover material rail and compact popup styles", () => {
  const manifest = JSON.parse(read("manifest.json"));
  const scripts = manifest.content_scripts[0].js;
  const contentScript = read("src/content/content-script.js");
  const css = read("src/content/content.css");

  assert.ok(
    scripts.indexOf("src/shared/materials.js") > scripts.indexOf("src/shared/prompt.js"),
    "materials helper should load after prompt helpers"
  );
  assert.ok(
    scripts.indexOf("src/shared/materials.js") < scripts.indexOf("src/content/content-script.js"),
    "materials helper should load before content-script"
  );
  assert.match(contentScript, /MATERIAL_DOCK_ID/);
  assert.match(contentScript, /materialLibrary/);
  assert.match(contentScript, /registerMaterialUse/);
  assert.match(css, /#wgtt-material-dock/);
  assert.match(css, /\.wgtt-material-panel/);
  assert.match(css, /\.wgtt-material-rail/);
});

test("shortcut help copies the Chrome shortcut address instead of opening a blocked local URL", () => {
  const html = read("options/options.html");
  const script = read("options/options.js");

  assert.doesNotMatch(html, /href="chrome:\/\/extensions\/shortcuts"/);
  assert.match(html, /id="copyShortcutUrl"/);
  assert.match(script, /copyShortcutUrl/);
  assert.match(script, /navigator\.clipboard\.writeText\("chrome:\/\/extensions\/shortcuts"\)/);
});

test("materials settings are arranged as roomy editors with separate management lists", () => {
  const html = read("options/options.html");
  const css = read("options/options.css");

  assert.match(html, /class="material-editors"/);
  assert.match(html, /class="material-management"/);
  assert.match(css, /\.material-editors[\s\S]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(css, /\.material-editor--phrase[\s\S]*grid-column:\s*1\s*\/\s*-1/);
  assert.match(css, /\.material-management[\s\S]*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/);
  assert.doesNotMatch(css, /\.materials-layout\s*\{[^}]*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/);
});

test("material rail keeps the page quiet until hover by using an icon trigger", () => {
  const contentScript = read("src/content/content-script.js");
  const css = read("src/content/content.css");

  assert.match(contentScript, /aria-label="打开快捷素材"><\/button>/);
  assert.doesNotMatch(contentScript, />▦</);
  assert.match(css, /\.wgtt-material-trigger::before/);
  assert.match(css, /\.wgtt-material-icon::before/);
  assert.match(css, /#wgtt-material-dock[\s\S]*width:\s*min\(calc\(100vw - 180px\),\s*360px\)/);
  assert.match(css, /\.wgtt-material-rail[\s\S]*height:\s*10px/);
  assert.match(css, /\.wgtt-material-rail[\s\S]*right:\s*0/);
  assert.match(css, /\.wgtt-material-trigger[\s\S]*width:\s*28px/);
  assert.match(css, /\.wgtt-material-trigger[\s\S]*min-width:\s*0/);
  assert.match(css, /\.wgtt-material-trigger[\s\S]*bottom:\s*-9px/);
});

test("material image sending waits for WhatsApp preview before showing success", () => {
  const contentScript = read("src/content/content-script.js");

  assert.match(contentScript, /openWhatsAppAttachmentMenu/);
  assert.match(contentScript, /ATTACH_MATERIAL_FILES/);
  assert.match(contentScript, /snapshotWhatsAppAttachmentPreview/);
  assert.match(contentScript, /waitForWhatsAppAttachmentPreview/);
  assert.match(contentScript, /baselinePreview/);
  assert.match(contentScript, /ignoredNodes\.has\(node\)/);
  assert.match(contentScript, /node\.closest\(`#\$\{MATERIAL_DOCK_ID\}`\)/);
  assert.match(contentScript, /node\.closest\(`#\$\{ACTION_BAR_ID\}`\)/);
  assert.match(contentScript, /正在打开 WhatsApp 预览/);
  assert.match(contentScript, /已打开 WhatsApp 预览/);
  assert.match(contentScript, /尚未确认附件预览/);
  assert.doesNotMatch(contentScript, /已添加 \$\{fileRecords\.length\} 个素材到 WhatsApp 预览/);
});

test("material panel renders image thumbnails for image groups", () => {
  const contentScript = read("src/content/content-script.js");
  const css = read("src/content/content.css");

  assert.match(contentScript, /createMaterialThumbnailStrip/);
  assert.match(contentScript, /wgtt-material-thumb/);
  assert.match(contentScript, /file\.dataUrl/);
  assert.match(css, /\.wgtt-material-thumbs/);
  assert.match(css, /\.wgtt-material-thumb/);
  assert.match(css, /\.wgtt-material-thumb-more/);
});

test("bottom controls live on the material rail instead of the WhatsApp composer", () => {
  const contentScript = read("src/content/content-script.js");
  const css = read("src/content/content.css");

  assert.match(contentScript, /ACTION_BAR_ID/);
  assert.match(contentScript, /createActionBar/);
  assert.match(contentScript, /getActionBar/);
  assert.match(contentScript, /bar\.className = "wgtt-material-actions"/);
  assert.match(contentScript, /const actionBar = getActionBar\(dock\)/);
  assert.doesNotMatch(contentScript, /const actionBar = getActionBar\(footer\)/);
  assert.match(css, /#wgtt-action-bar/);
  assert.match(css, /\.wgtt-material-actions/);
  assert.match(css, /#wgtt-material-dock[\s\S]*width:\s*min\(calc\(100vw - 180px\),\s*360px\)/);
  assert.match(css, /#wgtt-action-bar[\s\S]*bottom:\s*-9px/);
  assert.match(css, /#wgtt-action-bar[\s\S]*height:\s*28px/);
  assert.match(css, /#wgtt-action-bar[\s\S]*opacity:\s*1/);
  assert.match(css, /#wgtt-material-dock\[data-hover="true"\] #wgtt-action-bar/);
  assert.match(css, /#wgtt-material-dock\[data-hover="true"\] \.wgtt-material-trigger/);
  assert.match(css, /#wgtt-status[\s\S]*position:\s*static/);
  assert.match(css, /#wgtt-status:empty[\s\S]*display:\s*none/);
  assert.match(css, /#wgtt-translate-button[\s\S]*position:\s*static/);
  assert.match(css, /#wgtt-translate-button[\s\S]*width:\s*24px/);
  assert.match(css, /#wgtt-material-dock\[data-hover="true"\] #wgtt-translate-button[\s\S]*width:\s*42px/);
  assert.match(css, /#wgtt-translate-button[\s\S]*box-shadow:\s*none/);
  assert.match(css, /#wgtt-translate-all-button[\s\S]*position:\s*static/);
  assert.match(css, /#wgtt-translate-all-button[\s\S]*width:\s*24px/);
  assert.match(css, /#wgtt-material-dock\[data-hover="true"\] #wgtt-translate-all-button[\s\S]*width:\s*70px/);
  assert.match(css, /#wgtt-translate-all-button[\s\S]*box-shadow:\s*none/);
  assert.match(css, /#wgtt-cancel-all-button[\s\S]*position:\s*static/);
  assert.match(css, /#wgtt-cancel-all-button[\s\S]*width:\s*24px/);
  assert.match(css, /#wgtt-material-dock\[data-hover="true"\] #wgtt-cancel-all-button[\s\S]*width:\s*70px/);
  assert.match(css, /#wgtt-cancel-all-button[\s\S]*box-shadow:\s*none/);
});

test("options page uses a centered square app-window layout", () => {
  const html = read("options/options.html");
  const css = read("options/options.css");

  assert.match(html, /class="settings-dialog"/);
  assert.match(css, /html[\s\S]*min-width:\s*780px/);
  assert.match(css, /html[\s\S]*min-height:\s*640px/);
  assert.match(css, /body[\s\S]*min-width:\s*780px/);
  assert.match(css, /body[\s\S]*min-height:\s*640px/);
  assert.match(css, /\.settings-dialog/);
  assert.match(css, /width:\s*min\(calc\(100vw - 32px\),\s*940px\)/);
  assert.match(css, /height:\s*min\(calc\(100vh - 32px\),\s*760px\)/);
  assert.match(css, /aspect-ratio:\s*1\s*\/\s*0\.82/);
  assert.match(css, /\.settings-main[\s\S]*overflow:\s*hidden/);
  assert.match(css, /\.panel-scroll[\s\S]*overflow-y:\s*auto/);
  assert.match(css, /\.save-bar[\s\S]*position:\s*static/);
  assert.doesNotMatch(css, /min-height:\s*100vh/);
});

test("message translation panel uses compact dark WhatsApp-style treatment", () => {
  const css = read("src/content/content.css");

  assert.match(css, /\.wgtt-message-translation[\s\S]*padding:\s*7px 9px/);
  assert.match(css, /\.wgtt-message-translation[\s\S]*rgba\(23,\s*37,\s*35,\s*0\.94\)/);
  assert.match(css, /\.wgtt-message-translation[\s\S]*radial-gradient/);
  assert.match(css, /\.wgtt-message-translation-line \+ \.wgtt-message-translation-line[\s\S]*margin-top:\s*5px/);
  assert.match(css, /\.wgtt-message-translation-line \+ \.wgtt-message-translation-line[\s\S]*padding-top:\s*5px/);
  assert.match(css, /\.wgtt-message-translation-line--precise[\s\S]*line-height:\s*1\.35/);
  assert.match(css, /\.wgtt-message-translation-line--reading[\s\S]*line-height:\s*1\.42/);
});

test("README is localized and icon files exist", () => {
  const readme = read("README.md");

  assert.match(readme, /# WhatsApp 外贸翻译助手/);
  assert.match(readme, /本地安装/);
  assert.match(readme, /不会自动发送消息/);

  ["16", "32", "48", "128"].forEach((size) => {
    const iconPath = path.join(root, "icons", `icon-${size}.png`);
    assert.ok(fs.existsSync(iconPath), `missing icon-${size}.png`);
    assert.ok(fs.statSync(iconPath).size > 100, `icon-${size}.png is empty`);
  });
});
