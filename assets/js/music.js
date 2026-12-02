"use strict";
/** The calendar starts without loading the listening room or touching music storage. */
WorkTimeApp.ui.music = (() => {
  let pending = null;
  const loader = {
    refresh() {},
    async open(options) {
      const entry = document.getElementById("musicOpen");
      if (entry) entry.dataset.secondaryEntry = "music";
      let current = () => true;
      WorkTimeApp.ui.secondaryControllers.request(
        [],
        (valid) => {
          current = valid;
        },
        entry,
      );
      try {
        if (!pending)
          pending = WorkTimeApp.ui
            .loadFeature("music", {
              validate: () => WorkTimeApp.ui.music !== loader,
            })
            .catch((error) => {
              pending = null;
              throw error;
            });
        await pending;
        if (!current() || options?.valid?.() === false) return;
        if (WorkTimeApp.ui.music === loader)
          throw Error("Player did not initialize");
        await WorkTimeApp.ui.music.open(options);
      } catch {
        if (entry && current() && options?.valid?.() !== false) {
          entry.dataset.hint = "detail";
          entry.dataset.hintText = WorkTimeApp.ui.musicText("loadFailed");
          entry.setAttribute("aria-label", entry.dataset.hintText);
        }
      }
    },
  };
  return loader;
})();
