// 同一批句子用不同方式翻译，并排比较
(function () {
  const VARIANTS = [
    { name: "现在用的（快）", thinking: false },
    { name: "开启思考", thinking: true },
    { name: "更强模型 + 思考", model: "deepseek-v4-pro", thinking: true }
  ];
  const byId = id => document.getElementById(id);
  const cell = (tag, text) => {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  };
  let report = [];

  byId("head").append(cell("th", "中文原话"), ...VARIANTS.map(v => cell("th", v.name)));

  byId("run").addEventListener("click", async () => {
    const lines = byId("cases").value.split("\n").map(x => x.trim()).filter(Boolean);
    byId("run").disabled = true;
    byId("rows").replaceChildren();
    report = [];
    let done = 0;
    for (const line of lines) {
      const row = document.createElement("tr");
      row.append(cell("td", line));
      const cells = VARIANTS.map(() => row.appendChild(cell("td", "…")));
      byId("rows").append(row);
      const entry = [`原话：${line}`];
      await Promise.all(VARIANTS.map(async (variant, i) => {
        const started = Date.now();
        let res;
        try {
          res = await chrome.runtime.sendMessage({ type: "EVAL_TRANSLATE", draftText: line, model: variant.model, thinking: variant.thinking });
        } catch (error) {
          res = { ok: false, error: error.message };
        }
        const seconds = ((Date.now() - started) / 1000).toFixed(1);
        cells[i].textContent = res?.ok ? res.translation : `失败：${res?.error || "没有响应"}`;
        cells[i].append(cell("small", res?.ok ? `${res.meaning}（${seconds} 秒）` : ""));
        entry[i + 1] = `${variant.name}：${res?.ok ? `${res.translation} ｜ ${res.meaning} ｜ ${seconds}秒` : `失败 ${res?.error}`}`;
      }));
      report.push(entry.join("\n"));
      byId("progress").textContent = `${++done}/${lines.length}`;
    }
    byId("run").disabled = false;
  });

  byId("copy").addEventListener("click", () => navigator.clipboard.writeText(report.join("\n\n"))
    .then(() => { byId("progress").textContent = "已复制"; }));
})();
