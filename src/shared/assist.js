// 侧边栏用的文字拼装：英文报价、参谋问题
(function (root) {
  const money = n => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  // 价格只用产品库或手填的（人民币）。*星号* 在 WhatsApp 里显示为粗体
  function quoteText(items, date = new Date(), { currency = "RMB", rate = 1 } = {}) {
    if (currency === "USD" && !(rate > 0)) throw new Error("请填写汇率");
    let total = 0;
    const blocks = items.map((item, index) => {
      // 价格按人民币录入；美元单价先换算成两位小数，金额按它计算
      const price = currency === "USD" ? Math.round(parseFloat(item.price) / rate * 100) / 100 : parseFloat(item.price);
      const qty = Number(item.qty);
      if (!(price > 0)) throw new Error(`${item.model} 缺价格，请先在工作台填写卖价`);
      if (!Number.isInteger(qty) || qty <= 0) throw new Error(`${item.model} 请填数量`);
      const amount = Math.round(price * 100) * qty / 100;
      total += amount;
      const unit = String(item.unit || "PCS").toUpperCase();
      const pcs = parseInt(item.pcsPerCtn, 10);
      const cartons = pcs > 0 && qty % pcs === 0 ? ` = ${qty / pcs} CTN` : "";
      return [
        `*${index + 1}. ${item.model}*`,
        ...(item.parts || []).map(name => `• ${name.replace(/\s+/g, " ")}${item.counts?.[name] > 1 ? ` × ${item.counts[name]}` : ""}`),
        "",
        `Unit price: ${currency} ${money(price)} / ${unit}`,
        `Quantity: ${qty.toLocaleString("en-US")} ${unit}${cartons}`,
        pcs > 0 ? `Packing: ${pcs} ${unit}/CTN` : null,
        `Amount: ${currency} ${money(amount)}`
      ].filter(line => line !== null).join("\n");
    });
    const day = date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
    return [`*QUOTATION*\nDate: ${day}`, ...blocks, `━━━━━━━━━━━━\n*TOTAL: ${currency} ${money(total)}*`].join("\n\n");
  }

  // 只写客户选中的部件；描述里其他的说明行保留
  function specFor(p, chosen, counts = {}) {
    const names = new Set((p.parts || []).map(x => x.name.trim().toLowerCase()));
    const extra = String(p.desc || "").split(/\r?\n/).map(l => l.trim())
      .filter(l => l && !names.has(l.replace(/\s*[×*]\s*\d+$/, "").trim().toLowerCase()));
    return [
      `Art No.: ${p.model}`,
      ...extra,
      ...chosen.map(name => `${name} × ${counts[name] || 1}`),
      p.pcsPerCtn ? `Packing: ${p.pcsPerCtn} ${String(p.unit || "PCS").toUpperCase()}/CTN` : ""
    ].filter(Boolean).join("\n");
  }

  // 所选部件卖价相加；有一个没填价就算不出来
  function partsPrice(parts, chosen, counts = {}) {
    const picked = (parts || []).filter(x => chosen.includes(x.name));
    if (!picked.length || picked.some(x => String(x.sell ?? "").trim() === "" || isNaN(parseFloat(x.sell)))) return "";
    return (picked.reduce((sum, x) => sum + Math.round(parseFloat(x.sell) * 100) * (counts[x.name] || 1), 0) / 100).toFixed(2);
  }

  function scrub(text) {
    return String(text || "")
      .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[邮箱]")
      .replace(/\+\d[\d\s()-]{6,}\d|\b\d{9,}\b/g, "[电话]");
  }

  const SCENES = {
    bargain: ["砍价怎么回", "客户在砍价。请分析对方的真实意图，并给我三种回复（守价、小让步换数量、换方案），每种给英文原文和中文意思。没有我的确认，不要编造价格。"],
    draft: ["读懂并起草回复", "请先用中文说清对方在问什么、有什么潜台词，再起草一条适合 WhatsApp 的英文回复，附中文意思。"],
    term: ["解释术语", "请用通俗中文解释下面内容里的外贸术语和缩写，说明对我（卖方）的费用和风险有什么影响。"],
    silent: ["客户不回了怎么跟", "这个客户没有回复了。请给我三条不同角度的英文跟进消息（附中文意思），并建议间隔几天发。"],
    market: ["市场注意事项", "请说明向客户所在国家出口这些产品要注意什么（认证、清关、付款风险、习惯）。不确定的地方请直说，并告诉我去哪里核实。"]
  };

  function advisorPrompt(scene, customerText, biz = {}) {
    const background = [
      biz.bizProducts && `经营产品：${biz.bizProducts}`,
      biz.bizMarkets && `主要客户国家：${biz.bizMarkets}`,
      biz.bizTerms && `常用交易条件：${biz.bizTerms}`
    ].filter(Boolean);
    return [
      "你是我的外贸参谋。我在中国义乌做外贸批发，请用简体中文回答，直接给可执行的建议。",
      ...background,
      "",
      (SCENES[scene] || SCENES.draft)[1],
      "",
      "客户的话 / 我的问题：",
      scrub(customerText).trim() || "（未提供）"
    ].join("\n");
  }

  root.WorkbenchAssist = { quoteText, specFor, partsPrice, advisorPrompt, scrub, SCENES };
})(globalThis);
