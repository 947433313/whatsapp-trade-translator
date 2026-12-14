// 浏览器侧边栏里的产品库：搜型号、发图片、插入规格。发送永远由人按
(function () {
  const input = document.querySelector("input[type=search]");
  const list = document.querySelector(".list");
  const statusEl = document.querySelector(".status");

  // 交给当前的 WhatsApp 标签页去放进聊天框
  async function toChat(message) {
    const tabs = await chrome.tabs.query({ url: "https://web.whatsapp.com/*" });
    const current = await chrome.windows.getCurrent();
    const tab = tabs.find(t => t.active && t.windowId === current.id) || tabs.find(t => t.active) || tabs[0];
    if (!tab) throw new Error("没有打开 WhatsApp 网页");
    let res;
    try {
      res = await chrome.tabs.sendMessage(tab.id, message);
    } catch (e) {
      throw new Error("连不上 WhatsApp 页面，请刷新它再试");
    }
    if (!res?.ok) throw new Error(res?.error || "没有放进去，请看聊天框旁的提示");
    return res;
  }
  window.wbToChat = toChat;


  function status(text, isError) {
    statusEl.textContent = text;
    statusEl.classList.toggle("error", Boolean(isError));
  }
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  async function ask(message) {
    try {
      const res = await chrome.runtime.sendMessage(message);
      if (!res?.ok) throw new Error(res?.error || "扩展没有响应");
      return res;
    } catch (error) {
      throw new Error(/context invalidated/i.test(error.message) ? "扩展刚更新过，请刷新 WhatsApp 页面" : error.message);
    }
  }

  async function remember(id) {
    const { wbRecent = [] } = await chrome.storage.local.get(["wbRecent"]);
    await chrome.storage.local.set({ wbRecent: [id, ...wbRecent.filter(x => x !== id)].slice(0, 30) });
  }

  async function zoom(productId, image, fallback) {
    const overlay = el("div", "zoom");
    const img = el("img");
    img.src = image.thumb || fallback;
    overlay.append(img);
    overlay.addEventListener("click", () => overlay.remove());
    document.body.append(overlay);
    try {
      const res = await ask({ type: "CATALOG_FILES", productId, mediaIds: [image.id] });
      if (res.files[0]) img.src = res.files[0].dataUrl;
    } catch (error) {
      status(error.message, true);
    }
  }

  function card(p) {
    const box = el("div", "card");
    const title = el("div", "row");
    title.style.marginTop = "0";
    title.append(el("b", "", p.model), el("span", "", p.category),
      p.parts.length ? el("span", "", "勾配置定价") : p.price ? el("span", "", `卖价 ${p.price}`) : el("span", "warn", "缺价格"),
      el("span", "", p.pcsPerCtn ? `${p.pcsPerCtn}/箱` : ""));
    const partList = el("div", "parts");
    const countBoxes = new Map();
    const countOf = name => Math.max(1, parseInt(countBoxes.get(name)?.value, 10) || 1);
    const counts = () => Object.fromEntries(chosen().map(name => [name, countOf(name)]));
    const chosen = () => partBoxes.filter(c => c.checked).map(c => c.value);
    const currentSpec = () => p.parts.length ? (chosen().length ? WorkbenchAssist.specFor(p, chosen(), counts()) : "") : p.spec;
    const partBoxes = p.parts.map(part => {
      const label = el("label", "part");
      const check = el("input");
      check.type = "checkbox";
      check.value = part.name;
      label.append(check, el("span", "", `${part.cn || part.name}${part.cn ? `（${part.name}）` : ""}`),
        el("span", "cost", String(part.cost).trim() ? `本¥${part.cost}` : "本—"),
        el("b", "", String(part.sell).trim() ? `¥${part.sell}` : ""));
      const count = el("input", "count");
      count.type = "number";
      count.min = "1";
      count.value = "1";
      count.title = "个数";
      countBoxes.set(part.name, count);
      // 改个数就自动勾上
      count.addEventListener("input", () => {
        check.checked = true;
        check.dispatchEvent(new Event("change"));
      });
      label.append(el("span", "times", "×"), count);
      return { check, label };
    }).map(({ check, label }) => {
      partList.append(label);
      return check;
    });
    box.append(title, p.parts.length ? partList : el("div", "spec", p.spec));

    const pics = el("div", "row");
    const checks = p.images.map((image, i) => {
      const label = el("span", "pic");
      const img = el("img");
      img.addEventListener("click", () => zoom(p.id, image, p.cover));
      img.src = image.thumb || p.cover;
      img.alt = image.name;
      img.title = image.hasFile ? image.name : `${image.name}（缺原图）`;
      if (!image.hasFile) label.style.opacity = "0.45";
      const check = el("input");
      check.type = "checkbox";
      check.value = image.id;
      check.checked = p.images.some(x => x.main) ? image.main : i === 0;
      label.append(img, check);
      pics.append(label);
      return check;
    });
    if (!p.images.length && p.cover) {
      const label = el("span", "pic");
      const img = el("img");
      img.src = p.cover;
      label.append(img);
      pics.append(label);
    }
    box.append(pics);
    if (p.images.some(x => !x.hasFile)) {
      box.append(el("div", "warn", p.cover ? "浅色图片缺原图，只能发单据主图（清晰度较低）" : "缺原图，请在工作台重新拖入"));
    }

    const buttons = el("div", "row");
    const send = el("button", "go", "发图片");
    send.type = "button";
    send.disabled = !p.images.length && !p.cover;
    send.addEventListener("click", async () => {
      const mediaIds = checks.filter(c => c.checked).map(c => c.value);
      if (checks.length && !mediaIds.length) { status("请先勾选图片", true); return; }
      send.disabled = true;
      try {
        const res = await ask({ type: "CATALOG_FILES", productId: p.id, mediaIds });
        if (!res.files.length) throw new Error("这款产品没有可发的图片，请在工作台重新拖入原图");
        await toChat({ type: "WB_ATTACH", files: res.files });
        await remember(p.id);
        status(res.lowRes ? "缺原图，放进预览的是单据主图，请检查后再发" : "图片已放进预览，请检查后自己点发送", res.lowRes);
      } catch (error) {
        status(error.message, true);
      } finally {
        send.disabled = false;
      }
    });
    const spec = el("button", "", "插入规格");
    spec.type = "button";
    spec.addEventListener("click", async () => {
      if (!currentSpec()) { status("请先勾选配置", true); return; }
      try {
        await toChat({ type: "WB_INSERT", text: currentSpec() });
        await remember(p.id);
        status("规格已填进输入框，发送前请检查");
      } catch (error) {
        status(error.message, true);
      }
    });
    const copy = el("button", "", "复制规格");
    copy.type = "button";
    copy.addEventListener("click", () => {
      if (!currentSpec()) { status("请先勾选配置", true); return; }
      navigator.clipboard.writeText(currentSpec()).then(() => status("已复制"), () => status("复制失败", true));
    });
    buttons.append(send, spec, copy);
    box.append(buttons);

    const quoteRow = el("div", "row");
    const price = el("input", "qty");
    price.type = "number";
    price.min = "0";
    price.step = "0.01";
    price.placeholder = "单价¥";
    if (!p.parts.length) price.value = parseFloat(p.price) > 0 ? p.price : "";
    const qty = el("input", "qty");
    qty.type = "number";
    qty.min = "1";
    qty.placeholder = "数量";
    const add = el("button", "", "加入报价");
    add.type = "button";
    // 成本只在这里给自己看，不进规格和报价
    const profit = el("div", "cost");
    const showCost = () => {
      const picked = p.parts.filter(x => chosen().includes(x.name));
      if (p.parts.length && !picked.length) { profit.textContent = ""; return; }
      const costs = (p.parts.length ? picked.map(x => parseFloat(x.cost) * countOf(x.name)) : [parseFloat(p.cost)]);
      const known = costs.filter(n => n >= 0);
      const total = known.reduce((sum, n) => sum + n, 0);
      const unfilled = costs.length - known.length;
      const sell = parseFloat(price.value);
      profit.textContent = !known.length ? "成本未填"
        : unfilled ? `成本至少 ¥${total.toFixed(2)}（${unfilled} 项没填）`
        : `成本 ¥${total.toFixed(2)}${sell > 0 ? ` · 利润 ¥${(sell - total).toFixed(2)}（${Math.round((sell - total) / sell * 100)}%）` : ""}`;
    };
    price.addEventListener("input", showCost);
    showCost();
    const comboKey = () => [p.id, ...chosen().map(name => countOf(name) > 1 ? `${name}×${countOf(name)}` : name)].join("|");
    // 单价：这个组合以前填过就用记住的价，否则按部件相加
    partBoxes.forEach(check => check.addEventListener("change", async () => {
      const { wbCombo = {} } = await chrome.storage.local.get(["wbCombo"]);
      price.value = wbCombo[comboKey()] || WorkbenchAssist.partsPrice(p.parts, chosen(), counts());
      showCost();
    }));
    add.addEventListener("click", async () => {
      const count = Number(qty.value);
      if (p.parts.length && !chosen().length) { status("请先勾选配置", true); return; }
      if (!(parseFloat(price.value) > 0)) { status("缺价格：请填单价", true); return; }
      if (!Number.isInteger(count) || count <= 0) { status("请先填数量", true); return; }
      const { wbCombo = {} } = await chrome.storage.local.get(["wbCombo"]);
      if (p.parts.length) await chrome.storage.local.set({ wbCombo: { ...wbCombo, [comboKey()]: price.value } });
      quote.set(comboKey(), { key: comboKey(), id: p.id, model: p.model, parts: chosen(), counts: counts(), price: price.value, unit: p.unit, pcsPerCtn: p.pcsPerCtn, qty: count });
      saveQuote();
      status("");
      renderQuote();
    });
    quoteRow.append(price, qty, add);
    box.append(profit);
    box.append(quoteRow);
    return box;
  }

  let ticket = 0;
  // 产品没变就沿用原来的卡片，勾选、个数、单价和数量不会丢
  const cards = new Map();
  function cardFor(p) {
    const sig = JSON.stringify(p);
    if (cards.get(p.id)?.sig !== sig) cards.set(p.id, { sig, node: card(p) });
    return cards.get(p.id).node;
  }
  async function search() {
    const mine = ++ticket;
    try {
      const res = await ask({ type: "CATALOG_SEARCH", query: input.value });
      const { wbRecent = [] } = await chrome.storage.local.get(["wbRecent"]);
      if (mine !== ticket) return;
      // 最近发过的排在前面
      const rank = p => (wbRecent.indexOf(p.id) + 1) || Infinity;
      list.replaceChildren(...res.products.sort((a, b) => rank(a) - rank(b) || 0).map(cardFor));
      status(!res.total ? "产品库还是空的，点浏览器右上角扩展图标打开工作台录入"
        : res.products.length ? "" : "没有找到");
    } catch (error) {
      if (mine === ticket) status(error.message, true);
    }
  }

  const quote = new Map();
  const byId = id => document.getElementById(id);

  // 汇率和工作台共用同一个设置
  const FX_KEY = "trade_fx_rate_v1";
  byId("quoteCurrency").value = localStorage.getItem("wb_quote_currency") || "RMB";
  byId("quoteRate").value = localStorage.getItem(FX_KEY) || "7.10";
  const money = () => ({ currency: byId("quoteCurrency").value, rate: Number(byId("quoteRate").value) });
  const quoteMessage = () => WorkbenchAssist.quoteText([...quote.values()], new Date(), money());
  ["quoteCurrency", "quoteRate"].forEach(id => byId(id).addEventListener("input", () => {
    localStorage.setItem("wb_quote_currency", money().currency);
    if (money().rate >= 0.1 && money().rate <= 100) localStorage.setItem(FX_KEY, String(money().rate));
    renderQuote();
  }));

  // 清单存起来，关掉侧边栏再打开还在
  const saveQuote = () => chrome.storage.local.set({ wbQuoteDraft: [...quote.values()] });
  chrome.storage.local.get(["wbQuoteDraft"]).then(({ wbQuoteDraft = [] }) => {
    wbQuoteDraft.forEach(item => { if (!quote.has(item.key)) quote.set(item.key, item); });
    renderQuote();
  });

  function renderQuote() {
    byId("quoteRateBox").hidden = money().currency !== "USD";
    byId("quoteBox").hidden = !quote.size;
    byId("quoteItems").replaceChildren(...[...quote.values()].map(item => {
      const row = el("div", "row");
      const remove = el("button", "", "移除");
      remove.type = "button";
      remove.addEventListener("click", () => { quote.delete(item.key); saveQuote(); renderQuote(); });
      row.append(el("span", "", `${item.model}${item.parts.length ? `（${item.parts.length} 件配置）` : ""} ¥${item.price} × ${item.qty}`), remove);
      return row;
    }));
    try {
      byId("quotePreview").textContent = quote.size ? quoteMessage() : "";
    } catch (error) {
      byId("quotePreview").textContent = error.message;
    }
  }

  byId("quoteInsert").addEventListener("click", async () => {
    try {
      const res = await toChat({ type: "WB_INSERT", text: quoteMessage() });
      const filled = "报价已填进输入框，核对后自己发送";
      if (!byId("quoteRecord").checked) { status(filled); return; }
      if (!res.chat) { status(`${filled}。没认出客户名，请到「跟进」里手动记`, true); return; }
      const { currency, rate } = money();
      const summary = [...quote.values()].map(i => `${i.model} ¥${i.price}×${i.qty}`).join("，");
      try {
        const name = await window.wbRecordQuote(res.chat, `报价：${summary}${currency === "USD" ? `（按 ${rate} 报美元）` : ""}`);
        status(`${filled}。已记到「${name}」，3 天后提醒跟进`);
      } catch (error) {
        status(`${filled}。跟进没记上：${error.message}`, true);
      }
    } catch (error) {
      status(error.message, true);
    }
  });
  byId("quoteSheet").addEventListener("click", async () => {
    await chrome.storage.local.set({ wbQuoteCurrency: money().currency, wbQuote: [...quote.values()].map(({ id, qty, price, parts, counts }) => ({ id, qty, price, parts, counts })) });
    chrome.tabs.create({ url: chrome.runtime.getURL("workbench/index.html#quote") });
  });
  byId("quoteClear").addEventListener("click", () => { quote.clear(); saveQuote(); renderQuote(); });

  document.querySelectorAll(".tabs button").forEach(button => button.addEventListener("click", () => {
    document.querySelectorAll(".tabs button").forEach(b => b.classList.toggle("on", b === button));
    document.querySelectorAll("section").forEach(sec => { sec.hidden = sec.id !== `tab-${button.dataset.tab}`; });
    if (button.dataset.tab === "follow") window.wbLoadCustomers();
  }));

  let timer = 0;
  input.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(search, 200); });
  window.addEventListener("focus", search);
  search();
})();
