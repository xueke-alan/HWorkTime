"use strict";
WorkTimeApp.games.register({
  id: "game-bubble-shooter",
  nameKey: "games.bubble.name",
  descriptionKey: "games.bubble.description",
  icon: "game-bubble-shooter",
  create({ container, signal }) {
    const G = WorkTimeApp.games,
      rules = G.bubbleShooterRules;
    const t = (key, params) =>
      WorkTimeApp.i18n.t("games.bubble." + key, params);
    const shared = (key) => WorkTimeApp.i18n.t("games.jump." + key);
    const storage = WorkTimeApp.services.gameArchive.session();
    const saveKey =
      WorkTimeApp.services.gameArchive.keys["game-bubble-shooter"];
    const courses = WorkTimeApp.data.bubbleCourses;
    let campaign = rules.newCampaign();
    let best = 0,
      saveFailed = false;
    function readSave() {
      const saved = JSON.parse(storage.getItem(saveKey));
      return {
        best:
          Number.isSafeInteger(saved?.best) && saved.best >= 0 ? saved.best : 0,
        campaign: rules.restoreCampaign(saved?.campaign),
      };
    }
    function save() {
      try {
        const latest = readSave();
        best = Math.max(latest.best, best);
        campaign.completed = Math.max(
          campaign.completed,
          latest.campaign?.completed || 0,
        );
        storage.setItem(
          saveKey,
          JSON.stringify({ version: 1, best, campaign }),
        );
        saveFailed = false;
      } catch {
        saveFailed = true;
      }
    }
    try {
      const saved = readSave();
      best = saved.best;
      campaign = saved.campaign || campaign;
    } catch {
      saveFailed = true;
    }
    const palette = [
      ["#fff3ef", "#ffb9aa", "#a94d48"],
      ["#f0fff9", "#9edfcb", "#327661"],
      ["#f2f9ff", "#abd5fa", "#456b9a"],
      ["#fffbe8", "#f7dc89", "#89651e"],
      ["#fbf4ff", "#d5b9ee", "#805699"],
    ];
    const { width, height, radius, launcher, danger } = rules;
    const swapDuration = 240;
    function node(tag, className, parent) {
      const el = WorkTimeApp.ui.native.createElement(tag);
      el.className = className;
      parent.append(el);
      return el;
    }
    const listen = (el, name, callback) =>
      el.addEventListener(name, callback, { signal });
    const root = node("section", "game-bubble-shooter game-session", container);
    const layout = node("div", "bubble-layout", root);
    const stage = node("div", "bubble-stage", layout);
    const canvas = node("canvas", "bubble-board", stage);
    canvas.tabIndex = 0;
    const ctx = canvas.getContext("2d");
    const swapButton = node("button", "bubble-swap", stage);
    swapButton.type = "button";
    listen(swapButton, "click", swap);
    const pressure = node("div", "bubble-pressure", stage);
    const pressureLabel = node("span", "bubble-label", pressure);
    const waveLabel = node("span", "bubble-label", pressure);
    const pips = node("span", "bubble-pips", pressure);
    pips.setAttribute("aria-hidden", "true");
    const cover = node("div", "bubble-cover", stage);
    const paintPause = G.createPauseCover(cover, signal);
    const coverView = WorkTimeApp.ui.mountSessionCover(
      cover,
      "bubble",
      signal,
      () => {
        if (suspended || blocked) return;
        if (paused) return togglePause();
        const d = state.definition;
        if (state.status !== "won") return restartLevel();
        if (!d) return start(state.level + 1, state.score);
        if (d.number === courses.length) return start(1, 0);
        start(d.number + 1, 0, courses[d.number]);
      },
    );
    const side = node("aside", "bubble-console", layout);
    const heading = node("h3", "bubble-course-title", side);
    const objective = node("p", "bubble-objective", side);
    objective.setAttribute("role", "status");
    const stats = node("div", "bubble-stats", side);
    function stat() {
      const box = node("div", "bubble-stat", stats);
      return {
        label: node("span", "bubble-label", box),
        value: node("strong", "", box),
      };
    }
    const score = stat(),
      record = stat(),
      level = stat();
    const controls = node("div", "bubble-controls", side);
    function button(icon, callback) {
      const el = node("button", "game-button game-icon-button", controls);
      el.type = "button";
      G.setIcon(el, icon);
      listen(el, "click", callback);
      return el;
    }
    const pause = button("pause", togglePause);
    const restart = button("restart-alt", () => prompt.open(restart));
    const choose = button("apps", showChooser);
    const instruction = node("p", "bubble-instruction", side);
    const notice = node("p", "bubble-notice", side);
    notice.setAttribute("role", "status");
    let choosing = true,
      hasSession = false;
    const catalog = G.createLevelPage(root, "bubble-course-page", signal);
    catalog.categories.hidden = true;
    const endless = node("button", "game-button", catalog.header);
    endless.type = "button";
    listen(endless, "click", () => {
      if (campaign.completed === courses.length) start(1, 0);
    });
    const grid = node(
      "div",
      "game-level-grid bubble-course-grid",
      catalog.entries,
    );
    const cards = courses.map((definition, i) => {
      const el = node("button", "game-button", grid);
      el.type = "button";
      listen(el, "click", () => {
        if (i <= campaign.completed) start(i + 1, 0, definition);
      });
      return el;
    });
    let state = rules.createLevel(courses[campaign.number - 1]),
      angle = 0,
      guide = rules.trace(state, angle);
    let paused = false,
      suspended = false,
      blocked = false,
      pointer = null;
    let flight = null,
      effect = null,
      swapElapsed = null,
      swapArcDirection = 1,
      frame = null,
      last = null;
    let prismHue = 0;
    let earnedBonus = false;
    function freeze(value) {
      blocked = value;
      pointer = null;
      stop();
      syncSwap();
      if (!value) schedule();
    }
    const prompt = G.createRestartPrompt({
      host: stage,
      signal,
      onOpen: () => freeze(true),
      onCancel: () => freeze(false),
      onConfirm: () => {
        blocked = false;
        restartLevel();
      },
    });
    const help = G.createHelp({
      root,
      controls,
      signal,
      text: () => t(state.definition ? "courseHelp" : "help"),
      onChange: freeze,
    });
    function playable() {
      return !signal.aborted && !choosing && !paused && !suspended && !blocked;
    }
    function canSwap() {
      return playable() && state.status === "playing" && !flight && !effect;
    }
    function ready() {
      return canSwap() && swapElapsed === null;
    }
    function syncSwap() {
      swapButton.disabled = !canSwap();
    }
    function swap() {
      if (!canSwap() || pointer !== null || !rules.swap(state)) return;
      if (swapElapsed === null) {
        swapElapsed = 0;
        swapArcDirection = 1;
      } else {
        // Reverse along the same arcs from the currently drawn positions.
        swapElapsed = swapElapsed === 0 ? null : swapDuration - swapElapsed;
        swapArcDirection *= -1;
      }
      guide = rules.trace(state, angle);
      sync();
      canvas.focus({ preventScroll: true });
    }
    function title(d) {
      return t("names").split("|")[d.number - 1];
    }
    function renderCatalog() {
      catalog.refresh();
      endless.disabled = campaign.completed < courses.length;
      endless.textContent = t(endless.disabled ? "endlessLocked" : "endless");
      catalog.setReturn(
        hasSession
          ? () => {
              choosing = false;
              sync();
              canvas.focus({ preventScroll: true });
            }
          : null,
      );
      const names = t("names").split("|");
      cards.forEach((el, i) => {
        const label = String(i + 1).padStart(2, "0") + " · " + names[i];
        G.paintLevelCard(el, {
          number: i + 1,
          text: label,
          label,
          complete: i < campaign.completed,
          locked: i > campaign.completed,
          current: i + 1 === campaign.number,
        });
      });
    }
    function showChooser() {
      stop();
      pointer = null;
      choosing = true;
      sync();
      cards[campaign.number - 1].focus({ preventScroll: true });
    }
    function restartLevel() {
      const d = state.definition;
      start(d?.number || 1, 0, d);
    }
    function start(n, points, definition) {
      stop();
      paintPause.reset();
      flight = effect = pointer = swapElapsed = null;
      paused = false;
      earnedBonus = false;
      angle = 0;
      choosing = false;
      hasSession = true;
      state = definition
        ? rules.createLevel(definition)
        : rules.create(n, points);
      if (definition) {
        campaign.number = definition.number;
        save();
      }
      guide = rules.trace(state, angle);
      help.refresh();
      sync();
      canvas.focus({ preventScroll: true });
    }
    function togglePause() {
      if (state.status !== "playing" || blocked || suspended) return;
      paused = !paused;
      pointer = null;
      stop();
      sync();
      if (!paused) {
        canvas.focus({ preventScroll: true });
        schedule();
      }
    }
    function sync() {
      layout.hidden = choosing;
      catalog.page.hidden = !choosing;
      if (choosing) {
        renderCatalog();
        return;
      }
      const d = state.definition;
      heading.textContent = d ? title(d) : t("endless");
      objective.hidden = !d;
      if (d) objective.textContent = t("clear");
      score.label.textContent = shared("score");
      record.label.textContent = d ? t("shots") : shared("best");
      level.label.textContent = t("level");
      for (const [meter, value] of [
        [score, state.score],
        [record, d ? state.shots : best],
        [level, state.level],
      ])
        G.paintCounter(meter.value, value);
      const nextLabel = state.nextPrism ? t("nextPrism") : t("next");
      const colors = t("colors").split("|");
      swapButton.setAttribute(
        "aria-label",
        t("swap") + " · " + nextLabel + " " + colors[state.next],
      );
      swapButton.title = t("swap");
      syncSwap();
      pressureLabel.textContent = t("pressure", { n: state.remaining });
      waveLabel.hidden = !d;
      if (d)
        waveLabel.textContent = t("waves", { n: d.waves.length - state.wave });
      pips.replaceChildren();
      for (let i = 0; i < state.interval; i++)
        node("i", i < state.remaining ? "is-lit" : "", pips);
      if (earnedBonus) node("span", "bubble-bonus", pips).textContent = "+1";
      instruction.textContent = t("instruction");
      notice.textContent = [
        earnedBonus ? t("bonus") : "",
        saveFailed ? t("saveFailed") : "",
      ]
        .filter(Boolean)
        .join(" ");
      const pauseLabel = shared(paused ? "resume" : "pause");
      pause.dataset.hintText = pauseLabel;
      pause.setAttribute("aria-label", pauseLabel);
      pause.disabled = state.status !== "playing";
      G.setIcon(pause, paused ? "play-arrow" : "pause");
      restart.dataset.hintText = shared("restart");
      restart.setAttribute("aria-label", restart.dataset.hintText);
      choose.dataset.hintText = WorkTimeApp.i18n.t("games.levelStatus.choose");
      choose.setAttribute("aria-label", choose.dataset.hintText);
      canvas.setAttribute(
        "aria-label",
        t("board", { color: colors[state.current] }) +
          (state.currentPrism ? " · " + t("prism") : "") +
          " · " +
          nextLabel +
          " " +
          colors[state.next],
      );
      const ended = state.status !== "playing" && !effect;
      paintPause(paused, shared("paused"));
      cover.hidden = !ended && !paused;
      if (!cover.hidden)
        coverView.display({
          confirming: false,
          title: paused
            ? shared("paused")
            : t(state.status, {
                n: state.level,
              }),
          detail: paused ? undefined : shared("score") + " · " + state.score,
          actions: [
            {
              id: "continue",
              label: paused
                ? shared("resume")
                : state.status === "won"
                  ? d?.number === courses.length
                    ? t("enterEndless")
                    : t("advance")
                  : shared("again"),
            },
          ],
        });
      draw();
      schedule();
    }
    function bubble(x, y, color, size = radius - 1, prism = false) {
      const [light, fill, ink] = palette[color];
      if (prism) {
        const glow = ctx.createRadialGradient(
          x,
          y,
          size * 0.75,
          x,
          y,
          size * 1.65,
        );
        glow.addColorStop(0, "#fffafa");
        glow.addColorStop(0.5, `hsl(${prismHue} 78% 81% / .7)`);
        glow.addColorStop(1, `hsl(${prismHue} 78% 81% / 0)`);
        ctx.fillStyle = glow;
        ctx.fillRect(x - size * 1.65, y - size * 1.65, size * 3.3, size * 3.3);
      }
      const g = ctx.createRadialGradient(
        x - size * 0.33,
        y - size * 0.46,
        1,
        x,
        y,
        size * 1.12,
      );
      g.addColorStop(0, light);
      if (prism) {
        g.addColorStop(0.44, `hsl(${prismHue} 80% 83%)`);
        g.addColorStop(0.72, `hsl(${prismHue + 45} 74% 79%)`);
      } else g.addColorStop(0.72, fill);
      g.addColorStop(1, fill);
      ctx.beginPath();
      ctx.arc(x, y, size, 0, 2 * Math.PI);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 0.85;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, size * 0.73, 3.7, 4.42);
      ctx.strokeStyle = "#ffffffcf";
      ctx.lineWidth = 1.7;
      ctx.stroke();
    }
    // Position 0 is the launcher and 1 is the reserve. The two arcs pass
    // on opposite sides while each ball scales to fit its destination.
    function chamberBall(position, arc, color, prism) {
      bubble(
        launcher.x + 37 * position,
        launcher.y + 14 * position + arc,
        color,
        (radius - 1) * (1 - position) + radius * 0.65 * position,
        prism,
      );
    }
    function draw() {
      ctx.setTransform(
        canvas.width / width,
        0,
        0,
        canvas.height / height,
        0,
        0,
      );
      ctx.clearRect(0, 0, width, height);
      const progress = effect ? Math.min(1, effect.time / 200) : 1;
      const offset = effect
        ? effect.offset + (state.offset - effect.offset) * progress
        : state.offset;
      const ceiling =
        rules.top + Math.max(0, (state.roof ?? 0) * rules.rowHeight + offset);
      ctx.fillStyle = "#cbdfdb";
      ctx.fillRect(0, 0, width, ceiling);
      ctx.fillStyle = "#88b4ac";
      ctx.fillRect(0, ceiling - 2, width, 2);
      ctx.beginPath();
      ctx.moveTo(0, danger);
      ctx.lineTo(width, danger);
      ctx.setLineDash([4, 5]);
      ctx.strokeStyle = "#b96761";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.setLineDash([]);
      for (const x of [0, width]) {
        const dir = x === 0 ? 1 : -1;
        ctx.beginPath();
        ctx.moveTo(x, danger - 4);
        ctx.lineTo(x + 7 * dir, danger);
        ctx.lineTo(x, danger + 4);
        ctx.fillStyle = "#b96761";
        ctx.fill();
      }
      for (const cell of state.cells) {
        const p = rules.center(cell, offset);
        if (cell.stone) {
          ctx.beginPath();
          ctx.roundRect(
            p.x - radius + 1,
            p.y - radius + 1,
            2 * radius - 2,
            2 * radius - 2,
            9,
          );
          ctx.fillStyle = "#becbc7";
          ctx.fill();
          ctx.strokeStyle = "#758983";
          ctx.lineWidth = 1.5;
          ctx.stroke();
        } else {
          bubble(p.x, p.y, cell.color);
          if (cell.ice) {
            ctx.beginPath();
            ctx.roundRect(
              p.x - radius,
              p.y - radius,
              2 * radius,
              2 * radius,
              7,
            );
            ctx.fillStyle = "#d5f7ff88";
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = "#7eb7ca";
            ctx.stroke();
          }
        }
      }
      if (!flight && !effect && state.status === "playing") {
        ctx.setLineDash([0.5, 8]);
        ctx.lineCap = "round";
        ctx.lineWidth = 2.3;
        for (const [i, color] of guide.colors.entries()) {
          const a = guide.points[i],
            b = guide.points[i + 1];
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.strokeStyle = palette[color][2] + "b3";
          ctx.stroke();
        }
        ctx.setLineDash([]);
        if (guide.slot) {
          const p = rules.center(guide.slot, state.offset);
          ctx.beginPath();
          ctx.arc(p.x, p.y, radius - 2, 0, 2 * Math.PI);
          ctx.fillStyle = palette[guide.slot.color][1] + "99";
          ctx.fill();
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }
      ctx.save();
      ctx.translate(launcher.x, launcher.y);
      // The reserve chamber stays on the base as the barrel turns.
      ctx.beginPath();
      ctx.roundRect(0, 1, 51, 27, 13);
      ctx.fillStyle = "#d6e8e3";
      ctx.strokeStyle = "#92b8b0";
      ctx.lineWidth = 1.5;
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 23, 0, 2 * Math.PI);
      ctx.fill();
      ctx.stroke();
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.roundRect(-11, -34, 22, 31, 6);
      ctx.fillStyle = "#b1d4cc";
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#eaf6f3";
      ctx.fillRect(-8, -30, 16, 3);
      ctx.restore();
      const t = swapElapsed === null ? 1 : swapElapsed / swapDuration;
      const progressToReserve = t * t * (3 - 2 * t);
      const arc =
        swapArcDirection * 52 * progressToReserve * (1 - progressToReserve);
      chamberBall(progressToReserve, arc, state.next, state.nextPrism);
      if (flight)
        bubble(
          flight.x,
          flight.y,
          guide.colors[flight.segment - 1],
          radius - 1,
          state.currentPrism,
        );
      else
        chamberBall(
          1 - progressToReserve,
          -arc,
          state.current,
          state.currentPrism,
        );
      if (effect) {
        const pop = Math.min(1, effect.time / 210),
          fall = Math.min(1, effect.time / 460);
        ctx.save();
        for (const cell of effect.popped) {
          const p = rules.center(cell, effect.offset);
          ctx.globalAlpha = 1 - pop;
          ctx.beginPath();
          ctx.arc(p.x, p.y, radius * (1 + pop * 0.55), 0, Math.PI * 2);
          ctx.strokeStyle = palette[cell.color][2];
          ctx.lineWidth = 2 * (1 - pop) + 0.2;
          ctx.stroke();
          if (pop < 1) bubble(p.x, p.y, cell.color, (radius - 1) * (1 - pop));
        }
        ctx.globalAlpha = 1 - fall;
        for (const cell of effect.fallen) {
          const p = rules.center(cell, effect.offset);
          bubble(p.x, p.y + fall * fall * 96, cell.color);
        }
        ctx.restore();
      }
    }
    function measure() {
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * dpr));
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * dpr));
      draw();
    }
    function aim(value) {
      angle = Math.max(-rules.maxAngle, Math.min(rules.maxAngle, value));
      guide = rules.trace(state, angle);
      draw();
    }
    function point(event) {
      const rect = canvas.getBoundingClientRect();
      const x = ((event.clientX - rect.left) * width) / rect.width;
      const y = ((event.clientY - rect.top) * height) / rect.height;
      if (y >= launcher.y) return false;
      aim(Math.atan2(x - launcher.x, launcher.y - y));
      return true;
    }
    function fire() {
      if (!ready()) return;
      flight = { ...launcher, segment: 1 };
      earnedBonus = false;
      sync();
      schedule();
    }
    function fly(distance) {
      while (flight && distance > 0) {
        const end = guide.points[flight.segment];
        const dx = end.x - flight.x,
          dy = end.y - flight.y,
          length = Math.hypot(dx, dy);
        if (distance < length) {
          flight.x += (dx * distance) / length;
          flight.y += (dy * distance) / length;
          break;
        }
        distance -= length;
        Object.assign(flight, end);
        if (++flight.segment === guide.points.length) {
          flight = null;
          const result = rules.settle(state, guide.slot);
          earnedBonus = result.bonus;
          const duration = result.fallen.length
            ? 460
            : result.popped.length
              ? 210
              : result.offset !== state.offset
                ? 200
                : 0;
          if (duration) effect = { ...result, time: 0, duration };
          const d = state.definition;
          if (d && state.status === "won") {
            campaign.completed = Math.max(campaign.completed, d.number);
            save();
          } else if (!d && (state.score > best || saveFailed)) {
            best = Math.max(best, state.score);
            save();
          }
          if (state.status === "playing") guide = rules.trace(state, angle);
          sync();
        }
      }
    }
    function tick(now) {
      frame = null;
      if (!playable()) return;
      const dt = last === null ? 0 : Math.min(40, now - last);
      last = now;
      prismHue = (prismHue + dt * 0.09) % 360;
      if (swapElapsed !== null) {
        swapElapsed += dt;
        if (swapElapsed >= swapDuration) swapElapsed = null;
      } else if (flight) fly(dt * 0.78);
      else if (effect) {
        effect.time += dt;
        if (effect.time >= effect.duration) {
          effect = null;
          sync();
        }
      }
      draw();
      schedule();
    }
    function schedule() {
      const prismVisible =
        state.status === "playing" && (state.currentPrism || state.nextPrism);
      if (
        playable() &&
        (flight || effect || prismVisible || swapElapsed !== null)
      ) {
        if (frame === null) frame = requestAnimationFrame(tick);
      } else last = null;
    }
    function stop() {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = last = null;
    }
    listen(stage, "contextmenu", (e) => {
      if (e.button !== 2 || (e.target !== canvas && e.target !== swapButton))
        return;
      e.preventDefault();
      swap();
    });
    listen(canvas, "pointermove", (e) => {
      if (
        ready() &&
        (pointer === e.pointerId ||
          (pointer === null && e.pointerType === "mouse"))
      )
        point(e);
    });
    listen(canvas, "pointerdown", (e) => {
      if (!ready() || pointer !== null || e.button !== 0 || !point(e)) return;
      canvas.focus({ preventScroll: true });
      pointer = e.pointerId;
      canvas.setPointerCapture(pointer);
    });
    listen(canvas, "pointerup", (e) => {
      if (e.pointerId !== pointer) return;
      pointer = null;
      if (e.button === 0 && ready() && point(e)) fire();
    });
    listen(canvas, "lostpointercapture", (e) => {
      if (e.pointerId === pointer) pointer = null;
    });
    listen(canvas, "pointercancel", (e) => {
      if (e.pointerId === pointer) pointer = null;
    });
    listen(canvas, "keydown", (e) => {
      if (
        e.key.toLowerCase() === "x" &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        e.preventDefault();
        if (!e.repeat) swap();
        return;
      }
      if (!["ArrowLeft", "ArrowRight", " ", "Enter"].includes(e.key)) return;
      e.preventDefault();
      if (!ready()) return;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight")
        aim(
          ((Math.round((angle * 90) / Math.PI) +
            (e.key === "ArrowLeft" ? -1 : 1)) *
            2 *
            Math.PI) /
            180,
        );
      else if (!e.repeat) fire();
    });
    function pauseSession() {
      pointer = null;
      if (hasSession && state.status === "playing") paused = true;
      stop();
      sync();
    }
    listen(window, "blur", pauseSession);
    listen(document, "worktime:languagechange", () => {
      help.refresh();
      sync();
    });
    const observer = new ResizeObserver(measure);
    observer.observe(canvas);
    measure();
    sync();
    return {
      resize: measure,
      pause() {
        suspended = true;
        pauseSession();
      },
      resume() {
        suspended = false;
        syncSwap();
        schedule();
      },
      dispose() {
        stop();
        observer.disconnect();
        root.remove();
      },
    };
  },
});
