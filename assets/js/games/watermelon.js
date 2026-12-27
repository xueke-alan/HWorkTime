"use strict";
WorkTimeApp.games.register({
  id: "game-watermelon",
  create({ container, signal }) {
    const games = WorkTimeApp.games,
      rules = games.watermelonRules;
    const art = games.watermelonArt,
      { width, height, diameters, grow } = rules;
    const archive = WorkTimeApp.services.gameArchive,
      storage = archive.session(),
      key = archive.keys["game-watermelon"];
    const t = (key) => WorkTimeApp.i18n.t("games.watermelon." + key);
    const common = (key) => WorkTimeApp.i18n.t("games.jump." + key);
    function scoreText(key) {
      const label = t(key);
      return label && label !== "games.watermelon." + key ? label : common(key);
    }
    const make = (tag) => WorkTimeApp.ui.native.createElement(tag);
    const listen = (el, name, handler) =>
      el.addEventListener(name, handler, { signal });
    function node(parent, tag, className) {
      const el = make(tag);
      if (className) el.className = className;
      parent.append(el);
      return el;
    }
    function button(parent, click) {
      const el = node(parent, "button", "game-button");
      el.type = "button";
      listen(el, "click", click);
      return el;
    }
    const root = node(container, "section", "game-session game-watermelon");
    const nextFruit = node(root, "canvas", "watermelon-next");
    // A fixed quarter-board square keeps the layout stable even for the kiwi.
    nextFruit.width = nextFruit.height = width / 4;
    nextFruit.setAttribute("role", "img");
    const nextCtx = nextFruit.getContext("2d");
    const board = node(root, "div", "watermelon-board");
    board.tabIndex = 0;
    WorkTimeApp.ui.native.setGroup(board);
    const canvas = node(board, "canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.setAttribute("aria-hidden", "true");
    const ctx = canvas.getContext("2d");
    const images = art.sprites(() => make("canvas"), diameters);
    const notice = node(board, "div", "watermelon-notice");
    notice.setAttribute("role", "status");
    const pauseCover = node(board, "div", "watermelon-pause");
    const paintPause = games.createPauseCover(pauseCover, signal);
    const result = node(board, "div", "watermelon-cover");
    const title = node(result, "h3"),
      total = node(result, "p");
    const again = button(result, reset);
    const tools = node(root, "div", "watermelon-tools");
    const stats = node(tools, "div", "watermelon-stats");
    const current = node(stats, "div", "game-stat");
    const scoreLabel = node(current, "span"),
      score = node(current, "strong", "watermelon-score");
    const record = node(stats, "div", "game-stat");
    const bestLabel = node(record, "span"),
      bestValue = node(record, "strong");
    const sequence = node(tools, "div", "watermelon-sequence");
    sequence.setAttribute("role", "img");
    sequence.append(...images);
    const hint = node(tools, "p", "watermelon-instructions");
    const controls = node(tools, "div", "watermelon-controls");
    const pause = button(controls, toggle);
    const restart = button(controls, () => prompt.open(restart));
    const warning = node(tools, "p");
    warning.setAttribute("role", "status");
    const achievementNotice = node(tools, "p", "watermelon-achievement");
    achievementNotice.setAttribute("role", "status");
    let announcedTiers = [],
      achievementTimer;
    function paintAchievements() {
      const translate = WorkTimeApp.i18n.t;
      achievementNotice.textContent = announcedTiers
        .map((tier) =>
          translate("games.achievements.justUnlocked", {
            trophy: translate("games.achievements." + tier),
          }),
        )
        .join(" · ");
      achievementNotice.hidden = !achievementNotice.textContent;
    }
    let state = rules.create(),
      paused = false,
      suspended = false,
      disposed = false;
    let pointer = null,
      frame = null,
      last = null,
      remainder = 0,
      best = 0,
      failed = false;
    let slideFrom = width / 2,
      slideAt = state.previewAt;
    let pendingDrop = false,
      nextAim = null;
    function previewX() {
      const duration = slideAt === state.previewAt ? 18 : 9;
      const progress = Math.max(
        0,
        Math.min(1, (state.tick - slideAt) / duration),
      );
      return state.aim + (slideFrom - state.aim) * (1 - progress) ** 3;
    }
    function aim(x) {
      if (pendingDrop) {
        nextAim = x;
        return;
      }
      const from = previewX(),
        previous = state.aim;
      rules.aim(state, x);
      if (previous === state.aim) return;
      slideFrom = from;
      slideAt = Math.max(state.previewAt, state.tick);
      schedule();
    }
    const prompt = games.createRestartPrompt({
      host: board,
      signal,
      onOpen: stop,
      onCancel: schedule,
      onConfirm: reset,
    });
    function recordBest() {
      try {
        const stored = Number(storage.getItem(key));
        best = Math.max(
          best,
          state.score,
          Number.isSafeInteger(stored) ? stored : 0,
        );
        if (best > 0 && (!Number.isSafeInteger(stored) || best > stored)) {
          const unlocked = storage.setItem(key, String(best));
          if (unlocked.length && !signal.aborted && !disposed) {
            announcedTiers = [...new Set([...announcedTiers, ...unlocked])];
            paintAchievements();
            clearTimeout(achievementTimer);
            achievementTimer = setTimeout(() => {
              announcedTiers = [];
              paintAchievements();
            }, 4200);
          }
        }
        failed = false;
      } catch {
        best = Math.max(best, state.score);
        failed = true;
      }
    }
    function sync() {
      paintAchievements();
      score.textContent = state.score;
      scoreLabel.textContent = scoreText("score");
      bestLabel.textContent = scoreText("best");
      bestValue.textContent = best;
      const names = t("fruits").split(/[,、]/);
      nextFruit.setAttribute("aria-hidden", String(state.phase !== "play"));
      nextFruit.setAttribute(
        "aria-label",
        t("next") + " · " + names[state.nextTier],
      );
      nextCtx.clearRect(0, 0, nextFruit.width, nextFruit.height);
      drawFruit(
        state.nextTier,
        nextFruit.width / 2,
        nextFruit.height / 2,
        0,
        1,
        nextCtx,
      );
      sequence.setAttribute(
        "aria-label",
        t("sequence") + " · " + names.join(" → "),
      );
      images.forEach((el, i) => {
        el.title = names[i];
      });
      hint.textContent = t("controls");
      board.setAttribute(
        "aria-label",
        [t("name"), names[state.tier], t("controls")].join(" · "),
      );
      pause.textContent = common(paused ? "resume" : "pause");
      pause.disabled = state.phase === "over";
      restart.textContent = common("restart");
      notice.textContent = state.celebrations.length ? t("whole") : "";
      warning.textContent = failed
        ? common("saveFailed")
        : state.warning && state.phase === "play"
          ? t("warning")
          : "";
      warning.hidden = !warning.textContent;
      if (paused) pauseCover.hidden = false;
      paintPause(paused, common("paused"));
      pauseCover.hidden = !paused;
      result.hidden = state.phase !== "over";
      title.textContent = WorkTimeApp.i18n.t("games.breakout.lost");
      total.textContent = common("score") + " · " + state.score;
      again.textContent = common("again");
    }
    function drawFruit(tier, x, y, angle = 0, scale = 1, target = ctx) {
      if (scale <= 0) return;
      const d = (diameters[tier] + 2) * scale;
      target.save();
      target.translate(x, y);
      target.rotate(angle);
      target.drawImage(images[tier], -d / 2, -d / 2, d, d);
      target.restore();
    }
    function draw() {
      ctx.fillStyle = "#fffdf6";
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = "#e2c997";
      ctx.fillRect(0, rules.floor, width, height - rules.floor);
      ctx.fillStyle = "#f1e2c5";
      ctx.fillRect(0, rules.floor + 18, width, height - rules.floor - 18);
      let pileTop = rules.floor,
        landing = rules.floor;
      const radius = diameters[state.tier] / 2;
      const xPreview = previewX();
      for (const fruit of state.fruits) {
        const { x, y } = rules.pose(fruit);
        const r =
          (diameters[fruit.tier] / 2) *
          (fruit.growing ? grow(state.tick - fruit.born) : 1);
        if (fruit.touched || fruit.growing || y + r >= rules.floor - 1)
          pileTop = Math.min(pileTop, y - r);
        const dx = xPreview - x,
          reach = radius + r;
        if (Math.abs(dx) < reach && y + r >= rules.spawnY)
          landing = Math.min(
            landing,
            y - Math.sqrt(reach * reach - dx * dx) + radius,
          );
      }
      if (
        state.phase === "play" &&
        !state.celebrations.length &&
        state.tick >= state.previewAt
      ) {
        const start =
          rules.spawnY + radius * grow(state.tick - state.previewAt);
        const end = Math.min(landing, start + 160);
        if (end > start) {
          const fade = ctx.createLinearGradient(0, start, 0, end);
          fade.addColorStop(0, "rgba(123, 98, 45, 0.38)");
          fade.addColorStop(0.6, "rgba(123, 98, 45, 0.16)");
          fade.addColorStop(1, "rgba(123, 98, 45, 0)");
          ctx.save();
          ctx.strokeStyle = fade;
          ctx.lineWidth = 2.5;
          ctx.setLineDash([8, 7]);
          ctx.beginPath();
          ctx.moveTo(xPreview, start);
          ctx.lineTo(xPreview, end);
          ctx.stroke();
          ctx.restore();
        }
      }
      const proximity =
        1 - Math.min(1, Math.max(0, (pileTop - rules.line) / 420));
      ctx.save();
      ctx.globalAlpha = 0.15 + 0.75 * proximity * proximity;
      ctx.strokeStyle = "#df5239";
      ctx.lineWidth = 6;
      ctx.setLineDash([21, 12]);
      ctx.beginPath();
      ctx.moveTo(4, rules.line);
      ctx.lineTo(width - 4, rules.line);
      ctx.stroke();
      ctx.restore();
      for (const fruit of state.fruits) {
        const { x, y, angle } = rules.pose(fruit);
        const flashing =
          fruit === state.overflow && state.tick - state.endAt < 108;
        if (flashing)
          ctx.globalAlpha =
            0.55 + 0.45 * Math.cos(((state.tick - state.endAt) * Math.PI) / 18);
        drawFruit(
          fruit.tier,
          x,
          y,
          angle,
          fruit.growing ? grow(state.tick - fruit.born) : 1,
        );
        if (flashing) {
          ctx.fillStyle = "#e91e3070";
          ctx.beginPath();
          ctx.arc(x, y, diameters[fruit.tier] / 2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      for (const { tier, from, to, born } of state.merges) {
        const p = (state.tick - born) / 6;
        drawFruit(tier, to.x, to.y, to.angle);
        drawFruit(
          tier,
          from.x + (to.x - from.x) * p,
          from.y + (to.y - from.y) * p,
          from.angle,
        );
      }
      for (const effect of state.bursts) {
        const p = (state.tick - effect.born) / 36,
          r = diameters[effect.tier] / 2;
        ctx.save();
        ctx.translate(effect.x, effect.y);
        ctx.globalAlpha = 1 - p;
        ctx.fillStyle = art.juice[effect.tier];
        for (let i = 0; i < 14; i++) {
          const a = i * 2.4 + effect.born,
            distance = r * (0.65 + 0.55 * p) + (28 + (i % 4) * 14) * p;
          ctx.beginPath();
          ctx.ellipse(
            Math.cos(a) * distance,
            Math.sin(a) * distance + 38 * p * p,
            (5 + (i % 4)) * (1 - p),
            (2 + (i % 3)) * (1 - p),
            a,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
        ctx.restore();
      }
      if (state.phase === "play" && state.tick >= state.previewAt)
        drawFruit(
          state.tier,
          xPreview,
          rules.spawnY,
          0,
          grow(state.tick - state.previewAt),
        );
      if (state.celebrations.length) {
        const age = state.tick - state.celebrations[0],
          p = age / 180;
        ctx.save();
        ctx.fillStyle = "#fff3bbad";
        ctx.fillRect(0, 0, width, height);
        ctx.translate(width / 2, height * 0.47);
        ctx.rotate(p * Math.PI);
        for (let i = 0; i < 14; i++) {
          ctx.rotate(Math.PI / 7);
          ctx.fillStyle = "#ffcf4888";
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.arc(0, 0, 410, 0, 0.13);
          ctx.fill();
        }
        ctx.restore();
        drawFruit(
          10,
          width / 2,
          height * 0.51 -
            Math.sin(Math.min(1, age / 60) * Math.PI) * 100 -
            400 * Math.max(0, p * 3 - 2),
          0,
          Math.min(1, age / 30, 3 - 3 * p),
        );
        for (let i = 0; i < 40; i++) {
          ctx.save();
          ctx.translate(
            (i * 197) % width,
            ((i * 211 + age * (3 + (i % 5))) % (height + 90)) - 60,
          );
          ctx.rotate(i + p * (4 + (i % 8)));
          ctx.fillStyle = art.juice[i % 11];
          ctx.fillRect(-4, -9, 8, 18);
          ctx.restore();
        }
      }
    }
    function active() {
      return (
        !disposed &&
        !signal.aborted &&
        !suspended &&
        !paused &&
        !prompt.isOpen()
      );
    }
    function schedule() {
      if (active() && frame === null && state.phase !== "over")
        frame = window.requestAnimationFrame(tick);
    }
    function stop() {
      if (frame !== null) window.cancelAnimationFrame(frame);
      frame = last = pointer = null;
      pendingDrop = false;
      nextAim = null;
      remainder = 0;
    }
    function tick(now) {
      frame = null;
      if (!active()) return;
      const before = state.score,
        phase = state.phase,
        alarm = state.warning,
        celebrations = state.celebrations.length;
      if (last !== null) remainder += Math.min(0.2, (now - last) / 1000);
      last = now;
      while (remainder >= 1 / rules.hz) {
        rules.step(state);
        if (
          pendingDrop &&
          (!rules.ready(state) || Math.abs(previewX() - state.aim) < 0.5)
        )
          releaseFruit();
        remainder -= 1 / rules.hz;
      }
      if (before !== state.score) recordBest();
      if (
        before !== state.score ||
        phase !== state.phase ||
        alarm !== state.warning ||
        celebrations !== state.celebrations.length
      )
        sync();
      draw();
      if (state.phase === "over") again.focus({ preventScroll: true });
      const moving = state.fruits.some((fruit) => fruit.body.isAwake());
      if (
        moving ||
        pendingDrop ||
        previewX() !== state.aim ||
        state.phase === "ending" ||
        state.warning ||
        state.merges.length ||
        state.bursts.length ||
        state.celebrations.length ||
        state.tick < state.previewAt + 30
      )
        schedule();
      else last = null;
    }
    function reset() {
      stop();
      if (failed) recordBest();
      clearTimeout(achievementTimer);
      announcedTiers = [];
      state = rules.create();
      slideFrom = width / 2;
      slideAt = state.previewAt;
      paused = false;
      sync();
      draw();
      schedule();
      board.focus({ preventScroll: true });
    }
    function toggle() {
      if (suspended || state.phase === "over" || prompt.isOpen()) return;
      stop();
      paused = !paused;
      sync();
      if (!paused) {
        board.focus({ preventScroll: true });
        schedule();
      }
    }
    function park() {
      stop();
      if (failed) recordBest();
      if (state.drops && state.phase !== "over") paused = true;
      sync();
    }
    function aimAtPointer(e) {
      const box = canvas.getBoundingClientRect();
      if (box.width) {
        aim(((e.clientX - box.left) * width) / box.width);
      }
    }
    listen(canvas, "pointerdown", (e) => {
      if (!active() || !rules.ready(state) || !e.isPrimary || e.button !== 0)
        return;
      aimAtPointer(e);
      board.focus({ preventScroll: true });
      if (e.pointerType === "mouse") {
        drop();
      } else {
        pointer = e.pointerId;
        canvas.setPointerCapture(pointer);
      }
      draw();
    });
    listen(canvas, "pointermove", (e) => {
      if (
        active() &&
        e.isPrimary &&
        (e.pointerType === "mouse" || pointer === e.pointerId)
      ) {
        aimAtPointer(e);
        draw();
      }
    });
    listen(canvas, "pointerup", (e) => {
      if (!active() || pointer !== e.pointerId) return;
      pointer = null;
      aimAtPointer(e);
      drop();
    });
    function drop() {
      if (!rules.ready(state) || pendingDrop) return;
      if (Math.abs(previewX() - state.aim) >= 0.5) {
        pendingDrop = true;
        schedule();
      } else releaseFruit();
    }
    function releaseFruit() {
      pendingDrop = false;
      if (!rules.drop(state)) {
        nextAim = null;
        return;
      }
      if (nextAim !== null) rules.aim(state, nextAim);
      nextAim = null;
      slideFrom = width / 2;
      slideAt = state.previewAt;
      sync();
      schedule();
    }
    for (const name of ["pointercancel", "lostpointercapture"])
      listen(canvas, name, (e) => {
        if (pointer === e.pointerId) pointer = null;
      });
    listen(board, "keydown", (e) => {
      if (e.target !== board || !active()) return;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        aim(
          state.aim + (e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 4 : 18),
        );
        draw();
      } else if (e.code === "Space" || e.key === "Enter") {
        e.preventDefault();
        if (!e.repeat) drop();
      }
    });
    listen(document, "worktime:languagechange", sync);
    listen(document, "worktime:localemodule", sync);
    listen(window, "storage", (e) => {
      if (e.key === key) {
        recordBest();
        sync();
      }
    });
    listen(window, "blur", park);
    listen(window, "focus", schedule);
    listen(signal, "abort", () => clearTimeout(achievementTimer));
    recordBest();
    sync();
    draw();
    schedule();
    return {
      pause() {
        suspended = true;
        park();
      },
      resume() {
        suspended = false;
        sync();
        schedule();
      },
      dispose() {
        disposed = true;
        clearTimeout(achievementTimer);
        if (failed) recordBest();
        stop();
        root.remove();
      },
    };
  },
});
