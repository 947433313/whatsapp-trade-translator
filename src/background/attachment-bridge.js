// Self-contained: serialized by chrome.scripting into the WhatsApp page world.
function transferWhatsAppAttachment(records, kind, expectedEditorLabel) {
  if (expectedEditorLabel && document.querySelector('footer [contenteditable="true"]')?.getAttribute("aria-label") !== expectedEditorLabel) {
    return { ok: false, error: "聊天已切换，已取消本次上传。" };
  }
  const labels = kind === "image"
    ? ["相片和影片", "照片和视频", "照片和影片", "Photos & videos", "Photos and videos"]
    : ["文件", "文档", "Document", "Documents"];
  const menus = Array.from(document.querySelectorAll('[role="menuitem"]')).filter((node) => {
    const label = (node.getAttribute("aria-label") || node.textContent || "").trim();
    const rect = node.getBoundingClientRect();
    return labels.includes(label) && rect.width > 0 && rect.height > 0;
  });
  if (menus.length !== 1) return { ok: false, error: "没有找到唯一的照片或文件菜单，请打开附件菜单后重试。" };
  if (!["image", "file"].includes(kind) || !Array.isArray(records) || !records.length) {
    return { ok: false, error: "素材参数无效。" };
  }
  try {
    const transfer = new DataTransfer();
    for (const record of records) {
      const match = /^data:([^;,]*);base64,([A-Za-z0-9+/=\s]+)$/.exec(record.dataUrl || "");
      if (!match || !record.name) throw new Error("素材数据损坏，请重新添加。 ");
      const type = match[1] || record.mimeType || "application/octet-stream";
      if (kind === "image" && !type.startsWith("image/")) throw new Error("图片组中包含非图片文件。 ");
      const bytes = Uint8Array.from(atob(match[2]), (char) => char.charCodeAt(0));
      transfer.items.add(new File([bytes], record.name, { type }));
    }
    const proto = HTMLInputElement.prototype;
    const clickDescriptor = Object.getOwnPropertyDescriptor(proto, "click");
    const pickerDescriptor = Object.getOwnPropertyDescriptor(proto, "showPicker");
    let captured = null;
    // Capture only the synchronous chooser invoked by this exact menu action.
    // No timer, global event listener, or persistent prototype modification.
    const capture = function () {
      if (this.type === "file" && !captured) captured = this;
    };
    try {
      Object.defineProperty(proto, "click", { configurable: true, writable: true, value: capture });
      Object.defineProperty(proto, "showPicker", { configurable: true, writable: true, value: capture });
      menus[0].click();
    } finally {
      if (clickDescriptor) Object.defineProperty(proto, "click", clickDescriptor);
      else delete proto.click;
      if (pickerDescriptor) Object.defineProperty(proto, "showPicker", pickerDescriptor);
      else delete proto.showPicker;
    }
    if (!captured) throw new Error("照片或文件入口未提供选择器，未上传任何素材。 ");
    if (records.length > 1 && !captured.multiple) throw new Error("此入口不支持多选，已停止上传。 ");
    if (kind === "image" && !/image\//i.test(captured.accept)) throw new Error("照片入口类型不匹配，已停止上传。 ");
    if (kind === "file" && !["", "*", "*/*"].includes(captured.accept.trim())) throw new Error("文件入口类型不匹配，已停止上传。 ");
    const setter = Object.getOwnPropertyDescriptor(proto, "files")?.set;
    if (!setter) throw new Error("浏览器无法写入附件列表。 ");
    setter.call(captured, transfer.files);
    captured.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    captured.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
    return { ok: true, count: records.length };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}
