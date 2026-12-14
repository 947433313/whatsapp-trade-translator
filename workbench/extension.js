// 仅扩展版需要的部分
(function () {
  const LAST_BACKUP = "trade_last_backup";
  const exportBtn = document.getElementById("btnExportBackup");
  exportBtn.addEventListener("click", () => localStorage.setItem(LAST_BACKUP, String(Date.now())));

  // 超过 7 天没备份就提醒：卸载扩展会删掉全部数据
  setTimeout(() => {
    const last = Number(localStorage.getItem(LAST_BACKUP)) || 0;
    const hasData = productsCache.length || customersCache.length || docRecordsCache.length;
    if (hasData && Date.now() - last > 7 * 86400000) {
      showToast("超过 7 天没备份了。卸载扩展会删除全部数据。", { label: "现在备份", onClick: () => exportBtn.click() });
    }
  }, 1500);

  if (typeof chrome === "undefined" || !chrome.storage) return;

  if (location.hash === "#quote") {
    window.wbReady.then(async () => {
      const { wbQuote, wbQuoteCurrency } = await chrome.storage.local.get(["wbQuote", "wbQuoteCurrency"]);
      await chrome.storage.local.remove(["wbQuote", "wbQuoteCurrency"]);
      history.replaceState(null, "", location.pathname);
      if (wbQuote?.length) window.wbStartQuote(wbQuote, wbQuoteCurrency);
    });
  }

  const settingsBtn = document.createElement("button");
  settingsBtn.className = "btn";
  settingsBtn.type = "button";
  settingsBtn.textContent = "WhatsApp 设置";
  settingsBtn.addEventListener("click", () => chrome.runtime.openOptionsPage());
  exportBtn.parentElement.appendChild(settingsBtn);

  // 翻译插件里已填过 API Key 的，工作台直接沿用
  chrome.storage.local.get(["apiKey", "baseUrl", "model"]).then(shared => {
    if (!shared.apiKey || getAiConfig().apiKey) return;
    saveAiConfig({ ...getAiConfig(), apiKey: shared.apiKey, ...(shared.baseUrl && { baseUrl: shared.baseUrl }), ...(shared.model && { model: shared.model, modelPro: "" }) });
    updateAiStatusBadge();
  });
})();
