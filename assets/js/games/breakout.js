"use strict";
WorkTimeApp.games.register({
  id: "game-breakout",
  nameKey: "games.breakout.name",
  descriptionKey: "games.breakout.description",
  icon: "game-breakout",
  create({ container, signal }) {
    const rules = WorkTimeApp.games.breakoutRules;
    const { width, height, brickWidth, brickHeight, radius, paddleY } = rules;
    const archive = WorkTimeApp.services.gameArchive;
    const storage = archive.session(),
      key = archive.keys["game-breakout"];
    const t = (name, args) =>
      WorkTimeApp.i18n.t("games.breakout." + name, args);
    const common = (name) => WorkTimeApp.i18n.t("games.jump." + name);
    const tones = [
      ["#f4c6b8", "#d3a196"],
      ["#f5dfaa", "#cbb47f"],
      ["#c3dfca", "#94b9a0"],
      ["#bfdeeb", "#91b7cb"],
      ["#d9cee9", "#b2a2c9"],
    ];
    let state = rules.create(),
      paused = false,
      suspended = false,
      disposed = false;
    let best = 0,
      failed = false,
      frame = null,
      last = null,
      bursts = [];
    const held = new Set();
    function record() {
      try {
        const stored = Number(storage.getItem(key));
        const previous =
          Number.isSafeInteger(stored) && stored >= 0 ? stored : 0;
        best = Math.max(best, previous, state.score);
        if (best > previous) storage.setItem(key, String(best));
        failed = false;
      } catch {
        best = Math.max(best, state.score);
        failed = true;
      }
    }
    function node(parent, tag, className = "") {
      const el = WorkTimeApp.ui.native.createElement(tag);
      el.className = className;
      parent.append(el);
      return el;
    }
    const listen = (el, name, handler) =>
      el.addEventListener(name, handler, { signal });
    function button(parent, callback) {
      const el = node(parent, "button", "game-button");
      el.type = "button";
      listen(el, "click", callback);
      return el;
    }
    const root = node(container, "section", "game-session game-breakout");
    const court = node(root, "div", "breakout-court");
    court.tabIndex = 0;
    WorkTimeApp.ui.native.setGroup(court);
    const canvas = node(court, "canvas");
    canvas.width = width * 2;
    canvas.height = height * 2;
    canvas.setAttribute("aria-hidden", "true");
    const ctx = canvas.getContext("2d");
    ctx.scale(2, 2);
    const overlay = node(court, "div", "breakout-overlay");
    const message = node(overlay, "div", "breakout-message");
    const title = node(message, "h3"),
      detail = node(message, "p");
    const action = button(message, activate);
    const pauseLayer = node(court, "div", "breakout-pause");
    pauseLayer.hidden = true;
    const paintPause = WorkTimeApp.games.createPauseCover(pauseLayer, signal);
    const panel = node(root, "div", "breakout-panel");
    const stats = node(panel, "dl", "breakout-stats");
    const meters = ["level", "lives", "score", "best"].map((name) => {
      const box = node(stats, "div");
      return { name, label: node(box, "dt"), value: node(box, "dd") };
    });
    const controls = node(panel, "div", "breakout-controls");
    const pauseButton = button(controls, togglePause);
    const restart = button(controls, () => prompt.open(restart));
    const hint = node(panel, "p", "breakout-hint");
    const warning = node(panel, "p", "breakout-warning");
    warning.setAttribute("role", "status");
    const prompt = WorkTimeApp.games.createRestartPrompt({
      host: court,
      signal,
      onOpen: stop,
      onCancel: schedule,
      onConfirm() {
        state = rules.create();
        bursts = [];
        paused = false;
        sync();
        action.focus();
      },
    });
    function sync() {
      if (disposed || signal.aborted) return;
      const phase = state.phase;
      meters.forEach(({ name, label, value }) => {
        label.textContent =
          name === "score" || name === "best" ? common(name) : t(name);
        value.textContent =
          name === "best"
            ? best
            : name === "level"
              ? state.level + " / " + rules.levels
              : state[name];
      });
      court.setAttribute("aria-label", t("name") + " · " + t("controls"));
      pauseButton.disabled = phase !== "playing";
      pauseButton.textContent = common(paused ? "resume" : "pause");
      restart.textContent = common("restart");
      hint.textContent = t("controls");
      warning.textContent = failed ? common("saveFailed") : "";
      warning.hidden = !failed;
      paintPause(paused, common("paused"));
      pauseLayer.hidden = !paused;
      overlay.hidden = phase === "playing";
      if (!overlay.hidden) {
        title.textContent =
          phase === "ready" ? t("stage" + state.level) : t(phase);
        detail.textContent =
          phase === "ready" ? t("aim") : common("score") + " · " + state.score;
        action.textContent =
          phase === "lost" || phase === "won"
            ? common("again")
            : t(phase === "cleared" ? "next" : "serve");
      }
      draw();
    }
    function activate() {
      if (suspended || disposed || prompt.isOpen()) return;
      if (state.phase === "won" || state.phase === "lost")
        state = rules.create();
      else if (state.phase === "cleared") rules.nextLevel(state);
      bursts = [];
      rules.launch(state);
      court.focus({ preventScroll: true });
      sync();
      schedule();
    }
    function togglePause() {
      if (state.phase !== "playing" || suspended || prompt.isOpen()) return;
      paused = !paused;
      stop();
      sync();
      if (!paused) {
        court.focus({ preventScroll: true });
        schedule();
      } else pauseButton.focus({ preventScroll: true });
    }
    function park() {
      if (state.phase === "playing") paused = true;
      stop();
      sync();
    }
    function stop() {
      if (frame !== null) window.cancelAnimationFrame(frame);
      frame = last = null;
      held.clear();
    }
    function active() {
      return (
        !paused &&
        !suspended &&
        !disposed &&
        !signal.aborted &&
        !prompt.isOpen()
      );
    }
    function schedule() {
      if (
        active() &&
        frame === null &&
        (state.phase === "playing" || (state.phase === "ready" && held.size))
      )
        frame = window.requestAnimationFrame(tick);
    }
    function tick(now) {
      frame = null;
      if (!active()) return;
      const dt = last === null ? 0 : Math.min(0.06, (now - last) / 1000);
      last = now;
      const direction =
        Number(held.has("ArrowRight")) - Number(held.has("ArrowLeft"));
      if (direction) rules.move(state, state.paddle + dt * direction * 370);
      const phase = state.phase,
        score = state.score;
      bursts.forEach((b) => (b.age += dt));
      bursts = bursts.filter((b) => b.age < 0.22);
      rules.advance(state, dt, (brick) => bursts.push({ ...brick, age: 0 }));
      if (score !== state.score) record();
      if (phase !== state.phase || score !== state.score) sync();
      else draw();
      if (phase !== state.phase) {
        stop();
        action.focus({ preventScroll: true });
      }
      schedule();
      if (frame === null) last = null;
    }
    function pill(x, y, w, h, r, color) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
      ctx.fill();
    }
    function dot(x, y, r, color) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 2 * Math.PI);
      ctx.fill();
    }
    function draw() {
      ctx.clearRect(0, 0, width, height);
      for (const b of state.bricks) {
        const [face, edge] = tones[b.tone];
        pill(b.x, b.y + 2, brickWidth, brickHeight, 5, "#37544b13");
        pill(b.x, b.y, brickWidth, brickHeight, 5, edge);
        pill(b.x + 1, b.y + 0.7, brickWidth - 2, brickHeight - 3, 4, face);
        pill(b.x + 5, b.y + 2.5, brickWidth - 10, 1.4, 1, "#ffffff80");
      }
      for (const b of bursts) {
        const p = b.age / 0.22;
        ctx.globalAlpha = 1 - p;
        for (const dx of [-1, 1])
          for (const dy of [-1, 1]) {
            dot(
              b.x + brickWidth / 2 + dx * (5 + 11 * p),
              b.y + brickHeight / 2 + dy * (3 + 8 * p),
              2.4 - p,
              tones[b.tone][1],
            );
          }
      }
      ctx.globalAlpha = 1;
      if (state.phase === "ready") {
        const sign = state.paddle > width / 2 ? -1 : 1;
        for (let i = 1; i <= 5; i++)
          dot(
            state.x + sign * i * 4.8,
            state.y - i * 14.5,
            2 - i / 6,
            "#88ada1",
          );
      }
      const left = state.paddle - state.paddleWidth / 2;
      pill(left, paddleY + 3, state.paddleWidth, 12, 6, "#446c5c23");
      pill(left, paddleY, state.paddleWidth, 12, 6, "#406f67");
      pill(left + 1.5, paddleY + 1, state.paddleWidth - 3, 8, 4, "#aad9c9");
      for (const dx of [-4, 0, 4])
        pill(state.paddle + dx - 0.7, paddleY + 3, 1.4, 4, 1, "#598877");
      dot(state.x, state.y, radius, "#355e58");
      dot(state.x, state.y - 0.5, radius - 1.4, "#a5d8c7");
      dot(state.x - 1.4, state.y - 2, 1.6, "#f9fffa");
    }
    function steer(event) {
      if (
        !active() ||
        !["playing", "ready"].includes(state.phase) ||
        !event.isPrimary
      )
        return;
      const box = canvas.getBoundingClientRect();
      if (box.width)
        rules.move(state, ((event.clientX - box.left) * width) / box.width);
      if (state.phase === "ready") draw();
    }
    listen(canvas, "pointermove", steer);
    listen(canvas, "pointerdown", (event) => {
      if (!event.isPrimary || event.button !== 0 || !active()) return;
      if (!["ready", "playing"].includes(state.phase)) return;
      steer(event);
      canvas.setPointerCapture(event.pointerId);
      court.focus({ preventScroll: true });
      if (state.phase === "ready") activate();
    });
    listen(court, "keydown", (event) => {
      if (event.target !== court) return;
      if (event.code === "Space" && !event.repeat) {
        event.preventDefault();
        if (state.phase === "playing") togglePause();
        else activate();
      } else if (["ArrowLeft", "ArrowRight"].includes(event.key)) {
        event.preventDefault();
        held.add(event.key);
        schedule();
      }
    });
    listen(court, "keyup", (event) => held.delete(event.key));
    listen(court, "blur", () => held.clear());
    listen(window, "blur", park);
    listen(document, "worktime:languagechange", sync);
    listen(window, "storage", (event) => {
      if (event.key === key) {
        record();
        sync();
      }
    });
    record();
    sync();
    return {
      pause() {
        suspended = true;
        park();
      },
      resume() {
        suspended = false;
        sync();
      },
      dispose() {
        disposed = true;
        stop();
        root.remove();
      },
    };
  },
});
