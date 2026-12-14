// 外贸参谋：整理好问题 → 复制 → 打开官方网页版，由你粘贴发送
(function () {
  const { advisorPrompt, SCENES } = WorkbenchAssist;
  const byId = id => document.getElementById(id);
  const say = (text, isError) => {
    byId("advStatus").textContent = text;
    byId("advStatus").classList.toggle("error", Boolean(isError));
  };

  for (const [key, [label]] of Object.entries(SCENES)) byId("advScene").add(new Option(label, key));

  byId("advPick").addEventListener("click", async () => {
    try {
      const res = await wbToChat({ type: "WB_SELECTION" });
      byId("advText").value = res.text;
      say(res.text ? "" : "聊天里没有找到文字，请手动粘贴", !res.text);
    } catch (error) {
      say(error.message, true);
    }
  });

  async function ask(url, name) {
    const biz = await chrome.storage.local.get(["bizProducts", "bizMarkets", "bizTerms"]);
    const prompt = advisorPrompt(byId("advScene").value, byId("advText").value, biz);
    byId("advPreview").textContent = prompt;
    try {
      await navigator.clipboard.writeText(prompt);
    } catch (error) {
      say("复制失败，请手动复制下面的文字", true);
      return;
    }
    say(`问题已复制。在打开的${name}页面按 ⌘V，发送前看一眼有没有客户隐私`);
    chrome.tabs.create({ url });
  }
  byId("advDeepseek").addEventListener("click", () => ask("https://chat.deepseek.com/", " DeepSeek "));
  byId("advDoubao").addEventListener("click", () => ask("https://www.doubao.com/chat/", "豆包"));
})();
