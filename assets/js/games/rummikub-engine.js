"use strict";

WorkTimeApp.games.rummikubEngine = function ({ spawn, timers = globalThis }) {
  const ai = WorkTimeApp.games.rummikubAi;
  let worker = null;
  let pending = null;
  let sequence = 0;

  function close() {
    worker?.terminate();
    worker = null;
  }

  function cancel() {
    if (pending) {
      timers.clearTimeout(pending.timer);
      pending.stop?.();
      pending = null;
      close();
    }
  }

  function finish(job, actions, degraded) {
    if (pending !== job) return;
    timers.clearTimeout(job.timer);
    pending = null;
    job.done(actions, degraded);
  }

  function recover(job) {
    if (pending !== job || job.stop) return;
    timers.clearTimeout(job.timer);
    close();
    if (job.mode === "exact") {
      job.stop = ai.run(
        job.views,
        job.mode,
        (actions) => finish(job, actions, false),
        timers,
      );
    } else {
      finish(job, [ai.fallback(job.views[0])], true);
    }
  }

  function dispatch(job) {
    watch(job, job.mode === "exact" ? 3500 : 1100);
    try {
      worker.postMessage({ id: job.id, views: job.views, mode: job.mode });
    } catch {
      recover(job);
    }
  }

  function watch(job, duration) {
    timers.clearTimeout(job.timer);
    job.timer = timers.setTimeout(() => recover(job), duration);
  }

  function request(views, mode, done) {
    cancel();
    const job = { id: ++sequence, views, mode, done, timer: null, stop: null };
    pending = job;
    if (worker) {
      dispatch(job);
      return;
    }
    job.timer = timers.setTimeout(() => recover(job), 2000);
    Promise.resolve()
      .then(() => spawn(() => pending === job && !job.stop))
      .then(
        (instance) => {
          if (pending !== job || job.stop) {
            instance?.terminate();
            return;
          }
          if (!instance) {
            recover(job);
            return;
          }
          worker = instance;
          const failed = () => {
            if (worker !== instance) return;
            if (pending) recover(pending);
            else close();
          };
          instance.onerror = failed;
          instance.onmessageerror = failed;
          instance.onmessage = ({ data }) => {
            if (worker !== instance || pending?.id !== data?.id) return;
            if (data?.progress === true && pending.mode === "exact") {
              watch(pending, 3500);
              return;
            }
            if (
              Array.isArray(data.actions) &&
              data.actions.length === pending.views.length
            )
              finish(pending, data.actions, false);
            else failed();
          };
          dispatch(job);
        },
        () => recover(job),
      );
  }

  return {
    request,
    cancel,
    dispose() {
      cancel();
      close();
    },
  };
};
