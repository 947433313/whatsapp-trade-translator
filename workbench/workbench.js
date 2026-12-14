  const DRAFT_KEY = "trade_pi_draft_v6";
  const LEGACY_TPL_KEY = "trade_pi_templates_v1";
  const SEQ_KEY = "trade_pi_seq_v1";
  const FX_RATE_KEY = "trade_fx_rate_v1";
  const DEFAULT_FX_RATE = 7.10;
  const DB_NAME = "TradeWorkbenchDB";
  const DB_VERSION = 3;

  const IMAGE_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp"]);
  const VIDEO_EXTS = new Set([".mp4", ".mov", ".m4v", ".webm"]);
  const MAX_THUMB_CHARS = 250 * 1024;
  const FACTORY_LIBRARY_ID = "__factory_assets__";
  const FACTORY_ASSET_FOLDER = "_FACTORY";
  const ROLE_LABELS = {
    main: "主图",
    detail: "细节图",
    packaging: "包装图",
    video: "视频",
    other: "其他"
  };
  const FACTORY_SCENE_ROLES = [
    { key: "workshop", label: "车间生产" },
    { key: "warehouse", label: "仓库库存" },
    { key: "qc", label: "质检测试" },
    { key: "loading", label: "装柜发货" },
    { key: "cert", label: "资质证书" },
    { key: "other", label: "其他" }
  ];
  const FACTORY_ROLE_LABELS = Object.fromEntries(FACTORY_SCENE_ROLES.map(r => [r.key, r.label]));
  const FACTORY_ROLE_SET = new Set(FACTORY_SCENE_ROLES.map(r => r.key));

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function genId(prefix = "id") {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function sanitizeAssetFolder(model) {
    const cleaned = String(model || "")
      .trim()
      .replace(/[\\/:*?"<>|]/g, "-")
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-+|-+$/g, "");
    return cleaned || "Unnamed-Product";
  }

  function encodeRelPath(relPath) {
    return String(relPath || "")
      .replace(/\\/g, "/")
      .split("/")
      .map(seg => encodeURIComponent(seg))
      .join("/");
  }

  function getExtLower(fileName) {
    const base = String(fileName || "").trim();
    const idx = base.lastIndexOf(".");
    return idx > 0 ? base.slice(idx).toLowerCase() : "";
  }

  function classifyMediaFile(file) {
    if (!file) return null;
    const ext = getExtLower(file.name);
    if (IMAGE_EXTS.has(ext)) return "image";
    if (VIDEO_EXTS.has(ext)) return "video";
    if (file.type && file.type.startsWith("image/")) return "image";
    if (file.type && file.type.startsWith("video/")) return "video";
    return null;
  }

  function inferMediaRole(fileName, kind) {
    if (kind === "video") return "video";
    const lower = String(fileName || "").toLowerCase();
    if (/(main|cover|主图)/.test(lower)) return "main";
    if (/(box|pkg|pack|carton|彩盒|包装)/.test(lower)) return "packaging";
    return "detail";
  }

  function inferFactoryRole(fileName) {
    const lower = String(fileName || "").toLowerCase();
    if (/(cert|license|执照|证书|rohs|iso)/.test(lower) || /(?:^|[^a-z])ce(?:[^a-z]|$)/.test(lower)) return "cert";
    if (/(loading|装柜|container|集装箱|发货)/.test(lower)) return "loading";
    if (/(qc|test|质检|老化|检验)/.test(lower)) return "qc";
    if (/(warehouse|仓库|stock|库存)/.test(lower)) return "warehouse";
    if (/(workshop|车间|产线|factory)/.test(lower) || /(?:^|[^a-z])line(?:[^a-z]|$)/.test(lower)) return "workshop";
    return "other";
  }

  function isFactoryRecord(obj) {
    return Boolean(obj && (obj.id === FACTORY_LIBRARY_ID || obj.isFactoryLibrary === true));
  }

  function createEmptyFactoryLibrary() {
    return {
      id: FACTORY_LIBRARY_ID,
      isFactoryLibrary: true,
      model: "工厂与公司素材库",
      assetFolder: FACTORY_ASSET_FOLDER,
      media: [],
      updatedAt: Date.now()
    };
  }

  const SAFE_DATA_IMAGE_RE = /^data:image\/(?:jpeg|jpg|png|webp|gif|bmp);base64,[A-Za-z0-9+/=]+$/i;

  function isSafeImageDataUrl(val) {
    return typeof val === "string" && SAFE_DATA_IMAGE_RE.test(val);
  }

  function isValidThumbDataUrl(thumb) {
    return isSafeImageDataUrl(thumb) && thumb.length <= MAX_THUMB_CHARS;
  }

  function formatBytes(bytes) {
    const b = Number(bytes) || 0;
    if (b < 1024) return `${b} B`;
    if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
    return `${(b / (1024 * 1024)).toFixed(2)} MB`;
  }

  function formatDuration(sec) {
    const s = Math.round(Number(sec) || 0);
    if (s <= 0) return "";
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${m}:${String(rem).padStart(2, "0")}`;
  }

  function getEffectiveAssetFolder(prod) {
    if (prod && typeof prod.assetFolder === "string" && prod.assetFolder.trim()) {
      return sanitizeAssetFolder(prod.assetFolder);
    }
    return sanitizeAssetFolder(prod ? prod.model : "");
  }

  function normalizeMediaList(rawMedia, { isFactory = false, opts = {} } = {}) {
    const list = Array.isArray(rawMedia) ? rawMedia : [];
    const normMedia = [];
    let thumbWarnCount = 0;
    for (const m of list) {
      if (!m || typeof m !== "object") continue;
      const fileName = String(m.fileName || "").trim();
      const relPath = String(m.relPath || "").trim().replace(/\\/g, "/");
      if (!fileName || !relPath) continue;
      const kind = m.kind === "video" ? "video" : "image";
      const role = isFactory
        ? (FACTORY_ROLE_SET.has(m.role) ? m.role : inferFactoryRole(fileName))
        : (["main", "detail", "packaging", "video", "other"].includes(m.role) ? m.role : inferMediaRole(fileName, kind));
      let thumb = typeof m.thumb === "string" ? m.thumb : "";
      if (thumb !== "" && !isValidThumbDataUrl(thumb)) {
        thumb = "";
        thumbWarnCount++;
      }
      const item = {
        id: String(m.id || genId("med")),
        kind,
        role,
        fileName,
        relPath,
        thumb,
        mimeType: String(m.mimeType || ""),
        size: Number(m.size) || 0,
        title: typeof m.title === "string" ? m.title : "",
        pendingArchive: Boolean(m.pendingArchive),
        addedAt: Number(m.addedAt) || Date.now()
      };
      if (typeof m.duration === "number" && isFinite(m.duration) && m.duration > 0) item.duration = m.duration;
      if (typeof m.width === "number" && m.width > 0) item.width = m.width;
      if (typeof m.height === "number" && m.height > 0) item.height = m.height;
      normMedia.push(item);
    }
    return { normMedia, thumbWarnCount };
  }

  function normalizeFactoryLibrary(raw, opts = {}) {
    const src = raw && typeof raw === "object" ? raw : {};
    const { normMedia, thumbWarnCount } = normalizeMediaList(src.media, { isFactory: true, opts });
    if (opts.stats && typeof opts.stats === "object") {
      opts.stats.invalidThumbCount = (opts.stats.invalidThumbCount || 0) + thumbWarnCount;
      opts.stats.invalidCount = (opts.stats.invalidCount || 0) + thumbWarnCount;
    }
    if (thumbWarnCount > 0 && opts.warn !== false) {
      showToast(`提示：工厂素材中有 ${thumbWarnCount} 条缩略图格式非法或超限，已安全清空`);
    }
    return {
      id: FACTORY_LIBRARY_ID,
      isFactoryLibrary: true,
      model: "工厂与公司素材库",
      assetFolder: FACTORY_ASSET_FOLDER,
      media: normMedia,
      updatedAt: Number(src.updatedAt) || Date.now()
    };
  }

  function normalizeProduct(p, opts = {}) {
    if (!p || typeof p !== "object") return null;
    if (isFactoryRecord(p)) return null;
    const { normMedia, thumbWarnCount } = normalizeMediaList(p.media, { isFactory: false, opts });
    let imgWarnCount = 0;

    let safeProdImg = "";
    if (typeof p.img === "string" && p.img !== "") {
      if (isSafeImageDataUrl(p.img)) {
        safeProdImg = p.img;
      } else {
        imgWarnCount++;
      }
    }

    const totalInvalid = thumbWarnCount + imgWarnCount;
    if (opts.stats && typeof opts.stats === "object") {
      opts.stats.invalidThumbCount = (opts.stats.invalidThumbCount || 0) + thumbWarnCount;
      opts.stats.invalidImgCount = (opts.stats.invalidImgCount || 0) + imgWarnCount;
      opts.stats.invalidCount = (opts.stats.invalidCount || 0) + totalInvalid;
    }

    if (totalInvalid > 0 && opts.warn !== false) {
      showToast(`提示：有 ${totalInvalid} 条素材缩略图/主图格式非法或超限，已安全清空`);
    }

    const normComps = Array.isArray(p.components)
      ? p.components.filter(c => c && typeof c === "object").map(c => ({
          type: c.type === "addon" ? "addon" : "included",
          name: String(c.name || ""),
          cn: String(c.cn || ""),
          cost: String(c.cost ?? ""),
          sell: c.type === "addon" ? String(c.sell ?? "") : ""
        }))
      : [];

    return {
      id: String(p.id || genId("prod")),
      model: String(p.model || "").trim(),
      category: String(p.category || "").trim(),
      unit: String(p.unit || "PCS").trim().toUpperCase() || "PCS",
      price: String(p.price ?? ""),
      cost: String(p.cost ?? ""),
      pcsPerCtn: String(p.pcsPerCtn ?? ""),
      desc: String(p.desc ?? ""),
      gw: String(p.gw ?? ""),
      nw: String(p.nw ?? ""),
      cbm: String(p.cbm ?? ""),
      img: safeProdImg,
      components: normComps,
      assetFolder: typeof p.assetFolder === "string" ? p.assetFolder : "",
      media: normMedia,
      updatedAt: Number(p.updatedAt) || Date.now()
    };
  }

  function splitRawProductsFromStore(rawList, opts = { warn: false }) {
    let foundFactory = null;
    const normalProds = [];
    for (const item of (Array.isArray(rawList) ? rawList : [])) {
      if (!item || typeof item !== "object") continue;
      if (isFactoryRecord(item)) {
        if (!foundFactory) {
          foundFactory = normalizeFactoryLibrary(item, opts);
        } else {
          const extra = normalizeFactoryLibrary(item, opts);
          const merged = [...foundFactory.media];
          extra.media.forEach(m => {
            if (!merged.some(x => x.relPath.toLowerCase() === m.relPath.toLowerCase())) {
              merged.push(m);
            }
          });
          foundFactory = { ...foundFactory, media: merged };
        }
      } else {
        const norm = normalizeProduct(item, opts);
        if (norm) normalProds.push(norm);
      }
    }
    factoryLibrary = foundFactory || createEmptyFactoryLibrary();
    productsCache = normalProds.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }

  /* ===== Session Media Manager (Memory File Cache & ObjectURL Lifecycle) ===== */
  const SessionMediaManager = {
    sessionFileMap: new Map(),
    objectUrlMap: new Map(),
    tempUrls: new Set(),

    _key(relPath) {
      return String(relPath || "").replace(/\\/g, "/").toLowerCase();
    },

    setFile(relPath, file) {
      const k = this._key(relPath);
      if (!k || !file) return;
      if (this.objectUrlMap.has(k)) {
        try { URL.revokeObjectURL(this.objectUrlMap.get(k)); } catch (e) {}
        this.objectUrlMap.delete(k);
      }
      this.sessionFileMap.set(k, file);
    },

    getFile(relPath) {
      return this.sessionFileMap.get(this._key(relPath)) || null;
    },

    hasFile(relPath) {
      return this.sessionFileMap.has(this._key(relPath));
    },

    getOrCreateObjectUrl(relPath) {
      const k = this._key(relPath);
      if (this.objectUrlMap.has(k)) return this.objectUrlMap.get(k);
      const file = this.sessionFileMap.get(k);
      if (!file) return "";
      const url = URL.createObjectURL(file);
      this.objectUrlMap.set(k, url);
      return url;
    },

    revokeCachedUrl(relPath) {
      const k = this._key(relPath);
      if (this.objectUrlMap.has(k)) {
        try { URL.revokeObjectURL(this.objectUrlMap.get(k)); } catch (e) {}
        this.objectUrlMap.delete(k);
      }
    },

    renameKey(oldRelPath, newRelPath) {
      const oldK = this._key(oldRelPath);
      const newK = this._key(newRelPath);
      if (!oldK || !newK || oldK === newK) return;
      if (this.sessionFileMap.has(oldK)) {
        const f = this.sessionFileMap.get(oldK);
        this.sessionFileMap.delete(oldK);
        this.sessionFileMap.set(newK, f);
      }
      if (this.objectUrlMap.has(oldK)) {
        const u = this.objectUrlMap.get(oldK);
        this.objectUrlMap.delete(oldK);
        this.objectUrlMap.set(newK, u);
      }
    },

    createTempUrl(file) {
      if (!file) return "";
      const url = URL.createObjectURL(file);
      this.tempUrls.add(url);
      return url;
    },

    revokeTempUrl(url) {
      if (url && this.tempUrls.has(url)) {
        try { URL.revokeObjectURL(url); } catch (e) {}
        this.tempUrls.delete(url);
      }
    },

    revokeAllTemp() {
      for (const u of this.tempUrls) {
        try { URL.revokeObjectURL(u); } catch (e) {}
      }
      this.tempUrls.clear();
    }
  };

  function generateImageThumb(file, maxDim = 240, quality = 0.72) {
    return new Promise(resolve => {
      if (!file) { resolve({ thumb: "", width: 0, height: 0 }); return; }
      const url = URL.createObjectURL(file);
      const img = new Image();
      let settled = false;
      const done = res => {
        if (settled) return;
        settled = true;
        try { URL.revokeObjectURL(url); } catch (e) {}
        resolve(res);
      };
      img.onload = () => {
        try {
          const natW = img.naturalWidth || img.width || 0;
          const natH = img.naturalHeight || img.height || 0;
          let w = natW;
          let h = natH;
          if (w > maxDim || h > maxDim) {
            const ratio = Math.min(maxDim / w, maxDim / h);
            w = Math.max(1, Math.round(w * ratio));
            h = Math.max(1, Math.round(h * ratio));
          }
          const canvas = document.createElement("canvas");
          canvas.width = w || 1;
          canvas.height = h || 1;
          canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL("image/jpeg", quality);
          done({
            thumb: isValidThumbDataUrl(dataUrl) ? dataUrl : "",
            width: natW,
            height: natH
          });
        } catch (err) {
          done({ thumb: "", width: 0, height: 0 });
        }
      };
      img.onerror = () => done({ thumb: "", width: 0, height: 0 });
      img.src = url;
    });
  }

  function generateVideoThumbAndMeta(file, maxDim = 240, quality = 0.72) {
    return new Promise(resolve => {
      if (!file) { resolve({ thumb: "", duration: 0, width: 0, height: 0, decodeFailed: true }); return; }
      const url = URL.createObjectURL(file);
      const video = document.createElement("video");
      video.muted = true;
      video.playsInline = true;
      video.preload = "metadata";

      let settled = false;
      let timer = null;
      const cleanup = () => {
        clearTimeout(timer);
        video.onloadeddata = null;
        video.onseeked = null;
        video.onerror = null;
        try {
          video.pause();
          video.removeAttribute("src");
          video.load();
        } catch (e) {}
        try { URL.revokeObjectURL(url); } catch (e) {}
      };
      const finish = res => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(res);
      };
      const captureFrame = () => {
        const vw = video.videoWidth || 0;
        const vh = video.videoHeight || 0;
        const dur = (video.duration && isFinite(video.duration)) ? Number(video.duration.toFixed(2)) : 0;
        if (vw <= 0 || vh <= 0 || video.readyState < 2) {
          finish({ thumb: "", duration: dur, width: vw, height: vh, decodeFailed: vw <= 0 });
          return;
        }
        try {
          let w = vw;
          let h = vh;
          if (w > maxDim || h > maxDim) {
            const ratio = Math.min(maxDim / w, maxDim / h);
            w = Math.max(1, Math.round(w * ratio));
            h = Math.max(1, Math.round(h * ratio));
          }
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          canvas.getContext("2d").drawImage(video, 0, 0, w, h);
          const dataUrl = canvas.toDataURL("image/jpeg", quality);
          finish({
            thumb: isValidThumbDataUrl(dataUrl) ? dataUrl : "",
            duration: dur,
            width: vw,
            height: vh,
            decodeFailed: false
          });
        } catch (e) {
          finish({ thumb: "", duration: dur, width: vw, height: vh, decodeFailed: true });
        }
      };

      timer = setTimeout(() => {
        captureFrame();
      }, 3000);

      video.onerror = () => {
        finish({ thumb: "", duration: 0, width: 0, height: 0, decodeFailed: true });
      };

      video.onloadeddata = () => {
        const targetTime = Math.min(0.5, ((video.duration && isFinite(video.duration)) ? video.duration : 1) * 0.1);
        if (targetTime <= 0.02) {
          captureFrame();
          return;
        }
        video.onseeked = () => captureFrame();
        try {
          video.currentTime = targetTime;
        } catch (e) {
          captureFrame();
        }
      };

      video.src = url;
    });
  }

  /* ===== IndexedDB Wrapper (High-Capacity Offline Storage) ===== */
  let dbPromise = null;
  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = e => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains("products")) {
          db.createObjectStore("products", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("templates")) {
          db.createObjectStore("templates", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("customers")) {
          db.createObjectStore("customers", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("docRecords")) {
          db.createObjectStore("docRecords", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("files")) {
          db.createObjectStore("files", { keyPath: "id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  async function dbGetAll(storeName) {
    try {
      const db = await openDB();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, "readonly");
        const req = tx.objectStore(storeName).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
    } catch (e) {
      return [];
    }
  }

  async function dbPut(storeName, obj) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      tx.objectStore(storeName).put(obj);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error || new Error("IndexedDB put error"));
      tx.onabort = () => reject(tx.error || new Error("IndexedDB transaction aborted"));
    });
  }

  async function dbDelete(storeName, id) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      tx.objectStore(storeName).delete(id);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error || new Error("IndexedDB delete error"));
      tx.onabort = () => reject(tx.error || new Error("IndexedDB transaction aborted"));
    });
  }

  function formatStorageError(err, action = "保存") {
    if (err && (err.name === "QuotaExceededError" || /quota/i.test(err.message || ""))) {
      return "本地存储空间已满（QuotaExceededError），请先导出 JSON 备份并清理部分旧数据后重试";
    }
    return `${action}失败：${(err && err.message) || "本地数据库写入异常"}`;
  }

  async function safeDbPut(storeName, obj, action = "保存") {
    try {
      await dbPut(storeName, obj);
      return true;
    } catch (err) {
      showToast(formatStorageError(err, action));
      return false;
    }
  }

  async function safeDbDelete(storeName, id, action = "删除") {
    try {
      await dbDelete(storeName, id);
      return true;
    } catch (err) {
      showToast(formatStorageError(err, action));
      return false;
    }
  }

  let savedTemplatesCache = [];
  let productsCache = [];
  let customersCache = [];
  let docRecordsCache = [];
  let factoryLibrary = createEmptyFactoryLibrary();
  let currentView = "sheet"; // "sheet" | "catalog" | "customer"
  let workspaceEditorMode = "empty"; // "empty" | "create" | "edit" | "factory"
  let crmEditorMode = "empty"; // "empty" | "create" | "edit"
  let selectedCatalogProdId = null;
  let editingCustomerId = null;
  let crmStageFilter = "__all__";
  let crmReceivableFilterOnly = false;
  let catalogExportSelectedIds = new Set();
  let cwCategoryFilter = "__all__";
  let drawerCategoryFilter = "__all__";
  let cwMediaFilter = "all";
  let factorySceneFilter = "all";
  let factoryVideoOnly = false;

  let editingProductId = null;
  let formImgDataUrl = "";
  let formComponents = [];
  let formSelectedAddons = new Map();
  let formMedia = [];
  let formPendingRelPaths = [];
  let formOriginalEffectiveFolder = "";

  const SAMPLE_COMBO_PRODUCT = {
    id: "prod_sample_demo",
    model: "DEMO-F05",
    category: "风扇",
    unit: "SET",
    price: "10.00",
    cost: "",
    pcsPerCtn: "16",
    desc: "Rotating Fan × 1, 10-Cell Battery × 1, Charger × 1, Color Box × 1",
    gw: "18.5",
    nw: "17.0",
    cbm: "0.085",
    img: "",
    assetFolder: "DEMO-F05",
    media: [],
    components: [
      { type: "included", name: "Rotating Fan", cost: "", sell: "" },
      { type: "included", name: "10-Cell Battery", cost: "", sell: "" },
      { type: "included", name: "Charger", cost: "", sell: "" },
      { type: "included", name: "Color Box", cost: "", sell: "" },
      { type: "addon", name: "Remote Control", cost: "", sell: "" },
      { type: "addon", name: "5V3W Solar Panel", cost: "", sell: "" }
    ],
    updatedAt: Date.now()
  };

  const DOC_TYPES = {
    PI: {
      title: "PROFORMA INVOICE",
      subtitle: "SALES CONFIRMATION",
      infoTitle: "INVOICE / S/C DETAILS",
      noLabel: "PI / S/C No.:",
      noPrefix: "LY",
      filePrefix: "PI",
      intro: "The undersigned Sellers and Buyers have agreed to close the following transactions according to the terms and conditions stipulated below:"
    },
    QT: {
      title: "QUOTATION",
      subtitle: "PRICE OFFER",
      infoTitle: "QUOTATION DETAILS",
      noLabel: "Quote No.:",
      noPrefix: "QT",
      filePrefix: "QT",
      intro: "We are pleased to offer you the following products based on the terms and conditions stipulated below:"
    },
    CI: {
      title: "COMMERCIAL INVOICE",
      subtitle: "EXPORT INVOICE",
      infoTitle: "INVOICE DETAILS",
      noLabel: "Invoice No.:",
      noPrefix: "CI",
      filePrefix: "CI",
      intro: "This Commercial Invoice certifies the actual shipment and declared value of the goods listed below:"
    },
    PL: {
      title: "PACKING LIST",
      subtitle: "SHIPPING DETAILS",
      infoTitle: "PACKING LIST DETAILS",
      noLabel: "P/L No.:",
      noPrefix: "PL",
      filePrefix: "PL",
      intro: "The packing details, carton quantities, weights, and measurements of the shipment are listed below:"
    }
  };

  const PAYMENT_TEXTS = {
    prepay_100: "100% prepayment by T/T, Alipay, XTransfer, or buyer's designated Chinese agent/freight forwarder before shipment.",
    tt_30_70_ship: "30% deposit by T/T to confirm order, 70% balance paid before shipment.",
    tt_30_70_bl: "30% deposit by T/T to confirm order, 70% balance paid against copy of B/L.",
    tt_100_ship: "100% T/T full payment before shipment.",
    lc_sight: "100% irrevocable L/C at sight."
  };

  let toastTimer = null;
  function showToast(msg, action = null) {
    const el = document.getElementById("toast");
    el.innerHTML = "";
    const txt = document.createElement("span");
    txt.textContent = msg;
    el.appendChild(txt);
    if (action && action.label && typeof action.onClick === "function") {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "toast-action";
      btn.textContent = action.label;
      btn.addEventListener("click", () => {
        el.classList.remove("show");
        clearTimeout(toastTimer);
        action.onClick();
      });
      el.appendChild(btn);
    }
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), action ? 3800 : 2600);
  }

  function todayStr() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function generateNextDocNo() {
    const dt = DOC_TYPES[state.docType || "PI"] || DOC_TYPES.PI;
    const dateCompact = todayStr().replace(/-/g, "");
    const key = `${dt.noPrefix}_${dateCompact}`;
    let seqMap = {};
    try { seqMap = JSON.parse(localStorage.getItem(SEQ_KEY) || "{}"); } catch (e) {}
    const nextNum = (seqMap[key] || 0) + 1;
    seqMap[key] = nextNum;
    try { localStorage.setItem(SEQ_KEY, JSON.stringify(seqMap)); } catch (e) {}
    return `${dt.noPrefix === "LY" ? (getCompany().prefix || "PI") : dt.noPrefix}-${dateCompact}-${String(nextNum).padStart(2, "0")}`;
  }

  function createBlankItem() {
    return { model: "", desc: "", img: "", pcsPerCtn: "", qty: "", unit: "PCS", price: "", cost: "", gw: "", nw: "", cbm: "" };
  }

  function numberToEnglishWords(amount, currencyCode) {
    const ones = ["", "ONE", "TWO", "THREE", "FOUR", "FIVE", "SIX", "SEVEN", "EIGHT", "NINE",
      "TEN", "ELEVEN", "TWELVE", "THIRTEEN", "FOURTEEN", "FIFTEEN", "SIXTEEN", "SEVENTEEN", "EIGHTEEN", "NINETEEN"];
    const tens = ["", "", "TWENTY", "THIRTY", "FORTY", "FIFTY", "SIXTY", "SEVENTY", "EIGHTY", "NINETY"];
    const scales = ["", "THOUSAND", "MILLION", "BILLION"];
    function chunkToWords(n) {
      let str = "";
      if (n >= 100) {
        str += ones[Math.floor(n / 100)] + " HUNDRED";
        n %= 100;
        if (n > 0) str += " AND ";
      }
      if (n >= 20) {
        str += tens[Math.floor(n / 10)];
        if (n % 10 > 0) str += "-" + ones[n % 10];
      } else if (n > 0) {
        str += ones[n];
      }
      return str;
    }
    const absVal = Math.max(0, Number(amount) || 0);
    const [intStr, decStr] = absVal.toFixed(2).split(".");
    let intPart = parseInt(intStr, 10);
    const cents = parseInt(decStr, 10);
    let intWords = "";
    if (intPart === 0) {
      intWords = "ZERO";
    } else {
      const parts = [];
      let scaleIdx = 0;
      while (intPart > 0) {
        const chunk = intPart % 1000;
        if (chunk > 0) {
          const w = chunkToWords(chunk);
          parts.unshift(scales[scaleIdx] ? `${w} ${scales[scaleIdx]}` : w);
        }
        intPart = Math.floor(intPart / 1000);
        scaleIdx++;
      }
      intWords = parts.join(" ");
    }
    if (cents > 0) {
      return `SAY ${currencyCode} ${intWords} AND CENTS ${chunkToWords(cents)} ONLY`;
    }
    return `SAY ${currencyCode} ${intWords} ONLY`;
  }

  const BUILTIN_SAMPLES = [
    {
      id: "__sample_fan__",
      name: "[内置示例1] 广州仓风扇订单 (CNY)",
      data: {
        docType: "PI",
        currency: "CNY",
        incoterm: "DAP",
        deliveryPlace: "Guangzhou Warehouse",
        freightMode: "exw_separate",
        paymentPreset: "prepay_100",
        validityDays: "7",
        freight: "100.00",
        deposit: "",
        stampImg: "",
        qrImg: "",
        fields: {
          buyerName: "Sample Buyer",
          buyerAddr: "",
          buyerTel: "",
          piNo: "DEMO-20260923-01",
          piDate: "2026-09-23",
          freightLabel: "Domestic Freight (Factory to Buyer's Guangzhou Warehouse)",
          termPayment: PAYMENT_TEXTS.prepay_100,
          termLeadTime: "Within 10–15 working days after receiving full prepayment.",
          termPacking: "Standard export carton packaging  |  HS Code: 84145990  |  Origin: China"
        },
        items: [
          { model: "DEMO-F05", desc: "Rotating Fan × 1, 10-Cell Battery × 1\nCharger × 1, Color Box × 1", img: "", pcsPerCtn: "16", qty: "512", unit: "SET", price: "10.00", gw: "18.5", nw: "17.0", cbm: "0.085" },
          { model: "DEMO-B02", desc: "10-Cell Battery Pack", img: "", pcsPerCtn: "50", qty: "200", unit: "PCS", price: "10.00", gw: "14.0", nw: "13.2", cbm: "0.042" },
          { model: "Spare Parts", desc: "Charger (Free of Charge)", img: "", pcsPerCtn: "", qty: "20", unit: "PCS", price: "FOC", gw: "", nw: "", cbm: "" },
          { model: "Spare Parts", desc: "Color Box (Free of Charge)", img: "", pcsPerCtn: "", qty: "30", unit: "PCS", price: "FOC", gw: "", nw: "", cbm: "" }
        ]
      }
    },
    {
      id: "__sample_exw__",
      name: "[内置示例2] EXW 太阳能灯+定金尾款 (CNY)",
      data: {
        docType: "PI",
        currency: "CNY",
        incoterm: "EXW",
        deliveryPlace: "Guangzhou Warehouse",
        freightMode: "exw_separate",
        paymentPreset: "tt_30_70_ship",
        validityDays: "7",
        freight: "100.00",
        deposit: "100.00",
        stampImg: "",
        qrImg: "",
        fields: {
          buyerName: "Sample Buyer",
          buyerAddr: "",
          buyerTel: "",
          piNo: "DEMO-20261210-01",
          piDate: "2026-12-10",
          freightLabel: "Domestic Freight (Factory to Designated Forwarder Warehouse)",
          termPayment: PAYMENT_TEXTS.tt_30_70_ship,
          termLeadTime: "Within 1–5 working days after receiving payment.",
          termPacking: "Standard export carton packaging  |  Origin: China"
        },
        items: [
          {
            model: "DEMO-906",
            desc: "Color: Black  |  Size: 6 inch\nBattery: 3.7V 2.4Ah\nBlack Bulb × 1, 5V 3W Solar Panel × 1, Type-C × 1",
            img: "",
            pcsPerCtn: "20",
            qty: "360",
            unit: "PCS",
            price: "10.00",
            gw: "15.2",
            nw: "14.0",
            cbm: "0.068"
          }
        ]
      }
    }
  ];

  function createBlankState(keepFixed = false) {
    const blankFields = {
      buyerName: "",
      buyerAddr: "",
      buyerTel: "",
      piNo: "",
      piDate: todayStr(),
      freightLabel: "Freight / Domestic Shipping",
      depositLabel: "Less: Deposit Paid"
    };
    return {
      customerId: "",
      docType: keepFixed ? state.docType : "PI",
      currency: keepFixed ? state.currency : "CNY",
      incoterm: keepFixed ? state.incoterm : "DAP",
      deliveryPlace: keepFixed ? state.deliveryPlace : "Guangzhou Warehouse",
      freightMode: keepFixed ? state.freightMode : "included",
      paymentPreset: keepFixed ? state.paymentPreset : "prepay_100",
      validityDays: keepFixed ? state.validityDays : "7",
      freight: "",
      deposit: "",
      items: [createBlankItem()],
      stampImg: keepFixed ? state.stampImg : "",
      qrImg: keepFixed ? state.qrImg : "",
      fields: keepFixed ? { ...state.fields, ...blankFields } : blankFields
    };
  }

  let state = createBlankState(false);
  let activeImgRowIdx = null;

  function getSymbol(cur) { return cur === "USD" ? "$" : "¥"; }
  function formatMoney(num) {
    return getSymbol(state.currency) + Number(num || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function formatCny(num) {
    return "¥" + Number(num || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function getFxRate() {
    try {
      const raw = localStorage.getItem(FX_RATE_KEY);
      if (raw !== null && raw !== "") {
        const n = parseFloat(raw);
        if (!isNaN(n) && n >= 0.1 && n <= 100) return n;
      }
    } catch (e) {}
    return DEFAULT_FX_RATE;
  }
  function setFxRate(rate) {
    const n = parseFloat(rate);
    if (isNaN(n) || n < 0.1 || n > 100) return false;
    const saved = Number(n.toFixed(4));
    try { localStorage.setItem(FX_RATE_KEY, String(saved)); } catch (e) {}
    return true;
  }
  function formatFxRate(rate = getFxRate()) {
    const n = Number(rate) || DEFAULT_FX_RATE;
    return Number.isInteger(Math.round(n * 100)) && Math.abs(n * 100 - Math.round(n * 100)) < 1e-6
      ? n.toFixed(2)
      : String(Number(n.toFixed(4)));
  }
  function syncFxRateUI() {
    const btn = document.getElementById("btnSetFxRate");
    if (btn) btn.textContent = `汇率 ${formatFxRate(getFxRate())}`;
  }
  function parsePrice(raw) {
    const s = String(raw || "").trim();
    if (!s) return { isFoc: false, isEmpty: true, value: 0 };
    if (/^foc$/i.test(s)) return { isFoc: true, isEmpty: false, value: 0 };
    const n = parseFloat(s.replace(/[^0-9.\-]/g, ""));
    return { isFoc: false, isEmpty: false, value: isNaN(n) ? 0 : n };
  }

  function compressImageFile(file, maxDim = 560, keepAlpha = false) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = ev => {
        const img = new Image();
        img.onload = () => {
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            const ratio = Math.min(maxDim / width, maxDim / height);
            width = Math.round(width * ratio);
            height = Math.round(height * ratio);
          }
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          canvas.getContext("2d").drawImage(img, 0, 0, width, height);
          const mime = (keepAlpha || file.type === "image/png") ? "image/png" : "image/jpeg";
          resolve(mime === "image/jpeg" ? canvas.toDataURL(mime, 0.85) : canvas.toDataURL(mime));
        };
        img.onerror = reject;
        img.src = ev.target.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  function saveState() {
    document.querySelectorAll("[data-field]").forEach(el => {
      state.fields[el.dataset.field] = el.innerHTML;
    });
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(state)); } catch (e) {}
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.items)) {
        state = { ...createBlankState(false), ...parsed };
      }
    } catch (e) {}
  }

  /* ===== Unified Media Image Resolution & Local Path / Clipboard Helpers ===== */
  async function resolveMediaForSheetImage(mediaItem) {
    if (!mediaItem || mediaItem.kind !== "image") {
      showToast("请选择图片素材作为单据图像");
      return "";
    }
    const cachedFile = SessionMediaManager.getFile(mediaItem.relPath);
    if (cachedFile) {
      try {
        return await compressImageFile(cachedFile, 560, false);
      } catch (e) {}
    }
    if (isValidThumbDataUrl(mediaItem.thumb)) {
      return mediaItem.thumb;
    }
    showToast("暂无可用缩略图，请先扫描目录关联或手动重选图片");
    return "";
  }

  function buildLocalDisplayPath(relPath) {
    const cleanRel = String(relPath || "").replace(/\\/g, "/").replace(/^\/+/, "");
    if (location.protocol === "file:") {
      const dirDecoded = decodeURIComponent(location.pathname.replace(/\/[^/]+$/, ""));
      const dirClean = dirDecoded.replace(/\/+$/, "");
      return cleanRel ? `${dirClean}/${cleanRel}` : dirClean;
    }
    return cleanRel;
  }

  function openCopyPathModal(pathStr) {
    const modal = document.getElementById("copyPathModal");
    const inp = document.getElementById("copyPathInput");
    inp.value = pathStr;
    modal.classList.add("open");
    setTimeout(() => {
      inp.focus();
      inp.select();
    }, 30);
  }

  async function copyLocalPathWithFallback(relPath) {
    const fullPath = buildLocalDisplayPath(relPath);
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      try {
        await navigator.clipboard.writeText(fullPath);
        showToast("已复制路径，在 Finder 按 ⌘⇧G 粘贴即可直达文件");
        return;
      } catch (e) {}
    }
    try {
      const ta = document.createElement("textarea");
      ta.value = fullPath;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      if (ok) {
        showToast("已复制路径，在 Finder 按 ⌘⇧G 粘贴即可直达文件");
        return;
      }
    } catch (e) {}
    openCopyPathModal(fullPath);
  }

  /* ===== Template Select UI ===== */
  function renderTemplateSelect(selectedId = "") {
    const sel = document.getElementById("templateSelect");
    const delBtn = document.getElementById("btnDeleteTemplate");
    const list = savedTemplatesCache;

    sel.innerHTML = "";
    const defOpt = document.createElement("option");
    defOpt.value = "";
    defOpt.textContent = list.length ? `我的模版 (${list.length}套) / 示例` : "选择模版 / 示例";
    sel.appendChild(defOpt);

    if (list.length > 0) {
      const myGroup = document.createElement("optgroup");
      myGroup.label = "我保存的模版";
      list.forEach(tpl => {
        const opt = document.createElement("option");
        opt.value = tpl.id;
        opt.textContent = tpl.name;
        myGroup.appendChild(opt);
      });
      sel.appendChild(myGroup);
    }

    const sysGroup = document.createElement("optgroup");
    sysGroup.label = "参考示例";
    BUILTIN_SAMPLES.forEach(s => {
      const opt = document.createElement("option");
      opt.value = s.id;
      opt.textContent = s.name;
      sysGroup.appendChild(opt);
    });
    sel.appendChild(sysGroup);

    sel.value = selectedId;
    const isBuiltin = BUILTIN_SAMPLES.some(s => s.id === selectedId);
    delBtn.disabled = !selectedId || isBuiltin;
  }

  /* ===== View Switcher, Category Helpers & Catalog Workspace Logic ===== */
  const DEFAULT_CATEGORIES = ["风扇", "灯具", "太阳能", "电池", "配件"];

  function renderFactoryEntryBadge() {
    const mediaList = Array.isArray(factoryLibrary && factoryLibrary.media) ? factoryLibrary.media : [];
    const imgCount = mediaList.filter(m => m.kind === "image").length;
    const vidCount = mediaList.filter(m => m.kind === "video").length;
    const badgeEl = document.getElementById("cwFactoryEntryBadge");
    if (badgeEl) badgeEl.textContent = `图${imgCount}·视${vidCount}`;
    const entryEl = document.getElementById("cwFactoryEntry");
    if (entryEl) entryEl.classList.toggle("active", workspaceEditorMode === "factory");
  }

  function updateCatalogCounts() {
    const cnt = productsCache.length;
    const c1 = document.getElementById("catalogCount");
    const c2 = document.getElementById("catalogTabCount");
    if (c1) c1.textContent = cnt;
    if (c2) c2.textContent = cnt;
    renderFactoryEntryBadge();

    const dl = document.getElementById("categorySuggestions");
    if (dl) {
      const seen = new Set(DEFAULT_CATEGORIES);
      productsCache.forEach(p => {
        const cat = (p.category || "").trim();
        if (cat) seen.add(cat);
      });
      dl.innerHTML = "";
      seen.forEach(cat => {
        const opt = document.createElement("option");
        opt.value = cat;
        dl.appendChild(opt);
      });
    }
  }

  function switchView(viewName) {
    currentView = (viewName === "catalog" || viewName === "customer" || viewName === "today") ? viewName : "sheet";
    closePicPopover();
    closeCustomerPickerModal();
    if (currentView !== "sheet") {
      closeCatalog();
    }
    document.body.classList.toggle("view-catalog", currentView === "catalog");
    document.body.classList.toggle("view-customer", currentView === "customer");
    document.body.classList.toggle("view-today", currentView === "today");
    document.querySelectorAll(".view-tab").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.view === currentView);
    });
    if (currentView === "catalog") {
      renderCatalogWorkspace();
    } else if (currentView === "customer") {
      renderCustomerWorkspace();
    } else if (currentView === "today") {
      renderToday();
    } else {
      updateCatalogCounts();
      updateCustomerCounts();
    }
  }

  function getCategoryMeta(list) {
    const cats = [];
    const seen = new Set();
    let hasUncat = false;
    (list || []).forEach(p => {
      const c = (p.category || "").trim();
      if (!c) {
        hasUncat = true;
      } else if (!seen.has(c)) {
        seen.add(c);
        cats.push(c);
      }
    });
    return { cats, hasUncat };
  }

  function renderCategoryFilterBar(containerEl, activeCat, onSelect) {
    if (!containerEl) return { resolvedCat: "__all__" };
    const { cats, hasUncat } = getCategoryMeta(productsCache);
    let resolved = activeCat || "__all__";
    if (resolved !== "__all__") {
      if (resolved === "__uncat__" && !hasUncat) resolved = "__all__";
      else if (resolved !== "__uncat__" && !cats.includes(resolved)) resolved = "__all__";
    }

    containerEl.innerHTML = "";
    const pills = [{ key: "__all__", label: "全部" }];
    cats.forEach(c => pills.push({ key: c, label: c }));
    if (hasUncat) pills.push({ key: "__uncat__", label: "未分类" });

    pills.forEach(item => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `cat-pill ${resolved === item.key ? "active" : ""}`;
      btn.textContent = item.label;
      btn.addEventListener("click", () => onSelect(item.key));
      containerEl.appendChild(btn);
    });
    return { resolvedCat: resolved };
  }

  function filterProducts(query, catFilter) {
    const q = String(query || "").trim().toLowerCase();
    return productsCache.filter(p => {
      const pCat = (p.category || "").trim();
      if (catFilter === "__uncat__" && pCat !== "") return false;
      if (catFilter !== "__all__" && catFilter !== "__uncat__" && pCat !== catFilter) return false;
      if (!q) return true;
      return (p.model || "").toLowerCase().includes(q)
        || (p.desc || "").toLowerCase().includes(q)
        || pCat.toLowerCase().includes(q)
        || (p.assetFolder || "").toLowerCase().includes(q);
    });
  }

  function refreshAllCatalogUIs() {
    updateCatalogCounts();
    if (currentView === "catalog") {
      renderWorkspaceSidebar();
      if (workspaceEditorMode === "edit" && selectedCatalogProdId) {
        const latest = productsCache.find(p => p.id === selectedCatalogProdId);
        if (!latest) {
          openWorkspaceEmpty();
        } else {
          updateWorkspaceEditorHeader(latest.model, latest.category, true);
        }
      }
    }
    if (document.getElementById("catalogDrawer").classList.contains("open")) {
      renderCatalogList();
    }
  }

  function getFormEffectiveFolder() {
    const custom = document.getElementById("fAssetFolder").value.trim();
    const model = document.getElementById("fModel").value.trim();
    return sanitizeAssetFolder(custom || model);
  }

  function revokeFormTempUrls(clearUnsavedFiles = true) {
    for (const relPath of formPendingRelPaths) {
      SessionMediaManager.revokeCachedUrl(relPath);
      if (clearUnsavedFiles) {
        const keyLower = relPath.toLowerCase();
        const isPersisted = productsCache.some(p =>
          Array.isArray(p.media) && p.media.some(m => m.relPath.toLowerCase() === keyLower)
        ) || (Array.isArray(factoryLibrary.media) && factoryLibrary.media.some(m => m.relPath.toLowerCase() === keyLower));
        if (!isPersisted) {
          SessionMediaManager.sessionFileMap.delete(keyLower);
        }
      }
    }
    formPendingRelPaths = [];
  }

  function openCatalog() {
    if (currentView !== "sheet") {
      switchView("sheet");
    }
    document.getElementById("drawerBackdrop").classList.add("open");
    document.getElementById("catalogDrawer").classList.add("open");
    renderCatalogList();
  }

  function closeCatalog() {
    document.getElementById("drawerBackdrop").classList.remove("open");
    document.getElementById("catalogDrawer").classList.remove("open");
  }

  function getPrimaryImageIdFromMedia(mediaList) {
    const list = Array.isArray(mediaList) ? mediaList : [];
    const mainImg = list.find(m => m.kind === "image" && m.role === "main");
    if (mainImg) return mainImg.id;
    const firstImg = list.find(m => m.kind === "image");
    return firstImg ? firstImg.id : null;
  }

  async function syncFormPrimaryImageFromWall(preferredId = null, forceUpdateDataUrl = false) {
    const images = formMedia.filter(m => m.kind === "image");
    if (images.length === 0) {
      if (forceUpdateDataUrl) formImgDataUrl = "";
      return;
    }
    let targetImg = preferredId ? images.find(m => m.id === preferredId) : null;
    if (!targetImg) {
      const curMainId = getPrimaryImageIdFromMedia(formMedia);
      targetImg = images.find(m => m.id === curMainId) || images[0];
    }
    if (!targetImg) return;

    formMedia.forEach(m => {
      if (m.kind === "image") {
        if (m.id === targetImg.id) {
          m.role = "main";
        } else if (m.role === "main") {
          m.role = "detail";
        }
      }
    });

    if (forceUpdateDataUrl || !isSafeImageDataUrl(formImgDataUrl)) {
      const dataUrl = await resolveMediaForSheetImage(targetImg);
      if (dataUrl) formImgDataUrl = dataUrl;
    }
  }

  function updateWorkspaceEditorHeader(modelText, categoryText, isExisting) {
    const heading = document.getElementById("prodFormHeading");
    const badge = document.getElementById("cwEditorCatBadge");
    const addBtn = document.getElementById("cwBtnAddToSheet");
    const delBtn = document.getElementById("cwBtnDeleteProd");
    const trimmedModel = String(modelText || "").trim();
    const trimmedCat = String(categoryText || "").trim();

    if (isExisting) {
      heading.textContent = trimmedModel || "未命名产品";
      addBtn.style.display = "";
      addBtn.disabled = false;
      delBtn.style.display = "";
    } else {
      heading.textContent = trimmedModel ? `新建产品：${trimmedModel}` : "新建产品";
      addBtn.style.display = "none";
      delBtn.style.display = "none";
    }
    if (trimmedCat) {
      badge.textContent = trimmedCat;
      badge.style.display = "";
    } else {
      badge.style.display = "none";
    }
  }

  function resetProdForm(clearUnsavedFiles = true) {
    revokeFormTempUrls(clearUnsavedFiles);
    editingProductId = null;
    formImgDataUrl = "";
    formComponents = [];
    formSelectedAddons = new Map();
    formMedia = [];
    formOriginalEffectiveFolder = "";
    cwMediaFilter = "all";
    document.querySelectorAll("#cwMediaFilters .cw-filter-btn").forEach(b => {
      b.classList.toggle("active", b.dataset.filter === "all");
    });
    document.getElementById("fModel").value = "";
    document.getElementById("fCategory").value = "";
    document.getElementById("fUnit").innerHTML = buildUnitOptionsHTML("PCS");
    document.getElementById("fPrice").value = "";
    document.getElementById("fCost").value = "";
    document.getElementById("fPpc").value = "";
    document.getElementById("fAssetFolder").value = "";
    document.getElementById("fDesc").value = "";
    document.getElementById("fGw").value = "";
    document.getElementById("fNw").value = "";
    document.getElementById("fCbm").value = "";
    updateWorkspaceEditorHeader("", "", false);
    renderFormComponents();
    renderFormMediaList();
  }

  function openWorkspaceEmpty() {
    resetProdForm();
    workspaceEditorMode = "empty";
    selectedCatalogProdId = null;
    document.getElementById("cwEmptyState").style.display = "flex";
    document.getElementById("cwEditorPane").classList.remove("show");
    document.getElementById("cwFactoryPane").classList.remove("show");
    renderWorkspaceSidebar();
  }

  function openProdFormForCreate() {
    resetProdForm();
    workspaceEditorMode = "create";
    selectedCatalogProdId = null;
    document.getElementById("cwEmptyState").style.display = "none";
    document.getElementById("cwFactoryPane").classList.remove("show");
    document.getElementById("cwEditorPane").classList.add("show");
    renderWorkspaceSidebar();
    setTimeout(() => document.getElementById("fModel").focus(), 20);
  }

  function openFactoryLibraryPane(switchToWorkspace = false) {
    if (switchToWorkspace && currentView !== "catalog") {
      switchView("catalog");
    }
    revokeFormTempUrls();
    workspaceEditorMode = "factory";
    selectedCatalogProdId = null;
    editingProductId = null;
    document.getElementById("cwEmptyState").style.display = "none";
    document.getElementById("cwEditorPane").classList.remove("show");
    document.getElementById("cwFactoryPane").classList.add("show");
    renderWorkspaceSidebar();
    renderFactoryMediaWall();
  }

  function getMediaPreviewSrc(m, trackTemp = false) {
    if (m && m.kind === "video") {
      return isValidThumbDataUrl(m.thumb) ? m.thumb : "";
    }
    const cachedUrl = SessionMediaManager.getOrCreateObjectUrl(m.relPath);
    if (cachedUrl) return cachedUrl;
    if (isValidThumbDataUrl(m.thumb)) return m.thumb;
    if (m.kind === "image" && m.relPath) return encodeRelPath(m.relPath);
    return "";
  }

  function triggerDownloadMedia(m) {
    const objUrl = SessionMediaManager.getOrCreateObjectUrl(m.relPath);
    const href = objUrl || encodeRelPath(m.relPath);
    if (!href) return;
    const a = document.createElement("a");
    a.href = href;
    a.download = m.fileName || "media";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  function buildDraftMediaProd() {
    return normalizeProduct({
      id: editingProductId || "__draft__",
      model: document.getElementById("fModel").value.trim() || "新建产品",
      category: document.getElementById("fCategory").value.trim(),
      unit: (document.getElementById("fUnit").value || "PCS").trim().toUpperCase(),
      price: document.getElementById("fPrice").value.trim(),
      cost: document.getElementById("fCost").value.trim(),
      pcsPerCtn: document.getElementById("fPpc").value.trim(),
      desc: document.getElementById("fDesc").value.trim(),
      gw: document.getElementById("fGw").value.trim(),
      nw: document.getElementById("fNw").value.trim(),
      cbm: document.getElementById("fCbm").value.trim(),
      img: formImgDataUrl,
      assetFolder: document.getElementById("fAssetFolder").value.trim(),
      components: formComponents,
      media: formMedia
    }, { warn: false });
  }

  function renderFormMediaList() {
    const listEl = document.getElementById("formMediaList");
    const countEl = document.getElementById("formMediaCount");
    const guideEl = document.getElementById("formMediaPendingGuide");
    const guideTextEl = document.getElementById("formMediaPendingText");
    const hasLegacyOnlyImg = formMedia.filter(m => m.kind === "image").length === 0 && isSafeImageDataUrl(formImgDataUrl);
    countEl.textContent = formMedia.length + (hasLegacyOnlyImg ? 1 : 0);
    listEl.innerHTML = "";

    const folder = getFormEffectiveFolder();
    const hasPending = formMedia.some(m => m.pendingArchive);
    if (hasPending) {
      guideEl.style.display = "flex";
      guideTextEl.textContent = `已暂存预览，请将原文件放入 product-assets/${folder}/ 以永久保留`;
    } else {
      guideEl.style.display = "none";
    }

    const primaryId = getPrimaryImageIdFromMedia(formMedia);
    const filtered = formMedia.filter(m => {
      if (cwMediaFilter === "image") return m.kind === "image";
      if (cwMediaFilter === "video") return m.kind === "video";
      if (cwMediaFilter === "packaging") return m.role === "packaging";
      return true;
    });

    if (hasLegacyOnlyImg && (cwMediaFilter === "all" || cwMediaFilter === "image")) {
      const legacyCard = document.createElement("div");
      legacyCard.className = "cw-media-card is-main";
      legacyCard.innerHTML = `
        <div class="cw-media-thumb-box" title="已保存的单据主图">
          <img src="${escapeHtml(formImgDataUrl)}" alt="主图">
          <span class="cw-role-badge main-badge">★ 单据主图</span>
        </div>
        <div class="cw-media-card-foot">
          <div class="cw-media-fname" title="已保存的单据主图">单据主图（已保存）</div>
          <div class="cw-media-card-btns">
            <button class="pbtn pbtn-xs pbtn-del" type="button">删</button>
          </div>
        </div>
      `;
      legacyCard.querySelector(".pbtn-del").addEventListener("click", () => {
        formImgDataUrl = "";
        renderFormMediaList();
        showToast("已移除旧版单据主图（点击「保存产品」生效）");
      });
      listEl.appendChild(legacyCard);
    }

    if (filtered.length === 0 && !(hasLegacyOnlyImg && (cwMediaFilter === "all" || cwMediaFilter === "image"))) {
      const empty = document.createElement("div");
      empty.className = "cw-media-empty";
      empty.textContent = formMedia.length === 0
        ? "暂无图片或视频素材，可拖入文件、点击上方「+ 添加图片/视频」，或通过「扫描目录关联」批量导入"
        : "当前筛选标签下暂无素材";
      listEl.appendChild(empty);
      return;
    }

    filtered.forEach(m => {
      const isPrimary = m.kind === "image" && m.id === primaryId;
      const card = document.createElement("div");
      card.className = `cw-media-card ${isPrimary ? "is-main" : ""}`;

      const thumbBox = document.createElement("div");
      thumbBox.className = "cw-media-thumb-box";
      thumbBox.title = "点击打开灯箱预览";
      const previewSrc = getMediaPreviewSrc(m);
      if (previewSrc) {
        const img = document.createElement("img");
        img.src = previewSrc;
        img.alt = m.fileName;
        img.onerror = () => {
          img.remove();
          if (m.kind !== "video") {
            const ph = document.createElement("span");
            ph.textContent = "图片未加载";
            thumbBox.insertBefore(ph, thumbBox.firstChild);
          }
        };
        thumbBox.appendChild(img);
      } else if (m.kind !== "video") {
        const ph = document.createElement("span");
        ph.textContent = "无缩略图";
        thumbBox.appendChild(ph);
      }

      const roleBadge = document.createElement("span");
      roleBadge.className = "cw-role-badge";
      if (isPrimary) {
        roleBadge.classList.add("main-badge");
        roleBadge.textContent = "★ 单据主图";
      } else if (m.role === "packaging") {
        roleBadge.classList.add("pkg-badge");
        roleBadge.textContent = "包装";
      } else if (m.kind === "video") {
        roleBadge.classList.add("vid-badge");
        roleBadge.textContent = "视频";
      } else {
        roleBadge.textContent = ROLE_LABELS[m.role] || "细节";
      }
      thumbBox.appendChild(roleBadge);

      if (m.pendingArchive) {
        const pd = document.createElement("span");
        pd.className = "cw-pending-dot";
        pd.textContent = "待归档";
        thumbBox.appendChild(pd);
      }

      if (m.kind === "video") {
        const playEl = document.createElement("span");
        playEl.className = "cw-play-overlay";
        playEl.textContent = "▶";
        thumbBox.appendChild(playEl);

        const durEl = document.createElement("span");
        durEl.className = "cw-duration-badge";
        durEl.textContent = m.duration ? formatDuration(m.duration) : "视频";
        thumbBox.appendChild(durEl);
      }

      const openPreview = () => {
        const savedProd = editingProductId ? productsCache.find(p => p.id === editingProductId) : null;
        const isSyncedWithSaved = Boolean(savedProd && JSON.stringify(savedProd.media || []) === JSON.stringify(formMedia));
        if (isSyncedWithSaved) {
          openMediaModal(editingProductId, m.id);
        } else {
          openMediaModal("__draft__", m.id, buildDraftMediaProd());
        }
      };
      thumbBox.addEventListener("click", openPreview);

      const foot = document.createElement("div");
      foot.className = "cw-media-card-foot";

      const fname = document.createElement("div");
      fname.className = "cw-media-fname";
      fname.textContent = m.fileName;
      fname.title = m.relPath;

      const btns = document.createElement("div");
      btns.className = "cw-media-card-btns";

      const btnPreview = document.createElement("button");
      btnPreview.type = "button";
      btnPreview.className = "pbtn pbtn-xs";
      btnPreview.textContent = "预览";
      btnPreview.addEventListener("click", openPreview);
      btns.appendChild(btnPreview);

      if (m.kind === "image" && !isPrimary) {
        const btnMain = document.createElement("button");
        btnMain.type = "button";
        btnMain.className = "pbtn pbtn-xs pbtn-add";
        btnMain.textContent = "设主图";
        btnMain.addEventListener("click", async () => {
          await syncFormPrimaryImageFromWall(m.id, true);
          renderFormMediaList();
          showToast(`已将「${m.fileName}」设为单据主图（保存产品后生效）`);
        });
        btns.appendChild(btnMain);
      }

      const btnDel = document.createElement("button");
      btnDel.type = "button";
      btnDel.className = "pbtn pbtn-xs pbtn-del";
      btnDel.textContent = "删";
      btnDel.addEventListener("click", async () => {
        const realIdx = formMedia.findIndex(x => x.id === m.id);
        if (realIdx >= 0) {
          formMedia.splice(realIdx, 1);
        }
        if (isPrimary) {
          await syncFormPrimaryImageFromWall(null, true);
        }
        renderFormMediaList();
      });
      btns.appendChild(btnDel);

      foot.appendChild(fname);
      foot.appendChild(btns);
      card.appendChild(thumbBox);
      card.appendChild(foot);
      listEl.appendChild(card);
    });
  }

  // 文件对象只是指向磁盘的引用，微信等临时文件随时会被删；必须马上读进内存
  async function readIntoMemory(fileList) {
    const results = await Promise.all(Array.from(fileList || []).map(async f => {
      if (!f) return null;
      try {
        const copy = new File([await f.arrayBuffer()], f.name, { type: f.type, lastModified: f.lastModified });
        return copy;
      } catch (e) {
        showToast(`读不到「${f.name}」，请先另存到文件夹再拖进来`);
        return null;
      }
    }));
    return results.filter(Boolean);
  }

  async function addFilesToMediaList(fileList, targetList, folderName, trackFormTemp = false, opts = {}) {
    const isFactory = Boolean(opts && opts.isFactory);
    const files = await readIntoMemory(fileList);
    let added = 0;
    let skipped = 0;
    for (const file of files) {
      if (!file || String(file.name || "").startsWith(".")) {
        skipped++;
        continue;
      }
      const kind = classifyMediaFile(file);
      if (!kind) {
        skipped++;
        continue;
      }
      const relPath = `product-assets/${folderName}/${file.name}`;
      SessionMediaManager.setFile(relPath, file);
      if (trackFormTemp) {
        formPendingRelPaths.push(relPath);
      }

      let meta = { thumb: "", width: 0, height: 0, duration: 0 };
      if (kind === "image") {
        meta = await generateImageThumb(file, 240, 0.72);
      } else {
        meta = await generateVideoThumbAndMeta(file, 240, 0.72);
      }

      const existIdx = targetList.findIndex(
        m => m.relPath.toLowerCase() === relPath.toLowerCase() || m.fileName.toLowerCase() === file.name.toLowerCase()
      );
      if (existIdx >= 0) {
        const old = targetList[existIdx];
        targetList[existIdx] = {
          ...old,
          kind,
          fileName: file.name,
          relPath,
          thumb: meta.thumb || old.thumb || "",
          mimeType: file.type || old.mimeType || "",
          size: file.size || old.size || 0,
          duration: meta.duration || old.duration,
          width: meta.width || old.width,
          height: meta.height || old.height,
          pendingArchive: false
        };
      } else {
        const newItem = {
          id: genId("med"),
          kind,
          role: isFactory ? inferFactoryRole(file.name) : inferMediaRole(file.name, kind),
          fileName: file.name,
          relPath,
          thumb: meta.thumb || "",
          mimeType: file.type || "",
          size: file.size || 0,
          title: "",
          pendingArchive: false,
          addedAt: Date.now()
        };
        if (meta.duration > 0) newItem.duration = meta.duration;
        if (meta.width > 0) newItem.width = meta.width;
        if (meta.height > 0) newItem.height = meta.height;
        targetList.push(newItem);
      }
      added++;
    }
    return { added, skipped };
  }

  function renderFactoryMediaWall() {
    const listEl = document.getElementById("factoryMediaList");
    const countEl = document.getElementById("factoryMediaCount");
    const guideEl = document.getElementById("factoryMediaPendingGuide");
    const allMedia = Array.isArray(factoryLibrary && factoryLibrary.media) ? factoryLibrary.media : [];
    if (countEl) countEl.textContent = allMedia.length;
    if (!listEl) return;

    const hasPending = allMedia.some(m => m.pendingArchive);
    if (guideEl) guideEl.style.display = hasPending ? "flex" : "none";

    const filtered = allMedia.filter(m => {
      if (factoryVideoOnly && m.kind !== "video") return false;
      if (factorySceneFilter !== "all" && (m.role || "other") !== factorySceneFilter) return false;
      return true;
    });

    listEl.innerHTML = "";
    if (filtered.length === 0) {
      const empty = document.createElement("div");
      empty.className = "cw-media-empty";
      empty.textContent = allMedia.length === 0
        ? "暂无工厂或公司素材，可拖入车间、仓库、质检、装柜、证书图片或视频，或点击「扫描 _FACTORY 目录」批量导入"
        : "当前场景或视频筛选下暂无素材";
      listEl.appendChild(empty);
      return;
    }

    filtered.forEach(m => {
      const sceneRole = FACTORY_ROLE_SET.has(m.role) ? m.role : inferFactoryRole(m.fileName);
      const card = document.createElement("div");
      card.className = "cw-media-card";

      const thumbBox = document.createElement("div");
      thumbBox.className = "cw-media-thumb-box";
      thumbBox.title = "点击打开灯箱预览";
      const previewSrc = getMediaPreviewSrc(m);
      if (previewSrc) {
        const img = document.createElement("img");
        img.src = previewSrc;
        img.alt = m.fileName;
        img.onerror = () => {
          img.remove();
          if (m.kind !== "video") {
            const ph = document.createElement("span");
            ph.textContent = "图片未加载";
            thumbBox.insertBefore(ph, thumbBox.firstChild);
          }
        };
        thumbBox.appendChild(img);
      } else if (m.kind !== "video") {
        const ph = document.createElement("span");
        ph.textContent = "无缩略图";
        thumbBox.appendChild(ph);
      }

      const roleBadge = document.createElement("span");
      roleBadge.className = `cw-role-badge scene-${sceneRole}`;
      roleBadge.textContent = FACTORY_ROLE_LABELS[sceneRole] || "其他";
      thumbBox.appendChild(roleBadge);

      if (m.pendingArchive) {
        const pd = document.createElement("span");
        pd.className = "cw-pending-dot";
        pd.textContent = "待归档";
        thumbBox.appendChild(pd);
      }

      if (m.kind === "video") {
        const playEl = document.createElement("span");
        playEl.className = "cw-play-overlay";
        playEl.textContent = "▶";
        thumbBox.appendChild(playEl);

        const durEl = document.createElement("span");
        durEl.className = "cw-duration-badge";
        durEl.textContent = m.duration ? formatDuration(m.duration) : "视频";
        thumbBox.appendChild(durEl);
      }

      const openPreview = () => openMediaModal(FACTORY_LIBRARY_ID, m.id);
      thumbBox.addEventListener("click", openPreview);

      const foot = document.createElement("div");
      foot.className = "cw-media-card-foot";

      const fname = document.createElement("div");
      fname.className = "cw-media-fname";
      fname.textContent = m.fileName;
      fname.title = m.relPath;

      const sceneSelect = document.createElement("select");
      sceneSelect.className = "cw-scene-select";
      sceneSelect.title = "调整所属场景分类";
      FACTORY_SCENE_ROLES.forEach(r => {
        const opt = document.createElement("option");
        opt.value = r.key;
        opt.textContent = r.label;
        if (r.key === sceneRole) opt.selected = true;
        sceneSelect.appendChild(opt);
      });
      sceneSelect.addEventListener("change", async e => {
        const nextRole = e.target.value;
        const copy = JSON.parse(JSON.stringify(factoryLibrary));
        const target = (copy.media || []).find(x => x.id === m.id);
        if (!target) return;
        target.role = nextRole;
        const saved = await persistMediaRecord({ ...copy, updatedAt: Date.now() }, "更新场景分类");
        if (saved) {
          showToast(`已将「${m.fileName}」归类为：${FACTORY_ROLE_LABELS[nextRole] || nextRole}`);
        } else {
          e.target.value = sceneRole;
        }
      });

      const btns = document.createElement("div");
      btns.className = "cw-media-card-btns";

      const btnPreview = document.createElement("button");
      btnPreview.type = "button";
      btnPreview.className = "pbtn pbtn-xs";
      btnPreview.textContent = "预览";
      btnPreview.addEventListener("click", openPreview);
      btns.appendChild(btnPreview);

      const btnCopy = document.createElement("button");
      btnCopy.type = "button";
      btnCopy.className = "pbtn pbtn-xs";
      btnCopy.textContent = "复制路径";
      btnCopy.addEventListener("click", () => copyLocalPathWithFallback(m.relPath));
      btns.appendChild(btnCopy);

      const btnDel = document.createElement("button");
      btnDel.type = "button";
      btnDel.className = "pbtn pbtn-xs pbtn-del";
      btnDel.textContent = "删";
      btnDel.addEventListener("click", async () => {
        if (!confirm(`确定移除「${m.fileName}」的素材关联吗？（不会删除硬盘原文件）`)) return;
        const nextMedia = (factoryLibrary.media || []).filter(x => x.id !== m.id);
        const saved = await persistMediaRecord({ ...factoryLibrary, media: nextMedia, updatedAt: Date.now() }, "移除工厂素材");
        if (saved) {
          showToast(`已移除工厂素材：${m.fileName}`);
        }
      });
      btns.appendChild(btnDel);

      foot.appendChild(fname);
      foot.appendChild(sceneSelect);
      foot.appendChild(btns);
      card.appendChild(thumbBox);
      card.appendChild(foot);
      listEl.appendChild(card);
    });
  }

  function calcProdBaseCost(prod) {
    const comps = Array.isArray(prod.components) ? prod.components : [];
    const included = comps.filter(c => c.type === "included");
    if (included.length > 0) {
      return included.reduce((sum, c) => sum + (parseFloat(c.cost) || 0), 0);
    }
    return parseFloat(prod.cost) || 0;
  }

  function updateFormCostSummary() {
    const included = formComponents.filter(c => c.type === "included");
    const costInput = document.getElementById("fCost");
    let baseCost = 0;
    if (included.length > 0) {
      baseCost = included.reduce((s, c) => s + (parseFloat(c.cost) || 0), 0);
      costInput.value = baseCost.toFixed(2);
    } else {
      baseCost = parseFloat(costInput.value) || 0;
    }
    const sellPrice = parseFloat(document.getElementById("fPrice").value) || 0;
    const chosenEntries = Array.from(formSelectedAddons.entries())
      .map(([i, qty]) => ({ comp: formComponents[i], qty: Math.max(1, parseInt(qty, 10) || 1) }))
      .filter(x => x.comp && x.comp.type === "addon");
    const addonCost = chosenEntries.reduce((s, x) => s + (parseFloat(x.comp.cost) || 0) * x.qty, 0);
    const addonSell = chosenEntries.reduce((s, x) => s + (parseFloat(x.comp.sell) || 0) * x.qty, 0);
    const totalCost = baseCost + addonCost;
    const totalSell = sellPrice + addonSell;
    const profit = totalSell - totalCost;
    const margin = totalSell > 0 ? ((profit / totalSell) * 100).toFixed(1) : "0.0";
    const sym = getSymbol(state.currency);
    const costLabel = chosenEntries.length > 0 ? `组合总成本(含${chosenEntries.length}选配)` : "标配总成本";
    const sellLabel = chosenEntries.length > 0 ? `组合卖价(含${chosenEntries.length}选配)` : "参考卖价";
    document.getElementById("formCostSummary").innerHTML = `
      <span>${costLabel}: <b>${sym}${totalCost.toFixed(2)}</b></span>
      <span>${sellLabel}: <b>${sym}${totalSell.toFixed(2)}</b></span>
      <span>预估毛利: <b class="${profit >= 0 ? "profit-pos" : "profit-neg"}">${sym}${profit.toFixed(2)} (${margin}%)</b></span>
    `;
  }

  function renderFormComponents() {
    const wrap = document.getElementById("compList");
    wrap.innerHTML = "";
    if (formComponents.length === 0) {
      wrap.innerHTML = `<div style="font-size:11.5px; color:#94A3B8; text-align:center; padding:8px 0;">可添加标配部件（如风扇主机、电池、彩盒）或选配配件（如遥控器、太阳能板）</div>`;
      updateFormCostSummary();
      return;
    }
    formComponents.forEach((c, idx) => {
      const row = document.createElement("div");
      row.className = "comp-row";
      const isInc = c.type === "included";
      const isChecked = !isInc && formSelectedAddons.has(idx);
      const pickQty = isChecked ? Math.max(1, parseInt(formSelectedAddons.get(idx), 10) || 1) : 1;
      row.innerHTML = `
        <select class="c-type" title="标配计入成品成本；选配开单时勾选加价">
          <option value="included" ${isInc ? "selected" : ""}>标配</option>
          <option value="addon" ${!isInc ? "selected" : ""}>选配</option>
        </select>
        <input class="c-name" placeholder="${isInc ? "英文部件名(写入单据)" : "英文选配名(写入单据)"}" value="">
        <input class="c-cn" placeholder="中文备注(仅自己看)" value="" title="方便自己快速识别，开单和导出PDF不会显示">
        <input class="c-cost" placeholder="成本" value="${escapeHtml(c.cost || "")}" title="内部采购成本">
        <input class="c-sell" placeholder="${isInc ? "已含" : "+卖价"}" value="${isInc ? "" : escapeHtml(c.sell || "")}" ${isInc ? "disabled" : ""} title="客户选此项的卖价/加价">
        ${!isInc ? `<label style="display:inline-flex;align-items:center;gap:3px;font-size:10.5px;color:#475569;cursor:pointer;white-space:nowrap;" title="勾选后点击右上角「+ 加入单据」将一并带入"><input type="checkbox" class="c-addon-pick" ${isChecked ? "checked" : ""}>开单带入</label>` : ""}
        ${!isInc && isChecked ? `<span class="addon-qty-wrap" title="调整该选配数量（如 2 块电池）"><button type="button" class="addon-qty-btn c-qty-dec">−</button><span class="addon-qty-val">${pickQty}</span><button type="button" class="addon-qty-btn c-qty-inc">+</button></span>` : ""}
        <button class="comp-del" type="button" title="删除">×</button>
      `;
      row.querySelector(".c-name").value = c.name || "";
      row.querySelector(".c-cn").value = c.cn || "";

      row.querySelector(".c-type").addEventListener("change", e => {
        formComponents[idx].type = e.target.value;
        if (e.target.value === "included") {
          formComponents[idx].sell = "";
          formSelectedAddons.delete(idx);
        }
        renderFormComponents();
      });
      row.querySelector(".c-name").addEventListener("input", e => {
        formComponents[idx].name = e.target.value;
      });
      row.querySelector(".c-cn").addEventListener("input", e => {
        formComponents[idx].cn = e.target.value;
      });
      row.querySelector(".c-cost").addEventListener("input", e => {
        formComponents[idx].cost = e.target.value;
        updateFormCostSummary();
      });
      row.querySelector(".c-sell").addEventListener("input", e => {
        formComponents[idx].sell = e.target.value;
        updateFormCostSummary();
      });
      const pickCb = row.querySelector(".c-addon-pick");
      if (pickCb) {
        pickCb.addEventListener("change", e => {
          if (e.target.checked) formSelectedAddons.set(idx, 1);
          else formSelectedAddons.delete(idx);
          renderFormComponents();
        });
      }
      const decBtn = row.querySelector(".c-qty-dec");
      const incBtn = row.querySelector(".c-qty-inc");
      if (decBtn) {
        decBtn.addEventListener("click", () => {
          const cur = Math.max(1, parseInt(formSelectedAddons.get(idx), 10) || 1);
          if (cur > 1) formSelectedAddons.set(idx, cur - 1);
          else formSelectedAddons.delete(idx);
          renderFormComponents();
        });
      }
      if (incBtn) {
        incBtn.addEventListener("click", () => {
          const cur = Math.max(1, parseInt(formSelectedAddons.get(idx), 10) || 1);
          formSelectedAddons.set(idx, cur + 1);
          renderFormComponents();
        });
      }
      row.querySelector(".comp-del").addEventListener("click", () => {
        formComponents.splice(idx, 1);
        formSelectedAddons = new Map();
        renderFormComponents();
      });
      wrap.appendChild(row);
    });
    updateFormCostSummary();
  }

  function openProdFormForEdit(prod, switchToWorkspace = true) {
    if (!prod) return;
    if (switchToWorkspace && currentView !== "catalog") {
      switchView("catalog");
    }
    revokeFormTempUrls();
    workspaceEditorMode = "edit";
    selectedCatalogProdId = prod.id;
    editingProductId = prod.id;
    formImgDataUrl = prod.img || "";
    formComponents = Array.isArray(prod.components) ? JSON.parse(JSON.stringify(prod.components)) : [];
    formSelectedAddons = new Map();
    formMedia = Array.isArray(prod.media) ? JSON.parse(JSON.stringify(prod.media)) : [];
    formOriginalEffectiveFolder = getEffectiveAssetFolder(prod);
    cwMediaFilter = "all";
    document.querySelectorAll("#cwMediaFilters .cw-filter-btn").forEach(b => {
      b.classList.toggle("active", b.dataset.filter === "all");
    });

    document.getElementById("fModel").value = prod.model || "";
    document.getElementById("fCategory").value = prod.category || "";
    document.getElementById("fUnit").innerHTML = buildUnitOptionsHTML(prod.unit || "PCS");
    document.getElementById("fPrice").value = prod.price || "";
    document.getElementById("fCost").value = prod.cost || "";
    document.getElementById("fPpc").value = prod.pcsPerCtn || "";
    document.getElementById("fAssetFolder").value = prod.assetFolder || "";
    document.getElementById("fDesc").value = prod.desc || "";
    document.getElementById("fGw").value = prod.gw || "";
    document.getElementById("fNw").value = prod.nw || "";
    document.getElementById("fCbm").value = prod.cbm || "";

    updateWorkspaceEditorHeader(prod.model, prod.category, true);
    document.getElementById("cwEmptyState").style.display = "none";
    document.getElementById("cwFactoryPane").classList.remove("show");
    document.getElementById("cwEditorPane").classList.add("show");
    renderFormComponents();
    renderFormMediaList();
    renderWorkspaceSidebar();
  }

  async function seedSampleProduct() {
    const existing = productsCache.find(p => (p.model || "").toUpperCase() === "DEMO-F05");
    if (existing) {
      if (currentView === "catalog") openProdFormForEdit(existing, false);
      showToast("示例产品 DEMO-F05 已存在于产品库中");
      return existing;
    }
    const sample = normalizeProduct({ ...JSON.parse(JSON.stringify(SAMPLE_COMBO_PRODUCT)), updatedAt: Date.now() });
    if (!(await safeDbPut("products", sample, "载入示例"))) return null;
    productsCache.unshift(sample);
    refreshAllCatalogUIs();
    if (currentView === "catalog") {
      openProdFormForEdit(sample, false);
    }
    showToast("已载入组合风扇示例 DEMO-F05！");
    return sample;
  }

  function insertProductToSheet(prod, selectedAddons = [], overrideImg = "", options = {}) {
    const basePrice = parseFloat(prod.price) || 0;
    const baseCost = calcProdBaseCost(prod);
    const addonSell = selectedAddons.reduce((s, a) => s + (parseFloat(a.sell) || 0) * Math.max(1, parseInt(a.qty, 10) || 1), 0);
    const addonCost = selectedAddons.reduce((s, a) => s + (parseFloat(a.cost) || 0) * Math.max(1, parseInt(a.qty, 10) || 1), 0);
    const finalPrice = basePrice + addonSell;
    const finalCost = baseCost + addonCost;

    const comps = Array.isArray(prod.components) ? prod.components : [];
    const compNameSet = new Set(
      comps.map(c => (c.name || "").trim().toLowerCase()).filter(Boolean)
    );
    const normalizeDescPart = s => s.trim().replace(/^\+\s*/, "").replace(/\s*[×xX*]\s*\d+\s*$/, "").trim().toLowerCase();
    const isCompLine = line => {
      const trimmed = line.trim();
      if (!trimmed || compNameSet.size === 0) return false;
      if (compNameSet.has(normalizeDescPart(trimmed))) return true;
      const commaParts = trimmed.split(/\s*,\s*/).filter(Boolean);
      return commaParts.length > 1 && commaParts.every(p => compNameSet.has(normalizeDescPart(p)));
    };

    const extraDescLines = (prod.desc || "")
      .split(/\r?\n/)
      .map(l => l.trim())
      .filter(l => l && !isCompLine(l));

    const incLines = comps
      .filter(c => c.type === "included" && (c.name || "").trim())
      .map(c => `${c.name.trim()} × 1`);
    const addonLines = selectedAddons
      .filter(a => (a.name || "").trim())
      .map(a => `${a.name.trim()} × ${Math.max(1, parseInt(a.qty, 10) || 1)}`);

    const fullDesc = [...extraDescLines, ...addonLines, ...incLines].join("\n");

    const chosenImg = overrideImg || prod.img || "";
    const newItem = {
      model: prod.model || "",
      desc: fullDesc,
      img: isSafeImageDataUrl(chosenImg) ? chosenImg : "",
      pcsPerCtn: prod.pcsPerCtn || "",
      qty: prod.pcsPerCtn || "1",
      unit: prod.unit || "PCS",
      price: finalPrice > 0 ? finalPrice.toFixed(2) : "",
      cost: finalCost > 0 ? finalCost.toFixed(2) : "",
      gw: prod.gw || "",
      nw: prod.nw || "",
      cbm: prod.cbm || ""
    };
    if (state.items.length === 1 && !state.items[0].model && !state.items[0].desc && !state.items[0].qty && !state.items[0].price) {
      state.items[0] = newItem;
    } else {
      state.items.push(newItem);
    }
    renderItems();
    saveState();
    const extraTxt = selectedAddons.length ? `（含 ${selectedAddons.length} 项选配）` : "";
    const actionObj = (options && options.fromCatalogWorkspace)
      ? { label: "去单据查看", onClick: () => switchView("sheet") }
      : null;
    showToast(`已将「${prod.model || "产品"}」${extraTxt}加入单据`, actionObj);
  }

  function getCardFallbackMedia(prod) {
    const list = Array.isArray(prod.media) ? prod.media : [];
    const mainWithThumb = list.find(m => m.role === "main" && isValidThumbDataUrl(m.thumb));
    if (mainWithThumb) return mainWithThumb;
    return list.find(m => isValidThumbDataUrl(m.thumb)) || null;
  }

  function buildProductThumbHtml(prod, includeMediaCorner = true) {
    const mediaList = Array.isArray(prod.media) ? prod.media : [];
    const imgCount = mediaList.filter(m => m.kind === "image").length;
    const vidCount = mediaList.filter(m => m.kind === "video").length;
    let baseHtml = "无图";
    if (isSafeImageDataUrl(prod.img)) {
      baseHtml = `<img src="${escapeHtml(prod.img)}" alt="pic">`;
    } else {
      const fbMedia = getCardFallbackMedia(prod);
      if (fbMedia && isValidThumbDataUrl(fbMedia.thumb)) {
        baseHtml = `<img src="${escapeHtml(fbMedia.thumb)}" alt="pic">`;
      }
    }
    const cornerHtml = includeMediaCorner
      ? `<span class="thumb-media-count">图${imgCount}·视${vidCount}</span>`
      : "";
    return `${baseHtml}${cornerHtml}`;
  }

  function renderWorkspaceSidebar() {
    updateCatalogCounts();
    const tabsEl = document.getElementById("cwCategoryTabs");
    const listEl = document.getElementById("cwProductList");
    const query = (document.getElementById("cwSearch").value || "").trim();

    const { resolvedCat } = renderCategoryFilterBar(tabsEl, cwCategoryFilter, nextCat => {
      cwCategoryFilter = nextCat;
      renderWorkspaceSidebar();
    });
    cwCategoryFilter = resolvedCat;

    const filtered = filterProducts(query, cwCategoryFilter);
    if (filtered.length === 0) {
      listEl.innerHTML = `<div class="drawer-empty" style="padding:26px 12px;">${
        productsCache.length === 0
          ? `产品库暂无产品。<br>点击上方 <b>「+ 新增产品」</b> 或右侧引导按钮开始录入。`
          : "未找到匹配的产品，请更换筛选条件。"
      }</div>`;
      return;
    }

    const sym = getSymbol(state.currency);
    listEl.innerHTML = "";
    filtered.forEach(prod => {
      const item = document.createElement("div");
      const isSelected = workspaceEditorMode === "edit" && selectedCatalogProdId === prod.id;
      item.className = `cw-list-item ${isSelected ? "active" : ""}`;
      const baseCost = calcProdBaseCost(prod);
      const basePrice = parseFloat(prod.price) || 0;
      const profit = basePrice - baseCost;
      const marginStr = (basePrice > 0 && baseCost > 0)
        ? `毛利 ${((profit / basePrice) * 100).toFixed(0)}%`
        : (baseCost > 0 ? `成本 ${sym}${baseCost.toFixed(2)}` : "");

      item.innerHTML = `
        <div class="cw-item-thumb">${buildProductThumbHtml(prod, true)}</div>
        <div class="cw-item-info">
          <div class="cw-item-top">
            <span class="cw-item-model"></span>
            ${prod.category ? `<span class="cw-cat-badge"></span>` : ""}
          </div>
          <div class="cw-item-sub">
            <span class="cw-item-price">${basePrice > 0 ? `${sym}${basePrice.toFixed(2)}` : "未定价"}</span>
            <span class="cw-item-margin ${basePrice > 0 && baseCost > 0 ? (profit >= 0 ? "profit-pos" : "profit-neg") : ""}">${escapeHtml(marginStr)}</span>
          </div>
        </div>
      `;
      item.querySelector(".cw-item-model").textContent = prod.model || "(未命名型号)";
      const badgeEl = item.querySelector(".cw-cat-badge");
      if (badgeEl) badgeEl.textContent = prod.category;

      item.addEventListener("click", () => openProdFormForEdit(prod, false));
      listEl.appendChild(item);
    });
  }

  function renderCatalogWorkspace() {
    renderWorkspaceSidebar();
    if (workspaceEditorMode === "factory") {
      document.getElementById("cwEmptyState").style.display = "none";
      document.getElementById("cwEditorPane").classList.remove("show");
      document.getElementById("cwFactoryPane").classList.add("show");
      renderFactoryMediaWall();
    } else if (workspaceEditorMode === "empty") {
      document.getElementById("cwEmptyState").style.display = "flex";
      document.getElementById("cwEditorPane").classList.remove("show");
      document.getElementById("cwFactoryPane").classList.remove("show");
    } else if (workspaceEditorMode === "edit") {
      const target = productsCache.find(p => p.id === selectedCatalogProdId);
      if (!target) {
        openWorkspaceEmpty();
      }
    }
  }

  /* ===== Minimalist Quick Picker Drawer (#catalogDrawer) ===== */
  function renderCatalogList() {
    updateCatalogCounts();
    const q = (document.getElementById("catalogSearch").value || "").trim();
    const container = document.getElementById("catalogList");
    const tabsEl = document.getElementById("drawerCategoryTabs");

    const { resolvedCat } = renderCategoryFilterBar(tabsEl, drawerCategoryFilter, nextCat => {
      drawerCategoryFilter = nextCat;
      renderCatalogList();
    });
    drawerCategoryFilter = resolvedCat;

    const filtered = filterProducts(q, drawerCategoryFilter);

    if (filtered.length === 0) {
      container.innerHTML = `<div class="drawer-empty">${
        productsCache.length === 0
          ? `产品库还是空的。<br>点击右上角 <b>「+ 新增」</b> 前往全屏产品库录入，或先载入示例。<br><br><button class="btn btn-accent" id="btnSeedCombo" type="button">载入组合风扇示例 (DEMO-F05)</button>`
          : "未找到匹配的产品，请更换关键词或分类。"
      }</div>`;
      const seedBtn = document.getElementById("btnSeedCombo");
      if (seedBtn) {
        seedBtn.addEventListener("click", async () => {
          await seedSampleProduct();
        });
      }
      return;
    }

    const sym = getSymbol(state.currency);
    container.innerHTML = "";
    filtered.forEach(prod => {
      const card = document.createElement("div");
      card.className = "prod-card";
      const comps = Array.isArray(prod.components) ? prod.components : [];
      const includedComps = comps.filter(c => c.type === "included");
      const addonComps = comps.filter(c => c.type === "addon");
      const baseCost = calcProdBaseCost(prod);
      const basePrice = parseFloat(prod.price) || 0;

      const tags = [];
      if (prod.pcsPerCtn) tags.push(`1 CTN = ${escapeHtml(prod.pcsPerCtn)} ${escapeHtml(prod.unit || "PCS")}`);
      if (includedComps.length > 0) tags.push(`标配 ${includedComps.length} 件套`);

      card.innerHTML = `
        <div class="prod-thumb drawer-thumb-clickable" title="点击打开素材灯箱预览全部图片与视频">${buildProductThumbHtml(prod, true)}</div>
        <div class="prod-info">
          <div class="prod-top">
            <div style="display:flex; align-items:center; gap:6px; min-width:0;">
              <span class="prod-model"></span>
              ${prod.category ? `<span class="cw-cat-badge"></span>` : ""}
            </div>
            <span class="prod-price"></span>
          </div>
          <div class="prod-desc"></div>
          ${tags.length ? `<div class="prod-meta">${tags.map(t => `<span class="prod-tag">${t}</span>`).join("")}</div>` : ""}
          <div class="prod-profit-bar"></div>
          <div class="addon-list"></div>
          <div class="prod-btns">
            <button class="pbtn pbtn-add" type="button">+ 加入单据</button>
            <button class="pbtn pbtn-media" type="button">管理/素材</button>
          </div>
        </div>
      `;
      card.querySelector(".prod-model").textContent = prod.model || "(未命名型号)";
      const catBadge = card.querySelector(".cw-cat-badge");
      if (catBadge) catBadge.textContent = prod.category;
      card.querySelector(".prod-desc").textContent = prod.desc || "暂无规格描述";

      const selectedMap = new Map();
      const priceEl = card.querySelector(".prod-price");
      const profitBar = card.querySelector(".prod-profit-bar");
      const addonBox = card.querySelector(".addon-list");

      function updateCardPricing() {
        const chosen = Array.from(selectedMap.entries())
          .map(([i, qty]) => ({ ...addonComps[i], qty }))
          .filter(a => a && a.name);
        const totalSell = basePrice + chosen.reduce((s, a) => s + (parseFloat(a.sell) || 0) * a.qty, 0);
        const totalCost = baseCost + chosen.reduce((s, a) => s + (parseFloat(a.cost) || 0) * a.qty, 0);
        const profit = totalSell - totalCost;
        const margin = totalSell > 0 ? ((profit / totalSell) * 100).toFixed(1) : "0.0";

        priceEl.textContent = totalSell > 0 ? `${sym}${totalSell.toFixed(2)} / ${prod.unit || "PCS"}` : "";
        if (totalCost > 0) {
          profitBar.style.display = "flex";
          profitBar.innerHTML = `
            <span>成本: <b>${sym}${totalCost.toFixed(2)}</b></span>
            <span class="${profit >= 0 ? "profit-pos" : "profit-neg"}">毛利: ${sym}${profit.toFixed(2)} (${margin}%)</span>
          `;
        } else {
          profitBar.style.display = "none";
        }
      }

      if (addonComps.length > 0) {
        addonComps.forEach((a, i) => {
          const chip = document.createElement("label");
          chip.className = "addon-chip";
          const addPrice = parseFloat(a.sell) || 0;
          const addCost = parseFloat(a.cost) || 0;
          const displayLabel = (a.cn && a.cn.trim()) ? a.cn.trim() : a.name;
          chip.title = `${a.name}｜成本 ${sym}${addCost.toFixed(2)} / 卖价 +${sym}${addPrice.toFixed(2)}`;
          chip.innerHTML = `<input type="checkbox"> <span>${escapeHtml(displayLabel)} (+${sym}${addPrice.toFixed(2)})</span><span class="addon-qty-wrap" style="display:none;"><button type="button" class="addon-qty-btn a-dec">−</button><span class="addon-qty-val">1</span><button type="button" class="addon-qty-btn a-inc">+</button></span>`;
          const cb = chip.querySelector("input");
          const qtyWrap = chip.querySelector(".addon-qty-wrap");
          const qtyVal = chip.querySelector(".addon-qty-val");
          const syncChipUI = () => {
            if (selectedMap.has(i)) {
              cb.checked = true;
              chip.classList.add("checked");
              qtyWrap.style.display = "inline-flex";
              qtyVal.textContent = String(selectedMap.get(i));
            } else {
              cb.checked = false;
              chip.classList.remove("checked");
              qtyWrap.style.display = "none";
              qtyVal.textContent = "1";
            }
            updateCardPricing();
          };
          cb.addEventListener("change", () => {
            if (cb.checked) selectedMap.set(i, 1);
            else selectedMap.delete(i);
            syncChipUI();
          });
          chip.querySelector(".a-dec").addEventListener("click", e => {
            e.preventDefault();
            e.stopPropagation();
            const cur = selectedMap.get(i) || 1;
            if (cur > 1) selectedMap.set(i, cur - 1);
            else selectedMap.delete(i);
            syncChipUI();
          });
          chip.querySelector(".a-inc").addEventListener("click", e => {
            e.preventDefault();
            e.stopPropagation();
            const cur = selectedMap.get(i) || 1;
            selectedMap.set(i, cur + 1);
            syncChipUI();
          });
          addonBox.appendChild(chip);
        });
      } else {
        addonBox.style.display = "none";
      }

      updateCardPricing();

      card.querySelector(".prod-thumb").addEventListener("click", () => openMediaModal(prod.id));
      card.querySelector(".pbtn-add").addEventListener("click", () => {
        const chosen = Array.from(selectedMap.entries())
          .map(([i, qty]) => addonComps[i] ? { ...addonComps[i], qty } : null)
          .filter(Boolean);
        insertProductToSheet(prod, chosen);
      });
      card.querySelector(".pbtn-media").addEventListener("click", () => {
        closeCatalog();
        openProdFormForEdit(prod, true);
      });

      container.appendChild(card);
    });
  }

  /* ===== Directory Scanner (webkitdirectory Path A) ===== */
  let pendingUnmatchedGroups = [];

  function findMatchingProductByFolder(skuFolder) {
    const targetLower = String(skuFolder || "").trim().toLowerCase();
    const targetSan = sanitizeAssetFolder(skuFolder).toLowerCase();
    return productsCache.find(p => {
      const af = (p.assetFolder || "").trim().toLowerCase();
      const afSan = af ? sanitizeAssetFolder(p.assetFolder).toLowerCase() : "";
      const mod = (p.model || "").trim().toLowerCase();
      const modSan = mod ? sanitizeAssetFolder(p.model).toLowerCase() : "";
      return (af && (af === targetLower || afSan === targetSan))
        || (mod && (mod === targetLower || modSan === targetSan));
    }) || null;
  }

  async function buildMergedMediaForGroup(existingMedia, groupFiles, opts = {}) {
    const isFactory = Boolean(opts && opts.isFactory);
    const merged = Array.isArray(existingMedia) ? JSON.parse(JSON.stringify(existingMedia)) : [];
    let mainFileForImg = null;
    let firstImgFile = null;

    for (const entry of groupFiles) {
      const { file, kind, relPath, fileName } = entry;
      SessionMediaManager.setFile(relPath, file);

      let meta = { thumb: "", width: 0, height: 0, duration: 0 };
      if (kind === "image") {
        meta = await generateImageThumb(file, 240, 0.72);
      } else {
        meta = await generateVideoThumbAndMeta(file, 240, 0.72);
      }

      const existIdx = merged.findIndex(m =>
        m.relPath.toLowerCase() === relPath.toLowerCase()
        || (m.fileName.toLowerCase() === fileName.toLowerCase() && m.relPath.toLowerCase().endsWith("/" + fileName.toLowerCase()))
      );

      let resolvedRole = isFactory ? inferFactoryRole(fileName) : inferMediaRole(fileName, kind);
      if (existIdx >= 0) {
        const prev = merged[existIdx];
        if (isFactory) {
          resolvedRole = FACTORY_ROLE_SET.has(prev.role) ? prev.role : resolvedRole;
        } else {
          resolvedRole = prev.role || resolvedRole;
        }
        const updated = {
          ...prev,
          kind,
          role: resolvedRole,
          title: prev.title || "",
          fileName,
          relPath,
          thumb: meta.thumb || prev.thumb || "",
          mimeType: file.type || prev.mimeType || "",
          size: file.size || prev.size || 0,
          pendingArchive: false
        };
        if (meta.duration > 0) updated.duration = meta.duration;
        if (meta.width > 0) updated.width = meta.width;
        if (meta.height > 0) updated.height = meta.height;
        merged[existIdx] = updated;
      } else {
        const created = {
          id: genId("med"),
          kind,
          role: resolvedRole,
          fileName,
          relPath,
          thumb: meta.thumb || "",
          mimeType: file.type || "",
          size: file.size || 0,
          title: "",
          pendingArchive: false,
          addedAt: Date.now()
        };
        if (meta.duration > 0) created.duration = meta.duration;
        if (meta.width > 0) created.width = meta.width;
        if (meta.height > 0) created.height = meta.height;
        merged.push(created);
      }

      if (!isFactory && kind === "image") {
        if (!firstImgFile) firstImgFile = file;
        if (resolvedRole === "main" && !mainFileForImg) mainFileForImg = file;
      }
    }

    return { merged, primaryImgFile: mainFileForImg || firstImgFile };
  }

  async function persistMediaRecord(nextObj, actionLabel) {
    const isFactory = isFactoryRecord(nextObj);
    const normalized = isFactory
      ? normalizeFactoryLibrary(nextObj, { warn: false })
      : normalizeProduct(nextObj, { warn: false });
    if (!(await safeDbPut("products", normalized, actionLabel))) return null;
    if (isFactory) {
      factoryLibrary = normalized;
      renderFactoryEntryBadge();
      if (currentView === "catalog" && workspaceEditorMode === "factory") {
        renderFactoryMediaWall();
      }
    } else {
      productsCache = productsCache.map(p => p.id === normalized.id ? normalized : p);
      refreshAllCatalogUIs();
      syncWorkspaceEditorFromSavedProd(normalized);
    }
    return normalized;
  }

  function openUnmatchedScanModal(groups) {
    pendingUnmatchedGroups = groups;
    const listEl = document.getElementById("scanUnmatchedList");
    listEl.innerHTML = "";
    groups.forEach((g, idx) => {
      const imgCnt = g.files.filter(f => f.kind === "image").length;
      const vidCnt = g.files.filter(f => f.kind === "video").length;
      const row = document.createElement("label");
      row.className = "unmatched-row";
      row.style.cursor = "pointer";
      const left = document.createElement("div");
      left.style.cssText = "display:flex; align-items:center; gap:8px;";
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = true;
      cb.dataset.idx = String(idx);
      const nameSpan = document.createElement("b");
      nameSpan.textContent = g.skuFolder;
      left.appendChild(cb);
      left.appendChild(nameSpan);

      const right = document.createElement("span");
      right.style.cssText = "color:#64748B; font-size:11px;";
      right.textContent = `${imgCnt} 图 · ${vidCnt} 视频`;
      row.appendChild(left);
      row.appendChild(right);
      listEl.appendChild(row);
    });
    document.getElementById("scanUnmatchedModal").classList.add("open");
  }

  async function handleDirectoryScan(fileList) {
    const allFiles = Array.from(fileList || []);
    if (allFiles.length === 0) return;

    // Step 1: Filter out any file where ANY path segment starts with "."
    const nonHidden = allFiles.filter(f => {
      const rel = String(f.webkitRelativePath || f.name || "").replace(/\\/g, "/");
      const segs = rel.split("/").filter(Boolean);
      return segs.length > 0 && !segs.some(s => s.startsWith("."));
    });

    const hasProductAssetsInTree = nonHidden.some(f => {
      const segs = String(f.webkitRelativePath || "").replace(/\\/g, "/").split("/").filter(Boolean);
      return segs.some(s => s.toLowerCase() === "product-assets");
    });

    const grouped = new Map();
    const singleRootCandidates = [];

    for (const file of nonHidden) {
      const kind = classifyMediaFile(file);
      if (!kind) continue;
      const relRaw = String(file.webkitRelativePath || file.name || "").replace(/\\/g, "/");
      const parts = relRaw.split("/").filter(Boolean);

      if (hasProductAssetsInTree) {
        const paIdx = parts.findIndex(s => s.toLowerCase() === "product-assets");
        if (paIdx === -1) continue; // Skip files outside product-assets/
        const sub = parts.slice(paIdx); // ["product-assets", ...]
        if (sub.length < 3) continue; // Ignore files directly under product-assets/ root (e.g. README.txt)
        sub[0] = "product-assets";
        const skuFolder = sub[1];
        const relPath = sub.join("/");
        const fileName = sub[sub.length - 1];
        const key = skuFolder.toLowerCase();
        if (!grouped.has(key)) grouped.set(key, { skuFolder, files: [] });
        grouped.get(key).files.push({ file, kind, relPath, fileName });
      } else {
        if (parts.length >= 2) {
          singleRootCandidates.push({ file, kind, parts });
        }
      }
    }

    if (!hasProductAssetsInTree) {
      if (singleRootCandidates.length === 0) {
        showToast("未在所选目录中发现可用的产品图片或视频素材");
        return;
      }
      const uniqueRoots = new Set(singleRootCandidates.map(c => c.parts[0]));
      if (uniqueRoots.size > 1) {
        alert("请选择「product-assets」文件夹（或包含它的上级目录），或单个产品型号文件夹（如 DEMO-F05/）。");
        return;
      }
      const singleRoot = [...uniqueRoots][0];
      if (singleRoot.toLowerCase() !== "_factory") {
        if (!confirm(`检测到您选择了单品目录「${singleRoot}/」，是否按「product-assets/${singleRoot}/...」关联？`)) {
          return;
        }
      }
      const key = singleRoot.toLowerCase();
      grouped.set(key, { skuFolder: singleRoot, files: [] });
      for (const c of singleRootCandidates) {
        const relParts = singleRoot.toLowerCase() === "_factory"
          ? [FACTORY_ASSET_FOLDER, ...c.parts.slice(1)]
          : c.parts;
        const relPath = `product-assets/${relParts.join("/")}`;
        const fileName = c.parts[c.parts.length - 1];
        grouped.get(key).files.push({ file: c.file, kind: c.kind, relPath, fileName });
      }
    }

    if (grouped.size === 0) {
      showToast("未在 product-assets/<型号>/ 下发现支持的图片或视频文件");
      return;
    }

    showToast("正在扫描并生成素材缩略图...");
    let updatedProds = 0;
    let totalFilesLinked = 0;
    let factoryFilesLinked = 0;
    const unmatched = [];

    for (const group of grouped.values()) {
      if (group.skuFolder.toLowerCase() === "_factory") {
        const { merged } = await buildMergedMediaForGroup(factoryLibrary.media, group.files, { isFactory: true });
        const saved = await persistMediaRecord({
          ...factoryLibrary,
          media: merged,
          updatedAt: Date.now()
        }, "更新工厂素材库");
        if (saved) {
          factoryFilesLinked += group.files.length;
        }
        continue;
      }
      const matched = findMatchingProductByFolder(group.skuFolder);
      if (!matched) {
        unmatched.push(group);
        continue;
      }
      const { merged, primaryImgFile } = await buildMergedMediaForGroup(matched.media, group.files);
      let nextImg = matched.img || "";
      if (!nextImg && primaryImgFile) {
        try {
          nextImg = await compressImageFile(primaryImgFile, 560, false);
        } catch (e) {}
      }
      const updated = normalizeProduct({
        ...matched,
        assetFolder: matched.assetFolder || group.skuFolder,
        img: nextImg,
        media: merged,
        updatedAt: Date.now()
      }, { warn: false });
      if (await safeDbPut("products", updated, "更新目录素材")) {
        productsCache = productsCache.map(p => p.id === updated.id ? updated : p);
        updatedProds++;
        totalFilesLinked += group.files.length;
      }
    }

    refreshAllCatalogUIs();
    if (currentView === "catalog" && workspaceEditorMode === "edit" && selectedCatalogProdId) {
      const latest = productsCache.find(p => p.id === selectedCatalogProdId);
      if (latest) {
        formImgDataUrl = latest.img || "";
        formMedia = Array.isArray(latest.media) ? JSON.parse(JSON.stringify(latest.media)) : [];
        renderFormMediaList();
      }
    }
    if (mediaModalProdId) {
      renderMediaModal();
    }

    const factoryNote = factoryFilesLinked > 0 ? `，工厂素材库已同步 ${factoryFilesLinked} 个素材` : "";
    if (unmatched.length > 0) {
      showToast(`已关联 ${updatedProds} 个已有产品（${totalFilesLinked} 个素材）${factoryNote}，另有 ${unmatched.length} 个未建档目录`);
      openUnmatchedScanModal(unmatched);
    } else if (factoryFilesLinked > 0 && updatedProds === 0) {
      showToast(`工厂素材库扫描完成：已同步 ${factoryFilesLinked} 个素材`);
    } else {
      showToast(`扫描关联完成：更新 ${updatedProds} 个产品（${totalFilesLinked} 个素材）${factoryNote}`);
    }
  }

  async function handleFactoryDirectoryScan(fileList) {
    const allFiles = Array.from(fileList || []);
    if (allFiles.length === 0) return;

    const nonHidden = allFiles.filter(f => {
      const rel = String(f.webkitRelativePath || f.name || "").replace(/\\/g, "/");
      const segs = rel.split("/").filter(Boolean);
      return segs.length > 0 && !segs.some(s => s.startsWith("."));
    });

    const mediaFiles = nonHidden
      .map(file => ({ file, kind: classifyMediaFile(file) }))
      .filter(entry => Boolean(entry.kind));

    if (mediaFiles.length === 0) {
      showToast("未在所选目录中发现支持的图片或视频素材");
      return;
    }

    const hasFactorySeg = mediaFiles.some(({ file }) => {
      const segs = String(file.webkitRelativePath || "").replace(/\\/g, "/").split("/").filter(Boolean);
      return segs.some(s => s.toLowerCase() === "_factory");
    });

    const entries = [];
    for (const { file, kind } of mediaFiles) {
      const relRaw = String(file.webkitRelativePath || file.name || "").replace(/\\/g, "/");
      const parts = relRaw.split("/").filter(Boolean);
      if (hasFactorySeg) {
        const fIdx = parts.findIndex(s => s.toLowerCase() === "_factory");
        if (fIdx === -1) continue;
        const subParts = parts.slice(fIdx + 1);
        if (subParts.length === 0) continue;
        entries.push({
          file,
          kind,
          relPath: `product-assets/${FACTORY_ASSET_FOLDER}/${subParts.join("/")}`,
          fileName: subParts[subParts.length - 1]
        });
      } else {
        const subParts = parts.length >= 2 ? parts.slice(1) : parts;
        const fileName = subParts[subParts.length - 1] || file.name;
        entries.push({
          file,
          kind,
          relPath: `product-assets/${FACTORY_ASSET_FOLDER}/${subParts.join("/")}`,
          fileName
        });
      }
    }

    if (entries.length === 0) {
      showToast("未在 _FACTORY 目录中发现可用的图片或视频素材");
      return;
    }

    if (!hasFactorySeg) {
      const firstParts = String(mediaFiles[0].file.webkitRelativePath || "").replace(/\\/g, "/").split("/").filter(Boolean);
      const rootName = firstParts[0] || "所选目录";
      if (!confirm(`检测到您选择了「${rootName}/」，是否将其中的 ${entries.length} 个素材导入到「product-assets/_FACTORY/」工厂素材库？`)) {
        return;
      }
    }

    showToast("正在扫描 _FACTORY 目录并自动识别场景分类...");
    const { merged } = await buildMergedMediaForGroup(factoryLibrary.media, entries, { isFactory: true });
    const saved = await persistMediaRecord({
      ...factoryLibrary,
      media: merged,
      updatedAt: Date.now()
    }, "扫描 _FACTORY 目录");
    if (saved) {
      if (mediaModalProdId === FACTORY_LIBRARY_ID) renderMediaModal();
      showToast(`工厂素材库扫描完成：共关联 ${entries.length} 个素材`);
    }
  }

  /* ===== Media Lightbox & Management Modal (#mediaModal) ===== */
  let mediaModalProdId = null;
  let mediaModalDraftProd = null;
  let mediaModalFilter = "all";
  let mediaModalIndex = 0;

  function isFactoryModalMode() {
    return mediaModalProdId === FACTORY_LIBRARY_ID;
  }

  function getActiveMediaModalProd() {
    if (mediaModalProdId === "__draft__") return mediaModalDraftProd;
    if (mediaModalProdId === FACTORY_LIBRARY_ID) return factoryLibrary;
    return productsCache.find(p => p.id === mediaModalProdId) || null;
  }

  function setMediaModalRoleOptions(isFactory) {
    const labelEl = document.getElementById("mmRoleLabel");
    const roleSel = document.getElementById("mmRoleSelect");
    if (!roleSel) return;
    if (labelEl) labelEl.textContent = isFactory ? "所属场景分类" : "素材角色分类";
    const opts = isFactory
      ? FACTORY_SCENE_ROLES
      : [
          { key: "main", label: "主图" },
          { key: "detail", label: "细节图" },
          { key: "packaging", label: "包装图" },
          { key: "video", label: "视频" },
          { key: "other", label: "其他" }
        ];
    roleSel.innerHTML = "";
    opts.forEach(o => {
      const opt = document.createElement("option");
      opt.value = o.key;
      opt.textContent = o.label;
      roleSel.appendChild(opt);
    });
  }

  function syncWorkspaceEditorFromSavedProd(updated) {
    if (!updated) return;
    if (workspaceEditorMode === "edit" && editingProductId === updated.id) {
      formImgDataUrl = updated.img || "";
      formMedia = Array.isArray(updated.media) ? JSON.parse(JSON.stringify(updated.media)) : [];
      renderFormMediaList();
    }
  }

  function cleanupMediaStageVideo() {
    const v = document.getElementById("mmStageVideo");
    if (v) {
      try {
        v.pause();
        v.removeAttribute("src");
        v.load();
      } catch (e) {}
    }
  }

  function closeMediaModal() {
    cleanupMediaStageVideo();
    SessionMediaManager.revokeAllTemp();
    mediaModalProdId = null;
    mediaModalDraftProd = null;
    document.getElementById("mediaModal").classList.remove("open");
  }

  function getFilteredModalMedia(prod) {
    const all = Array.isArray(prod && prod.media) ? prod.media : [];
    if (mediaModalFilter === "image") return all.filter(m => m.kind === "image");
    if (mediaModalFilter === "video") return all.filter(m => m.kind === "video");
    return all;
  }

  function openMediaModal(prodId, initialMediaId = "", draftProd = null) {
    const prod = prodId === "__draft__"
      ? draftProd
      : (prodId === FACTORY_LIBRARY_ID ? factoryLibrary : productsCache.find(p => p.id === prodId));
    if (!prod) return;
    cleanupMediaStageVideo();
    mediaModalProdId = prodId;
    mediaModalDraftProd = prodId === "__draft__" ? draftProd : null;
    mediaModalFilter = "all";
    document.querySelectorAll("#mmFilters .mm-filter-btn").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.filter === "all");
    });
    const list = getFilteredModalMedia(prod);
    if (initialMediaId) {
      const idx = list.findIndex(m => m.id === initialMediaId);
      mediaModalIndex = idx >= 0 ? idx : 0;
    } else {
      mediaModalIndex = 0;
    }
    document.getElementById("mediaModal").classList.add("open");
    renderMediaModal();
  }

  function applyImageToSheetRowByModel(prod, imgDataUrl) {
    if (!imgDataUrl) return;
    const matchIdx = state.items.findIndex(it => (it.model || "").trim().toLowerCase() === (prod.model || "").trim().toLowerCase());
    if (matchIdx >= 0) {
      state.items[matchIdx].img = imgDataUrl;
      renderItems();
      saveState();
      showToast(`已将该图片应用到单据第 ${matchIdx + 1} 行「${prod.model}」`);
    } else {
      insertProductToSheet(prod, [], imgDataUrl, { fromCatalogWorkspace: currentView === "catalog" });
    }
  }

  async function healPendingArchiveIfNeeded(prod, item) {
    if (!item || !item.pendingArchive || mediaModalProdId === "__draft__") return;
    const copy = JSON.parse(JSON.stringify(prod));
    const target = Array.isArray(copy.media)
      ? copy.media.find(m => m.id === item.id || m.relPath === item.relPath)
      : null;
    if (!target || !target.pendingArchive) return;
    target.pendingArchive = false;
    const saved = await persistMediaRecord({ ...copy, updatedAt: Date.now() }, "更新归档状态");
    if (saved && mediaModalProdId === prod.id) {
      const badge = document.getElementById("mmPendingStatusBadge");
      if (badge) {
        badge.className = "badge-archived";
        badge.textContent = "已关联";
      }
    }
  }

  function renderMediaModal() {
    const prod = getActiveMediaModalProd();
    if (!prod) { closeMediaModal(); return; }
    const isDraftMode = mediaModalProdId === "__draft__";
    const isFactoryMode = isFactoryModalMode();

    cleanupMediaStageVideo();
    setMediaModalRoleOptions(isFactoryMode);

    document.getElementById("mmTitle").textContent = isFactoryMode
      ? `工厂与公司素材库 (${(prod.media || []).length})`
      : `${prod.model || "产品"} — 素材库 (${(prod.media || []).length})${isDraftMode ? " [未保存草稿]" : ""}`;
    const list = getFilteredModalMedia(prod);
    if (mediaModalIndex >= list.length) mediaModalIndex = Math.max(0, list.length - 1);

    const stage = document.getElementById("mmStageContent");
    const metaCard = document.getElementById("mmMetaCard");
    const roleSel = document.getElementById("mmRoleSelect");
    const titleInp = document.getElementById("mmTitleInput");
    const actionsBox = document.getElementById("mmActions");
    const strip = document.getElementById("mmStrip");
    const prevBtn = document.getElementById("btnMmPrev");
    const nextBtn = document.getElementById("btnMmNext");

    prevBtn.disabled = list.length <= 1 || mediaModalIndex <= 0;
    nextBtn.disabled = list.length <= 1 || mediaModalIndex >= list.length - 1;

    stage.innerHTML = "";
    metaCard.innerHTML = "";
    actionsBox.innerHTML = "";
    strip.innerHTML = "";

    if (list.length === 0) {
      roleSel.disabled = true;
      titleInp.disabled = true;
      titleInp.value = "";
      const emptyMsg = document.createElement("div");
      emptyMsg.style.cssText = "color:#94A3B8; text-align:center; padding:32px 16px; font-size:13px; line-height:1.7;";
      emptyMsg.textContent = (prod.media || []).length === 0
        ? "暂无关联素材。可点击右上角「+ 添加图片/视频」，或在产品与素材库使用「扫描目录关联」。"
        : "当前筛选分类下暂无素材。";
      stage.appendChild(emptyMsg);
      return;
    }

    roleSel.disabled = false;
    titleInp.disabled = false;

    const item = list[mediaModalIndex];
    const objUrl = SessionMediaManager.getOrCreateObjectUrl(item.relPath);
    const relSrc = encodeRelPath(item.relPath);
    const usingObjUrl = Boolean(objUrl);
    const activeSrc = objUrl || relSrc;

    function renderMissingFallback(reasonExtra = "") {
      stage.innerHTML = "";
      if (isValidThumbDataUrl(item.thumb)) {
        const fbImg = document.createElement("img");
        fbImg.className = "mm-stage-img";
        fbImg.src = item.thumb;
        fbImg.alt = item.fileName;
        stage.appendChild(fbImg);
      }
      const box = document.createElement("div");
      box.className = "mm-missing-box";
      const txt = document.createElement("div");
      txt.textContent = `未在本地路径 ${item.relPath} 找到原文件（可能尚未归档或已移动），可点击“重新定位此文件”或运行“扫描目录关联”。${reasonExtra ? " " + reasonExtra : ""}`;
      box.appendChild(txt);

      const btnRow = document.createElement("div");
      btnRow.className = "mm-missing-actions";

      const relocBtn = document.createElement("button");
      relocBtn.type = "button";
      relocBtn.className = "btn btn-primary";
      relocBtn.textContent = "重新定位此文件";
      relocBtn.title = "仅用于在当前会话临时重连预览并更新缩略图；若文件已移至其他目录需持久化修复，请使用“扫描目录关联”";
      relocBtn.addEventListener("click", () => {
        document.getElementById("relocateFilePicker").click();
      });

      const scanBtn = document.createElement("button");
      scanBtn.type = "button";
      scanBtn.className = "btn btn-scan";
      scanBtn.textContent = isFactoryMode ? "扫描 _FACTORY 目录" : "扫描目录关联";
      scanBtn.addEventListener("click", () => {
        document.getElementById(isFactoryMode ? "factoryDirScannerPicker" : "dirScannerPicker").click();
      });

      btnRow.appendChild(relocBtn);
      btnRow.appendChild(scanBtn);
      box.appendChild(btnRow);
      stage.appendChild(box);
    }

    if (item.kind === "video") {
      const video = document.createElement("video");
      video.id = "mmStageVideo";
      video.className = "mm-stage-video";
      video.controls = true;
      video.playsInline = true;
      video.preload = "metadata";
      if (isValidThumbDataUrl(item.thumb)) video.poster = item.thumb;
      video.onloadeddata = () => {
        if (!usingObjUrl) healPendingArchiveIfNeeded(prod, item);
      };
      video.onerror = () => {
        cleanupMediaStageVideo();
        renderMissingFallback("若原文件存在但浏览器无法解码此视频编码，建议使用 H.264 MP4 格式，或点击复制路径在 Finder 中用 QuickTime 打开。");
      };
      video.src = activeSrc;
      stage.appendChild(video);

      const hint = document.createElement("div");
      hint.className = "mm-video-hint";
      hint.textContent = "若浏览器无法直接播放此视频编码，建议使用 H.264 MP4 格式，或点击复制路径在 Finder 中用 QuickTime 打开";
      stage.appendChild(hint);
    } else {
      const img = document.createElement("img");
      img.className = "mm-stage-img";
      img.alt = item.fileName;
      img.onload = () => {
        if (!usingObjUrl) healPendingArchiveIfNeeded(prod, item);
      };
      img.onerror = () => renderMissingFallback();
      img.src = activeSrc;
      stage.appendChild(img);
    }

    // Sidebar Meta
    const addMetaRow = (k, v, badgeId = "", badgeClass = "") => {
      const row = document.createElement("div");
      row.className = "mm-meta-row";
      const kEl = document.createElement("span");
      kEl.className = "mm-meta-k";
      kEl.textContent = k;
      const vEl = document.createElement("span");
      vEl.className = badgeClass || "mm-meta-v";
      if (badgeId) vEl.id = badgeId;
      vEl.textContent = v;
      row.appendChild(kEl);
      row.appendChild(vEl);
      metaCard.appendChild(row);
    };
    addMetaRow("文件名:", item.fileName);
    addMetaRow("相对路径:", item.relPath);
    if (item.width && item.height) addMetaRow("分辨率:", `${item.width} × ${item.height}`);
    if (item.size) addMetaRow("体积:", formatBytes(item.size));
    if (item.kind === "video" && item.duration) addMetaRow("时长:", formatDuration(item.duration));
    addMetaRow(
      "归档状态:",
      item.pendingArchive ? "待归档 (当前会话)" : "已关联",
      "mmPendingStatusBadge",
      item.pendingArchive ? "badge-pending" : "badge-archived"
    );

    roleSel.value = item.role || "other";
    titleInp.value = item.title || "";

    // Sidebar Actions
    if (!isFactoryMode && item.kind === "image") {
      const btnSetMain = document.createElement("button");
      btnSetMain.type = "button";
      btnSetMain.className = "btn btn-primary";
      btnSetMain.style.justifyContent = "center";
      btnSetMain.textContent = "设为单据主图";
      btnSetMain.addEventListener("click", async () => {
        if (isDraftMode) {
          await syncFormPrimaryImageFromWall(item.id, true);
          mediaModalDraftProd = buildDraftMediaProd();
          renderFormMediaList();
          renderMediaModal();
          showToast(`已将「${item.fileName}」设为单据主图（保存产品后生效）`);
          return;
        }
        const dataUrl = await resolveMediaForSheetImage(item);
        if (!dataUrl) return;
        const nextMedia = (prod.media || []).map(m => {
          if (m.kind !== "image") return m;
          if (m.id === item.id) return { ...m, role: "main" };
          if (m.role === "main") return { ...m, role: "detail" };
          return m;
        });
        const updated = normalizeProduct({ ...prod, img: dataUrl, media: nextMedia, updatedAt: Date.now() }, { warn: false });
        if (!(await safeDbPut("products", updated, "设为单据主图"))) return;
        productsCache = productsCache.map(p => p.id === updated.id ? updated : p);
        refreshAllCatalogUIs();
        syncWorkspaceEditorFromSavedProd(updated);
        renderMediaModal();
        showToast(`已将「${item.fileName}」设为 ${prod.model} 的单据主图`);
      });

      const btnApplyRow = document.createElement("button");
      btnApplyRow.type = "button";
      btnApplyRow.className = "btn btn-accent";
      btnApplyRow.style.justifyContent = "center";
      btnApplyRow.textContent = "应用到当前单据行";
      btnApplyRow.addEventListener("click", async () => {
        const dataUrl = await resolveMediaForSheetImage(item);
        if (!dataUrl) return;
        applyImageToSheetRowByModel(prod, dataUrl);
      });

      actionsBox.appendChild(btnSetMain);
      actionsBox.appendChild(btnApplyRow);
    }

    const btnCopyPath = document.createElement("button");
    btnCopyPath.type = "button";
    btnCopyPath.className = "btn";
    btnCopyPath.style.justifyContent = "center";
    btnCopyPath.textContent = "复制路径 (Finder 定位)";
    btnCopyPath.addEventListener("click", () => copyLocalPathWithFallback(item.relPath));

    const btnDownload = document.createElement("button");
    btnDownload.type = "button";
    btnDownload.className = "btn";
    btnDownload.style.justifyContent = "center";
    btnDownload.textContent = "下载副本";
    btnDownload.addEventListener("click", () => triggerDownloadMedia(item));

    const btnRemove = document.createElement("button");
    btnRemove.type = "button";
    btnRemove.className = "btn btn-danger";
    btnRemove.style.justifyContent = "center";
    btnRemove.textContent = "移除关联";
    btnRemove.title = isFactoryMode ? "仅从工厂素材清单移除记录，不会删除磁盘中的原文件" : "仅从产品素材清单移除记录，不会删除磁盘中的原文件";
    btnRemove.addEventListener("click", async () => {
      if (!confirm(`确定移除「${item.fileName}」的素材关联吗？（不会删除硬盘原文件）`)) return;
      if (isDraftMode) {
        formMedia = formMedia.filter(m => m.id !== item.id);
        await syncFormPrimaryImageFromWall(null, true);
        mediaModalDraftProd = buildDraftMediaProd();
        renderFormMediaList();
        renderMediaModal();
        showToast(`已移除关联：${item.fileName}`);
        return;
      }
      const nextMedia = (prod.media || []).filter(m => m.id !== item.id);
      const saved = await persistMediaRecord({ ...prod, media: nextMedia, updatedAt: Date.now() }, "移除素材");
      if (saved) {
        renderMediaModal();
        showToast(`已移除关联：${item.fileName}`);
      }
    });

    actionsBox.appendChild(btnCopyPath);
    actionsBox.appendChild(btnDownload);
    actionsBox.appendChild(btnRemove);

    // Bottom Strip
    list.forEach((m, i) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `mm-thumb-btn ${i === mediaModalIndex ? "active" : ""}`;
      btn.title = m.fileName;
      const src = getMediaPreviewSrc(m);
      if (src) {
        const ti = document.createElement("img");
        ti.src = src;
        ti.alt = m.fileName;
        ti.onerror = () => {
          btn.innerHTML = "";
          btn.textContent = m.kind === "video" ? "▶" : "图";
        };
        btn.appendChild(ti);
      } else {
        btn.textContent = m.kind === "video" ? "▶" : "图";
      }
      if (m.kind === "video") {
        const vb = document.createElement("span");
        vb.className = "prod-thumb-video-badge";
        vb.textContent = "▶";
        btn.appendChild(vb);
      }
      btn.addEventListener("click", () => {
        mediaModalIndex = i;
        renderMediaModal();
      });
      strip.appendChild(btn);
    });
  }

  /* ===== Sheet .pic-slot Product Gallery Popover ===== */
  function closePicPopover() {
    document.getElementById("picPopover").classList.remove("open");
  }

  function openPicPopoverForSlot(slotEl, rowIdx, prod, imageMedia) {
    const pop = document.getElementById("picPopover");
    const titleEl = document.getElementById("picPopTitle");
    const gridEl = document.getElementById("picPopGrid");
    titleEl.textContent = `从「${prod.model}」图库选图 (${imageMedia.length} 张)`;
    gridEl.innerHTML = "";

    imageMedia.forEach(m => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "pic-pop-item";
      btn.title = m.fileName;
      const src = getMediaPreviewSrc(m);
      if (src) {
        const img = document.createElement("img");
        img.src = src;
        img.alt = m.fileName;
        btn.appendChild(img);
      }
      const lbl = document.createElement("span");
      lbl.textContent = m.title || ROLE_LABELS[m.role] || m.fileName;
      btn.appendChild(lbl);

      btn.addEventListener("click", async e => {
        e.stopPropagation();
        const dataUrl = await resolveMediaForSheetImage(m);
        closePicPopover();
        if (!dataUrl) return;
        state.items[rowIdx].img = dataUrl;
        renderItems();
        saveState();
        showToast(`已选用「${m.fileName}」`);
      });
      gridEl.appendChild(btn);
    });

    const rect = slotEl.getBoundingClientRect();
    pop.style.left = `${Math.min(window.innerWidth - 280, Math.max(10, rect.left))}px`;
    pop.style.top = `${Math.min(window.innerHeight - 260, rect.bottom + 6)}px`;
    pop.classList.add("open");
  }

  /* ===== Document Type & Trade Config Sync ===== */
  function syncDocTypeUI(updateIntro = false) {
    const type = state.docType || "PI";
    const dt = DOC_TYPES[type] || DOC_TYPES.PI;
    const sheet = document.getElementById("piSheet");
    sheet.className = `sheet mode-${type}`;

    document.getElementById("docTypeSelect").value = type;
    document.getElementById("docTitleEl").textContent = dt.title;
    document.getElementById("docSubtitleEl").textContent = dt.subtitle;
    document.getElementById("infoRightTitle").textContent = dt.infoTitle;
    document.getElementById("docNoLabel").textContent = dt.noLabel;
    state.fields.docTitle = dt.title;
    if (updateIntro) {
      document.getElementById("introClauseEl").textContent = dt.intro;
      state.fields.introClause = dt.intro;
    }
    syncDocTitle();
    recalcTotals();
  }

  const STANDARD_UNITS = [
    "PCS", "SET", "CTN", "BOX", "PACK", "PAIR", "BAG", "ROLL",
    "KG", "TON", "M", "SQM", "CBM", "DOZ", "UNIT", "LOT"
  ];

  function buildUnitOptionsHTML(currentUnit = "PCS") {
    const cur = (currentUnit || "PCS").trim().toUpperCase();
    const list = STANDARD_UNITS.includes(cur) ? STANDARD_UNITS : [cur, ...STANDARD_UNITS];
    return list.map(u => `<option value="${escapeHtml(u)}" ${u === cur ? "selected" : ""}>${escapeHtml(u)}</option>`).join("")
      + `<option value="__custom__">自定义...</option>`;
  }

  function ensureDeliveryPlaceOption(place) {
    const sel = document.getElementById("deliveryPlaceSelect");
    const val = (place || "").trim();
    if (!val) return;
    const exists = Array.from(sel.options).some(o => o.value === val);
    if (!exists) {
      const opt = document.createElement("option");
      opt.value = val;
      opt.textContent = val;
      sel.insertBefore(opt, sel.lastElementChild);
    }
    sel.value = val;
  }

  function syncTradeConfigUI() {
    const cur = state.currency || "CNY";
    const sym = getSymbol(cur);
    const incoterm = state.incoterm || "DAP";
    const place = (state.deliveryPlace || "").trim();
    const freightMode = state.freightMode || "included";
    const validityDays = state.validityDays || "7";
    const combinedTerm = place ? `${incoterm} ${place}` : incoterm;

    document.getElementById("currencySelect").value = cur;
    syncFxRateUI();
    const incSel = document.getElementById("incotermSelect");
    incSel.value = incoterm;
    incSel.title = incSel.options[incSel.selectedIndex]?.text || incoterm;
    ensureDeliveryPlaceOption(place || "Guangzhou Warehouse");
    document.getElementById("freightModeSelect").value = freightMode;
    document.getElementById("validitySelect").value = validityDays;
    if (state.paymentPreset && PAYMENT_TEXTS[state.paymentPreset]) {
      document.getElementById("paymentSelect").value = state.paymentPreset;
    }

    const displayTerm = freightMode === "included" ? combinedTerm : (incoterm === "EXW" ? "EXW Factory" : combinedTerm);
    document.getElementById("tradeTermDisplay").textContent = displayTerm;
    document.getElementById("currencyLabel").textContent = `${cur} (${sym})`;
    document.querySelectorAll(".cur-code").forEach(el => el.textContent = cur);
    document.getElementById("totalTerm").textContent = displayTerm.toUpperCase();

    const placeText = place || "buyer's designated warehouse";
    let deliveryClause = "";
    if (freightMode === "exw_separate") {
      deliveryClause = `Unit prices are EXW Factory. Domestic freight to ${placeText} is listed separately. Seller's responsibility ends upon delivery to the designated warehouse.`;
    } else if (freightMode === "exw_collect") {
      deliveryClause = `EXW Factory price. Domestic freight to ${placeText} shall be borne by the buyer / forwarder (Freight Collect).`;
    } else {
      deliveryClause = place ? `${incoterm} — Delivery to / at ${place}.` : `${incoterm}.`;
    }
    document.getElementById("termDeliverySpan").textContent = deliveryClause;

    const valRow = document.getElementById("validityTermRow");
    if (validityDays === "none") {
      valRow.style.display = "none";
    } else {
      valRow.style.display = "";
      document.getElementById("termValiditySpan").textContent =
        `This document is valid for ${validityDays} days from the date of issue.`;
    }
  }

  function sanitizeFilenamePart(str) {
    return String(str || "").replace(/<[^>]+>/g, "").trim().replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, "_").slice(0, 40);
  }

  function syncDocTitle() {
    const dt = DOC_TYPES[state.docType || "PI"] || DOC_TYPES.PI;
    const piNo = sanitizeFilenamePart(document.getElementById("piNoSpan")?.textContent || "");
    const buyer = sanitizeFilenamePart(document.querySelector('[data-field="buyerName"]')?.textContent || "");
    const parts = [dt.filePrefix];
    if (piNo) parts.push(piNo);
    if (buyer) parts.push(buyer);
    if (parts.length === 1) parts.push(sanitizeFilenamePart(getCompany().name) || "Doc", todayStr());
    document.title = parts.join("_");
  }

  function renderStamp() {
    const slot = document.getElementById("stampSlot");
    const placeholder = document.getElementById("stampPlaceholder");
    const existingImg = slot.querySelector("img");
    if (existingImg) existingImg.remove();
    if (state.stampImg) {
      slot.classList.add("has-img");
      placeholder.style.display = "none";
      const img = document.createElement("img");
      img.src = state.stampImg;
      slot.insertBefore(img, slot.firstChild);
    } else {
      slot.classList.remove("has-img");
      placeholder.style.display = "";
    }
  }

  function renderQr() {
    const box = document.getElementById("qrBox");
    const slot = document.getElementById("qrSlot");
    const placeholder = document.getElementById("qrPlaceholder");
    const existingImg = slot.querySelector("img");
    if (existingImg) existingImg.remove();
    if (state.qrImg) {
      box.classList.remove("empty-qr");
      slot.classList.add("has-img");
      placeholder.style.display = "none";
      const img = document.createElement("img");
      img.src = state.qrImg;
      slot.insertBefore(img, slot.firstChild);
    } else {
      box.classList.add("empty-qr");
      slot.classList.remove("has-img");
      placeholder.style.display = "";
    }
  }

  function syncNumericInputsUI() {
    document.getElementById("freightInput").value = state.freight || "";
    document.getElementById("depositInput").value = state.deposit || "";
  }

  function formatCtnsNum(n) {
    return Number.isInteger(n) ? String(n) : Number(n.toFixed(1)).toString();
  }

  function recalcTotals() {
    let subtotal = 0;
    let totalCost = 0;
    let totalQty = 0;
    let totalCtns = 0;
    let totalGw = 0;
    let totalNw = 0;
    let totalCbm = 0;
    const unitsSet = new Set();

    const rows = document.querySelectorAll("#itemsBody tr");
    rows.forEach((tr, idx) => {
      const item = state.items[idx];
      if (!item) return;
      const qty = parseFloat(String(item.qty).replace(/[^0-9.\-]/g, "")) || 0;
      const ppc = parseFloat(String(item.pcsPerCtn || "").replace(/[^0-9.\-]/g, "")) || 0;
      const p = parsePrice(item.price);
      const amount = (p.isFoc || p.isEmpty) ? 0 : qty * p.value;
      const unitCost = parseFloat(String(item.cost || "").replace(/[^0-9.\-]/g, "")) || 0;
      subtotal += amount;
      if (unitCost > 0 && qty > 0) totalCost += unitCost * qty;
      if (qty > 0) {
        totalQty += qty;
        if (item.unit && item.unit.trim()) unitsSet.add(item.unit.trim().toUpperCase());
      }

      let rowCtns = 0;
      const packWrap = tr.querySelector(".pack-wrap");
      const ctnsEl = tr.querySelector(".pack-ctns");
      const packUnitEl = tr.querySelector(".pack-unit");
      if (packUnitEl) packUnitEl.textContent = (item.unit && item.unit.trim()) ? item.unit.trim().toUpperCase() : "PCS";
      if (packWrap) packWrap.classList.toggle("empty-pack", ppc <= 0);
      if (ctnsEl) {
        if (ppc > 0 && qty > 0) {
          rowCtns = qty / ppc;
          totalCtns += rowCtns;
          ctnsEl.textContent = `= ${formatCtnsNum(rowCtns)} CTNS`;
          ctnsEl.style.display = "inline-block";
        } else {
          ctnsEl.textContent = "";
          ctnsEl.style.display = "none";
        }
      }

      const mult = rowCtns > 0 ? rowCtns : 1;
      const gwVal = parseFloat(String(item.gw || "").replace(/[^0-9.\-]/g, "")) || 0;
      const nwVal = parseFloat(String(item.nw || "").replace(/[^0-9.\-]/g, "")) || 0;
      const cbmVal = parseFloat(String(item.cbm || "").replace(/[^0-9.\-]/g, "")) || 0;
      if (gwVal > 0) totalGw += gwVal * mult;
      if (nwVal > 0) totalNw += nwVal * mult;
      if (cbmVal > 0) totalCbm += cbmVal * mult;

      const amtCell = tr.querySelector(".amt-cell");
      if (amtCell) amtCell.textContent = formatMoney(amount);
    });

    const freightVal = parseFloat(String(state.freight || "").replace(/[^0-9.\-]/g, "")) || 0;
    const depositVal = parseFloat(String(state.deposit || "").replace(/[^0-9.\-]/g, "")) || 0;
    const grandTotal = subtotal + freightVal;
    const balanceDue = Math.max(0, grandTotal - depositVal);
    const hasAnyPack = state.items.some(it => (parseFloat(String(it.pcsPerCtn || "").replace(/[^0-9.\-]/g, "")) || 0) > 0);
    const hasDeposit = depositVal > 0 && (state.docType === "PI");

    document.getElementById("itemsTable").classList.toggle("hide-pack-col", !hasAnyPack);
    document.getElementById("freightRow").classList.toggle("empty-freight", freightVal === 0);
    document.getElementById("depositRow").classList.toggle("empty-deposit", depositVal === 0);
    document.getElementById("balanceRow").classList.toggle("empty-deposit", depositVal === 0);

    document.getElementById("totalCtns").textContent = totalCtns > 0 ? `${formatCtnsNum(totalCtns)} CTNS` : "";
    document.getElementById("totalQty").textContent = totalQty.toLocaleString("en-US");
    document.getElementById("totalQtyUnit").textContent = unitsSet.size === 1 ? [...unitsSet][0] : (unitsSet.size > 1 ? "UNITS" : "PCS");
    document.getElementById("grandTotal").textContent = formatMoney(grandTotal);
    document.getElementById("balanceDue").textContent = formatMoney(balanceDue);
    document.getElementById("totalGw").textContent = totalGw.toFixed(2);
    document.getElementById("totalNw").textContent = totalNw.toFixed(2);
    document.getElementById("totalCbm").textContent = totalCbm.toFixed(3);

    if (hasDeposit) {
      document.getElementById("wordsLabel").textContent = "BALANCE DUE IN WORDS:";
      document.getElementById("amountInWords").textContent = numberToEnglishWords(balanceDue, state.currency);
    } else {
      document.getElementById("wordsLabel").textContent = "TOTAL AMOUNT IN WORDS:";
      document.getElementById("amountInWords").textContent = numberToEnglishWords(grandTotal, state.currency);
    }

    const cur = state.currency || "CNY";
    const fxRate = getFxRate();
    const revenueCny = cur === "USD" ? subtotal * fxRate : subtotal;
    const profitCny = revenueCny - totalCost;
    const margin = revenueCny > 0 ? ((profitCny / revenueCny) * 100).toFixed(1) : "0.0";
    document.getElementById("pmRevenue").textContent = cur === "USD"
      ? `${formatCny(revenueCny)} (按 ${formatFxRate(fxRate)} 折算)`
      : formatCny(subtotal);
    document.getElementById("pmCost").textContent = formatCny(totalCost);
    const pmProfitEl = document.getElementById("pmProfit");
    pmProfitEl.textContent = `${formatCny(profitCny)} (${margin}%)`;
    pmProfitEl.className = profitCny >= 0 ? "pm-good" : "pm-bad";
  }

  function renderItems() {
    const tbody = document.getElementById("itemsBody");
    tbody.innerHTML = "";

    state.items.forEach((item, idx) => {
      const tr = document.createElement("tr");
      const p = parsePrice(item.price);
      const qtyNum = parseFloat(String(item.qty).replace(/[^0-9.\-]/g, "")) || 0;
      const ppcNum = parseFloat(String(item.pcsPerCtn || "").replace(/[^0-9.\-]/g, "")) || 0;
      const amount = (p.isFoc || p.isEmpty) ? 0 : qtyNum * p.value;
      const descHtml = escapeHtml(item.desc || "").replace(/\n/g, "<br>");
      const unitTxt = (item.unit && item.unit.trim()) ? item.unit.trim().toUpperCase() : "PCS";
      const safeImg = isSafeImageDataUrl(item.img) ? item.img : "";

      tr.innerHTML = `
        <td class="c">${idx + 1}</td>
        <td class="c">
          <div class="art-cell">
            <div class="pic-slot ${safeImg ? "has-img" : ""}" data-idx="${idx}" title="点击上传或从产品图库选图">
              ${safeImg ? `<img src="${escapeHtml(safeImg)}" alt="product">` : `<span>+ 传图</span>`}
              <button class="pic-clear" type="button" title="移除图片">×</button>
            </div>
            <input class="cell-input art-input" data-col="model" placeholder="Art No. / 型号" value="">
          </div>
        </td>
        <td class="l" contenteditable="true" data-col="desc" data-placeholder="Specs, Color, Accessories..."></td>
        <td class="c col-pack">
          <div class="pack-wrap ${ppcNum > 0 ? "" : "empty-pack"}">
            <div class="pack-line">
              <span>1 CTN =</span>
              <input class="cell-input pack-input" data-col="pcsPerCtn" placeholder="数量" value="${escapeHtml(item.pcsPerCtn || "")}">
              <span class="pack-unit">${escapeHtml(unitTxt)}</span>
            </div>
            <span class="pack-ctns" style="display:none;"></span>
          </div>
        </td>
        <td class="r"><input class="cell-input num-input" data-col="qty" placeholder="0" value="${escapeHtml(item.qty)}"></td>
        <td class="c"><select class="unit-select" data-col="unit">${buildUnitOptionsHTML(unitTxt)}</select></td>
        <td class="${p.isFoc ? "c" : "r"} col-price"><input class="cell-input num-input ${p.isFoc ? "is-foc" : ""}" data-col="price" placeholder="0.00 / FOC" value="${p.isFoc ? "FOC" : escapeHtml(item.price)}"></td>
        <td class="r bold amt-cell col-price">${formatMoney(amount)}</td>
        <td class="r col-pl"><input class="cell-input num-input" data-col="gw" placeholder="kg/箱" value="${escapeHtml(item.gw || "")}"></td>
        <td class="r col-pl"><input class="cell-input num-input" data-col="nw" placeholder="kg/箱" value="${escapeHtml(item.nw || "")}"></td>
        <td class="r col-pl"><input class="cell-input num-input" data-col="cbm" placeholder="m³/箱" value="${escapeHtml(item.cbm || "")}"></td>
        <td class="col-action">
          <div class="row-act-wrap">
            <button class="btn-save-prod" type="button" title="将此商品保存到产品目录">存</button>
            <button class="btn-del-row" type="button" title="删除此商品行">×</button>
          </div>
        </td>
      `;

      tr.querySelector('[data-col="model"]').value = item.model || "";
      tr.querySelector('[data-col="desc"]').innerHTML = descHtml;

      // Save row directly to Product Catalog (preserving cost, components, assetFolder, media)
      tr.querySelector(".btn-save-prod").addEventListener("click", async () => {
        const cur = state.items[idx];
        const model = (cur.model || "").trim();
        if (!model) {
          showToast("请先填写产品型号 (Art No.) 再存入产品库");
          return;
        }
        const exist = productsCache.find(pr => (pr.model || "").toLowerCase() === model.toLowerCase());
        const prodObj = normalizeProduct({
          id: exist ? exist.id : genId("prod"),
          model,
          category: exist ? (exist.category || "") : "",
          desc: cur.desc || "",
          img: isSafeImageDataUrl(cur.img) ? cur.img : (exist && isSafeImageDataUrl(exist.img) ? exist.img : ""),
          pcsPerCtn: cur.pcsPerCtn || "",
          unit: cur.unit || "PCS",
          price: cur.price === "FOC" ? "" : (cur.price || ""),
          cost: exist ? (exist.cost || "") : (cur.cost || ""),
          components: exist && Array.isArray(exist.components) ? exist.components : [],
          assetFolder: exist ? (exist.assetFolder || "") : "",
          media: exist && Array.isArray(exist.media) ? exist.media : [],
          gw: cur.gw || "",
          nw: cur.nw || "",
          cbm: cur.cbm || "",
          updatedAt: Date.now()
        }, { warn: false });
        if (!(await safeDbPut("products", prodObj, "存入产品目录"))) return;
        if (exist) {
          productsCache = productsCache.map(pr => pr.id === exist.id ? prodObj : pr);
          showToast(`已更新产品库中的「${model}」（已保留分类/成本/部件与素材关联）`);
        } else {
          productsCache.unshift(prodObj);
          showToast(`已将「${model}」存入产品目录`);
        }
        refreshAllCatalogUIs();
      });

      tr.querySelector(".btn-del-row").addEventListener("click", () => {
        if (state.items.length <= 1) {
          state.items = [createBlankItem()];
        } else {
          state.items.splice(idx, 1);
        }
        renderItems();
        saveState();
      });

      tr.querySelector('[data-col="model"]').addEventListener("input", e => {
        state.items[idx].model = e.target.value;
        saveState();
      });
      tr.querySelector('[data-col="desc"]').addEventListener("input", e => {
        state.items[idx].desc = e.target.innerText;
        saveState();
      });
      tr.querySelector('[data-col="pcsPerCtn"]').addEventListener("input", e => {
        state.items[idx].pcsPerCtn = e.target.value;
        recalcTotals();
        saveState();
      });
      const unitSelect = tr.querySelector('[data-col="unit"]');
      unitSelect.addEventListener("change", e => {
        if (e.target.value === "__custom__") {
          const custom = prompt("请输入自定义单位（如 ROLLS、SETS、BAGS）：", state.items[idx].unit || "");
          if (custom && custom.trim()) {
            const val = custom.trim().toUpperCase();
            state.items[idx].unit = val;
            unitSelect.innerHTML = buildUnitOptionsHTML(val);
          } else {
            unitSelect.value = state.items[idx].unit || "PCS";
          }
        } else {
          state.items[idx].unit = e.target.value;
        }
        recalcTotals();
        saveState();
      });

      tr.querySelector('[data-col="qty"]').addEventListener("input", e => {
        state.items[idx].qty = e.target.value;
        recalcTotals();
        saveState();
      });

      ["gw", "nw", "cbm"].forEach(k => {
        tr.querySelector(`[data-col="${k}"]`).addEventListener("input", e => {
          state.items[idx][k] = e.target.value;
          recalcTotals();
          saveState();
        });
      });

      const priceInput = tr.querySelector('[data-col="price"]');
      priceInput.addEventListener("input", e => {
        state.items[idx].price = e.target.value;
        const parsed = parsePrice(e.target.value);
        if (parsed.isFoc) {
          priceInput.classList.add("is-foc");
          priceInput.parentElement.className = "c col-price";
        } else {
          priceInput.classList.remove("is-foc");
          priceInput.parentElement.className = "r col-price";
        }
        recalcTotals();
        saveState();
      });
      priceInput.addEventListener("blur", e => {
        const parsed = parsePrice(e.target.value);
        if (parsed.isEmpty) {
          e.target.value = "";
          state.items[idx].price = "";
        } else if (parsed.isFoc) {
          e.target.value = "FOC";
          state.items[idx].price = "FOC";
          priceInput.classList.add("is-foc");
          priceInput.parentElement.className = "c col-price";
        } else {
          const formatted = parsed.value.toFixed(2);
          e.target.value = formatted;
          state.items[idx].price = formatted;
        }
        recalcTotals();
        saveState();
      });

      const picSlot = tr.querySelector(".pic-slot");
      picSlot.addEventListener("click", e => {
        if (e.target.classList.contains("pic-clear")) {
          e.stopPropagation();
          closePicPopover();
          state.items[idx].img = "";
          renderItems();
          saveState();
          return;
        }
        e.stopPropagation();
        activeImgRowIdx = idx;
        const rowModel = (state.items[idx].model || "").trim().toLowerCase();
        const matchedProd = rowModel
          ? productsCache.find(pr => (pr.model || "").trim().toLowerCase() === rowModel)
          : null;
        const imageMedia = matchedProd && Array.isArray(matchedProd.media)
          ? matchedProd.media.filter(m => m.kind === "image")
          : [];
        if (imageMedia.length > 0) {
          openPicPopoverForSlot(picSlot, idx, matchedProd, imageMedia);
        } else {
          closePicPopover();
          document.getElementById("imgPicker").click();
        }
      });

      tbody.appendChild(tr);
    });

    recalcTotals();
  }

  function applyFieldsToDOM() {
    document.querySelectorAll("[data-field]").forEach(el => {
      const key = el.dataset.field;
      if (state.fields && state.fields[key] !== undefined) {
        el.innerHTML = state.fields[key];
      }
    });
    applyCompanyToDOM();
    syncDocTypeUI(false);
    syncTradeConfigUI();
    syncNumericInputsUI();
    syncDocTitle();
  }

  function bindFieldListeners() {
    document.querySelectorAll("[data-field]").forEach(el => {
      el.addEventListener("input", () => {
        if (el.dataset.field === "piNo" || el.dataset.field === "buyerName") syncDocTitle();
        saveState();
      });
    });

    function bindMoneyInput(elId, stateKey) {
      const el = document.getElementById(elId);
      el.addEventListener("input", e => {
        state[stateKey] = e.target.value;
        recalcTotals();
        saveState();
      });
      el.addEventListener("blur", e => {
        const raw = e.target.value.trim();
        if (!raw) {
          state[stateKey] = "";
          e.target.value = "";
        } else {
          const num = parseFloat(raw.replace(/[^0-9.\-]/g, ""));
          if (!isNaN(num) && num > 0) {
            const fmt = num.toFixed(2);
            state[stateKey] = fmt;
            e.target.value = fmt;
          } else {
            state[stateKey] = "";
            e.target.value = "";
          }
        }
        recalcTotals();
        saveState();
      });
    }
    bindMoneyInput("freightInput", "freight");
    bindMoneyInput("depositInput", "deposit");
  }

  /* ===== Event Listeners ===== */
  document.querySelectorAll(".view-tab").forEach(btn => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });
  document.getElementById("btnOpenCatalog").addEventListener("click", openCatalog);
  document.getElementById("btnCloseCatalog").addEventListener("click", closeCatalog);
  document.getElementById("drawerBackdrop").addEventListener("click", closeCatalog);
  document.getElementById("catalogSearch").addEventListener("input", renderCatalogList);
  document.getElementById("btnGoCatalogWorkspace").addEventListener("click", () => switchView("catalog"));

  document.getElementById("cwSearch").addEventListener("input", renderWorkspaceSidebar);
  document.getElementById("cwBtnNewProduct").addEventListener("click", openProdFormForCreate);
  document.getElementById("cwFactoryEntry").addEventListener("click", () => openFactoryLibraryPane(false));
  document.getElementById("cwFactoryEntry").addEventListener("keydown", e => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openFactoryLibraryPane(false);
    }
  });
  document.getElementById("cwEmptyNewBtn").addEventListener("click", openProdFormForCreate);
  document.getElementById("cwEmptyScanBtn").addEventListener("click", () => {
    document.getElementById("dirScannerPicker").click();
  });
  document.getElementById("cwEmptySampleBtn").addEventListener("click", () => {
    seedSampleProduct();
  });

  document.getElementById("btnScanDir").addEventListener("click", () => {
    document.getElementById("dirScannerPicker").click();
  });
  document.getElementById("dirScannerPicker").addEventListener("change", async e => {
    const files = e.target.files;
    if (files && files.length > 0) {
      await handleDirectoryScan(files);
    }
    e.target.value = "";
  });

  document.getElementById("btnNewProduct").addEventListener("click", () => {
    closeCatalog();
    switchView("catalog");
    openProdFormForCreate();
  });

  document.getElementById("cwMediaFilters").addEventListener("click", e => {
    const btn = e.target.closest(".cw-filter-btn");
    if (!btn) return;
    cwMediaFilter = btn.dataset.filter || "all";
    document.querySelectorAll("#cwMediaFilters .cw-filter-btn").forEach(b => {
      b.classList.toggle("active", b === btn);
    });
    renderFormMediaList();
  });

  async function handleFormMediaFilesAdded(files, toastAfter) {
    if (!files || files.length === 0) return;
    const folder = getFormEffectiveFolder();
    const hadNoPrimaryImg = !isSafeImageDataUrl(formImgDataUrl) && formMedia.filter(m => m.kind === "image").length === 0;
    const { added } = await addFilesToMediaList(files, formMedia, folder, true);
    if (added > 0) {
      await syncFormPrimaryImageFromWall(null, hadNoPrimaryImg);
      renderFormMediaList();
      if (toastAfter) {
        showToast(`已暂存 ${added} 个素材，请保存产品后按提示归档到 product-assets/${folder}/`);
      } else {
        showToast(`已暂存 ${added} 个素材预览`);
      }
    }
  }

  document.getElementById("btnAddFormMedia").addEventListener("click", () => {
    document.getElementById("formMediaPicker").click();
  });
  document.getElementById("formMediaPicker").addEventListener("change", async e => {
    await handleFormMediaFilesAdded(e.target.files, true);
    e.target.value = "";
  });

  const formDropzone = document.getElementById("formMediaDropzone");
  formDropzone.addEventListener("click", () => document.getElementById("formMediaPicker").click());
  formDropzone.addEventListener("dragover", e => {
    e.preventDefault();
    formDropzone.classList.add("drag-over");
  });
  formDropzone.addEventListener("dragleave", () => {
    formDropzone.classList.remove("drag-over");
  });
  formDropzone.addEventListener("drop", async e => {
    e.preventDefault();
    formDropzone.classList.remove("drag-over");
    const files = e.dataTransfer && e.dataTransfer.files;
    await handleFormMediaFilesAdded(files, false);
  });

  document.getElementById("btnCopyFormFolderPath").addEventListener("click", () => {
    const folder = getFormEffectiveFolder();
    copyLocalPathWithFallback(`product-assets/${folder}/`);
  });
  document.getElementById("btnCopyPendingFolderPath").addEventListener("click", () => {
    const folder = getFormEffectiveFolder();
    copyLocalPathWithFallback(`product-assets/${folder}/`);
  });

  /* ===== Factory & Company Assets Pane Events ===== */
  document.getElementById("cwFactoryFilters").addEventListener("click", e => {
    const btn = e.target.closest(".cw-filter-btn");
    if (!btn) return;
    factorySceneFilter = btn.dataset.filter || "all";
    document.querySelectorAll("#cwFactoryFilters .cw-filter-btn").forEach(b => {
      b.classList.toggle("active", b === btn);
    });
    renderFactoryMediaWall();
  });

  document.getElementById("btnFactoryVideoOnly").addEventListener("click", e => {
    factoryVideoOnly = !factoryVideoOnly;
    const btn = e.currentTarget;
    btn.classList.toggle("active", factoryVideoOnly);
    btn.setAttribute("aria-pressed", factoryVideoOnly ? "true" : "false");
    renderFactoryMediaWall();
  });

  async function handleFactoryMediaFilesAdded(files, toastAfter) {
    if (!files || files.length === 0) return;
    const nextMedia = Array.isArray(factoryLibrary.media) ? JSON.parse(JSON.stringify(factoryLibrary.media)) : [];
    const { added } = await addFilesToMediaList(files, nextMedia, FACTORY_ASSET_FOLDER, false, { isFactory: true });
    if (added > 0) {
      const saved = await persistMediaRecord({
        ...factoryLibrary,
        media: nextMedia,
        updatedAt: Date.now()
      }, "添加工厂素材");
      if (saved) {
        if (toastAfter) {
          showToast(`已暂存 ${added} 个工厂素材，请将原文件放入 product-assets/${FACTORY_ASSET_FOLDER}/`);
        } else {
          showToast(`已暂存 ${added} 个工厂素材预览`);
        }
      }
    }
  }

  document.getElementById("btnScanFactoryDir").addEventListener("click", () => {
    document.getElementById("factoryDirScannerPicker").click();
  });
  document.getElementById("factoryDirScannerPicker").addEventListener("change", async e => {
    const files = e.target.files;
    if (files && files.length > 0) {
      await handleFactoryDirectoryScan(files);
    }
    e.target.value = "";
  });
  document.getElementById("btnAddFactoryMedia").addEventListener("click", () => {
    document.getElementById("factoryMediaPicker").click();
  });

  // ===== Clipboard Paste Support for Product & Factory Media Walls =====
  function buildPastedFileName(origName, mime, prefix, idx) {
    const cleanOrig = String(origName || "").trim();
    const isGeneric = !cleanOrig || /^(image|blob|clipboard|pasted|video)(\.[a-z0-9]+)?$/i.test(cleanOrig);
    if (!isGeneric) return cleanOrig;
    const now = new Date();
    const pad = n => String(n).padStart(2, "0");
    const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    const extMap = {
      "image/png": "png",
      "image/jpeg": "jpg",
      "image/webp": "webp",
      "image/gif": "gif",
      "video/mp4": "mp4",
      "video/quicktime": "mov",
      "video/webm": "webm"
    };
    let ext = extMap[(mime || "").toLowerCase()] || "";
    if (!ext && cleanOrig.includes(".")) ext = cleanOrig.split(".").pop().toLowerCase();
    if (!ext) ext = (mime || "").startsWith("video/") ? "mp4" : "png";
    const safePrefix = sanitizeAssetFolder(prefix || "media");
    return `${safePrefix}-paste-${stamp}${idx > 0 ? `-${idx + 1}` : ""}.${ext}`;
  }

  function isMediaClipboardFile(file) {
    if (!file) return false;
    const type = String(file.type || "").toLowerCase();
    if (type.startsWith("image/") || type.startsWith("video/")) return true;
    return /\.(png|jpe?g|webp|gif|bmp|mp4|mov|webm|m4v)$/i.test(String(file.name || ""));
  }

  function extractMediaFilesFromClipboardEvent(clipboardData, prefix) {
    if (!clipboardData) return [];
    const rawFiles = [];
    if (clipboardData.items && clipboardData.items.length > 0) {
      for (let i = 0; i < clipboardData.items.length; i++) {
        const item = clipboardData.items[i];
        if (item && item.kind === "file") {
          const f = item.getAsFile();
          if (f && isMediaClipboardFile(f)) rawFiles.push(f);
        }
      }
    }
    if (rawFiles.length === 0 && clipboardData.files && clipboardData.files.length > 0) {
      for (let i = 0; i < clipboardData.files.length; i++) {
        const f = clipboardData.files[i];
        if (f && isMediaClipboardFile(f)) rawFiles.push(f);
      }
    }
    return rawFiles.map((f, idx) => {
      const nextName = buildPastedFileName(f.name, f.type, prefix, idx);
      if (nextName === f.name) return f;
      try {
        return new File([f], nextName, { type: f.type || "image/png", lastModified: Date.now() });
      } catch (e) {
        return f;
      }
    });
  }

  async function tryReadClipboardButton(targetMode) {
    if (navigator.clipboard && typeof navigator.clipboard.read === "function") {
      try {
        const items = await navigator.clipboard.read();
        const files = [];
        const prefix = targetMode === "factory" ? "factory" : (getFormEffectiveFolder() || "product");
        let idx = 0;
        for (const clipItem of items) {
          const mediaType = (clipItem.types || []).find(t => t.startsWith("image/") || t.startsWith("video/"));
          if (!mediaType) continue;
          const blob = await clipItem.getType(mediaType);
          const name = buildPastedFileName("", mediaType, prefix, idx++);
          files.push(new File([blob], name, { type: mediaType, lastModified: Date.now() }));
        }
        if (files.length > 0) {
          if (targetMode === "factory") await handleFactoryMediaFilesAdded(files, true);
          else await handleFormMediaFilesAdded(files, true);
          return;
        }
        showToast("剪贴板中未检测到图片；如复制了 Finder 视频/图片文件，请直接按键盘 ⌘V 粘贴");
        return;
      } catch (err) {
        // Fallback hint when clipboard.read is blocked on file:// or permission denied
      }
    }
    showToast("请直接按键盘 ⌘V（Mac）或 Ctrl+V（Win）粘贴剪贴板中的图片或视频");
  }

  document.getElementById("btnPasteFormMedia").addEventListener("click", () => {
    tryReadClipboardButton("product");
  });
  document.getElementById("btnPasteFactoryMedia").addEventListener("click", () => {
    tryReadClipboardButton("factory");
  });

  document.addEventListener("paste", async e => {
    if (currentView !== "catalog") return;
    const isEditorOpen = document.getElementById("cwEditorPane")?.classList.contains("show");
    const isFactoryOpen = document.getElementById("cwFactoryPane")?.classList.contains("show");
    if (!isEditorOpen && !isFactoryOpen) return;

    const prefix = isFactoryOpen ? "factory" : (getFormEffectiveFolder() || "product");
    const files = extractMediaFilesFromClipboardEvent(e.clipboardData, prefix);
    if (files.length === 0) return;

    e.preventDefault();
    if (isFactoryOpen) {
      await handleFactoryMediaFilesAdded(files, true);
    } else {
      await handleFormMediaFilesAdded(files, true);
    }
  });
  document.getElementById("factoryMediaPicker").addEventListener("change", async e => {
    await handleFactoryMediaFilesAdded(e.target.files, true);
    e.target.value = "";
  });

  const factoryDropzone = document.getElementById("factoryMediaDropzone");
  factoryDropzone.addEventListener("click", () => document.getElementById("factoryMediaPicker").click());
  factoryDropzone.addEventListener("dragover", e => {
    e.preventDefault();
    factoryDropzone.classList.add("drag-over");
  });
  factoryDropzone.addEventListener("dragleave", () => {
    factoryDropzone.classList.remove("drag-over");
  });
  factoryDropzone.addEventListener("drop", async e => {
    e.preventDefault();
    factoryDropzone.classList.remove("drag-over");
    const files = e.dataTransfer && e.dataTransfer.files;
    await handleFactoryMediaFilesAdded(files, false);
  });

  document.getElementById("btnCopyFactoryFolderPath").addEventListener("click", () => {
    copyLocalPathWithFallback(`product-assets/${FACTORY_ASSET_FOLDER}/`);
  });
  document.getElementById("btnCopyFactoryPendingPath").addEventListener("click", () => {
    copyLocalPathWithFallback(`product-assets/${FACTORY_ASSET_FOLDER}/`);
  });

  document.getElementById("fModel").addEventListener("input", () => {
    updateWorkspaceEditorHeader(
      document.getElementById("fModel").value,
      document.getElementById("fCategory").value,
      Boolean(editingProductId)
    );
    if (formMedia.some(m => m.pendingArchive)) renderFormMediaList();
  });
  document.getElementById("fCategory").addEventListener("input", () => {
    updateWorkspaceEditorHeader(
      document.getElementById("fModel").value,
      document.getElementById("fCategory").value,
      Boolean(editingProductId)
    );
  });
  document.getElementById("fAssetFolder").addEventListener("input", () => {
    if (formMedia.some(m => m.pendingArchive)) renderFormMediaList();
  });

  document.getElementById("btnAddComp").addEventListener("click", () => {
    formComponents.push({ type: "included", name: "", cn: "", cost: "", sell: "" });
    renderFormComponents();
  });
  document.getElementById("btnAutoSell").addEventListener("click", () => {
    const raw = prompt("请输入目标毛利率（百分比，如填 25 表示 25% 毛利，公式：卖价 = 成本 ÷ (1 - 毛利率)）：", "25");
    if (raw === null) return;
    const rate = parseFloat(raw);
    if (isNaN(rate) || rate < 0 || rate >= 95) {
      alert("请输入 0 ~ 94 之间的有效数字");
      return;
    }
    const divisor = 1 - rate / 100;
    let updated = 0;
    const included = formComponents.filter(c => c.type === "included");
    const baseCost = included.length > 0
      ? included.reduce((s, c) => s + (parseFloat(c.cost) || 0), 0)
      : (parseFloat(document.getElementById("fCost").value) || 0);
    if (baseCost > 0) {
      document.getElementById("fPrice").value = (baseCost / divisor).toFixed(2);
      updated++;
    }
    formComponents.forEach(c => {
      if (c.type === "addon") {
        const cc = parseFloat(c.cost) || 0;
        if (cc > 0) {
          c.sell = (cc / divisor).toFixed(2);
          updated++;
        }
      }
    });
    renderFormComponents();
    showToast(updated > 0 ? `已按 ${rate}% 毛利率自动算出 ${updated} 项卖价` : "请先为部件或基础成本填写大于 0 的采购成本");
  });
  document.getElementById("btnAutoDesc").addEventListener("click", () => {
    const inc = formComponents.filter(c => c.type === "included" && c.name && c.name.trim());
    const chosen = Array.from(formSelectedAddons.entries())
      .map(([i, qty]) => formComponents[i] ? { ...formComponents[i], qty: Math.max(1, parseInt(qty, 10) || 1) } : null)
      .filter(c => c && c.type === "addon" && c.name && c.name.trim());
    const lines = [
      ...chosen.map(c => `${c.name.trim()} × ${c.qty}`),
      ...inc.map(c => `${c.name.trim()} × 1`)
    ];
    if (lines.length === 0) {
      showToast("未找到标配或已勾选的选配项；也可直接留空描述框，开单时自动按所选项生成");
      return;
    }
    document.getElementById("fDesc").value = lines.join("\n");
    showToast("已逐行生成英文规格描述");
  });
  document.getElementById("fPrice").addEventListener("input", updateFormCostSummary);
  document.getElementById("fCost").addEventListener("input", updateFormCostSummary);

  document.getElementById("cwBtnAddToSheet").addEventListener("click", () => {
    if (!editingProductId) return;
    const prod = productsCache.find(p => p.id === editingProductId);
    if (!prod) return;
    const chosenAddons = Array.from(formSelectedAddons.entries())
      .map(([i, qty]) => formComponents[i] ? { ...formComponents[i], qty: Math.max(1, parseInt(qty, 10) || 1) } : null)
      .filter(c => c && c.type === "addon");
    insertProductToSheet(prod, chosenAddons, isSafeImageDataUrl(formImgDataUrl) ? formImgDataUrl : "", { fromCatalogWorkspace: true });
  });

  document.getElementById("cwBtnDeleteProd").addEventListener("click", async () => {
    if (!editingProductId) return;
    const prod = productsCache.find(p => p.id === editingProductId);
    if (!prod) return;
    if (!confirm(`确定从产品目录删除「${prod.model}」吗？（不会删除本地硬盘中的素材文件）`)) return;
    if (!(await safeDbDelete("products", prod.id, "删除产品"))) return;
    productsCache = productsCache.filter(p => p.id !== prod.id);
    openWorkspaceEmpty();
    refreshAllCatalogUIs();
    showToast(`已删除产品：${prod.model}`);
  });

  document.getElementById("btnSaveProd").addEventListener("click", async () => {
    const model = document.getElementById("fModel").value.trim();
    if (!model) {
      alert("请填写产品型号 (Art No.)");
      return;
    }
    const category = document.getElementById("fCategory").value.trim();
    const customFolderRaw = document.getElementById("fAssetFolder").value.trim();
    const savedAssetFolder = customFolderRaw ? sanitizeAssetFolder(customFolderRaw) : "";
    const effectiveFolder = savedAssetFolder || sanitizeAssetFolder(model);

    await syncFormPrimaryImageFromWall(null, false);

    // Sync pendingArchive items' relPath with final effective folder
    const nextMedia = formMedia.map(m => ({ ...m }));
    nextMedia.forEach(m => {
      if (m.pendingArchive || formPendingRelPaths.includes(m.relPath)) {
        const nextRel = `product-assets/${effectiveFolder}/${m.fileName}`;
        if (m.relPath !== nextRel) {
          SessionMediaManager.renameKey(m.relPath, nextRel);
          m.relPath = nextRel;
        }
      }
    });

    // If editing an existing product and effective folder changed, ask before rewriting archived relPaths
    if (editingProductId && formOriginalEffectiveFolder && effectiveFolder !== formOriginalEffectiveFolder) {
      const archivedItems = nextMedia.filter(m => !m.pendingArchive);
      if (archivedItems.length > 0) {
        const shouldSync = confirm(`检测到型号或素材目录已改为「${effectiveFolder}」，是否同步更新已有 ${archivedItems.length} 个素材的相对路径为「product-assets/${effectiveFolder}/...」？`);
        if (shouldSync) {
          const oldPrefix = `product-assets/${formOriginalEffectiveFolder}/`;
          archivedItems.forEach(m => {
            let nextRel = `product-assets/${effectiveFolder}/${m.fileName}`;
            if (m.relPath.toLowerCase().startsWith(oldPrefix.toLowerCase())) {
              nextRel = `product-assets/${effectiveFolder}/${m.relPath.slice(oldPrefix.length)}`;
            }
            if (m.relPath !== nextRel) {
              SessionMediaManager.renameKey(m.relPath, nextRel);
              m.relPath = nextRel;
            }
          });
        }
      }
    }

    const cleanComps = formComponents.filter(c => (c.name || "").trim() !== "");
    const isUpdate = Boolean(editingProductId);
    const prodObj = normalizeProduct({
      id: editingProductId || genId("prod"),
      model,
      category,
      unit: (document.getElementById("fUnit").value || "PCS").trim().toUpperCase(),
      price: document.getElementById("fPrice").value.trim(),
      cost: document.getElementById("fCost").value.trim(),
      pcsPerCtn: document.getElementById("fPpc").value.trim(),
      desc: document.getElementById("fDesc").value.trim(),
      gw: document.getElementById("fGw").value.trim(),
      nw: document.getElementById("fNw").value.trim(),
      cbm: document.getElementById("fCbm").value.trim(),
      components: cleanComps,
      img: formImgDataUrl,
      assetFolder: savedAssetFolder,
      media: nextMedia,
      updatedAt: Date.now()
    });
    if (!(await safeDbPut("products", prodObj, "保存产品"))) return;
    if (isUpdate) {
      productsCache = productsCache.map(p => p.id === prodObj.id ? prodObj : p);
      showToast(`已更新产品：${model}`);
    } else {
      productsCache.unshift(prodObj);
      showToast(`已新增产品：${model}`);
    }
    formPendingRelPaths = [];
    openProdFormForEdit(prodObj, false);
    refreshAllCatalogUIs();
  });

  /* ===== Media Modal Events ===== */
  document.getElementById("btnCloseMediaModal").addEventListener("click", closeMediaModal);
  document.getElementById("mediaModal").addEventListener("click", e => {
    if (e.target.id === "mediaModal") closeMediaModal();
  });
  document.getElementById("mmFilters").addEventListener("click", e => {
    const btn = e.target.closest(".mm-filter-btn");
    if (!btn) return;
    mediaModalFilter = btn.dataset.filter || "all";
    mediaModalIndex = 0;
    document.querySelectorAll("#mmFilters .mm-filter-btn").forEach(b => {
      b.classList.toggle("active", b === btn);
    });
    renderMediaModal();
  });
  document.getElementById("btnMmPrev").addEventListener("click", () => {
    if (mediaModalIndex > 0) {
      mediaModalIndex--;
      renderMediaModal();
    }
  });
  document.getElementById("btnMmNext").addEventListener("click", () => {
    const prod = getActiveMediaModalProd();
    const list = getFilteredModalMedia(prod);
    if (mediaModalIndex < list.length - 1) {
      mediaModalIndex++;
      renderMediaModal();
    }
  });

  document.getElementById("mmRoleSelect").addEventListener("change", async e => {
    const prod = getActiveMediaModalProd();
    const list = getFilteredModalMedia(prod);
    const item = list[mediaModalIndex];
    if (!prod || !item) return;
    const nextRole = e.target.value;
    const isFactoryMode = isFactoryModalMode();
    const roleLabel = isFactoryMode
      ? (FACTORY_ROLE_LABELS[nextRole] || nextRole)
      : (ROLE_LABELS[nextRole] || nextRole);

    if (mediaModalProdId === "__draft__") {
      const target = formMedia.find(m => m.id === item.id);
      if (target) target.role = nextRole;
      if (nextRole === "main" && item.kind === "image") {
        await syncFormPrimaryImageFromWall(item.id, true);
      }
      mediaModalDraftProd = buildDraftMediaProd();
      renderFormMediaList();
      showToast(`已更新角色为：${roleLabel}`);
      return;
    }

    const copy = JSON.parse(JSON.stringify(prod));
    const target = Array.isArray(copy.media) ? copy.media.find(m => m.id === item.id) : null;
    if (!target) return;
    target.role = nextRole;
    if (!isFactoryMode && nextRole === "main" && item.kind === "image") {
      copy.media.forEach(m => {
        if (m.kind === "image" && m.id !== item.id && m.role === "main") m.role = "detail";
      });
      const dataUrl = await resolveMediaForSheetImage(target);
      if (dataUrl) copy.img = dataUrl;
    }
    const saved = await persistMediaRecord({ ...copy, updatedAt: Date.now() }, isFactoryMode ? "更新场景分类" : "更新角色");
    if (saved) {
      showToast(isFactoryMode ? `已归类为：${roleLabel}` : `已更新角色为：${roleLabel}`);
    } else {
      e.target.value = item.role || "other";
    }
  });

  document.getElementById("mmTitleInput").addEventListener("change", async e => {
    const prod = getActiveMediaModalProd();
    const list = getFilteredModalMedia(prod);
    const item = list[mediaModalIndex];
    if (!prod || !item) return;
    const nextTitle = e.target.value.trim();

    if (mediaModalProdId === "__draft__") {
      const target = formMedia.find(m => m.id === item.id);
      if (target) target.title = nextTitle;
      mediaModalDraftProd = buildDraftMediaProd();
      renderFormMediaList();
      showToast("已更新草稿素材备注");
      return;
    }

    const copy = JSON.parse(JSON.stringify(prod));
    const target = Array.isArray(copy.media) ? copy.media.find(m => m.id === item.id) : null;
    if (!target) return;
    target.title = nextTitle;
    const saved = await persistMediaRecord({ ...copy, updatedAt: Date.now() }, "保存备注");
    if (saved) {
      showToast("已保存素材备注");
    } else {
      e.target.value = item.title || "";
    }
  });

  document.getElementById("btnMmAddMedia").addEventListener("click", () => {
    if (!mediaModalProdId) return;
    document.getElementById("modalMediaPicker").click();
  });
  document.getElementById("modalMediaPicker").addEventListener("change", async e => {
    const files = e.target.files;
    const prod = getActiveMediaModalProd();
    if (files && files.length > 0 && prod) {
      if (mediaModalProdId === "__draft__") {
        await handleFormMediaFilesAdded(files, true);
        mediaModalDraftProd = buildDraftMediaProd();
        mediaModalFilter = "all";
        document.querySelectorAll("#mmFilters .mm-filter-btn").forEach(b => b.classList.toggle("active", b.dataset.filter === "all"));
        mediaModalIndex = Math.max(0, formMedia.length - 1);
        renderMediaModal();
        e.target.value = "";
        return;
      }

      const isFactoryMode = isFactoryModalMode();
      const folder = isFactoryMode ? FACTORY_ASSET_FOLDER : getEffectiveAssetFolder(prod);
      const nextMedia = Array.isArray(prod.media) ? JSON.parse(JSON.stringify(prod.media)) : [];
      const hadNoImg = !isFactoryMode && !isSafeImageDataUrl(prod.img) && nextMedia.filter(m => m.kind === "image").length === 0;
      const { added } = await addFilesToMediaList(files, nextMedia, folder, false, { isFactory: isFactoryMode });
      if (added > 0) {
        let nextImg = prod.img || "";
        if (hadNoImg) {
          const firstImg = nextMedia.find(m => m.kind === "image");
          if (firstImg) {
            firstImg.role = "main";
            nextImg = (await resolveMediaForSheetImage(firstImg)) || nextImg;
          }
        }
        const saved = await persistMediaRecord(
          isFactoryMode
            ? { ...prod, media: nextMedia, updatedAt: Date.now() }
            : { ...prod, img: nextImg, media: nextMedia, updatedAt: Date.now() },
          "添加素材"
        );
        if (saved) {
          mediaModalFilter = "all";
          document.querySelectorAll("#mmFilters .mm-filter-btn").forEach(b => b.classList.toggle("active", b.dataset.filter === "all"));
          mediaModalIndex = Math.max(0, saved.media.length - 1);
          renderMediaModal();
          showToast(`已暂存 ${added} 个素材，请将原文件放入 product-assets/${folder}/ 以永久保留`);
        }
      }
    }
    e.target.value = "";
  });

  document.getElementById("relocateFilePicker").addEventListener("change", async e => {
    const file = e.target.files[0];
    const prod = getActiveMediaModalProd();
    const list = getFilteredModalMedia(prod);
    const item = list[mediaModalIndex];
    if (file && prod && item) {
      const kind = classifyMediaFile(file);
      if (!kind) {
        showToast("不支持的文件格式");
        e.target.value = "";
        return;
      }
      const isFactoryMode = isFactoryModalMode();
      const copy = JSON.parse(JSON.stringify(prod));
      const target = Array.isArray(copy.media) ? copy.media.find(m => m.id === item.id) : null;
      if (!target) {
        e.target.value = "";
        return;
      }
      const folder = isFactoryMode ? FACTORY_ASSET_FOLDER : getEffectiveAssetFolder(copy);
      const oldRel = target.relPath;
      let targetRel = oldRel;
      if (file.name !== target.fileName) {
        if (confirm(`所选文件名为「${file.name}」（原记录为「${target.fileName}」）。若文件已放入 product-assets/${folder}/，是否同步更新记录文件名与路径？`)) {
          targetRel = `product-assets/${folder}/${file.name}`;
          target.fileName = file.name;
          target.relPath = targetRel;
        }
      }
      const meta = kind === "image"
        ? await generateImageThumb(file, 240, 0.72)
        : await generateVideoThumbAndMeta(file, 240, 0.72);
      target.kind = kind;
      target.mimeType = file.type || target.mimeType;
      target.size = file.size || target.size;
      if (meta.thumb) target.thumb = meta.thumb;
      if (meta.width > 0) target.width = meta.width;
      if (meta.height > 0) target.height = meta.height;
      if (meta.duration > 0) target.duration = meta.duration;

      if (mediaModalProdId === "__draft__") {
        SessionMediaManager.setFile(targetRel, file);
        const draftTarget = formMedia.find(m => m.id === item.id);
        if (draftTarget) Object.assign(draftTarget, target);
        mediaModalDraftProd = buildDraftMediaProd();
        renderFormMediaList();
        renderMediaModal();
        showToast("已在当前草稿中重连预览");
        e.target.value = "";
        return;
      }

      const saved = await persistMediaRecord({ ...copy, updatedAt: Date.now() }, "重新定位素材");
      if (saved) {
        SessionMediaManager.setFile(targetRel, file);
        renderMediaModal();
        showToast("已在当前会话重连预览（如需跨目录永久修复路径，请使用「扫描目录关联」）");
      }
    }
    e.target.value = "";
  });

  /* ===== Unmatched Scan Modal & Copy Path Modal & Pic Popover Events ===== */
  document.getElementById("btnCloseUnmatched").addEventListener("click", () => {
    document.getElementById("scanUnmatchedModal").classList.remove("open");
  });
  document.getElementById("btnSkipUnmatched").addEventListener("click", () => {
    document.getElementById("scanUnmatchedModal").classList.remove("open");
  });
  document.getElementById("btnCreateUnmatched").addEventListener("click", async () => {
    const checkboxes = document.querySelectorAll('#scanUnmatchedList input[type="checkbox"]:checked');
    if (checkboxes.length === 0) {
      document.getElementById("scanUnmatchedModal").classList.remove("open");
      return;
    }
    let created = 0;
    for (const cb of checkboxes) {
      const g = pendingUnmatchedGroups[Number(cb.dataset.idx)];
      if (!g) continue;
      const { merged, primaryImgFile } = await buildMergedMediaForGroup([], g.files);
      let imgData = "";
      if (primaryImgFile) {
        try { imgData = await compressImageFile(primaryImgFile, 560, false); } catch (e) {}
      }
      const newProd = normalizeProduct({
        id: genId("prod"),
        model: g.skuFolder,
        unit: "PCS",
        price: "",
        cost: "",
        pcsPerCtn: "",
        desc: "",
        gw: "",
        nw: "",
        cbm: "",
        img: imgData,
        components: [],
        assetFolder: g.skuFolder,
        media: merged,
        updatedAt: Date.now()
      }, { warn: false });
      if (await safeDbPut("products", newProd, "创建新产品")) {
        productsCache.unshift(newProd);
        created++;
      }
    }
    document.getElementById("scanUnmatchedModal").classList.remove("open");
    refreshAllCatalogUIs();
    showToast(`已一键创建 ${created} 个新产品并关联其本地素材`);
  });

  document.getElementById("btnCloseCopyPath").addEventListener("click", () => {
    document.getElementById("copyPathModal").classList.remove("open");
  });
  document.getElementById("btnOkCopyPath").addEventListener("click", () => {
    document.getElementById("copyPathModal").classList.remove("open");
  });

  document.getElementById("btnClosePicPopover").addEventListener("click", e => {
    e.stopPropagation();
    closePicPopover();
  });
  document.getElementById("btnPicPopUpload").addEventListener("click", e => {
    e.stopPropagation();
    closePicPopover();
    document.getElementById("imgPicker").click();
  });

  document.addEventListener("click", e => {
    const pop = document.getElementById("picPopover");
    if (pop.classList.contains("open") && !pop.contains(e.target) && !e.target.closest(".pic-slot")) {
      closePicPopover();
    }
  });

  document.addEventListener("keydown", e => {
    if (e.key === "Escape") {
      if (document.getElementById("catalogExportModal").classList.contains("open")) {
        closeCatalogExportModal();
        return;
      }
      if (document.getElementById("shippingMarkModal").classList.contains("open")) {
        closeShippingMarkModal();
        return;
      }
      if (document.getElementById("customerPickerModal").classList.contains("open")) {
        closeCustomerPickerModal();
        return;
      }
      if (document.getElementById("aiModal").classList.contains("open")) {
        closeAiModal();
        return;
      }
      if (document.getElementById("copyPathModal").classList.contains("open")) {
        document.getElementById("copyPathModal").classList.remove("open");
        return;
      }
      if (document.getElementById("scanUnmatchedModal").classList.contains("open")) {
        document.getElementById("scanUnmatchedModal").classList.remove("open");
        return;
      }
      if (document.getElementById("mediaModal").classList.contains("open")) {
        closeMediaModal();
        return;
      }
      if (document.getElementById("picPopover").classList.contains("open")) {
        closePicPopover();
        return;
      }
      if (document.getElementById("catalogDrawer").classList.contains("open")) {
        closeCatalog();
      }
      return;
    }

    if (document.getElementById("mediaModal").classList.contains("open")) {
      const tag = (document.activeElement && document.activeElement.tagName) || "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowLeft") {
        if (mediaModalIndex > 0) {
          e.preventDefault();
          mediaModalIndex--;
          renderMediaModal();
        }
      } else if (e.key === "ArrowRight") {
        const prod = getActiveMediaModalProd();
        const list = getFilteredModalMedia(prod);
        if (mediaModalIndex < list.length - 1) {
          e.preventDefault();
          mediaModalIndex++;
          renderMediaModal();
        }
      }
    }
  });

  function convertDocTypeQuick(targetType) {
    if (targetType !== "CI" && targetType !== "PL") return;
    state.docType = targetType;
    syncDocTypeUI(true);

    const piNoEl = document.getElementById("piNoSpan");
    const curNo = (piNoEl ? piNoEl.textContent : state.fields.piNo || "").trim();
    let nextNo = "";
    if (!curNo) {
      nextNo = generateNextDocNo();
    } else if (/^(LY|QT|PI|CI|PL)-/i.test(curNo)) {
      nextNo = curNo.replace(/^(LY|QT|PI|CI|PL)-/i, `${targetType}-`);
    } else {
      nextNo = curNo;
    }
    if (piNoEl) piNoEl.textContent = nextNo;
    state.fields.piNo = nextNo;

    syncDocTitle();
    saveState();
    const label = targetType === "CI" ? "商业发票 (CI)" : "装箱单 (PL)";
    showToast(`已一键转为${label}，可直接导出 PDF 或归档记录`, {
      label: "存记录",
      onClick: () => archiveCurrentDocToCustomer()
    });
  }

  document.getElementById("btnConvertToCI").addEventListener("click", () => convertDocTypeQuick("CI"));
  document.getElementById("btnConvertToPL").addEventListener("click", () => convertDocTypeQuick("PL"));

  document.getElementById("btnGenNo").addEventListener("click", () => {
    const newNo = generateNextDocNo();
    document.getElementById("piNoSpan").textContent = newNo;
    state.fields.piNo = newNo;
    syncDocTitle();
    saveState();
    showToast(`已生成单号：${newNo}`);
  });

  document.getElementById("docTypeSelect").addEventListener("change", e => {
    state.docType = e.target.value;
    syncDocTypeUI(true);
    saveState();
  });
  document.getElementById("incotermSelect").addEventListener("change", e => {
    state.incoterm = e.target.value;
    syncTradeConfigUI();
    saveState();
  });
  document.getElementById("deliveryPlaceSelect").addEventListener("change", e => {
    if (e.target.value === "__custom__") {
      const custom = prompt("请输入自定义交货地点或港口（如 Yiwu Market / Qingdao Port）：", state.deliveryPlace || "");
      if (custom && custom.trim()) {
        state.deliveryPlace = custom.trim();
        ensureDeliveryPlaceOption(state.deliveryPlace);
      } else {
        ensureDeliveryPlaceOption(state.deliveryPlace || "Guangzhou Warehouse");
        return;
      }
    } else {
      state.deliveryPlace = e.target.value;
    }
    syncTradeConfigUI();
    saveState();
  });
  document.getElementById("freightModeSelect").addEventListener("change", e => {
    state.freightMode = e.target.value;
    if (state.freightMode !== "included") state.incoterm = "EXW";
    syncTradeConfigUI();
    saveState();
  });
  document.getElementById("paymentSelect").addEventListener("change", e => {
    const key = e.target.value;
    state.paymentPreset = key;
    if (PAYMENT_TEXTS[key]) {
      document.getElementById("termPaymentSpan").textContent = PAYMENT_TEXTS[key];
      state.fields.termPayment = PAYMENT_TEXTS[key];
    }
    saveState();
  });
  document.getElementById("validitySelect").addEventListener("change", e => {
    state.validityDays = e.target.value;
    syncTradeConfigUI();
    saveState();
  });
  document.getElementById("btnSetFxRate").addEventListener("click", () => {
    const curRate = getFxRate();
    const input = prompt("请输入 CNY ↔ USD 保守结算汇率（范围 0.1 ~ 100，例如 7.10 表示 1 USD = 7.10 CNY）：", formatFxRate(curRate));
    if (input === null) return;
    const parsed = parseFloat(String(input).trim());
    if (isNaN(parsed) || parsed < 0.1 || parsed > 100) {
      showToast("汇率无效，请输入 0.1 ~ 100 之间的数字");
      return;
    }
    setFxRate(parsed);
    syncFxRateUI();
    recalcTotals();
    showToast(`已更新结算汇率：1 USD = ${formatFxRate(getFxRate())} CNY`);
  });

  document.getElementById("currencySelect").addEventListener("change", e => {
    const prevCur = state.currency || "CNY";
    const nextCur = e.target.value;
    if (prevCur !== nextCur && ((prevCur === "CNY" && nextCur === "USD") || (prevCur === "USD" && nextCur === "CNY"))) {
      const hasNumericPrice = (state.items || []).some(it => {
        const p = parsePrice(it.price);
        return !p.isFoc && !p.isEmpty && p.value > 0;
      });
      const freightNum = parseFloat(String(state.freight || "").replace(/[^0-9.\-]/g, "")) || 0;
      const depositNum = parseFloat(String(state.deposit || "").replace(/[^0-9.\-]/g, "")) || 0;
      if (hasNumericPrice || freightNum > 0 || depositNum > 0) {
        const rate = getFxRate();
        const rateText = formatFxRate(rate);
        const ok = confirm(
          `是否按当前汇率 1 USD = ${rateText} CNY 自动折算当前单据中的所有单价、运费和定金？\n（点「确定」自动换算；点「取消」仅切换货币符号不改数值）`
        );
        if (ok) {
          const convertVal = num => prevCur === "CNY" ? (num / rate) : (num * rate);
          state.items = (state.items || []).map(it => {
            const p = parsePrice(it.price);
            if (!p.isFoc && !p.isEmpty && p.value > 0) {
              return { ...it, price: convertVal(p.value).toFixed(2) };
            }
            return it;
          });
          if (freightNum > 0) state.freight = convertVal(freightNum).toFixed(2);
          if (depositNum > 0) state.deposit = convertVal(depositNum).toFixed(2);
          syncNumericInputsUI();
        }
      }
    }
    state.currency = nextCur;
    syncTradeConfigUI();
    renderItems();
    saveState();
  });

  document.getElementById("btnAddRow").addEventListener("click", () => {
    state.items.push(createBlankItem());
    renderItems();
    saveState();
  });
  document.getElementById("btnUploadStamp").addEventListener("click", () => document.getElementById("stampPicker").click());
  document.getElementById("btnUploadQr").addEventListener("click", () => document.getElementById("qrPicker").click());

  document.getElementById("templateSelect").addEventListener("change", e => {
    const id = e.target.value;
    const delBtn = document.getElementById("btnDeleteTemplate");
    const builtin = BUILTIN_SAMPLES.find(s => s.id === id);
    delBtn.disabled = !id || Boolean(builtin);
    if (!id) return;

    if (builtin) {
      const d = builtin.data;
      state = { ...createBlankState(true), ...JSON.parse(JSON.stringify(d)), fields: { ...state.fields, ...d.fields } };
      applyFieldsToDOM();
      renderItems();
      saveState();
      showToast(`已载入：${builtin.name}`);
      return;
    }

    const tpl = savedTemplatesCache.find(t => t.id === id);
    if (!tpl) return;
    state = { ...createBlankState(false), ...JSON.parse(JSON.stringify(tpl.data)) };
    applyFieldsToDOM();
    renderItems();
    renderStamp();
    renderQr();
    saveState();
    showToast(`已载入模版：${tpl.name}`);
  });

  document.getElementById("btnSaveTemplate").addEventListener("click", async () => {
    saveState();
    const sel = document.getElementById("templateSelect");
    const currentTpl = savedTemplatesCache.find(t => t.id === sel.value);
    const defaultName = currentTpl
      ? currentTpl.name
      : ((state.fields.buyerName || "").replace(/<[^>]+>/g, "").trim() || `模版 ${savedTemplatesCache.length + 1}`);
    const name = prompt("请输入模版名称（如：尼日利亚-广州仓CNY、EXW工厂单）：", defaultName);
    if (!name || !name.trim()) return;
    const trimmed = name.trim();

    const exist = savedTemplatesCache.find(t => t.name === trimmed);
    let savedObj;
    if (exist) {
      if (!confirm(`已存在名为「${trimmed}」的模版，是否覆盖更新？`)) return;
      savedObj = { ...exist, data: JSON.parse(JSON.stringify(state)), updatedAt: Date.now() };
    } else {
      savedObj = { id: genId("tpl"), name: trimmed, data: JSON.parse(JSON.stringify(state)), updatedAt: Date.now() };
    }
    if (!(await safeDbPut("templates", savedObj, "保存模版"))) return;
    if (exist) {
      savedTemplatesCache = savedTemplatesCache.map(t => t.id === exist.id ? savedObj : t);
    } else {
      savedTemplatesCache.unshift(savedObj);
    }
    renderTemplateSelect(savedObj.id);
    showToast(`已保存模版：${trimmed}`);
  });

  document.getElementById("btnDeleteTemplate").addEventListener("click", async () => {
    const id = document.getElementById("templateSelect").value;
    if (!id || BUILTIN_SAMPLES.some(s => s.id === id)) return;
    const tpl = savedTemplatesCache.find(t => t.id === id);
    if (!tpl) return;
    if (!confirm(`确定永久删除模版「${tpl.name}」吗？`)) return;
    if (!(await safeDbDelete("templates", id, "删除模版"))) return;
    savedTemplatesCache = savedTemplatesCache.filter(t => t.id !== id);
    renderTemplateSelect("");
    showToast(`已删除模版：${tpl.name}`);
  });

  // Full Backup (Products + Factory Library + Templates + Customers + DocRecords; never includes API Key)
  document.getElementById("btnExportBackup").addEventListener("click", () => {
    const factoryMediaList = Array.isArray(factoryLibrary && factoryLibrary.media) ? factoryLibrary.media : [];
    if (
      productsCache.length === 0
      && savedTemplatesCache.length === 0
      && factoryMediaList.length === 0
      && customersCache.length === 0
      && docRecordsCache.length === 0
    ) {
      showToast("当前暂无自定义产品、客户档案、单据记录、工厂素材或模版可备份");
      return;
    }
    const payload = {
      version: 3,
      exportedAt: new Date().toISOString(),
      products: productsCache,
      factoryLibrary: factoryLibrary,
      templates: savedTemplatesCache,
      customers: customersCache,
      docRecords: docRecordsCache,
      company: { ...getCompany(), logo: getCompany().logo || currentLogoDataUrl() },
      stampImg: state.stampImg,
      qrImg: state.qrImg,
      aiGlossary: getAiConfig().glossary,
      docSeq: JSON.parse(localStorage.getItem(SEQ_KEY) || "{}"),
      fxRate: getFxRate()
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const sizeMb = (blob.size / (1024 * 1024)).toFixed(2);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Trade_Backup_${todayStr()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    const extraParts = [];
    if (factoryMediaList.length > 0) extraParts.push(`${factoryMediaList.length} 条工厂素材`);
    if (customersCache.length > 0) extraParts.push(`${customersCache.length} 位客户`);
    if (docRecordsCache.length > 0) extraParts.push(`${docRecordsCache.length} 份单据记录`);
    const extraTxt = extraParts.length > 0 ? `、${extraParts.join("、")}` : "";
    showToast(`已备份 ${productsCache.length} 个产品、${savedTemplatesCache.length} 套模版${extraTxt}（${sizeMb} MB）`);
  });

  document.getElementById("btnImportBackup").addEventListener("click", () => {
    document.getElementById("backupImportPicker").click();
  });

  document.getElementById("backupImportPicker").addEventListener("change", e => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async ev => {
      let parsed;
      try {
        parsed = JSON.parse(ev.target.result);
      } catch (parseErr) {
        alert("导入失败：请选择有效的 JSON 备份文件。");
        return;
      }

      try {
        const impProds = Array.isArray(parsed.products) ? parsed.products : [];
        const impTpls = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.templates) ? parsed.templates : []);
        const impCustomers = Array.isArray(parsed.customers) ? parsed.customers : [];
        if (parsed.company && typeof parsed.company === "object") saveCompany(parsed.company);
        if (isSafeImageDataUrl(parsed.stampImg)) { state.stampImg = parsed.stampImg; renderStamp(); }
        if (isSafeImageDataUrl(parsed.qrImg)) { state.qrImg = parsed.qrImg; renderQr(); }
        if (typeof parsed.aiGlossary === "string" && parsed.aiGlossary) saveAiConfig({ ...getAiConfig(), glossary: parsed.aiGlossary });
        saveState();
        if (parsed.fxRate) { setFxRate(parsed.fxRate); syncFxRateUI(); }
        if (parsed.docSeq && typeof parsed.docSeq === "object") {
          // 流水号取两边较大值，避免换地方后单号重复
          let seq = {};
          try { seq = JSON.parse(localStorage.getItem(SEQ_KEY) || "{}"); } catch (e) {}
          Object.entries(parsed.docSeq).forEach(([k, v]) => { seq[k] = Math.max(Number(seq[k]) || 0, Number(v) || 0); });
          localStorage.setItem(SEQ_KEY, JSON.stringify(seq));
        }
        const impDocRecords = Array.isArray(parsed.docRecords) ? parsed.docRecords : [];
        let pCount = 0, pSkipped = 0, tCount = 0, tSkipped = 0, fCount = 0, cCount = 0, dCount = 0;
        const importStats = { invalidThumbCount: 0, invalidImgCount: 0, invalidCount: 0 };

        const impFactoryMedia = [];
        const collectFactoryRaw = raw => {
          if (!raw) return;
          const norm = normalizeFactoryLibrary(Array.isArray(raw) ? { media: raw } : raw, { warn: false, stats: importStats });
          norm.media.forEach(m => impFactoryMedia.push(m));
        };
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          if (parsed.factoryLibrary) collectFactoryRaw(parsed.factoryLibrary);
          else if (Array.isArray(parsed.factoryMedia)) collectFactoryRaw(parsed.factoryMedia);
        }

        for (const p of impProds) {
          if (isFactoryRecord(p)) {
            collectFactoryRaw(p);
            continue;
          }
          if (!p || typeof p !== "object" || !String(p.model || "").trim()) {
            pSkipped++;
            continue;
          }
          const exist = productsCache.find(x => (x.model || "").toLowerCase() === String(p.model).trim().toLowerCase());
          const norm = normalizeProduct({
            ...p,
            id: exist ? exist.id : (p.id || genId("prod"))
          }, { warn: false, stats: importStats });
          if (norm) {
            await dbPut("products", norm);
            pCount++;
          }
        }

        if (impFactoryMedia.length > 0) {
          const mergedFactory = Array.isArray(factoryLibrary.media) ? [...factoryLibrary.media] : [];
          impFactoryMedia.forEach(m => {
            const idx = mergedFactory.findIndex(x => x.relPath.toLowerCase() === m.relPath.toLowerCase() || x.id === m.id);
            if (idx >= 0) mergedFactory[idx] = m;
            else mergedFactory.push(m);
          });
          const normFactory = normalizeFactoryLibrary({
            ...factoryLibrary,
            media: mergedFactory,
            updatedAt: Date.now()
          }, { warn: false });
          await dbPut("products", normFactory);
          fCount = impFactoryMedia.length;
        }

        for (const t of impTpls) {
          if (!t || typeof t !== "object" || !t.name || !t.data) {
            tSkipped++;
            continue;
          }
          const exist = savedTemplatesCache.find(x => x.name === t.name);
          const obj = { ...t, id: exist ? exist.id : (t.id || genId("tpl")) };
          await dbPut("templates", obj);
          tCount++;
        }

        const custIdMap = new Map();
        for (const c of impCustomers) {
          if (!c || typeof c !== "object" || !String(c.name || "").trim()) continue;
          const cleanName = String(c.name).trim();
          const exist = customersCache.find(x =>
            (c.id && x.id === c.id) || x.name.trim().toLowerCase() === cleanName.toLowerCase()
          );
          const resolvedId = exist ? exist.id : (c.id || genId("cust"));
          if (c.id) custIdMap.set(c.id, resolvedId);
          const normCust = normalizeCustomer({ ...c, id: resolvedId, name: cleanName });
          await dbPut("customers", normCust);
          cCount++;
        }

        for (const r of impDocRecords) {
          if (!r || typeof r !== "object" || !r.snapshot) continue;
          const mappedCustId = (r.customerId && custIdMap.get(r.customerId)) || r.customerId || "";
          const normRec = normalizeDocRecord({
            ...r,
            id: r.id || genId("doc"),
            customerId: mappedCustId
          });
          await dbPut("docRecords", normRec);
          dCount++;
        }

        const rawProds = await dbGetAll("products");
        splitRawProductsFromStore(rawProds, { warn: false });
        savedTemplatesCache = (await dbGetAll("templates")).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
        customersCache = (await dbGetAll("customers")).map(normalizeCustomer).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
        docRecordsCache = (await dbGetAll("docRecords")).map(normalizeDocRecord).sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
        refreshAllCatalogUIs();
        if (currentView === "catalog" && workspaceEditorMode === "factory") {
          renderFactoryMediaWall();
        }
        updateCustomerCounts();
        if (currentView === "customer") {
          renderCustomerWorkspace();
        }
        renderTemplateSelect("");
        const extraImp = [];
        if (fCount > 0) extraImp.push(`${fCount} 条工厂素材`);
        if (cCount > 0) extraImp.push(`${cCount} 位客户`);
        if (dCount > 0) extraImp.push(`${dCount} 份单据记录`);
        const extraImpTxt = extraImp.length > 0 ? `，${extraImp.join("，")}` : "";
        const skipTxt = (pSkipped + tSkipped) > 0 ? `，跳过 ${pSkipped + tSkipped} 条无效记录` : "";
        const warnTxt = importStats.invalidCount > 0 ? `（已清空 ${importStats.invalidCount} 条异常缩略图/主图）` : "";
        showToast(`导入成功：${pCount} 个产品，${tCount} 套模版${extraImpTxt}${skipTxt}${warnTxt}`);
      } catch (err) {
        alert(formatStorageError(err, "导入备份"));
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  });

  document.getElementById("btnClear").addEventListener("click", () => {
    if (!confirm("确定清空当前客户信息和商品明细，开始新建空白单据吗？（卖方公司、条款、银行与印章会保留）")) return;
    state = createBlankState(true);
    applyFieldsToDOM();
    renderItems();
    saveState();
    renderTemplateSelect("");
    showToast("已清空，可开始新建单据");
  });

  document.getElementById("stampSlot").addEventListener("click", e => {
    if (e.target.id === "stampClear") { e.stopPropagation(); state.stampImg = ""; renderStamp(); saveState(); return; }
    document.getElementById("stampPicker").click();
  });
  document.getElementById("qrSlot").addEventListener("click", e => {
    if (e.target.id === "qrClear") { e.stopPropagation(); state.qrImg = ""; renderQr(); saveState(); return; }
    document.getElementById("qrPicker").click();
  });

  document.getElementById("imgPicker").addEventListener("change", async e => {
    const file = e.target.files[0];
    if (!file || activeImgRowIdx === null) return;
    try {
      state.items[activeImgRowIdx].img = await compressImageFile(file, 560, false);
      renderItems();
      saveState();
    } catch (err) { alert("图片读取失败"); }
    e.target.value = "";
  });
  document.getElementById("stampPicker").addEventListener("change", async e => {
    const file = e.target.files[0];
    if (!file) return;
    try { state.stampImg = await compressImageFile(file, 500, true); renderStamp(); saveState(); } catch (err) {}
    e.target.value = "";
  });
  document.getElementById("qrPicker").addEventListener("change", async e => {
    const file = e.target.files[0];
    if (!file) return;
    try { state.qrImg = await compressImageFile(file, 400, false); renderQr(); saveState(); } catch (err) {}
    e.target.value = "";
  });

  // Dynamic colspan adjustment when Packing column is hidden in print
  function syncPrintColspan(isPrinting) {
    const hidePack = document.getElementById("itemsTable").classList.contains("hide-pack-col");
    const c7 = (isPrinting && hidePack) ? 6 : 7;
    const c8 = (isPrinting && hidePack) ? 7 : 8;
    document.getElementById("freightLabelCell").colSpan = c7;
    document.getElementById("depositLabelCell").colSpan = c7;
    document.getElementById("balanceLabelCell").colSpan = c7;
    document.getElementById("wordsCell").colSpan = c8;
  }
  let catalogPrintRestoreTitle = null;
  let catalogPrintFallbackTimer = null;

  function exitCatalogPrintMode() {
    if (catalogPrintFallbackTimer) {
      clearTimeout(catalogPrintFallbackTimer);
      catalogPrintFallbackTimer = null;
    }
    if (document.body.classList.contains("print-catalog-mode")) {
      document.body.classList.remove("print-catalog-mode");
    }
    if (catalogPrintRestoreTitle !== null) {
      document.title = catalogPrintRestoreTitle;
      catalogPrintRestoreTitle = null;
    }
  }

  window.addEventListener("beforeprint", () => {
    if (!document.body.classList.contains("print-catalog-mode")) {
      syncPrintColspan(true);
    }
  });
  window.addEventListener("afterprint", () => {
    if (!document.body.classList.contains("print-catalog-mode") && htmlToPlainText(state.fields.buyerName)) {
      showToast("单据导出后记得归档，首页才会提醒跟进", { label: "归档到客户", onClick: archiveCurrentDocToCustomer });
    }
    syncPrintColspan(false);
    exitCatalogPrintMode();
  });
  if (window.matchMedia) {
    const mq = window.matchMedia("print");
    const onMq = e => {
      if (!document.body.classList.contains("print-catalog-mode")) {
        syncPrintColspan(e.matches);
      } else if (!e.matches) {
        exitCatalogPrintMode();
      }
    };
    if (mq.addEventListener) mq.addEventListener("change", onMq);
    else if (mq.addListener) mq.addListener(onMq);
  }

  document.getElementById("btnPrint").addEventListener("click", () => {
    exitCatalogPrintMode();
    if (currentView !== "sheet") {
      switchView("sheet");
    }
    syncDocTitle();
    syncPrintColspan(true);
    window.print();
  });

  /* ===== Customer CRM & Historical Document Records ===== */
  const CRM_STAGE_PILLS = ["全部", "新询盘", "已报价", "待付款", "已成交", "老客户"];
  const CRM_STAGES = ["新询盘", "已报价", "待付款", "已成交", "老客户", "暂缓"];
  const CRM_STAGE_CLASS = {
    "新询盘": "stage-new",
    "已报价": "stage-quoted",
    "待付款": "stage-paying",
    "已成交": "stage-won",
    "老客户": "stage-vip",
    "暂缓": "stage-hold"
  };

  function htmlToPlainText(html) {
    const raw = String(html || "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(div|p|li)>/gi, "\n");
    const doc = new DOMParser().parseFromString(raw, "text/html");
    return (doc.body.textContent || "").replace(/\r\n/g, "\n").replace(/\n{2,}/g, "\n").trim();
  }

  function plainTextToFieldHtml(text) {
    return escapeHtml(String(text || "").trim()).replace(/\r?\n/g, "<br>");
  }

  function formatDateTimeMinute(ts) {
    const d = ts ? new Date(ts) : new Date();
    if (isNaN(d.getTime())) return "";
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    return `${y}-${m}-${day} ${hh}:${mm}`;
  }

  function normalizeCustomer(raw = {}) {
    const stage = CRM_STAGES.includes(raw.stage) ? raw.stage : "新询盘";
    const currency = (raw.currency === "CNY" || raw.currency === "USD") ? raw.currency : "";
    const followups = Array.isArray(raw.followups)
      ? raw.followups
          .filter(f => f && typeof f === "object" && String(f.text || "").trim())
          .map(f => ({
            id: String(f.id || genId("fu")),
            time: String(f.time || formatDateTimeMinute(Date.now())),
            text: String(f.text || "").trim()
          }))
      : [];
    return {
      id: String(raw.id || genId("cust")),
      name: String(raw.name || "").trim(),
      contact: String(raw.contact || "").trim(),
      country: String(raw.country || "").trim(),
      phone: String(raw.phone || "").trim(),
      email: String(raw.email || "").trim(),
      address: String(raw.address || "").trim(),
      forwarder: String(raw.forwarder || "").trim(),
      currency,
      stage,
      notes: String(raw.notes || "").trim(),
      followups,
      nextFollowAt: /^\d{4}-\d{2}-\d{2}$/.test(raw.nextFollowAt || "") ? raw.nextFollowAt : "",
      updatedAt: Number(raw.updatedAt) || Date.now()
    };
  }

  const DOC_PAY_STATUS_OPTIONS = [
    { value: "none", label: "未标记" },
    { value: "unpaid_deposit", label: "待付定金" },
    { value: "deposit_paid", label: "已付定金" },
    { value: "paid_full", label: "已结清" },
    { value: "shipped", label: "已发货" }
  ];
  const VALID_DOC_PAY_STATUSES = new Set(DOC_PAY_STATUS_OPTIONS.map(o => o.value));

  function normalizeDocRecord(raw = {}) {
    const validTypes = new Set(["PI", "QT", "CI", "PL"]);
    const docType = validTypes.has(raw.docType) ? raw.docType : "PI";
    const currency = raw.currency === "USD" ? "USD" : "CNY";
    const payStatus = VALID_DOC_PAY_STATUSES.has(raw.payStatus) ? raw.payStatus : "none";
    const paidAmount = (raw.paidAmount !== undefined && raw.paidAmount !== null && String(raw.paidAmount).trim() !== "")
      ? String(raw.paidAmount).trim()
      : "";
    return {
      id: String(raw.id || genId("doc")),
      customerId: String(raw.customerId || ""),
      customerName: String(raw.customerName || "").trim(),
      docType,
      docNo: String(raw.docNo || "").trim(),
      docDate: String(raw.docDate || "").trim(),
      currency,
      totalAmount: Number(raw.totalAmount) || 0,
      tradeTerm: String(raw.tradeTerm || "").trim(),
      itemCount: Number(raw.itemCount) || 0,
      itemSummary: String(raw.itemSummary || "").trim(),
      payStatus,
      paidAmount,
      snapshot: raw.snapshot && typeof raw.snapshot === "object" ? JSON.parse(JSON.stringify(raw.snapshot)) : createBlankState(true),
      savedAt: Number(raw.savedAt) || Date.now()
    };
  }

  function calcDocReceivableBalance(rec) {
    if (!rec || (rec.payStatus !== "unpaid_deposit" && rec.payStatus !== "deposit_paid")) return 0;
    const total = Number(rec.totalAmount) || 0;
    const paid = Math.max(0, parseFloat(String(rec.paidAmount || "").replace(/[^0-9.\-]/g, "")) || 0);
    return Math.max(0, Number((total - paid).toFixed(2)));
  }

  function formatCurrencyAmount(amount, currency) {
    const sym = getSymbol(currency);
    return `${sym}${Number(amount || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  function computeReceivablesSummary() {
    let count = 0;
    let cnyTotal = 0;
    let usdTotal = 0;
    const customerIds = new Set();
    const customerNames = new Set();
    docRecordsCache.forEach(rec => {
      const bal = calcDocReceivableBalance(rec);
      if (bal > 0) {
        count++;
        if (rec.currency === "USD") usdTotal += bal;
        else cnyTotal += bal;
        if (rec.customerId) customerIds.add(rec.customerId);
        if (rec.customerName) customerNames.add(rec.customerName.trim().toLowerCase());
      }
    });
    return {
      count,
      cnyTotal: Number(cnyTotal.toFixed(2)),
      usdTotal: Number(usdTotal.toFixed(2)),
      customerIds,
      customerNames
    };
  }

  function renderCrmReceivableBar() {
    const bar = document.getElementById("crmReceivableBar");
    const txtEl = document.getElementById("crmReceivableText");
    const tagEl = document.getElementById("crmReceivableTag");
    if (!bar || !txtEl || !tagEl) return;
    const { count, cnyTotal, usdTotal } = computeReceivablesSummary();
    if (count === 0) {
      txtEl.textContent = "当前无待收尾款";
      bar.classList.add("is-clear");
    } else {
      const parts = [];
      if (cnyTotal > 0) parts.push(formatCurrencyAmount(cnyTotal, "CNY"));
      if (usdTotal > 0) parts.push(formatCurrencyAmount(usdTotal, "USD"));
      txtEl.textContent = `待收尾款 (${count} 笔): ${parts.join(" · ")}`;
      bar.classList.remove("is-clear");
    }
    bar.classList.toggle("active", crmReceivableFilterOnly);
    tagEl.textContent = crmReceivableFilterOnly ? "✓ 仅看欠款中" : "筛选";
  }

  function getCustomerRecords(custId, custName = "") {
    const cleanName = String(custName || "").trim().toLowerCase();
    return docRecordsCache
      .filter(r => (custId && r.customerId === custId) || (!r.customerId && cleanName && r.customerName.toLowerCase() === cleanName))
      .sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
  }

  function updateCustomerCounts() {
    const cntEl = document.getElementById("customerTabCount");
    if (cntEl) cntEl.textContent = customersCache.length;
    if (currentView === "today") renderToday();
  }

  function filterCustomers(query, stageFilter, receivableOnly = false) {
    const q = String(query || "").trim().toLowerCase();
    return customersCache.filter(c => {
      if (stageFilter && stageFilter !== "__all__" && c.stage !== stageFilter) return false;
      if (receivableOnly) {
        const hasPending = getCustomerRecords(c.id, c.name).some(r => calcDocReceivableBalance(r) > 0);
        if (!hasPending) return false;
      }
      if (!q) return true;
      return (c.name || "").toLowerCase().includes(q)
        || (c.contact || "").toLowerCase().includes(q)
        || (c.country || "").toLowerCase().includes(q)
        || (c.phone || "").toLowerCase().includes(q)
        || (c.email || "").toLowerCase().includes(q)
        || (c.address || "").toLowerCase().includes(q);
    });
  }

  function renderCrmStageTabs() {
    const el = document.getElementById("crmStageTabs");
    if (!el) return;
    el.innerHTML = "";
    CRM_STAGE_PILLS.forEach(label => {
      const key = label === "全部" ? "__all__" : label;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `cat-pill ${crmStageFilter === key ? "active" : ""}`;
      btn.textContent = label;
      btn.addEventListener("click", () => {
        crmStageFilter = key;
        renderCrmStageTabs();
        renderCustomerSidebar();
      });
      el.appendChild(btn);
    });
  }

  function renderCustomerSidebar() {
    renderCrmReceivableBar();
    const listEl = document.getElementById("crmCustomerList");
    if (!listEl) return;
    const q = document.getElementById("crmSearch")?.value || "";
    const filtered = filterCustomers(q, crmStageFilter, crmReceivableFilterOnly);

    if (customersCache.length === 0) {
      listEl.innerHTML = `<div class="crm-empty-inline">暂无客户档案，点击上方「+ 新增客户」或在单据页点「存记录」自动建档</div>`;
      return;
    }
    if (filtered.length === 0) {
      listEl.innerHTML = `<div class="crm-empty-inline">${crmReceivableFilterOnly ? "暂无有待收尾款的匹配客户" : "没有匹配的客户"}</div>`;
      return;
    }

    listEl.innerHTML = "";
    filtered.forEach(c => {
      const isSelected = crmEditorMode === "edit" && editingCustomerId === c.id;
      const stageCls = CRM_STAGE_CLASS[c.stage] || "stage-new";
      const custRecs = getCustomerRecords(c.id, c.name);
      const recCount = custRecs.length;
      const pendingCny = custRecs.reduce((s, r) => r.currency !== "USD" ? s + calcDocReceivableBalance(r) : s, 0);
      const pendingUsd = custRecs.reduce((s, r) => r.currency === "USD" ? s + calcDocReceivableBalance(r) : s, 0);
      const pendingParts = [];
      if (pendingCny > 0) pendingParts.push(formatCurrencyAmount(pendingCny, "CNY"));
      if (pendingUsd > 0) pendingParts.push(formatCurrencyAmount(pendingUsd, "USD"));
      const metaParts = [c.country, c.contact, c.phone].filter(Boolean);
      const latestFu = Array.isArray(c.followups) && c.followups.length > 0 ? c.followups[0].time : formatDateTimeMinute(c.updatedAt);

      const card = document.createElement("div");
      card.className = `crm-list-item ${isSelected ? "active" : ""}`;
      card.innerHTML = `
        <div class="crm-item-top">
          <span class="crm-item-name">${escapeHtml(c.name)}</span>
          <span class="crm-stage-badge ${escapeHtml(stageCls)}">${escapeHtml(c.stage)}</span>
        </div>
        <div class="crm-item-meta">${escapeHtml(metaParts.join(" · ") || c.address || "暂无联系方式")}</div>
        <div class="crm-item-foot">
          <span class="crm-doc-pill">${recCount} 份单据${pendingParts.length > 0 ? ` · 欠 ${escapeHtml(pendingParts.join(" / "))}` : ""}</span>
          <span>${escapeHtml(latestFu || "")}</span>
        </div>
      `;
      card.addEventListener("click", () => openCustomerEdit(c));
      listEl.appendChild(card);
    });
  }

  function updateCrmEditorHeader(title, stage) {
    const titleEl = document.getElementById("crmEditorTitle");
    const badgeEl = document.getElementById("crmEditorStageBadge");
    if (titleEl) titleEl.textContent = title || "新建客户";
    if (badgeEl) {
      const s = CRM_STAGES.includes(stage) ? stage : "新询盘";
      badgeEl.textContent = s;
      badgeEl.className = `crm-stage-badge ${CRM_STAGE_CLASS[s] || "stage-new"}`;
    }
  }

  function setCrmPaneMode(mode) {
    crmEditorMode = mode;
    const emptyEl = document.getElementById("crmEmptyState");
    const editorEl = document.getElementById("crmEditorPane");
    if (mode === "empty") {
      if (emptyEl) emptyEl.style.display = "flex";
      if (editorEl) editorEl.classList.remove("show");
    } else {
      if (emptyEl) emptyEl.style.display = "none";
      if (editorEl) editorEl.classList.add("show");
    }
  }

  function openCustomerEmpty() {
    editingCustomerId = null;
    if (typeof hideCustomerAiDiagBox === "function") hideCustomerAiDiagBox();
    setCrmPaneMode("empty");
    renderCustomerSidebar();
  }

  function fillCustomerForm(cust) {
    document.getElementById("cName").value = cust.name || "";
    document.getElementById("cContact").value = cust.contact || "";
    document.getElementById("cCountry").value = cust.country || "";
    document.getElementById("cPhone").value = cust.phone || "";
    document.getElementById("cEmail").value = cust.email || "";
    document.getElementById("cStage").value = CRM_STAGES.includes(cust.stage) ? cust.stage : "新询盘";
    document.getElementById("cForwarder").value = cust.forwarder || "";
    document.getElementById("cNextFollow").value = cust.nextFollowAt || "";
    document.getElementById("cCurrency").value = (cust.currency === "CNY" || cust.currency === "USD") ? cust.currency : "";
    document.getElementById("cAddress").value = cust.address || "";
    document.getElementById("cNotes").value = cust.notes || "";
  }

  function openCustomerCreate() {
    editingCustomerId = null;
    if (typeof hideCustomerAiDiagBox === "function") hideCustomerAiDiagBox();
    const blank = normalizeCustomer({ id: "", name: "", stage: "新询盘" });
    fillCustomerForm(blank);
    updateCrmEditorHeader("新建客户", "新询盘");
    document.getElementById("crmBtnDeleteCustomer").style.display = "none";
    document.getElementById("crmFollowupInput").value = "";
    renderCustomerFollowups([]);
    renderCustomerDocRecords("", "");
    setCrmPaneMode("create");
    renderCustomerSidebar();
    setTimeout(() => document.getElementById("cName").focus(), 30);
  }

  function openCustomerEdit(cust) {
    if (!cust) {
      openCustomerEmpty();
      return;
    }
    if (editingCustomerId !== cust.id && typeof hideCustomerAiDiagBox === "function") {
      hideCustomerAiDiagBox();
    }
    editingCustomerId = cust.id;
    fillCustomerForm(cust);
    updateCrmEditorHeader(cust.name, cust.stage);
    document.getElementById("crmBtnDeleteCustomer").style.display = "";
    document.getElementById("crmFollowupInput").value = "";
    renderCustomerFollowups(cust.followups || []);
    renderCustomerDocRecords(cust.id, cust.name);
    setCrmPaneMode("edit");
    renderCustomerSidebar();
  }

  function renderCustomerWorkspace() {
    updateCustomerCounts();
    renderCrmStageTabs();
    renderCustomerSidebar();
    if (crmEditorMode === "create") {
      setCrmPaneMode("create");
      return;
    }
    const target = editingCustomerId ? customersCache.find(c => c.id === editingCustomerId) : customersCache[0];
    if (target) {
      openCustomerEdit(target);
    } else {
      openCustomerEmpty();
    }
  }

  function readCustomerFormValues(existingCust = null) {
    return normalizeCustomer({
      id: existingCust ? existingCust.id : genId("cust"),
      name: document.getElementById("cName").value,
      contact: document.getElementById("cContact").value,
      country: document.getElementById("cCountry").value,
      phone: document.getElementById("cPhone").value,
      email: document.getElementById("cEmail").value,
      stage: document.getElementById("cStage").value,
      forwarder: document.getElementById("cForwarder").value,
      nextFollowAt: document.getElementById("cNextFollow").value,
      currency: document.getElementById("cCurrency").value,
      address: document.getElementById("cAddress").value,
      notes: document.getElementById("cNotes").value,
      followups: existingCust ? existingCust.followups : [],
      updatedAt: Date.now()
    });
  }

  async function saveCustomerFromForm(silent = false) {
    const nameVal = document.getElementById("cName").value.trim();
    if (!nameVal) {
      showToast("请填写客户 / 公司名称");
      document.getElementById("cName").focus();
      return null;
    }
    const existing = editingCustomerId ? customersCache.find(c => c.id === editingCustomerId) : null;
    const dup = customersCache.find(c => c.id !== editingCustomerId && c.name.trim().toLowerCase() === nameVal.toLowerCase());
    if (dup) {
      showToast(`已存在同名客户「${dup.name}」，请区分名称或直接编辑该客户`);
      return null;
    }
    const obj = readCustomerFormValues(existing);
    if (!(await safeDbPut("customers", obj, "保存客户"))) return null;

    if (existing) {
      customersCache = customersCache.map(c => c.id === obj.id ? obj : c);
    } else {
      customersCache.unshift(obj);
    }
    customersCache.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    editingCustomerId = obj.id;
    updateCustomerCounts();
    openCustomerEdit(obj);
    if (!silent) showToast(`已保存客户「${obj.name}」`);
    return obj;
  }

  async function deleteCurrentCustomer() {
    if (!editingCustomerId) return;
    const target = customersCache.find(c => c.id === editingCustomerId);
    if (!target) return;
    const linkedDocs = getCustomerRecords(target.id, target.name);
    const tip = linkedDocs.length > 0
      ? `确定删除客户「${target.name}」吗？（其关联的 ${linkedDocs.length} 份历史单据记录也将一并删除）`
      : `确定删除客户「${target.name}」吗？`;
    if (!confirm(tip)) return;

    if (!(await safeDbDelete("customers", target.id, "删除客户"))) return;
    for (const rec of linkedDocs) {
      await safeDbDelete("docRecords", rec.id, "删除关联单据");
    }
    const linkedIds = new Set(linkedDocs.map(r => r.id));
    docRecordsCache = docRecordsCache.filter(r => !linkedIds.has(r.id));
    customersCache = customersCache.filter(c => c.id !== target.id);
    if (state.customerId === target.id) {
      state.customerId = "";
      saveState();
    }
    updateCustomerCounts();
    const next = customersCache[0] || null;
    if (next) openCustomerEdit(next);
    else openCustomerEmpty();
    showToast(`已删除客户「${target.name}」`);
  }

  function renderCustomerFollowups(followups) {
    const el = document.getElementById("crmFollowupList");
    if (!el) return;
    const list = Array.isArray(followups) ? followups : [];
    if (list.length === 0) {
      el.innerHTML = `<div class="crm-empty-inline">暂无跟进记录，在上方输入框写下本次沟通要点按 Enter 即可自动记录</div>`;
      return;
    }
    el.innerHTML = "";
    list.forEach(fu => {
      const item = document.createElement("div");
      item.className = "crm-tl-item";
      item.innerHTML = `
        <span class="crm-tl-dot"></span>
        <div class="crm-tl-head">
          <span class="crm-tl-time">${escapeHtml(fu.time || "")}</span>
          <button class="pbtn pbtn-xs pbtn-del" type="button">删</button>
        </div>
        <div class="crm-tl-text">${escapeHtml(fu.text || "")}</div>
      `;
      item.querySelector(".pbtn-del").addEventListener("click", () => deleteFollowup(fu.id));
      el.appendChild(item);
    });
  }

  async function addFollowupToCurrentCustomer() {
    const inp = document.getElementById("crmFollowupInput");
    const text = (inp.value || "").trim();
    if (!text) {
      showToast("请先输入跟进内容");
      inp.focus();
      return;
    }
    let target = editingCustomerId ? customersCache.find(c => c.id === editingCustomerId) : null;
    if (!target) {
      target = await saveCustomerFromForm(true);
      if (!target) return;
    }
    const entry = {
      id: genId("fu"),
      time: formatDateTimeMinute(Date.now()),
      text
    };
    const updated = {
      ...target,
      followups: [entry, ...(Array.isArray(target.followups) ? target.followups : [])],
      nextFollowAt: target.nextFollowAt > todayStr() ? target.nextFollowAt : "",
      updatedAt: Date.now()
    };
    if (!(await safeDbPut("customers", updated, "保存跟进记录"))) return;
    customersCache = customersCache
      .map(c => c.id === updated.id ? updated : c)
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    inp.value = "";
    document.getElementById("cNextFollow").value = updated.nextFollowAt;
    renderCustomerFollowups(updated.followups);
    renderCustomerSidebar();
    showToast("已添加并保存跟进记录");
  }

  async function deleteFollowup(fuId) {
    if (!editingCustomerId) return;
    const target = customersCache.find(c => c.id === editingCustomerId);
    if (!target) return;
    const updated = {
      ...target,
      followups: (target.followups || []).filter(f => f.id !== fuId),
      updatedAt: Date.now()
    };
    if (!(await safeDbPut("customers", updated, "删除跟进记录"))) return;
    customersCache = customersCache.map(c => c.id === updated.id ? updated : c);
    renderCustomerFollowups(updated.followups);
    renderCustomerSidebar();
    showToast("已删除该条跟进记录");
  }

  function renderDocBalanceBadge(badgeEl, rec) {
    if (!badgeEl || !rec) return;
    const status = rec.payStatus || "none";
    if (status === "unpaid_deposit" || status === "deposit_paid") {
      const bal = calcDocReceivableBalance(rec);
      if (bal > 0) {
        badgeEl.textContent = `待收尾款: ${formatCurrencyAmount(bal, rec.currency)}`;
        badgeEl.className = "crm-doc-balance has-balance";
        badgeEl.style.display = "";
      } else {
        badgeEl.textContent = `尾款已清 (${formatCurrencyAmount(0, rec.currency)})`;
        badgeEl.className = "crm-doc-balance settled";
        badgeEl.style.display = "";
      }
    } else if (status === "paid_full") {
      badgeEl.textContent = "已结清";
      badgeEl.className = "crm-doc-balance settled";
      badgeEl.style.display = "";
    } else {
      badgeEl.textContent = "";
      badgeEl.className = "crm-doc-balance";
      badgeEl.style.display = "none";
    }
  }

  function renderCustomerDocRecords(custId, custName) {
    const listEl = document.getElementById("crmDocList");
    const cntEl = document.getElementById("crmDocCount");
    const records = custId ? getCustomerRecords(custId, custName) : [];
    if (cntEl) cntEl.textContent = records.length;
    if (!listEl) return;

    if (records.length === 0) {
      listEl.innerHTML = `<div class="crm-empty-inline">暂无历史单据记录；使用该客户开单后点击单据页「存记录」即可归档至此</div>`;
      return;
    }

    listEl.innerHTML = "";
    records.forEach(rec => {
      const amountTxt = formatCurrencyAmount(rec.totalAmount || 0, rec.currency);
      const payStatus = VALID_DOC_PAY_STATUSES.has(rec.payStatus) ? rec.payStatus : "none";
      const canEditPaid = payStatus === "unpaid_deposit" || payStatus === "deposit_paid";
      const payOptsHtml = DOC_PAY_STATUS_OPTIONS.map(o =>
        `<option value="${escapeHtml(o.value)}" ${o.value === payStatus ? "selected" : ""}>${escapeHtml(o.label)}</option>`
      ).join("");

      const card = document.createElement("div");
      card.className = "crm-doc-card";
      card.innerHTML = `
        <div class="crm-doc-left">
          <span class="crm-doc-type type-${escapeHtml(rec.docType)}">${escapeHtml(rec.docType)}</span>
          <div class="crm-doc-main">
            <div class="crm-doc-title-row">
              <b>${escapeHtml(rec.docNo || "未编号单据")}</b>
              <span class="crm-doc-meta">${escapeHtml(rec.docDate || formatDateTimeMinute(rec.savedAt))}</span>
              ${rec.tradeTerm ? `<span class="cw-cat-badge">${escapeHtml(rec.tradeTerm)}</span>` : ""}
              <span class="crm-doc-amount">${escapeHtml(amountTxt)}</span>
            </div>
            <div class="crm-doc-summary">${escapeHtml(rec.itemSummary || `${rec.itemCount || 0} 项商品`)}</div>
            <div class="crm-doc-pay-row">
              <select class="crm-pay-select pay-${escapeHtml(payStatus)}" title="收款/发货状态">${payOptsHtml}</select>
              <input class="crm-paid-input" inputmode="decimal" placeholder="已收金额" value="${escapeHtml(rec.paidAmount || "")}" ${canEditPaid ? "" : "disabled"} title="输入已收定金/货款金额，自动计算待收尾款">
              <span class="crm-doc-balance" style="display:none;"></span>
            </div>
          </div>
        </div>
        <div class="crm-doc-actions">
          <button class="btn btn-primary btn-crm-load-doc" type="button">载入查看</button>
          <button class="btn btn-danger btn-crm-del-doc" type="button">删</button>
        </div>
      `;

      const paySelect = card.querySelector(".crm-pay-select");
      const paidInput = card.querySelector(".crm-paid-input");
      const balanceBadge = card.querySelector(".crm-doc-balance");
      renderDocBalanceBadge(balanceBadge, rec);

      paySelect.addEventListener("change", async e => {
        const nextStatus = VALID_DOC_PAY_STATUSES.has(e.target.value) ? e.target.value : "none";
        const updated = { ...rec, payStatus: nextStatus };
        if (nextStatus === "paid_full" && !String(updated.paidAmount || "").trim()) {
          updated.paidAmount = Number(updated.totalAmount || 0).toFixed(2);
        }
        if (!(await safeDbPut("docRecords", updated, "更新收款状态"))) {
          e.target.value = rec.payStatus || "none";
          return;
        }
        docRecordsCache = docRecordsCache.map(r => r.id === updated.id ? updated : r);
        renderCustomerDocRecords(custId, custName);
        renderCustomerSidebar();
      });

      const persistPaidAmount = async (rawVal, reRenderAll = false) => {
        const cleanVal = String(rawVal || "").trim();
        const targetRec = docRecordsCache.find(r => r.id === rec.id) || rec;
        const updated = { ...targetRec, paidAmount: cleanVal };
        docRecordsCache = docRecordsCache.map(r => r.id === updated.id ? updated : r);
        renderDocBalanceBadge(balanceBadge, updated);
        renderCrmReceivableBar();
        if (await safeDbPut("docRecords", updated, "更新已收金额")) {
          if (reRenderAll) {
            renderCustomerDocRecords(custId, custName);
            renderCustomerSidebar();
          }
        }
      };

      paidInput.addEventListener("input", e => {
        persistPaidAmount(e.target.value, false);
      });
      paidInput.addEventListener("change", e => {
        persistPaidAmount(e.target.value, true);
      });

      card.querySelector(".btn-crm-load-doc").addEventListener("click", () => loadDocRecordToSheet(rec.id));
      card.querySelector(".btn-crm-del-doc").addEventListener("click", () => deleteDocRecord(rec.id));
      listEl.appendChild(card);
    });
  }

  function loadDocRecordToSheet(recId) {
    const rec = docRecordsCache.find(r => r.id === recId);
    if (!rec || !rec.snapshot) {
      showToast("未找到该单据快照");
      return;
    }
    const snap = JSON.parse(JSON.stringify(rec.snapshot));
    state = {
      ...createBlankState(false),
      ...snap,
      customerId: rec.customerId || snap.customerId || "",
      fields: {
        ...createBlankState(false).fields,
        ...(snap.fields || {})
      },
      items: Array.isArray(snap.items) && snap.items.length > 0 ? snap.items : [createBlankItem()]
    };
    applyFieldsToDOM();
    renderItems();
    renderStamp();
    renderQr();
    saveState();
    switchView("sheet");
    showToast(`已载入 ${rec.docType} ${rec.docNo || ""} 到单据工作台`);
  }

  async function deleteDocRecord(recId) {
    const rec = docRecordsCache.find(r => r.id === recId);
    if (!rec) return;
    if (!confirm(`确定删除单据记录「${rec.docType} ${rec.docNo || "未编号"}」吗？`)) return;
    if (!(await safeDbDelete("docRecords", recId, "删除单据记录"))) return;
    docRecordsCache = docRecordsCache.filter(r => r.id !== recId);
    renderCustomerDocRecords(editingCustomerId, document.getElementById("cName").value);
    renderCustomerSidebar();
    showToast("已删除该单据记录");
  }

  function applyCustomerToSheet(cust, options = {}) {
    if (!cust) return;
    const { askClearItems = false } = options;
    const hasNonEmptyItems = state.items.some(it =>
      (it.model || "").trim() || (it.desc || "").trim() || (it.qty || "").trim() || (it.price || "").trim()
    );
    if (askClearItems && hasNonEmptyItems) {
      const clearOld = confirm("是否清空当前单据的旧商品明细，以该客户新建单据？\n点击「确定」清空旧商品；点击「取消」保留现有商品仅填入客户信息。");
      if (clearOld) {
        state = createBlankState(true);
      }
    }

    state.customerId = cust.id;
    state.fields.buyerName = plainTextToFieldHtml(cust.name);

    let addrText = (cust.address || "").trim();
    if (addrText && cust.country && !addrText.toLowerCase().includes(cust.country.trim().toLowerCase())) {
      addrText = `${addrText}, ${cust.country.trim()}`;
    } else if (!addrText && cust.country) {
      addrText = cust.country.trim();
    }
    state.fields.buyerAddr = plainTextToFieldHtml(addrText);

    const telText = (cust.phone || "").trim() || (cust.contact && cust.email ? `${cust.contact} / ${cust.email}` : (cust.contact || cust.email || ""));
    state.fields.buyerTel = plainTextToFieldHtml(telText);

    if (cust.forwarder && cust.forwarder.trim()) {
      state.deliveryPlace = cust.forwarder.trim();
      ensureDeliveryPlaceOption(state.deliveryPlace);
    }
    if (cust.currency === "CNY" || cust.currency === "USD") {
      state.currency = cust.currency;
    }

    applyFieldsToDOM();
    renderItems();
    saveState();
  }

  function openCustomerPickerModal() {
    const modal = document.getElementById("customerPickerModal");
    const searchEl = document.getElementById("custPickerSearch");
    if (!modal || !searchEl) return;
    searchEl.value = "";
    renderCustomerPickerList();
    modal.classList.add("open");
    setTimeout(() => searchEl.focus(), 30);
  }

  function closeCustomerPickerModal() {
    const modal = document.getElementById("customerPickerModal");
    if (modal) modal.classList.remove("open");
  }

  function renderCustomerPickerList() {
    const listEl = document.getElementById("custPickerList");
    if (!listEl) return;
    const q = document.getElementById("custPickerSearch")?.value || "";
    const filtered = filterCustomers(q, "__all__");
    if (customersCache.length === 0) {
      listEl.innerHTML = `<div class="crm-empty-inline">暂无已建档客户，可先点击左下角「去客户管理新建」，或在单据填写 Buyer 后直接点「存记录」自动建档</div>`;
      return;
    }
    if (filtered.length === 0) {
      listEl.innerHTML = `<div class="crm-empty-inline">没有找到匹配的客户</div>`;
      return;
    }
    listEl.innerHTML = "";
    filtered.forEach(c => {
      const stageCls = CRM_STAGE_CLASS[c.stage] || "stage-new";
      const recCount = getCustomerRecords(c.id, c.name).length;
      const subParts = [c.country, c.contact, c.phone, c.forwarder].filter(Boolean);
      const item = document.createElement("div");
      item.className = "crm-picker-item";
      item.innerHTML = `
        <div class="crm-picker-info">
          <div class="crm-picker-name">${escapeHtml(c.name)}</div>
          <div class="crm-picker-sub">${escapeHtml(subParts.join(" · ") || c.address || "点击填入 Buyer 信息")}</div>
        </div>
        <span class="crm-doc-pill">${recCount} 份</span>
        <span class="crm-stage-badge ${escapeHtml(stageCls)}">${escapeHtml(c.stage)}</span>
      `;
      item.addEventListener("click", () => {
        applyCustomerToSheet(c, { askClearItems: false });
        closeCustomerPickerModal();
        showToast(`已填入客户「${c.name}」信息`);
      });
      listEl.appendChild(item);
    });
  }

  function computeSheetTotalAmount() {
    let subtotal = 0;
    const activeItems = [];
    (state.items || []).forEach(it => {
      const qty = parseFloat(String(it.qty || "").replace(/[^0-9.\-]/g, "")) || 0;
      const p = parsePrice(it.price);
      const amt = (p.isFoc || p.isEmpty) ? 0 : qty * p.value;
      subtotal += amt;
      const hasContent = Boolean((it.model || "").trim() || (it.desc || "").trim() || (it.qty || "").trim() || (it.price || "").trim());
      if (hasContent) {
        activeItems.push(it);
      }
    });
    const freightVal = parseFloat(String(state.freight || "").replace(/[^0-9.\-]/g, "")) || 0;
    const grandTotal = Number((subtotal + freightVal).toFixed(2));
    const summaryParts = activeItems.slice(0, 3).map(it => {
      const m = (it.model || "").trim() || (it.desc || "").split(/\r?\n/)[0].trim().slice(0, 20) || "Item";
      const q = (it.qty || "").trim();
      const u = (it.unit || "PCS").trim();
      return q ? `${m} × ${q} ${u}` : m;
    });
    const itemSummary = activeItems.length > 3
      ? `${summaryParts.join("；")} 等 ${activeItems.length} 项`
      : summaryParts.join("；");
    return {
      grandTotal,
      itemCount: activeItems.length,
      itemSummary
    };
  }

  async function archiveCurrentDocToCustomer() {
    saveState();
    const buyerName = htmlToPlainText(state.fields.buyerName);
    const buyerAddr = htmlToPlainText(state.fields.buyerAddr);
    const buyerTel = htmlToPlainText(state.fields.buyerTel);

    let cust = state.customerId ? customersCache.find(c => c.id === state.customerId) : null;
    if (!cust && buyerName) {
      cust = customersCache.find(c => c.name.trim().toLowerCase() === buyerName.toLowerCase()) || null;
    }

    if (!cust) {
      if (!buyerName) {
        showToast("请先填写客户名称 (Buyer) 或点击「选客户」后再存记录");
        return;
      }
      cust = normalizeCustomer({
        id: genId("cust"),
        name: buyerName,
        address: buyerAddr,
        phone: buyerTel,
        forwarder: state.deliveryPlace || "",
        currency: state.currency || "",
        stage: "已报价",
        updatedAt: Date.now()
      });
      if (!(await safeDbPut("customers", cust, "自动建档客户"))) return;
      customersCache.unshift(cust);
    } else {
      cust = { ...cust, updatedAt: Date.now() };
      if (!(await safeDbPut("customers", cust, "更新客户时间"))) return;
      customersCache = customersCache.map(c => c.id === cust.id ? cust : c);
    }

    state.customerId = cust.id;
    saveState();

    const { grandTotal, itemCount, itemSummary } = computeSheetTotalAmount();
    const docNo = htmlToPlainText(state.fields.piNo);
    const docDate = htmlToPlainText(state.fields.piDate) || todayStr();
    const tradeTerm = (document.getElementById("tradeTermDisplay")?.textContent || "").trim();

    const record = normalizeDocRecord({
      id: genId("doc"),
      customerId: cust.id,
      customerName: cust.name,
      docType: state.docType || "PI",
      docNo,
      docDate,
      currency: state.currency || "CNY",
      totalAmount: grandTotal,
      tradeTerm,
      itemCount,
      itemSummary,
      snapshot: JSON.parse(JSON.stringify(state)),
      savedAt: Date.now()
    });

    if (!(await safeDbPut("docRecords", record, "归档单据记录"))) return;
    docRecordsCache.unshift(record);
    customersCache.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    updateCustomerCounts();
    if (currentView === "customer") {
      renderCustomerWorkspace();
    }
    const targetCustId = cust.id;
    showToast(`已归档至客户「${cust.name}」的历史单据记录`, {
      label: "查看客户",
      onClick: () => {
        editingCustomerId = targetCustId;
        switchView("customer");
      }
    });
  }

  function initCustomerCrm() {
    document.getElementById("btnPickCustomer").addEventListener("click", openCustomerPickerModal);
    document.getElementById("btnArchiveDocRecord").addEventListener("click", archiveCurrentDocToCustomer);

    document.getElementById("btnCloseCustPicker").addEventListener("click", closeCustomerPickerModal);
    document.getElementById("btnCancelCustPicker").addEventListener("click", closeCustomerPickerModal);
    document.getElementById("customerPickerModal").addEventListener("click", e => {
      if (e.target.id === "customerPickerModal") closeCustomerPickerModal();
    });
    document.getElementById("custPickerSearch").addEventListener("input", renderCustomerPickerList);
    document.getElementById("btnPickerGoCrm").addEventListener("click", () => {
      closeCustomerPickerModal();
      switchView("customer");
      openCustomerCreate();
    });

    document.getElementById("crmSearch").addEventListener("input", renderCustomerSidebar);
    document.getElementById("crmBtnNewCustomer").addEventListener("click", openCustomerCreate);
    document.getElementById("crmEmptyNewBtn").addEventListener("click", openCustomerCreate);
    document.getElementById("crmBtnSaveCustomer").addEventListener("click", () => saveCustomerFromForm(false));
    document.getElementById("crmBtnDeleteCustomer").addEventListener("click", deleteCurrentCustomer);
    document.getElementById("cStage").addEventListener("change", e => {
      const title = document.getElementById("cName").value.trim() || (editingCustomerId ? "编辑客户" : "新建客户");
      updateCrmEditorHeader(title, e.target.value);
    });
    document.getElementById("crmBtnUseCustomer").addEventListener("click", async () => {
      let cust = editingCustomerId ? customersCache.find(c => c.id === editingCustomerId) : null;
      const formName = document.getElementById("cName").value.trim();
      if (!cust || formName) {
        const saved = await saveCustomerFromForm(true);
        if (!saved) return;
        cust = saved;
      }
      applyCustomerToSheet(cust, { askClearItems: true });
      switchView("sheet");
      showToast(`已切换至客户「${cust.name}」开单`);
    });
    document.getElementById("crmBtnAddFollowup").addEventListener("click", addFollowupToCurrentCustomer);
    document.getElementById("crmFollowupInput").addEventListener("keydown", e => {
      if (e.key === "Enter") {
        e.preventDefault();
        addFollowupToCurrentCustomer();
      }
    });

    const recBar = document.getElementById("crmReceivableBar");
    if (recBar) {
      const toggleReceivableFilter = () => {
        crmReceivableFilterOnly = !crmReceivableFilterOnly;
        renderCustomerSidebar();
      };
      recBar.addEventListener("click", toggleReceivableFilter);
      recBar.addEventListener("keydown", e => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          toggleReceivableFilter();
        }
      });
    }
    renderCrmReceivableBar();
  }

  /* ===== English Product Catalog PDF Export ===== */
  function getCatalogProductImg(prod) {
    if (prod && isSafeImageDataUrl(prod.img)) return prod.img;
    const fb = prod ? getCardFallbackMedia(prod) : null;
    return (fb && isValidThumbDataUrl(fb.thumb)) ? fb.thumb : "";
  }

  function getCatalogEnglishDesc(prod) {
    const rawDesc = String(prod && prod.desc ? prod.desc : "").trim();
    if (rawDesc) return rawDesc;
    const comps = Array.isArray(prod && prod.components) ? prod.components : [];
    return comps
      .filter(c => c && c.type === "included" && String(c.name || "").trim())
      .map(c => `${String(c.name).trim()} × 1`)
      .join("\n");
  }

  function formatCatalogUnitPrice(prod, currency) {
    const baseCny = parseFloat(prod && prod.price ? prod.price : "") || 0;
    if (baseCny <= 0) return "";
    const unit = (prod && prod.unit ? String(prod.unit).trim().toUpperCase() : "") || "SET";
    if (currency === "USD") {
      const usd = baseCny / getFxRate();
      return `$${usd.toFixed(2)} / ${unit}`;
    }
    return `¥${baseCny.toFixed(2)} / ${unit}`;
  }

  function renderCatalogExportList() {
    const listEl = document.getElementById("catExportProductList");
    const selCountEl = document.getElementById("catSelectedCount");
    const totalCountEl = document.getElementById("catTotalCount");
    if (!listEl) return;

    const prods = (productsCache || []).filter(p => p && !isFactoryRecord(p));
    const cur = document.getElementById("catCurrencySelect")?.value || "CNY";
    const showPrice = Boolean(document.getElementById("catShowPrice")?.checked);

    if (totalCountEl) totalCountEl.textContent = prods.length;
    if (prods.length === 0) {
      if (selCountEl) selCountEl.textContent = "0";
      listEl.innerHTML = `<div class="crm-empty-inline">产品库暂无产品，请先在「产品与素材库」新增产品或载入示例后再导出画册</div>`;
      return;
    }

    const updateSelectedCount = () => {
      if (selCountEl) {
        const cnt = prods.filter(p => catalogExportSelectedIds.has(p.id)).length;
        selCountEl.textContent = cnt;
      }
    };

    listEl.innerHTML = "";
    prods.forEach(p => {
      const checked = catalogExportSelectedIds.has(p.id);
      const imgUrl = getCatalogProductImg(p);
      const priceTxt = showPrice ? formatCatalogUnitPrice(p, cur) : "";
      const row = document.createElement("label");
      row.className = "cat-exp-item";
      row.innerHTML = `
        <input type="checkbox" ${checked ? "checked" : ""}>
        <div class="cat-exp-thumb">${imgUrl ? `<img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(p.model || "product")}">` : "无图"}</div>
        <div class="cat-exp-info">
          <span class="cat-exp-model">${escapeHtml(p.model || "未命名型号")}</span>
          ${p.category ? `<span class="cw-cat-badge">${escapeHtml(p.category)}</span>` : ""}
          ${priceTxt ? `<span class="cat-exp-price">${escapeHtml(priceTxt)}</span>` : ""}
        </div>
      `;
      const cb = row.querySelector('input[type="checkbox"]');
      cb.addEventListener("change", () => {
        if (cb.checked) catalogExportSelectedIds.add(p.id);
        else catalogExportSelectedIds.delete(p.id);
        updateSelectedCount();
      });
      listEl.appendChild(row);
    });
    updateSelectedCount();
  }

  function openCatalogExportModal() {
    const prods = (productsCache || []).filter(p => p && !isFactoryRecord(p));
    catalogExportSelectedIds = new Set(prods.map(p => p.id));
    renderCatalogExportList();
    document.getElementById("catalogExportModal").classList.add("open");
  }

  function closeCatalogExportModal() {
    document.getElementById("catalogExportModal").classList.remove("open");
  }

  function renderCatalogPrintArea() {
    const area = document.getElementById("catalogPrintArea");
    if (!area) return [];
    const title = (document.getElementById("catTitleInput")?.value || "").trim() || "PRODUCT CATALOG";
    const subtitle = (document.getElementById("catSubtitleInput")?.value || "").trim() || getCompany().name;
    const showPrice = Boolean(document.getElementById("catShowPrice")?.checked);
    const currency = document.getElementById("catCurrencySelect")?.value === "USD" ? "USD" : "CNY";
    const prods = (productsCache || []).filter(p => p && !isFactoryRecord(p) && catalogExportSelectedIds.has(p.id));

    const cardsHtml = prods.map(p => {
      const imgUrl = getCatalogProductImg(p);
      const engDesc = getCatalogEnglishDesc(p);
      const priceTxt = showPrice ? formatCatalogUnitPrice(p, currency) : "";
      const ppcNum = parseFloat(String(p.pcsPerCtn || "").replace(/[^0-9.\-]/g, "")) || 0;
      const unit = (p.unit || "SET").trim().toUpperCase() || "SET";
      const packTxt = ppcNum > 0 ? `1 CTN = ${formatCtnsNum(ppcNum)} ${unit}` : "";

      return `
        <article class="cat-print-card">
          <div class="cat-print-img-wrap">
            ${imgUrl ? `<img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(p.model || "Product")}">` : `<span class="cat-print-no-img">PRODUCT IMAGE</span>`}
          </div>
          <div class="cat-print-card-top">
            <span class="cat-print-art">Art No.: ${escapeHtml(p.model || "-")}</span>
            ${priceTxt ? `<span class="cat-print-price">${escapeHtml(priceTxt)}</span>` : ""}
          </div>
          ${engDesc ? `<div class="cat-print-desc">${escapeHtml(engDesc)}</div>` : ""}
          ${packTxt ? `<div class="cat-print-pack">${escapeHtml(packTxt)}</div>` : ""}
        </article>
      `;
    }).join("");

    area.innerHTML = `
      <header class="cat-print-header">
        <div class="cat-print-brand">
          <div class="logo-box" aria-hidden="true">
            ${document.querySelector(".header .logo-box").innerHTML}
          </div>
          <div>
            <div class="cat-print-company">${escapeHtml(getCompany().name)}</div>
            <div class="cat-print-meta">
              ${companyFields(getCompany()).sellerMeta}
            </div>
          </div>
        </div>
        <div class="cat-print-title-box">
          <div class="cat-print-title">${escapeHtml(title)}</div>
          <div class="cat-print-subtitle">${escapeHtml(subtitle)}</div>
          <div class="cat-print-date">Date: ${escapeHtml(todayStr())}</div>
        </div>
      </header>
      <div class="cat-print-grid">${cardsHtml}</div>
    `;
    return prods;
  }

  function triggerCatalogPdfPrint() {
    const prods = renderCatalogPrintArea();
    if (prods.length === 0) {
      showToast("请至少勾选 1 个产品后再导出画册 PDF");
      return;
    }
    closeCatalogExportModal();
    if (catalogPrintRestoreTitle === null) {
      catalogPrintRestoreTitle = document.title;
    }
    const titlePart = sanitizeFilenamePart(document.getElementById("catTitleInput")?.value || "Product_Catalog") || "Product_Catalog";
    document.title = `${titlePart}_${todayStr()}`;
    document.body.classList.add("print-catalog-mode");
    if (catalogPrintFallbackTimer) clearTimeout(catalogPrintFallbackTimer);
    catalogPrintFallbackTimer = setTimeout(() => {
      exitCatalogPrintMode();
    }, 3000);
    window.print();
  }

  function initCatalogExport() {
    const openBtn = document.getElementById("btnOpenCatalogExport");
    const modal = document.getElementById("catalogExportModal");
    if (!openBtn || !modal) return;
    openBtn.addEventListener("click", openCatalogExportModal);
    document.getElementById("btnCloseCatalogExport").addEventListener("click", closeCatalogExportModal);
    document.getElementById("btnCancelCatalogExport").addEventListener("click", closeCatalogExportModal);
    modal.addEventListener("click", e => {
      if (e.target.id === "catalogExportModal") closeCatalogExportModal();
    });
    document.getElementById("catCurrencySelect").addEventListener("change", renderCatalogExportList);
    document.getElementById("catShowPrice").addEventListener("change", renderCatalogExportList);
    document.getElementById("catSelectAllBtn").addEventListener("click", () => {
      (productsCache || []).filter(p => p && !isFactoryRecord(p)).forEach(p => catalogExportSelectedIds.add(p.id));
      renderCatalogExportList();
    });
    document.getElementById("catDeselectAllBtn").addEventListener("click", () => {
      catalogExportSelectedIds.clear();
      renderCatalogExportList();
    });
    document.getElementById("btnPrintCatalogPdf").addEventListener("click", triggerCatalogPdfPrint);
  }

  /* ===== Shipping Mark Generator ===== */
  function buildShippingMarkTextFromSheet() {
    const buyerName = htmlToPlainText(state.fields.buyerName) || "BUYER / CONSIGNEE";
    const orderNo = htmlToPlainText(state.fields.piNo) || "N/A";
    const dest = (state.deliveryPlace || "").trim() || htmlToPlainText(state.fields.buyerAddr) || "CHINA";

    const lines = [
      "SHIPPING MARK / 外箱麦头",
      "------------------------------",
      `CONSIGNEE: ${buyerName.toUpperCase()}`,
      `ORDER NO.: ${orderNo.toUpperCase()}`,
      `DESTINATION: ${dest.toUpperCase()}`
    ];

    const validItems = (state.items || []).filter(it =>
      (it.model || "").trim() || (it.desc || "").trim() || (it.qty || "").trim() || (it.pcsPerCtn || "").trim()
    );

    if (validItems.length === 0) {
      lines.push(
        "",
        "[ITEM 1] ART NO.: DEMO-SAMPLE",
        "QTY/CTN: 16 PCS",
        "CTN NO.: 1 - ___ (TOTAL ___ CTNS)",
        "MADE IN CHINA"
      );
      return lines.join("\n");
    }

    validItems.forEach((it, idx) => {
      const artNo = (it.model || "").trim() || (it.desc || "").split(/\r?\n/)[0].trim().slice(0, 30) || `ITEM-${idx + 1}`;
      const unit = (it.unit || "PCS").trim().toUpperCase() || "PCS";
      const ppc = parseFloat(String(it.pcsPerCtn || "").replace(/[^0-9.\-]/g, "")) || 0;
      const qty = parseFloat(String(it.qty || "").replace(/[^0-9.\-]/g, "")) || 0;
      const ctns = (ppc > 0 && qty > 0) ? (qty / ppc) : 0;
      const gw = parseFloat(String(it.gw || "").replace(/[^0-9.\-]/g, "")) || 0;
      const nw = parseFloat(String(it.nw || "").replace(/[^0-9.\-]/g, "")) || 0;

      lines.push("", `[ITEM ${idx + 1}] ART NO.: ${artNo.toUpperCase()}`);
      if (ppc > 0) {
        lines.push(`QTY/CTN: ${formatCtnsNum(ppc)} ${unit}`);
      } else if (qty > 0) {
        lines.push(`QTY: ${formatCtnsNum(qty)} ${unit}`);
      }
      if (ctns > 0) {
        const endCtn = Math.ceil(ctns);
        lines.push(`CTN NO.: 1 - ${endCtn} (TOTAL ${formatCtnsNum(ctns)} CTNS)`);
      } else {
        lines.push("CTN NO.: 1 - ___ (TOTAL ___ CTNS)");
      }
      if (gw > 0 && nw > 0) {
        lines.push(`G.W.: ${gw} KG / N.W.: ${nw} KG`);
      } else if (gw > 0) {
        lines.push(`G.W.: ${gw} KG`);
      } else if (nw > 0) {
        lines.push(`N.W.: ${nw} KG`);
      }
      lines.push("MADE IN CHINA");
    });

    return lines.join("\n");
  }

  function updateShippingMarkPreview() {
    const txt = document.getElementById("smText")?.value || "";
    const previewEl = document.getElementById("smPreviewCard");
    if (previewEl) previewEl.textContent = txt;
  }

  function renderShippingMarkCanvas() {
    const text = document.getElementById("smText")?.value || "";
    const width = 1080;
    const marginX = 56;
    const innerPadX = 36;
    const maxTextWidth = width - (marginX + innerPadX) * 2;
    const fontStr = '700 24px ui-monospace, "SFMono-Regular", Menlo, Monaco, Consolas, "PingFang SC", sans-serif';

    const measureCanvas = document.createElement("canvas");
    const mctx = measureCanvas.getContext("2d");
    mctx.font = fontStr;

    const wrappedLines = [];
    text.split(/\r?\n/).forEach(rawLine => {
      if (!rawLine) {
        wrappedLines.push("");
        return;
      }
      let current = "";
      for (const ch of rawLine) {
        const test = current + ch;
        if (mctx.measureText(test).width > maxTextWidth && current.length > 0) {
          wrappedLines.push(current);
          current = ch;
        } else {
          current = test;
        }
      }
      if (current) wrappedLines.push(current);
    });

    const lineHeight = 36;
    const topPad = 76;
    const bottomPad = 68;
    const height = Math.max(540, topPad + wrappedLines.length * lineHeight + bottomPad);

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = "#0F172A";
    ctx.lineWidth = 8;
    ctx.strokeRect(28, 28, width - 56, height - 56);

    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 2;
    ctx.strokeRect(42, 42, width - 84, height - 84);

    ctx.fillStyle = "#0F172A";
    ctx.font = fontStr;
    ctx.textBaseline = "top";
    wrappedLines.forEach((line, i) => {
      ctx.fillText(line, marginX + innerPadX, topPad + i * lineHeight);
    });

    return canvas;
  }

  function openShippingMarkModal() {
    saveState();
    const ta = document.getElementById("smText");
    if (ta) ta.value = buildShippingMarkTextFromSheet();
    updateShippingMarkPreview();
    document.getElementById("shippingMarkModal").classList.add("open");
  }

  function closeShippingMarkModal() {
    document.getElementById("shippingMarkModal").classList.remove("open");
  }

  function initShippingMark() {
    const openBtn = document.getElementById("btnOpenShippingMark");
    const modal = document.getElementById("shippingMarkModal");
    if (!openBtn || !modal) return;
    openBtn.addEventListener("click", openShippingMarkModal);
    document.getElementById("btnCloseShippingMark").addEventListener("click", closeShippingMarkModal);
    document.getElementById("btnCancelShippingMark").addEventListener("click", closeShippingMarkModal);
    modal.addEventListener("click", e => {
      if (e.target.id === "shippingMarkModal") closeShippingMarkModal();
    });
    document.getElementById("smText").addEventListener("input", updateShippingMarkPreview);
    document.getElementById("btnResetShippingMark").addEventListener("click", () => {
      document.getElementById("smText").value = buildShippingMarkTextFromSheet();
      updateShippingMarkPreview();
      showToast("已按当前单据内容重置麦头");
    });
    document.getElementById("btnCopyShippingMark").addEventListener("click", () => {
      const txt = document.getElementById("smText")?.value || "";
      copyTextWithFallback(txt, "已复制外箱麦头文本，可直接粘贴发微信给工厂");
    });
    document.getElementById("btnDownloadShippingMarkPng").addEventListener("click", () => {
      const txt = (document.getElementById("smText")?.value || "").trim();
      if (!txt) {
        showToast("麦头内容为空，请先填写后再导出 PNG");
        return;
      }
      const canvas = renderShippingMarkCanvas();
      const dataUrl = canvas.toDataURL("image/png");
      const orderNo = sanitizeFilenamePart(htmlToPlainText(state.fields.piNo) || todayStr());
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = `Shipping_Mark_${orderNo || todayStr()}.png`;
      a.click();
      showToast("已导出高清外箱麦头 PNG 图片");
    });
  }

  /* ===== DeepSeek / OpenAI Compatible AI Assistant ===== */
  const AI_CONFIG_KEY = "trade_ai_config_v1";
  const DEFAULT_AI_GLOSSARY = [
    "锂电池风扇 = Cordless Li-ion Fan",
    "摇头风扇 = Oscillating Fan",
    "固定款 = Fixed Head",
    "5节电池 = 5-Cell Li-ion Battery Pack",
    "10节电池 = 10-Cell Li-ion Battery Pack",
    "彩盒 = Color Gift Box",
    "充电器 = Charger",
    "遥控器 = Remote Control",
    "太阳能板 = Solar Panel",
    "免费赠品 = FOC (Free of Charge)",
    "货代仓 = Buyer's Designated Forwarder Warehouse"
  ].join("\n");

  const AI_PROVIDERS = {
    deepseek: {
      label: "DeepSeek 官方",
      baseUrl: "https://api.deepseek.com/chat/completions",
      model: "deepseek-chat"
    },
    dashscope: {
      label: "通义千问 DashScope",
      baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions",
      model: "qwen-turbo"
    },
    siliconflow: {
      label: "硅基流动 SiliconFlow",
      baseUrl: "https://api.siliconflow.cn/v1/chat/completions",
      model: "Qwen/Qwen2.5-7B-Instruct"
    },
    custom: {
      label: "自定义 OpenAI 兼容接口",
      baseUrl: "",
      model: ""
    }
  };

  function getDefaultAiConfig() {
    return {
      provider: "deepseek",
      baseUrl: AI_PROVIDERS.deepseek.baseUrl,
      apiKey: "",
      model: AI_PROVIDERS.deepseek.model,
      modelPro: "",
      glossary: DEFAULT_AI_GLOSSARY
    };
  }

  function getAiConfig() {
    const def = getDefaultAiConfig();
    try {
      const raw = localStorage.getItem(AI_CONFIG_KEY);
      if (!raw) return def;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return def;
      const provider = AI_PROVIDERS[parsed.provider] ? parsed.provider : def.provider;
      return {
        provider,
        baseUrl: typeof parsed.baseUrl === "string" && parsed.baseUrl.trim() ? parsed.baseUrl.trim() : (AI_PROVIDERS[provider].baseUrl || def.baseUrl),
        apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey.trim() : "",
        model: typeof parsed.model === "string" && parsed.model.trim() ? parsed.model.trim() : (AI_PROVIDERS[provider].model || def.model),
        modelPro: typeof parsed.modelPro === "string" ? parsed.modelPro.trim() : "",
        glossary: typeof parsed.glossary === "string" ? parsed.glossary : def.glossary
      };
    } catch (e) {
      return def;
    }
  }

  function saveAiConfig(cfg) {
    const next = {
      provider: AI_PROVIDERS[cfg.provider] ? cfg.provider : "deepseek",
      baseUrl: String(cfg.baseUrl || "").trim(),
      apiKey: String(cfg.apiKey || "").trim(),
      model: String(cfg.model || "").trim(),
      modelPro: String(cfg.modelPro || "").trim(),
      glossary: typeof cfg.glossary === "string" ? cfg.glossary : DEFAULT_AI_GLOSSARY
    };
    localStorage.setItem(AI_CONFIG_KEY, JSON.stringify(next));
    updateAiStatusBadge(next);
    return next;
  }

  function updateAiStatusBadge(cfg = getAiConfig()) {
    const badge = document.getElementById("aiConfigStatusBadge");
    if (!badge) return;
    if (cfg.apiKey && cfg.apiKey.trim()) {
      const providerLabel = (AI_PROVIDERS[cfg.provider] && AI_PROVIDERS[cfg.provider].label) || "自定义接口";
      badge.textContent = `已配置 · ${providerLabel}`;
      badge.classList.add("ready");
    } else {
      badge.textContent = "未配置 Key";
      badge.classList.remove("ready");
    }
  }

  function setBtnLoading(btn, isLoading, loadingText = "处理中...") {
    if (!btn) return;
    if (btn._loadingTimer) {
      clearInterval(btn._loadingTimer);
      btn._loadingTimer = null;
    }
    if (isLoading) {
      if (!btn.dataset.origText) btn.dataset.origText = btn.textContent;
      btn.disabled = true;
      btn.textContent = loadingText;
      const startTs = Date.now();
      btn._loadingTimer = setInterval(() => {
        if (!btn.disabled) {
          clearInterval(btn._loadingTimer);
          btn._loadingTimer = null;
          return;
        }
        const sec = Math.floor((Date.now() - startTs) / 1000);
        if (sec >= 1) btn.textContent = `${loadingText} (${sec}s)`;
      }, 1000);
    } else {
      btn.disabled = false;
      if (btn.dataset.origText) {
        btn.textContent = btn.dataset.origText;
        delete btn.dataset.origText;
      }
    }
  }

  async function copyTextWithFallback(text, successMsg = "已复制到剪贴板") {
    const str = String(text || "");
    if (!str.trim()) {
      showToast("暂无可复制的内容");
      return false;
    }
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      try {
        await navigator.clipboard.writeText(str);
        showToast(successMsg);
        return true;
      } catch (e) {}
    }
    try {
      const ta = document.createElement("textarea");
      ta.value = str;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      if (ok) {
        showToast(successMsg);
        return true;
      }
    } catch (e) {}
    showToast("当前环境不支持自动复制，请手动全选复制");
    return false;
  }

  function formatAiHttpError(status, detailMsg = "") {
    const suffix = detailMsg ? `：${detailMsg}` : "";
    if (status === 401) return `401 API Key 无效或已过期，请核对 Key${suffix}`;
    if (status === 402) return `402 账户余额不足，请检查接口额度或充值${suffix}`;
    if (status === 403) return `403 无权访问该接口或模型${suffix}`;
    if (status === 404) return `404 接口地址或模型名称不存在${suffix}`;
    if (status === 429) return `429 请求过于频繁或触发限流，请稍后再试${suffix}`;
    if (status >= 500) return `${status} AI 服务商服务器繁忙，请稍后重试${suffix}`;
    return `接口返回错误 (${status})${suffix}`;
  }

  function normalizeChatUrl(rawUrl) {
    const clean = String(rawUrl || "").trim().replace(/\/+$/, "");
    if (!clean) return "";
    if (/\/chat\/completions$/i.test(clean) || /\/completions$/i.test(clean)) return clean;
    if (/\/v\d+$/i.test(clean) || /\/compatible-mode\/v\d+$/i.test(clean)) return `${clean}/chat/completions`;
    if (/^https?:\/\/api\.deepseek\.com$/i.test(clean)) return `${clean}/chat/completions`;
    if (/^https?:\/\/[^/]+$/i.test(clean)) return `${clean}/v1/chat/completions`;
    return `${clean}/chat/completions`;
  }

  async function callAiChat(systemPrompt, userPrompt, options = {}) {
    const {
      timeoutMs = undefined,
      configOverride = null,
      temperature = 0.3,
      maxTokens = undefined,
      appendGlossary = true,
      tier = "fast"
    } = options;
    const minTimeout = tier === "pro" ? 90000 : 60000;
    const effectiveTimeout = configOverride
      ? (timeoutMs || 30000)
      : Math.max(minTimeout, typeof timeoutMs === "number" ? timeoutMs : 0);
    const cfg = configOverride || getAiConfig();
    const apiKey = String(cfg.apiKey || "").trim();
    const baseUrl = normalizeChatUrl(cfg.baseUrl);
    const fastModel = String(cfg.model || "").trim();
    const proModel = String(cfg.modelPro || "").trim();
    const model = (tier === "pro" && proModel) ? proModel : fastModel;

    if (!apiKey) {
      const err = new Error("请先在「DeepSeek 设置与术语表」填写 API Key");
      err.code = "NO_API_KEY";
      if (!configOverride) {
        showToast(err.message, {
          label: "去设置",
          onClick: () => {
            openAiModal("settings");
            setTimeout(() => document.getElementById("aiApiKeyInput")?.focus(), 40);
          }
        });
      }
      throw err;
    }
    if (!baseUrl) {
      throw new Error("API 接口地址不能为空");
    }
    if (!model) {
      throw new Error("模型名称不能为空");
    }

    const glossaryText = String(cfg.glossary || "").trim();
    const fullSystem = (appendGlossary && glossaryText)
      ? `${systemPrompt}\n\n[专属外贸术语表（翻译与英文表达请优先遵循以下标准对应）]\n${glossaryText}`
      : systemPrompt;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), effectiveTimeout);
    const startedAt = performance.now();

    try {
      const payload = {
        model,
        messages: [
          { role: "system", content: fullSystem },
          { role: "user", content: userPrompt }
        ],
        temperature
      };
      if (typeof maxTokens === "number" && maxTokens > 0) {
        payload.max_tokens = maxTokens;
      }

      const res = await fetch(baseUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${apiKey}`
        },
        body: JSON.stringify(payload),
        signal: controller.signal
      });

      const rawText = await res.text();
      let data = null;
      try { data = rawText ? JSON.parse(rawText) : null; } catch (e) {}

      if (!res.ok) {
        const detail = (data && data.error && data.error.message) || (data && data.message) || (rawText ? rawText.slice(0, 140) : "");
        throw new Error(formatAiHttpError(res.status, detail));
      }

      const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
      if (typeof content !== "string" || !content.trim()) {
        throw new Error("AI 接口返回内容为空，请检查模型配置或稍后重试");
      }

      return {
        content: content.trim(),
        elapsedMs: Math.round(performance.now() - startedAt)
      };
    } catch (err) {
      if (err && err.name === "AbortError") {
        throw new Error(`请求超时（模型 ${model} 超过 ${Math.round(effectiveTimeout / 1000)} 秒未响应）。建议：快速模型改用非思考模型（如 deepseek-chat / deepseek-flash），或检查网络/中转站速度`);
      }
      if (err instanceof TypeError || (err && /Failed to fetch|NetworkError/i.test(err.message || ""))) {
        throw new Error("网络请求失败：请检查网络连接、代理设置或接口地址是否支持浏览器访问");
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  function translateCompEnToCnOffline(inputText) {
    const raw = String(inputText || "").trim();
    if (!raw) return "";
    let text = raw;

    // Normalize numeric unit patterns first
    text = text.replace(/(\d+(?:\.\d+)?)\s*"/g, "$1寸");
    text = text.replace(/(\d+(?:\.\d+)?)\s*-?\s*inch(?:es)?\b/gi, "$1寸");
    text = text.replace(/\b(\d+)\s*-?\s*cells?\b/gi, "$1节");
    text = text.replace(/(\d+(?:\.\d+)?)\s*mah\b/gi, "$1毫安");

    const phraseRules = [
      [/\bbuyer'?s\s+designated\s+forwarder\s+warehouse\b/gi, "货代仓"],
      [/\bfree\s+of\s+charge\b/gi, "免费赠品"],
      [/\bcolor\s+gift\s+box\b/gi, "彩盒"],
      [/\bcolor\s+box\b/gi, "彩盒"],
      [/\bgift\s+box\b/gi, "礼盒"],
      [/\bbattery\s+pack\b/gi, "电池组"],
      [/\bli-ion\s+battery\b/gi, "锂电池"],
      [/\blithium\s+battery\b/gi, "锂电池"],
      [/\bremote\s+control\b/gi, "遥控器"],
      [/\bsolar\s+panel\b/gi, "太阳能板"],
      [/\bpower\s+adapter\b/gi, "电源适配器"],
      [/\busb\s+cable\b/gi, "USB充电线"],
      [/\bcharging\s+cable\b/gi, "充电线"],
      [/\bfixed\s+head\b/gi, "固定款"],
      [/\btable\s+fan\b/gi, "台扇"],
      [/\bstand\s+fan\b/gi, "落地扇"],
      [/\bfloor\s+fan\b/gi, "落地扇"],
      [/\bwall\s+fan\b/gi, "壁扇"],
      [/\bclip\s+fan\b/gi, "夹扇"],
      [/\bspare\s+parts\b/gi, "配件"],
      [/\bcordless\b/gi, "无线"],
      [/\boscillating\b/gi, "摇头"],
      [/\brotating\b/gi, "摇头"],
      [/\bfixed\b/gi, "固定款"],
      [/\brechargeable\b/gi, "充电式"],
      [/\bbrushless\b/gi, "无刷"],
      [/\bli-ion\b/gi, "锂电"],
      [/\blithium\b/gi, "锂电"],
      [/\bbattery\b/gi, "电池"],
      [/\bcharger\b/gi, "充电器"],
      [/\badapter\b/gi, "适配器"],
      [/\bfan\b/gi, "风扇"],
      [/\bbulb\b/gi, "灯泡"],
      [/\blight\b/gi, "灯"],
      [/\blamp\b/gi, "灯"],
      [/\busb\b/gi, "USB"],
      [/\bled\b/gi, "LED"],
      [/\bfoc\b/gi, "免费"],
      [/\bmotor\b/gi, "电机"],
      [/\bblade\b/gi, "扇叶"],
      [/\bcable\b/gi, "线材"],
      [/\bplug\b/gi, "插头"],
      [/\bmanual\b/gi, "说明书"],
      [/\bcarton\b/gi, "外箱"],
      [/\bbox\b/gi, "盒"]
    ];

    for (const [pattern, zh] of phraseRules) {
      text = text.replace(pattern, zh);
    }

    text = text.replace(/\s+/g, " ").trim();
    // Join adjacent CJK words and numeric-CJK units cleanly without awkward spaces
    text = text.replace(/([\u4e00-\u9fff])\s+([\u4e00-\u9fff])/g, "$1$2");
    text = text.replace(/(\d+寸)\s+([\u4e00-\u9fff])/g, "$1$2");
    text = text.replace(/(\d+节)\s+([\u4e00-\u9fff])/g, "$1$2");
    return text;
  }

  function parseBatchListResponse(rawText, expectedCount) {
    const cleaned = String(rawText || "").trim()
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();

    try {
      const jsonMatch = cleaned.match(/\[[\s\S]*\]/);
      if (jsonMatch) {
        const arr = JSON.parse(jsonMatch[0]);
        if (Array.isArray(arr)) {
          return arr.map(v => String(v == null ? "" : v).trim());
        }
      }
    } catch (e) {}

    const lines = cleaned.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const mapped = new Array(expectedCount).fill("");
    let seqIdx = 0;
    for (const line of lines) {
      const m = line.match(/^(?:\[)?(\d+)(?:\])?[\.\:：\)\-、]\s*(.+)$/);
      if (m) {
        const idx = parseInt(m[1], 10) - 1;
        if (idx >= 0 && idx < expectedCount) {
          mapped[idx] = m[2].trim();
          continue;
        }
      }
      if (seqIdx < expectedCount) {
        mapped[seqIdx++] = line;
      }
    }
    return mapped;
  }

  function getDocFieldText(fieldName) {
    const el = document.querySelector(`[data-field="${fieldName}"]`);
    return el ? el.textContent.replace(/\s+/g, " ").trim() : "";
  }

  function collectDocumentContext() {
    const docType = state.docType || "PI";
    const dt = DOC_TYPES[docType] || DOC_TYPES.PI;
    const docNo = (document.getElementById("piNoSpan")?.textContent || "").trim();
    const docDate = getDocFieldText("piDate");
    const buyerName = getDocFieldText("buyerName");
    const buyerAddr = getDocFieldText("buyerAddr");
    const buyerTel = getDocFieldText("buyerTel");
    const currency = state.currency || "CNY";
    const incoterm = state.incoterm || "DAP";
    const deliveryPlace = (state.deliveryPlace || "").trim();
    const tradeTermDisplay = (document.getElementById("tradeTermDisplay")?.textContent || "").trim();
    const grandTotal = (document.getElementById("grandTotal")?.textContent || "").trim();
    const balanceDue = (document.getElementById("balanceDue")?.textContent || "").trim();
    const freight = String(state.freight || "").trim();
    const deposit = String(state.deposit || "").trim();
    const freightLabel = getDocFieldText("freightLabel");
    const depositLabel = getDocFieldText("depositLabel");
    const termPayment = (document.getElementById("termPaymentSpan")?.textContent || "").trim();
    const termDelivery = (document.getElementById("termDeliverySpan")?.textContent || "").trim();
    const termLeadTime = getDocFieldText("termLeadTime");
    const termPacking = getDocFieldText("termPacking");
    const termValidity = state.validityDays === "none"
      ? "无固定有效期（长期/未启用）"
      : (document.getElementById("termValiditySpan")?.textContent || "").trim();
    const introClause = (document.getElementById("introClauseEl")?.textContent || "").trim();

    const activeItems = (Array.isArray(state.items) ? state.items : [])
      .filter(it => (it.model && it.model.trim()) || (it.desc && it.desc.trim()) || (it.qty && String(it.qty).trim()))
      .map((it, idx) => {
        const qtyNum = parseFloat(String(it.qty || "").replace(/[^0-9.\-]/g, "")) || 0;
        const p = parsePrice(it.price);
        const amt = (p.isFoc || p.isEmpty) ? (p.isFoc ? "FOC" : "") : formatMoney(qtyNum * p.value);
        return {
          index: idx + 1,
          model: (it.model || "").trim(),
          desc: (it.desc || "").trim(),
          pcsPerCtn: (it.pcsPerCtn || "").trim(),
          qty: (it.qty || "").toString().trim(),
          unit: (it.unit || "PCS").trim(),
          price: p.isFoc ? "FOC" : (it.price || "").toString().trim(),
          amount: amt
        };
      });

    return {
      docType,
      docTitle: dt.title,
      docNo,
      docDate,
      buyerName,
      buyerAddr,
      buyerTel,
      currency,
      incoterm,
      deliveryPlace,
      freightMode: state.freightMode || "included",
      tradeTermDisplay,
      grandTotal,
      deposit,
      balanceDue,
      freight,
      freightLabel,
      depositLabel,
      termPayment,
      termDelivery,
      termLeadTime,
      termPacking,
      termValidity,
      introClause,
      items: activeItems
    };
  }

  function renderAiDocSummaryPreview() {
    const box = document.getElementById("aiDocSummaryPreview");
    if (!box) return;
    const ctx = collectDocumentContext();
    const itemBrief = ctx.items.length > 0
      ? ctx.items.map(it => `${it.model || "未填型号"}(${it.qty || 0} ${it.unit})`).join("、")
      : "暂无有效商品行";
    const lines = [
      `单据类型：${ctx.docType} (${ctx.docTitle})   |   单号：${ctx.docNo || "未编号"}`,
      `客户名称：${ctx.buyerName || "未填写"}${ctx.buyerAddr ? " · " + ctx.buyerAddr : ""}`,
      `商品摘要（${ctx.items.length}项）：${itemBrief}`,
      `总金额：${ctx.grandTotal} (${ctx.currency})${parseFloat(ctx.deposit) > 0 ? `   |   尾款：${ctx.balanceDue}` : ""}   |   术语：${ctx.tradeTermDisplay}`,
      `付款：${ctx.termPayment || "未填写"}`,
      `有效期：${ctx.termValidity || "未填写"}`
    ];
    box.textContent = lines.join("\n");
  }

  function switchAiTab(tabName) {
    document.querySelectorAll("#aiModal .ai-tab-btn").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.aiTab === tabName);
    });
    document.querySelectorAll("#aiModal .ai-pane").forEach(pane => {
      pane.classList.toggle("active", pane.dataset.aiPane === tabName);
    });
    if (tabName === "reply") {
      renderAiDocSummaryPreview();
    } else if (tabName === "settings") {
      populateAiSettingsForm();
    }
  }

  function populateAiSettingsForm() {
    const cfg = getAiConfig();
    document.getElementById("aiProviderSelect").value = cfg.provider;
    document.getElementById("aiBaseUrlInput").value = cfg.baseUrl;
    document.getElementById("aiModelInput").value = cfg.model;
    document.getElementById("aiModelProInput").value = cfg.modelPro || "";
    document.getElementById("aiApiKeyInput").value = cfg.apiKey;
    document.getElementById("aiGlossaryInput").value = cfg.glossary;
    const statusEl = document.getElementById("aiTestStatus");
    if (statusEl) {
      statusEl.textContent = "";
      statusEl.className = "ai-test-status";
    }
  }

  function openAiModal(defaultTab = "reply") {
    updateAiStatusBadge();
    populateAiSettingsForm();
    renderAiDocSummaryPreview();
    switchAiTab(defaultTab);
    document.getElementById("aiModal").classList.add("open");
  }

  function closeAiModal() {
    document.getElementById("aiModal").classList.remove("open");
  }

  function parseReplyDualOutput(raw) {
    const txt = String(raw || "").trim();
    const enMatch = txt.match(/===ENGLISH===\s*([\s\S]*?)(?:===CHINESE===|$)/i);
    const cnMatch = txt.match(/===CHINESE===\s*([\s\S]*)$/i);
    if (enMatch && cnMatch) {
      return {
        english: enMatch[1].trim(),
        chinese: cnMatch[1].trim()
      };
    }
    try {
      const cleaned = txt.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
      const obj = JSON.parse(cleaned);
      if (obj && typeof obj.english === "string") {
        return {
          english: obj.english.trim(),
          chinese: String(obj.chinese || "").trim()
        };
      }
    } catch (e) {}
    return { english: txt, chinese: "（AI 未按分段格式返回，以上为完整输出）" };
  }

  let lastParsedAiOrder = null;

  function findCatalogProductByModel(modelStr) {
    const key = String(modelStr || "").trim().toLowerCase();
    if (!key) return null;
    return productsCache.find(p => (p.model || "").trim().toLowerCase() === key) || null;
  }

  function parseAiOrderJson(rawText) {
    const cleaned = String(rawText || "").trim()
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();
    let obj = null;
    try {
      obj = JSON.parse(cleaned);
    } catch (e) {
      const match = cleaned.match(/\{[\s\S]*\}/);
      if (match) {
        obj = JSON.parse(match[0]);
      }
    }
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
      throw new Error("未能从 AI 返回内容中解析出有效的 JSON 对象");
    }
    const rawItems = Array.isArray(obj.items) ? obj.items : [];
    const items = rawItems
      .filter(it => it && typeof it === "object")
      .map(it => ({
        model: String(it.model ?? "").trim(),
        desc: String(it.desc ?? "").trim(),
        qty: (it.qty === null || it.qty === undefined) ? "" : String(it.qty).trim(),
        unit: String(it.unit ?? "PCS").trim().toUpperCase() || "PCS",
        price: (it.price === null || it.price === undefined) ? "" : String(it.price).trim(),
        pcsPerCtn: (it.pcsPerCtn === null || it.pcsPerCtn === undefined) ? "" : String(it.pcsPerCtn).trim()
      }))
      .filter(it => it.model || it.desc || it.qty || it.price);

    return {
      buyerName: String(obj.buyerName ?? "").trim(),
      buyerAddress: String(obj.buyerAddress ?? "").trim(),
      buyerContact: String(obj.buyerContact ?? "").trim(),
      incoterm: String(obj.incoterm ?? "").trim().toUpperCase(),
      deliveryPlace: String(obj.deliveryPlace ?? "").trim(),
      currency: String(obj.currency ?? "").trim().toUpperCase(),
      items,
      summaryCn: String(obj.summaryCn ?? "").trim()
    };
  }

  function renderAiParsePreview(parsed) {
    const box = document.getElementById("aiParsePreview");
    const applyBtn = document.getElementById("btnAiApplyOrder");
    if (!box) return;
    if (!parsed) {
      box.innerHTML = `<div class="ai-parse-empty">粘贴聊天记录并点击「AI 智能解析」后，识别到的客户、条款与商品清单将显示在这里。</div>`;
      if (applyBtn) applyBtn.disabled = true;
      return;
    }

    const summaryHtml = parsed.summaryCn
      ? `<div class="ai-parse-summary">${escapeHtml(parsed.summaryCn)}</div>`
      : "";

    const metaVal = (v) => v
      ? escapeHtml(v)
      : `<span style="color:#94A3B8;">(未识别，保留原值)</span>`;

    const metaHtml = `
      <div class="ai-parse-meta-grid">
        <div class="ai-parse-meta-item"><b>客户名称：</b>${metaVal(parsed.buyerName)}</div>
        <div class="ai-parse-meta-item"><b>联系方式：</b>${metaVal(parsed.buyerContact)}</div>
        <div class="ai-parse-meta-item"><b>客户地址：</b>${metaVal(parsed.buyerAddress)}</div>
        <div class="ai-parse-meta-item"><b>贸易术语：</b>${metaVal(parsed.incoterm)}</div>
        <div class="ai-parse-meta-item"><b>交货地/港口：</b>${metaVal(parsed.deliveryPlace)}</div>
        <div class="ai-parse-meta-item"><b>币种：</b>${metaVal(parsed.currency)}</div>
      </div>
    `;

    let itemsHtml = `<div style="color:#64748B; font-size:11.5px;">未识别到明确的商品明细行。</div>`;
    if (parsed.items && parsed.items.length > 0) {
      const rowsHtml = parsed.items.map(it => {
        const matched = findCatalogProductByModel(it.model);
        const badge = matched
          ? `<span class="ai-parse-badge matched">匹配产品库</span>`
          : `<span class="ai-parse-badge unmatched">新建条目</span>`;
        const priceDisplay = it.price
          ? escapeHtml(it.price)
          : (lacksPrice(it, matched) ? `<span style="color:#DC2626;font-weight:700;">缺价格</span>` : `<span style="color:#047857;">库价 ${escapeHtml(String(matched.price))}</span>`);
        const ppcDisplay = it.pcsPerCtn
          ? escapeHtml(it.pcsPerCtn)
          : (matched && matched.pcsPerCtn ? `<span style="color:#047857;">库 ${escapeHtml(String(matched.pcsPerCtn))}</span>` : "-");
        return `
          <tr>
            <td><b>${escapeHtml(it.model || "-")}</b></td>
            <td>${escapeHtml(it.desc || (matched ? String(matched.desc || "").split(/\r?\n/)[0] : "") || "-")}</td>
            <td>${escapeHtml(it.qty || "-")} ${escapeHtml(it.unit || "PCS")}</td>
            <td>${priceDisplay}</td>
            <td>${ppcDisplay}</td>
            <td>${badge}</td>
          </tr>
        `;
      }).join("");
      itemsHtml = `
        <table class="ai-parse-table">
          <thead>
            <tr>
              <th>型号</th>
              <th>规格描述</th>
              <th>数量/单位</th>
              <th>单价</th>
              <th>装箱/件</th>
              <th>产品库</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      `;
    }

    box.innerHTML = summaryHtml + metaHtml + itemsHtml;
    if (applyBtn) applyBtn.disabled = false;
  }

  function applyParsedAiOrder(parsed) {
    if (!parsed) return false;
    const setFieldIfNonEmpty = (fieldKey, val) => {
      const trimmed = String(val || "").trim();
      if (!trimmed) return;
      const el = document.querySelector(`[data-field="${fieldKey}"]`);
      if (el) el.textContent = trimmed;
      state.fields[fieldKey] = trimmed;
    };
    setFieldIfNonEmpty("buyerName", parsed.buyerName);
    setFieldIfNonEmpty("buyerAddr", parsed.buyerAddress);
    setFieldIfNonEmpty("buyerTel", parsed.buyerContact);

    const incSel = document.getElementById("incotermSelect");
    const validIncoterms = new Set(Array.from(incSel.options).map(o => o.value));
    if (parsed.incoterm && validIncoterms.has(parsed.incoterm)) {
      state.incoterm = parsed.incoterm;
    }
    if (parsed.deliveryPlace) {
      state.deliveryPlace = parsed.deliveryPlace;
      ensureDeliveryPlaceOption(parsed.deliveryPlace);
    }
    if (parsed.currency === "CNY" || parsed.currency === "USD") {
      state.currency = parsed.currency;
    }
    syncTradeConfigUI();

    const mappedItems = (parsed.items || []).map(it => {
      const prod = findCatalogProductByModel(it.model);
      const prodCost = prod ? calcProdBaseCost(prod) : 0;
      const prodPriceNum = prod ? (parseFloat(prod.price) || 0) : 0;
      let descVal = it.desc || "";
      if (!descVal && prod) {
        const comps = Array.isArray(prod.components) ? prod.components : [];
        const incLines = comps
          .filter(c => c.type === "included" && (c.name || "").trim())
          .map(c => `${c.name.trim()} × 1`);
        descVal = [String(prod.desc || "").trim(), ...incLines].filter(Boolean).join("\n");
      }
      let priceVal = it.price || "";
      if (!priceVal && prodPriceNum > 0) {
        priceVal = prodPriceNum.toFixed(2);
      }
      return {
        model: it.model || (prod ? prod.model || "" : ""),
        desc: descVal,
        img: (prod && isSafeImageDataUrl(prod.img)) ? prod.img : "",
        pcsPerCtn: it.pcsPerCtn || (prod ? (prod.pcsPerCtn || "") : ""),
        qty: it.qty || "",
        unit: it.unit || (prod && prod.unit ? prod.unit.toUpperCase() : "PCS"),
        price: priceVal,
        cost: prodCost > 0 ? prodCost.toFixed(2) : "",
        gw: prod ? (prod.gw || "") : "",
        nw: prod ? (prod.nw || "") : "",
        cbm: prod ? (prod.cbm || "") : ""
      };
    });

    if (mappedItems.length > 0) {
      const hasOnlyBlankRow = state.items.length === 1
        && !state.items[0].model
        && !state.items[0].desc
        && !state.items[0].qty
        && !state.items[0].price;
      if (hasOnlyBlankRow) {
        state.items = mappedItems;
      } else {
        state.items.push(...mappedItems);
      }
    }

    renderItems();
    syncDocTitle();
    saveState();
    closeAiModal();
    switchView("sheet");
    showToast(`已将 AI 识别结果填入当前单据（${mappedItems.length} 项商品）`);
    return true;
  }

  let lastCustomerAiDiagText = "";
  let customerAiDiagReqSeq = 0;
  let bizAdvisorBusy = false;
  let hasBizResult = false;

  function hideCustomerAiDiagBox() {
    customerAiDiagReqSeq++;
    lastCustomerAiDiagText = "";
    const box = document.getElementById("crmAiDiagBox");
    const contentEl = document.getElementById("crmAiDiagContent");
    const saveBtn = document.getElementById("crmBtnSaveDiagFollowup");
    const badgeEl = document.getElementById("crmAiDiagBadge");
    if (box) box.classList.remove("show");
    if (contentEl) contentEl.textContent = "";
    if (saveBtn) saveBtn.disabled = true;
    if (badgeEl) badgeEl.textContent = "深度分析";
  }

  function extractDiagSummaryForFollowup(rawText) {
    const txt = String(rawText || "").trim();
    if (!txt) return "";
    const sec4Match = txt.match(/^\s*(?:#{1,4}\s*)?(?:\*{0,2})4[\.\、\)\s:：].*(?:英文|话术|English)/im);
    let core = sec4Match && typeof sec4Match.index === "number" && sec4Match.index > 0
      ? txt.slice(0, sec4Match.index).trim()
      : txt;
    if (!core) core = txt;
    if (core.length > 900) {
      core = core.slice(0, 900).trim() + "...";
    }
    return `【AI 成交诊断】\n${core}`;
  }

  function parseFlexibleDateMs(str, fallbackMs = Date.now()) {
    const raw = String(str || "").trim();
    if (!raw) return fallbackMs;
    const normalized = raw.includes(" ") && !raw.includes("T") ? raw.replace(" ", "T") : raw;
    const ms = Date.parse(normalized);
    return Number.isFinite(ms) ? ms : fallbackMs;
  }

  function getDocPayStatusLabel(statusVal) {
    const found = DOC_PAY_STATUS_OPTIONS.find(o => o.value === statusVal);
    return found ? found.label : "未标记";
  }

  function collectCustomerDiagnoseContext() {
    const savedCust = editingCustomerId ? customersCache.find(c => c.id === editingCustomerId) : null;
    const name = (document.getElementById("cName")?.value || "").trim() || (savedCust ? savedCust.name : "");
    const contact = (document.getElementById("cContact")?.value || "").trim() || (savedCust ? savedCust.contact : "");
    const country = (document.getElementById("cCountry")?.value || "").trim() || (savedCust ? savedCust.country : "");
    const stage = (document.getElementById("cStage")?.value || "").trim() || (savedCust ? savedCust.stage : "新询盘");
    const forwarder = (document.getElementById("cForwarder")?.value || "").trim() || (savedCust ? savedCust.forwarder : "");
    const currency = (document.getElementById("cCurrency")?.value || "").trim() || (savedCust ? savedCust.currency : "");
    const notes = (document.getElementById("cNotes")?.value || "").trim() || (savedCust ? savedCust.notes : "");

    const followups = savedCust && Array.isArray(savedCust.followups) ? savedCust.followups : [];
    const records = savedCust ? getCustomerRecords(savedCust.id, name) : [];

    const followupLines = followups.length > 0
      ? followups.map((f, i) => `${i + 1}. [${f.time || "时间未知"}] ${f.text}`).join("\n")
      : "（暂无历史跟进备注）";

    const docLines = records.length > 0
      ? records.map((r, i) => {
          const totalTxt = formatCurrencyAmount(r.totalAmount || 0, r.currency);
          const payLabel = getDocPayStatusLabel(r.payStatus);
          const bal = calcDocReceivableBalance(r);
          const balTxt = bal > 0 ? `，待收尾款:${formatCurrencyAmount(bal, r.currency)}` : "";
          const paidTxt = r.paidAmount ? `，已收:${formatCurrencyAmount(parseFloat(r.paidAmount) || 0, r.currency)}` : "";
          const snapItems = (r.snapshot && Array.isArray(r.snapshot.items) ? r.snapshot.items : [])
            .filter(it => (it.model || "").trim() || (it.desc || "").trim())
            .map(it => `${(it.model || "未填型号").trim()}(${it.qty || 0}${it.unit || "PCS"}@${it.price || "-"})`)
            .join("、");
          return `${i + 1}. 类型:${r.docType} | 单号:${r.docNo || "未编号"} | 日期:${r.docDate || formatDateTimeMinute(r.savedAt)} | 金额:${totalTxt} | 条款:${r.tradeTerm || "-"} | 收款状态:${payLabel}${paidTxt}${balTxt}${snapItems ? ` | 明细:${snapItems}` : (r.itemSummary ? ` | 摘要:${r.itemSummary}` : "")}`;
        }).join("\n")
      : "（暂无历史单据记录）";

    return {
      savedCust,
      name,
      userPrompt: [
        `[当前日期] ${todayStr()}`,
        `[客户基本档案]`,
        `- 公司/客户名称：${name || "未填"}`,
        `- 联系人：${contact || "未填"}`,
        `- 国家/地区：${country || "未填"}`,
        `- 跟进状态：${stage}`,
        `- 常用交货仓/货代：${forwarder || "未填"}`,
        `- 常用币种：${currency || "不限"}`,
        `- 长期备注：${notes || "无"}`,
        `\n[全部历史跟进备注（共 ${followups.length} 条，按时间倒序）]\n${followupLines}`,
        `\n[全部历史单据记录（共 ${records.length} 份）]\n${docLines}`
      ].join("\n")
    };
  }

  async function runCustomerAiDiagnose() {
    const ctx = collectCustomerDiagnoseContext();
    if (!ctx.savedCust && !ctx.name) {
      showToast("请先选择客户或填写客户名称后再进行 AI 诊断");
      return;
    }
    const btn = document.getElementById("crmBtnAiDiagnose");
    const box = document.getElementById("crmAiDiagBox");
    const badgeEl = document.getElementById("crmAiDiagBadge");
    const contentEl = document.getElementById("crmAiDiagContent");
    const saveBtn = document.getElementById("crmBtnSaveDiagFollowup");

    const reqSeq = ++customerAiDiagReqSeq;
    const targetCustIdAtStart = editingCustomerId;

    lastCustomerAiDiagText = "";
    if (box) box.classList.add("show");
    if (badgeEl) badgeEl.textContent = ctx.name || "当前客户";
    if (contentEl) contentEl.textContent = "正在汇总客户档案、历史跟进与历史单据，调用复杂模型深度诊断中...";
    if (saveBtn) saveBtn.disabled = true;

    const sysPrompt = [
      `你是一位经验丰富的外贸出口成交顾问（服务于${companyIntro()}）。`,
      "请根据客户基本档案、全部历史跟进时间轴和历史单据/收款情况，用简体中文输出务实、可落地的成交诊断。",
      "严格按照以下 4 个清晰小节输出（纯文本分段，不要使用 HTML 标签）：",
      "1. 成交意向评级（高 / 中 / 低）与一句话判断依据",
      "2. 当前核心卡点与客户偏好（常买型号/交货习惯/价格或交期关注点）",
      "3. 下一步行动建议（具体 1-2 步）",
      "4. 可直接发送的英文跟进话术（附中文大意）"
    ].join("\n");

    setBtnLoading(btn, true, "诊断中...");
    try {
      const res = await callAiChat(sysPrompt, ctx.userPrompt, { timeoutMs: 35000, temperature: 0.3, tier: "pro" });
      if (reqSeq !== customerAiDiagReqSeq || editingCustomerId !== targetCustIdAtStart) return;
      lastCustomerAiDiagText = res.content;
      if (contentEl) contentEl.textContent = res.content;
      if (saveBtn) saveBtn.disabled = false;
      showToast("AI 客户成交诊断完成");
    } catch (err) {
      if (reqSeq !== customerAiDiagReqSeq || editingCustomerId !== targetCustIdAtStart) return;
      if (contentEl) {
        contentEl.textContent = (err && err.code === "NO_API_KEY")
          ? "尚未配置 DeepSeek API Key，请点击提示中的「去设置」或右上角「AI 助手 → DeepSeek 设置与术语表」填写后再试。"
          : `诊断失败：${(err && err.message) || "未知错误"}`;
      }
      if (!err || err.code !== "NO_API_KEY") {
        showToast((err && err.message) || "AI 诊断失败");
      }
    } finally {
      setBtnLoading(btn, false);
    }
  }

  async function saveDiagToCustomerFollowup() {
    const raw = lastCustomerAiDiagText || (document.getElementById("crmAiDiagContent")?.textContent || "").trim();
    const summaryText = extractDiagSummaryForFollowup(raw);
    if (!summaryText) {
      showToast("暂无可保存的 AI 诊断内容");
      return;
    }
    let target = editingCustomerId ? customersCache.find(c => c.id === editingCustomerId) : null;
    if (!target) {
      target = await saveCustomerFromForm(true);
      if (!target) return;
    }
    const entry = {
      id: genId("fu"),
      time: formatDateTimeMinute(Date.now()),
      text: summaryText
    };
    const updated = {
      ...target,
      followups: [entry, ...(Array.isArray(target.followups) ? target.followups : [])],
      nextFollowAt: target.nextFollowAt > todayStr() ? target.nextFollowAt : "",
      updatedAt: Date.now()
    };
    if (!(await safeDbPut("customers", updated, "保存 AI 诊断跟进"))) return;
    customersCache = customersCache
      .map(c => c.id === updated.id ? updated : c)
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    renderCustomerFollowups(updated.followups);
    renderCustomerSidebar();
    showToast("已将 AI 诊断摘要存入客户跟进时间轴");
  }

  function collectDailyTodoContext() {
    const nowMs = Date.now();
    const today = todayStr();
    const receivables = [];
    const quotedOver3Days = [];
    const repeatCustomers = [];
    const otherActive = [];
    const matchedDocIds = new Set();

    (customersCache || []).forEach(c => {
      const custRecs = getCustomerRecords(c.id, c.name);
      custRecs.forEach(r => matchedDocIds.add(r.id));

      const latestFu = Array.isArray(c.followups) && c.followups.length > 0 ? c.followups[0] : null;
      const lastTouchMs = latestFu ? parseFlexibleDateMs(latestFu.time, c.updatedAt || nowMs) : (c.updatedAt || nowMs);
      const daysSinceTouch = Math.max(0, Math.floor((nowMs - lastTouchMs) / 86400000));

      const pendingDocs = custRecs.filter(r => calcDocReceivableBalance(r) > 0);
      pendingDocs.forEach(r => {
        receivables.push({
          customerName: c.name,
          stage: c.stage,
          docType: r.docType,
          docNo: r.docNo || "未编号",
          docDate: r.docDate || formatDateTimeMinute(r.savedAt),
          totalTxt: formatCurrencyAmount(r.totalAmount || 0, r.currency),
          paidTxt: r.paidAmount ? formatCurrencyAmount(parseFloat(r.paidAmount) || 0, r.currency) : formatCurrencyAmount(0, r.currency),
          balTxt: formatCurrencyAmount(calcDocReceivableBalance(r), r.currency),
          payLabel: getDocPayStatusLabel(r.payStatus)
        });
      });

      const latestDoc = custRecs[0] || null;
      const docBrief = latestDoc
        ? `最近单据:${latestDoc.docType} ${latestDoc.docNo || ""} (${latestDoc.docDate || formatDateTimeMinute(latestDoc.savedAt)}, ${formatCurrencyAmount(latestDoc.totalAmount || 0, latestDoc.currency)})`
        : "暂无单据";
      const fuBrief = latestFu ? `最近跟进[${latestFu.time}]: ${latestFu.text.slice(0, 60)}` : "无跟进备注";

      if ((c.stage === "已报价" || c.stage === "待付款") && daysSinceTouch > 3) {
        quotedOver3Days.push(`- ${c.name}（${c.country || "未知国家"}，状态:${c.stage}，距上次跟进 ${daysSinceTouch} 天）| ${docBrief} | ${fuBrief}`);
      } else if (c.stage === "已成交" || c.stage === "老客户") {
        repeatCustomers.push(`- ${c.name}（${c.country || "未知国家"}，状态:${c.stage}，距上次联系 ${daysSinceTouch} 天，历史单据 ${custRecs.length} 份）| ${docBrief}`);
      } else if (c.stage !== "暂缓") {
        otherActive.push(`- ${c.name}（状态:${c.stage}，距上次跟进 ${daysSinceTouch} 天）| ${docBrief} | ${fuBrief}`);
      }
    });

    // Include any unsettled records whose customer wasn't matched in customersCache
    (docRecordsCache || []).forEach(r => {
      if (matchedDocIds.has(r.id)) return;
      const bal = calcDocReceivableBalance(r);
      if (bal > 0) {
        receivables.push({
          customerName: r.customerName || "未建档客户",
          stage: "未关联客户档案",
          docType: r.docType,
          docNo: r.docNo || "未编号",
          docDate: r.docDate || formatDateTimeMinute(r.savedAt),
          totalTxt: formatCurrencyAmount(r.totalAmount || 0, r.currency),
          paidTxt: r.paidAmount ? formatCurrencyAmount(parseFloat(r.paidAmount) || 0, r.currency) : formatCurrencyAmount(0, r.currency),
          balTxt: formatCurrencyAmount(bal, r.currency),
          payLabel: getDocPayStatusLabel(r.payStatus)
        });
      }
    });

    const recSummary = computeReceivablesSummary();
    const recTotParts = [];
    if (recSummary.cnyTotal > 0) recTotParts.push(formatCurrencyAmount(recSummary.cnyTotal, "CNY"));
    if (recSummary.usdTotal > 0) recTotParts.push(formatCurrencyAmount(recSummary.usdTotal, "USD"));

    const receivableLines = receivables.length > 0
      ? receivables.map((x, i) => `${i + 1}. 客户:${x.customerName}(${x.stage}) | ${x.docType} ${x.docNo} (${x.docDate}) | 状态:${x.payLabel} | 总额:${x.totalTxt} | 已收:${x.paidTxt} | 待收尾款:${x.balTxt}`).join("\n")
      : "（当前无未结清待收尾款单据）";

    return {
      today,
      userPrompt: [
        `[今天日期] ${today}`,
        `[全库概览] 客户总数:${(customersCache || []).length} 位 | 归档单据总数:${(docRecordsCache || []).length} 份 | 待收尾款笔数:${recSummary.count} 笔${recTotParts.length > 0 ? `（合计 ${recTotParts.join(" + ")}）` : ""}`,
        `\n[未结清 PI / 单据与待收尾款明细]\n${receivableLines}`,
        `\n[已报价 / 待付款且超过 3 天未跟进客户（共 ${quotedOver3Days.length} 位）]\n${quotedOver3Days.length > 0 ? quotedOver3Days.join("\n") : "（无）"}`,
        `\n[已成交 / 老客户（共 ${repeatCustomers.length} 位）]\n${repeatCustomers.length > 0 ? repeatCustomers.join("\n") : "（无）"}`,
        `\n[其他跟进中客户（共 ${otherActive.length} 位）]\n${otherActive.length > 0 ? otherActive.slice(0, 30).join("\n") : "（无）"}`
      ].join("\n")
    };
  }

  async function runAiDailyTodo() {
    if (bizAdvisorBusy) return;
    const resultEl = document.getElementById("aiBizResult");
    const titleEl = document.getElementById("aiBizResultTitle");
    const todoBtn = document.getElementById("btnAiGenTodo");
    const prodBtn = document.getElementById("btnAiAnalyzeProducts");

    if ((!customersCache || customersCache.length === 0) && (!docRecordsCache || docRecordsCache.length === 0)) {
      const emptyMsg = "暂无客户或单据数据，先建客户或归档单据即可生成每日待办";
      hasBizResult = false;
      if (titleEl) titleEl.textContent = "今日外贸待办清单";
      if (resultEl) resultEl.textContent = emptyMsg;
      showToast(emptyMsg);
      return;
    }

    const ctx = collectDailyTodoContext();
    const sysPrompt = [
      `你是外贸老板的每日经营参谋（${companyIntro()}）。`,
      "请根据全库客户跟进情况、超期未跟进报价单和未结清尾款数据，为老板生成今天立刻可执行的「今日外贸待办清单」。",
      "必须严格按紧急程度分成以下 3 块输出（使用简体中文，纯文本清晰分点，点名具体客户、单号、尾款金额与未跟进天数，不要输出 HTML）：",
      "🔴 紧急催款 / 尾款跟进",
      "🟡 防丢单重点跟进",
      "🟢 老客复购与日常整理"
    ].join("\n");

    bizAdvisorBusy = true;
    hasBizResult = false;
    if (prodBtn) prodBtn.disabled = true;
    setBtnLoading(todoBtn, true, "生成中...");
    if (titleEl) titleEl.textContent = `今日外贸待办清单（${ctx.today} · 生成中...）`;
    if (resultEl) resultEl.textContent = "正在扫描全库客户跟进天数与待收尾款，生成今日待办清单中...";

    try {
      const res = await callAiChat(sysPrompt, ctx.userPrompt, { timeoutMs: 35000, temperature: 0.25, tier: "pro" });
      hasBizResult = true;
      if (titleEl) titleEl.textContent = `今日外贸待办清单（${ctx.today}）`;
      if (resultEl) resultEl.textContent = res.content;
      showToast("已生成今日外贸待办清单");
    } catch (err) {
      hasBizResult = false;
      if (titleEl) titleEl.textContent = "今日外贸待办清单";
      if (resultEl) {
        resultEl.textContent = (err && err.code === "NO_API_KEY")
          ? "尚未配置 DeepSeek API Key，请点击提示中的「去设置」或切换到「DeepSeek 设置与术语表」填写后再试。"
          : `生成失败：${(err && err.message) || "未知错误"}`;
      }
      if (!err || err.code !== "NO_API_KEY") {
        showToast((err && err.message) || "生成今日待办失败");
      }
    } finally {
      bizAdvisorBusy = false;
      setBtnLoading(todoBtn, false);
      if (prodBtn) prodBtn.disabled = false;
    }
  }

  function collectProductAnalysisContext(prods) {
    const docStatsByModel = new Map();
    (docRecordsCache || []).forEach(rec => {
      const items = (rec.snapshot && Array.isArray(rec.snapshot.items)) ? rec.snapshot.items : [];
      const isOrder = rec.docType !== "QT" || ["deposit_paid", "paid_full", "shipped"].includes(rec.payStatus);
      const seenInDoc = new Set();
      items.forEach(it => {
        const key = String(it.model || "").trim().toLowerCase();
        if (!key) return;
        const qty = parseFloat(String(it.qty || "").replace(/[^0-9.\-]/g, "")) || 0;
        if (!docStatsByModel.has(key)) {
          docStatsByModel.set(key, { docCount: 0, orderCount: 0, quoteCount: 0, totalQty: 0 });
        }
        const st = docStatsByModel.get(key);
        if (!seenInDoc.has(key)) {
          st.docCount++;
          if (isOrder) st.orderCount++;
          else st.quoteCount++;
          seenInDoc.add(key);
        }
        st.totalQty += qty;
      });
    });

    const listed = prods.slice(0, 100);
    const prodLines = listed.map((p, idx) => {
      const baseCost = calcProdBaseCost(p);
      const sellPrice = parseFloat(p.price) || 0;
      const profit = sellPrice - baseCost;
      const marginTxt = sellPrice > 0
        ? `${((profit / sellPrice) * 100).toFixed(1)}% (单件毛利 ${profit.toFixed(2)})`
        : "未设参考卖价";

      const comps = Array.isArray(p.components) ? p.components : [];
      const includedCnt = comps.filter(c => c.type === "included").length;
      const addons = comps.filter(c => c.type === "addon");
      const addonTxt = addons.length > 0
        ? addons.map(a => {
            const ac = parseFloat(a.cost) || 0;
            const as = parseFloat(a.sell) || 0;
            const am = as > 0 ? `${(((as - ac) / as) * 100).toFixed(0)}%` : "未定价";
            return `${a.cn || a.name || "选配"}(成本:${ac}, +卖价:${as}, 毛利率:${am})`;
          }).join("；")
        : "无选配";

      const key = String(p.model || "").trim().toLowerCase();
      const st = key ? docStatsByModel.get(key) : null;
      const docTxt = st
        ? `被报价/开单 ${st.docCount} 次(成交单 ${st.orderCount} 次/报价 ${st.quoteCount} 次), 累计数量 ${st.totalQty}`
        : "历史单据 0 次";

      const missing = [];
      if (!String(p.pcsPerCtn || "").trim() || !String(p.gw || "").trim() || !String(p.nw || "").trim() || !String(p.cbm || "").trim()) {
        const packMissing = [];
        if (!String(p.pcsPerCtn || "").trim()) packMissing.push("装箱数");
        if (!String(p.gw || "").trim()) packMissing.push("毛重");
        if (!String(p.nw || "").trim()) packMissing.push("净重");
        if (!String(p.cbm || "").trim()) packMissing.push("体积CBM");
        missing.push(`缺装箱参数(${packMissing.join("/")})`);
      }
      const hasImg = Boolean(isSafeImageDataUrl(p.img) || getCardFallbackMedia(p));
      const hasVideo = Array.isArray(p.media) && p.media.some(m => m && m.kind === "video");
      if (!hasImg) missing.push("缺主图");
      if (!hasVideo) missing.push("缺视频素材");

      return `${idx + 1}. 型号:${p.model || "未命名"} | 分类:${p.category || "未分类"} | 单位:${p.unit || "PCS"} | 标配成本:${baseCost.toFixed(2)} | 参考卖价:${sellPrice > 0 ? sellPrice.toFixed(2) : "未设"} | 毛利率:${marginTxt} | 标配项:${includedCnt} | 选配:[${addonTxt}] | 历史单据:${docTxt} | 资料完整度:${missing.length > 0 ? missing.join("、") : "齐全"}`;
    });

    return {
      totalCount: prods.length,
      userPrompt: [
        `[产品库概览] 共 ${prods.length} 款产品（列示 ${listed.length} 款），关联扫描历史单据 ${(docRecordsCache || []).length} 份`,
        `\n[产品成本、卖价、选配与历史成交明细]\n${prodLines.join("\n")}`
      ].join("\n")
    };
  }

  async function runAiProductAnalysis() {
    if (bizAdvisorBusy) return;
    const resultEl = document.getElementById("aiBizResult");
    const titleEl = document.getElementById("aiBizResultTitle");
    const todoBtn = document.getElementById("btnAiGenTodo");
    const prodBtn = document.getElementById("btnAiAnalyzeProducts");

    const prods = (productsCache || []).filter(p => p && !isFactoryRecord(p));
    if (prods.length === 0) {
      const emptyMsg = "产品库暂无产品，请先录入产品或载入示例后再分析";
      hasBizResult = false;
      if (titleEl) titleEl.textContent = "产品利润与选品分析";
      if (resultEl) resultEl.textContent = emptyMsg;
      showToast(emptyMsg);
      return;
    }

    const ctx = collectProductAnalysisContext(prods);
    const sysPrompt = [
      `你是外贸老板的利润与选品经营顾问（${companyIntro()}）。`,
      "请站在外贸老板视角，结合产品基础成本、参考卖价、毛利率、选配部件（如电池/太阳能板/遥控器）加价利润以及历史单据报价/成交频次，用简体中文输出务实分析。",
      "必须严格输出以下 4 个清晰小节（纯文本分段，点名具体产品型号，不要输出 HTML）：",
      "1. 高毛利主推款建议（哪些适合重点推）",
      "2. 低毛利 / 定价预警（哪些成本偏高或未设合理卖价）",
      "3. 组合搭配与梯度报价建议（如一电一充引流 vs 两电一充高毛利方案）",
      "4. 产品库完善建议（如缺少装箱参数、缺少主图/视频素材的型号提醒）"
    ].join("\n");

    bizAdvisorBusy = true;
    hasBizResult = false;
    if (todoBtn) todoBtn.disabled = true;
    setBtnLoading(prodBtn, true, "分析中...");
    if (titleEl) titleEl.textContent = `产品利润与选品分析（共 ${ctx.totalCount} 款 · 分析中...）`;
    if (resultEl) resultEl.textContent = "正在汇总产品成本、毛利率、选配部件与历史单据成交频次，分析中...";

    try {
      const res = await callAiChat(sysPrompt, ctx.userPrompt, { timeoutMs: 35000, temperature: 0.3, tier: "pro" });
      hasBizResult = true;
      if (titleEl) titleEl.textContent = `产品利润与选品分析（共 ${ctx.totalCount} 款产品）`;
      if (resultEl) resultEl.textContent = res.content;
      showToast("产品利润与选品分析完成");
    } catch (err) {
      hasBizResult = false;
      if (titleEl) titleEl.textContent = "产品利润与选品分析";
      if (resultEl) {
        resultEl.textContent = (err && err.code === "NO_API_KEY")
          ? "尚未配置 DeepSeek API Key，请点击提示中的「去设置」或切换到「DeepSeek 设置与术语表」填写后再试。"
          : `分析失败：${(err && err.message) || "未知错误"}`;
      }
      if (!err || err.code !== "NO_API_KEY") {
        showToast((err && err.message) || "产品利润分析失败");
      }
    } finally {
      bizAdvisorBusy = false;
      setBtnLoading(prodBtn, false);
      if (todoBtn) todoBtn.disabled = false;
    }
  }

  function initAiAssistant() {
    updateAiStatusBadge();
    populateAiSettingsForm();

    document.getElementById("btnOpenAi").addEventListener("click", () => {
      quickQuotePending = false;
      const hasBuyer = Boolean(getDocFieldText("buyerName"));
      const hasItem = (state.items || []).some(it => (it.model && it.model.trim()) || (it.desc && it.desc.trim()) || (it.qty && String(it.qty).trim()));
      openAiModal((!hasBuyer && !hasItem) ? "parse" : "reply");
    });

    document.getElementById("btnAiClearParse").addEventListener("click", () => {
      document.getElementById("aiParseInput").value = "";
      lastParsedAiOrder = null;
      renderAiParsePreview(null);
      document.getElementById("aiParseInput").focus();
    });

    document.getElementById("btnAiParseOrder").addEventListener("click", async () => {
      const rawChat = document.getElementById("aiParseInput").value.trim();
      if (!rawChat) {
        showToast("请先粘贴客户的聊天记录");
        document.getElementById("aiParseInput").focus();
        return;
      }
      const cfg = getAiConfig();
      if (!cfg.apiKey) {
        showToast("请先填写并保存 DeepSeek API Key");
        switchAiTab("settings");
        setTimeout(() => document.getElementById("aiApiKeyInput").focus(), 40);
        return;
      }
      const btn = document.getElementById("btnAiParseOrder");
      const previewEl = document.getElementById("aiParsePreview");
      const catalogBriefLines = (productsCache || []).slice(0, 80).map(p => {
        const comps = Array.isArray(p.components) ? p.components : [];
        const addons = comps.filter(c => c.type === "addon" && c.name).map(c => `${c.name}(+${c.sell || 0})`).join("、");
        const shortDesc = String(p.desc || "").split(/\r?\n/)[0].trim().slice(0, 50);
        return `型号:${p.model || "-"} | 单位:${p.unit || "PCS"} | 参考卖价:${p.price || "-"}${shortDesc ? " | 简介:" + shortDesc : ""}${addons ? " | 可选配:" + addons : ""}`;
      });
      const sysPrompt = [
        "你是外贸单证数据抽取助手。请从用户粘贴的中英文混杂聊天记录中提取客户信息、贸易条款与商品订单明细，并参考现有产品库进行型号匹配。",
        "必须严格只返回一个合法的纯 JSON 对象（不要输出 Markdown 代码块、解释或前后缀文字），JSON 字段结构如下：",
        '{',
        '  "buyerName": "",',
        '  "buyerAddress": "",',
        '  "buyerContact": "",',
        '  "incoterm": "",',
        '  "deliveryPlace": "",',
        '  "currency": "",',
        '  "items": [',
        '    { "model": "", "desc": "", "qty": "", "unit": "PCS", "price": "", "pcsPerCtn": "" }',
        '  ],',
        '  "summaryCn": "一句中文摘要说明识别到了什么"',
        '}',
        "注意：未提及的字段一律留空字符串 \"\"；incoterm 仅填标准大写缩写如 EXW/DAP/FOB/CIF/CFR/DDP/FCA；price 只填聊天记录中明确出现的价格，禁止推测；currency 仅填 CNY 或 USD 或 \"\"；desc 用规范英文简述产品与选配要求；qty/price/pcsPerCtn 用纯数字字符串（赠品写 FOC）。"
      ].join("\n");
      const userPrompt = [
        catalogBriefLines.length > 0
          ? `[当前产品库参考（共 ${productsCache.length} 款，列示前 ${catalogBriefLines.length} 款）]\n${catalogBriefLines.join("\n")}`
          : "[当前产品库为空]",
        `[客户聊天记录]\n${rawChat}`
      ].join("\n\n");

      previewEl.innerHTML = `<div class="ai-parse-empty">正在调用 AI 解析聊天记录，请稍候...</div>`;
      document.getElementById("btnAiApplyOrder").disabled = true;
      setBtnLoading(btn, true, "解析中...");
      try {
        const res = await callAiChat(sysPrompt, userPrompt, { timeoutMs: 30000, temperature: 0.1, tier: "pro" });
        const parsed = parseAiOrderJson(res.content);
        lastParsedAiOrder = parsed;
        renderAiParsePreview(parsed);
        showToast("聊天记录解析完成，请核对后点击「一键填入当前单据」");
      } catch (err) {
        lastParsedAiOrder = null;
        previewEl.innerHTML = `<div class="ai-parse-empty" style="color:#DC2626;">解析失败：${escapeHtml(err.message || "未知错误")}</div>`;
        showToast(err.message || "智能解析失败");
      } finally {
        setBtnLoading(btn, false);
      }
    });

    document.getElementById("btnAiApplyOrder").addEventListener("click", () => {
      if (!lastParsedAiOrder) {
        showToast("请先点击「AI 智能解析」提取订单信息");
        return;
      }
      const missing = lastParsedAiOrder.items.filter(it => lacksPrice(it, findCatalogProductByModel(it.model)));
      prepareQuickQuote();
      applyParsedAiOrder(lastParsedAiOrder);
      quickQuotePending = false;
      if (missing.length) showToast(`注意：${missing.map(it => it.model || it.desc || "未命名商品").join("、")} 缺价格，请补上再发客户`);
    });

    document.getElementById("btnCloseAiModal").addEventListener("click", closeAiModal);
    document.getElementById("aiModal").addEventListener("click", e => {
      if (e.target.id === "aiModal") closeAiModal();
    });

    document.querySelectorAll("#aiModal .ai-tab-btn").forEach(btn => {
      btn.addEventListener("click", () => switchAiTab(btn.dataset.aiTab));
    });

    // Tab 3: Provider preset change & key visibility & fetch models & glossary reset
    function deriveModelsUrl(rawUrl) {
      const clean = String(rawUrl || "").trim().replace(/\/+$/, "");
      if (!clean) return "";
      if (/\/models$/i.test(clean)) return clean;
      if (/\/chat\/completions$/i.test(clean)) return clean.replace(/\/chat\/completions$/i, "/models");
      if (/\/completions$/i.test(clean)) return clean.replace(/\/completions$/i, "/models");
      if (/^https?:\/\/api\.deepseek\.com$/i.test(clean)) return `${clean}/models`;
      if (/^https?:\/\/[^/]+$/i.test(clean)) return `${clean}/v1/models`;
      return `${clean}/models`;
    }

    document.getElementById("aiProviderSelect").addEventListener("change", e => {
      const preset = AI_PROVIDERS[e.target.value];
      if (!preset) return;
      if (e.target.value !== "custom") {
        document.getElementById("aiBaseUrlInput").value = preset.baseUrl;
        document.getElementById("aiModelInput").value = preset.model;
        document.getElementById("aiModelProInput").value = "";
      }
      const mSel = document.getElementById("aiModelSelect");
      const mProSel = document.getElementById("aiModelProSelect");
      if (mSel) { mSel.style.display = "none"; mSel.innerHTML = ""; }
      if (mProSel) { mProSel.style.display = "none"; mProSel.innerHTML = ""; }
    });

    document.getElementById("aiModelSelect").addEventListener("change", e => {
      if (e.target.value) {
        document.getElementById("aiModelInput").value = e.target.value;
      }
    });
    document.getElementById("aiModelProSelect").addEventListener("change", e => {
      if (e.target.value) {
        document.getElementById("aiModelProInput").value = e.target.value;
      }
    });

    document.getElementById("btnAiFetchModels").addEventListener("click", async () => {
      const btn = document.getElementById("btnAiFetchModels");
      const statusEl = document.getElementById("aiTestStatus");
      const baseUrl = document.getElementById("aiBaseUrlInput").value.trim();
      const apiKey = document.getElementById("aiApiKeyInput").value.trim();
      if (!baseUrl) {
        showToast("请先填写 API 接口地址");
        return;
      }
      if (!apiKey) {
        showToast("请先填写 API Key 再获取模型列表");
        return;
      }
      const modelsUrl = deriveModelsUrl(baseUrl);
      statusEl.className = "ai-test-status";
      statusEl.textContent = "正在拉取可用模型列表...";
      setBtnLoading(btn, true, "获取中...");
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      try {
        const resp = await fetch(modelsUrl, {
          method: "GET",
          headers: { "Authorization": `Bearer ${apiKey}` },
          signal: controller.signal
        });
        const data = await resp.json().catch(() => null);
        if (!resp.ok) {
          throw new Error(formatAiHttpError(resp.status, data));
        }
        const rawList = Array.isArray(data && data.data)
          ? data.data
          : (Array.isArray(data && data.models) ? data.models : []);
        const ids = Array.from(new Set(
          rawList
            .map(m => (typeof m === "string" ? m : (m && (m.id || m.name))))
            .filter(id => typeof id === "string" && id.trim())
            .map(id => id.trim())
        )).sort((a, b) => a.localeCompare(b));

        if (ids.length === 0) {
          throw new Error("接口未返回可用模型列表，请手动输入模型名称");
        }
        const mSel = document.getElementById("aiModelSelect");
        const mProSel = document.getElementById("aiModelProSelect");
        const curModel = document.getElementById("aiModelInput").value.trim();
        const curProModel = document.getElementById("aiModelProInput").value.trim();
        mSel.innerHTML = `<option value="">-- 选择快速模型（共 ${ids.length} 个）--</option>` +
          ids.map(id => `<option value="${escapeHtml(id)}"${id === curModel ? " selected" : ""}>${escapeHtml(id)}</option>`).join("");
        mSel.style.display = "block";
        mProSel.innerHTML = `<option value="">-- 选择复杂模型（共 ${ids.length} 个）--</option>` +
          ids.map(id => `<option value="${escapeHtml(id)}"${id === curProModel ? " selected" : ""}>${escapeHtml(id)}</option>`).join("");
        mProSel.style.display = "block";
        if (!curModel) {
          document.getElementById("aiModelInput").value = ids[0];
          mSel.value = ids[0];
        }
        statusEl.className = "ai-test-status ok";
        statusEl.textContent = `已自动获取 ${ids.length} 个可用模型`;
        showToast(`已获取到 ${ids.length} 个可用模型，可在下拉框中直接点选`);
      } catch (err) {
        statusEl.className = "ai-test-status err";
        const msg = err && err.name === "AbortError"
          ? "获取模型超时，请检查网络连接"
          : (err && err.message ? err.message : "获取模型失败，请检查接口地址与 Key");
        statusEl.textContent = `获取失败：${msg}`;
        showToast(msg);
      } finally {
        clearTimeout(timer);
        setBtnLoading(btn, false);
      }
    });

    document.getElementById("btnToggleAiKey").addEventListener("click", e => {
      const inp = document.getElementById("aiApiKeyInput");
      const showing = inp.type === "text";
      inp.type = showing ? "password" : "text";
      e.target.textContent = showing ? "显示" : "隐藏";
    });

    document.getElementById("btnResetAiGlossary").addEventListener("click", () => {
      document.getElementById("aiGlossaryInput").value = DEFAULT_AI_GLOSSARY;
      showToast("已恢复默认专属外贸术语表（点击「保存设置」生效）");
    });

    document.getElementById("btnAiSaveSettings").addEventListener("click", () => {
      const provider = document.getElementById("aiProviderSelect").value;
      const baseUrl = document.getElementById("aiBaseUrlInput").value.trim();
      const model = document.getElementById("aiModelInput").value.trim();
      const modelPro = document.getElementById("aiModelProInput").value.trim();
      const apiKey = document.getElementById("aiApiKeyInput").value.trim();
      const glossary = document.getElementById("aiGlossaryInput").value;
      if (!baseUrl || !model) {
        showToast("请填写完整的 API 地址与快速模型名称");
        return;
      }
      saveAiConfig({ provider, baseUrl, apiKey, model, modelPro, glossary });
      showToast("AI 设置与术语表已安全保存到本地浏览器");
    });

    document.getElementById("btnAiTestConn").addEventListener("click", async () => {
      const btn = document.getElementById("btnAiTestConn");
      const statusEl = document.getElementById("aiTestStatus");
      const tempCfg = {
        provider: document.getElementById("aiProviderSelect").value,
        baseUrl: document.getElementById("aiBaseUrlInput").value.trim(),
        model: document.getElementById("aiModelInput").value.trim(),
        apiKey: document.getElementById("aiApiKeyInput").value.trim(),
        glossary: ""
      };
      statusEl.className = "ai-test-status";
      statusEl.textContent = "正在测试接口连通性...";
      setBtnLoading(btn, true, "测试中...");
      try {
        const res = await callAiChat(
          "You are a connectivity test assistant.",
          "Reply with OK only.",
          { timeoutMs: 15000, configOverride: tempCfg, maxTokens: 8, appendGlossary: false }
        );
        statusEl.className = "ai-test-status ok";
        statusEl.textContent = `连接成功（响应：${res.content.slice(0, 24)} · 耗时 ${res.elapsedMs} ms）`;
      } catch (err) {
        statusEl.className = "ai-test-status err";
        statusEl.textContent = err.message || "连接失败";
      } finally {
        setBtnLoading(btn, false);
      }
    });

    // Tab 1: Customer Reply Generator
    document.getElementById("btnAiGenReply").addEventListener("click", async () => {
      const cfg = getAiConfig();
      if (!cfg.apiKey) {
        showToast("请先填写并保存 DeepSeek API Key");
        switchAiTab("settings");
        setTimeout(() => document.getElementById("aiApiKeyInput").focus(), 40);
        return;
      }
      const btn = document.getElementById("btnAiGenReply");
      const ctx = collectDocumentContext();
      const styleMap = {
        whatsapp: "WhatsApp 简短跟单消息（自然亲切、重点突出、分点清晰、适合手机阅读，不含邮件签名套话）",
        email: "正式外贸商务邮件（包含 Subject 主题行、礼貌称呼、订单关键条款核对、落款署名）",
        followup: "礼貌专业的催款/订单确认提醒（明确总金额/定金、交货期与有效期紧迫性，语气友好得体）"
      };
      const styleKey = document.getElementById("aiReplyStyle").value;
      const extraNote = document.getElementById("aiReplyNote").value.trim();

      const sysPrompt = [
        `你是一位经验丰富的外贸出口跟单经理（${companyIntro()}）。`,
        "请根据提供的单据信息，撰写发给海外买家的英文沟通话术，并附上准确的中文大意对照供老板核对。",
        "输出必须严格使用以下两个分隔标签：",
        "===ENGLISH===",
        "（此处写英文话术正文）",
        "===CHINESE===",
        "（此处写中文大意对照）"
      ].join("\n");

      const itemLines = ctx.items.length > 0
        ? ctx.items.map(it => `${it.index}. 型号:${it.model || "-"} | 描述:${it.desc.replace(/\n/g, "; ") || "-"} | 数量:${it.qty || 0} ${it.unit} | 单价:${it.price || "-"} | 金额:${it.amount || "-"}`).join("\n")
        : "（暂无商品行）";

      const userPrompt = [
        `目标风格：${styleMap[styleKey] || styleMap.whatsapp}`,
        extraNote ? `老板额外要求：${extraNote}` : "",
        `单据类型：${ctx.docType} (${ctx.docTitle})`,
        `单据编号：${ctx.docNo || "未填"}  日期：${ctx.docDate || "未填"}`,
        `买家信息：${ctx.buyerName || "未填"} / ${ctx.buyerAddr || ""} / ${ctx.buyerTel || ""}`,
        `贸易术语：${ctx.tradeTermDisplay}（运费说明：${ctx.termDelivery}）`,
        `币种与总金额：${ctx.grandTotal} (${ctx.currency})${parseFloat(ctx.deposit) > 0 ? `，已收定金：${ctx.deposit}，应付尾款：${ctx.balanceDue}` : ""}`,
        `付款方式：${ctx.termPayment}`,
        `交货期：${ctx.termLeadTime}`,
        `有效期：${ctx.termValidity}`,
        `商品明细：\n${itemLines}`
      ].filter(Boolean).join("\n");

      setBtnLoading(btn, true, "生成中...");
      try {
        const res = await callAiChat(sysPrompt, userPrompt, { timeoutMs: 30000, temperature: 0.45, tier: "pro" });
        const parsed = parseReplyDualOutput(res.content);
        document.getElementById("aiReplyEn").value = parsed.english;
        document.getElementById("aiReplyCn").textContent = parsed.chinese;
        showToast("已生成发客户英文话术与中文对照");
      } catch (err) {
        showToast(err.message || "生成失败，请检查配置");
      } finally {
        setBtnLoading(btn, false);
      }
    });

    document.getElementById("btnAiCopyReply").addEventListener("click", () => {
      copyTextWithFallback(document.getElementById("aiReplyEn").value, "已复制英文话术");
    });

    // Tab 2: Full Document English Audit
    document.getElementById("btnAiRunAudit").addEventListener("click", async () => {
      const cfg = getAiConfig();
      if (!cfg.apiKey) {
        showToast("请先填写并保存 DeepSeek API Key");
        switchAiTab("settings");
        setTimeout(() => document.getElementById("aiApiKeyInput").focus(), 40);
        return;
      }
      const btn = document.getElementById("btnAiRunAudit");
      const outEl = document.getElementById("aiAuditResult");
      const ctx = collectDocumentContext();

      const sysPrompt = [
        "你是一位严谨的国际贸易单证审核专家（擅长审核 PI / Quotation / CI / Packing List）。",
        "请逐项审查用户提交的单据文本，重点检查：",
        "1) 是否残余中文字符或拼音混杂（如商品描述、客户信息、运费备注中漏翻的中文）；",
        "2) 英文拼写、大小写、单复数与语法错误；",
        "3) 不地道的中式英文（Chinglish）或易引起歧义的外贸表述；",
        "4) 条款逻辑冲突（如 EXW/DAP/FOB/CIF 与运费模式、付款方式、交货地之间的矛盾）。",
        "请用清晰的简体中文逐条列出发现的问题，并给出「原文 -> 建议修改为」的规范英文。若整体规范无明显问题，也请明确说明。"
      ].join("\n");

      const itemLines = ctx.items.length > 0
        ? ctx.items.map(it => `第${it.index}行 | Art No.: ${it.model || "(空)"} | Unit: ${it.unit} | Qty: ${it.qty || "(空)"} | Price: ${it.price || "(空)"} | Desc: ${it.desc.replace(/\n/g, " / ") || "(空)"}`).join("\n")
        : "（暂无商品明细）";

      const userPrompt = [
        `[单据概览] 类型=${ctx.docType} (${ctx.docTitle}), 单号=${ctx.docNo}, 日期=${ctx.docDate}, 币种=${ctx.currency}, 贸易术语=${ctx.tradeTermDisplay}, 运费模式=${ctx.freightMode}`,
        `[客户信息] Buyer=${ctx.buyerName || "(空)"} | Address=${ctx.buyerAddr || "(空)"} | Tel=${ctx.buyerTel || "(空)"}`,
        `[导语] ${ctx.introClause}`,
        `[商品描述列]\n${itemLines}`,
        `[运费与定金标签] Freight Label="${ctx.freightLabel}" (金额:${ctx.freight || "0"}) | Deposit Label="${ctx.depositLabel}" (金额:${ctx.deposit || "0"})`,
        `[条款备注]\n- Payment: ${ctx.termPayment}\n- Trade Term & Delivery: ${ctx.termDelivery}\n- Lead Time: ${ctx.termLeadTime}\n- Packaging & Origin: ${ctx.termPacking}\n- Validity: ${ctx.termValidity}`
      ].join("\n\n");

      outEl.textContent = "正在调用 AI 进行整单英文体检，请稍候...";
      setBtnLoading(btn, true, "检查中...");
      try {
        const res = await callAiChat(sysPrompt, userPrompt, { timeoutMs: 30000, temperature: 0.2, tier: "pro" });
        outEl.textContent = res.content;
        showToast("整单英文体检完成");
      } catch (err) {
        outEl.textContent = `检查失败：${err.message || "未知错误"}`;
        showToast(err.message || "整单检查失败");
      } finally {
        setBtnLoading(btn, false);
      }
    });

    // Product Edit Form: #fDesc AI Chinese -> Trade English
    document.getElementById("btnAiDescToEn").addEventListener("click", async () => {
      const descEl = document.getElementById("fDesc");
      const rawText = descEl.value.trim();
      if (!rawText) {
        showToast("请先在产品描述框中输入中文描述，再点击 AI 转外贸英文");
        descEl.focus();
        return;
      }
      const cfg = getAiConfig();
      if (!cfg.apiKey) {
        showToast("请先配置 DeepSeek API Key 后再翻译产品描述");
        openAiModal("settings");
        setTimeout(() => document.getElementById("aiApiKeyInput").focus(), 40);
        return;
      }
      const btn = document.getElementById("btnAiDescToEn");
      const sysPrompt = [
        "你是一位精通五金机电、太阳能风扇与日用百货的外贸跟单专家。",
        "请将用户提供的中文产品描述转换为适合印在 Proforma Invoice / Quotation 上的规范外贸英文规格。",
        "要求：逐行清晰排版（如主品规格、电池参数、标配附件各自成行或用 × 1 标注），简洁地道，不要输出任何中文解释、开场白或 Markdown 代码块标记。"
      ].join("\n");

      setBtnLoading(btn, true, "转换中...");
      try {
        const res = await callAiChat(sysPrompt, rawText, { temperature: 0.2, maxTokens: 600 });
        const cleaned = res.content.replace(/^```[\w]*\s*/i, "").replace(/\s*```$/i, "").trim();
        descEl.value = cleaned;
        showToast("已转换为规范外贸英文规格");
      } catch (err) {
        showToast(err.message || "翻译失败");
      } finally {
        setBtnLoading(btn, false);
      }
    });

    // Product Edit Form: Components Batch EN -> CN (with offline dictionary fallback when no API key)
    document.getElementById("btnAiCompEnToCn").addEventListener("click", async () => {
      const withEn = formComponents
        .map((c, idx) => ({ c, idx }))
        .filter(x => x.c.name && x.c.name.trim());
      if (withEn.length === 0) {
        showToast("请先为组合部件填写英文名称");
        return;
      }
      let targets = withEn.filter(x => !(x.c.cn && x.c.cn.trim()));
      if (targets.length === 0) {
        if (!confirm("所有已有英文名的部件均已填写中文备注，是否全部重新翻译覆盖？")) return;
        targets = withEn;
      }

      const cfg = getAiConfig();
      if (!cfg.apiKey) {
        targets.forEach(({ idx, c }) => {
          formComponents[idx].cn = translateCompEnToCnOffline(c.name);
        });
        renderFormComponents();
        showToast("已用离线词库补全中文，配置 DeepSeek API Key 翻译更精准");
        return;
      }

      const btn = document.getElementById("btnAiCompEnToCn");
      const sysPrompt = [
        "你是外贸产品工程师助手。请把下面的英文部件/配件名称批量翻译成简明、准确的中文内部备注（供采购与仓库识别，尽量控制在4-12个字，保留关键数字规格如8寸、10节、18000mAh）。",
        "请严格返回纯 JSON 字符串数组，长度和顺序与输入完全一致，不要附加额外说明。"
      ].join("\n");
      const userPrompt = JSON.stringify(targets.map(t => t.c.name.trim()));

      setBtnLoading(btn, true, "翻译中...");
      try {
        const res = await callAiChat(sysPrompt, userPrompt, { timeoutMs: 30000, temperature: 0.2, tier: "pro" });
        const translated = parseBatchListResponse(res.content, targets.length);
        let filled = 0;
        targets.forEach((t, i) => {
          if (translated[i]) {
            formComponents[t.idx].cn = translated[i];
            filled++;
          }
        });
        renderFormComponents();
        showToast(filled > 0 ? `已使用 AI 完成 ${filled} 项部件英→中翻译` : "未能解析 AI 返回的翻译结果");
      } catch (err) {
        showToast(err.message || "AI 英→中翻译失败");
      } finally {
        setBtnLoading(btn, false);
      }
    });

    // Product Edit Form: Components Batch CN -> EN (requires API key)
    document.getElementById("btnAiCompCnToEn").addEventListener("click", async () => {
      const withCn = formComponents
        .map((c, idx) => ({ c, idx }))
        .filter(x => x.c.cn && x.c.cn.trim());
      if (withCn.length === 0) {
        showToast("请先为组合部件填写中文备注");
        return;
      }
      let targets = withCn.filter(x => !(x.c.name && x.c.name.trim()));
      if (targets.length === 0) {
        if (!confirm("所有已填中文备注的部件均已有英文名，是否全部重新翻译覆盖？")) return;
        targets = withCn;
      }

      const cfg = getAiConfig();
      if (!cfg.apiKey) {
        showToast("请先填写 DeepSeek API Key 后再使用 AI 中→英翻译");
        openAiModal("settings");
        setTimeout(() => document.getElementById("aiApiKeyInput").focus(), 40);
        return;
      }

      const btn = document.getElementById("btnAiCompCnToEn");
      const sysPrompt = [
        "你是外贸跟单专家。请把下面的中文部件/配件名称批量翻译成规范、简洁、适合写入形式发票(PI)和报价单的英文部件名称。",
        "请严格返回纯 JSON 字符串数组，长度和顺序与输入完全一致，不要附加额外说明。"
      ].join("\n");
      const userPrompt = JSON.stringify(targets.map(t => t.c.cn.trim()));

      setBtnLoading(btn, true, "翻译中...");
      try {
        const res = await callAiChat(sysPrompt, userPrompt, { timeoutMs: 30000, temperature: 0.2, tier: "pro" });
        const translated = parseBatchListResponse(res.content, targets.length);
        let filled = 0;
        targets.forEach((t, i) => {
          if (translated[i]) {
            formComponents[t.idx].name = translated[i];
            filled++;
          }
        });
        renderFormComponents();
        showToast(filled > 0 ? `已使用 AI 完成 ${filled} 项部件中→英翻译` : "未能解析 AI 返回的翻译结果");
      } catch (err) {
        showToast(err.message || "AI 中→英翻译失败");
      } finally {
        setBtnLoading(btn, false);
      }
    });

    // Feature A: Single Customer AI Deal Diagnosis (CRM right pane)
    document.getElementById("crmBtnAiDiagnose").addEventListener("click", runCustomerAiDiagnose);
    document.getElementById("crmBtnCloseAiDiag").addEventListener("click", hideCustomerAiDiagBox);
    document.getElementById("crmBtnSaveDiagFollowup").addEventListener("click", saveDiagToCustomerFollowup);

    // Feature B & C: AI Business Advisor (Daily To-Do & Product Profit Analysis)
    document.getElementById("btnCrmAiTodo").addEventListener("click", () => {
      openAiModal("advisor");
      runAiDailyTodo();
    });
    document.getElementById("btnCwAiProdAnalysis").addEventListener("click", () => {
      openAiModal("advisor");
      runAiProductAnalysis();
    });
    document.getElementById("btnAiGenTodo").addEventListener("click", runAiDailyTodo);
    document.getElementById("btnAiAnalyzeProducts").addEventListener("click", runAiProductAnalysis);
    document.getElementById("btnAiCopyBiz").addEventListener("click", () => {
      if (!hasBizResult) {
        showToast("请先生成分析结果后再复制");
        return;
      }
      copyTextWithFallback(document.getElementById("aiBizResult").textContent, "已复制分析结果");
    });
  }

  /* ===== Init & Migrate Legacy Templates to IndexedDB ===== */
  async function init() {
    document.getElementById("fUnit").innerHTML = buildUnitOptionsHTML("PCS");
    document.getElementById("fUnit").addEventListener("change", e => {
      if (e.target.value === "__custom__") {
        const custom = prompt("请输入自定义单位：", "");
        if (custom && custom.trim()) {
          document.getElementById("fUnit").innerHTML = buildUnitOptionsHTML(custom.trim().toUpperCase());
        } else {
          e.target.value = "PCS";
        }
      }
    });
    loadState();
    applyFieldsToDOM();
    bindFieldListeners();
    renderItems();
    renderStamp();
    renderQr();

    // Migrate any old localStorage templates into IndexedDB seamlessly
    try {
      const legacyRaw = localStorage.getItem(LEGACY_TPL_KEY);
      if (legacyRaw) {
        const legacyList = JSON.parse(legacyRaw);
        if (Array.isArray(legacyList)) {
          for (const t of legacyList) {
            if (t && t.id && t.name) await dbPut("templates", t);
          }
        }
        localStorage.removeItem(LEGACY_TPL_KEY);
      }
    } catch (e) {}

    const rawProducts = await dbGetAll("products");
    splitRawProductsFromStore(rawProducts, { warn: false });
    savedTemplatesCache = (await dbGetAll("templates")).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    customersCache = (await dbGetAll("customers")).map(normalizeCustomer).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    docRecordsCache = (await dbGetAll("docRecords")).map(normalizeDocRecord).sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
    updateCatalogCounts();
    updateCustomerCounts();
    renderTemplateSelect("");
    initCustomerCrm();
    initCatalogExport();
    initShippingMark();
    initAiAssistant();
  }

  /* ===== 今日首页与全局搜索 ===== */
  /* WB-PURE-START */
  function buildFollowupList(customers, docs, nowMs) {
    const d = new Date(nowMs);
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const owed = r => (r.payStatus === "unpaid_deposit" || r.payStatus === "deposit_paid")
      ? Math.max(0, Number(((Number(r.totalAmount) || 0) - (parseFloat(String(r.paidAmount || "").replace(/[^0-9.\-]/g, "")) || 0)).toFixed(2))) : 0;
    const out = [];
    const used = new Set();
    customers.forEach(c => {
      const name = String(c.name || "").trim().toLowerCase();
      const mine = docs.filter(r => r.customerId === c.id || (!r.customerId && name && String(r.customerName || "").toLowerCase() === name));
      const last = (c.followups || [])[0];
      const parsed = last ? Date.parse(String(last.time).replace(" ", "T")) : NaN;
      const days = Math.max(0, Math.floor((nowMs - (Number.isFinite(parsed) ? parsed : (c.updatedAt || nowMs))) / 86400000));
      const base = { customerId: c.id, customerName: c.name, stage: c.stage, days, lastNote: last ? last.text : "" };
      let hasDebt = false;
      mine.forEach(r => {
        used.add(r);
        const balance = owed(r);
        if (balance > 0) { hasDebt = true; out.push({ ...base, kind: "receivable", rank: 0, balance, currency: r.currency, docNo: r.docNo }); }
      });
      if (hasDebt || c.stage === "暂缓") return;
      if (c.nextFollowAt) {
        if (c.nextFollowAt <= today) out.push({ ...base, kind: "due", rank: 1, date: c.nextFollowAt });
        return;
      }
      if (c.stage === "已报价" || c.stage === "待付款") { if (days > 3) out.push({ ...base, kind: "stale", rank: 2 }); }
      else if (c.stage === "新询盘") { if (days > 1) out.push({ ...base, kind: "stale", rank: 3 }); }
      else if (days > 30) out.push({ ...base, kind: "dormant", rank: 4 });
    });
    docs.forEach(r => {
      const balance = owed(r);
      if (!used.has(r) && balance > 0) out.push({ customerId: "", customerName: r.customerName || "未建档客户", stage: "", days: 0, lastNote: "", kind: "receivable", rank: 0, balance, currency: r.currency, docNo: r.docNo });
    });
    return out.sort((a, b) => a.rank - b.rank || b.days - a.days);
  }

  function searchWorkbench(query, products, customers, docs) {
    const q = String(query || "").trim().toLowerCase();
    const hit = (...v) => q !== "" && v.some(x => String(x || "").toLowerCase().includes(q));
    return {
      products: products.filter(p => hit(p.model, p.desc, p.category, p.assetFolder, ...(p.components || []).flatMap(c => [c.name, c.cn]))).slice(0, 8),
      customers: customers.filter(c => hit(c.name, c.contact, c.country, c.phone, c.email)).slice(0, 8),
      docs: docs.filter(r => hit(r.docNo, r.customerName, r.itemSummary)).slice(0, 8)
    };
  }

  function companyFields(c) {
    const esc = v => String(v || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const meta = [c.address && "Add: " + esc(c.address), c.contact && "Contact: " + esc(c.contact), c.tel && "Tel: " + esc(c.tel)].filter(Boolean).join(" &nbsp;|&nbsp; ");
    const sign = c.bankAccName || c.name;
    return {
      sellerName: esc(c.name), sellerMeta: meta, sellerSign: sign ? "SELLER: " + esc(sign) : "SELLER:",
      bankAccName: esc(c.bankAccName), bankAccNo: esc(c.bankAccNo), bankName: esc(c.bankName), bankCode: esc(c.bankCode), bankAddr: esc(c.bankAddr)
    };
  }

  function lacksPrice(item, product) {
    return !(parseFloat(item.price) > 0 || String(item.price || "").toUpperCase() === "FOC" || (product && parseFloat(product.price) > 0));
  }
  /* WB-PURE-END */

  function renderToday() {
    const list = buildFollowupList(customersCache, docRecordsCache, Date.now());
    document.getElementById("wbCount").textContent = list.length ? `（${list.length}）` : "";
    const label = x => x.kind === "receivable" ? `待收款 ${formatCurrencyAmount(x.balance, x.currency)}　${x.docNo || ""}`
      : x.kind === "due" ? `约定 ${x.date} 跟进`
      : x.kind === "dormant" ? `${x.days} 天没联系的老客户` : `${x.stage}，${x.days} 天没跟进`;
    const followCard = x => `
      <div class="wb-card ${x.kind}" data-cust="${escapeHtml(x.customerId)}">
        <div class="wb-row">
          <div class="grow"><b>${escapeHtml(x.customerName)}</b>　${escapeHtml(label(x))}
            <div class="wb-muted">${escapeHtml(x.lastNote ? "上次：" + x.lastNote.slice(0, 80) : "")}</div></div>
          ${x.customerId ? '<button class="pbtn" type="button" data-act="open">记一笔</button><button class="pbtn" type="button" data-act="draft">写话术</button><button class="pbtn" type="button" data-act="cust">打开客户</button>' : ""}
        </div>
        ${x.customerId ? `<div class="wb-row wb-note">
          <input class="grow" data-f="text" placeholder="刚聊了什么">
          <label class="wb-muted">下次 <input type="date" data-f="date"></label>
          <button class="pbtn" type="button" data-act="note">保存跟进</button></div>` : ""}
      </div>`;
    const groups = [["待收款", x => x.kind === "receivable"], ["约定今天跟进", x => x.kind === "due"], ["该跟一跟了", x => x.kind !== "receivable" && x.kind !== "due"]];
    document.getElementById("wbList").innerHTML = list.length ? groups.map(([title, match]) => {
      const items = list.filter(match);
      return items.length ? `<h4 class="wb-group">${title}（${items.length}）</h4>${items.map(followCard).join("")}` : "";
    }).join("")
      : `<div class="wb-card wb-muted">${customersCache.length ? "今天没有要跟进的客户。" : "还没有客户。在「客户管理」里新建，或开单后点归档，这里就会提醒你跟进。"}</div>`;
    renderWbResults();
  }

  function renderWbResults() {
    const q = document.getElementById("wbSearch").value;
    const box = document.getElementById("wbResults");
    if (!q.trim()) { box.innerHTML = ""; return; }
    const r = searchWorkbench(q, productsCache, customersCache, docRecordsCache);
    const btn = (act, text) => `<button class="pbtn" type="button" data-act="${act}">${text}</button>`;
    const card = (attr, id, title, sub, buttons) => `<div class="wb-card" data-${attr}="${escapeHtml(id)}"><div class="wb-row">
      <div class="grow"><b>${escapeHtml(title)}</b><div class="wb-muted">${escapeHtml(sub)}</div></div>${buttons}</div></div>`;
    box.innerHTML = [
      ...r.products.map(p => card("prod", p.id, p.model, getCatalogEnglishDesc(p), btn("en", "复制英文规格") + btn("cn", "复制中文") + btn("media", "看素材") + btn("add", "加入单据"))),
      ...r.customers.map(c => card("cust", c.id, c.name, [c.country, c.contact, c.phone, c.stage].filter(Boolean).join(" · "), btn("cust", "打开客户"))),
      ...r.docs.map(d => card("doc", d.id, `${d.docType} ${d.docNo}`, `${d.customerName} · ${d.docDate} · ${formatCurrencyAmount(d.totalAmount, d.currency)}`, btn("doc", "载入单据")))
    ].join("") || '<div class="wb-card wb-muted">没有找到</div>';
  }

  async function saveTodayNote(card) {
    const target = customersCache.find(c => c.id === card.dataset.cust);
    const text = card.querySelector('[data-f="text"]').value.trim();
    const date = card.querySelector('[data-f="date"]').value;
    if (!target) return;
    if (!text && !date) { showToast("请写一句跟进内容，或选下次日期"); return; }
    const updated = {
      ...target,
      followups: text ? [{ id: genId("fu"), time: formatDateTimeMinute(Date.now()), text }, ...(target.followups || [])] : (target.followups || []),
      nextFollowAt: date || (target.nextFollowAt > todayStr() ? target.nextFollowAt : ""),
      updatedAt: Date.now()
    };
    if (!(await safeDbPut("customers", updated, "保存跟进记录"))) return;
    customersCache = customersCache.map(c => c.id === updated.id ? updated : c).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    // 客户管理页若正打开此客户，避免之后保存时用旧表单覆盖
    if (editingCustomerId === updated.id) fillCustomerForm(updated);
    renderToday();
    showToast("已保存跟进记录");
  }

  function initToday() {
    const root = document.getElementById("todayWorkspace");
    // 在首页按 ⌘P 时先切回单据，打印版式保持原样
    window.addEventListener("beforeprint", () => {
      if (currentView === "today" && !document.body.classList.contains("print-catalog-mode")) switchView("sheet");
    });
    document.getElementById("wbSearch").addEventListener("input", renderWbResults);
    document.addEventListener("keydown", e => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        switchView("today");
        document.getElementById("wbSearch").select();
      }
    });
    root.addEventListener("click", e => {
      const b = e.target.closest("[data-act]");
      if (!b) return;
      const card = b.closest(".wb-card");
      const act = b.dataset.act;
      if (act === "open") { card.classList.toggle("open"); card.querySelector('[data-f="text"]')?.focus(); return; }
      if (act === "note") return saveTodayNote(card);
      if (act === "draft") return draftForCustomer(card);
      if (act === "cust") {
        const c = customersCache.find(x => x.id === card.dataset.cust);
        if (c) { switchView("customer"); openCustomerEdit(c); }
        return;
      }
      if (act === "doc") return loadDocRecordToSheet(card.dataset.doc);
      const p = productsCache.find(x => x.id === card.dataset.prod);
      if (!p) return;
      if (act === "en") copyTextWithFallback(`${p.model}\n${getCatalogEnglishDesc(p)}`.trim());
      if (act === "cn") copyTextWithFallback([p.model, p.category, ...(p.components || []).map(c => c.cn).filter(Boolean)].filter(Boolean).join("\n"));
      if (act === "media") openMediaModal(p.id);
      if (act === "add") { switchView("sheet"); insertProductToSheet(p); }
    });
  }

  /* ===== 公司设置 / 聊天翻译 / 快速报价 ===== */
  /* COMPANY-START */
  const DEFAULT_COMPANY = {name: "", address: "", contact: "", tel: "", bankAccName: "", bankAccNo: "", bankName: "", bankCode: "", bankAddr: "", nameCn: "", business: "", prefix: ""};
  /* COMPANY-END */
  const COMPANY_KEY = "trade_company_v1";

  function getCompany() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(COMPANY_KEY) || "{}") || {}; } catch (e) {}
    return { ...DEFAULT_COMPANY, ...saved };
  }
  function companyIntro() {
    const c = getCompany();
    return `${c.nameCn || c.name || "一家中国外贸公司"}${c.business ? "，主营" + c.business : ""}${c.contact ? "，业务负责人 " + c.contact : ""}`;
  }
  function currentLogoDataUrl() {
    const svg = document.querySelector(".header .logo-box svg");
    return svg ? "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(svg)) : "";
  }
  function applyCompanyToDOM() {
    const logo = getCompany().logo;
    if (/^data:image\//.test(logo || "")) {
      document.querySelector(".header .logo-box").innerHTML = `<img src="${escapeHtml(logo)}" width="48" height="48" alt="Logo">`;
    }
    const f = companyFields(getCompany());
    Object.keys(f).forEach(k => {
      const el = document.querySelector(`[data-field="${k}"]`);
      if (el && (!state.fields || state.fields[k] === undefined)) el.innerHTML = f[k];
    });
    const sub = document.getElementById("catSubtitleInput");
    if (sub) sub.value = getCompany().name;
  }
  function saveCompany(data) {
    try { localStorage.setItem(COMPANY_KEY, JSON.stringify({ ...getCompany(), ...data })); } catch (e) { showToast("保存失败：浏览器存储已满"); return false; }
    Object.assign(state.fields, companyFields(getCompany()));
    applyFieldsToDOM();
    saveState();
    return true;
  }

  const COMPANY_FORM = [["name", "公司英文名（单据抬头）"], ["nameCn", "公司中文名"], ["address", "公司地址（英文）"], ["contact", "联系人"], ["tel", "电话 / WhatsApp"],
    ["business", "主营产品（给 AI 参考）"], ["prefix", "单号前缀（如 LY）"], ["bankAccName", "收款户名"], ["bankAccNo", "收款账号"], ["bankName", "开户银行"], ["bankCode", "SWIFT / 银行代码"], ["bankAddr", "银行地址"]];

  function openCompanyDialog() {
    const dlg = document.getElementById("coDlg");
    const c = getCompany();
    COMPANY_FORM.forEach(([k]) => { dlg.querySelector(`[name="${k}"]`).value = c[k] || ""; });
    dlg.showModal();
  }

  async function translateText(btn, mode) {
    const input = document.getElementById(mode === "in" ? "trIn" : "trOut").value.trim();
    const out = document.getElementById(mode === "in" ? "trInResult" : "trOutResult");
    if (!input) { showToast("请先输入要翻译的内容"); return; }
    setBtnLoading(btn, true, "翻译中...");
    try {
      if (mode === "in") {
        const res = await callAiChat("你是外贸沟通翻译。把客户原话准确翻成简体中文，不要增删内容。然后分两行写出「对方在问什么」和「建议回复要点」。不要替卖方承诺价格或交期。用纯文本。", input, { tier: "pro", temperature: 0.2 });
        out.textContent = res.content.trim();
      } else {
        document.getElementById("trBack").textContent = "";
        out.value = "";
        // 扩展里和 WhatsApp 用同一套翻译规则，中文含义随译文一起返回
        if (typeof chrome !== "undefined" && chrome.runtime?.id) {
          const shared = await chrome.runtime.sendMessage({ type: "EVAL_TRANSLATE", draftText: input });
          if (!shared?.ok) throw new Error(shared?.error || "扩展没有响应");
          out.value = shared.translation;
          document.getElementById("trBack").textContent = shared.meaning ? "回译核对：\n" + shared.meaning : "";
          return;
        }
        const res = await callAiChat("把用户的中文翻成地道、礼貌、简洁的外贸英文（适合 WhatsApp）。只输出英文译文。不得添加原文没有的价格、数量、日期或承诺。", input, { tier: "pro", temperature: 0.2 });
        out.value = res.content.trim();
        // 回译单独请求，只给英文，才能真正起到核对作用
        const back = await callAiChat("把下面的英文逐句直译成简体中文，只输出译文。", out.value, { temperature: 0, appendGlossary: false });
        document.getElementById("trBack").textContent = "回译核对：\n" + back.content.trim();
      }
    } catch (e) {
      if (e.code !== "NO_API_KEY") showToast("翻译失败：" + (e.message || e));
    } finally {
      setBtnLoading(btn, false);
    }
  }

  let quickQuotePending = false;
  function startQuickQuote() {
    quickQuotePending = true;
    openAiModal("parse");
  }
  function prepareQuickQuote() {
    if (!quickQuotePending) return;
    const dirty = htmlToPlainText(state.fields.buyerName) || state.items.some(i => i.model || i.desc || i.qty || i.price);
    if (dirty && !confirm("当前单据里还有内容。\n确定：新开一张报价单（未归档的内容会清掉）\n取消：把识别结果追加到当前单据")) return;
    state = createBlankState(true);
    state.docType = "QT";
    applyFieldsToDOM();
    syncDocTypeUI(true);
    state.fields.piNo = generateNextDocNo();
    const no = document.getElementById("piNoSpan");
    if (no) no.textContent = state.fields.piNo;
    renderItems();
    saveState();
  }

  // 从聊天侧边栏带过来的选品和数量
  window.wbStartQuote = (items, currency) => {
    const dirty = htmlToPlainText(state.fields.buyerName) || state.items.some(i => i.model || i.desc || i.qty || i.price);
    if (dirty && !confirm("当前单据里还有内容。\n确定：新开一张报价单（未归档的内容会清掉）\n取消：把这些产品追加到当前单据")) {
      switchView("sheet");
    } else {
      state = createBlankState(true);
      state.docType = "QT";
      state.currency = currency === "USD" ? "USD" : "CNY";
      applyFieldsToDOM();
      syncDocTypeUI(true);
      state.fields.piNo = generateNextDocNo();
      const no = document.getElementById("piNoSpan");
      if (no) no.textContent = state.fields.piNo;
      switchView("sheet");
    }
    items.forEach(({ id, qty, price, parts = [], counts = {} }) => {
      const prod = productsCache.find(p => p.id === id);
      if (!prod) return;
      insertProductToSheet(prod);
      const row = state.items[state.items.length - 1];
      row.qty = String(qty);
      // 单据是美元时按工作台汇率换算（追加到已有单据时以单据币种为准）
      const convert = value => state.currency === "USD" ? Number(value) / getFxRate() : Number(value);
      if (price) row.price = convert(price).toFixed(2);
      if (!parts.length && row.cost) row.cost = convert(row.cost).toFixed(2);
      if (!parts.length) return;
      // 只保留客户选中的部件
      const picked = (prod.components || []).filter(c => parts.includes(String(c.name || "").trim()));
      row.desc = parts.map(name => `${name} × ${counts[name] || 1}`).join("\n");
      row.cost = picked.length && picked.every(c => parseFloat(c.cost) >= 0)
        ? convert(picked.reduce((sum, c) => sum + parseFloat(c.cost) * (counts[String(c.name).trim()] || 1), 0)).toFixed(2) : "";
    });
    renderItems();
    saveState();
  };

  // 侧边栏记了跟进后，回到工作台时读最新的客户数据
  // 侧边栏和工作台能同时可见，所以点回页面（focus）时也要读
  async function reloadCustomers() {
    if (document.visibilityState !== "visible" || !dbPromise) return;
    const before = customersCache.find(c => c.id === editingCustomerId);
    customersCache = (await dbGetAll("customers")).map(normalizeCustomer).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    const after = customersCache.find(c => c.id === editingCustomerId);
    // 打开着的客户表单：日期没被手动改过就换成新的，避免保存时盖回去
    const dateInput = document.getElementById("cNextFollow");
    if (before && after && dateInput.value === (before.nextFollowAt || "")) dateInput.value = after.nextFollowAt || "";
    if (after && currentView === "customer") renderCustomerFollowups(after.followups);
    if (currentView === "today") renderToday();
  }
  document.addEventListener("visibilitychange", reloadCustomers);
  window.addEventListener("focus", reloadCustomers);

  function initBatch2() {
    applyCompanyToDOM();
    const dlg = document.getElementById("coDlg");
    dlg.querySelector(".co-grid").innerHTML = COMPANY_FORM.map(([k, label]) => `<label>${label}<input name="${k}"></label>`).join("");
    document.getElementById("btnCompany").addEventListener("click", openCompanyDialog);
    document.getElementById("coCancel").addEventListener("click", () => dlg.close());
    document.getElementById("coSave").addEventListener("click", () => {
      const data = {};
      COMPANY_FORM.forEach(([k]) => { data[k] = dlg.querySelector(`[name="${k}"]`).value.trim(); });
      if (saveCompany(data)) { dlg.close(); showToast("公司信息已保存，单据和画册会使用新信息"); }
    });
    document.getElementById("btnTrIn").addEventListener("click", e => translateText(e.currentTarget, "in"));
    document.getElementById("btnTrOut").addEventListener("click", e => translateText(e.currentTarget, "out"));
    document.getElementById("btnTrCopy").addEventListener("click", () => {
      const v = document.getElementById("trOut").value && document.getElementById("trOutResult").value;
      if (v) copyTextWithFallback(v); else showToast("还没有英文译文");
    });
    // 中文一改，旧译文就作废，避免复制到过期内容
    document.getElementById("trOut").addEventListener("input", () => {
      document.getElementById("trOutResult").value = "";
      document.getElementById("trBack").textContent = "";
    });
    document.getElementById("btnHomeProduct").addEventListener("click", () => { switchView("catalog"); document.getElementById("cwBtnNewProduct").click(); });
    document.getElementById("btnHomeTranslate").addEventListener("click", () => openAiModal("translate"));
    document.getElementById("btnHomeQuote").addEventListener("click", startQuickQuote);
    if (!getCompany().name) openCompanyDialog();
  }

  function draftForCustomer(card) {
    const name = card.querySelector("b").textContent;
    const info = card.querySelector(".grow").childNodes[1].textContent.trim();
    const box = document.getElementById("trOut");
    box.value = info.startsWith("待收款") ? `您好，想和您确认一下尾款的付款安排，方便告知预计哪天付款吗？` : `您好，之前给您发的报价您看过了吗？有任何问题可以随时告诉我。`;
    box.dispatchEvent(new Event("input"));
    openAiModal("translate");
    showToast(`已为「${name}」填好中文草稿，可修改后翻译`);
  }

  window.wbReady = init().then(() => { initToday(); initBatch2(); switchView("today"); });
