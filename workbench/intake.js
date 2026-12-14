/* ===== 资料进库：原件保存、拖入整批、表格粘贴、网页存图 ===== */

/* INTAKE-PURE-START */
// 解析从 Excel 复制的制表符文本；带引号的单元格可以换行
function parseTsv(text) {
  const rows = []; let row = [], cell = "", quoted = false;
  const s = String(text || "").replace(/\r\n?/g, "\n");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === "\t") { row.push(cell); cell = ""; }
    else if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  row.push(cell); rows.push(row);
  return rows.filter(r => r.some(c => c.trim()));
}

const COLUMN_ALIASES = {
  model: ["型号", "产品型号", "货号", "款号", "model", "artno", "itemno", "sku"],
  category: ["分类", "类别", "品类", "category"],
  unit: ["单位", "unit"],
  price: ["卖价", "单价", "价格", "报价", "售价", "price", "unitprice"],
  cost: ["成本", "进价", "成本价", "cost"],
  pcsPerCtn: ["装箱数", "装箱量", "每箱数量", "一箱", "pcs/ctn", "qty/ctn"],
  desc: ["描述", "规格", "产品规格", "产品描述", "description", "spec", "specification"],
  gw: ["毛重", "gw"], nw: ["净重", "nw"], cbm: ["体积", "cbm"]
};

function parseProductTable(text) {
  const rows = parseTsv(text);
  if (rows.length < 2) return { error: "请连同表头一起复制，至少要有一行产品", products: [], ignored: [] };
  const norm = h => h.toLowerCase().replace(/[\s._()（）:：]/g, "").replace(/(kg|元|rmb|cny|usd)$/, "");
  const fields = rows[0].map(h => Object.keys(COLUMN_ALIASES).find(k => COLUMN_ALIASES[k].some(a => norm(a) === norm(h))) || "");
  if (!fields.includes("model")) return { error: "表头里没有找到「型号」这一列", products: [], ignored: [] };
  const byModel = new Map();
  rows.slice(1).forEach(r => {
    const p = {};
    fields.forEach((f, i) => { const v = String(r[i] || "").trim(); if (f && v) p[f] = v; });
    ["price", "cost"].forEach(k => { if (p[k]) p[k] = p[k].replace(/[¥￥$,\s]|元/g, ""); });
    if (p.model) byModel.set(p.model.toLowerCase(), p);
  });
  return { error: "", products: [...byModel.values()], ignored: rows[0].filter((h, i) => h.trim() && !fields[i]) };
}

// 把文件路径整理成 product-assets/<型号>/…；直接放在最外层多型号文件夹里的散文件忽略
function toScanPaths(paths) {
  const split = paths.map(p => String(p).split("/").filter(Boolean));
  if (split.some(s => s.some(x => x.toLowerCase() === "product-assets"))) return paths;
  const nested = split.some(s => s.length >= 3);
  return split.map(s => {
    if (s.length < 2) return "";
    if (!nested) return ["product-assets", ...s].join("/");
    return s.length >= 3 ? ["product-assets", ...s.slice(1)].join("/") : "";
  });
}

// 认文件开头的特征字节；认不出返回空
function sniffExt(bytes) {
  const s = String.fromCharCode(...bytes.slice(0, 12));
  if (s.startsWith("\xff\xd8\xff")) return "jpg";
  if (s.startsWith("\x89PNG")) return "png";
  if (s.startsWith("GIF8")) return "gif";
  if (s.startsWith("RIFF") && s.slice(8, 12) === "WEBP") return "webp";
  if (s.slice(4, 8) === "ftyp") {
    const brand = s.slice(8, 12);
    if (/^(hei|hev|mif|msf|avi)/.test(brand)) return "";
    return brand.startsWith("qt") ? "mov" : "mp4";
  }
  return "";
}
/* INTAKE-PURE-END */

