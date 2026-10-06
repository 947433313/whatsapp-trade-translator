(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.WhatsAppTranslatorDomScheduler = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function createDomChangeScheduler(callback, options = {}) {
    const delayMs = Math.max(0, Number.parseInt(options.delayMs, 10) || 80);
    let timer = null;

    function flush() {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      callback();
    }

    function schedule() {
      if (timer !== null) return;
      timer = setTimeout(flush, delayMs);
    }

    function cancel() {
      if (timer === null) return;
      clearTimeout(timer);
      timer = null;
    }

    return { schedule, flush, cancel };
  }

  return { createDomChangeScheduler };
});
