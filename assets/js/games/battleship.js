"use strict";

WorkTimeApp.games.register({
  id: "game-battleship",
  nameKey: "games.battleship.name",
  descriptionKey: "games.battleship.description",
  icon: "game-battleship",
  create({ container, signal }) {
    const R = WorkTimeApp.games.battleshipRules;
    const archive = WorkTimeApp.services.gameArchive,
      storage = archive.session();
    const key = archive.keys["game-battleship"];
    const t = (name, params) =>
      WorkTimeApp.i18n.t("games.battleship." + name, params);
    const column = (index) => String.fromCharCode(65 + index);
    const coord = (p) =>
      column(p % state.boardSize) + (Math.floor(p / state.boardSize) + 1);
    function shipName(i) {
      const { type, number } = R.boards.get(state.boardSize).ships[i];
      const name = t("ship" + type);
      return number === null ? name : name + " " + number;
    }
    // Parts run from bow to stern. The whole miniature turns with the ship.
    const miniatures = [
      ["carrier", "runway", "plane", "plane", "island"],
      ["battleship", "turret", "turret", "bridge", "funnel", "turret"],
      ["cruiser", "turret", "bridge", "funnel", "funnel", "turret"],
      ["submarine", "fins", "hatch", "sail", "hatch"],
      ["destroyer", "turret", "bridge", "funnel", "landing"],
    ];
    let state,
      saveFailed = false;
    try {
      const raw = storage.getItem(key);
      if (raw) {
        const record = JSON.parse(raw);
        if (record?.version === 1) state = R.restore(record.state);
      }
      if (raw && !state) saveFailed = true;
    } catch {
      saveFailed = true;
    }
    let mode = state?.mode ?? "ai",
      rule = state?.rule ?? "single",
      boardSize = state?.boardSize ?? 10,
      difficulty = state?.difficulty ?? "normal";
    let setup = !state,
      battleView = null,
      selected = 0,
      held = null,
      previewPlacement = null,
      cursor = 0,
      paused = false,
      disposed = false,
      timer = null;
    function node(parent, tag, className, text) {
      const el = WorkTimeApp.ui.native.createElement(tag);
      if (className) el.className = className;
      if (text !== undefined) el.textContent = text;
      parent.append(el);
      return el;
    }
    const root = node(container, "section", "game-session game-battleship");
    const catalog = WorkTimeApp.games.createGameSetup({
      container: root,
      id: "battleship-settings",
      signal,
      visible: false,
      actionAttribute: "data-action",
      returnControlId: "resume",
      canInteract: active,
    });
    const play = node(root, "div", "sea-play");
    function button(parent, action, label, pressed) {
      const el = node(parent, "button", "game-button", label);
      el.type = "button";
      el.dataset.action = action;
      if (pressed !== undefined)
        el.setAttribute("aria-pressed", String(pressed));
      return el;
    }
    function group(parent, title) {
      const box = node(parent, "fieldset", "sea-choices");
      node(box, "legend", "", title);
      return box;
    }
    function player(side) {
      return state.mode === "ai"
        ? t(side ? "computer" : "you")
        : t("player", { n: side + 1 });
    }
    function persist() {
      try {
        storage.setItem(
          key,
          JSON.stringify({ version: 1, state: R.encode(state) }),
        );
        saveFailed = false;
      } catch {
        saveFailed = true;
      }
    }
    function cancel() {
      clearTimeout(timer);
      timer = null;
    }
    function active() {
      return !disposed && !signal.aborted && !paused && !document.hidden;
    }
    function schedule() {
      cancel();
      if (
        active() &&
        !setup &&
        state?.mode === "ai" &&
        state.phase === "battle" &&
        state.turn === 1
      ) {
        timer = setTimeout(() => {
          timer = null;
          if (!active() || setup || state.turn !== 1) return;
          shoot(R.choose(state.charts[1], state.difficulty));
        }, 700);
      }
    }
    function shoot(p) {
      const side = state.turn;
      const result = R.fire(state, p);
      if (!result) return;
      persist();
      render(state.phase === "finished" ? "setup" : "board", {
        side,
        p,
        result,
      });
      schedule();
    }
    function settings() {
      const hasMatch = state && state.phase !== "finished";
      catalog.update({
        title: t("settings"),
        categories: ["ai", "local"].map((id, order) => ({
          id,
          order,
          label: t(id),
        })),
        selectedCategoryId: mode,
        onCategoryChange: handle,
        introduction: t("description"),
        notice: saveFailed ? t("saveFailed") : "",
        onReturn: hasMatch ? () => handle("resume") : null,
        sections: [
          {
            id: "match",
            kind: "settings",
            fields: [
              {
                id: "size",
                label: t("boardSize"),
                value: boardSize,
                options: Array.from(R.boards.values(), ({ size, ships }) => ({
                  id: "size-" + size,
                  value: size,
                  label: t("boardOption", { size, count: ships.length }),
                })),
                onChange: (value) => handle("size-" + value),
              },
              ...(mode === "ai"
                ? [
                    {
                      id: "difficulty",
                      label: t("difficulty"),
                      value: difficulty,
                      options: ["easy", "normal", "hard"].map((value) => ({
                        value,
                        label: t(value),
                      })),
                      onChange: handle,
                    },
                  ]
                : []),
              {
                id: "rule",
                label: t("turnRule"),
                value: rule,
                options: ["single", "streak"].map((value) => ({
                  value,
                  label: t(value),
                })),
                onChange: handle,
              },
            ],
            actions: [
              {
                id: "start",
                label: t(hasMatch ? "replace" : "deploy"),
                run: () => handle("start"),
              },
            ],
          },
        ],
      });
    }
    function grid(parent, title, kind) {
      const size = state.boardSize;
      const section = node(parent, "section", "sea-chart sea-" + kind);
      node(section, "h4", "", title);
      const board = node(section, "div", "sea-grid");
      board.style.setProperty("--sea-size", String(size));
      board.setAttribute("role", "group");
      board.setAttribute("aria-label", title);
      node(board, "span");
      for (let col = 0; col < size; col++)
        node(board, "span", "sea-axis", column(col));
      const controls = kind !== "own";
      const sunkOnly = kind === "target";
      const cells = Array.from({ length: size * size }, (_, p) => {
        if (p % size === 0)
          node(board, "span", "sea-axis", String(Math.floor(p / size) + 1));
        const cell = node(board, controls ? "button" : "span", "sea-cell");
        if (controls) cell.type = "button";
        else cell.setAttribute("role", "img");
        return cell;
      });
      const miniaturesOnBoard = new Map();
      function paintFleet(chart, fleet, shot) {
        fleet.forEach((ship, i) => {
          if (sunkOnly && !chart.sunk[i]) return;
          let slot = miniaturesOnBoard.get(i);
          if (!slot) {
            const bow = ship[0],
              vertical = ship[1] - bow === size;
            const carrying = kind === "deploy" && held && selected === i;
            const layer = carrying
              ? node(board, "span", "sea-preview-layer")
              : board;
            slot = node(layer, "span", "sea-ship-slot");
            slot.setAttribute("aria-hidden", "true");
            slot.dataset.axis = vertical ? "v" : "h";
            slot.style.gridColumn =
              (bow % size) + 2 + " / span " + (vertical ? 1 : ship.length);
            slot.style.gridRow =
              Math.floor(bow / size) +
              2 +
              " / span " +
              (vertical ? ship.length : 1);
            const [model, ...parts] =
              miniatures[R.boards.get(size).ships[i].type];
            const hull = node(slot, "span", "sea-hull sea-" + model);
            node(hull, "i", "sea-keel");
            node(hull, "i", "sea-deck");
            for (const part of parts) node(hull, "i", "sea-" + part);
            if (carrying) slot.classList.add("selected");
            miniaturesOnBoard.set(i, slot);
          }
          if (chart.sunk[i] && slot.dataset.sunk !== "true") {
            slot.dataset.sunk = "true";
            if (shot?.result === "sunk" && ship.includes(shot.p))
              slot.classList.add("sea-new-wreck");
          }
        });
      }
      let lastSquare;
      return (chart, fleet, interactive, shot) => {
        paintFleet(chart, fleet, shot);
        for (const [p, cell] of cells.entries()) {
          const mark = chart.marks[p];
          const previous = cell.dataset.mark;
          if (controls) {
            if (interactive && cell.dataset.cell === undefined)
              cell.dataset.cell = String(p);
            else if (!interactive && cell.dataset.cell !== undefined)
              delete cell.dataset.cell;
            const tabIndex = interactive && cursor === p ? 0 : -1;
            if (cell.tabIndex !== tabIndex) cell.tabIndex = tabIndex;
            const disabled = String(
              !interactive || (kind === "target" && mark !== "water"),
            );
            if (cell.getAttribute("aria-disabled") !== disabled)
              cell.setAttribute("aria-disabled", disabled);
          }
          if (previous === mark && (p === lastSquare) === (p === chart.last))
            continue;
          cell.dataset.mark = mark;
          const index =
            sunkOnly && mark !== "sunk"
              ? -1
              : fleet.findIndex((s) => s.includes(p));
          if (kind === "deploy" && index >= 0) cell.dataset.occupied = "true";
          cell.classList.toggle("last", chart.last === p);
          if (shot && previous !== mark) {
            if (p === shot.p) cell.dataset.impact = shot.result;
            if (mark === "clear") cell.classList.add("sea-new-clear");
          }
          cell.setAttribute(
            "aria-label",
            [
              coord(p),
              index >= 0 ? shipName(index) : "",
              t(mark),
              chart.last === p ? t("last") : "",
            ]
              .filter(Boolean)
              .join(" · "),
          );
        }
        lastSquare = chart.last;
        if (kind === "deploy") return { cells, slots: miniaturesOnBoard };
      };
    }
    function pickUp(index, anchor) {
      const ship = state.fleets[state.turn][index];
      selected = index;
      cursor = anchor;
      held = {
        anchor,
        offset: ship.indexOf(anchor),
        vertical: ship[1] - ship[0] === state.boardSize,
      };
      render("board");
    }
    function placementBow(anchor) {
      const size = state.boardSize;
      const col = (anchor % size) - (held.vertical ? 0 : held.offset);
      const row = Math.floor(anchor / size) - (held.vertical ? held.offset : 0);
      return { col, row, start: col < 0 || row < 0 ? -1 : row * size + col };
    }
    function rotateHeld(anchor) {
      if (!held) return;
      held.vertical = !held.vertical;
      cursor = held.anchor = anchor;
      render("board");
    }
    function placement() {
      const layout = node(play, "div", "sea-layout sea-placement");
      if (state.mode === "local")
        layout.dataset.player = String(state.turn + 1);
      const panel = node(layout, "div", "sea-card");
      node(panel, "h3", "", t("placing", { side: player(state.turn) }));
      node(panel, "p", "", t("placementHelp"));
      const fleet = state.fleets[state.turn],
        choices = group(panel, t("fleet"));
      for (const [i, ship] of fleet.entries())
        button(
          choices,
          "ship-" + i,
          shipName(i) + " · " + ship.length,
          !!held && i === selected,
        );
      const actions = node(panel, "div", "sea-actions");
      button(actions, "rotate", t("rotate")).disabled = !held;
      button(actions, "random", t("random"));
      button(actions, "ready", t("confirm")).disabled = !!held;
      button(actions, "setup", t("settings"));
      const message = node(panel, "p", "sea-notice", "");
      message.setAttribute("role", "status");
      const { cells, slots } = grid(layout, t("own"), "deploy")(
        state.charts[1 - state.turn],
        fleet,
        true,
      );
      if (!held) return;
      const slot = slots.get(selected),
        length = fleet[selected].length;
      const legal = cells.map((cell, p) => {
        const allowed = !!R.placementCells(
          state,
          selected,
          placementBow(p).start,
          held.vertical,
        );
        cell.dataset.drop = allowed ? "allowed" : "blocked";
        return allowed;
      });
      slot.dataset.axis = held.vertical ? "v" : "h";
      const cellPercent = 100 / state.boardSize;
      slot.style.width = (held.vertical ? 1 : length) * cellPercent + "%";
      slot.style.height = (held.vertical ? length : 1) * cellPercent + "%";
      previewPlacement = (anchor) => {
        held.anchor = anchor;
        const { row, col } = placementBow(anchor);
        slot.style.left = col * cellPercent + "%";
        slot.style.top = row * cellPercent + "%";
        slot.dataset.drop = legal[anchor] ? "allowed" : "blocked";
        const text = legal[anchor] ? "" : t("invalid");
        if (message.textContent !== text) message.textContent = text;
      };
      previewPlacement(held.anchor);
    }
    function dock(parent, title) {
      const list = node(parent, "div", "sea-roster");
      node(list, "h4", "", title);
      const vessels = R.boards
        .get(state.boardSize)
        .ships.map(({ length }, i) => {
          const item = node(list, "div", "sea-vessel");
          const bars = node(item, "span", "sea-segments");
          for (let j = 0; j < length; j++) node(bars, "i");
          node(item, "span", "", shipName(i));
          return { item, bars };
        });
      return (chart) =>
        vessels.forEach(({ item, bars }, i) => {
          item.setAttribute(
            "aria-label",
            shipName(i) + " · " + t(chart.sunk[i] ? "sunk" : "afloat"),
          );
          bars.dataset.sunk = String(chart.sunk[i]);
        });
    }
    function createBattleView() {
      const local = state.mode === "local";
      const layout = node(
        play,
        "div",
        local ? "sea-local-match" : "sea-layout",
      );
      const boards = [0, 1].map((i) => {
        const host = node(
          layout,
          "div",
          local ? "sea-player-waters" : i === 0 ? "sea-port" : "sea-starboard",
        );
        if (local) host.dataset.player = String(i + 1);
        const own = !local && i === 0;
        const title = local
          ? t("playerWaters", { side: player(i) })
          : t(own ? "own" : "target");
        return { host, paint: grid(host, title, own ? "own" : "target") };
      });
      const rail = local ? node(layout, "aside", "sea-match-info") : null;
      const lists = local ? null : node(boards[0].host, "div", "sea-rosters");
      const scores = local ? null : node(boards[0].host, "div", "sea-scores");
      const panels = [0, 1].map((i) => {
        const card = local ? node(rail, "section", "sea-player-card") : null;
        if (card) card.dataset.player = String(i + 1);
        const title = local
          ? t("playerFleet", { side: player(i) })
          : t(i === 0 ? "yourFleet" : "theirFleet");
        const paintFleet = dock(card ?? lists, title);
        const box = node(card ?? scores, "div", "sea-score");
        if (!local) node(box, "strong", "", player(i));
        return { paintFleet, total: node(box, "span") };
      });
      const footer = node(rail ?? boards[1].host, "div", "sea-footer");
      const status = node(footer, "div", "sea-status");
      status.setAttribute("role", "status");
      const report = node(status, "span"),
        turn = node(status, "strong");
      button(footer, "setup", t(local ? "backToSetup" : "settings"));
      const warning = node(play, "p", "sea-notice");
      return (shot) => {
        warning.hidden = !saveFailed;
        warning.textContent = saveFailed ? t("saveFailed") : "";
        boards.forEach(({ paint }, owner) => {
          const shooter = 1 - owner;
          const received = state.charts[shooter];
          const canFire =
            shooter === state.turn &&
            (local || shooter === 0) &&
            state.phase === "battle";
          paint(
            received,
            state.fleets[owner],
            canFire,
            shot?.side === shooter ? shot : null,
          );
          panels[owner].paintFleet(received);
          const { hits, shots } = state.charts[owner];
          panels[owner].total.textContent = t("accuracy", { hits, shots });
        });
        const lastShooter = state.lastShooter;
        if (lastShooter !== null) {
          const chart = state.charts[lastShooter];
          report.textContent = [
            player(lastShooter),
            coord(chart.last),
            t(chart.marks[chart.last]),
          ].join(" · ");
        }
        turn.textContent =
          state.phase === "finished"
            ? t("won", { side: player(state.winner) })
            : local && lastShooter !== null && lastShooter !== state.turn
              ? t("handoff")
              : t("turn", { side: player(state.turn) });
      };
    }
    function render(focus, shot) {
      if (disposed || signal.aborted) return;
      previewPlacement = null;
      const old = root.contains(document.activeElement)
        ? document.activeElement.dataset
        : {};
      const nextFocus =
        focus ?? (old.cell !== undefined ? "board" : old.action);
      const inBattle = !setup && state.phase !== "placement";
      catalog.setVisible(setup);
      play.hidden = setup;
      if (!inBattle || !battleView) play.replaceChildren();
      if (!inBattle) battleView = null;
      if (setup) settings();
      else if (state.phase === "placement") placement();
      else {
        battleView ??= createBattleView();
        battleView(shot);
      }
      if (!setup && !inBattle && saveFailed)
        node(play, "p", "sea-notice", t("saveFailed"));
      if (nextFocus && !paused && !document.hidden) {
        if (setup && nextFocus === "resume") catalog.focusReturn();
        else {
          const target =
            nextFocus === "board"
              ? play.querySelector('[data-cell][tabindex="0"]')
              : (setup ? root : play).querySelector(
                  '[data-action="' + nextFocus + '"]',
                );
          target?.focus({ preventScroll: true });
        }
      }
    }
    function handle(action) {
      if (setup) {
        if (["ai", "local"].includes(action)) mode = action;
        else if (
          action.startsWith("size-") &&
          R.boards.has(Number(action.slice(5)))
        )
          boardSize = Number(action.slice(5));
        else if (["single", "streak"].includes(action)) rule = action;
        else if (["easy", "normal", "hard"].includes(action))
          difficulty = action;
        else if (action === "start") {
          state = R.create(mode, rule, difficulty, Math.random, boardSize);
          selected = cursor = 0;
          setup = false;
          persist();
        } else if (action === "resume" && state) {
          setup = false;
        }
        render(setup ? action : "board");
        schedule();
        return;
      }
      if (action === "setup") {
        cancel();
        setup = true;
        held = null;
        ({ mode, rule, difficulty, boardSize } = state);
        render(state.phase === "finished" ? "start" : "resume");
      } else if (state.phase === "placement") {
        const fleet = state.fleets[state.turn];
        if (action === "random") {
          held = null;
          state.fleets[state.turn] = R.randomFleet(
            Math.random,
            state.boardSize,
          );
        } else if (action.startsWith("ship-")) {
          const index = Number(action.slice(5));
          return pickUp(index, fleet[index][0]);
        } else if (action === "rotate") {
          if (held) rotateHeld(held.anchor);
          return;
        } else if (action === "ready") {
          if (held) return;
          R.ready(state);
          selected = cursor = 0;
        }
        persist();
        render(action === "ready" ? "board" : action);
      }
    }
    root.addEventListener(
      "click",
      (event) => {
        if (!active() || (event.button !== undefined && event.button !== 0))
          return;
        const el = event.target.closest("button");
        if (!el || !play.contains(el)) return;
        if (el.dataset.action) return handle(el.dataset.action);
        if (el.dataset.cell === undefined || setup) return;
        const p = Number(el.dataset.cell);
        if (el.getAttribute("aria-disabled") === "true") return;
        cursor = p;
        if (state.phase === "placement") {
          if (!held) {
            const index = state.fleets[state.turn].findIndex((ship) =>
              ship.includes(p),
            );
            if (index >= 0) pickUp(index, p);
            return;
          }
          previewPlacement(p);
          if (
            !R.reposition(state, selected, placementBow(p).start, held.vertical)
          )
            return;
          held = null;
          persist();
          render("board");
        } else if (state.mode === "local" || state.turn === 0) shoot(p);
      },
      { signal },
    );
    root.addEventListener(
      "pointerover",
      (event) => {
        if (!active() || !previewPlacement || event.pointerType === "touch")
          return;
        const p = event.target.dataset.cell;
        if (p !== undefined && Number(p) !== held.anchor)
          previewPlacement(Number(p));
      },
      { signal },
    );
    root.addEventListener(
      "contextmenu",
      (event) => {
        const p = event.target.dataset.cell;
        if (!active() || !previewPlacement || p === undefined) return;
        event.preventDefault();
        rotateHeld(Number(p));
      },
      { signal },
    );
    root.addEventListener(
      "keydown",
      (event) => {
        if (!active()) return;
        if (held && event.key === "Escape") {
          event.preventDefault();
          held = null;
          render("board");
          return;
        }
        if (event.target.dataset.cell === undefined) return;
        const size = state.boardSize,
          p = Number(event.target.dataset.cell),
          col = p % size;
        if (held && event.key.toLowerCase() === "r") {
          event.preventDefault();
          rotateHeld(p);
          return;
        }
        const next = {
          ArrowLeft: col ? p - 1 : p,
          ArrowRight: col < size - 1 ? p + 1 : p,
          ArrowUp: p >= size ? p - size : p,
          ArrowDown: p + size < size * size ? p + size : p,
        }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        event.target.tabIndex = -1;
        cursor = next;
        const cell = root.querySelector('[data-cell="' + next + '"]');
        cell.tabIndex = 0;
        cell.focus();
        previewPlacement?.(next);
      },
      { signal },
    );
    function suspend() {
      cancel();
      held = null;
      render();
    }
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden) suspend();
        else {
          render();
          schedule();
        }
      },
      { signal },
    );
    document.addEventListener(
      "worktime:languagechange",
      () => {
        battleView = null;
        render();
      },
      {
        signal,
      },
    );
    signal.addEventListener("abort", cancel, { once: true });
    render();
    schedule();
    return {
      pause() {
        paused = true;
        suspend();
      },
      resume() {
        paused = false;
        render();
        schedule();
      },
      dispose() {
        disposed = true;
        cancel();
        root.remove();
      },
    };
  },
});
