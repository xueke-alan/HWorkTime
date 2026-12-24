"use strict";

WorkTimeApp.games.register({
  id: "game-rummikub",
  create({ container, signal, openOnline, room }) {
    const { games, i18n, services, ui } = WorkTimeApp;
    const rules = games.rummikubRules;
    const grid = games.rummikubGrid;
    const ai = games.rummikubAi;
    const archive = services.gameArchive;
    const storage = room ? null : archive.session();
    const key = room ? null : archive.keys["game-rummikub"];
    const t = (name, params) => i18n.t("games.rummikub." + name, params);
    const scrollRegions = [
      ".tm-rack-row:first-child",
      ".tm-rack-row:last-child",
    ];
    const flights = new Map();

    // Online state is the private seat view, never the dealer's complete game.
    let state = room?.position ?? null;
    let committedCells = room ? new Map(state.layout) : new Map();
    let savedDraft;
    let savedChoice;
    let rackLayout = null;
    let clock;
    let saveWarning = false;
    try {
      const raw = room ? null : storage.getItem(key);
      if (raw !== null) {
        const restored = archive.normalize("game-rummikub", JSON.parse(raw));
        state = restored.state;
        committedCells = new Map(restored.layout);
        savedDraft = restored.draft && new Map(restored.draft);
        savedChoice = restored.draftChoice;
        rackLayout = restored.rackLayout ?? null;
        clock = restored.clock;
      }
    } catch {
      saveWarning = true;
    }

    let count = state?.hands?.length ?? 4;
    let difficulty = state?.difficulty ?? "normal";
    let timed = state?.timed ?? true;
    let rounds = state?.rounds ?? 1;
    let setup = !state;
    let paused = false;
    let shellPaused = document.hidden;
    let helpOpen = false;
    let confirming = false;
    let degraded = false;
    let timer = null;
    let tick = null;
    let knownPlays = [];
    let timeoutDraw = null;
    let busy = false;
    let computerPlay = null;
    let draft = null;
    let boardColumn = 0;
    let boardRow = 0;
    let boardZoom = 1;
    let boardGeometry = null;
    let boardView = null;
    const selected = new Set();
    let handSort = rackLayout?.mode ?? "runs";
    let rackSortPending = false;
    let boardPan = null;
    let ignorePanClick = false;

    function node(tag, className, parent, label) {
      const element = document.createElement(tag);
      element.className = className;
      if (label) element.textContent = label;
      parent?.append(element);
      return element;
    }

    const root = node("section", "game-session game-rummikub", container);
    const header = node("header", "tm-header", root);
    const status = node("div", "tm-status", header);
    status.setAttribute("role", "status");
    status.tabIndex = -1;
    const progress = node("div", "tm-progress", header);
    const roundNumber = node("span", "", progress);
    const gameNumber = node("span", "", progress);
    const countdown = node("time", "tm-countdown", progress);
    countdown.setAttribute("role", "timer");
    const headerActions = node("div", "tm-controls tm-header-actions", header);
    const switches = node("div", "tm-controls tm-switches", headerActions);
    const notice = node("div", "tm-notice");
    const message = node("p", "tm-warning", root);
    message.setAttribute("role", "status");
    const body = node("div", "tm-body", root);
    const flightLayer = node("div", "tm-flight-layer", root);
    flightLayer.inert = true;
    flightLayer.setAttribute("aria-hidden", "true");
    const engine = games.rummikubEngine({
      async spawn(isCurrent) {
        if (typeof Worker !== "function") return null;
        await services.assets.script(
          "assets/vendor/rummikub/worker-source.js",
          {
            fetchPriority: "high",
            validate: () => typeof games.rummikubWorkerSource === "string",
          },
        );
        if (!isCurrent()) return null;
        const url = URL.createObjectURL(
          new Blob([games.rummikubWorkerSource], { type: "text/javascript" }),
        );
        try {
          return new Worker(url);
        } finally {
          URL.revokeObjectURL(url);
        }
      },
    });

    const help = ui.createGameHelp({
      root,
      controls: headerActions,
      signal,
      text: () =>
        room
          ? [
              t("online"),
              i18n.t("games.table.single"),
              t("untimed"),
              i18n.t("games.table.passes"),
            ].join(" · ") +
            "\n\n" +
            t("rules")
          : t("rules"),
      onChange(open) {
        helpOpen = open;
        if (open) suspend();
        else {
          render();
          schedule();
        }
      },
    });
    const restart =
      !room &&
      ui.createRestartPrompt({
        host: root,
        signal,
        labels: () => ({
          title: t("restartTitle"),
          cancel: t("cancel"),
          accept: t("newGame"),
        }),
        onOpen() {
          confirming = true;
          suspend();
        },
        onConfirm() {
          confirming = false;
          setup = true;
          paused = false;
          render();
          root.querySelector('[data-tm="count"]:checked').focus();
        },
        onCancel() {
          confirming = false;
          render();
          schedule();
        },
      });

    function makeDraft(cells = new Map(committedCells), choice = null) {
      selected.clear();
      const placed = new Set(cells.values());
      draft = {
        cells,
        choice,
        hand: (state.hand ?? state.hands[0]).filter((id) => !placed.has(id)),
        locked: new Set(
          (room ? state.opened : state.opened[0]) ? [] : state.board.flat(),
        ),
        changed:
          cells.size !== committedCells.size ||
          [...cells].some(([slot, id]) => committedCells.get(slot) !== id),
      };
    }

    const blocked = () =>
      signal.aborted ||
      shellPaused ||
      paused ||
      setup ||
      helpOpen ||
      confirming;
    const editable = () =>
      state &&
      !blocked() &&
      !computerPlay &&
      (room
        ? room.online.canPlay()
        : state.turn === 0 && !rules.finished(state) && !rules.checking(state));
    const player = (seat) => {
      if (!room) return seat ? t("opponent", { count: seat }) : t("you");
      const labels = [room.name(seat)];
      if (seat === 0) labels.push(t("host"));
      if (seat === room.online.seat) labels.push(t("you"));
      return labels.join(" · ");
    };
    const seed = () => crypto.getRandomValues(new Uint32Array(1))[0];
    const newClock = () =>
      state.timed && !rules.finished(state) && !rules.checking(state)
        ? { remaining: rules.turnLimit, deadline: null }
        : undefined;
    const remaining = () =>
      clock.deadline === null
        ? clock.remaining
        : Math.max(0, Math.min(clock.remaining, clock.deadline - Date.now()));
    const boardDraft = () => grid.groups(draft.cells);
    const plays = () =>
      rules.playOptions(room ? state : rules.view(state), boardDraft());

    function stop() {
      clearTimeout(timer);
      clearTimeout(tick);
      timer = null;
      tick = null;
      busy = false;
      engine.cancel();
      clearBoardInteraction();
      clearFlights();
    }

    function suspend() {
      stop();
      if (!clock || clock.deadline === null) return;
      clock = { remaining: remaining(), deadline: null };
      save();
      renderClock();
    }

    function save() {
      if (room) return;
      try {
        storage.setItem(
          key,
          JSON.stringify({
            version: 1,
            state,
            layoutVersion: grid.layoutVersion,
            layout: grid.ordered(committedCells),
            ...(rackLayout ? { rackLayout } : {}),
            ...(draft?.changed &&
            state.turn === 0 &&
            !rules.finished(state) &&
            !rules.checking(state)
              ? {
                  draft: grid.ordered(draft.cells),
                  ...(draft.choice === null
                    ? {}
                    : { draftChoice: draft.choice }),
                }
              : {}),
            ...(clock ? { clock } : {}),
          }),
        );
        saveWarning = false;
      } catch {
        saveWarning = true;
      }
    }

    function submitDraft(type = "edit") {
      const faces = plays()[draft.choice]?.faces ?? null;
      void room.online.submit({
        type,
        layout: grid.ordered(draft.cells),
        faces,
      });
    }

    function commit(action) {
      if (room) {
        if (!editable()) return false;
        void room.online.submit(action);
        return true;
      }
      if (action?.type !== "timeout" && clock && remaining() === 0)
        return expire();
      const next = rules.apply(state, action);
      if (!next) return false;
      clearTimeout(tick);
      tick = null;
      const move = { type: action.type, seat: state.turn };
      if (action.type === "play") {
        knownPlays = [];
        if (state.turn === 0) committedCells = draft.cells;
        else {
          const previous = committedCells;
          committedCells = grid.arrange(next.board, previous);
          const steps = grid.playSteps(previous, committedCells);
          computerPlay = {
            seat: state.turn,
            handCount: state.hands[state.turn].length,
            opened: state.opened[state.turn],
            faces: { ...state.faces },
            cells: new Map(previous),
            slots: new Set([...previous.keys(), ...steps.map(({ to }) => to)]),
            steps,
            index: 0,
          };
        }
      }
      if (state.turn === 0) {
        timeoutDraw =
          action.type === "timeout"
            ? next.hands[0].length - state.hands[0].length
            : null;
        if (action.type === "play" || next.deck.length < state.deck.length) {
          move.sortRack = true;
          rackLayout = null;
          sortRack(next.hands[0], []);
        }
      }
      state = next;
      clock = newClock();
      makeDraft();
      save();
      render(undefined, computerPlay ? undefined : move);
      schedule();
      return true;
    }

    function expire() {
      if (state.turn) {
        engine.cancel();
        clearTimeout(timer);
        timer = null;
        busy = false;
      }
      const incomplete =
        state.turn === 0 &&
        draft.changed &&
        !plays().length &&
        !grid.matches(state.board, draft.cells);
      return commit({ type: "timeout", incomplete });
    }

    function renderClock() {
      countdown.hidden = !clock || setup || paused || Boolean(computerPlay);
      if (countdown.hidden) return;
      const seconds = Math.ceil(remaining() / 1000);
      countdown.textContent = t("timeLeft", { seconds });
      countdown.dateTime = `PT${seconds}S`;
      countdown.dataset.low = String(seconds <= 10);
    }

    function tickClock() {
      tick = null;
      if (blocked() || !clock) return false;
      renderClock();
      const ms = remaining();
      if (ms === 0) {
        expire();
        return false;
      }
      tick = setTimeout(tickClock, (ms % 1000 || 1000) + 1);
      return true;
    }

    function computerThinkTime(view, action, variation) {
      const pause = Math.floor(variation * 850);
      if (action?.type !== "play" || !Array.isArray(action.board))
        return 1800 + pause;

      const nextTile = new Map();
      for (const group of action.board)
        if (Array.isArray(group))
          group.forEach((id, index) => nextTile.set(id, group[index + 1]));
      const added = view.hand.filter((id) => nextTile.has(id)).length;
      const rearranged = view.board.filter((group) =>
        group.slice(1).some((id, index) => nextTile.get(group[index]) !== id),
      ).length;
      return (
        3000 +
        Math.min(3000, Math.max(0, added - 1) * 180 + rearranged * 1000) +
        pause
      );
    }

    function placementDuration(count) {
      return count > 10 ? 250 : 400;
    }

    function placementInterval(duration) {
      return duration + 70;
    }

    function playComputerStep() {
      timer = null;
      if (blocked() || !computerPlay) return;
      const { steps, index, seat, cells, faces } = computerPlay;
      const step = steps[index];
      if (!step) {
        computerPlay = null;
        render();
        schedule();
        return;
      }

      const { id, from, to } = step;
      if (from === undefined) computerPlay.handCount--;
      else cells.delete(from);
      cells.set(to, id);
      if (rules.tiles[id].joker && to === grid.slotFor(committedCells, id))
        faces[id] = state.faces[id];
      computerPlay.index++;

      const duration = placementDuration(steps.length);
      const move = { type: "computer-step", seat, id, duration };
      if (boardView?.geometry) {
        const before = captureTiles(move);
        const { canvas, rows } = boardView;
        canvas.querySelector(`[data-tile-id="${id}"]`)?.remove();
        const card = tile(canvas, id, null);
        positionBoardTile(card, to);
        const invalid = invalidBoardTiles(cells);
        for (const card of canvas.querySelectorAll("[data-tile-id]"))
          card.dataset.invalid = String(
            invalid.has(Number(card.dataset.tileId)),
          );
        rows.querySelector(".tm-board-hint").hidden = cells.size > 0;
        body.querySelector(
          `[data-seat="${seat}"] .tm-seat-details > span`,
        ).textContent = t("tileCount", { count: computerPlay.handCount });
        if (typeof flightLayer.animate === "function") flyTiles(before, move);
      } else render(undefined, move);
      timer = setTimeout(playComputerStep, placementInterval(duration));
    }

    function schedule() {
      if (room || blocked() || busy || !state) return;
      if (computerPlay) {
        if (timer === null) timer = setTimeout(playComputerStep, 0);
        return;
      }
      if (rules.finished(state)) return;
      if (rules.checking(state)) {
        busy = true;
        const views = state.hands.map((_, seat) => rules.view(state, seat));
        engine.request(views, "exact", (actions) => {
          busy = false;
          if (blocked()) return;
          knownPlays = actions;
          state = rules.resolveBlocked(state, actions.some(Boolean));
          clock = newClock();
          save();
          render();
          schedule();
        });
        return;
      }
      if (clock && tick === null) {
        if (clock.deadline === null) {
          clock.deadline = Date.now() + clock.remaining;
          save();
        }
        if (!tickClock()) return;
      }
      if (!state.turn) return;
      busy = true;
      const turn = state;
      const started = performance.now();
      const variation = Math.random();
      const view = rules.view(turn);

      function afterThinking(action, play) {
        function applyMove() {
          timer = null;
          if (blocked() || state !== turn) return;
          busy = false;
          play();
        }
        if (blocked() || state !== turn) return;
        const elapsed = performance.now() - started;
        const wait = Math.ceil(
          computerThinkTime(view, action, variation) - elapsed,
        );
        const delay = clock ? Math.min(wait, remaining() - 100) : wait;
        if (delay > 0) timer = setTimeout(applyMove, delay);
        else applyMove();
      }

      function requestMove() {
        engine.request([view], turn.difficulty, ([action], fallbackUsed) => {
          afterThinking(action, () => {
            degraded = fallbackUsed;
            if (!commit(action)) {
              degraded = true;
              if (!commit(ai.fallback(view))) commit(rules.drawAction(view));
            }
          });
        });
      }

      const known = knownPlays[turn.turn];
      if (known) {
        afterThinking(known, () => {
          if (commit(known)) return;
          knownPlays = [];
          busy = true;
          requestMove();
        });
      } else requestMove();
    }

    function button(parent, code, label, disabled = false, value = "") {
      const el = node("button", "game-button", parent, label);
      el.type = "button";
      el.dataset.tm = code;
      el.dataset.value = value;
      el.disabled = disabled;
      return el;
    }

    function withIcon(el, name) {
      const icon = games.createIcon(name);
      el.prepend(icon);
      return el;
    }

    function sortIcon(mode) {
      const svgNamespace = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(svgNamespace, "svg");
      svg.setAttribute("class", "tm-sort-icon");
      svg.setAttribute("viewBox", "0 0 45 23");
      svg.setAttribute("aria-hidden", "true");
      svg.setAttribute("focusable", "false");
      svg.setAttribute("fill", "none");
      svg.setAttribute("stroke", "currentColor");
      svg.setAttribute("stroke-linecap", "round");
      svg.setAttribute("stroke-linejoin", "round");
      const draw = (parent, name, attrs) => {
        const shape = document.createElementNS(svgNamespace, name);
        for (const [key, value] of Object.entries(attrs))
          shape.setAttribute(key, value);
        parent.append(shape);
        return shape;
      };
      const numbers = [
        "M4.7 11.2 6.5 9.8v7m-2.2 0h4.5",
        "M4 11.6a2.3 2.3 0 0 1 4.4.5c0 2.1-4.4 3.3-4.4 4.7h4.6",
        "M4.1 10h4.1L6 13a2 2 0 1 1-2.1 3.1",
      ];
      const marks = [
        "M6.5 5.8h.01",
        "m5 5.8 1.5-1.5L8 5.8 6.5 7.3Z",
        "M6.5 4.4 8.1 7H4.9Z",
      ];
      for (let index = 0; index < 3; index++) {
        const tile = draw(svg, "g", {
          transform: `translate(${1 + index * 15} 1)`,
        });
        draw(tile, "rect", { x: 0.5, y: 0.5, width: 12, height: 20, rx: 2.5 });
        draw(tile, "path", {
          d: mode === "runs" ? marks[0] : marks[index],
          "stroke-width": mode === "runs" || index === 0 ? 1.8 : 1,
        });
        draw(tile, "path", {
          d: mode === "runs" ? numbers[index] : "M4 10h5l-3.3 6.8",
          "stroke-width": 1.3,
        });
      }
      return svg;
    }

    function section(parent, label, className) {
      const panel = node("section", `tm-panel ${className}`, parent);
      node("h3", "tm-label", panel, label);
      return panel;
    }

    function tile(parent, id, action, disabled, sample = false) {
      const { color, rank, joker } = rules.tiles[id];
      const markText = jokerMark(id);
      const face = parent.classList.contains("tm-board-grid")
        ? boardView.visibleFaces[id]
        : undefined;
      const label = joker
        ? face === undefined
          ? t("joker", { mark: markText })
          : t("jokerFace", { mark: markText, face: describeFace(face) })
        : t("tile", { color: t(rules.colors[color]), rank });
      const el = action
        ? button(parent, action, "", disabled, id)
        : node("span", "", parent);
      el.classList.add("tm-tile");
      el.dataset.color = joker ? "joker" : rules.colors[color];
      if (!sample) el.dataset.tileId = id;
      el.setAttribute("aria-label", label);
      if (!action) el.setAttribute("role", "img");
      if (action === "select")
        el.setAttribute("aria-pressed", String(selected.has(id)));
      const mark = node("span", "tm-glyph", el);
      mark.setAttribute("aria-hidden", "true");
      node("span", "tm-rank", el, joker ? markText : String(rank)).setAttribute(
        "aria-hidden",
        "true",
      );
      if (joker && face !== undefined) {
        const represented = node(
          "span",
          "tm-joker-face",
          el,
          String(rules.rankOf(face)),
        );
        represented.dataset.faceColor = rules.colors[rules.colorOf(face)];
        represented.setAttribute("aria-hidden", "true");
        el.title = label;
      }
      return el;
    }

    const jokerMark = (id) => (Number(id) === rules.jokerIds[0] ? "✦" : "✧");

    function describeFace(face) {
      return t("tile", {
        color: t(rules.colors[rules.colorOf(face)]),
        rank: rules.rankOf(face),
      });
    }

    function removeFlight(id) {
      const flight = flights.get(id);
      if (!flight) return;
      flights.delete(id);
      flight.animation.cancel();
      flight.ghost.remove();
      flight.destination?.classList.remove("tm-in-flight");
    }

    function clearFlights() {
      for (const id of flights.keys()) removeFlight(id);
    }

    function visibleRect(tile, allowBoardEdge = false) {
      const rect = tile.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      const region = tile.closest(
        `.tm-groups, ${scrollRegions.join(",")}, .game-content`,
      );
      const clip = region?.getBoundingClientRect();
      if (
        clip &&
        (rect.right <= clip.left ||
          rect.left >= clip.right ||
          rect.bottom <= clip.top ||
          rect.top >= clip.bottom)
      ) {
        if (!allowBoardEdge || !region.classList.contains("tm-groups"))
          return null;
        const { width, height } = rect;
        return {
          left: Math.max(clip.left, Math.min(rect.left, clip.right - width)),
          top: Math.max(clip.top, Math.min(rect.top, clip.bottom - height)),
          width,
          height,
        };
      }
      return rect;
    }

    function captureTiles(move) {
      const tiles = new Map();
      for (const tile of body.querySelectorAll("[data-tile-id]")) {
        const id = tile.dataset.tileId;
        if (move?.type === "computer-step" && Number(id) !== move.id) continue;
        const flight = flights.get(id);
        const waiting = flight?.delay > (flight?.animation.currentTime ?? 0);
        const preview = move?.preview?.get(id);
        const rect =
          (preview && visibleRect(preview)) ??
          (waiting ? flight.from : flight?.ghost.getBoundingClientRect()) ??
          visibleRect(tile, move?.type === "computer-step");
        tiles.set(id, {
          face: tile,
          rect,
          slot: tile.dataset.boardSlot,
          pressed: tile.getAttribute("aria-pressed") === "true",
          flying: Boolean(flight),
          waiting,
        });
      }
      // A tile can be played again before it has reached the player's seat.
      for (const tile of move?.fromSeat ?? []) {
        const id = String(tile);
        const flight = flights.get(id);
        if (flight && !flight.destination)
          tiles.set(id, { rect: flight.ghost.getBoundingClientRect() });
      }
      const stock = body.querySelector(".tm-stock-back");
      return {
        tiles,
        seats: [...body.querySelectorAll(".tm-seat-icon")].map((seat) =>
          seat.getBoundingClientRect(),
        ),
        stock,
        stockRect: stock?.getBoundingClientRect(),
      };
    }

    function flyTiles(before, move) {
      const surface = root.getBoundingClientRect();
      const opponent =
        move?.seat !== undefined && move.seat !== (room?.online.seat ?? 0);
      const duration = move?.duration ?? (opponent ? 480 : 255);
      const atSeat = (seat, tile) =>
        seat && {
          left: seat.left + (seat.width - tile.width * 0.55) / 2,
          top: seat.top + (seat.height - tile.height * 0.55) / 2,
          width: tile.width * 0.55,
          height: tile.height * 0.55,
        };

      const sameRect = (a, b) =>
        a &&
        b &&
        Math.max(
          Math.abs(a.left - b.left),
          Math.abs(a.top - b.top),
          Math.abs(a.width - b.width),
          Math.abs(a.height - b.height),
        ) < 0.5;

      function fly(id, face, destination, from, to, delay = 0) {
        const previousFlight = flights.get(id);
        const appearance = [
          face.tagName,
          face.getAttribute("aria-pressed"),
          face.getAttribute("aria-label"),
          face.dataset.staged,
          face.dataset.invalid,
        ].join("|");
        if (
          previousFlight &&
          destination &&
          previousFlight.surface.left === surface.left &&
          previousFlight.surface.top === surface.top &&
          sameRect(previousFlight.to, to) &&
          (previousFlight.placement || previousFlight.appearance === appearance)
        ) {
          previousFlight.destination?.classList.remove("tm-in-flight");
          previousFlight.destination = destination;
          destination.classList.add("tm-in-flight");
          return;
        }
        // Confirmation and layout changes can arrive before the batch finishes.
        const placement = Boolean(
          destination &&
          (previousFlight?.placement || move?.fromSeat?.includes(Number(id))),
        );
        const flightDuration =
          placement && previousFlight?.placement
            ? previousFlight.duration
            : duration;
        if (placement && previousFlight?.delay)
          delay = Math.max(
            0,
            previousFlight.delay - (previousFlight.animation.currentTime ?? 0),
          );
        removeFlight(id);
        if (!from || !to || sameRect(from, to)) return;
        const ghost = face.cloneNode(true);
        ghost.disabled = false;
        ghost.classList.remove("tm-in-flight");
        ghost.classList.add("tm-flying-tile");
        const board = face.closest(".tm-groups");
        if (board) {
          ghost.classList.add("tm-board-flight");
          ghost.style.setProperty(
            "--tm-board-scale",
            board.style.getPropertyValue("--tm-board-scale"),
          );
        } else if (face.closest(".tm-rack-tiles")) {
          ghost.classList.add("tm-rack-flight");
        }
        Object.assign(ghost.style, {
          left: `${to.left - surface.left}px`,
          top: `${to.top - surface.top}px`,
          width: `${to.width}px`,
          height: `${to.height}px`,
        });
        flightLayer.append(ghost);
        destination?.classList.add("tm-in-flight");
        // During the delay both the table tile and its flying copy stay hidden.
        const waiting = placement && delay > 0;
        if (waiting) ghost.style.opacity = "0";
        const transform = `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})`;
        const animation = ghost.animate(
          [
            { transform, opacity: 1 },
            { transform: "none", opacity: destination ? 1 : 0 },
          ],
          {
            duration: flightDuration,
            delay,
            easing: "cubic-bezier(.22,.7,.2,1)",
            fill: waiting ? "forwards" : "both",
          },
        );
        const flight = {
          animation,
          ghost,
          destination,
          placement,
          from,
          delay: waiting ? delay : 0,
          duration: flightDuration,
          to,
          surface,
          appearance,
        };
        flights.set(id, flight);
        animation.onfinish = () => {
          if (flights.get(id) === flight) removeFlight(id);
        };
      }

      const rendered = new Set();
      for (const tile of body.querySelectorAll("[data-tile-id]")) {
        const id = tile.dataset.tileId;
        if (move?.type === "computer-step" && Number(id) !== move.id) continue;
        rendered.add(id);
        const to = visibleRect(tile);
        if (!to) {
          removeFlight(id);
          continue;
        }
        const previous = before.tiles.get(id);
        if (move?.type === "resize" && !previous?.flying) continue;
        if (
          tile.dataset.boardSlot !== undefined &&
          previous?.slot === tile.dataset.boardSlot &&
          previous.pressed === (tile.getAttribute("aria-pressed") === "true") &&
          !previous.flying
        )
          continue;
        const index = move?.fromSeat?.indexOf(Number(id)) ?? -1;
        const from = previous
          ? previous.rect
          : index >= 0 ||
              move?.type === "play" ||
              move?.type === "computer-step"
            ? atSeat(before.seats[move.seat], to)
            : move?.type === "draw"
              ? before.stockRect
              : null;
        const delay = index > 0 ? index * placementInterval(duration) : 0;
        fly(id, tile, tile, from, to, delay);
      }
      if (move?.type !== "computer-step")
        for (const [id, flight] of flights)
          if (flight.destination && !rendered.has(id)) removeFlight(id);
      move?.toSeat?.forEach((tile, index) => {
        const id = String(tile);
        const previous = before.tiles.get(id);
        if (!previous?.rect || previous.waiting || rendered.has(id)) return;
        fly(
          id,
          previous.face,
          null,
          previous.rect,
          atSeat(before.seats[move.seat], previous.rect),
          index * 70,
        );
      });
      if (move?.type === "draw" && opponent && before.stockRect) {
        fly(
          "stock",
          before.stock,
          null,
          before.stockRect,
          atSeat(before.seats[move.seat], before.stockRect),
        );
      }
    }

    function renderSetup() {
      const setupPanel = node("div", "tm-setup", body);
      const illustration = node("div", "tm-setup-art", setupPanel);
      illustration.setAttribute("aria-hidden", "true");
      const sample = node("div", "tm-sample", illustration);
      for (const group of [
        [
          [2, 5],
          [2, 6],
          [2, 7],
        ],
        [
          [0, 9],
          [1, 9],
          [3, 9],
        ],
      ]) {
        const row = node("div", "tm-tiles", sample);
        for (const [color, rank] of group)
          tile(row, rules.tileId(color, rank), null, false, true);
      }
      const form = section(setupPanel, t("newGame"), "tm-setup-form");
      function options(code, label, entries, current) {
        const field = node("fieldset", "tm-field", form);
        node("legend", "", field, label);
        const choices = node("div", "tm-options", field);
        for (const [value, name] of entries) {
          const option = node("label", "tm-option", choices);
          const input = node("input", "game-sr-only", option);
          input.type = "radio";
          input.name = `rummikub-${code}`;
          input.value = value;
          input.checked = value === current;
          input.dataset.tm = code;
          input.dataset.value = value;
          node("span", "", option, name);
        }
      }
      options(
        "count",
        t("players"),
        [2, 3, 4].map((n) => [n, String(n)]),
        count,
      );
      options(
        "difficulty",
        t("difficulty"),
        ["normal", "hard"].map((value) => [value, t(value)]),
        difficulty,
      );
      options(
        "rounds",
        t("rounds"),
        [1, 2, 3, 4, 5].map((n) => [n, String(n)]),
        rounds,
      );
      options(
        "timed",
        t("timer"),
        [
          [1, t("timed")],
          [0, t("untimed")],
        ],
        Number(timed),
      );
      const controls = node("div", "tm-controls", form);
      if (state) button(controls, "back", t("cancel"));
      if (openOnline) button(controls, "online", t("online"));
      withIcon(
        button(controls, "start", t("start")),
        "arrow-forward",
      ).classList.add("tm-primary");
    }

    function invalidBoardTiles(cells) {
      return new Set(
        grid
          .groups(cells)
          .filter((group) => !rules.groupKind(group))
          .flat(),
      );
    }

    function positionBoardTile(card, slot) {
      const { rowStart, columnStart } = boardView.geometry;
      card.dataset.boardSlot = slot;
      card.style.gridArea = `${grid.rowOf(slot) - rowStart + 1} / ${grid.columnOf(slot) - columnStart + 1}`;
    }

    function renderBoard() {
      const { rows, geometry } = boardView;
      const cells = computerPlay?.cells ?? draft.cells;
      const {
        columnStart,
        rowStart,
        firstColumn,
        lastColumn,
        firstRow,
        lastRow,
      } = geometry;
      const canvas = node("div", "tm-board-grid", rows);
      boardView.canvas = canvas;
      sizeBoard();
      const invalid = invalidBoardTiles(cells);
      const hand = new Set(
        room ? state.staged.concat(state.hand) : state.hands[0],
      );
      const active = !!editable();
      const placing = active && selected.size > 0;
      let tabStop;
      let firstAllowed;
      for (let row = firstRow; row <= lastRow; row++) {
        for (let col = firstColumn; col <= lastColumn; col++) {
          const slot = grid.slotForCell(row, col);
          const displayRow = row - rowStart + 1;
          const displayColumn = col - columnStart + 1;
          const id = cells.get(slot);
          const cell = placing
            ? button(canvas, "cell", "", false, slot)
            : node("span", "", canvas);
          cell.className = "tm-cell";
          cell.dataset.slot = slot;
          cell.style.gridArea = displayRow + " / " + displayColumn;
          if (placing) {
            cell.setAttribute(
              "aria-label",
              t("cell", { row: displayRow, column: displayColumn }),
            );
            const allowed = grid.canPlaceSelection(
              draft.cells,
              selected,
              slot,
              geometry,
              draft.locked,
            );
            cell.dataset.allowed = String(allowed);
            cell.setAttribute("aria-disabled", String(!allowed));
            cell.tabIndex = -1;
            if (allowed && id === undefined) {
              firstAllowed ??= cell;
              if (row >= Math.floor(boardRow) && col >= Math.floor(boardColumn))
                tabStop ??= cell;
            }
          }
          if (id !== undefined) {
            const card = tile(
              canvas,
              id,
              active && !draft.locked.has(id) ? "select" : null,
            );
            positionBoardTile(card, slot);
            card.dataset.invalid = String(invalid.has(id));
            if (hand.has(id)) {
              card.dataset.staged = "true";
              card.setAttribute("aria-description", t("stagedTile"));
            }
          }
        }
      }
      const focusCell = tabStop ?? firstAllowed;
      if (focusCell) focusCell.tabIndex = 0;
      const empty = node("p", "tm-board-hint", rows, t("emptyBoard"));
      empty.hidden = cells.size > 0;
    }

    function rememberBoard() {
      if (!boardView?.geometry) return;
      const { rows, geometry } = boardView;
      boardColumn =
        geometry.columnStart +
        (rows.scrollLeft - geometry.offsetX) / geometry.cellWidth;
      boardRow =
        geometry.rowStart +
        (rows.scrollTop - geometry.offsetY) / geometry.cellHeight;
    }

    function sizeBoard() {
      const { rows, canvas, geometry, referenceTileWidth } = boardView;
      const {
        cellWidth,
        cellHeight,
        tileWidth,
        tileHeight,
        offsetX,
        offsetY,
        columnStart,
        columnEnd,
        rowStart,
        rowEnd,
        firstColumn,
        lastColumn,
        firstRow,
        lastRow,
      } = geometry;
      canvas.style.setProperty("--tm-columns", columnEnd - columnStart + 1);
      canvas.style.setProperty("--tm-rows", rowEnd - rowStart + 1);
      canvas.style.marginInlineStart = offsetX + "px";
      canvas.style.marginBlockStart = offsetY + "px";
      canvas.style.setProperty("--tm-cell-width", cellWidth + "px");
      canvas.style.setProperty("--tm-cell-height", cellHeight + "px");
      canvas.style.setProperty("--tm-tile-width", tileWidth + "px");
      canvas.style.setProperty("--tm-tile-height", tileHeight + "px");
      canvas.style.setProperty(
        "--tm-board-left",
        (firstColumn - columnStart) * cellWidth + "px",
      );
      canvas.style.setProperty(
        "--tm-board-top",
        (firstRow - rowStart) * cellHeight + "px",
      );
      canvas.style.setProperty(
        "--tm-board-width",
        (lastColumn - firstColumn + 1) * cellWidth + "px",
      );
      canvas.style.setProperty(
        "--tm-board-height",
        (lastRow - firstRow + 1) * cellHeight + "px",
      );
      rows.style.setProperty(
        "--tm-board-scale",
        tileWidth / referenceTileWidth,
      );
    }

    function revealSlot(slot) {
      const { rows, geometry } = boardView;
      const left =
        geometry.offsetX +
        (grid.columnOf(slot) - geometry.columnStart) * geometry.cellWidth;
      const top =
        geometry.offsetY +
        (grid.rowOf(slot) - geometry.rowStart) * geometry.cellHeight;
      const nearest = (position, start, cellSize, viewportSize) =>
        Math.max(start + cellSize - viewportSize, Math.min(position, start));
      rows.scrollLeft = nearest(
        rows.scrollLeft,
        left,
        geometry.cellWidth,
        rows.clientWidth,
      );
      rows.scrollTop = nearest(
        rows.scrollTop,
        top,
        geometry.cellHeight,
        rows.clientHeight,
      );
    }

    function fitBoard() {
      if (!boardView) return;
      fitRack();
      const { rows } = boardView;
      if (!rows.clientWidth || !rows.clientHeight) return;
      const track = boardView.rack.tracks[0];
      const card = track.querySelector(".tm-tile");
      const sample = card ?? node("span", "tm-rack-slot", track);
      const style = getComputedStyle(sample);
      boardView.rackTile = {
        width: parseFloat(style.width),
        height: parseFloat(style.height),
      };
      if (!card) sample.remove();
      boardView.referenceTileWidth =
        body.querySelector(".tm-stock-back").offsetWidth || 60;
      clearPlacementPreview();
      boardGeometry = boardView.geometry = grid.geometry(
        rows.clientWidth,
        rows.clientHeight,
        computerPlay?.slots ?? draft.cells.keys(),
        boardZoom,
        boardView.rackTile,
        boardGeometry,
        { column: boardColumn, row: boardRow },
      );
      const { cellWidth, cellHeight, columnStart, rowStart, offsetX, offsetY } =
        boardView.geometry;
      rows.replaceChildren();
      renderBoard();
      rows.scrollLeft = offsetX + (boardColumn - columnStart) * cellWidth;
      rows.scrollTop = offsetY + (boardRow - rowStart) * cellHeight;
    }

    function renderRack(layout, active) {
      const workbench = node("div", "tm-workbench", layout);
      const rack = node("section", "tm-rack", workbench);
      rack.setAttribute("aria-label", t("hand"));
      const hand = node("div", "tm-rack-tiles", rack);
      const grooves = [0, 1].map(() => node("div", "tm-rack-row", hand));
      const tracks = grooves.map((row) => node("div", "tm-rack-track", row));
      boardView.rack = { grooves, tracks, active, rendered: false };

      const order = node("div", "tm-hand-order", rack);
      order.setAttribute("role", "group");
      order.setAttribute("aria-label", t("sortHand"));
      for (const mode of ["runs", "sets"]) {
        const label = t(mode === "runs" ? "sortRuns" : "sortSets");
        const sort = button(
          order,
          "sort",
          "",
          Boolean(computerPlay) ||
            (room ? !!state.winners : rules.finished(state)),
          mode,
        );
        sort.setAttribute("aria-label", label);
        sort.setAttribute("aria-pressed", String(handSort === mode));
        sort.title = label;
        sort.append(sortIcon(mode));
      }
    }

    function sortRack(hand, reserved) {
      const rack = boardView?.rack;
      if (!rack?.grooves[0].clientWidth) return false;
      const { grooves, tracks } = rack;
      const sampleGroup = node("div", "tm-rack-group", tracks[0]);
      const sampleSlot = node("span", "tm-rack-slot", sampleGroup);
      const rowStyle = getComputedStyle(grooves[0]);
      rackLayout = grid.createRackLayout(
        hand,
        reserved,
        handSort,
        grooves[0].clientWidth -
          parseFloat(rowStyle.paddingLeft) -
          parseFloat(rowStyle.paddingRight),
        sampleSlot.getBoundingClientRect().width,
        parseFloat(getComputedStyle(sampleGroup).columnGap),
        parseFloat(getComputedStyle(tracks[0]).columnGap),
      );
      sampleGroup.remove();
      rackSortPending = false;
      return true;
    }

    function fitRack() {
      const rack = boardView.rack;
      if (rack.rendered) return;
      const { tracks, active } = rack;
      const visible = new Set(draft.hand);
      if (!rackLayout || rackSortPending) {
        const prior = rackLayout?.rows.flat(2) ?? state.hand ?? state.hands[0];
        if (
          !sortRack(
            draft.hand,
            prior.filter((id) => !visible.has(id)),
          )
        )
          return;
        save();
      }
      for (const [row, groups] of rackLayout.rows.entries()) {
        for (const ids of groups) {
          const group = node("div", "tm-rack-group", tracks[row]);
          for (const id of ids) {
            if (visible.has(id)) {
              tile(group, id, active ? "select" : null);
            } else {
              const ghost = tile(group, id, null, false, true);
              ghost.classList.add("tm-rack-slot");
              ghost.setAttribute("aria-hidden", "true");
            }
          }
        }
      }
      rack.rendered = true;
    }

    function renderTable(result, standings, matchEnded) {
      const active = !!editable();
      const options = active && draft.changed ? plays() : [];
      const scoreFormat = result
        ? new Intl.NumberFormat(i18n.locale, {
            signDisplay: "exceptZero",
            maximumFractionDigits: 2,
          })
        : null;
      const layout = node("div", "tm-table", body);
      const seats = node("ul", "tm-seats", layout);
      const counts = state.counts ?? state.hands.map((hand) => hand.length);
      counts.forEach((n, index) => {
        const seat = node("li", "tm-seat", seats);
        seat.dataset.seat = index;
        seat.dataset.mine = String(index === (room?.online.seat ?? 0));
        const playing = computerPlay?.seat === index;
        if (!result && (computerPlay?.seat ?? state.turn) === index)
          seat.setAttribute("aria-current", "true");
        withIcon(
          node("span", "tm-seat-icon", seat),
          (room ? index >= room.online.names.length : index > 0)
            ? "robot-2"
            : "user",
        );
        const details = node("div", "tm-seat-details", seat);
        node("b", "", details, player(index));
        const tileCount = t("tileCount", {
          count: playing ? computerPlay.handCount : n,
        });
        if (result && !room && n) {
          const remaining = node("div", "tm-tiles tm-seat-tiles", details);
          remaining.setAttribute("role", "group");
          remaining.setAttribute("aria-label", tileCount);
          state.hands[index].forEach((id) =>
            tile(remaining, id, null, false, true),
          );
        } else node("span", "", details, tileCount);
        if (result) {
          node(
            "span",
            "tm-seat-score",
            details,
            t("roundScore", {
              score: scoreFormat.format(result.scores[index]),
            }),
          );
          if (!room)
            node(
              "span",
              "tm-seat-score",
              details,
              t(matchEnded ? "totalScore" : "cumulativeScore", {
                score: scoreFormat.format(standings.scores[index]),
              }),
            );
        } else {
          const opened = playing
            ? computerPlay.opened
            : room
              ? (state.openedSeats?.[index] ??
                (index === room.online.seat ? state.opened : undefined))
              : state.opened[index];
          if (opened === undefined) return;
          const opening = node(
            "span",
            "tm-seat-opening",
            details,
            t(opened ? "opened" : "unopened"),
          );
          opening.dataset.opened = String(opened);
        }
      });

      layout.append(notice);
      const desk = node("div", "tm-panel tm-desk", layout);
      if (active) desk.dataset.playerTurn = "true";
      const rows = node("div", "tm-groups", desk);
      rows.tabIndex = 0;
      rows.setAttribute("role", "region");
      rows.setAttribute("aria-label", t("board"));
      rows.setAttribute(
        "aria-description",
        `${t("emptyBoard")} ${t("panBoard")}`,
      );
      boardView = {
        rows,
        visibleFaces:
          computerPlay?.faces ??
          (options.length === 1
            ? options[0].faces
            : (options[draft.choice]?.faces ??
              (room ? state.draftFaces : null) ??
              state.faces)),
      };

      const rail = node("aside", "tm-rail", layout);
      rail.append(header);
      const stockPanel = node("section", "tm-panel tm-draw-panel", rail);
      stockPanel.setAttribute("aria-label", t("stock"));
      const stockCount = state.deckCount ?? state.deck.length;
      const stock = button(stockPanel, "draw", "", !stockCount || !active);
      stock.classList.add("tm-stock");
      stock.setAttribute("aria-label", t("draw", { count: stockCount }));
      stock.dataset.depth = Math.min(3, stockCount);
      const stack = node("span", "tm-stock-stack", stock);
      stack.setAttribute("aria-hidden", "true");
      node("span", "tm-stock-count", stack, String(stockCount));
      withIcon(node("span", "tm-stock-back", stack), "stacks");
      if (!result && !stockCount)
        button(stockPanel, "pass", t("pass"), !active);

      renderRack(layout, active);
      if (matchEnded || (room && result)) return;
      const controls = node("div", "tm-turn-actions", stockPanel);
      if (result) {
        button(controls, "next-game", t("nextGame")).classList.add(
          "tm-primary",
        );
        return;
      }
      if (active && canReturnSelection())
        button(controls, "return", t("returnTile"));
      if (options.length > 1) {
        const label = node("label", "tm-joker-choice", controls);
        node("span", "game-sr-only", label, t("chooseJoker"));
        const select = node("select", "", label);
        select.dataset.tm = "joker-choice";
        const hint = node("option", "", select, t("chooseJoker"));
        hint.value = "";
        options.forEach(({ faces }, index) => {
          const names = Object.entries(faces)
            .map(([id, face]) => `${jokerMark(id)} ${describeFace(face)}`)
            .join(t("listSeparator"));
          node("option", "", select, names).value = String(index);
        });
        select.value = draft.choice === null ? "" : String(draft.choice);
      }
      const legal =
        options.length === 1 || (options.length > 1 && options[draft.choice]);
      button(
        controls,
        "reset",
        t("reset"),
        !active || (!draft.changed && !selected.size),
      );
      button(controls, "play", t("play"), !legal).classList.add("tm-primary");
    }

    function render(focusTile, move) {
      if (signal.aborted) return;
      rememberBoard();
      const before =
        (move || flights.size) &&
        root.dataset.view === "table" &&
        !setup &&
        !paused &&
        !shellPaused &&
        typeof flightLayer.animate === "function"
          ? captureTiles(move)
          : null;
      if (!before) clearFlights();
      clearBoardInteraction();
      const focused = root.contains(document.activeElement)
        ? document.activeElement
        : null;
      const focus = focused?.dataset.tm;
      const value = focused?.dataset.value;
      const scroll = scrollRegions.map((selector) => {
        const region = body.querySelector(selector);
        return [region?.scrollLeft ?? 0, region?.scrollTop ?? 0];
      });
      const result = room
        ? state.winners
          ? state
          : null
        : state && !computerPlay
          ? rules.result(state)
          : null;
      const standings = result && !room ? rules.standings(state) : null;
      const matchEnded = Boolean(standings && rules.matchFinished(state));
      const match = matchEnded ? standings : null;
      root.dataset.view = setup ? "setup" : paused ? "paused" : "table";
      const announcement = setup
        ? ""
        : paused
          ? t("paused")
          : computerPlay
            ? t("playing", { name: player(computerPlay.seat) })
            : result
              ? t(
                  match
                    ? match.winners.length > 1
                      ? "matchTied"
                      : "matchWon"
                    : result.winners.length > 1
                      ? "tied"
                      : "won",
                  {
                    names: (match ?? result).winners
                      .map(player)
                      .join(t("listSeparator")),
                  },
                )
              : room && !room.online.canPlay()
                ? [
                    i18n.t("games.uno.turn", { name: player(state.turn) }),
                    room.online.status,
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : !room && rules.checking(state)
                  ? t("checking")
                  : !room && state.turn
                    ? t("thinking", { name: player(state.turn) })
                    : !(room ? state.opened : state.opened[0])
                      ? t("opening", {
                          points: rules.openingProgress(
                            boardDraft(),
                            state.hand ?? state.hands[0],
                          ),
                          required: rules.openingPoints,
                        })
                      : draft.changed
                        ? t("editing")
                        : t("yourTurn");
      if (status.textContent !== announcement)
        status.textContent = announcement;
      status.hidden = setup;
      progress.hidden = setup;
      if (room) {
        roundNumber.hidden = true;
        gameNumber.textContent = t("online");
      } else if (!setup) {
        roundNumber.hidden = state.rounds === 1;
        roundNumber.textContent = t("roundNumber", {
          round: Math.floor(state.results.length / state.hands.length) + 1,
          rounds: state.rounds,
        });
        gameNumber.textContent = t("gameNumber", {
          game: state.results.length + 1,
          total: rules.totalGames(state),
        });
      }
      renderClock();
      const warning =
        state?.historyStatus === "capacity"
          ? t("historyError")
          : state?.historyStatus === "waiting"
            ? t("historyWaiting")
            : state?.historyStatus === "legacy"
              ? t("historyLegacy")
              : saveWarning
                ? t("saveWarning")
                : timeoutDraw !== null && !setup
                  ? t("timedOut", { count: timeoutDraw })
                  : degraded && !setup
                    ? t("degraded")
                    : "";
      if (message.textContent !== warning) message.textContent = warning;
      message.hidden = !warning;
      switches.replaceChildren();
      if (root.dataset.view === "table") {
        if (status.parentNode !== notice) notice.append(status, message);
      } else {
        if (header.parentNode !== root) root.prepend(header);
        if (status.parentNode !== header) {
          header.prepend(status);
          body.before(message);
        }
      }
      body.replaceChildren();
      boardView = null;
      if (setup) renderSetup();
      else {
        if (room) button(switches, "room", t("backRoom"));
        else {
          if (!result && !paused)
            withIcon(button(switches, "pause", t("pause")), "pause");
          withIcon(button(switches, "restart", t("newGame")), "restart-alt");
        }
        if (paused) {
          const cover = node("div", "tm-pause-surface", body);
          withIcon(
            button(cover, "pause", t("resume")),
            "play-arrow",
          ).classList.add("tm-primary");
        } else renderTable(result, standings, matchEnded);
      }
      fitBoard();
      scrollRegions.forEach((selector, index) => {
        const region = body.querySelector(selector);
        if (region && move?.type !== "sort" && !move?.sortRack)
          [region.scrollLeft, region.scrollTop] = scroll[index];
      });
      if (focusTile !== undefined) {
        body
          .querySelector(`[data-tm="select"][data-value="${focusTile}"]`)
          ?.focus({ preventScroll: true });
      } else if (focus) {
        const controls = [...root.querySelectorAll("[data-tm]")].filter(
          (el) => !el.disabled && !el.closest("[hidden]"),
        );
        const target =
          controls.find(
            (el) => el.dataset.tm === focus && el.dataset.value === value,
          ) ||
          (focus === "select"
            ? controls.find((el) => el.dataset.tm === "select")
            : null) ||
          (setup ? root.querySelector('[data-tm="count"]:checked') : status);
        target?.focus({ preventScroll: true });
      } else if (focused?.matches("[data-game-help]")) {
        focused.focus({ preventScroll: true });
      } else if (focused?.classList.contains("tm-groups")) {
        boardView?.rows.focus({ preventScroll: true });
      }
      if (before) flyTiles(before, move);
    }

    function canReturnSelection() {
      return (
        selected.size > 0 &&
        [...selected].every(
          (id) =>
            (state.hand ?? state.hands[0]).includes(id) &&
            grid.slotFor(draft.cells, id) !== undefined,
        )
      );
    }

    function moveSelection(target) {
      if (target === "hand") {
        if (!canReturnSelection()) return false;
        for (const id of selected)
          draft.cells.delete(grid.slotFor(draft.cells, id));
        draft.hand.push(...selected);
      } else {
        if (
          !grid.placeSelection(
            draft.cells,
            selected,
            target,
            boardView?.geometry,
            draft.locked,
            state,
          )
        )
          return false;
        draft.hand = draft.hand.filter((id) => !selected.has(id));
      }
      draft.changed =
        draft.cells.size !== committedCells.size ||
        [...draft.cells].some(
          ([slot, tile]) => committedCells.get(slot) !== tile,
        );
      draft.choice = null;
      const focusTile = selected.values().next().value;
      selected.clear();
      save();
      // Continue from the confirmed preview instead of replaying the rack move.
      const preview = boardView?.preview;
      const move = { type: "position" };
      if (preview && Number(preview.cell.dataset.slot) === target)
        move.preview = preview.tiles;
      render(focusTile, move);
      if (room) submitDraft();
      return true;
    }

    function clearPlacementPreview() {
      const preview = boardView?.preview;
      if (!preview) return;
      preview.cell.removeAttribute("data-preview");
      for (const ghost of preview.tiles.values()) ghost.remove();
      boardView.preview = null;
    }

    function previewPlacement(target) {
      const cell = target?.closest('button[data-tm="cell"]');
      if (cell && boardView?.preview?.cell === cell) return;
      clearPlacementPreview();
      if (!cell || !boardView?.canvas?.contains(cell) || !editable()) return;

      const allowed = cell.dataset.allowed === "true";
      const tiles = new Map();
      cell.dataset.preview = allowed ? "valid" : "blocked";
      boardView.preview = { cell, tiles };
      if (allowed) {
        const { canvas, geometry } = boardView;
        const slot = Number(cell.dataset.slot);
        const row = grid.rowOf(slot) - geometry.rowStart + 1;
        let column = grid.columnOf(slot) - geometry.columnStart + 1;
        const group = grid.selectionOrder(draft.cells, selected, slot, state);
        for (const id of group) {
          const ghost = tile(canvas, id, null, false, true);
          ghost.classList.add("tm-placement-preview");
          ghost.setAttribute("aria-hidden", "true");
          ghost.style.gridArea = row + " / " + column++;
          tiles.set(String(id), ghost);
        }
      }
    }

    function clearBoardPan() {
      if (!boardPan) return;
      const { pointer, source, rows } = boardPan;
      boardPan = null;
      delete rows.dataset.panning;
      if (source.hasPointerCapture(pointer))
        source.releasePointerCapture(pointer);
    }

    function clearBoardInteraction() {
      clearBoardPan();
      clearPlacementPreview();
    }

    root.addEventListener(
      "wheel",
      (event) => {
        if (blocked() || !boardView?.geometry || !event.deltaY) return;
        const { rows, geometry } = boardView;
        if (!rows.contains(event.target)) return;
        event.preventDefault();
        if (boardPan || computerPlay) return;
        const deltaUnit =
          event.deltaMode === 1
            ? 16
            : event.deltaMode === 2
              ? rows.clientHeight
              : 1;
        const next = grid.wheelZoom(boardZoom, event.deltaY * deltaUnit);
        if (next === boardZoom) return;
        clearFlights();
        const rect = rows.getBoundingClientRect();
        const x = event.clientX - rect.left;
        const y = Math.max(0, event.clientY - rect.top);
        rememberBoard();
        const updated = grid.geometry(
          rows.clientWidth,
          rows.clientHeight,
          draft.cells.keys(),
          next,
          boardView.rackTile,
          boardGeometry,
          {
            column:
              boardColumn + (x / geometry.cellWidth) * (1 - boardZoom / next),
            row: boardRow + (y / geometry.cellHeight) * (1 - boardZoom / next),
          },
        );
        const left =
          updated.offsetX +
          grid.zoomOffset(
            rows.scrollLeft - geometry.offsetX,
            x,
            geometry.cellWidth,
            updated.cellWidth,
          );
        const top =
          updated.offsetY +
          grid.zoomOffset(
            rows.scrollTop - geometry.offsetY,
            y,
            geometry.cellHeight,
            updated.cellHeight,
          );
        boardZoom = next;
        boardGeometry = boardView.geometry = updated;
        sizeBoard();
        rows.scrollLeft = left;
        rows.scrollTop = top;
        if (selected.size)
          previewPlacement(
            document.elementFromPoint(event.clientX, event.clientY),
          );
      },
      { signal, passive: false },
    );

    root.addEventListener(
      "pointerdown",
      (event) => {
        if (
          boardPan ||
          computerPlay ||
          blocked() ||
          !boardView?.canvas ||
          !event.isPrimary ||
          event.button !== 0
        )
          return;
        const { rows } = boardView;
        if (
          !rows.contains(event.target) ||
          event.target.closest("[data-tile-id]")
        )
          return;
        boardPan = {
          pointer: event.pointerId,
          source: event.target,
          rows,
          x: event.clientX,
          y: event.clientY,
          left: rows.scrollLeft,
          top: rows.scrollTop,
          moved: false,
        };
        boardPan.source.setPointerCapture(event.pointerId);
      },
      { signal },
    );

    root.addEventListener(
      "pointermove",
      (event) => {
        if (boardPan?.pointer === event.pointerId) {
          const dx = event.clientX - boardPan.x;
          const dy = event.clientY - boardPan.y;
          if (!boardPan.moved) {
            if (Math.hypot(dx, dy) < 5) return;
            boardPan.moved = true;
            boardPan.rows.dataset.panning = "true";
            clearPlacementPreview();
            clearFlights();
          }
          event.preventDefault();
          boardPan.rows.scrollLeft = boardPan.left - dx;
          boardPan.rows.scrollTop = boardPan.top - dy;
          return;
        }
        if (selected.size && event.isPrimary && event.pointerType !== "touch")
          previewPlacement(event.target);
      },
      { signal },
    );

    root.addEventListener(
      "pointerup",
      (event) => {
        if (boardPan?.pointer !== event.pointerId) return;
        if (boardPan.moved) {
          ignorePanClick = true;
          setTimeout(() => {
            ignorePanClick = false;
          }, 0);
        }
        clearBoardPan();
      },
      { signal },
    );

    for (const name of ["pointercancel", "lostpointercapture"])
      root.addEventListener(
        name,
        (event) => {
          if (boardPan?.pointer === event.pointerId) clearBoardInteraction();
        },
        { signal },
      );

    root.addEventListener(
      "pointerout",
      (event) => {
        const rows = boardView?.rows;
        if (rows?.contains(event.target) && !rows.contains(event.relatedTarget))
          clearPlacementPreview();
      },
      { signal },
    );

    root.addEventListener(
      "focusin",
      ({ target }) => {
        if (target.dataset.tm === "cell") previewPlacement(target);
      },
      { signal },
    );
    root.addEventListener(
      "focusout",
      ({ target }) => {
        if (boardView?.preview?.cell === target) clearPlacementPreview();
      },
      { signal },
    );

    root.addEventListener(
      "keydown",
      (event) => {
        if (!editable() || !selected.size) return;
        if (event.key === "Escape") {
          selected.clear();
          render();
          event.preventDefault();
          event.stopPropagation();
        } else if (event.key === "Backspace") {
          event.preventDefault();
          moveSelection("hand");
        } else if (event.target.dataset.tm === "cell") {
          const step = {
            ArrowLeft: [0, -1],
            ArrowRight: [0, 1],
            ArrowUp: [-1, 0],
            ArrowDown: [1, 0],
          }[event.key];
          if (!step) return;
          const current = Number(event.target.dataset.slot);
          const [dy, dx] = step;
          const slot = grid.slotForCell(
            grid.rowOf(current) + dy,
            grid.columnOf(current) + dx,
          );
          const cell = boardView.canvas.querySelector(
            '[data-slot="' + slot + '"]',
          );
          if (cell) {
            event.preventDefault();
            revealSlot(slot);
            cell.focus({ preventScroll: true });
          }
        }
      },
      { signal },
    );

    root.addEventListener(
      "change",
      ({ target }) => {
        if (target.dataset.tm === "joker-choice" && editable()) {
          draft.choice = target.value === "" ? null : Number(target.value);
          if (room) submitDraft("joker");
          save();
          render();
          return;
        }
        if (!target.checked) return;
        if (target.dataset.tm === "count") count = Number(target.value);
        if (target.dataset.tm === "difficulty") difficulty = target.value;
        if (target.dataset.tm === "rounds") rounds = Number(target.value);
        if (target.dataset.tm === "timed") timed = target.value === "1";
      },
      { signal },
    );

    root.addEventListener(
      "click",
      (event) => {
        if (ignorePanClick && event.detail) return;
        const el = event.target.closest("button[data-tm]");
        if (
          !el ||
          el.disabled ||
          signal.aborted ||
          confirming ||
          helpOpen ||
          shellPaused
        )
          return;
        const action = el.dataset.tm;
        const value = Number(el.dataset.value);
        if (action === "online" && setup) return openOnline?.();
        if (action === "room" && room) return room.online.back();
        if (action === "start" && setup) {
          state = rules.create(count, difficulty, seed(), timed, rounds);
          setup = false;
          startGame();
          return;
        }
        if (action === "next-game" && !setup) {
          const next = rules.nextGame(state, seed());
          if (next) {
            state = next;
            startGame();
          }
          return;
        }
        if (action === "back" && setup && state) {
          count = state.hands.length;
          difficulty = state.difficulty;
          rounds = state.rounds;
          timed = state.timed;
          setup = false;
          render();
          schedule();
          return;
        }
        if (action === "restart" && !setup) {
          if (rules.matchFinished(state)) {
            setup = true;
            render();
          } else restart.open(el);
          return;
        }
        if (action === "pause" && !setup) {
          paused = !paused;
          if (paused) suspend();
          render();
          schedule();
          return;
        }

        if (action === "sort") {
          handSort = el.dataset.value;
          rackSortPending = true;
          render(undefined, { type: "sort" });
          return;
        }
        if (!editable()) return;
        if (action === "play") {
          const options = plays();
          const choice =
            options.length === 1 ? options[0] : options[draft.choice];
          if (choice)
            return commit({
              type: "play",
              board: boardDraft(),
              faces: choice.faces,
            });
          return;
        }
        if (action === "draw" || action === "pass")
          return commit({ type: action });
        if (action === "cell") return moveSelection(value);
        if (action === "return") return moveSelection("hand");
        if (action === "select") {
          if (!selected.delete(value)) selected.add(value);
          render(undefined, { type: "select" });
        } else if (action === "reset") {
          makeDraft();
          save();
          render(undefined, { type: "reset" });
          if (room) submitDraft("reset");
        }
      },
      { signal },
    );

    function onlineMove(next) {
      const seat = state.turn;
      const drawn = next.deckCount < state.deckCount;
      if (
        next.operation === "play" ||
        (next.operation === "bot" &&
          !drawn &&
          !grid.matches(next.board, committedCells))
      )
        return { type: "play", seat };
      const move = {
        type: drawn ? "draw" : next.operation === "pass" ? "pass" : "position",
        seat,
      };
      if (seat === room.online.seat) return move;
      // Drawing or passing also returns any uncommitted tiles to the rack.
      const fromSeat = next.staged.filter((id) => !state.staged.includes(id));
      const toSeat = state.staged.filter((id) => !next.staged.includes(id));
      if (!fromSeat.length && !toSeat.length) return move;
      return {
        ...move,
        fromSeat,
        toSeat,
        duration: placementDuration(fromSeat.length + toSeat.length),
      };
    }

    function startGame() {
      degraded = false;
      knownPlays = [];
      timeoutDraw = null;
      computerPlay = null;
      boardColumn = 0;
      boardRow = 0;
      boardZoom = 1;
      boardGeometry = null;
      boardView = null;
      committedCells = new Map();
      rackLayout = null;
      rackSortPending = false;
      clock = newClock();
      makeDraft();
      save();
      render();
      schedule();
    }

    document.addEventListener(
      "worktime:languagechange",
      () => {
        render();
        help.refresh();
      },
      { signal },
    );

    if (state) makeDraft(room ? new Map(state.draft) : savedDraft, savedChoice);
    window.addEventListener("pagehide", suspend, { signal });
    window.addEventListener(
      "pageshow",
      () => {
        render();
        schedule();
      },
      { signal },
    );
    render();
    schedule();
    if (room) status.focus({ preventScroll: true });
    return {
      ...(room && {
        refresh: () => render(),
        receive(next) {
          const move = onlineMove(next);
          committedCells = new Map(next.layout);
          if (next.hand.length !== state.hand.length) rackLayout = null;
          state = next;
          makeDraft(new Map(next.draft));
          if (next.draftFaces) {
            const choice = plays().findIndex(
              ({ faces }) =>
                JSON.stringify(faces) === JSON.stringify(next.draftFaces),
            );
            if (choice >= 0) draft.choice = choice;
          }
          render(undefined, move);
        },
      }),
      resize({ height }) {
        rememberBoard();
        const move = { type: "resize" };
        const before = flights.size ? captureTiles(move) : null;
        clearBoardInteraction();
        if (height > 0)
          root.style.setProperty("--tm-play-height", `${height}px`);
        fitBoard();
        if (before) flyTiles(before, move);
      },
      pause() {
        shellPaused = true;
        suspend();
        render();
      },
      resume() {
        shellPaused = false;
        render();
        schedule();
      },
      dispose() {
        suspend();
        engine.dispose();
        root.remove();
      },
    };
  },
});
