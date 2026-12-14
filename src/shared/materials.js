(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.WhatsAppTranslatorMaterials = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const DEFAULT_MATERIAL_LIBRARY = {
    lastTab: "phrases",
    phrases: [
      {
        id: "phrase-stock",
        type: "phrase",
        title: "确认库存",
        category: "常用",
        body: "Let me check the stock first and get back to you shortly.",
        note: "客户问库存、型号时使用",
        useCount: 0,
        lastUsedAt: 0
      },
      {
        id: "phrase-price",
        type: "phrase",
        title: "确认报价",
        category: "报价",
        body: "Sure, I’ll confirm the best price for you and send it over.",
        note: "客户询价时使用",
        useCount: 0,
        lastUsedAt: 0
      },
      {
        id: "phrase-catalog",
        type: "phrase",
        title: "发送资料",
        category: "资料",
        body: "I’ll send you the product details and pictures for reference.",
        note: "准备发图片或文件前使用",
        useCount: 0,
        lastUsedAt: 0
      }
    ],
    imageGroups: [
      {
        id: "image-sample",
        type: "imageGroup",
        title: "产品图片组示例",
        category: "产品",
        note: "到设置页添加你的产品图片",
        files: [],
        isPlaceholder: true,
        useCount: 0,
        lastUsedAt: 0
      }
    ],
    fileGroups: [
      {
        id: "file-sample",
        type: "fileGroup",
        title: "报价单文件组示例",
        category: "报价",
        note: "到设置页添加 PDF、Excel、说明书等文件",
        files: [],
        isPlaceholder: true,
        useCount: 0,
        lastUsedAt: 0
      }
    ]
  };

  const VALID_TABS = new Set(["phrases", "images", "files"]);

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function makeId(prefix) {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }

  function normalizeText(value, fallback = "") {
    const text = String(value || "").replace(/\s+/g, " ").trim();
    return text || fallback;
  }

  function normalizeBody(value) {
    return String(value || "").replace(/\r\n/g, "\n").trim();
  }

  function normalizeCount(value) {
    const count = Number.parseInt(value, 10);
    return Number.isFinite(count) && count > 0 ? count : 0;
  }

  function normalizeTimestamp(value) {
    const timestamp = Number.parseInt(value, 10);
    return Number.isFinite(timestamp) && timestamp > 0 ? timestamp : 0;
  }

  function normalizeFileRecord(file, fallbackPrefix) {
    const name = normalizeText(file?.name);
    const dataUrl = String(file?.dataUrl || "").trim();
    if (!name || !dataUrl.startsWith("data:")) return null;
    return {
      id: normalizeText(file.id, makeId(fallbackPrefix)),
      name,
      mimeType: normalizeText(file.mimeType, "application/octet-stream"),
      dataUrl,
      size: Math.max(0, Number.parseInt(file.size, 10) || 0)
    };
  }

  function normalizePhrase(item) {
    const title = normalizeText(item?.title);
    const body = normalizeBody(item?.body);
    if (!title || !body) return null;
    return {
      id: normalizeText(item.id, makeId("phrase")),
      type: "phrase",
      title,
      category: normalizeText(item.category, "常用"),
      body,
      note: normalizeText(item.note),
      pinned: item.pinned === true,
      useCount: normalizeCount(item.useCount),
      lastUsedAt: normalizeTimestamp(item.lastUsedAt)
    };
  }

  function normalizeGroup(item, type) {
    const title = normalizeText(item?.title);
    if (!title) return null;
    const isImageGroup = type === "imageGroup";
    const files = Array.isArray(item.files)
      ? item.files.map((file) => normalizeFileRecord(file, isImageGroup ? "image" : "file")).filter(Boolean)
      : [];
    const isPlaceholder = item.isPlaceholder === true && files.length === 0;
    if (!files.length && !isPlaceholder) return null;
    return {
      id: normalizeText(item.id, makeId(isImageGroup ? "image-group" : "file-group")),
      type,
      title,
      category: normalizeText(item.category, isImageGroup ? "图片" : "文件"),
      note: normalizeText(item.note),
      files,
      isPlaceholder,
      useCount: normalizeCount(item.useCount),
      lastUsedAt: normalizeTimestamp(item.lastUsedAt)
    };
  }

  function normalizeList(source, defaultList, normalizer) {
    if (!Array.isArray(source)) return clone(defaultList);
    return source.map(normalizer).filter(Boolean);
  }

  function normalizeMaterialLibrary(source = {}) {
    const library = source && typeof source === "object" ? source : {};
    return {
      lastTab: VALID_TABS.has(library.lastTab) ? library.lastTab : DEFAULT_MATERIAL_LIBRARY.lastTab,
      phrases: normalizeList(library.phrases, DEFAULT_MATERIAL_LIBRARY.phrases, normalizePhrase),
      imageGroups: normalizeList(
        library.imageGroups,
        DEFAULT_MATERIAL_LIBRARY.imageGroups,
        (item) => normalizeGroup(item, "imageGroup")
      ),
      fileGroups: normalizeList(
        library.fileGroups,
        DEFAULT_MATERIAL_LIBRARY.fileGroups,
        (item) => normalizeGroup(item, "fileGroup")
      )
    };
  }

  function sortMaterialItems(items) {
    return Array.from(items || []).sort((a, b) => {
      const pinDelta = Number(b.pinned === true) - Number(a.pinned === true);
      if (pinDelta) return pinDelta;
      const useDelta = normalizeCount(b.useCount) - normalizeCount(a.useCount);
      if (useDelta) return useDelta;
      const timeDelta = normalizeTimestamp(b.lastUsedAt) - normalizeTimestamp(a.lastUsedAt);
      if (timeDelta) return timeDelta;
      return String(a.title || "").localeCompare(String(b.title || ""), "zh-Hans-CN");
    });
  }

  function collectionNameForType(type) {
    if (type === "phrase") return "phrases";
    if (type === "imageGroup") return "imageGroups";
    if (type === "fileGroup") return "fileGroups";
    return "";
  }

  function registerMaterialUse(source, type, id, timestamp = Date.now()) {
    const library = normalizeMaterialLibrary(source);
    const collectionName = collectionNameForType(type);
    if (!collectionName || !id) return library;
    library[collectionName] = library[collectionName].map((item) => {
      if (item.id !== id) return item;
      return {
        ...item,
        useCount: normalizeCount(item.useCount) + 1,
        lastUsedAt: normalizeTimestamp(timestamp) || Date.now()
      };
    });
    return library;
  }

  return {
    DEFAULT_MATERIAL_LIBRARY,
    makeId,
    normalizeMaterialLibrary,
    registerMaterialUse,
    sortMaterialItems
  };
});
