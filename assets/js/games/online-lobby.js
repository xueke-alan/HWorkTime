"use strict";

WorkTimeApp.games.createOnlineLobby = function ({
  game,
  signal,
  t,
  active,
  isLobbyVisible,
  getConfig,
  phase: gamePhase,
  onLobbyChange,
  onSnapshot,
  onEnter,
  onLeave,
  roomText,
  progressText,
  joinText = (preview) => t("onlineJoinPreview", preview),
  playerText = (seat, name) =>
    t("onlinePlayerSeat", { seat: seat === 0 ? "A" : "B", name }),
}) {
  const onlineStore = WorkTimeApp.services.sharedFolderTransport.store();
  let online,
    onlineSnapshot,
    onlineSession,
    onlineDirectory,
    onlineCode,
    onlineBusy,
    probeWatch,
    probeId;
  let disposed = false;
  let releaseRoom, historyTimer;
  const phase = () => {
    const { view, local } = onlineSnapshot ?? {};
    return view?.locked === false ||
      (view && !view.actors.includes(local?.actorId))
      ? null
      : gamePhase();
  };
  const label = (key, values) =>
    WorkTimeApp.i18n.t("games.onlineLobby." + key, values);
  function waitingRoster() {
    return (
      onlineSnapshot?.room?.managedLobby &&
      onlineSnapshot.view?.locked === false
    );
  }
  function node(parent, tag, className) {
    const element = WorkTimeApp.ui.native.createElement(tag);
    if (className) element.className = className;
    parent.append(element);
    return element;
  }
  function button(parent, action) {
    const element = node(parent, "button", "game-button");
    element.type = "button";
    element.dataset.action = action;
    return element;
  }

  function onlineFolderCard(lobby, entry, own) {
    const card = node(
      lobby.folders,
      "label",
      "online-server-card sea-folder-card",
    );
    const radio = node(card, "input", "sea-folder-radio");
    radio.type = "radio";
    radio.name = game.id + "-shared-folder";
    radio.value = entry.id;
    const title = node(card, "strong", "sea-folder-title");
    const namespace = "http://www.w3.org/2000/svg";
    const icon = document.createElementNS(namespace, "svg");
    icon.setAttribute("class", "sea-folder-choice");
    icon.setAttribute("aria-hidden", "true");
    icon.setAttribute("viewBox", "0 0 24 24");
    const circle = document.createElementNS(namespace, "circle");
    circle.setAttribute("cx", "12");
    circle.setAttribute("cy", "12");
    circle.setAttribute("r", "9");
    const check = document.createElementNS(namespace, "use");
    check.setAttribute("href", "#icon-check");
    icon.append(circle, check);
    card.append(icon);
    const details = node(card, "span", "sea-folder-details");
    const host = node(details, "span");
    const address = node(details, "span");
    const badge = node(card, "span", "online-server-status");
    return {
      entry,
      own,
      radio,
      title,
      host,
      address,
      badge,
      hostName: own ? lobby.nickname : entry.nickname,
      status: "Checking",
    };
  }

  function updateOnlineFolder(card) {
    const { entry, own, status } = card;
    const settingsText = WorkTimeApp.i18n.t;
    const statusLabel = own && status === "Paused" ? "GuestsPaused" : status;
    card.address.hidden = !entry.address;
    card.radio.checked = entry === onlineDirectory;
    card.radio.disabled = !canChooseOnlineFolder(card);
    card.badge.dataset.serverStatus = status;
    for (const [element, value] of [
      [
        card.title,
        own ? t("onlineOwnDirectory", { name: entry.label }) : entry.label,
      ],
      [card.host, t("onlineTargetHost", { name: card.hostName || "—" })],
      [
        card.address,
        settingsText("settings.onlineServerTargetAddress", {
          address: entry.address || "—",
        }),
      ],
      [card.badge, settingsText("settings.onlineServerStatus" + statusLabel)],
    ]) {
      if (element.textContent !== value) element.textContent = value;
    }
  }

  function canChooseOnlineFolder({ status }) {
    return status === "Available" || status === "Permission";
  }

  function selectOnlineFolder(entry) {
    stopProbeWatch();
    onlineDirectory = entry;
    online.joinPreview = null;
    online.discovered = [];
    online.roomScan = null;
    void refreshRooms();
    probeId = null;
    online.probeMessage = "";
    online.probeInput.value = "";
    online.message = entry ? "DirectoryReady" : "ConfigureDirectory";
    void refreshOnlineResume();
    scheduleCleanup();
  }

  function stopProbeWatch() {
    if (!probeWatch) return;
    probeWatch.abort();
    probeWatch = null;
    probeId = null;
    online.probeMessage = "";
  }

  function syncOnlineFolderSelection() {
    if (onlineSession || onlineBusy) return false;
    const cards = online.folderCards;
    const current = cards.find(({ entry }) => entry === onlineDirectory);
    if (current && canChooseOnlineFolder(current)) return false;
    const next = cards.find(
      (card) => card.status === "Checking" || canChooseOnlineFolder(card),
    );
    const entry = next && canChooseOnlineFolder(next) ? next.entry : null;
    if (entry === onlineDirectory) return false;
    selectOnlineFolder(entry);
    return true;
  }

  function refreshOnlineFolders(lobby) {
    const current = () => online === lobby && !disposed && !signal.aborted;
    if (!current()) return;
    const transfer = WorkTimeApp.services.sharedFolderTransport;
    function setStatus(card, status) {
      if (card.status === status) return;
      const focused = card.radio === document.activeElement;
      card.status = status;
      if (!syncOnlineFolderSelection()) updateOnline();
      if (focused && card.radio.disabled)
        lobby.folderRow
          .querySelector(".sea-folder-radio:checked:not(:disabled)")
          ?.focus();
    }
    async function check(card) {
      const { directory } = card.entry;
      if (card.checkStarted !== undefined) {
        if (Date.now() - card.checkStarted >= 5000)
          setStatus(card, "Unavailable");
        return;
      }
      card.checkStarted = Date.now();
      const status = await transfer.serverStatus(directory);
      card.checkStarted = undefined;
      if (!current()) return;
      setStatus(card, status);
      if (
        card.own ||
        card.readingName ||
        !["Available", "Paused"].includes(status)
      )
        return;
      card.readingName = true;
      const name = await transfer.readServerNickname(directory);
      card.readingName = false;
      if (current() && name && name !== card.hostName) {
        card.hostName = name;
        updateOnlineFolder(card);
      }
    }
    if (isLobbyVisible() && active()) {
      for (const card of lobby.folderCards) void check(card);
    }
    if (isLobbyVisible() && active() && !onlineSession) void refreshRooms();
    lobby.folderTimer = setTimeout(() => refreshOnlineFolders(lobby), 5000);
  }

  function openOnline() {
    const transfer = WorkTimeApp.services.sharedFolderTransport;
    const panel = WorkTimeApp.ui.native.createElement("div");
    panel.className = "sea-online";
    const help = node(panel, "p");
    const roomPanel = node(panel, "section", "sea-room-panel");
    const folderRow = node(roomPanel, "fieldset", "sea-folder-group");
    const folderLabel = node(folderRow, "legend");
    const folders = node(folderRow, "div", "sea-folder-list");
    folders.addEventListener(
      "change",
      (event) => {
        if (onlineSession || onlineBusy || !active()) {
          updateOnline();
          return;
        }
        const card = online.folderCards.find(
          ({ radio }) => radio === event.target,
        );
        if (!card || !canChooseOnlineFolder(card)) {
          updateOnline();
          return;
        }
        selectOnlineFolder(card.entry);
      },
      { signal },
    );
    const roomSummary = node(roomPanel, "div", "sea-room-summary");
    const code = node(roomSummary, "output", "sea-room-code");
    const roomDetails = node(roomSummary, "p", "sea-room-meta");
    const roomPlayers = node(roomPanel, "div", "sea-online-players");
    const actions = node(roomPanel, "div", "sea-actions sea-lobby-actions");
    const authorize = button(actions, "online-authorize");
    const create = button(actions, "online-create");
    const sync = button(actions, "online-sync");
    const leave = button(actions, "online-leave");
    const enter = button(actions, "online-enter");
    const start = button(actions, "online-start");
    start?.classList.add("sea-room-primary");
    create.classList.add("sea-room-primary");
    enter.classList.add("sea-room-primary");
    const roomBrowser = node(roomPanel, "section", "sea-room-browser");
    const browserHeader = node(roomBrowser, "div", "sea-list-heading");
    const browserTitle = node(browserHeader, "h3");
    const refreshRoomsButton = button(browserHeader, "online-refresh-rooms");
    const roomList = node(roomBrowser, "div", "sea-room-list");
    const joinRow = node(roomPanel, "div", "sea-actions sea-room-join");
    const label = node(joinRow, "label");
    const joinLabel = node(label, "span");
    const input = node(label, "input");
    input.maxLength = 3;
    input.pattern = "[A-Za-z0-9]{3}";
    input.autocapitalize = "characters";
    input.autocomplete = "off";
    input.addEventListener(
      "input",
      () => {
        online.joinPreview = null;
        updateOnline();
      },
      { signal },
    );
    const join = button(joinRow, "online-join");
    const joinDetails = node(roomPanel, "p");

    const status = node(roomPanel, "p", "sea-notice sea-room-status");
    status.setAttribute("role", "status");
    const resumeCard = node(panel, "section", "sea-resume-card");
    const resumeTitle = node(resumeCard, "h3");
    const resumeRoom = node(resumeCard, "p", "sea-resume-room");
    const resumeOpponent = node(resumeCard, "p");
    const resumeProgress = node(resumeCard, "p");
    const resume = button(resumeCard, "online-resume");
    const diagnostics = node(panel, "details", "sea-online-diagnostics");
    const diagnosticTitle = node(diagnostics, "summary");
    const probeRow = node(diagnostics, "div", "sea-actions");
    const writeProbe = button(probeRow, "online-write-probe");
    const probeLabel = node(probeRow, "label");
    const probeText = node(probeLabel, "span");
    const probeInput = node(probeLabel, "input");
    probeInput.maxLength = 32;
    probeInput.autocomplete = "off";
    const readProbe = button(probeRow, "online-read-probe");
    const sendProbe = button(probeRow, "online-send-probe");
    const watchProbe = button(probeRow, "online-watch-probe");
    const probeCode = node(diagnostics, "output");
    const probeStatus = node(diagnostics, "p", "sea-notice");
    probeStatus.setAttribute("role", "status");
    online = {
      panel,
      get session() {
        return onlineSession;
      },
      get snapshot() {
        return onlineSnapshot;
      },
      help,
      folderRow,
      folderLabel,
      folders,
      folderCards: [],
      authorize,
      create,
      resume,
      resumeCard,
      resumeTitle,
      resumeRoom,
      resumeOpponent,
      resumeProgress,
      sync,
      leave,
      enter,
      start,
      entered: false,
      joinRow,
      joinLabel,
      input,
      join,
      joinDetails,
      diagnostics,
      diagnosticTitle,
      probeCode,
      probeStatus,
      probeMessage: "",
      probeText,
      probeInput,
      writeProbe,
      readProbe,
      sendProbe,
      watchProbe,
      code,
      roomDetails,
      roomPlayers,
      roomSummary,
      roomBrowser,
      browserTitle,
      refreshRoomsButton,
      roomList,
      discovered: [],
      status,
      message: transfer.supported() ? "ConfigureDirectory" : "Unsupported",
    };
    updateOnline();
    const lobby = online;
    scheduleHistoryCleanup();
    panel.addEventListener(
      "click",
      (event) => {
        if (
          disposed ||
          !active() ||
          (event.button !== undefined && event.button !== 0)
        )
          return;
        const button = event.target.closest("button[data-action]");
        if (button && !button.disabled)
          void onlineAction(button.dataset.action, button.dataset.value);
      },
      { signal },
    );
    Promise.resolve(WorkTimeApp.services.runtimeFolder?.ensureOnlineServer())
      .catch(() => {})
      .then(() => transfer.readLobby(game.id))
      .then((saved) => {
        if (online !== lobby) return;
        lobby.nickname = transfer.normalizeNickname(saved.nickname);
        const own = saved.directories.find(({ id }) => id === saved.ownId);
        const directories = own
          ? [own, ...saved.directories.filter(({ id }) => id !== saved.ownId)]
          : saved.directories;
        lobby.folderCards = directories.map((entry) =>
          onlineFolderCard(lobby, entry, entry === own),
        );
        onLobbyChange();
        if (lobby.folderCards.length) refreshOnlineFolders(lobby);
      })
      .catch(() => {
        if (online === lobby) {
          online.message = "Storage";
          onLobbyChange();
        }
      });
  }

  function scheduleHistoryCleanup() {
    clearTimeout(historyTimer);
    if (disposed || onlineSession) return;
    historyTimer = setTimeout(async () => {
      if (disposed || onlineSession) return;
      try {
        if (
          onlineBusy ||
          (await WorkTimeApp.services.sharedFolderTransport.cleanupLocalRooms())
        )
          scheduleHistoryCleanup();
      } catch {
        // The next lobby visit can retry if local storage is unavailable.
      }
    }, 1000);
  }

  function scheduleCleanup() {
    if (!online) return;
    clearTimeout(online.cleanupTimer);
    if (onlineSession || !onlineDirectory || disposed || signal.aborted) return;
    const lobby = online;
    const entry = onlineDirectory;
    const transport = WorkTimeApp.services.sharedFolderTransport.open(
      entry.directory,
      { guest: !!entry.address },
    );
    const current = () =>
      online === lobby &&
      onlineDirectory === entry &&
      !onlineSession &&
      !disposed &&
      !signal.aborted;
    let cleanupPending = true;
    const batch = async () => {
      if (!current()) return;
      try {
        if (!(await transport.checkPermission()) || !current()) return;
        if (entry.address && lobby.message === "Paused") {
          await transport.checkAvailable();
          if (!current()) return;
          lobby.message = "DirectoryReady";
          cleanupPending = true;
          void refreshOnlineResume();
        }
        if (cleanupPending)
          cleanupPending =
            await WorkTimeApp.services.gameOnlineSession.cleanupRooms(
              transport,
              game,
              undefined,
              () => current() && !onlineBusy,
            );
        else if (entry.address) await transport.checkAvailable();
      } catch (failure) {
        if (failure.code === "Paused" && current()) {
          lobby.message = "Paused";
          updateOnline();
        }
      }
      if ((entry.address || cleanupPending) && current())
        lobby.cleanupTimer = setTimeout(batch, 1000);
    };
    lobby.cleanupTimer = setTimeout(batch, 1000);
  }

  function checkOnlineResume(transport, roomId) {
    return WorkTimeApp.services.gameOnlineSession.checkResume({
      transport,
      roomId,
      store: onlineStore,
      game,
      includeFinished: true,
    });
  }

  async function refreshOnlineResume() {
    if (!online || onlineSession || disposed || signal.aborted) return;
    const lobby = online;
    const directory = onlineDirectory;
    const token = {};
    lobby.resumeCheck = token;
    lobby.previousMatch = null;
    updateOnline();
    if (!directory?.lastRoom) return;
    const transport = WorkTimeApp.services.sharedFolderTransport.open(
      directory.directory,
      { guest: !!directory.address },
    );
    const result = await WorkTimeApp.services.gameOnlineSession.previousMatch({
      transport,
      roomId: directory.lastRoom,
      store: onlineStore,
      game,
      includeFinished: true,
    });
    if (
      disposed ||
      signal.aborted ||
      online !== lobby ||
      onlineSession ||
      lobby.resumeCheck !== token
    )
      return;
    lobby.previousMatch = result;
    updateOnline();
  }

  async function refreshRooms() {
    if (
      !online ||
      onlineSession ||
      !onlineDirectory ||
      online.roomScan ||
      disposed ||
      signal.aborted
    )
      return;
    const lobby = online,
      entry = onlineDirectory,
      token = {};
    lobby.roomScan = token;
    const current = () =>
      online === lobby &&
      onlineDirectory === entry &&
      !onlineSession &&
      !disposed &&
      !signal.aborted &&
      lobby.roomScan === token;
    try {
      const transport = WorkTimeApp.services.sharedFolderTransport.open(
        entry.directory,
        { guest: !!entry.address },
      );
      if (!(await transport.checkPermission())) return;
      const rooms = await WorkTimeApp.services.gameOnlineSession.listRooms(
        transport,
        game,
        current,
      );
      if (current()) lobby.discovered = rooms;
    } catch {
      if (current()) lobby.discovered = [];
    } finally {
      if (current()) {
        lobby.roomScan = null;
        updateOnline();
      }
    }
  }

  function updateRoomList() {
    online.browserTitle.textContent = label("rooms");
    online.refreshRoomsButton.textContent = label("refresh");
    online.refreshRoomsButton.disabled = !!onlineBusy || !!online.roomScan;
    const rooms = online.discovered;
    const key = JSON.stringify([
      rooms,
      !!onlineBusy,
      online.nickname,
      online.joinPreview?.code,
      label("rooms"),
    ]);
    if (key === online.roomListKey) return;
    online.roomListKey = key;
    online.roomList.replaceChildren();
    if (!rooms.length) {
      node(online.roomList, "p", "sea-room-empty").textContent = label("empty");
      return;
    }
    for (const room of rooms) {
      const row = node(online.roomList, "div", "sea-list-row");
      const body = node(row, "div", "sea-list-body");
      node(body, "strong").textContent = t("onlineCode", { code: room.code });
      node(body, "span").textContent = label("roomHost", {
        host: room.host,
        count: room.count,
        total: room.total,
      });
      const join = button(row, "online-select-room");
      join.dataset.value = room.code;
      join.textContent = room.available
        ? t(
            online.joinPreview?.code === room.code
              ? "onlineConfirmJoin"
              : "onlineJoin",
          )
        : label("unavailable");
      join.disabled =
        !room.available ||
        !!onlineBusy ||
        !online.nickname ||
        room.host?.toLowerCase() === online.nickname?.toLowerCase();
    }
  }

  function updatePlayers(snapshot) {
    const names = snapshot?.view?.names ?? [];
    const actors = snapshot?.view?.actors ?? [];
    const total = snapshot?.room
      ? (game.capacity?.(snapshot.room.config) ?? 2)
      : 0;
    const canKick =
      waitingRoster() &&
      snapshot.local?.seat === 0 &&
      snapshot.status === "Connected" &&
      !onlineBusy;
    online.roomPlayers.hidden = !total;
    const key = JSON.stringify([
      names,
      actors,
      total,
      canKick,
      snapshot?.local?.actorId,
      label("players"),
    ]);
    if (key === online.playerListKey) return;
    online.playerListKey = key;
    online.roomPlayers.replaceChildren();
    if (!total) return;
    const heading = node(online.roomPlayers, "h3");
    heading.textContent = label("players", {
      count: actors.filter(Boolean).length,
      total,
    });
    for (let seat = 0; seat < total; seat++) {
      const row = node(online.roomPlayers, "div", "sea-list-row");
      const body = node(row, "div", "sea-list-body");
      node(body, "strong").textContent = actors[seat]
        ? playerText(seat, names[seat] || t("onlinePreviousUnnamed"))
        : label("emptySeat");
      if (actors[seat])
        node(body, "span").textContent =
          seat === 0 ? label("host") : label("guest");
      if (canKick && seat !== 0 && actors[seat]) {
        const kick = button(row, "online-kick");
        kick.dataset.value = actors[seat];
        kick.textContent = label("kick");
        kick.setAttribute(
          "aria-label",
          label("kickPlayer", { name: names[seat] }),
        );
      }
    }
  }

  function updateOnline() {
    const snapshot = onlineSnapshot;
    const inRoom = !!onlineSession;
    const previous = online.previousMatch;
    const serverPaused =
      (inRoom ? snapshot?.status : online.message) === "Paused";
    online.help.hidden = inRoom;
    online.help.textContent = t("onlineHelp");
    online.folderRow.hidden = !online.folderCards.length;
    online.folderLabel.textContent = t("onlineDirectory");
    online.folderRow.disabled = inRoom || !!onlineBusy;
    for (const card of online.folderCards) updateOnlineFolder(card);
    online.authorize.hidden =
      !onlineDirectory ||
      (inRoom
        ? snapshot?.status !== "Permission"
        : previous?.status !== "Permission" &&
          !online.folderCards.some(
            (card) =>
              card.entry === onlineDirectory && card.status === "Permission",
          ));
    online.create.hidden = inRoom || !onlineDirectory;
    online.resumeCard.hidden = inRoom || previous?.status !== "Ready";
    online.resume.hidden = online.resumeCard.hidden;
    if (!online.resumeCard.hidden) {
      online.resumeTitle.textContent = t("onlinePreviousMatch");
      online.resumeRoom.textContent = onlineDirectory.lastRoomCode
        ? t("onlineCode", { code: onlineDirectory.lastRoomCode })
        : t("onlinePreviousRoomId", {
            id: onlineDirectory.lastRoom.slice(0, 8).toUpperCase(),
          });
      online.resumeOpponent.textContent = t("onlinePreviousOpponent", {
        name:
          previous.opponent ??
          t(
            previous.hasOpponent
              ? "onlinePreviousUnnamed"
              : "onlinePreviousNoOpponent",
          ),
      });
      online.resumeProgress.textContent = progressText(previous);
    }
    online.sync.hidden = !inRoom;
    online.leave.hidden = !inRoom;
    online.enter.hidden = !phase() || online.entered;
    if (online.start) {
      online.start.hidden =
        !inRoom ||
        snapshot?.local?.seat !== 0 ||
        (!waitingRoster() &&
          (!game.hostStart || !!snapshot?.view?.state.frame));
      online.start.disabled = !canStart();
      online.start.textContent = waitingRoster()
        ? label("start")
        : t("onlineStartGame");
    }
    online.joinRow.hidden = online.diagnostics.hidden =
      inRoom || !onlineDirectory;
    online.roomBrowser.hidden = inRoom || !onlineDirectory;
    if (!online.roomBrowser.hidden) updateRoomList();
    online.roomSummary.hidden = !inRoom;
    if (inRoom) online.diagnostics.open = false;
    online.diagnosticTitle.textContent = t("onlineDiagnostics");
    online.joinLabel.textContent = t("onlineRoomCode") + " ";
    online.probeText.textContent = t("onlineProbeCode") + " ";
    for (const [name, key] of Object.entries({
      authorize: "Authorize",
      create: "Create",
      resume: previous?.finished ? "ViewResult" : "Resume",
      sync: "Sync",
      leave: "Leave",
      enter:
        phase() === "finished"
          ? "ViewResult"
          : online.rejoining
            ? "StartGame"
            : "EnterGame",
      join: online.joinPreview ? "ConfirmJoin" : "Join",
      writeProbe: "WriteProbe",
      readProbe: "ReadProbe",
      sendProbe: "SendProbe",
      watchProbe: probeWatch ? "CancelProbeWatch" : "WatchProbe",
    })) {
      online[name].textContent = t("online" + key);
      online[name].disabled =
        !!onlineBusy ||
        (serverPaused &&
          [
            "enter",
            "create",
            "join",
            "resume",
            "writeProbe",
            "readProbe",
            "sendProbe",
            "watchProbe",
          ].includes(name)) ||
        (!!probeWatch &&
          ["writeProbe", "readProbe", "sendProbe"].includes(name)) ||
        (name === "enter" &&
          online.rejoining &&
          !game.continuous &&
          phase() !== "finished" &&
          !snapshot?.peerActive) ||
        (!online.nickname && (name === "create" || name === "join"));
    }
    online.code.textContent = onlineCode
      ? t("onlineCode", { code: onlineCode })
      : "";
    online.code.hidden = !onlineCode;
    online.joinDetails.hidden = inRoom || !online.joinPreview;
    if (!online.joinDetails.hidden)
      online.joinDetails.textContent = joinText(online.joinPreview);
    online.probeCode.hidden = !probeId;
    online.probeCode.textContent = probeId
      ? t("onlineProbe", { code: probeId })
      : "";
    const probeStatus = online.probeMessage
      ? t("onlineStatus" + online.probeMessage)
      : "";
    if (online.probeStatus.textContent !== probeStatus)
      online.probeStatus.textContent = probeStatus;
    online.roomDetails.hidden = !snapshot?.room || !snapshot.local;
    if (!online.roomDetails.hidden)
      online.roomDetails.textContent = roomText(snapshot);
    updatePlayers(snapshot);
    let message =
      !inRoom &&
      onlineDirectory &&
      !online.nickname &&
      online.message === "DirectoryReady"
        ? "NicknameRequired"
        : online.message;
    if (!onlineDirectory && online.folderCards.length) {
      message = online.folderCards.some(({ status }) => status === "Checking")
        ? "Busy"
        : online.folderCards.every(({ status }) => status === "Paused")
          ? "Paused"
          : "IO";
    }
    if (
      online.rejoining &&
      !online.entered &&
      phase() !== "finished" &&
      (!game.hostStart || phase()) &&
      snapshot?.status === "Connected"
    )
      message = snapshot.peerActive ? "BothPresent" : "WaitingForReturn";
    const status =
      message === "Kicked"
        ? label("kicked")
        : waitingRoster() &&
            snapshot?.status === "Connected" &&
            !onlineBusy &&
            snapshot.view.actors.length ===
              (game.capacity?.(snapshot.room.config) ?? 2)
          ? label(
              snapshot.local.seat === 0 ? "waitingHostAction" : "waitingHost",
            )
          : t(
              "onlineStatus" +
                (onlineBusy && online.probeMessage !== "Busy"
                  ? "Busy"
                  : message),
              game.hostStart && message === "WaitingPlayer" && snapshot?.room
                ? {
                    count: snapshot.view?.actors.length ?? 0,
                    total: snapshot.room.config.players,
                  }
                : undefined,
            );
    if (online.status.textContent !== status)
      online.status.textContent = status;
  }

  function canStart() {
    return (
      !onlineBusy &&
      active() &&
      onlineSnapshot?.status === "Connected" &&
      onlineSnapshot.local.seat === 0 &&
      !onlineSnapshot.local.pending &&
      (waitingRoster()
        ? onlineSnapshot.view.actors.length ===
          (game.capacity?.(onlineSnapshot.room.config) ?? 2)
        : game.hostStart?.(onlineSnapshot.view)) &&
      onlineSnapshot.peerActive &&
      onlineSession.isPeerActive()
    );
  }

  function enterWhenReady() {
    if (
      online.autoEnter &&
      phase() &&
      (!online.rejoining ||
        game.continuous ||
        phase() === "finished" ||
        onlineSnapshot.peerActive)
    )
      enterOnlineGame();
  }

  function enterOnlineGame() {
    if (
      disposed ||
      (game.hostStart && online.entered) ||
      !active() ||
      !phase() ||
      onlineBusy ||
      onlineSnapshot?.status === "Paused"
    )
      return;
    if (
      online.rejoining &&
      !game.continuous &&
      phase() !== "finished" &&
      (!onlineSnapshot?.peerActive || !onlineSession.isPeerActive())
    ) {
      void onlineSession.syncNow();
      return;
    }
    online.entered = true;
    online.autoEnter = false;
    online.rejoining = false;
    onEnter(phase() === "finished");
  }

  function leaveRoom(message = "DirectoryReady") {
    if (!onlineSession) return;
    onlineSession.dispose();
    releaseRoom();
    online.autoEnter = false;
    online.entered = false;
    online.rejoining = false;
    onlineSession = onlineSnapshot = onlineCode = null;
    scheduleHistoryCleanup();
    online.message = message;
    online.joinPreview = null;
    online.roomScan = null;
    void refreshRooms();
    onLeave();
    if (!syncOnlineFolderSelection()) {
      void refreshOnlineResume();
      scheduleCleanup();
    }
    online.folderRow.querySelector(".sea-folder-radio:checked")?.focus();
  }

  async function onlineAction(action, value) {
    if (action === "online-refresh-rooms") {
      await refreshRooms();
      return;
    }
    if (action === "online-kick") {
      if (
        !waitingRoster() ||
        onlineSnapshot?.local?.seat !== 0 ||
        onlineSnapshot.status !== "Connected"
      )
        return;
      await onlineSession.submit({ type: "kick", actorId: value });
      return;
    }
    if (action === "online-select-room") {
      online.input.value = value;
      if (online.joinPreview?.code !== value) online.joinPreview = null;
      action = "online-join";
    }
    if (action === "online-start") {
      if (!canStart()) return;
      if (waitingRoster()) {
        await onlineSession.submit({ type: "lobby-start" });
        if (
          game.hostStart &&
          onlineSnapshot?.status === "Connected" &&
          game.hostStart(onlineSnapshot.view)
        )
          await onlineSession.submit({ type: "start" });
      } else await onlineSession.submit({ type: "start" });
      return;
    }
    if (action === "online-enter") {
      enterOnlineGame();
      return;
    }
    if (action === "online-leave") {
      leaveRoom();
      return;
    }
    if (onlineBusy || !onlineDirectory) return;
    if (action === "online-watch-probe" && probeWatch) {
      stopProbeWatch();
      updateOnline();
      return;
    }
    const config = getConfig();
    const lobby = online;
    const transfer = WorkTimeApp.services.sharedFolderTransport;
    const probing =
      action === "online-write-probe" ||
      action === "online-read-probe" ||
      action === "online-send-probe" ||
      action === "online-watch-probe";
    const inputProbeId = online.probeInput.value.trim().toLowerCase();
    let releaseJoiningRoom;
    onlineBusy = true;
    if (probing) online.probeMessage = "Busy";
    updateOnline();
    try {
      const transport = transfer.open(onlineDirectory.directory, {
        guest: !!onlineDirectory.address,
      });
      if (!(await transport.checkPermission(true)))
        throw transfer.error("Permission");
      if (online !== lobby) return;
      await transport.checkAvailable();
      if (online !== lobby) return;
      if (action === "online-authorize") {
        if (active()) {
          if (onlineSession) await onlineSession.start();
          else {
            online.message = "DirectoryReady";
            await refreshOnlineResume();
            void refreshRooms();
            scheduleCleanup();
          }
        }
      } else if (action === "online-sync") {
        if (active()) await onlineSession.start(true);
      } else if (action === "online-write-probe") {
        const id = transfer.newId();
        await transport.writeProbe(id);
        if (online !== lobby) return;
        probeId = id;
        online.probeMessage = "ProbeWritten";
      } else if (action === "online-read-probe") {
        if (!(await transport.readProbe(inputProbeId)))
          throw transfer.error("Damaged");
        if (online === lobby) online.probeMessage = "ProbeRead";
      } else if (action === "online-send-probe") {
        probeId = null;
        await transport.writeProbe(inputProbeId);
        if (online === lobby) online.probeMessage = "ProbeSent";
      } else if (action === "online-watch-probe") {
        probeId = null;
        const id = transfer.newId();
        const watcher = new AbortController();
        probeWatch = watcher;
        try {
          await transport.watchProbe(
            id,
            (result) => {
              if (probeWatch !== watcher) return;
              probeWatch = null;
              online.probeMessage = result;
              updateOnline();
            },
            watcher.signal,
          );
        } catch (failure) {
          if (probeWatch === watcher) stopProbeWatch();
          throw failure;
        }
        if (probeWatch === watcher) {
          probeId = id;
          online.probeMessage = "ProbeWatching";
        }
      } else {
        const sessions = WorkTimeApp.services.gameOnlineSession;
        const mode = action.slice("online-".length);
        if (mode !== "resume" && !online.nickname)
          throw transfer.error("NicknameRequired");
        let roomId = onlineDirectory.lastRoom;
        let code = onlineDirectory.lastRoomCode;
        if (mode === "resume") {
          const eligibility = await checkOnlineResume(transport, roomId);
          if (online !== lobby) return;
          if (eligibility !== "Ready") {
            lobby.previousMatch = { status: eligibility };
            throw transfer.error(
              ["Permission", "Paused"].includes(eligibility)
                ? eligibility
                : "Resume" + eligibility,
            );
          }
        } else if (mode === "create") {
          roomId = transfer.newId();
          code = await transport.reserveRoomCode(roomId);
        } else if (mode === "join") {
          code = online.input.value.trim().toUpperCase();
          roomId = await transport.resolveRoomCode(code);
          const remote = await transport.readRoom(roomId);
          if (online !== lobby) return;
          if (remote?.game && remote.game !== game.id) {
            online.joinPreview = null;
            throw transfer.error("WrongGame");
          }
          sessions.validateRoom(roomId, remote, game);
          sessions.checkJoinNickname(remote, online.nickname);
          const preview = {
            code,
            roomId,
            host: remote.hostName ?? t("onlinePreviousUnnamed"),
            config: remote.config,
          };
          if (
            !online.joinPreview ||
            online.joinPreview.code !== code ||
            online.joinPreview.roomId !== roomId ||
            online.joinPreview.host !== preview.host ||
            JSON.stringify(online.joinPreview.config) !==
              JSON.stringify(preview.config)
          ) {
            if (online.joinPreview) online.message = "RoomCodeChanged";
            online.joinPreview = preview;
            return;
          }
        }
        if (!transfer.id(roomId)) throw transfer.error("RoomCode");
        if (online !== lobby) return;
        releaseJoiningRoom = await transfer.enterRoom(
          onlineDirectory.id,
          roomId,
          code,
          game.id,
        );
        if (online !== lobby) return;
        onlineDirectory.lastRoom = roomId;
        onlineDirectory.lastRoomCode = onlineCode = code;
        online.joinPreview = null;
        stopProbeWatch();
        online.rejoining = mode === "resume";
        online.autoEnter = !!game.hostStart;
        online.roomScan = null;
        onlineSession = sessions.open({
          transport,
          store: onlineStore,
          game,
          roomId,
          roomCode: code,
          mode,
          managedLobby: true,
          config,
          nickname: online.nickname,
          onChange(snapshot) {
            if (online !== lobby) return;
            onlineSnapshot = snapshot;
            online.message = snapshot.status;
            if (snapshot.status === "Kicked") {
              leaveRoom("Kicked");
              return;
            }
            onSnapshot(snapshot);
            if (online === lobby) {
              updateOnline();
              enterWhenReady();
            }
          },
        });
        releaseRoom = releaseJoiningRoom;
        releaseJoiningRoom = null;
        if (isLobbyVisible()) onLobbyChange();
        if (active()) await onlineSession.start();
      }
    } catch (failure) {
      if (online !== lobby) return;
      const message =
        failure.code && typeof failure.code === "string"
          ? failure.code
          : failure.name === "NotAllowedError" ||
              failure.name === "SecurityError"
            ? "Permission"
            : failure.name === "NotFoundError"
              ? "RoomMissing"
              : "IO";
      if (probing)
        online.probeMessage =
          message === "RoomMissing" ? "ProbeMissing" : message;
      else online.message = message;
      if (message === "Paused") online.message = message;
    } finally {
      releaseJoiningRoom?.();
      if (online === lobby) {
        onlineBusy = false;
        if (!syncOnlineFolderSelection()) updateOnline();
        enterWhenReady();
        if (
          (action === "online-resume" || action === "online-join") &&
          phase() === "finished" &&
          onlineSnapshot?.status === "Connected"
        )
          enterOnlineGame();
      }
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    stopProbeWatch();
    onlineSession?.dispose();
    releaseRoom?.();
    clearTimeout(historyTimer);
    clearTimeout(online.cleanupTimer);
    clearTimeout(online.folderTimer);
    online.panel.remove();
    online = null;
    signal.removeEventListener("abort", dispose);
  }
  openOnline();
  signal.addEventListener("abort", dispose, { once: true });
  return Object.assign(online, {
    update() {
      if (!disposed) updateOnline();
    },
    enterGame: enterOnlineGame,
    async refresh() {
      if (disposed || !active()) return;
      if (onlineSession) await onlineSession.start();
      else await Promise.all([refreshOnlineResume(), refreshRooms()]);
    },
    stop() {
      stopProbeWatch();
      onlineSession?.stop();
    },
    dispose,
  });
};
