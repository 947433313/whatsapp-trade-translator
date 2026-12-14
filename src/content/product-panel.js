// 接收侧边栏「产品库」发来的指令（打开按钮在聊天框上方的工具栏里）
(function () {
  const actions = globalThis.WhatsAppTranslatorActions;
  if (!actions) return;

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
