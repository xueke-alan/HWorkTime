"use strict";
WorkTimeApp.games.register({
  id: "game-screw-sort",
  nameKey: "games.screwSort.name",
  descriptionKey: "games.screwSort.description",
  icon: "game-screw-sort",
  create({ container, signal }) {
    const { games, ui } = WorkTimeApp;
    const rules = games.screwSortRules,
      levels = WorkTimeApp.data.screwSort;
    const archive = WorkTimeApp.services.gameArchive,
      storage = archive.session();
    const key = archive.keys["game-screw-sort"];
    const t = (key, args) => WorkTimeApp.i18n.t("games.screwSort." + key, args);
    const common = (key, args) =>
      WorkTimeApp.i18n.t("games.lights." + key, args);
    const marks = {
      A: "◆",
      B: "●",
      C: "▲",
      D: "■",
      E: "★",
      F: "♥",
      G: "☾",
      H: "✿",
      I: "☀",
      J: "✦",
    };
    const colorName = (c) => t("colors").split("|")[c.charCodeAt(0) - 65];
    const chapterName = (index) => t("chapters").split("|")[index];
    const levelName = (l) =>
      l.nameIndex !== undefined
        ? t("levels").split("|")[l.nameIndex]
        : chapterName(l.chapter) + " · " + (l.variation + 1);
    const listen = (el, type, fn) => el.addEventListener(type, fn, { signal });
    function node(parent, tag, cls = "") {
      const el = ui.native.createElement(tag);
      el.className = cls;
      parent.append(el);
      return el;
    }
    function button(parent, fn) {
      const el = node(parent, "button", "game-button");
      el.type = "button";
      listen(el, "click", () => {
        if (!paused && !disposed) fn();
      });
      return el;
    }
    let data = rules.fresh(),
      failed = false;
    try {
      const raw = storage.getItem(key);
      if (raw !== null)
        data = archive.normalize("game-screw-sort", JSON.parse(raw));
    } catch {
      failed = true;
    }
    function lastUnlockedIndex() {
      const firstIncomplete = levels.findIndex((l) => !data.completed[l.id]);
      return firstIncomplete === -1 ? levels.length - 1 : firstIncomplete;
    }
    let unlocked = lastUnlockedIndex();
    let level = levels.find((l, i) => i <= unlocked && l.id === data.current),
      choosing = !level;
    let state,
      elapsed = 0,
      started = null,
      paused = false,
      disposed = false;
    let activeMoves = 0,
      generation = 0;
    let lastLanding = Promise.resolve(),
      rackReady = lastLanding;
    const boardExtractions = new Map();
    const tracks = new Set();
    const root = node(container, "section", "game-session game-screw-sort");
    let selectedRange = Math.floor(
      (choosing ? unlocked : levels.indexOf(level)) / 10,
    );
    const catalog = games.createLevelPicker({
      container: root,
      id: "screw-sort-levels",
      signal,
      onCategoryChange(index) {
        selectedRange = index;
        render();
      },
      onSelectLevel(id) {
        if (!paused && !disposed) open(levels.find((entry) => entry.id === id));
      },
    });
    const play = node(root, "div", "screw-play");
    const court = node(play, "div", "screw-court");
    const stage = node(court, "div", "screw-stage");
    const board = node(stage, "div", "screw-board");
    const rack = node(court, "div", "screw-rack");
    const side = node(play, "aside", "screw-side");
    const tools = node(side, "div", "screw-panel-tools");
    const choose = button(tools, showChooser);
    const header = node(side, "header", "screw-header");
    const heading = node(header, "div"),
      number = node(heading, "small"),
      title = node(heading, "h3");
    const timer = node(side, "dl", "game-stat screw-timer");
    const timeLabel = node(timer, "dt"),
      timeValue = node(timer, "dd");
    const cover = node(side, "div", "screw-cover");
    const result = ui.mountGameResult(
      node(cover, "div", "screw-result"),
      signal,
    );
    const hint = node(side, "p", "screw-hint");
    hint.setAttribute("role", "status");
    const controls = node(side, "div", "screw-controls");
    const back = button(controls, () => {
      if (!state.path.length) return;
      cancelMotion();
      state = rules.undo(level, state);
      save();
      render();
      focusPlay();
    });
    const restart = button(controls, () => prompt.open(restart));
    const help = games.createHelp({
      root: side,
      controls: tools,
      signal,
      text: () => t("help"),
      onChange: (opened) => {
        court.inert = opened;
      },
    });
    const prompt = games.createRestartPrompt({
      host: side,
      signal,
      labels: () => ({
        title: t("confirm"),
        cancel: common("cancel"),
        accept: common("restart"),
      }),
      onConfirm: () => open(level, true),
    });
    const warning = node(side, "p", "screw-hint");
    warning.setAttribute("role", "status");
    function checkpoint() {
      if (started !== null) elapsed += Math.max(0, performance.now() - started);
      started = null;
    }
    function runClock() {
      if (
        started === null &&
        !disposed &&
        !paused &&
        !document.hidden &&
        document.hasFocus() &&
        !choosing &&
        !rules.won(level, state)
      )
        started = performance.now();
    }
    function time() {
      const seconds = Math.floor(
        (elapsed + (started === null ? 0 : performance.now() - started)) / 1000,
      );
      return (
        Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0")
      );
    }
    function paintTime() {
      if (!choosing) timeValue.textContent = time();
    }
    function save() {
      checkpoint();
      if (level)
        data.drafts[level.id] = {
          path: state.path.slice(),
          elapsed: Math.floor(elapsed),
          ...(state.legacySteps && { legacySteps: state.legacySteps }),
          ...(state.previousSteps && { previousSteps: state.previousSteps }),
        };
      data.current = choosing ? null : level.id;
      try {
        storage.setItem(key, JSON.stringify(data));
        failed = false;
      } catch {
        failed = true;
      }
      paintWarnings();
    }
    function paintWarnings() {
      for (const el of [warning]) {
        el.hidden = !failed;
        el.textContent = failed ? common("saveFailed") : "";
      }
    }
    function readDraft() {
      const draft = data.drafts[level.id];
      state = draft
        ? rules.replay(
            level,
            draft.path,
            draft.legacySteps,
            draft.previousSteps,
          )
        : rules.create(level);
      elapsed = draft?.elapsed ?? 0;
    }
    function open(next, reset = false) {
      if (disposed || paused || levels.indexOf(next) > unlocked) return;
      cancelMotion();
      if (level) save();
      level = next;
      choosing = false;
      if (reset) delete data.drafts[level.id];
      readDraft();
      save();
      render();
      focusPlay();
    }
    function showChooser() {
      if (disposed || paused) return;
      cancelMotion();
      choosing = true;
      save();
      selectedRange = Math.floor(levels.indexOf(level) / 10);
      render();
      catalog.focus(level.id);
    }
    function focusPlay() {
      if (rules.won(level, state)) result.focus("screw-sort", "continue");
      else
        (board.querySelector("button:enabled") || back).focus({
          preventScroll: true,
        });
    }
    function hole(parent, color) {
      const el = node(parent, "span", "screw-hole");
      if (color) {
        const cap = node(el, "span", "screw-head");
        cap.dataset.color = color;
        node(cap, "span").textContent = marks[color];
      }
      el.setAttribute("aria-hidden", "true");
    }
    function paintCase(line, color, count, queueIndex, slot) {
      const el = node(line, "div", "screw-box");
      el.dataset.queue = queueIndex;
      el.dataset.color = color;
      el.dataset.mark = marks[color];
      el.setAttribute("role", "img");
      const locked = slot === undefined;
      el.setAttribute(
        "aria-label",
        (locked
          ? t("next") + " · " + WorkTimeApp.i18n.t("games.levelStatus.locked")
          : t("boxes")) +
          " · " +
          colorName(color) +
          (locked ? "" : " " + count + "/3"),
      );
      if (!locked) el.dataset.slot = slot;
      const slots = node(el, "div", "screw-sockets");
      for (let i = 0; i < 3; i++) hole(slots, i < count ? color : null);
      if (locked) {
        const lock = node(el, "span", "screw-case-lock");
        lock.setAttribute("aria-hidden", "true");
        node(lock, "span", "screw-shackle");
      }
    }
    function paintRack(boxes, tray, next) {
      rack.replaceChildren();
      const line = node(rack, "div", "screw-case-line");
      line.dataset.capacity = level.activeBoxes;
      for (const [slot, box] of [...boxes.entries()]
        .filter(([, b]) => b)
        .sort((a, b) => a[1].queueIndex - b[1].queueIndex)) {
        paintCase(line, box.color, box.count, box.queueIndex, slot);
      }
      if (level.queue[next]) paintCase(line, level.queue[next], 0, next);
      const spare = node(rack, "div", "screw-tray");
      spare.setAttribute("role", "img");
      spare.setAttribute(
        "aria-label",
        t("tray") +
          " " +
          tray.length +
          "/" +
          rules.capacity +
          " " +
          tray.map(colorName).join(", "),
      );
      for (let i = 0; i < rules.capacity; i++) hole(spare, tray[i]);
    }
    async function advanceCase(boxes, tray, next, event, token) {
      const line = rack.querySelector(".screw-case-line");
      const positions = new Map(
        Array.from(line.children, (el) => [
          el.dataset.queue,
          el.getBoundingClientRect().left,
        ]),
      );
      const full = line.querySelector('[data-slot="' + event.slot + '"]');
      full.style.opacity = "0";
      const leaving = [
        animate(
          full,
          [{ opacity: 1 }, { opacity: 0, transform: "translateY(-8px)" }],
          180,
        ),
      ];
      const lock = line.querySelector(".screw-case-lock");
      if (lock) {
        lock.style.opacity = "0";
        const shackle = lock.querySelector(".screw-shackle");
        shackle.style.transform = "translate(2px,-3px) rotate(28deg)";
        leaving.push(
          animate(
            shackle,
            [{ transform: "none" }, { transform: shackle.style.transform }],
            150,
          ),
          animate(
            lock,
            [{ opacity: 1 }, { opacity: 1, offset: 0.55 }, { opacity: 0 }],
            180,
          ),
        );
      }
      await Promise.all(leaving);
      if (token !== generation) return;
      boxes[event.slot] = event.color
        ? { color: event.color, count: 0, queueIndex: next }
        : null;
      paintRack(boxes, tray, next + (event.color ? 1 : 0));
      const sliding = [];
      for (const el of rack.querySelector(".screw-case-line").children) {
        const previous = positions.get(el.dataset.queue);
        if (previous === undefined) {
          sliding.push(
            animate(
              el,
              [
                { opacity: 0, transform: "translateX(45%)" },
                { opacity: 1, transform: "translateX(0)" },
              ],
              240,
            ),
          );
        } else {
          const dx = previous - el.getBoundingClientRect().left;
          if (dx)
            sliding.push(
              animate(
                el,
                [
                  { transform: `translateX(${dx}px)` },
                  { transform: "translateX(0)" },
                ],
                240,
              ),
            );
        }
      }
      await Promise.all(sliding);
    }
    function position(el, x, y, w, h) {
      Object.assign(el.style, {
        left: x + "%",
        top: y + "%",
        width: w + "%",
        height: h + "%",
      });
    }
    function paintBoard() {
      board.replaceChildren();
      board.style.aspectRatio = level.width + "/" + level.height;
      for (const [i, b] of level.boards.entries()) {
        if (!state.left[i]) continue;
        const wood = node(board, "div", "screw-plank");
        wood.dataset.board = i;
        wood.style.zIndex = String(level.boards.length - i);
        wood.dataset.tint = b.tint;
        const face = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "svg",
        );
        face.setAttribute("class", "screw-face");
        face.setAttribute("viewBox", "0 0 100 100");
        face.setAttribute("preserveAspectRatio", "none");
        face.setAttribute("aria-hidden", "true");
        const cut = document.createElementNS(face.namespaceURI, "path");
        cut.setAttribute("class", "screw-cut");
        cut.setAttribute("d", b.path);
        cut.setAttribute("fill-rule", "evenodd");
        cut.setAttribute("vector-effect", "non-scaling-stroke");
        face.append(cut);
        if (b.shape === "bear") {
          const print = (d, color, stroke = false) => {
            const ink = document.createElementNS(face.namespaceURI, "path");
            ink.setAttribute("d", d);
            ink.setAttribute("fill", stroke ? "none" : color);
            if (stroke) {
              ink.setAttribute("stroke", color);
              ink.setAttribute("stroke-width", "1.4");
              ink.setAttribute("stroke-linecap", "round");
            }
            face.append(ink);
          };
          print(
            "M29 27a2 2.4 0 1 0 4 0a2 2.4 0 1 0 -4 0 M67 27a2 2.4 0 1 0 4 0a2 2.4 0 1 0 -4 0 M46 30Q50 28 54 30Q53 34 50 34Q47 33 46 30",
            "#4e4566",
          );
          print(
            "M50 33v2q-2.5 3.5-5.5 0 M50 35q2.5 3.5 5.5 0",
            "#4e4566",
            true,
          );
          print(
            "M22 32a4 1.8 0 1 0 8 0a4 1.8 0 1 0 -8 0 M70 32a4 1.8 0 1 0 8 0a4 1.8 0 1 0 -8 0",
            "#ffb7c5",
          );
        }
        wood.append(face);
        const pose = state.poses[i];
        if (pose) {
          wood.style.transformOrigin = origin(b, pose);
          wood.style.transform = "rotate(" + pose.angle + "rad)";
        }
        position(
          wood,
          (100 * b.x) / level.width,
          (100 * b.y) / level.height,
          (100 * b.w) / level.width,
          (100 * b.h) / level.height,
        );
        for (const id of b.screws) {
          const s = level.screws[id],
            removed = state.removed.has(id);
          const el = node(
            wood,
            removed ? "span" : "button",
            removed ? "screw-scar" : "screw-head",
          );
          const size = removed ? 10 : 22;
          position(
            el,
            (100 * (s.x - b.x - size / 2)) / b.w,
            (100 * (s.y - b.y - size / 2)) / b.h,
            (100 * size) / b.w,
            (100 * size) / b.h,
          );
          if (removed) continue;
          el.type = "button";
          el.dataset.screw = id;
          el.dataset.color = s.color;
          el.disabled = !rules.canMove(level, state, id);
          if (!rules.exposed(level, state, id))
            el.setAttribute("aria-hidden", "true");
          el.setAttribute(
            "aria-label",
            t("screw", { color: colorName(s.color), n: id + 1 }),
          );
          node(el, "span").textContent = marks[s.color];
        }
      }
      board.setAttribute("role", "group");
      board.setAttribute("aria-label", levelName(level));
    }
    function render() {
      help.refresh();
      paintWarnings();
      catalog.setVisible(choosing);
      play.hidden = choosing;
      if (choosing) {
        catalog.update({
          selectedCategoryId: selectedRange,
          currentLevelId: level?.id,
          onReturn: level ? () => open(level) : null,
          notice: failed ? common("saveFailed") : "",
          categories: games
            .levelRanges(levels.length)
            .map((range, i) => ({ ...range, description: chapterName(i) })),
          levels: levels.map((entry, i) => ({
            id: entry.id,
            categoryId: Math.floor(i / 10),
            number: i + 1,
            title: levelName(entry),
            label: levelName(entry),
            completed: !!data.completed[entry.id],
            locked: i > unlocked,
            hasDraft: !!data.drafts[entry.id]?.path.length,
          })),
        });
        return;
      }
      const index = levels.indexOf(level),
        won = rules.won(level, state);
      number.textContent = common("level", { number: index + 1 });
      title.textContent = levelName(level);
      timeLabel.textContent = t("elapsed");
      choose.textContent = common("choose");
      back.textContent = common("undo");
      back.disabled = !state.path.length || won;
      restart.textContent = common("restart");
      paintBoard();
      paintRack(state.boxes, state.tray, state.next);
      cover.hidden = !won;
      controls.hidden = won;
      hint.hidden = won;
      choose.hidden = won && index === levels.length - 1;
      const blocked = !won && !board.querySelector("button:enabled");
      hint.textContent = won
        ? ""
        : t(
            blocked
              ? "blocked"
              : index === 50 && !state.path.length
                ? "thirdBox"
                : index
                  ? "plan"
                  : state.path.length
                    ? "staged"
                    : "opening",
          );
      hint.classList.toggle("is-blocked", blocked);
      if (won) {
        const next = levels[index + 1];
        result.update({
          game: "screw-sort",
          title: t("won"),
          actions: [
            {
              id: "continue",
              label: common(next ? "next" : "choose"),
              run: () => (next ? open(next) : showChooser()),
            },
            {
              id: "again",
              label: common("again"),
              run: () => open(level, true),
            },
          ],
        });
      }
      runClock();
      paintTime();
    }
    function cancelMotion() {
      generation++;
      activeMoves = 0;
      lastLanding = Promise.resolve();
      rackReady = lastLanding;
      boardExtractions.clear();
      for (const track of tracks) track.cancel();
      tracks.clear();
      for (const flyer of court.querySelectorAll(".screw-flight"))
        flyer.remove();
    }
    async function animate(el, frames, duration, easing = "ease-out") {
      const track = ui.animationCompat.animate(el, frames, {
        duration,
        easing,
        fill: "both",
      });
      tracks.add(track);
      await track.finished;
      tracks.delete(track);
    }
    function origin(b, pose) {
      return (
        ((pose.x - b.x) * 100) / b.w + "% " + ((pose.y - b.y) * 100) / b.h + "%"
      );
    }
    async function releaseBoard(event, token) {
      if (!event) return;
      const wood = board.querySelector('[data-board="' + event.board + '"]');
      if (event.type === "swing") {
        const pose = state.poses[event.board];
        if (!pose) return;
        wood.style.transformOrigin = origin(level.boards[event.board], pose);
        const frames = [
          [0, 0],
          [0.53, 1.14],
          [0.78, 0.97],
          [1, 1],
        ].map(([offset, factor], i) => ({
          offset,
          transform: "rotate(" + pose.angle * factor + "rad)",
          easing: i === 0 ? "cubic-bezier(.45,0,.34,1)" : "ease-in-out",
        }));
        wood.style.transform = frames.at(-1).transform;
        await animate(wood, frames, 560, "linear");
      } else {
        const transform = getComputedStyle(wood).transform;
        const rotation = transform === "none" ? "rotate(0rad)" : transform;
        const distance =
          stage.getBoundingClientRect().bottom -
          wood.getBoundingClientRect().top +
          4;
        await animate(
          wood,
          [
            { transform: "translateY(0px) " + rotation },
            { transform: "translateY(" + distance + "px) " + rotation },
          ],
          Math.max(220, Math.min(500, Math.sqrt(distance / 0.002))),
          "cubic-bezier(.45,0,.8,.55)",
        );
        if (token === generation) wood.hidden = true;
      }
    }
    function liftScrew(source, color) {
      const transform = getComputedStyle(source.parentElement).transform;
      const matrix = transform === "none" ? null : new DOMMatrix(transform);
      const initialAngle = matrix ? Math.atan2(matrix.b, matrix.a) : 0;
      const from = source.getBoundingClientRect(),
        area = court.getBoundingClientRect();
      // A hanging piece rotates the button's bounding box. Recover the cap's
      // actual diameter so that the moving screw starts exactly on the pin.
      const diameter =
        from.width /
        (Math.abs(Math.cos(initialAngle)) + Math.abs(Math.sin(initialAngle)));
      const x = from.left + from.width / 2,
        y = from.top + from.height / 2;
      const flyer = node(court, "div", "screw-flight");
      flyer.setAttribute("aria-hidden", "true");
      flyer.dataset.color = color;
      const thread = node(flyer, "span", "screw-thread");
      const head = node(flyer, "span", "screw-flight-head");
      node(head, "span").textContent = marks[color];
      Object.assign(flyer.style, {
        left: x - area.left - court.clientLeft - diameter / 2 + "px",
        top: y - area.top - court.clientTop - diameter / 2 + "px",
        width: diameter + "px",
        height: diameter + "px",
      });
      source.className = "screw-scar";
      source.style.transform = "scale(.38)";
      source.disabled = true;
      const degrees = (initialAngle * 180) / Math.PI;
      const lifted = `translateY(-70%) scale(1.06,.8) rotate(${degrees - 540}deg)`;
      head.style.transform = lifted;
      const raised = Promise.all([
        animate(
          head,
          [
            { transform: `translateY(0%) scale(1) rotate(${degrees}deg)` },
            {
              transform: `translateY(-21%) scale(1.03,.95) rotate(${degrees - 190}deg)`,
              offset: 0.36,
            },
            { transform: lifted },
          ],
          390,
          "cubic-bezier(.35,.05,.55,1)",
        ),
        animate(
          thread,
          [{ transform: "scaleY(0)" }, { transform: "scaleY(1)" }],
          390,
          "ease-in",
        ),
      ]);
      async function flyTo(target) {
        const to = target.getBoundingClientRect(),
          launch = flyer.getBoundingClientRect();
        const dx = to.left + to.width / 2 - launch.left - launch.width / 2,
          dy = to.top + to.height / 2 - launch.top - launch.height / 2;
        const fit = Math.min(to.width, to.height) / diameter;
        const landed = `translate(${dx}px,${dy}px) scale(${fit})`;
        const seated = `translateY(0%) scale(1) rotate(${degrees - 600}deg)`;
        flyer.style.transform = landed;
        head.style.transform = seated;
        thread.style.transform = "scaleY(0)";
        await Promise.all([
          animate(
            flyer,
            [
              { transform: "translate(0px,0px) scale(1)" },
              {
                transform: `translate(${dx * 0.44}px,${dy * 0.44 - diameter * 0.8}px) scale(.95)`,
                offset: 0.45,
              },
              { transform: landed },
            ],
            230,
          ),
          animate(head, [{ transform: lifted }, { transform: seated }], 230),
          animate(
            thread,
            [
              { transform: "scaleY(1)" },
              { transform: "scaleY(1)", offset: 0.55 },
              { transform: "scaleY(0)" },
            ],
            230,
          ),
        ]);
      }
      return { flyer, raised, flyTo };
    }
    async function take(id) {
      if (paused || disposed || choosing || prompt.isOpen()) return;
      const boxes = state.boxes.map((b) => b && { ...b }),
        tray = [...state.tray];
      let next = state.next;
      const events = rules.move(level, state, id);
      if (!events) return;
      const token = generation;
      activeMoves++;
      if (rules.won(level, state)) {
        data.completed[level.id] = state.path.slice();
        unlocked = lastUnlockedIndex();
        if (state.legacySteps) data.legacyWins[level.id] = state.legacySteps;
        else delete data.legacyWins[level.id];
        if (state.previousSteps)
          data.previousWins[level.id] = state.previousSteps;
        else delete data.previousWins[level.id];
      }
      save();
      runClock();
      back.disabled = rules.won(level, state);
      const { slot, color } = events[0],
        boardIndex = level.screws[id].board;
      const source = board.querySelector('[data-screw="' + id + '"]');
      const hadFocus = document.activeElement === source;
      const screw = liftScrew(source, color);
      for (const pin of board.querySelectorAll("button[data-screw]")) {
        const pinId = Number(pin.dataset.screw);
        pin.disabled = !rules.canMove(level, state, pinId);
        if (rules.exposed(level, state, pinId))
          pin.removeAttribute("aria-hidden");
        else pin.setAttribute("aria-hidden", "true");
      }
      if (hadFocus && !rules.won(level, state)) focusPlay();

      // The glass releases when all screws being extracted from this piece clear it.
      const cleared = Promise.all([
        boardExtractions.get(boardIndex),
        screw.raised,
      ]);
      boardExtractions.set(boardIndex, cleared);
      const release = events.find(
        (e) => e.type === "drop" || e.type === "swing",
      );
      const fall = cleared.then(() => {
        if (token === generation) return releaseBoard(release, token);
      });

      // Independent flights share the current rack layout. Only a case change
      // moves their destinations, so later flights wait for that transition.
      const flight = Promise.all([screw.raised, rackReady]).then(() => {
        if (token !== generation) return;
        const target =
          slot < 0
            ? rack.querySelector(".screw-tray").children[tray.length]
            : rack.querySelector('[data-slot="' + slot + '"] .screw-sockets')
                .children[boxes[slot].count];
        return screw.flyTo(target);
      });
      const landing = Promise.all([lastLanding, flight]).then(async () => {
        if (token !== generation) return;
        screw.flyer.remove();
        if (slot < 0) tray.push(color);
        else boxes[slot].count++;
        paintRack(boxes, tray, next);
        for (const e of events.slice(1)) {
          if (e.type === "drop" || e.type === "swing") continue;
          if (e.type === "box") {
            await advanceCase(boxes, tray, next, e, token);
            if (token !== generation) return;
            if (e.color) next++;
          } else {
            const cap = rack
              .querySelector(".screw-tray")
              .children[e.index].querySelector(".screw-head");
            const socket = rack.querySelector(
              '[data-slot="' + e.slot + '"] .screw-sockets',
            ).children[boxes[e.slot].count];
            const from = cap.getBoundingClientRect(),
              to = socket.getBoundingClientRect();
            const dx = to.left + to.width / 2 - from.left - from.width / 2,
              dy = to.top + to.height / 2 - from.top - from.height / 2;
            cap.style.zIndex = "2";
            await animate(
              cap,
              [
                { transform: "none" },
                {
                  transform: `translate(${dx}px,${dy}px) scale(${to.width / from.width})`,
                },
              ],
              160,
            );
            if (token !== generation) return;
            tray.splice(e.index, 1);
            boxes[e.slot].count++;
            paintRack(boxes, tray, next);
          }
        }
      });
      lastLanding = landing;
      if (events.some((e) => e.type === "box")) rackReady = landing;
      await Promise.all([fall, landing]);
      if (token !== generation || --activeMoves) return;
      const restoreFocus =
        board.contains(document.activeElement) ||
        document.activeElement === document.body;
      render();
      if (restoreFocus) focusPlay();
    }
    function takeTarget(e) {
      const el = e.target.closest("button[data-screw]");
      if (el && !el.disabled) void take(Number(el.dataset.screw));
    }
    listen(board, "pointerup", (e) => {
      if (e.pointerType === "touch" && e.button === 0) takeTarget(e);
    });
    listen(board, "click", (e) => {
      if (e.pointerType !== "touch") takeTarget(e);
    });
    function interrupt() {
      if (disposed) return;
      cancelMotion();
      if (level) save();
      render();
    }
    listen(document, "worktime:languagechange", interrupt);
    listen(document, "visibilitychange", interrupt);
    listen(window, "blur", interrupt);
    listen(window, "focus", runClock);
    listen(window, "pagehide", () => {
      checkpoint();
      if (level) save();
    });
    listen(window, "pageshow", runClock);
    const tick = setInterval(() => {
      if (started !== null) paintTime();
    }, 1000);
    function dispose() {
      catalog.dispose();
      if (disposed) return;
      disposed = true;
      clearInterval(tick);
      cancelMotion();
      if (level) save();
    }
    signal.addEventListener("abort", dispose, { once: true });
    if (level) readDraft();
    render();
    return {
      pause() {
        paused = true;
        interrupt();
      },
      resume() {
        paused = false;
        runClock();
      },
      dispose,
    };
  },
});
