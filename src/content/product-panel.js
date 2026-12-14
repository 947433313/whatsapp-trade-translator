// WhatsApp 右侧的产品面板：搜型号、发图片、插入规格。发送永远由人按
(function () {
  const actions = globalThis.WhatsAppTranslatorActions;
  if (!actions || document.getElementById("wb-product-panel")) return;

  const host = document.createElement("div");
  host.id = "wb-product-panel";
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `<style>
    * { box-sizing:border-box; font-family:system-ui,-apple-system,sans-serif; }
    .tab { position:fixed; right:0; top:45%; z-index:2147483647; border:0; border-radius:8px 0 0 8px; background:#0f766e; color:#fff; padding:12px 7px; writing-mode:vertical-rl; cursor:pointer; font-size:13px; }
    .panel { position:fixed; right:0; top:0; bottom:0; width:320px; z-index:2147483647; background:#f8fafc; border-left:1px solid #cbd5e1; display:none; flex-direction:column; color:#0f172a; }
    .panel.open { display:flex; }
    .head { display:flex; gap:6px; padding:10px; border-bottom:1px solid #e2e8f0; }
    input[type=search] { flex:1; padding:8px; border:1px solid #cbd5e1; border-radius:8px; font-size:13px; }
    button { cursor:pointer; border:1px solid #cbd5e1; background:#fff; border-radius:6px; padding:5px 9px; font-size:12px; color:#0f172a; }
    button.go { background:#0f766e; border-color:#0f766e; color:#fff; }
    .status { padding:6px 10px; font-size:12px; color:#475569; min-height:26px; }
    .status.error { color:#b91c1c; }
    .list { flex:1; overflow:auto; padding:0 10px 10px; }
    .card { background:#fff; border:1px solid #e2e8f0; border-radius:10px; padding:9px; margin-bottom:8px; font-size:12px; }
    .row { display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin-top:6px; }
    .spec { white-space:pre-wrap; color:#64748b; max-height:64px; overflow:auto; margin-top:4px; }
    .pic { position:relative; width:56px; height:56px; }
    .pic img { width:100%; height:100%; object-fit:cover; border-radius:6px; border:1px solid #e2e8f0; }
    .pic input { position:absolute; left:2px; top:2px; margin:0; }
    .warn { color:#b91c1c; font-weight:600; }
  </style>
  <button class="tab" type="button">产品库</button>
  <aside class="panel">
    <div class="head"><input type="search" placeholder="搜型号 / 规格"><button type="button" class="close">收起</button></div>
    <div class="status"></div>
    <div class="list"></div>
  </aside>`;
  document.documentElement.appendChild(host);

  const panel = root.querySelector(".panel");
  const input = root.querySelector("input[type=search]");
  const list = root.querySelector(".list");
  const statusEl = root.querySelector(".status");
  // WhatsApp 有全局快捷键，面板里打字不能传出去
  ["keydown", "keyup", "keypress", "paste"].forEach(type => host.addEventListener(type, e => e.stopPropagation()));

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

  function card(p) {
    const box = el("div", "card");
    const title = el("div", "row");
    title.style.marginTop = "0";
    title.append(el("b", "", p.model), el("span", "", p.category),
      p.price ? el("span", "", `卖价 ${p.price}`) : el("span", "warn", "缺价格"),
      el("span", "", p.pcsPerCtn ? `${p.pcsPerCtn}/箱` : ""));
    box.append(title, el("div", "spec", p.spec));

    const pics = el("div", "row");
    const checks = p.images.map((image, i) => {
      const label = el("label", "pic");
      const img = el("img");
      img.src = image.thumb || p.cover;
      img.alt = image.name;
      img.title = image.name;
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
        if (res.missing.length) throw new Error(`原图不在扩展里：${res.missing.join("、")}。请在工作台重新拖入`);
        const ok = await actions.attachFiles(res.files, "image");
        status(ok ? "图片已放进预览，请检查后自己点发送" : "图片没有放进去，请看聊天框旁的提示", !ok);
      } catch (error) {
        status(error.message, true);
      } finally {
        send.disabled = false;
      }
    });
    const spec = el("button", "", "插入规格");
    spec.type = "button";
    spec.addEventListener("click", () => {
      if (!actions.hasEditor()) { status("请先打开一个聊天", true); return; }
      actions.insertText(p.spec);
      status("规格已填进输入框，发送前请检查");
    });
    const copy = el("button", "", "复制规格");
    copy.type = "button";
    copy.addEventListener("click", () => navigator.clipboard.writeText(p.spec).then(() => status("已复制"), () => status("复制失败", true)));
    buttons.append(send, spec, copy);
    box.append(buttons);
    return box;
  }

  let ticket = 0;
  async function search() {
    const mine = ++ticket;
    try {
      const res = await ask({ type: "CATALOG_SEARCH", query: input.value });
      if (mine !== ticket) return;
      list.replaceChildren(...res.products.map(card));
      status(!res.total ? "产品库还是空的，点浏览器右上角扩展图标打开工作台录入"
        : res.products.length ? "" : "没有找到");
    } catch (error) {
      if (mine === ticket) status(error.message, true);
    }
  }

  let timer = 0;
  input.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(search, 200); });
  // 打开时让聊天区域让出面板的宽度，避免互相遮挡
  function setOpen(open) {
    panel.classList.toggle("open", open);
    root.querySelector(".tab").style.display = open ? "none" : "";
    document.body.style.width = open ? "calc(100% - 320px)" : "";
    if (open) { search(); input.focus(); }
  }
  root.querySelector(".tab").addEventListener("click", () => setOpen(true));
  root.querySelector(".close").addEventListener("click", () => setOpen(false));
})();
