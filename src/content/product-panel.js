// WhatsApp 页面右侧的「产品库」按钮，以及接收侧边栏指令
(function () {
  const actions = globalThis.WhatsAppTranslatorActions;
  if (!actions || document.getElementById("wb-product-tab")) return;

  const button = document.createElement("button");
  button.id = "wb-product-tab";
  button.type = "button";
  button.textContent = "产品库";
  // 放在右侧中部，避开下方的输入框和发送按钮
  button.style.cssText = "position:fixed; right:0; top:40%; z-index:2147483645; border:0; border-radius:8px 0 0 8px; background:#0f766e; color:#fff; padding:12px 7px; writing-mode:vertical-rl; cursor:pointer; font-size:13px;";
  button.addEventListener("click", () => {
    try {
      chrome.runtime.sendMessage({ type: "OPEN_PRODUCT_PANEL" });
    } catch (e) {
      alert("扩展刚更新过，请刷新 WhatsApp 页面");
    }
  });
  document.documentElement.appendChild(button);

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type !== "WB_INSERT" && message?.type !== "WB_ATTACH") return false;
    if (!actions.hasEditor()) {
      sendResponse({ ok: false, error: "请先打开一个聊天" });
      return false;
    }
    const job = message.type === "WB_INSERT" ? actions.insertText(message.text) : actions.attachFiles(message.files, "image");
    Promise.resolve(job).then(ok => sendResponse({ ok: Boolean(ok) }), error => sendResponse({ ok: false, error: error.message }));
    return true;
  });
})();
