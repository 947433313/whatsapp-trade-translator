// AI 回复里取出英文和中文含义
(function (root) {
  function parseDraftResult(text) {
    const raw = String(text || "").trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
    if (raw.startsWith("{")) {
      try {
        const data = JSON.parse(raw);
        if (data.english) return { translation: String(data.english).trim(), meaning: String(data.chinese || "").trim() };
      } catch (error) {
        // 下面统一报错
      }
      // 半截 JSON 绝不能写进输入框
      throw new Error("AI 返回的格式不对，请再点一次翻译。");
    }
    return { translation: raw.replace(/^["'“”]+|["'“”]+$/g, "").trim(), meaning: "" };
  }

  root.WorkbenchDraftResult = { parseDraftResult };
})(globalThis);
