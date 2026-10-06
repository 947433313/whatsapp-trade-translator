(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.WhatsAppTranslatorSpaceTrigger = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function createTripleSpaceTracker(options) {
    const windowMs = Number(options && options.windowMs) || 1200;
    let count = 0;
    let firstTime = 0;

    function reset() {
      count = 0;
      firstTime = 0;
    }

    function recordKey(event) {
      if (!event || event.key !== " ") {
        reset();
        return false;
      }

      const now = Number(event.timeStamp) || Date.now();
      if (!firstTime || now - firstTime > windowMs) {
        firstTime = now;
        count = 1;
        return false;
      }

      count += 1;
      if (count >= 3) {
        reset();
        return true;
      }

      return false;
    }

    return {
      recordKey,
      reset
    };
  }

  return {
    createTripleSpaceTracker
  };
});
