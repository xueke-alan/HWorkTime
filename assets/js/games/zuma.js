"use strict";
WorkTimeApp.games.register({
  id: "game-zuma",
  icon: "game-zuma",
  nameKey: "games.zuma.name",
  descriptionKey: "games.zuma.description",
  create({ container, signal }) {
    const G = WorkTimeApp.games,
      R = G.zumaRules;
    const t = (key, args) => WorkTimeApp.i18n.t("games.zuma." + key, args);
    const common = (key) => WorkTimeApp.i18n.t("games.jump." + key);
    const palette = [
      ["#f0ae9b", "#974c40"],
      ["#a2d9ce", "#34746b"],
      ["#a8caeb", "#496e96"],
      ["#f1d288", "#896423"],
      ["#cfb7e4", "#795397"],
    ];
    const rails = [
      { ink: "#4d8267", rim: "#93b39b", bed: "#e3e9d6" },
      { ink: "#3f7891", rim: "#86b0bc", bed: "#deedf0" },
      { ink: "#996849", rim: "#c2a38b", bed: "#f0e4d8" },
    ];
    // Each tunnel has its own colour on this board.
    const tunnelInks = [
      "#356eb0",
      "#b65337",
      "#8054a5",
      "#237960",
      "#a16c13",
      "#a04473",
    ];
    function node(parent, tag, cls = "") {
      const el = WorkTimeApp.ui.native.createElement(tag);
      el.className = cls;
      parent.append(el);
      return el;
    }
    const listen = (el, type, fn) => el.addEventListener(type, fn, { signal });
    const root = node(container, "section", "game-zuma game-session");
    const layout = node(root, "div", "zuma-layout");
    const panel = node(layout, "aside", "zuma-panel");
    const heading = node(panel, "h3", "zuma-heading");
    const chapterLabel = node(panel, "p", "zuma-chapter");
    const board = node(layout, "div", "zuma-board");
    const scenery = node(board, "canvas", "zuma-scenery");
    scenery.setAttribute("aria-hidden", "true");
    const canvas = node(board, "canvas", "zuma-playfield");
    canvas.tabIndex = -1;
    const ctx = canvas.getContext("2d");
    const damageEdge = node(board, "div", "zuma-damage-edge");
    damageEdge.setAttribute("aria-hidden", "true");
    const cover = node(board, "div", "zuma-cover");
    const view = WorkTimeApp.ui.mountSessionCover(cover, "zuma", signal, start);
    const pauseLayer = node(board, "div", "zuma-pause");
    const paintPause = G.createPauseCover(pauseLayer, signal);
    const stats = node(panel, "dl", "zuma-stats");
    function stat() {
      const box = node(stats, "div");
      return { label: node(box, "dt"), value: node(box, "dd") };
    }
    const score = stat(),
      record = stat();
    const controls = node(panel, "div", "zuma-controls");
    function button(icon, fn) {
      const el = node(controls, "button", "game-button game-icon-button");
      el.type = "button";
      G.setIcon(el, icon);
      listen(el, "click", fn);
      return el;
    }
    const pause = button("pause", togglePause);
    const restart = button("restart-alt", () => prompt.open(restart));
    const stage = button("apps", () => {
      if (suspended || helpOpen || prompt.isOpen()) return;
      selecting = true;
      chapter = state.design.chapter;
      stop();
      sync();
      chapterButtons[chapter].focus({ preventScroll: true });
    });
    stage.classList.add("zuma-stage");
    const warning = node(panel, "p");
    warning.setAttribute("role", "status");
    let state = R.create(),
      chapter = 0,
      ready = true,
      selecting = true,
      paused = false,
      suspended = false,
      disposed = false;
    let helpOpen = false,
      frame = null,
      last = null;
    let hoveredPad = -1;
    let feederLift = state.lanes.map(() => 0);
    const damageDuration = 0.9,
      edgeDuration = 0.55;
    let damageAge = damageDuration;
    let angle = -Math.PI / 2,
      reload = 1,
      exchange = 1,
      combo = null;
    const archive = WorkTimeApp.services.gameArchive,
      storage = archive.session();
    const saveKey = archive.keys["game-zuma"];
    let best = 0,
      completed = 0,
      failed = false;
    function nextLevel() {
      return Math.min(completed + 1, R.levels);
    }
    function saveProgress() {
      best = Math.max(best, state.score);
      try {
        const stored = R.restoreProgress(
          JSON.parse(storage.getItem(saveKey)),
        ) ?? { best: 0, completed: 0 };
        best = Math.max(best, stored.best);
        completed = Math.max(completed, stored.completed);
        if (best !== stored.best || completed !== stored.completed)
          storage.setItem(
            saveKey,
            JSON.stringify({ version: 1, best, completed }),
          );
        failed = false;
      } catch {
        failed = true;
      }
    }
    const prompt = G.createRestartPrompt({
      host: board,
      signal,
      onOpen: stop,
      onCancel: schedule,
      onConfirm() {
        reset(state.level, 0);
        start();
      },
    });
    const help = G.createHelp({
      root,
      controls,
      signal,
      text: () =>
        t("instruction") + " " + t("help", { count: R.clearsPerJump }),
      onChange(open) {
        helpOpen = open;
        if (open) stop();
        else schedule();
      },
    });
    const catalog = G.createLevelPage(root, "zuma-levels", signal);
    const chapterButtons = R.chapters.map((_, i) => {
      const el = node(catalog.categories, "button", "game-button");
      el.type = "button";
      el.setAttribute("aria-controls", catalog.entries.id);
      listen(el, "click", () => {
        if (suspended || !selecting || chapter === i) return;
        chapter = i;
        renderCatalog();
      });
      return el;
    });
    const chapterHeading = node(catalog.entries, "h4", "zuma-course-heading");
    const grid = node(catalog.entries, "div", "game-level-grid");
    const cards = Array.from(
      { length: Math.max(...R.chapters.map((c) => c.count)) },
      (_, i) => {
        const el = node(grid, "button", "game-button");
        el.type = "button";
        listen(el, "click", () => start(R.chapters[chapter].first + i));
        return el;
      },
    );
    function renderCatalog() {
      catalog.refresh();
      catalog.setReturn(ready ? null : () => start("back"));
      catalog.selectCategory(chapter, chapter);
      chapterButtons.forEach((el, i) => {
        const [name] = t("chapter" + i).split(" · ");
        el.textContent =
          name +
          " · " +
          t("range", { a: R.chapters[i].first, b: R.chapters[i].last });
        el.setAttribute("aria-pressed", String(i === chapter));
      });
      chapterHeading.textContent = t("chapter" + chapter);
      cards.forEach((el, i) => {
        el.hidden = i >= R.chapters[chapter].count;
        if (el.hidden) return;
        const number = R.chapters[chapter].first + i;
        G.paintLevelCard(el, {
          number,
          label: t("stage", { n: number }),
          complete: number <= completed,
          locked: number > nextLevel(),
          current: number === (ready ? nextLevel() : state.level),
        });
      });
    }
    function makeRail(track, start = 0, end = track.length) {
      const path = new Path2D(),
        first = R.position(track, start),
        last = R.position(track, end);
      path.moveTo(first.x, first.y);
      for (const p of track.points)
        if (p.d > start && p.d < end) path.lineTo(p.x, p.y);
      path.lineTo(last.x, last.y);
      return path;
    }
    function tunnelMouth(g, track, d, turn, pair) {
      const p = R.position(track, d);
      const ink = tunnelInks[pair];
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.heading + turn);
      // The dark arch faces the exposed rail. Three stone voussoirs mark
      // the porch, leaving the opening clear as the train sinks out of view.
      g.fillStyle = ink;
      g.beginPath();
      g.ellipse(0, 0, 8, 16, 0, 0, 2 * Math.PI);
      g.fill();
      g.fillStyle = "#3e554e";
      g.beginPath();
      g.ellipse(-2, 0, 5, 12, 0, 0, 2 * Math.PI);
      g.fill();
      for (let k = 0; k < 3; k++) {
        const t = -Math.PI / 2 + (k * Math.PI) / 3;
        g.beginPath();
        g.ellipse(0, 0, 8, 16, 0, t + 0.04, t + Math.PI / 3 - 0.04);
        g.strokeStyle = k === 1 ? "#fff2ce" : ink;
        g.lineWidth = 4;
        g.stroke();
      }
      g.restore();
    }
    function reset(level, points) {
      stop();
      state = R.create(level, points);
      feederLift = state.lanes.map(() => 0);
      hoveredPad = -1;
      reload = exchange = 1;
      combo = null;
      damageAge = damageDuration;
      paused = false;
      ready = true;
      angle = -Math.PI / 2;
      paintPause.reset();
    }
    function start(action) {
      if (suspended || helpOpen || prompt.isOpen() || disposed) return;
      if (
        typeof action === "number" &&
        (!Number.isInteger(action) || action < 1 || action > nextLevel())
      )
        return;
      const fromCatalog = selecting;
      selecting = false;
      catalog.page.hidden = true;
      layout.hidden = false;
      if (action !== "back") {
        if (typeof action === "number") reset(action, 0);
        else if (state.phase === "cleared") reset(state.level + 1, state.score);
        else if (state.phase !== "playing") reset(state.level, 0);
        ready = false;
      }
      measure();
      sync();
      if (fromCatalog) {
        if (action === "back") stage.focus({ preventScroll: true });
        else canvas.focus({ preventScroll: true });
      }
      schedule();
    }
    // The board keeps rendering the final hit after simulation has stopped.
    function showingBoard() {
      return state.phase === "playing" || damageAge < damageDuration;
    }
    function active() {
      return (
        !ready &&
        !selecting &&
        !paused &&
        !suspended &&
        !helpOpen &&
        !disposed &&
        !signal.aborted &&
        !prompt.isOpen() &&
        showingBoard()
      );
    }
    function stop() {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = last = null;
    }
    function schedule() {
      if (active() && frame === null) frame = requestAnimationFrame(tick);
    }
    function togglePause() {
      if (
        ready ||
        selecting ||
        !showingBoard() ||
        helpOpen ||
        prompt.isOpen() ||
        suspended
      )
        return;
      paused = !paused;
      stop();
      sync();
      if (!paused) schedule();
    }
    function park() {
      if (!ready && showingBoard()) paused = true;
      stop();
      sync();
    }
    function sync() {
      layout.hidden = selecting;
      catalog.page.hidden = !selecting;
      if (selecting) {
        renderCatalog();
        return;
      }
      heading.textContent = t("stage", { n: state.level });
      chapterLabel.textContent = t("chapter" + state.design.chapter);
      stage.disabled = selecting;
      score.label.textContent = common("score");
      record.label.textContent = common("best");
      G.paintCounter(score.value, state.score);
      G.paintCounter(record.value, best);
      warning.textContent = failed ? common("saveFailed") : "";
      warning.hidden = !failed;
      canvas.setAttribute("aria-label", t("name") + " · " + t("instruction"));
      for (const [el, label] of [
        [pause, common(paused ? "resume" : "pause")],
        [restart, common("restart")],
        [stage, t("select")],
      ]) {
        el.dataset.hintText = label;
        el.setAttribute("aria-label", label);
      }
      pause.disabled = selecting || ready || !showingBoard();
      restart.disabled = selecting;
      G.setIcon(pause, paused ? "play-arrow" : "pause");
      paintPause(paused && !selecting, common("paused"));
      pauseLayer.hidden = !paused || selecting;
      cover.hidden = showingBoard();
      if (!cover.hidden)
        view.display({
          confirming: false,
          title: t(state.phase, { n: state.level }),
          detail: common("score") + " · " + state.score,
          actions: [
            {
              id: "start",
              label: state.phase === "cleared" ? t("advance") : common("again"),
            },
          ],
        });
      draw();
    }
    function disc(x, y, r, fill, edge) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 2 * Math.PI);
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fill();
      }
      if (edge) {
        ctx.strokeStyle = edge;
        ctx.lineWidth = 1.3;
        ctx.stroke();
      }
    }
    // Bake enamel designs in spherical coordinates. Longitude follows distance
    // travelled while the highlight stays on the same side of the sphere.
    const frames = 32,
      tile = 48;
    // Store one repeat of each inlay so adjacent samples are close enough
    // to interpolate the engraved lines without blurring them.
    const repeats = [3, 4, 3, 3, 3];
    const inlays = [
      (u, v) => Math.sin(3 * u + 3 * Math.sin(2 * v)), // rippled ribbon
      (u, v) => Math.cos(4 * u + 4 * Math.abs(Math.sin(2 * v))), // leaf chevrons
      (u, v) => Math.min(Math.cos(3 * u + 4 * v), Math.cos(3 * u - 4 * v)), // cut diamonds
      (u, v) => Math.cos(4 * v + 2 * Math.sin(3 * u)), // scalloped bands
      (u, v) => Math.cos(3 * u + 2 * v + 2 * Math.sin(3 * u - 3 * v)), // curling vines
    ];
    const sprites = palette.map(([fill, ink], color) => {
      const rgb = (hex) =>
        [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      const base = rgb(fill),
        dark = rgb(ink),
        sheet = WorkTimeApp.ui.native.createElement("canvas");
      sheet.width = tile * frames;
      sheet.height = tile;
      const g = sheet.getContext("2d"),
        pixels = g.createImageData(sheet.width, tile);
      for (let y = 0; y < tile; y++)
        for (let x = 0; x < tile; x++) {
          const nx = (x + 0.5 - tile / 2) / (tile * 0.414),
            ny = (y + 0.5 - tile / 2) / (tile * 0.414);
          const rr = Math.hypot(nx, ny);
          if (rr > 1.04) continue;
          const nz = Math.sqrt(Math.max(0, 1 - rr * rr)),
            v = Math.asin(Math.max(-1, Math.min(1, ny)));
          const light = 0.73 + 0.27 * nz;
          const longitude = Math.atan2(nx, nz);
          for (let f = 0; f < frames; f++) {
            const u = longitude - (f * 2 * Math.PI) / (frames * repeats[color]);
            const motif = inlays[color](u, v),
              stroke = Math.min(1, Math.abs(motif) * 5);
            const idx = 4 * (y * sheet.width + f * tile + x);
            for (let c = 0; c < 3; c++) {
              const enamel =
                rr > 0.94
                  ? dark[c]
                  : motif > 0.42
                    ? base[c] + (255 - base[c]) * 0.67
                    : dark[c] * (1 - stroke) + base[c] * stroke;
              pixels.data[idx + c] = enamel * light;
            }
            pixels.data[idx + 3] = 255 * Math.min(1, (1.04 - rr) * 24);
          }
        }
      g.putImageData(pixels, 0, 0);
      return sheet;
    });
    function bead(x, y, color, size = 12, roll = 0, heading = 0) {
      if (size <= 0) return;
      const phase = roll * ((frames * repeats[color]) / (2 * Math.PI));
      const whole = Math.floor(phase);
      const f = ((whole % frames) + frames) % frames;
      const mix = phase - whole;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(heading);
      const opacity = ctx.globalAlpha;
      const overlay = opacity * mix;
      // Compensate for source-over so a fading marble retains its intended
      // opacity when two adjacent texture samples contribute to the pixel.
      if (mix) ctx.globalAlpha = (opacity - overlay) / (1 - overlay);
      ctx.drawImage(
        sprites[color],
        f * tile,
        0,
        tile,
        tile,
        -size,
        -size,
        size * 2,
        size * 2,
      );
      if (mix) {
        ctx.globalAlpha = overlay;
        ctx.drawImage(
          sprites[color],
          ((f + 1) % frames) * tile,
          0,
          tile,
          tile,
          -size,
          -size,
          size * 2,
          size * 2,
        );
      }
      ctx.restore();
      ctx.fillStyle = "#ffffffae";
      ctx.beginPath();
      ctx.ellipse(
        x - size * 0.28,
        y - size * 0.43,
        size * 0.21,
        size * 0.085,
        -0.51,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
    function portal(g, path, exit, rail) {
      const end = exit ? path.points.length - 1 : 0,
        p = path.points[end],
        neighbor = path.points[exit ? end - 1 : 1];
      g.save();
      g.translate(p.x, p.y);
      g.rotate(Math.atan2(neighbor.y - p.y, neighbor.x - p.x));
      g.fillStyle = "#51685236";
      g.beginPath();
      g.ellipse(0, 2, 20, 18, 0, 0, 2 * Math.PI);
      g.fill();
      if (!exit) {
        g.fillStyle = rail.rim;
        g.strokeStyle = rail.ink;
        g.lineWidth = 1.2;
        g.beginPath();
        g.moveTo(9, -13);
        g.lineTo(-7, -17);
        g.quadraticCurveTo(-24, -16, -22, 0);
        g.quadraticCurveTo(-23, 17, -6, 17);
        g.lineTo(9, 13);
        g.quadraticCurveTo(1, 0, 9, -13);
        g.fill();
        g.stroke();
        g.beginPath();
        g.ellipse(8, 0, 6, 12, 0, 0, 2 * Math.PI);
        g.fillStyle = "#47695e";
        g.fill();
        g.restore();
        return;
      }
      // Overlapping bronze iris blades frame the recessed amber drain.
      g.fillStyle = "#dec7a1";
      g.strokeStyle = "#98764e";
      g.lineWidth = 1.2;
      g.beginPath();
      g.arc(0, 0, 18, 0, 2 * Math.PI);
      g.fill();
      g.stroke();
      g.fillStyle = "#594c44";
      g.beginPath();
      g.arc(0, 0, 12, 0, 2 * Math.PI);
      g.fill();
      for (let i = 0; i < 8; i++) {
        g.save();
        g.rotate((i * Math.PI) / 4);
        g.beginPath();
        g.moveTo(16, -4);
        g.quadraticCurveTo(19, 0, 16, 5);
        g.lineTo(8, 6);
        g.quadraticCurveTo(8, 1, 12, -4);
        g.closePath();
        g.fillStyle = i % 2 ? rail.ink : "#e4c79a";
        g.fill();
        g.stroke();
        g.restore();
      }
      g.restore();
    }
    function paintScenery() {
      scenery.width = canvas.width;
      scenery.height = canvas.height;
      const g = scenery.getContext("2d"),
        scale = Math.min(canvas.width / R.width, canvas.height / R.height);
      g.setTransform(
        scale,
        0,
        0,
        scale,
        (canvas.width - R.width * scale) / 2,
        (canvas.height - R.height * scale) / 2,
      );
      // Survey marks hint at the buried route, behind every surface deck.
      for (const lane of state.lanes)
        for (const { start, end, pair } of lane.path.tunnels) {
          g.setLineDash([2.2, 4.5]);
          g.lineCap = "round";
          g.lineWidth = 2;
          g.strokeStyle = tunnelInks[pair] + "47";
          g.stroke(makeRail(lane.path, start, end));
          g.setLineDash([]);
        }
      for (const [i, lane] of state.lanes.entries()) {
        const path = new Path2D();
        let start = 0;
        for (const span of lane.path.tunnels) {
          path.addPath(makeRail(lane.path, start, span.start));
          start = span.end;
        }
        path.addPath(makeRail(lane.path, start));
        const { rim: edge, bed } = rails[i];
        g.lineCap = "round";
        for (const [w, c] of [
          [28, edge],
          [25, "#f7f8ed"],
          [21, "#cad4bf"],
          [18, bed],
        ]) {
          g.lineWidth = w;
          g.strokeStyle = c;
          g.stroke(path);
        }
        g.lineCap = "butt";
        g.setLineDash([0.9, 14]);
        g.lineWidth = 24;
        g.strokeStyle = "#82947e52";
        g.stroke(path);
        g.setLineDash([]);
        g.lineWidth = 14;
        g.strokeStyle = bed;
        g.stroke(path);
        for (let d = 36; d < lane.path.length - 23; d += 82) {
          if (R.exposure(lane.path, d) < 1) continue;
          const p = R.position(lane.path, d),
            q = R.position(lane.path, d + 1);
          g.save();
          g.translate(p.x, p.y);
          g.rotate(Math.atan2(q.y - p.y, q.x - p.x));
          g.strokeStyle = edge;
          g.lineWidth = 1.15;
          g.beginPath();
          g.moveTo(-2, -2.8);
          g.lineTo(1.5, 0);
          g.lineTo(-2, 2.8);
          g.stroke();
          g.restore();
        }
      }
      for (const [i, lane] of state.lanes.entries()) {
        for (const span of lane.path.tunnels) {
          tunnelMouth(g, lane.path, span.start, 0, span.pair);
          tunnelMouth(g, lane.path, span.end, Math.PI, span.pair);
        }
        portal(g, lane.path, false, rails[i]);
        portal(g, lane.path, true, rails[i]);
      }
    }
    function updateFeeders(dt) {
      // The leaf tips follow the bead at the lip. During a fast opening train,
      // damping keeps them parted instead of flickering between adjacent beads.
      state.lanes.forEach((lane, i) => {
        let gap = R.spacing;
        for (const ball of lane.balls)
          gap = Math.min(gap, Math.abs(ball.d - 8));
        const contact = (1 + Math.cos((Math.PI * gap) / R.spacing)) / 2;
        const response = contact > feederLift[i] ? 0.045 : 0.09;
        feederLift[i] +=
          (contact - feederLift[i]) * -Math.expm1(-dt / response);
      });
    }
    function drawFeederLip(lane, rail, lift) {
      const start = lane.path.points[0];
      ctx.save();
      ctx.translate(start.x, start.y);
      ctx.rotate(start.heading);
      ctx.strokeStyle = rail.ink;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(8, 0, 5 + lift, 9 + 3 * lift, 0, Math.PI / 2, 1.5 * Math.PI);
      ctx.stroke();
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(-17, side * 3);
        ctx.rotate(side * lift * 0.43);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(5, side * 13, 27, side * 2);
        ctx.quadraticCurveTo(15, -side * 2, 0, 0);
        ctx.fillStyle = rail.bed;
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(3, side * 2);
        ctx.quadraticCurveTo(12, side * 6, 23, side * 2.5);
        ctx.lineWidth = 0.85;
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }
    function drawLane(lane) {
      const m = lane.motion;
      for (const [i, b] of lane.balls.entries()) {
        const visible = R.exposure(lane.path, b.d);
        if (!visible) continue;
        const p = R.beadPosition(lane, i);
        if (m?.kind === "pop" && i >= m.first && i < m.end) {
          const t = m.age / m.duration;
          const shrink = Math.max(0, (t - 0.24) / 0.76);
          ctx.globalAlpha = (1 - shrink) * visible;
          bead(
            p.x,
            p.y,
            b.color,
            12 *
              visible *
              (1 + 0.16 * Math.sin(Math.PI * Math.min(1, t / 0.4)) - shrink),
            b.d / R.radius,
            p.heading,
          );
          ctx.strokeStyle = palette[b.color][1];
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 9 + 10 * t, 0, 2 * Math.PI);
          ctx.stroke();
          ctx.globalAlpha = 1;
        } else bead(p.x, p.y, b.color, 12 * visible, b.d / R.radius, p.heading);
      }
    }
    function draw() {
      ctx.resetTransform();
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const scale = Math.min(canvas.width / R.width, canvas.height / R.height);
      ctx.setTransform(
        scale,
        0,
        0,
        scale,
        (canvas.width - R.width * scale) / 2,
        (canvas.height - R.height * scale) / 2,
      );
      for (const lane of state.lanes) drawLane(lane);
      state.lanes.forEach((lane, i) =>
        drawFeederLip(lane, rails[i], feederLift[i]),
      );
      const remaining = state.clearsUntilJump;
      if (state.pads.length > 1)
        for (const [i, p] of state.pads.entries()) {
          disc(p.x, p.y, 19, "#dce9d3", "#83a488");
          if (i !== state.pad || state.hop) {
            ctx.beginPath();
            ctx.ellipse(p.x, p.y + 3, 12, 7, -0.25, 0, 2 * Math.PI);
            ctx.fillStyle = "#a7c9a6";
            ctx.fill();
            if (remaining) {
              ctx.fillStyle = "#476c56";
              ctx.font = "bold 14px sans-serif";
              ctx.textAlign = "center";
              ctx.fillText(String(remaining), p.x, p.y + 4);
              ctx.strokeStyle = "#668c77";
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.arc(
                p.x,
                p.y,
                16,
                -Math.PI / 2,
                -Math.PI / 2 + 2 * Math.PI * (1 - remaining / R.clearsPerJump),
              );
              ctx.stroke();
            }
          }
        }
      canvas.style.cursor =
        hoveredPad >= 0 && hoveredPad !== state.pad
          ? remaining || state.hop
            ? "not-allowed"
            : "pointer"
          : "crosshair";
      const launcher = R.origin(state);
      ctx.save();
      ctx.translate(launcher.x, launcher.y);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(27, 0);
      ctx.lineTo(57, 0);
      ctx.setLineDash([2, 5]);
      ctx.lineWidth = 2;
      ctx.strokeStyle = palette[state.current][1];
      ctx.stroke();
      ctx.setLineDash([]);
      disc(0, 0, 24, "#d8e8d6", "#a9c5ab");
      disc(0, 0, 19, "#acd3b7", "#77a18a");
      for (const y of [-13, 13]) {
        disc(9, y, 7, "#d7eed9", "#84ab92");
        disc(11, y, 3, "#476c5c");
      }
      disc(-13, 0, 9, "#e6efdb", "#79a589");
      disc(14, 0, 12, "#f3f7dc", "#79a589");
      ctx.beginPath();
      ctx.ellipse(-1.5, 0, 4.3, 11, 0, 0, 2 * Math.PI);
      ctx.fillStyle = "#97b99f";
      ctx.fill();
      for (let i = 0; i < R.maxLives; i++) {
        const y = (i - (R.maxLives - 1) / 2) * 6.5;
        disc(-1.5, y, 2.5, i < state.lives ? "#fff" : null, "#66846a");
      }
      // The rear marble slides into the muzzle as the new reserve rolls in.
      const lift = 4 * Math.sin(2 * Math.PI * exchange);
      bead(14 - 27 * exchange, -lift, state.next, (12 - 4 * exchange) * reload);
      bead(
        -13 + 27 * exchange * reload,
        lift,
        state.current,
        8 + 4 * exchange * reload,
      );
      ctx.restore();
      if (state.shot)
        bead(
          state.shot.x,
          state.shot.y,
          state.shot.color,
          12,
          state.shot.travel / R.radius,
          Math.atan2(state.shot.vy, state.shot.vx),
        );
      const damageBelow = launcher.y < 56;
      if (damageAge < edgeDuration) {
        const intensity =
          Math.min(1, 0.45 + damageAge / 0.1) * (1 - damageAge / edgeDuration);
        damageEdge.style.opacity = String(intensity);
      } else if (damageEdge.style.opacity !== "0")
        damageEdge.style.opacity = "0";
      if (damageAge < damageDuration) {
        const progress = damageAge / damageDuration;
        const x = Math.max(42, Math.min(R.width - 42, launcher.x));
        const y = launcher.y + (damageBelow ? 45 : -31) - progress * 11;
        const label = t("lifeLost");
        ctx.save();
        ctx.globalAlpha = Math.min(1, (1 - progress) / 0.4);
        ctx.font = "bold 17px sans-serif";
        ctx.textAlign = "center";
        ctx.lineJoin = "round";
        ctx.strokeStyle = "#fff8ed";
        ctx.lineWidth = 3;
        ctx.strokeText(label, x, y);
        ctx.fillStyle = "#a13f36";
        ctx.fillText(label, x, y);
        ctx.restore();
      }
      if (combo) {
        ctx.fillStyle = "#416950";
        ctx.font = "bold 13px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(
          t("combo", { n: combo.count }),
          launcher.x,
          damageAge < damageDuration && damageBelow
            ? Math.max(15, launcher.y - 31)
            : Math.min(R.height - 5, launcher.y + 46),
        );
      }
    }
    function tick(now) {
      frame = null;
      if (!active()) return;
      const dt = last === null ? 0 : Math.min(0.06, (now - last) / 1000);
      last = now;
      reload = Math.min(1, reload + dt / 0.15);
      exchange = Math.min(1, exchange + dt / 0.17);
      if (combo && (combo.age += dt) > 0.8) combo = null;
      damageAge = Math.min(damageDuration, damageAge + dt);
      const before = state.score;
      const livesBefore = state.lives;
      R.advance(state, dt, (_, count) => {
        if (count > 1) combo = { count, age: 0 };
      });
      updateFeeders(dt);
      if (state.lives < livesBefore) damageAge = 0;
      const clearedNext =
        state.level === completed + 1 &&
        (state.phase === "cleared" || state.phase === "won");
      if (clearedNext) completed = state.level;
      if (before !== state.score || clearedNext) saveProgress();
      if (before !== state.score || !showingBoard()) sync();
      else draw();
      if (!showingBoard()) {
        stop();
        view.focus("start");
      } else schedule();
    }
    function measure() {
      if (selecting) return;
      const scale = Math.min(window.devicePixelRatio || 1, 3);
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * scale));
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * scale));
      paintScenery();
      draw();
    }
    function aim(e) {
      const box = canvas.getBoundingClientRect();
      const scale = Math.min(box.width / R.width, box.height / R.height);
      const x = (e.clientX - box.left - box.width / 2) / scale + R.width / 2;
      const y = (e.clientY - box.top - box.height / 2) / scale + R.height / 2;
      const launcher = R.origin(state);
      angle = Math.atan2(y - launcher.y, x - launcher.x);
      return state.pads.findIndex(
        (p, i) => i !== state.pad && Math.hypot(x - p.x, y - p.y) <= 20,
      );
    }
    listen(canvas, "contextmenu", (e) => e.preventDefault());
    listen(canvas, "pointerdown", (e) => {
      if (!active() || state.phase !== "playing" || e.pointerType !== "mouse")
        return;
      if (e.button === 2) {
        R.swap(state);
        reload = 1;
        exchange = 1 - exchange;
        draw();
        return;
      }
      if (e.button !== 0) return;
      const pad = aim(e);
      if (pad >= 0) {
        R.jump(state, pad);
        return;
      }
      if (R.fire(state, angle)) {
        exchange = 1;
        reload = 0;
        draw();
      }
    });
    listen(canvas, "pointermove", (e) => {
      if (active() && state.phase === "playing" && e.pointerType === "mouse")
        hoveredPad = aim(e);
    });
    listen(window, "blur", park);
    listen(document, "visibilitychange", () => {
      if (document.hidden) park();
    });
    listen(document, "worktime:languagechange", () => {
      help.refresh();
      sync();
    });
    const observer = new ResizeObserver(measure);
    observer.observe(canvas);
    saveProgress();
    chapter = R.stageDesign(nextLevel()).chapter;
    measure();
    sync();
    return {
      resize: measure,
      pause() {
        suspended = true;
        park();
      },
      resume() {
        suspended = false;
      },
      dispose() {
        disposed = true;
        stop();
        observer.disconnect();
        root.remove();
      },
    };
  },
});
