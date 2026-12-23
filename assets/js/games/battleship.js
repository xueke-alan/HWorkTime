"use strict";

WorkTimeApp.games.register({
  id: "game-battleship",
  create({ container, signal }) {
    const R = WorkTimeApp.games.battleshipRules;
    const sinkDuration = 680;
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
    let setup = !state || state.mode === "ai",
      battleView = null,
      selected = 0,
      held = null,
      previewPlacement = null,
      cursor = 0,
      paused = false,
      disposed = false,
      timer = null,
      resultTimer = null;
    let online = null,
      localState,
      sendingShot;
    function node(parent, tag, className, text) {
      const el = WorkTimeApp.ui.native.createElement(tag);
      if (className) el.className = className;
      if (text !== undefined) el.textContent = text;
      parent.append(el);
      return el;
    }
    const root = node(container, "section", "game-session game-battleship");
    root.style.setProperty("--sea-sink-duration", sinkDuration + "ms");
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
      if (state.mode === "online") return t(side ? "onlineOpponent" : "you");
      return state.mode === "ai"
        ? t(side ? "computer" : "you")
        : t("player", { n: side + 1 });
    }
    function scoreName(side) {
      const seat = online?.snapshot?.local?.seat;
      if (seat === undefined) return player(side);
      return (
        online.snapshot.view?.names[side === 0 ? seat : 1 - seat] ??
        (side === 0 ? online.nickname : null) ??
        player(side)
      );
    }
    function waterColor(side) {
      // Online charts are ordered from the local player's perspective.
      const blueSide =
        state.mode === "local" ? 1 : (online?.snapshot?.local?.seat ?? 0);
      return side === blueSide ? "blue" : "green";
    }
    function persist() {
      if (state.mode === "online") return;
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
      if (state.mode === "online") {
        if (!canFireOnline()) return;
        const session = online?.session;
        sendingShot = p;
        render();
        session
          .submit({
            type: "shot",
            cell: p,
            head: online.snapshot.view.state.head,
          })
          .finally(() => {
            if (online?.session !== session || disposed || signal.aborted)
              return;
            sendingShot = undefined;
            render();
          });
        return;
      }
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
      const isOnline = mode === "online";
      if (isOnline && !online) openOnline();
      const hasMatch = state && state.phase !== "finished";
      catalog.update({
        title: t("settings"),
        categories: ["ai", "local", "online"].map((id, order) => ({
          id,
          order,
          label: t(id),
        })),
        selectedCategoryId: mode,
        onCategoryChange: handle,
        introduction: t("description"),
        notice: saveFailed ? t("saveFailed") : "",
        returnLabel: state?.mode === "ai" && hasMatch ? t("resume") : undefined,
        onReturn: isOnline
          ? state && online.entered
            ? online.enterGame
            : null
          : state
            ? () => handle("resume")
            : null,
        sections: [
          {
            id: isOnline ? "online-room" : "match",
            kind: "settings",
            fields:
              isOnline && online?.session
                ? []
                : [
                    {
                      id: "size",
                      label: t("boardSize"),
                      value: boardSize,
                      options: Array.from(
                        R.boards.values(),
                        ({ size, ships }) => ({
                          id: "size-" + size,
                          value: size,
                          label: t("boardOption", {
                            size,
                            count: ships.length,
                          }),
                        }),
                      ),
                      onChange: (value) => handle("size-" + value),
                    },
                    ...(mode === "ai"
                      ? [
                          {
                            id: "difficulty",
                            label: t("difficulty"),
                            value: difficulty,
                            options: ["easy", "normal", "hard"].map(
                              (value) => ({
                                value,
                                label: t(value),
                              }),
                            ),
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
            actions: isOnline
              ? []
              : [
                  {
                    id: "start",
                    label: t(hasMatch ? "replace" : "deploy"),
                    run: () => handle("start"),
                  },
                ],
            content: isOnline ? online.panel : undefined,
          },
        ],
      });
    }
    function canFireOnline() {
      const match = online?.snapshot?.view?.state;
      return (
        sendingShot === undefined &&
        online?.snapshot?.status === "Connected" &&
        match?.winner === null &&
        match.revealed.length === 2 &&
        match.revealed.every(Boolean) &&
        !match.pending &&
        match.turn === online.snapshot.local.seat
      );
    }

    function openOnline() {
      localState = state;
      state = null;
      battleView = null;
      online = WorkTimeApp.games.createOnlineLobby({
        game: WorkTimeApp.games.battleshipOnline,
        signal,
        t,
        active,
        isLobbyVisible: () => setup,
        getConfig: () => ({ size: boardSize, rule }),
        phase: () => state?.phase,
        onLobbyChange: () => render(),
        onSnapshot: showOnline,
        onEnter(finished) {
          setup = false;
          render(finished ? "setup" : "board");
        },
        onLeave() {
          online.verification = null;
          sendingShot = undefined;
          state = battleView = held = null;
          render();
        },
        progressText: (previous) =>
          t(
            previous.finished
              ? "onlinePreviousFinished"
              : previous.started
                ? "onlinePreviousProgress"
                : "onlinePreviousDeployment",
            { shots: previous.shots },
          ),
        roomText(snapshot) {
          const { size, rule } = snapshot.room.config;
          return [
            t("onlineRoomDetails", {
              id: snapshot.room.roomId.slice(0, 8).toUpperCase(),
              seat: snapshot.local.seat === 0 ? "A" : "B",
              shots: snapshot.view?.state.history.length ?? 0,
            }),
            t("boardOption", { size, count: R.boards.get(size).ships.length }),
            t(rule),
          ].join(" · ");
        },
      });
    }

    function closeOnline() {
      online?.dispose();
      online = null;
      sendingShot = undefined;
      state = localState;
      localState = null;
      held = null;
      battleView = null;
    }

    function updateOnline() {
      online?.update();
      updateOnlinePlayStatus();
    }
    function updateOnlinePlayStatus() {
      if (!online?.playStatus || setup) return;
      const pending = online?.snapshot?.view?.state.pending;
      const queued =
        online?.snapshot?.local?.pending?.type === "shot" ||
        sendingShot !== undefined;
      const status =
        queued &&
        !pending &&
        ["Busy", "Connected"].includes(online?.snapshot?.status)
          ? "SendingShot"
          : online.message;
      const text = t("onlineStatus" + status);
      if (online.playStatus.textContent !== text)
        online.playStatus.textContent = text;
    }

    function verifyOnlineResult(room, match) {
      const key = [
        room.roomId,
        match.head,
        ...match.revealed.map((event) => event?.eventId),
      ].join(":");
      if (online.verification?.key === key) return online.verification.status;
      const verification = { key, status: "PendingVerification" };
      online.verification = verification;
      if (match.revealed[0] && match.revealed[1]) {
        const update = (status) => {
          if (
            online?.verification !== verification ||
            disposed ||
            signal.aborted
          )
            return;
          verification.status = status;
          if (online.snapshot.status === "Connected") {
            online.message = status;
            updateOnline();
            battleView?.();
          }
        };
        WorkTimeApp.games.battleshipOnline
          .verify(room, match)
          .then(update, () => update("VerificationFailed"));
      }
      return verification.status;
    }

    function showOnline(snapshot) {
      const match = snapshot.view?.state;
      let shot;
      if (
        match &&
        (state ||
          snapshot.view.actors[snapshot.local.seat] === snapshot.local.actorId)
      ) {
        if (match.winner === null) online.verification = null;
        const seat = snapshot.local.seat;
        const { size, rule } = snapshot.room.config;
        const draft = state?.phase === "placement" ? state.fleets[0] : null;
        if (
          !match.ready[seat] &&
          !snapshot.local.privateState &&
          !["Conflict", "Version", "MissingLocal"].includes(snapshot.status)
        ) {
          if (!state) state = R.createOnlinePlacement(size, rule);
        } else {
          const history = match.history;
          const last = history.at(-1);
          if (last && !setup && history.length > (state?.path.length ?? 0))
            shot = {
              side: Number(last.shooter !== seat),
              p: last.cell,
              result: last.result.result,
            };
          if (history.length < (state?.path.length ?? 0)) battleView = null;
          held = null;
          state = {
            mode: "online",
            boardSize: size,
            rule,
            phase: match.winner === null ? "battle" : "finished",
            fleets: [
              snapshot.local.privateState?.fleet ??
                match.revealed[seat]?.payload.fleet ??
                draft ??
                [],
              match.sunk[seat],
            ],
            charts: [match.charts[seat], match.charts[1 - seat]],
            turn: Number(match.turn !== seat),
            winner:
              match.winner === null ? null : Number(match.winner !== seat),
            lastShooter: last ? Number(last.shooter !== seat) : null,
            path: history,
          };
        }
        if (snapshot.status === "Connected") {
          online.message = !snapshot.view.actors[1]
            ? "WaitingPlayer"
            : !match.ready[seat]
              ? "Place"
              : !match.ready[1 - seat] ||
                  !match.revealed[seat] ||
                  !match.revealed[1 - seat]
                ? "WaitingReady"
                : match.winner !== null
                  ? verifyOnlineResult(snapshot.room, match)
                  : match.pending
                    ? "WaitingResult"
                    : match.turn === seat
                      ? "YourTurn"
                      : "TheirTurn";
        }
      }
      if (setup || (state?.phase === "placement" && play.childElementCount)) {
        updateOnline();
        const ready = play.querySelector('[data-action="ready"]');
        if (ready) ready.disabled = !!held || snapshot.status !== "Connected";
      } else {
        render(undefined, shot);
      }
    }

    function grid(parent, title, kind, side) {
      const size = state.boardSize;
      const section = node(parent, "section", "sea-chart sea-" + kind);
      section.dataset.water = waterColor(side);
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
      function paint(chart, fleet, interactive, shot, pendingCell) {
        paintFleet(chart, fleet, shot);
        for (const [p, cell] of cells.entries()) {
          const mark = chart.marks[p];
          const previous = cell.dataset.mark;
          const pending = p === pendingCell;
          const wasPending = cell.dataset.pendingShot !== undefined;
          if (pending && !wasPending) cell.dataset.pendingShot = "";
          if (wasPending && !pending) delete cell.dataset.pendingShot;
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
          if (
            previous === mark &&
            pending === wasPending &&
            (p === lastSquare) === (p === chart.last)
          )
            continue;
          cell.dataset.mark = mark;
          const index =
            sunkOnly && mark !== "sunk"
              ? -1
              : fleet.findIndex((s) => s?.includes(p));
          if (kind === "deploy" && index >= 0) cell.dataset.occupied = "true";
          cell.classList.toggle("last", chart.last === p);
          if (shot && previous !== mark) {
            if (p === shot.p) {
              cell.dataset.impact = shot.result;
              if (shot.final) cell.dataset.finalShot = "";
            }
            if (mark === "clear") cell.classList.add("sea-new-clear");
          }
          cell.setAttribute(
            "aria-label",
            [
              coord(p),
              index >= 0 ? shipName(index) : "",
              t(pending ? "onlineStatusWaitingResult" : mark),
              chart.last === p ? t("last") : "",
            ]
              .filter(Boolean)
              .join(" · "),
          );
        }
        lastSquare = chart.last;
        if (kind === "deploy") return { cells, slots: miniaturesOnBoard };
      }
      return { section, board, paint };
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
      if (online) {
        online.playStatus = node(panel, "p", "sea-notice");
        online.playStatus.setAttribute("role", "status");
        online.playStatus.dataset.onlineStatus = "";
        updateOnlinePlayStatus();
      }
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
      button(actions, "ready", t("confirm")).disabled =
        !!held || (online && online?.snapshot?.status !== "Connected");
      button(actions, "setup", t("settings"));
      const message = node(panel, "p", "sea-notice", "");
      message.setAttribute("role", "status");
      const { paint } = grid(layout, t("own"), "deploy", state.turn);
      const { cells, slots } = paint(state.charts[1 - state.turn], fleet, true);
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
        return { host, ...grid(host, title, own ? "own" : "target", i) };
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
        const name = local ? null : node(box, "strong");
        return { paintFleet, name, total: node(box, "span") };
      });
      const footer = node(rail ?? boards[1].host, "div", "sea-footer");
      const status = node(footer, "div", "sea-status");
      status.setAttribute("role", "status");
      const report = node(status, "span"),
        turn = node(status, "strong");
      const ending = node(status, "div", "sea-result");
      ending.hidden = true;
      const outcome = node(ending, "strong", "sea-result-title");
      const winnerName = node(ending, "span");
      if (online) {
        online.playStatus = turn;
        turn.dataset.onlineStatus = "";
      }
      button(footer, "setup", t(local ? "backToSetup" : "settings"));
      const warning = node(play, "p", "sea-notice");
      let strikePlaying = false;
      let animateResult = false;
      function paintBattle(shot) {
        const finished = state.phase === "finished";
        if (finished && shot?.result === "sunk" && active()) {
          shot = { ...shot, final: true };
          strikePlaying = animateResult = true;
          resultTimer = setTimeout(() => {
            resultTimer = null;
            if (battleView !== paintBattle || disposed || signal.aborted)
              return;
            strikePlaying = false;
            paintBattle();
          }, sinkDuration);
        }
        warning.hidden = !saveFailed;
        warning.textContent = saveFailed ? t("saveFailed") : "";
        const pending = online?.snapshot?.view?.state.pending;
        const localRecord = online?.snapshot?.local;
        const queued =
          localRecord?.pending?.type === "shot"
            ? localRecord.pending.payload
            : sendingShot;
        const pendingShooter = pending
          ? Number(pending.seat !== localRecord.seat)
          : 0;
        const pendingCell = pending?.payload ?? queued;
        boards.forEach(({ paint }, owner) => {
          const shooter = 1 - owner;
          const received = state.charts[shooter];
          const cell =
            shooter === pendingShooter &&
            received.marks[pendingCell] === "water"
              ? pendingCell
              : undefined;
          const canFire =
            shooter === state.turn &&
            (local || shooter === 0) &&
            state.phase === "battle" &&
            (!online || canFireOnline());
          paint(
            received,
            state.fleets[owner],
            canFire,
            shot?.side === shooter ? shot : null,
            cell,
          );
          const { paintFleet, name, total } = panels[owner];
          paintFleet(received);
          if (name) name.textContent = scoreName(owner);
          const { hits, shots } = state.charts[owner];
          total.textContent = t("accuracy", { hits, shots });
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
        const resultReady =
          finished &&
          !strikePlaying &&
          (!online || online.verification?.status === "Verified");
        ending.hidden = !resultReady;
        turn.hidden = resultReady || (finished && !online);
        if (resultReady && layout.dataset.outcome === undefined) {
          const won = local || state.winner === 0;
          layout.dataset.outcome = won ? "victory" : "defeat";
          boards.forEach(({ section, board }, side) => {
            const fleetWon = side === state.winner;
            section.dataset.fleetResult = fleetWon ? "winner" : "loser";
            if (local || side === 0) {
              const badge = node(
                board,
                "span",
                "sea-board-result",
                t(fleetWon ? "resultVictory" : "resultDefeat"),
              );
              badge.dataset.outcome = fleetWon ? "victory" : "defeat";
              badge.setAttribute("aria-hidden", "true");
            }
          });
          outcome.textContent = t(won ? "resultVictory" : "resultDefeat");
          winnerName.textContent = t("resultWinner", {
            side: scoreName(state.winner),
          });
          if (animateResult && active()) layout.dataset.resultAnimation = "";
        }
        if (online) updateOnlinePlayStatus();
        else if (!finished)
          turn.textContent =
            local && lastShooter !== null && lastShooter !== state.turn
              ? t("handoff")
              : t("turn", { side: player(state.turn) });
      }
      return paintBattle;
    }
    function render(focus, shot) {
      if (disposed || signal.aborted) return;
      previewPlacement = null;
      const old = root.contains(document.activeElement)
        ? document.activeElement.dataset
        : {};
      const nextFocus =
        focus ?? (old.cell !== undefined ? "board" : old.action);
      const inBattle = !setup && state && state.phase !== "placement";
      catalog.setVisible(setup);
      play.hidden = setup || !state;
      if (online) updateOnline();
      if (!inBattle || !battleView) {
        clearTimeout(resultTimer);
        resultTimer = null;
        if (online) online.playStatus = null;
        play.replaceChildren();
      }
      if (!inBattle) battleView = null;
      if (setup) settings();
      else if (!state) return;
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
        if (["ai", "local", "online"].includes(action)) {
          if (mode === "online" && action !== "online") closeOnline();
          mode = action;
        } else if (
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
        if (online) {
          setup = true;
          held = null;
          render("resume");
          return;
        }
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
          if (online) {
            if (online?.snapshot?.status === "Connected")
              online?.session.submit({
                type: "ready",
                fleet: structuredClone(fleet),
              });
            return;
          }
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
        if (!el) return;
        if (!play.contains(el)) return;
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
          if (!paused) {
            void online?.refresh();
          }
          schedule();
        }
      },
      { signal },
    );
    document.defaultView?.addEventListener(
      "focus",
      () => {
        if (active()) {
          void online?.refresh();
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
    signal.addEventListener(
      "abort",
      () => {
        cancel();
        clearTimeout(resultTimer);
        online?.dispose();
      },
      { once: true },
    );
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
        if (!document.hidden) void online?.refresh();
        schedule();
      },
      dispose() {
        disposed = true;
        cancel();
        clearTimeout(resultTimer);
        online?.dispose();
        root.remove();
      },
    };
  },
});
