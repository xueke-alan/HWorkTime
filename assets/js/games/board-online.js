"use strict";

WorkTimeApp.games.randomBoardIndex = function (count) {
  const value = new Uint32Array(1);
  const limit = Math.floor(2 ** 32 / count) * count;
  do {
    crypto.getRandomValues(value);
  } while (value[0] >= limit);
  return value[0] % count;
};

// Only moves cross the shared folder. All players derive the board, the next
// player (including passes and extra turns) and the result from the same rules.
WorkTimeApp.games.createBoardProtocol = function ({
  id,
  create,
  play,
  maxMoves = Number.MAX_SAFE_INTEGER,
  sides,
  capacity,
  turn = (position) => sides.indexOf(position.turn),
  finished = (position) => position.status !== "playing",
  legal = play,
  copyPosition = (position) => structuredClone(position),
  second = 2,
  validConfig = (config) => Object.keys(config).length === 0,
}) {
  sides ??= [1, second];
  const slot = (n) => "move:" + n;
  return {
    id,
    sides,
    rules: 1,
    capacity,
    validConfig: (config) =>
      !!config &&
      typeof config === "object" &&
      !Array.isArray(config) &&
      validConfig(config),
    validSlot: (name) =>
      name === "join" ||
      (/^move:[1-9]\d*$/.test(name) && Number(name.slice(5)) <= maxMoves),
    incremental: true,
    replay(config, actors, take, _modified, previous) {
      let position = previous
        ? copyPosition(previous.position)
        : create(config);
      let head = previous?.head ?? null;
      const path = previous ? previous.path.slice() : [];
      while (actors[1] && !finished(position) && path.length < maxMoves) {
        const seat = turn(position, config);
        let next;
        const event = take(slot(path.length + 1), (record) => {
          if (
            record.type !== "move" ||
            record.seat !== seat ||
            record.actorId !== actors[seat] ||
            record.parentId !== head
          )
            return false;
          next = play(position, record.payload);
          return !!next;
        });
        if (!event) break;
        position = next;
        head = event.eventId;
        path.push(event.payload);
      }
      return {
        position,
        path,
        head,
        turn: turn(position, config),
        winner: !finished(position)
          ? null
          : position.status === "draw"
            ? "draw"
            : sides.indexOf(position.winner),
      };
    },
    command(room, { state, actors, locked }, { seat }, action) {
      if (
        (capacity && !locked) ||
        action.type !== "move" ||
        !actors[1] ||
        state.winner !== null ||
        seat !== state.turn ||
        action.head !== state.head ||
        state.path.length >= maxMoves ||
        !legal(state.position, action.move)
      )
        return null;
      return {
        event: {
          type: "move",
          slot: slot(state.path.length + 1),
          parentId: state.head,
          payload: action.move,
        },
      };
    },
    automatic: () => null,
    previousProgress: (state, actors) => ({
      moves: state.path.length,
      started: !!actors[1],
    }),
    waitingForPeer: (view, seat) =>
      !!view?.actors[1] &&
      view.state.winner === null &&
      view.state.turn !== seat,
  };
};

