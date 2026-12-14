// 聊天旁记跟进：直接写进工作台的客户库
(function () {
  const byId = id => document.getElementById(id);
  const say = (text, isError) => {
    byId("fuStatus").textContent = text;
    byId("fuStatus").classList.toggle("error", Boolean(isError));
  };
  const request = req => new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const pad = n => String(n).padStart(2, "0");
  const day = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const newId = prefix => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  let customers = [];

  async function withStore(mode, work) {
    const db = await request(indexedDB.open("TradeWorkbenchDB"));
    try {
      if (!db.objectStoreNames.contains("customers")) throw new Error("请先打开一次工作台（点扩展图标）");
      return await request(work(db.transaction("customers", mode).objectStore("customers")));
    } finally {
      db.close();
    }
  }

  // 工作台不允许只差大小写的同名客户，这里按同样规则认人
  const findByName = name => customers.find(c => String(c.name || "").trim().toLowerCase() === name.trim().toLowerCase());

  function showHistory() {
    const found = findByName(byId("fuName").value);
    byId("fuHistory").textContent = found
      ? [found.nextFollowAt && `下次跟进：${found.nextFollowAt}`, ...(found.followups || []).slice(0, 5).map(f => `${f.time}  ${f.text}`)].filter(Boolean).join("\n") || "还没有跟进记录"
      : byId("fuName").value.trim() ? "新客户，保存时会自动建档" : "";
  }

  async function load() {
    try {
      customers = await withStore("readonly", store => store.getAll());
      byId("fuList").replaceChildren(...customers.map(c => new Option(c.name)));
      showHistory();
    } catch (error) {
      say(error.message, true);
    }
  }

  // 记一笔跟进；客户不存在就建档。stage 只把「新询盘」往前推
  async function addFollowup(name, text, date, stage) {
    await load();
    const old = findByName(name) || { id: newId("cust"), name: name.trim(), stage: "新询盘", followups: [] };
    const now = new Date();
    const time = `${day(now)} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
    await withStore("readwrite", store => store.put({
      ...old,
      stage: stage && (old.stage || "新询盘") === "新询盘" ? stage : old.stage,
      followups: text ? [{ id: newId("fu"), time, text }, ...(old.followups || [])] : (old.followups || []),
      nextFollowAt: date || (old.nextFollowAt > day(now) ? old.nextFollowAt : ""),
      updatedAt: now.getTime()
    }));
    await load();
    return old.name;
  }

  window.wbRecordQuote = (name, summary) => {
    const later = new Date();
    later.setDate(later.getDate() + 3);
    return addFollowup(name, summary, day(later), "已报价");
  };

  byId("fuName").addEventListener("input", showHistory);
  byId("fuSave").addEventListener("click", async () => {
    const name = byId("fuName").value.trim();
    const text = byId("fuText").value.trim();
    const date = byId("fuDate").value;
    if (!name) return say("请选择或填写客户名", true);
    if (!text && !date) return say("请写一句跟进内容，或选下次日期", true);
    try {
      await addFollowup(name, text, date);
      byId("fuText").value = "";
      byId("fuDate").value = "";
      say("已保存，到期那天工作台首页会提醒");
    } catch (error) {
      say(error.message, true);
    }
  });
  window.wbLoadCustomers = load;
})();
