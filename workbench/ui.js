// 只搬动现有按钮的位置，事件仍由原脚本处理
(function () {
  const byId = id => document.getElementById(id);
  function menu(className, label, ids) {
    const details = document.createElement("details");
    details.className = `menu ${className}`;
    const summary = document.createElement("summary");
    summary.textContent = label;
    const items = document.createElement("div");
    items.className = "menu-items";
    items.append(...ids.map(id => typeof id === "string" ? byId(id) : id).filter(Boolean));
    details.append(summary, items);
    items.addEventListener("click", () => { details.open = false; });
    return details;
  }

  const nav = document.createElement("nav");
  nav.id = "appNav";
  const brand = document.createElement("div");
  brand.className = "brand";
  brand.textContent = "外贸工作台";
  const whatsapp = [...document.querySelectorAll(".tpl-group .btn")].find(b => b.textContent === "WhatsApp 设置");
  nav.append(brand, document.querySelector(".view-switcher"),
    menu("nav-settings", "⚙ 设置", ["btnCompany", whatsapp, "btnExportBackup", "btnImportBackup"].filter(Boolean)));
  document.body.append(nav);
  byId("btnPrint").before(menu("more-menu", "更多 ▾", ["btnSaveTemplate", "btnDeleteTemplate", "btnUploadQr", "btnUploadStamp", "btnClear"]));
  document.addEventListener("click", e => {
    document.querySelectorAll("details.menu[open]").forEach(d => { if (!d.contains(e.target)) d.open = false; });
  });
})();