WorkTimeApp.games.createBoardOnline = function ({
  game,
  signal,
  catalog,
  render,
  active,
  sideName,
  mount,
  onMove,
  getConfig = () => ({}),
  ruleName = () => "",
  fields = () => [],
  onOpen,
  onCategoryChange,
  onSettled,
  onStatusChange = render,
  labels = {},
}) {
  const gomoku = (key, args) => WorkTimeApp.i18n.t("games.gomoku." + key, args);
  const boardLabels = {
    onlineHelp: "boardHelp",
    onlinePreviousProgress: "boardPreviousProgress",
    onlineStatusYourTurn: "boardStatusYourTurn",
    onlineStatusTheirTurn: "boardStatusTheirTurn",
    onlineStatusSendingMove: "boardStatusSendingMove",
  };
  function text(key, args) {
    if (Object.hasOwn(labels, key)) return labels[key](args);
    if (Object.hasOwn(boardLabels, key))
      return gomoku(
        boardLabels[key],
        key === "onlineHelp" ? { side: sideName(game.sides[0]) } : args,
      );
    if (key === "onlineStatusFinished" || key === "onlineStatusWaitingPlayer")
      return gomoku(key, args);
    return WorkTimeApp.i18n.t("games.battleship." + key, args);
  }
  let human,
    lobby,
    snapshot,
    restore,
    displayed,
    sending = false;
  let queued = 0,
    ending = false;
  const ready = () => !signal.aborted && !document.hidden && active();
  function phase() {
    if (snapshot?.status !== "Connected") return null;
    const { local, view } = snapshot;
    if (
      !view?.actors[1] ||
      (game.capacity && !view.locked) ||
      (game.project && !view.state.position) ||
      view.actors[local.seat] !== local.actorId
    )
      return null;
    return view.state.winner === null ? "battle" : "finished";
  }
  function canPlay() {
    if (game.continuous && queued)
      return (
        ready() &&
        !ending &&
        displayed?.winner === null &&
        displayed.turn === snapshot.local.seat &&
        ["Busy", "Connected"].includes(snapshot.status)
      );
    return (
      !!displayed &&
      ready() &&
      !sending &&
      phase() === "battle" &&
      !snapshot.local.pending &&
      snapshot.local.seat === snapshot.view.state.turn
    );
  }
  // Mount temporarily replaces the local board. Its cleanup restores the
  // suspended offline match, including its focus, without writing a save.
  function enter() {
    displayed = snapshot.view.state;
    human = game.sides[snapshot.local.seat];
    restore = mount(displayed, {
      ...snapshot.room.config,
      mode: "online",
      human,
    });
  }
  function receive(next) {
    const previous = snapshot;
    snapshot = next;
    const stage = phase();
    if (next.status === "Connected")
      lobby.message = !stage
        ? "WaitingPlayer"
        : stage === "finished"
          ? "Finished"
          : next.view.state.turn === next.local.seat
            ? "YourTurn"
            : "TheirTurn";
    if (
      game.hostStart &&
      next.status === "Connected" &&
      !stage &&
      next.view.actors.length === game.capacity(next.room.config)
    ) {
      lobby.message = !game.hostStart(next.view)
        ? "Preparing"
        : !next.peerActive
          ? "WaitingForReturn"
          : next.local.seat === 0
            ? "HostReady"
            : "WaitingHost";
    }
    if (game.hostStart && next.status === "Busy" && !next.view?.state.frame)
      lobby.message = "Dealing";
    if (!displayed) return;
    if (stage && displayed.head !== next.view.state.head) {
      const before = displayed;
      displayed = next.view.state;
      if (
        game.continuous &&
        queued > 1 &&
        displayed.turn === snapshot.local.seat
      )
        return;
      if (
        game.continuous ||
        (displayed.path.length === before.path.length + 1 &&
          next.view.accepted.at(-1).parentId === before.head)
      ) {
        onMove(displayed.path.at(-1), displayed.position);
      } else {
        // More than one move arrived while suspended. Install the full position.
        restore();
        enter();
      }
    } else if (
      previous?.status !== next.status ||
      previous?.view?.state.turn !== next.view?.state.turn
    )
      onStatusChange();
  }
  function open() {
    if (lobby) return;
    onOpen?.();
    lobby = WorkTimeApp.games.createOnlineLobby({
      game,
      signal,
      t: text,
      active: ready,
      isLobbyVisible: () => !displayed,
      getConfig,
      phase,
      onLobbyChange: render,
      onSnapshot: receive,
      onEnter: enter,
      onLeave() {
        snapshot = displayed = null;
        sending = false;
        render();
      },
      progressText: ({ finished, started, moves }) =>
        text(
          finished
            ? "onlinePreviousFinished"
            : started
              ? "onlinePreviousProgress"
              : "onlineStatusWaitingPlayer",
          { moves },
        ),
      roomText: ({ room, view }) =>
        [
          ruleName(room.config),
          text("onlinePreviousProgress", {
            moves: view
              ? game.previousProgress(view.state, view.actors).moves
              : 0,
          }),
        ]
          .filter(Boolean)
          .join(" · "),
      joinText: ({ code, host, config }) =>
        [text("onlineJoinPreview", { code, host }), ruleName(config)]
          .filter(Boolean)
          .join(" · "),
      playerText: (seat, name) =>
        gomoku("onlinePlayerSeat", { side: sideName(game.sides[seat]), name }),
    });
    render();
  }
  function close() {
    lobby?.dispose();
    lobby = snapshot = restore = displayed = null;
    sending = false;
  }
  function stop() {
    lobby?.stop();
    snapshot = null;
  }
  function refresh() {
    if (ready()) void lobby?.refresh();
  }
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden) stop();
      else refresh();
    },
    { signal },
  );
  return {
    open,
    get playing() {
      return !!displayed;
    },
    get selected() {
      return !!lobby;
    },
    get seat() {
      return human;
    },
    get names() {
      return lobby?.snapshot?.view?.names ?? [];
    },
    get title() {
      return gomoku("online");
    },
    get backLabel() {
      return gomoku("onlineLobby");
    },
    get side() {
      return gomoku("onlineYourColor", { side: sideName(human) });
    },
    get status() {
      if (!snapshot) return text("onlineStatusBusy");
      if (!["Busy", "Connected"].includes(snapshot.status))
        return text("onlineStatus" + snapshot.status);
      if (phase() === "finished") return "";
      const pending =
        game.project &&
        snapshot.view?.state.position?.turn === human &&
        snapshot.view.state.turn === -1;
      return text(
        "onlineStatus" + (sending || pending ? "SendingMove" : lobby.message),
      );
    },
    setup(data, footerActions = []) {
      const categories = data.categories.map((category) =>
        !lobby || !category.run
          ? category
          : {
              ...category,
              run(...args) {
                close();
                category.run(...args);
              },
            },
      );
      categories.push({ id: "online", label: gomoku("online"), run: open });
      lobby?.update();
      catalog.update({
        ...data,
        categories,
        onCategoryChange: lobby
          ? (mode) => {
              close();
              const select = data.onCategoryChange ?? onCategoryChange;
              if (select) select(mode);
              else render();
            }
          : (data.onCategoryChange ?? onCategoryChange),
        ...(lobby
          ? {
              selectedCategoryId: "online",
              introduction: "",
              onReturn: null,
              sections: [
                {
                  id: "online-room",
                  kind: "settings",
                  fields: lobby.session ? [] : fields(),
                  content: lobby.panel,
                },
                ...(footerActions.length
                  ? [
                      {
                        id: "online-footer",
                        kind: "settings",
                        actions: footerActions,
                      },
                    ]
                  : []),
              ],
            }
          : {}),
      });
    },
    back() {
      restore();
      restore = displayed = null;
      lobby.entered = false;
      render();
      catalog.focusCategory("online");
    },
    canPlay,
    async submit(move) {
      if (!canPlay()) return;
      const session = lobby.session;
      if (game.continuous) {
        queued++;
        ending = ["play", "draw", "pass"].includes(move.type);
        return session.enqueue(move).finally(() => {
          queued--;
          if (!queued) {
            ending = false;
            if (session === lobby?.session && displayed)
              onMove(displayed.head, displayed.position);
          }
        });
      }
      sending = true;
      render();
      try {
        await session.submit({ type: "move", head: displayed.head, move });
      } finally {
        if (session === lobby?.session && !signal.aborted) {
          sending = false;
          if (displayed) (onSettled ?? render)();
        }
      }
    },
    stop,
    refresh,
    dispose: close,
  };
};