(function () {
  if (typeof document === "undefined") return;

  /* ---- 原件持久化：素材本来只放内存，这里同步写进 IndexedDB ---- */
  const mm = SessionMediaManager;
  const memorySetFile = mm.setFile.bind(mm);
  const memoryRename = mm.renameKey.bind(mm);
  const report = err => showToast(formatStorageError(err, "保存素材原件"));
  mm.setFile = function (relPath, file) {
    memorySetFile(relPath, file);
    const id = this._key(relPath);
    if (id && file) dbPut("files", { id, relPath, blob: file, name: file.name, type: file.type, savedAt: Date.now() }).catch(report);
  };
  mm.renameKey = function (oldPath, newPath) {
    const file = this.getFile(oldPath);
    memoryRename(oldPath, newPath);
    if (file && this._key(oldPath) !== this._key(newPath)) {
      this.setFile(newPath, file);
      dbDelete("files", this._key(oldPath)).catch(() => {});
    }
  };

  async function loadStoredFiles() {
    const used = new Set();
    [...productsCache, factoryLibrary].forEach(p => (p.media || []).forEach(m => used.add(mm._key(m.relPath))));
    for (const rec of await dbGetAll("files")) {
      // 超过一天仍没有任何产品引用的原件是废弃的
      if (!used.has(rec.id) && Date.now() - rec.savedAt > 86400000) { await dbDelete("files", rec.id); continue; }
      memorySetFile(rec.relPath, new File([rec.blob], rec.name, { type: rec.type }));
    }
  }

  /* ---- 整批拖入 / 归到指定型号 ---- */
  function withPath(file, path) {
    Object.defineProperty(file, "webkitRelativePath", { value: path, configurable: true });
    return file;
  }

  async function ensureProduct(model) {
    if (findMatchingProductByFolder(model)) return true;
    const prod = normalizeProduct({ id: genId("prod"), model, assetFolder: sanitizeAssetFolder(model) }, { warn: false });
    if (!(await safeDbPut("products", prod, "创建新产品"))) return false;
    productsCache.unshift(prod);
    return true;
  }

  async function addFilesToModel(files, model) {
    if (!(await ensureProduct(model))) return false;
    const folder = sanitizeAssetFolder(model);
    await handleDirectoryScan(files.map(f => withPath(new File([f], f.name, { type: f.type }), `product-assets/${folder}/${f.name}`)));
    return true;
  }

  async function readEntry(entry, prefix, out, failed) {
    const path = prefix + entry.name;
    try {
      if (entry.isFile) {
        const raw = await new Promise((res, rej) => entry.file(res, rej));
        out.push({ raw: new File([await raw.arrayBuffer()], raw.name || entry.name, { type: raw.type }), path });
        return;
      }
      const reader = entry.createReader();
      for (;;) {
        const batch = await new Promise((res, rej) => reader.readEntries(res, rej));
        if (!batch.length) return;
        await Promise.all(batch.map(child => readEntry(child, path + "/", out, failed)));
      }
    } catch (e) {
      failed.push(`${path}：读取失败（${e.name || e.message || e}）`);
    }
  }

  // 有正常后缀的照旧；没后缀或点开头的，按内容补成能识别的文件名
  async function toMedia({ raw, path }, failed) {
    const name = path.split("/").pop();
    if (name.startsWith("._") || name === ".DS_Store" || name === "Thumbs.db") return null;
    const head = new Uint8Array(await raw.slice(0, 12).arrayBuffer());
    if (classifyMediaFile(raw) && raw.size > 0 && !name.startsWith(".")) return { file: raw, path };
    const ext = sniffExt(head);
    if (!ext) {
      const hex = [...head].map(b => b.toString(16).padStart(2, "0")).join(" ");
      failed.push(`${name}｜大小 ${raw.size}｜类型 ${raw.type || "无"}｜开头 ${hex || "空"}`);
      return null;
    }
    const fixedName = `${name.replace(/^\.+/, "").replace(/\.[^.]*$/, "") || "image"}.${ext}`;
    const type = ext === "mp4" ? "video/mp4" : ext === "mov" ? "video/quicktime" : `image/${ext === "jpg" ? "jpeg" : ext}`;
    return { file: new File([raw], fixedName, { type }), path: path.slice(0, path.length - name.length) + fixedName };
  }

  async function handleDrop(entries, plainFiles) {
    const found = [], failed = [];
    // 同时读取，晚一步临时文件可能就被清掉了
    await Promise.all(entries.map(entry => readEntry(entry, "", found, failed)));
    if (!found.length) {
      for (const f of plainFiles) {
        try { found.push({ raw: new File([await f.arrayBuffer()], f.name, { type: f.type }), path: f.name }); }
        catch (e) { failed.push(`${f.name}：读取失败（${e.name}）`); }
      }
    }
    // 整个隐藏文件夹（如 .git）跳过
    const visible = found.filter(x => !x.path.split("/").slice(0, -1).some(s => s.startsWith(".")));
    const media = (await Promise.all(visible.map(x => toMedia(x, failed)))).filter(Boolean);
    const loose = media.filter(x => !x.path.includes("/")).map(x => x.file);
    const foldered = media.filter(x => x.path.includes("/"));
    if (!media.length) {
      alert("没能导入。请把这个窗口截图发给开发者：\n\n" + (failed.slice(0, 8).join("\n") || `收到 ${entries.length} 项，里面没有任何文件`) +
        "\n\n可以改用复制粘贴：在微信里右键图片选「复制」，回到「产品与素材库」按 ⌘V。");
      return;
    }
    if (failed.length) showToast(`有 ${failed.length} 个文件读不出或不是图片视频，已跳过`);
    if (foldered.length) {
      const paths = toScanPaths(foldered.map(x => x.path));
      const files = foldered.map((x, i) => paths[i] && withPath(x.file, paths[i])).filter(Boolean);
      if (files.length) await handleDirectoryScan(files);
    }
    if (loose.length) {
      const model = (prompt(`这 ${loose.length} 个文件属于哪个型号？`) || "").trim();
      if (model) await addFilesToModel(loose, model);
    }
  }

  window.addEventListener("dragover", e => { if (currentView === "catalog" && e.dataTransfer.types.includes("Files")) e.preventDefault(); });
  window.addEventListener("drop", e => {
    // 表单里原有的上传区已经处理过的，不重复处理
    if (currentView !== "catalog" || e.defaultPrevented) return;
    const entries = [...e.dataTransfer.items].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
    const plainFiles = [...e.dataTransfer.files];
    if (!entries.length && !plainFiles.length) return;
    e.preventDefault();
    handleDrop(entries, plainFiles).catch(err => showToast("导入失败：" + (err.message || err)));
  });

  /* ---- 复制图片后直接粘贴（微信拖不进来时用这个） ---- */
  document.addEventListener("paste", async e => {
    // 产品编辑页、工厂素材页已有自己的粘贴处理，会先调用 preventDefault
    if (currentView !== "catalog" || e.defaultPrevented || document.querySelector("dialog[open]")) return;
    const pasted = extractMediaFilesFromClipboardEvent(e.clipboardData, "paste");
    if (!pasted.length) return;
    e.preventDefault();
    const files = await readIntoMemory(pasted);
    if (!files.length) return;
    const model = (prompt(`粘贴了 ${files.length} 个文件，属于哪个型号？`) || "").trim();
    if (model) await addFilesToModel(files, model);
  });

  /* ---- 从 Excel 粘贴 ---- */
  const dlg = document.createElement("dialog");
  dlg.id = "tableDlg";
  dlg.innerHTML = `<h3>从表格粘贴产品</h3>
    <p class="wb-muted">在 Excel 里选中表头和产品行，复制后粘到下面。识别的表头：型号、分类、单位、卖价、成本、装箱数、描述/规格、毛重、净重、体积。</p>
    <textarea rows="8" class="ai-parse-textarea" style="width:100%; box-sizing:border-box;"></textarea>
    <div id="tablePreview" style="max-height:220px; overflow:auto; margin:8px 0;"></div>
    <div class="wb-row" style="justify-content:flex-end;">
      <label class="wb-muted">已有的型号 <select id="tableMode"><option value="skip">跳过</option><option value="update">用表格里填了的内容覆盖</option></select></label>
      <button class="pbtn" type="button" id="tableCancel">取消</button>
      <button class="btn btn-primary" type="button" id="tableImport" disabled>导入</button>
    </div>`;
  dlg.style.cssText = "margin:auto; width:min(820px,94vw); border:1px solid #CBD5E1; border-radius:12px; padding:18px 20px;";
  document.body.appendChild(dlg);
  const area = dlg.querySelector("textarea");
  const importBtn = dlg.querySelector("#tableImport");
  const findByModel = m => productsCache.find(p => (p.model || "").trim().toLowerCase() === m.toLowerCase());
  let parsed = [];

  area.addEventListener("input", () => {
    const res = parseProductTable(area.value);
    parsed = res.products;
    importBtn.disabled = !parsed.length;
    const box = dlg.querySelector("#tablePreview");
    if (res.error) { box.textContent = area.value.trim() ? res.error : ""; return; }
    const cols = Object.keys(COLUMN_ALIASES).filter(k => parsed.some(p => p[k]));
    box.innerHTML = `<div class="wb-muted">共 ${parsed.length} 款，其中 ${parsed.filter(p => findByModel(p.model)).length} 款型号已存在${res.ignored.length ? "；未识别、不导入的列：" + escapeHtml(res.ignored.join("、")) : ""}</div>
      <table class="ai-parse-table"><thead><tr>${cols.map(k => `<th>${COLUMN_ALIASES[k][0]}</th>`).join("")}</tr></thead>
      <tbody>${parsed.map(p => `<tr>${cols.map(k => `<td>${escapeHtml(p[k] || "")}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  });
  dlg.querySelector("#tableCancel").addEventListener("click", () => dlg.close());
  importBtn.addEventListener("click", async () => {
    const update = dlg.querySelector("#tableMode").value === "update";
    let added = 0, changed = 0, skipped = 0;
    importBtn.disabled = true;
    for (const row of parsed) {
      const old = findByModel(row.model);
      if (old && !update) { skipped++; continue; }
      const next = normalizeProduct({ ...(old || { id: genId("prod") }), ...row, updatedAt: Date.now() }, { warn: false });
      if (!(await safeDbPut("products", next, "导入产品"))) break;
      if (old) { productsCache = productsCache.map(p => p.id === next.id ? next : p); changed++; }
      else { productsCache.unshift(next); added++; }
    }
    dlg.close();
    refreshAllCatalogUIs();
    showToast(`新增 ${added} 款，更新 ${changed} 款，跳过 ${skipped} 款`);
  });

  const tableBtn = document.createElement("button");
  tableBtn.className = "btn";
  tableBtn.type = "button";
  tableBtn.id = "btnPasteTable";
  tableBtn.textContent = "粘贴表格导入";
  tableBtn.addEventListener("click", () => { area.value = ""; area.dispatchEvent(new Event("input")); dlg.showModal(); });
  document.getElementById("btnScanDir").after(tableBtn);
  document.getElementById("btnScanDir").title = "选择型号文件夹批量导入；也可以直接把文件夹或图片拖到这个页面";

  /* ---- 网页右键存来的图片 ---- */
  const banner = document.createElement("div");
  banner.className = "wb-card";
  banner.style.display = "none";
  banner.innerHTML = `<div class="wb-row"><span class="grow" id="inboxText"></span><input id="inboxModel" list="inboxModels" placeholder="型号"><datalist id="inboxModels"></datalist>
    <button class="pbtn" type="button" id="inboxAdd">归入产品</button><button class="pbtn" type="button" id="inboxDrop">丢弃</button></div>
    <div id="inboxThumbs" class="wb-row wb-note"></div>`;
  document.getElementById("wbResults").before(banner);
  const hasChrome = typeof chrome !== "undefined" && chrome.storage;
  const getInbox = async () => hasChrome ? ((await chrome.storage.local.get("wbInbox")).wbInbox || []) : [];
  const removeFromInbox = async done => {
    const ids = new Set(done.map(x => x.id));
    await chrome.storage.local.set({ wbInbox: (await getInbox()).filter(x => !ids.has(x.id)) });
  };
  async function renderInbox() {
    const list = await getInbox();
    banner.style.display = list.length ? "" : "none";
    banner.querySelector("#inboxText").textContent = `网页存来 ${list.length} 张图`;
    banner.querySelector("#inboxModels").innerHTML = productsCache.map(p => `<option value="${escapeHtml(p.model)}"></option>`).join("");
    banner.querySelector("#inboxThumbs").innerHTML = list.map(x => isSafeImageDataUrl(x.dataUrl) || /^data:image\/(jpeg|png|webp|gif);base64,/.test(x.dataUrl) ? `<img src="${escapeHtml(x.dataUrl)}" style="height:56px; border-radius:6px;">` : "").join("");
  }
  banner.querySelector("#inboxAdd").addEventListener("click", async () => {
    const model = banner.querySelector("#inboxModel").value.trim();
    if (!model) { showToast("请先填型号"); return; }
    const list = await getInbox();
    const files = await Promise.all(list.map(async x => new File([await (await fetch(x.dataUrl)).blob()], x.name, { type: x.type })));
    if (await addFilesToModel(files, model)) await removeFromInbox(list);
  });
  banner.querySelector("#inboxDrop").addEventListener("click", async () => {
    if (confirm("丢弃这些图片？")) await removeFromInbox(await getInbox());
  });
  if (hasChrome) chrome.storage.onChanged.addListener(c => { if (c.wbInbox) renderInbox(); });

  /* ---- 原件另存成文件夹（JSON 备份装不下原图和视频） ---- */
  window.wbExportFiles = async function (rootDir) {
    let count = 0;
    for (const rec of await dbGetAll("files")) {
      const parts = rec.relPath.split("/").filter(s => s && s !== "." && s !== "..");
      let dir = rootDir;
      for (const part of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(part, { create: true });
      const writer = await (await dir.getFileHandle(parts[parts.length - 1], { create: true })).createWritable();
      await writer.write(rec.blob);
      await writer.close();
      count++;
    }
    return count;
  };
  document.getElementById("btnExportBackup").addEventListener("click", async () => {
    const total = (await dbGetAll("files")).length;
    if (!total) return;
    setTimeout(() => showToast(`另有 ${total} 个图片/视频原件不在 JSON 里`, { label: "选文件夹保存原件", onClick: async () => {
      try {
        const n = await window.wbExportFiles(await window.showDirectoryPicker({ mode: "readwrite" }));
        showToast(`已保存 ${n} 个原件。换电脑时先导入 JSON，再用「扫描目录关联」选里面的 product-assets`);
      } catch (e) {
        if (e.name !== "AbortError") showToast("保存原件失败：" + (e.message || e));
      }
    } }), 800);
  });

  window.wbReady.then(async () => { await loadStoredFiles(); await renderInbox(); renderToday(); });
})();
