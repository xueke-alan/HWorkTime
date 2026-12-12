"use strict";

self.WorkTimeResourceScheduler = function createResourceScheduler(
  manifest,
  read,
  getOcrCacheUntil = async () => 0,
) {
  const ready = new Map();
  const settled = new Set();
  const deferred = new Set();
  const selected = new Set();
  const inFlight = new Map();
  const scheduledOcr = Object.keys(manifest.resources).filter(
    (id) => manifest.resources[id].ocrWindow,
  );
  const featureOrder = Object.keys(manifest.features).sort(
    (a, b) =>
      (manifest.features[b].prefetchPriority || 0) -
      (manifest.features[a].prefetchPriority || 0),
  );
  let running;
  let plans;
  let ocrCacheUntil = 0;

  function plan(tier, retained = false) {
    const enabled = [...ready.values()];
    const languages = new Set(enabled.map(({ locale }) => locale));
    const histories = new Set(enabled.map(({ history }) => history));
    const development = enabled.some((page) => page.development);
    const order = new Set([...selected, ...featureOrder]);
    const needs = new Set();
    for (const feature of order) {
      const group = manifest.features[feature];
      if (
        !group ||
        Boolean(group.retain) !== retained ||
        (group.development && !development)
      )
        continue;
      if (retained && group.prefetch?.includes(group.archive))
        needs.add(group.archive);
      for (const id of group.prefetch || []) {
        const spec = manifest.resources[id];
        if (spec.locale && !languages.has(spec.locale)) continue;
        if (spec.currentHistory && !histories.has(id)) continue;
        if (tier === undefined || spec.tier === tier) needs.add(id);
      }
    }
    const items = [...needs];
    if (tier !== 3) return items;
    const regular = items.filter((id) => !manifest.resources[id].gameModel);
    const models = items.filter((id) => manifest.resources[id].gameModel);
    models.sort(
      (a, b) => manifest.resources[a].bytes - manifest.resources[b].bytes,
    );
    return [...regular, ...models];
  }

  async function warm(id) {
    for (let attempt = 0; attempt < 2 && ready.size; attempt++) {
      try {
        const open = () => read(id);
        const result = await (heavy(id) && navigator.locks
          ? navigator.locks.request("worktime-resource-heavy", open)
          : open());
        void result.response.body?.cancel();
        if (await result.saved) {
          settled.add(id);
          return;
        }
      } catch {
        // Defer after a bounded number of attempts and retry when a page comes online.
      }
    }
    if (ready.size) deferred.add(id);
  }

  function heavy(id) {
    const spec = manifest.resources[id];
    return spec.tier === 3 || spec.bytes > 1024 * 1024 || spec.format === "zip";
  }

  async function drain() {
    while (ready.size || inFlight.size) {
      const until = scheduledOcr.length ? await getOcrCacheUntil() : 0;
      if (until !== ocrCacheUntil) {
        ocrCacheUntil = until;
        for (const id of scheduledOcr) {
          settled.delete(id);
          deferred.delete(id);
        }
      }
      // Page and feature changes invalidate the order. A finished download
      // only changes which entries in that order are outstanding.
      plans ??= {
        retained: plan(undefined, true),
        second: plan(2),
        third: plan(3),
      };
      const outstanding = (id) => !settled.has(id) && !deferred.has(id);
      const second = plans.second.filter(outstanding);
      const pending = [
        ...plans.retained.filter(outstanding),
        ...(until ? scheduledOcr.filter(outstanding) : []),
        ...(second.length ? second : plans.third.filter(outstanding)),
      ];
      const limit = [...ready.values()].some((page) => !page.slow) ? 2 : 1;
      const busyHeavy = () => [...inFlight.keys()].some(heavy);
      for (const id of pending) {
        if (!ready.size || inFlight.size >= limit) break;
        if (inFlight.has(id) || (heavy(id) && busyHeavy())) continue;
        const task = warm(id).finally(() => inFlight.delete(id));
        inFlight.set(id, task);
      }
      if (!inFlight.size) return;
      await Promise.race(inFlight.values());
    }
  }

  function run() {
    plans = undefined;
    running ||= (async () => {
      try {
        // A page can become visible after drain returns but before this
        // continuation runs. Keep its work in the same shared promise.
        do {
          await drain();
        } while (ready.size && !plans);
      } finally {
        running = undefined;
      }
    })();
    return running;
  }

  return {
    page(id, state) {
      if (state.retry) deferred.clear();
      if (state.visible) ready.set(id, state);
      else ready.delete(id);
      return run();
    },
    prioritize(id) {
      if (Object.hasOwn(manifest.features, id)) selected.add(id);
      return run();
    },
  };
};
