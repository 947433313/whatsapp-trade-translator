// WhatsApp 页面读不到扩展里的数据库，由后台代读。成本价永远不传给网页
(function () {
  const request = req => new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

  async function readStore(name, key) {
    const db = await request(indexedDB.open("TradeWorkbenchDB"));
    try {
      if (!db.objectStoreNames.contains(name)) return key === undefined ? [] : undefined;
      const store = db.transaction(name, "readonly").objectStore(name);
      return await request(key === undefined ? store.getAll() : store.get(key));
    } finally {
      db.close();
    }
  }

  const images = p => (p.media || []).filter(m => m.kind === "image");
  const fileKey = m => String(m.relPath || "").replace(/\\/g, "/").toLowerCase();

  async function search(query) {
    const all = (await readStore("products")).filter(p => p.model);
    return {
      total: all.length,
      products: WorkbenchCatalog.searchCatalog(all, query).map(p => ({
        id: p.id, model: p.model, category: p.category || "", price: p.price || "",
        pcsPerCtn: p.pcsPerCtn || "", unit: p.unit || "PCS", spec: WorkbenchCatalog.specText(p),
        images: images(p).map(m => ({ id: m.id, name: m.fileName, thumb: m.thumb || "", main: m.role === "main" })),
        cover: p.img || ""
      }))
    };
  }

  function toDataUrl(blob, buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return `data:${blob.type || "image/jpeg"};base64,${btoa(binary)}`;
  }

  async function files(productId, mediaIds) {
    const product = await readStore("products", productId);
    if (!product) throw new Error("产品已不存在，请重新搜索");
    const out = [];
    const missing = [];
    let size = 0;
    for (const media of images(product).filter(m => mediaIds.includes(m.id))) {
      const record = await readStore("files", fileKey(media));
      if (!record) { missing.push(media.fileName); continue; }
      size += record.blob.size;
      if (size > 30 * 1024 * 1024) throw new Error("一次选的图片超过 30MB，请少选几张");
      out.push({ name: record.name, mimeType: record.blob.type || "image/jpeg", dataUrl: toDataUrl(record.blob, await record.blob.arrayBuffer()) });
    }
    // 没有原图的老产品，退回用单据主图
    if (!mediaIds.length && /^data:image\//.test(product.img || "")) {
      out.push({ name: `${product.model.replace(/[^\w-]+/g, "_")}.jpg`, mimeType: "image/jpeg", dataUrl: product.img });
    }
    return { files: out, missing };
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || (message.type !== "CATALOG_SEARCH" && message.type !== "CATALOG_FILES")) return false;
    if (!sender.url?.startsWith("https://web.whatsapp.com/")) {
      sendResponse({ ok: false, error: "只能在 WhatsApp 页面使用" });
      return false;
    }
    const job = message.type === "CATALOG_SEARCH" ? search(message.query) : files(message.productId, message.mediaIds || []);
    job.then(result => sendResponse({ ok: true, ...result }))
      .catch(error => sendResponse({ ok: false, error: error.message }));
    return true;
  });
})();
