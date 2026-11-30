"use strict";
/** Warm the game selected in the menu within one page's background budget. */
WorkTimeApp.services.gamePrefetch = (() => {
  const budget = 384 * 1024;
  const lifetime = new AbortController();
  const completed = new Set();
  let remaining = budget;
  let selected = null;
  let running = false;

  function canWarm() {
    const connection = navigator.connection;
    return (
      /^https?:$/.test(location.protocol) &&
      navigator.onLine !== false &&
      !connection?.saveData &&
      !["slow-2g", "2g"].includes(connection?.effectiveType) &&
      !document.hidden &&
      !lifetime.signal.aborted
    );
  }

  async function drain() {
    if (running) return;
    running = true;
    const { assets, backgroundActivity } = WorkTimeApp.services;
    const options = { signal: lifetime.signal };
    try {
      while (selected) {
        const job = selected;
        const { game, isCurrent } = job;
        const current = () => selected === job && isCurrent() && canWarm();
        try {
          for (const file of [...game.rules, game.style, game.source]) {
            await backgroundActivity.whenIdle(options);
            await assets.whenIdle(options);
            await backgroundActivity.whenIdle(options);
            if (!current()) break;
            // Count every admitted job, including a partial or failed download.
            if (!job.admitted) {
              if (game.prefetchBytes > remaining) break;
              remaining -= game.prefetchBytes;
              job.admitted = true;
            }
            await assets.prefetch(file, file.endsWith(".css"));
            if (file === game.source) completed.add(game.id);
          }
        } catch {
          // The loader evicts failed hints so a later selection can retry.
        } finally {
          if (selected === job) selected = null;
        }
      }
    } finally {
      running = false;
    }
  }

  window.addEventListener("pagehide", () => lifetime.abort(), { once: true });
  return {
    select(id, isCurrent) {
      if (selected?.game.id === id) return;
      selected = null;
      if (!canWarm() || completed.has(id)) return;
      const game = WorkTimeApp.games
        .resources()
        .find((entry) => entry.id === id);
      if (!game?.prefetchBytes || game.prefetchBytes > remaining) return;
      selected = { game, isCurrent, admitted: false };
      void drain();
    },
    cancel() {
      selected = null;
    },
  };
})();
