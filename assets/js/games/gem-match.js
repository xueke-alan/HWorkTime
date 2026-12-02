"use strict";
WorkTimeApp.games.register({
  id: "game-gem-match",
  nameKey: "games.gemMatch.name",
  descriptionKey: "games.gemMatch.description",
  icon: "game-gem-match",
  create({ container, signal }) {
    const { games, ui, services, i18n } = WorkTimeApp;
    const rules = games.gemMatchRules,
      size = rules.size;
    const key = services.gameArchive.keys["game-gem-match"];
    const storage = services.gameArchive.session();
    const art = rules.artwork.map((id) => services.emojiKitchen.get(id).url);
    const t = (key, values) => i18n.t("games.gemMatch." + key, values);
    const common = (key) => i18n.t("games.jump." + key);
    let saved,
      migrated = false,
      failed = false;
    try {
      const raw = JSON.parse(storage.getItem(key));
      saved = rules.restore(raw);
      migrated = !!saved && !Object.hasOwn(raw.state, "challenge");
    } catch {
      failed = true;
    }
    let state = saved?.state ?? rules.create(),
      best = saved?.best ?? 0;
    let paused = !!saved?.state.moves && !state.over,
      suspended = false;
    let selected = -1,
      focus = 0,
      pointer = null,
      busy = false,
      revision = 0;
    let tracks = [],
      disposed = false;
    let advanced = false;
    function node(parent, tag, cls = "") {
      const el = ui.native.createElement(tag);
      el.className = cls;
      parent.append(el);
      return el;
    }
    const on = (el, name, handler) =>
      el.addEventListener(name, handler, { signal });
    const root = node(container, "section", "game-session gem-game");
    const court = node(root, "div", "gem-court");
    const board = node(court, "div", "gem-board");
    board.setAttribute("role", "group");
    const cells = Array.from({ length: size * size }, (_, i) => {
      const el = node(board, "button", "gem-cell");
      el.type = "button";
      el.dataset.cell = String(i);
      const face = node(el, "span", "gem-face");
      const img = node(face, "img");
      img.alt = "";
      img.draggable = false;
      return { el, face, img };
    });
    const cover = node(court, "div", "gem-cover");
    const result = ui.mountGameResult(cover, signal);
    const side = node(root, "section", "gem-panel");
    const stats = node(side, "dl", "gem-stats");
    const meters = ["needed", "left", "stage", "score", "best", "chain"].map(
      (name) => {
        const box = node(stats, "div");
        box.dataset.stat = name;
        return { name, label: node(box, "dt"), value: node(box, "dd") };
      },
    );
    const controls = node(side, "div", "gem-actions");
    function command(icon, run) {
      const btn = node(controls, "button", "game-button game-icon-button");
      btn.type = "button";
      games.setIcon(btn, icon);
      on(btn, "click", run);
      return btn;
    }
    const pause = command("pause", () => {
      if (suspended || state.over) return;
      paused = !paused;
      settle();
      render();
      if (paused) result.focus("gem-match", "resume");
      else focusCell();
    });
    const restart = command("restart-alt", () => prompt.open(restart));
    const help = games.createHelp({
      root,
      controls,
      signal,
      text: () => [t("challengeHelp"), t("help")].join("\n\n"),
      onChange(open) {
        if (open) {
          settle();
          render();
        }
      },
    });
    const hint = node(side, "p", "gem-hint");
    const milestone = node(side, "p", "gem-milestone");
    milestone.setAttribute("role", "status");
    const warning = node(side, "p", "gem-warning");
    warning.setAttribute("role", "status");
    const prompt = games.createRestartPrompt({
      host: court,
      signal,
      onOpen() {
        settle();
        render();
      },
      onConfirm() {
        state = rules.create();
        advanced = false;
        focus = 0;
        paused = false;
        save();
        render();
        focusCell();
      },
    });
    function save() {
      try {
        storage.setItem(key, JSON.stringify({ version: 1, state, best }));
        failed = false;
      } catch {
        failed = true;
      }
    }
    function settle() {
      revision++;
      busy = false;
      selected = -1;
      pointer = null;
      tracks.forEach((track) => track.cancel());
      tracks = [];
    }
    function focusCell() {
      cells[focus].el.focus({ preventScroll: true });
    }
    function available() {
      return (
        !disposed &&
        !signal.aborted &&
        !paused &&
        !suspended &&
        !busy &&
        !state.over &&
        !prompt.isOpen() &&
        !help.isOpen()
      );
    }
    function paintBoard(pieces) {
      pieces.forEach(({ color, kind }, i) => {
        const { el, face, img } = cells[i];
        face.dataset.kind = kind;
        face.dataset.color = color === null ? "" : String(color);
        img.hidden = color === null;
        if (color !== null && img.getAttribute("src") !== art[color])
          img.setAttribute("src", art[color]);
        el.tabIndex = i === focus ? 0 : -1;
        el.setAttribute("aria-pressed", String(i === selected));
        const label =
          color === null
            ? t("rainbow")
            : t("color" + color) + (kind === "plain" ? "" : " · " + t(kind));
        el.setAttribute(
          "aria-label",
          Math.floor(i / size) + 1 + ", " + ((i % size) + 1) + " · " + label,
        );
      });
    }
    function tooltip(button, label) {
      button.setAttribute("aria-label", label);
      button.dataset.hintText = label;
    }
    function paintStats(score, chain, challenge, record = best) {
      const values = {
        score,
        best: Math.max(record, score),
        stage: challenge.stage,
        needed: Math.max(
          0,
          rules.stageTarget(challenge.stage) - challenge.points,
        ),
        left: challenge.left,
        chain: "×" + chain,
      };
      stats.dataset.lowMoves = String(
        challenge.left >= 1 && challenge.left <= 3,
      );
      for (const { name, label, value } of meters) {
        label.textContent = ["best", "score"].includes(name)
          ? common(name)
          : t(name);
        value.textContent = String(values[name]);
      }
    }
    function render() {
      paintBoard(state.board);
      paintStats(state.score, state.chain, state.challenge);
      board.setAttribute("aria-label", t("name"));
      board.inert = paused || state.over || suspended;
      hint.textContent = t("controls");
      milestone.textContent =
        advanced && !state.over
          ? t("advanced", { stage: state.challenge.stage })
          : "";
      milestone.hidden = !milestone.textContent;
      warning.textContent = common("saveFailed");
      warning.hidden = !failed;
      games.setIcon(pause, paused ? "play-arrow" : "pause");
      tooltip(pause, common(paused ? "resume" : "pause"));
      tooltip(restart, common("restart"));
      pause.disabled = state.over || suspended;
      cover.hidden = !paused && !state.over;
      if (!cover.hidden)
        result.update({
          game: "gem-match",
          title: state.over
            ? t(state.challenge.reason === "moves" ? "outOfMoves" : "over")
            : common("paused"),
          detail: state.over
            ? [
                t("stage") + " " + state.challenge.stage,
                ...(state.challenge.reason === "moves"
                  ? [
                      t("shortfall", {
                        points:
                          rules.stageTarget(state.challenge.stage) -
                          state.challenge.points,
                      }),
                    ]
                  : []),
                common("score") + " " + state.score,
                common("best") + " " + best,
              ].join(" · ")
            : undefined,
          actions: [
            state.over
              ? {
                  id: "retry",
                  label: common("restart"),
                  run: () => prompt.open(cover.querySelector("button")),
                }
              : {
                  id: "resume",
                  label: common("resume"),
                  run() {
                    if (suspended) return;
                    paused = false;
                    render();
                    focusCell();
                  },
                },
          ],
        });
    }
    async function animate(entries, duration, token) {
      const start = document.timeline?.currentTime;
      const batch = entries.map(([i, frames]) =>
        ui.animationCompat.animate(
          cells[i].face,
          frames,
          { duration, easing: "ease-in-out", fill: "both" },
          start,
        ),
      );
      tracks = batch;
      await Promise.all(batch.map((track) => track.finished));
      if (token !== revision) return false;
      tracks = [];
      return true;
    }
    async function exchange(a, b) {
      if (!available() || !rules.adjacent(a, b)) return;
      const previous = state;
      const previousBest = best;
      const move = rules.turn(state, a, b);
      selected = -1;
      focus = b;
      busy = true;
      const token = ++revision;
      // Commit the whole turn before displaying its first frame.
      if (move) {
        state = move.state;
        advanced = state.challenge.stage > previous.challenge.stage;
        milestone.hidden = true;
        best = Math.max(best, state.score);
        save();
        paintStats(
          previous.score,
          0,
          { ...previous.challenge, left: previous.challenge.left - 1 },
          previousBest,
        );
      }
      paintBoard(previous.board);
      const first = cells[a].el.getBoundingClientRect(),
        last = cells[b].el.getBoundingClientRect();
      const dx = last.left - first.left,
        dy = last.top - first.top;
      const still = { transform: "translate(0,0)" };
      const swapFrames = (sign) => {
        const shifted = {
          transform: "translate(" + sign * dx + "px," + sign * dy + "px)",
        };
        return move ? [still, shifted] : [still, shifted, still];
      };
      if (
        !(await animate(
          [
            [a, swapFrames(1)],
            [b, swapFrames(-1)],
          ],
          move ? 140 : 240,
          token,
        ))
      )
        return;
      if (move) {
        paintBoard(move.swapped);
        let score = previous.score;
        const step =
          cells[size].el.getBoundingClientRect().top -
          cells[0].el.getBoundingClientRect().top;
        for (const [index, wave] of move.waves.entries()) {
          score += wave.gain;
          paintStats(
            score,
            index + 1,
            {
              ...previous.challenge,
              left: previous.challenge.left - 1,
              points: previous.challenge.points + (score - previous.score),
            },
            previousBest,
          );
          const fade = [
            { opacity: 1, transform: "scale(1)" },
            { opacity: 0, transform: "scale(.45)" },
          ];
          if (
            !(await animate(
              wave.cleared.map((i) => [i, fade]),
              145,
              token,
            ))
          )
            return;
          paintBoard(wave.board);
          const drops = wave.falls.map(({ to, rows }) => [
            to,
            [{ transform: "translateY(" + -rows * step + "px)" }, still],
          ]);
          if (!(await animate(drops, 210, token))) return;
        }
      }
      busy = false;
      render();
      if (state.over) result.focus("gem-match", "retry");
    }
    function select(i) {
      if (!available()) return;
      if (rules.adjacent(selected, i)) {
        exchange(selected, i);
        return;
      }
      selected = selected === i ? -1 : i;
      focus = i;
      paintBoard(state.board);
    }
    const cellAt = (el) => el.closest(".gem-cell");
    on(board, "click", (event) => {
      const el = cellAt(event.target);
      // Physical gestures are handled on release. Native keyboard and AT clicks have detail 0.
      if (el && event.detail === 0) select(Number(el.dataset.cell));
    });
    on(board, "keydown", (event) => {
      const dir = {
        ArrowLeft: -1,
        ArrowRight: 1,
        ArrowUp: -size,
        ArrowDown: size,
      }[event.key];
      if (!dir || !available()) return;
      event.preventDefault();
      event.stopPropagation();
      const from = Number(cellAt(event.target)?.dataset.cell);
      if (rules.adjacent(from, from + dir)) {
        focus = from + dir;
        paintBoard(state.board);
        focusCell();
      }
    });
    on(board, "pointerdown", (event) => {
      const el = cellAt(event.target);
      if (!el || !available() || !event.isPrimary || event.button !== 0) return;
      pointer = {
        id: event.pointerId,
        from: Number(el.dataset.cell),
        x: event.clientX,
        y: event.clientY,
      };
      el.setPointerCapture(event.pointerId);
    });
    on(board, "pointerup", (event) => {
      if (pointer?.id !== event.pointerId) return;
      const { from, x, y } = pointer;
      pointer = null;
      if (!available()) return;
      const dx = event.clientX - x,
        dy = event.clientY - y;
      if (
        Math.max(Math.abs(dx), Math.abs(dy)) <
        Math.max(8, cells[from].el.clientWidth * 0.25)
      )
        select(from);
      else {
        const offset =
          Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : Math.sign(dy) * size;
        exchange(from, from + offset);
      }
      focusCell();
    });
    on(board, "pointercancel", () => {
      pointer = null;
    });
    on(board, "lostpointercapture", () => {
      pointer = null;
    });
    on(document, "worktime:languagechange", () => {
      settle();
      render();
      help.refresh();
    });
    signal.addEventListener("abort", settle, { once: true });
    if (!saved || migrated) save();
    render();
    return {
      pause() {
        suspended = true;
        paused = !state.over;
        settle();
        render();
      },
      resume() {
        suspended = false;
        render();
      },
      dispose() {
        disposed = true;
        settle();
        root.remove();
      },
    };
  },
});
