// 产品库的搜索与规格文字（后台与测试共用）
(function (root) {
  function searchCatalog(products, query, limit = 20) {
    const words = String(query || "").toLowerCase().split(/\s+/).filter(Boolean);
    const list = (products || []).filter(p => p && p.model);
    const hits = list.filter(p => {
      const text = [p.model, p.category, p.desc, ...(p.components || []).flatMap(c => [c.name, c.cn])].join(" ").toLowerCase();
      return words.every(w => text.includes(w));
    });
    return hits.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, limit);
  }

  // 发给客户的英文规格。不含价格和成本
  function specText(p) {
    const desc = String(p.desc || "").trim() ||
      (p.components || []).filter(c => c.type === "included" && c.name).map(c => `${c.name.trim()} × 1`).join("\n");
    const unit = String(p.unit || "PCS").toUpperCase();
    return [
      `Art No.: ${p.model}`,
      desc,
      p.pcsPerCtn ? `Packing: ${p.pcsPerCtn} ${unit}/CTN` : "",
      p.gw ? `G.W.: ${p.gw} kg/CTN` : "",
      p.cbm ? `Volume: ${p.cbm} CBM/CTN` : ""
    ].filter(Boolean).join("\n");
  }

  root.WorkbenchCatalog = { searchCatalog, specText };
})(globalThis);
