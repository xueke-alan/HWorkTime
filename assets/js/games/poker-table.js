"use strict";
WorkTimeApp.games.createPokerTable = function (mode, { container, signal }) {
  const G = WorkTimeApp.games,
    R = G.pokerRules,
    ai = G.pokerAi,
    fast = mode === "paodekuai";
  const archive = WorkTimeApp.services.gameArchive,
    storage = archive.session(),
    key = archive.keys["game-" + mode];
  const t = (key, params) => WorkTimeApp.i18n.t("games.poker." + key, params);
  const uno = (key, params) => WorkTimeApp.i18n.t("games.uno." + key, params);
  const modeName = (choice) =>
    choice === "ranked" ? uno("rankedMode") : t("casualMode");
  const seed = () => crypto.getRandomValues(new Uint32Array(1))[0];
  let save,
    state,
    selection = "normal",
    showSetupRules = false,
    confirmation = null,
    started = false,
    suspended = false,
    overlay = false,
    disposed = false,
    busy = false;
  let worker,
    timer,
    timeout,
    epoch = 0,
    warning = "",
    notice = "",
    fallback = false;
  const selected = new Set();
  let motion = null;
  try {
    const stored = JSON.parse(storage.getItem(key));
    state = R.restore(mode, stored);
    if (state) {
      save = {
        matchMode: "normal",
        openingRating: 0,
        rating: 0,
        status: state.phase === "end" ? "finished" : "playing",
        ...stored,
      };
      selection = save.matchMode;
    }
  } catch {
    state = null;
  }
  function persist(next = save) {
    try {
      storage.setItem(key, JSON.stringify(next));
      warning = "";
      return true;
    } catch {
      warning = "saveFailed";
      return false;
    }
  }
  function node(parent, tag, cls = "", text = "") {
    const n = document.createElement(tag);
    n.className = cls;
    n.textContent = text;
    parent.append(n);
    return n;
  }
  function button(parent, text, fn, disabled = false, tone = "secondary") {
    const b = node(parent, "button", "game-button", text);
    b.dataset.tone = tone;
    b.type = "button";
    b.disabled = disabled;
    b.onclick = fn;
    return b;
  }
  const root = node(container, "section", "game-session poker-game");
  const toolbar = node(root, "div", "poker-toolbar");
  const table = node(root, "div", "poker-table");
  const modeReturn = button(toolbar, "", () => {
    if (save.status === "playing") ask("leave");
    else showSetup();
  });
  const restart = button(toolbar, "", () => {
    if (save.matchMode === "ranked") ask("replace");
    else prompt.open(restart);
  });
  const leavePanel = node(root, "section", "poker-leave-panel");
  leavePanel.setAttribute("role", "dialog");
  leavePanel.setAttribute("aria-modal", "true");
  leavePanel.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        cancelLeave();
      } else if (e.key === "Tab") {
        const buttons = leavePanel.querySelectorAll("button");
        const first = buttons[0],
          last = buttons[buttons.length - 1];
        if (document.activeElement === (e.shiftKey ? first : last)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        }
      }
    },
    { signal },
  );
  const header = node(table, "div", "poker-header"),
    center = node(table, "div", "poker-center"),
    seats = node(table, "div", "poker-seats"),
    commands = node(table, "div", "poker-commands"),
    handArea = node(table, "div", "poker-hand-area"),
    hand = node(handArea, "div", "poker-hand"),
    cards = node(hand, "div", "poker-cards"),
    scroll = node(handArea, "input", "poker-scroll");
  const handGutter = 5;
  let panelHeight = 0;
  cards.style.setProperty("--hand-gutter", handGutter + "px");
  scroll.type = "range";
  scroll.min = "0";
  scroll.step = "1";
  scroll.oninput = () => {
    hand.scrollLeft = Number(scroll.value);
  };
  hand.addEventListener(
    "scroll",
    () => {
      scroll.value = String(hand.scrollLeft);
    },
    { signal },
  );
  const status = node(commands, "strong", "poker-turn");
  status.setAttribute("role", "status");
  const actions = node(commands, "div", "poker-actions"),
    message = node(commands, "div", "poker-message");
  let playButton;
  message.setAttribute("role", "status");
  const animals = [
    ["🐼", "panda"],
    ["🦊", "fox"],
    ["🐰", "rabbit"],
    ["🐯", "tiger"],
    ["🐨", "koala"],
    ["🐧", "penguin"],
    ["🦦", "otter"],
    ["🦉", "owl"],
  ];
  let seatAnimals;
  const player = (i) => (i === 0 ? t("you") : t(seatAnimals[i][1]));
  const points = (n) => (n > 0 ? "+" : "") + n;
  function stop() {
    epoch++;
    clearMotion();
    clearTimeout(timer);
    clearTimeout(timeout);
    worker?.terminate();
    worker = null;
    busy = false;
  }
  function active() {
    return (
      started &&
      !motion &&
      !confirmation &&
      !suspended &&
      !overlay &&
      !disposed &&
      !signal.aborted &&
      !document.hidden
    );
  }
  function start(fresh, previous = save) {
    stop();
    const newDeal = fresh || !previous;
    if (newDeal) {
      const next = R.create(mode, seed());
      const rating = previous?.rating ?? 0;
      const nextSave = {
        version: 1,
        seed: next.seed,
        actions: [],
        history: previous?.history || [],
        rating,
        openingRating: rating,
        matchMode: selection,
        status: "playing",
      };
      const written = persist(nextSave);
      if (!written && (previous !== save || selection === "ranked")) {
        render();
        return;
      }
      state = next;
      save = nextSave;
    } else {
      selection = save.matchMode;
    }
    seatAnimals = R.shuffle(
      [...animals],
      R.random((save.seatSeed ?? save.seed) ^ 0xa53c98ef),
    ).slice(0, 3);
    confirmation = null;
    selected.clear();
    notice = "";
    fallback = false;
    started = true;
    present(newDeal ? "deal" : null);
  }
  function showSetup() {
    stop();
    confirmation = null;
    showSetupRules = false;
    started = false;
    selected.clear();
    notice = "";
    fallback = false;
    render();
    center.querySelector(".poker-mode-option")?.focus();
  }
  function ask(intent) {
    stop();
    confirmation = intent;
    render();
    leavePanel.querySelector("button")?.focus();
  }
  function cancelLeave() {
    const trigger =
      started && confirmation === "replace" ? restart : modeReturn;
    confirmation = null;
    render();
    schedule();
    (started ? trigger : center.querySelector(".poker-start"))?.focus();
  }
  function finishOrReplace() {
    if (!confirmation || save.status !== "playing") return;
    const next = R.recordResult(state, save, true, Date.now());
    if (confirmation === "replace") return start(true, next);
    if (persist(next)) {
      save = next;
      showSetup();
    } else render();
  }
  function apply(action) {
    if (!active()) return;
    const seat = state.turn,
      before = state.phase;
    if (!R.apply(state, action)) {
      notice =
        fast && !state.plays.length && !selected.has(0)
          ? "first3"
          : fast &&
              state.hands[R.next(state.turn)].length === 1 &&
              selected.size === 1 &&
              R.rank(action[0]) <
                Math.max(...state.hands[state.turn].map(R.rank))
            ? "highSingle"
            : "invalid";
      render();
      return;
    }
    const redealt = state.seed !== save.seed;
    if (redealt) {
      save.seatSeed ??= save.seed;
      save.seed = state.seed;
      save.actions = [];
      notice = "redeal";
    } else {
      save.actions.push(action);
      notice = "";
    }
    if (state.phase === "end") {
      save = R.recordResult(state, save, false, Date.now());
    }
    selected.clear();
    persist();
    if (redealt) present("deal");
    else if (before === "bid" && state.phase === "play")
      present("kitty", state.landlord);
    else
      present(
        Array.isArray(action) && action.length ? "play" : null,
        seat,
        action,
      );
  }
  async function decide() {
    if (!active() || busy || state.phase !== "play" || state.turn === 0) return;
    const obs = R.observe(state),
      moves = R.generate(obs),
      token = ++epoch;
    const openingRating =
      save.matchMode === "ranked" ? save.openingRating : undefined;
    const valid = () => epoch === token && active();
    function finish(cards, degraded = false) {
      if (!valid()) return;
      epoch++;
      clearTimeout(timeout);
      busy = false;
      fallback = degraded;
      const legal =
        Array.isArray(cards) &&
        moves.find((m) => R.ranksKey(m.cards) === R.ranksKey(cards));
      const chosen = legal || ai.ordered(obs, moves)[0];
      apply(chosen.cards);
    }
    const fallbackMove = (reason, detail) => {
      if (!valid()) return;
      if (detail) console.warn("Poker opponent:", detail);
      worker?.terminate();
      worker = null;
      const choice = fast
        ? ai.search(
            obs,
            moves,
            seed(),
            openingRating === undefined
              ? 70
              : ai.strength(openingRating).budget,
          )
        : ai.ordered(obs, moves)[0];
      finish(choice.cards, !fast && reason);
    };
    if (moves.length === 1) {
      finish(moves[0].cards);
      return;
    }
    busy = true;
    fallback = false;
    render();
    try {
      // First use includes the Wasm runtime and the current seat's ONNX weights.
      timeout = setTimeout(
        () => fallbackMove(fast ? "inferenceTimeout" : "loadTimeout"),
        fast ? 12000 : 90000,
      );
      const base = new URL(
        "assets/vendor/douzero/worker.mjs",
        document.baseURI,
      );
      if (!worker && base.protocol === "file:") {
        const scripts = ["file-worker.js"];
        if (!fast) scripts.push("file-models.js");
        await Promise.all(
          scripts.map((file) =>
            WorkTimeApp.services.assets.script("assets/vendor/douzero/" + file),
          ),
        );
        if (!valid()) return;
        const url = URL.createObjectURL(
          new Blob([G.pokerFileWorker], { type: "text/javascript" }),
        );
        try {
          worker = new Worker(url, { type: "module" });
        } finally {
          URL.revokeObjectURL(url);
        }
        if (!fast) worker.postMessage({ localModels: G.pokerFileModels });
      }
      worker ??= new Worker(base, { type: "module" });
      worker.onmessage = ({ data }) => {
        if (!valid()) return;
        if (data.ready) {
          clearTimeout(timeout);
          timeout = setTimeout(() => fallbackMove("inferenceTimeout"), 12000);
        } else if (data.fallback || data.error) {
          fallbackMove(data.reason || "modelLoad", data.detail || data.error);
        } else finish(data.cards);
      };
      worker.onerror = (e) => fallbackMove("workerFailed", e?.message);
      const versions = Object.fromEntries(
        ["rules", "ai"].map((part) => [
          part,
          WorkTimeApp.data.assetVersions?.[
            "assets/js/games/poker-" + part + ".js"
          ],
        ]),
      );
      worker.postMessage({
        observation: obs,
        reportReady: true,
        seed: seed(),
        versions,
        openingRating,
      });
    } catch (error) {
      fallbackMove("workerFailed", error.message);
    }
  }
  function schedule() {
    clearTimeout(timer);
    if (!active() || state.phase === "end" || state.turn === 0) return;
    timer = setTimeout(() => {
      if (!active()) return;
      if (state.phase === "bid") apply(ai.bid(R.observe(state)));
      else decide();
    }, 420);
  }
  const prompt = G.createRestartPrompt({
    host: root,
    signal,
    onOpen() {
      overlay = true;
      stop();
    },
    onCancel() {
      overlay = false;
      render();
      schedule();
    },
    onConfirm() {
      overlay = false;
      start(true);
    },
  });
  const faces = [
    "3",
    "4",
    "5",
    "6",
    "7",
    "8",
    "9",
    "10",
    "J",
    "Q",
    "K",
    "A",
    "2",
  ];
  function card(parent, id, interactive = false) {
    const r = R.rank(id),
      suit = r >= 13 ? "" : ["♠", "♥", "♣", "♦"][id % 4];
    const face = r >= 13 ? t(r === 13 ? "little" : "big") : faces[r];
    const red = r === 14 || (r < 13 && id % 2 === 1);
    const n = node(
      parent,
      interactive ? "button" : "span",
      "poker-card" + (red ? " red" : "") + (r >= 13 ? " poker-joker" : ""),
    );
    G.renderPlayingCard(n, r >= 13 ? "JOCKER" : face, suit, interactive);
    if (r >= 13) {
      if (!interactive) {
        n.setAttribute("role", "img");
        n.setAttribute("aria-label", face);
      }
      const pip = interactive
        ? n.querySelector(".poker-pip")
        : node(n, "span", "poker-pip");
      pip.append(G.createIcon("joker"));
      pip.setAttribute("aria-hidden", "true");
    }
    if (interactive) {
      n.type = "button";
      n.dataset.card = String(id);
      n.disabled =
        !active() || state.turn !== 0 || state.phase !== "play" || busy;
      n.setAttribute("aria-label", suit ? face + " " + suit : face);
      n.setAttribute("aria-pressed", String(selected.has(id)));
    }
    return n;
  }
  let drag = null;
  function setCard(n, on) {
    const id = Number(n.dataset.card);
    if (on) selected.add(id);
    else selected.delete(id);
    n.setAttribute("aria-pressed", String(on));
    if (playButton) playButton.disabled = selected.size === 0;
  }
  hand.addEventListener(
    "pointerdown",
    (e) => {
      const n = e.target.closest("[data-card]");
      if (!n || n.disabled || !e.isPrimary || e.button !== 0) return;
      drag = { id: e.pointerId, on: !selected.has(Number(n.dataset.card)) };
      hand.setPointerCapture(e.pointerId);
      setCard(n, drag.on);
    },
    { signal },
  );
  hand.addEventListener(
    "pointermove",
    (e) => {
      if (drag?.id !== e.pointerId) return;
      const n = document
        .elementFromPoint(e.clientX, e.clientY)
        ?.closest("[data-card]");
      if (n && hand.contains(n) && !n.disabled) setCard(n, drag.on);
    },
    { signal },
  );
  hand.addEventListener(
    "lostpointercapture",
    () => {
      drag = null;
    },
    { signal },
  );
  hand.addEventListener(
    "click",
    (e) => {
      const n = e.target.closest("[data-card]");
      if (n && !n.disabled && e.detail === 0)
        setCard(n, !selected.has(Number(n.dataset.card)));
    },
    { signal },
  );
  function resizeHand() {
    const width = hand.clientWidth - 2 * handGutter,
      count = cards.children.length;
    if (width <= 0 || !count) {
      scroll.hidden = true;
      hand.dataset.scrollable = "false";
      return;
    }
    const heightLimit = panelHeight ? Math.max(56, panelHeight * 0.18) : 90;
    const cardWidth = Math.round(
      Math.min(90, heightLimit, Math.max(56, width * 0.105)),
    );
    const minStep = Math.max(24, Math.ceil(cardWidth * 0.31));
    const step = Math.max(
      minStep,
      Math.min(
        Math.round(cardWidth * 0.43),
        Math.floor((width - cardWidth) / Math.max(1, count - 1)),
      ),
    );
    cards.style.setProperty("--card-width", cardWidth + "px");
    cards.style.setProperty("--card-step", step + "px");
    const overflow = Math.max(0, cardWidth + step * (count - 1) - width);
    scroll.hidden = !overflow;
    hand.dataset.scrollable = String(overflow > 0);
    scroll.disabled = hand.dataset.dealing === "true";
    scroll.max = String(overflow);
    scroll.value = String(Math.min(hand.scrollLeft, overflow));
  }
  let handLocale;
  function renderHand() {
    const ids = [...state.hands[0]].reverse();
    if (handLocale !== WorkTimeApp.i18n.locale) {
      handLocale = WorkTimeApp.i18n.locale;
      cards.replaceChildren();
    }
    // Remaining cards keep their focus, paint order and hitboxes across a play.
    const kept = new Map();
    for (const n of Array.from(cards.children)) {
      const id = Number(n.dataset.card);
      if (ids.includes(id)) kept.set(id, n);
      else n.remove();
    }
    ids.forEach((id, index) => {
      const n = kept.get(id) || card(cards, id, true);
      if (cards.children[index] !== n)
        cards.insertBefore(n, cards.children[index]);
    });
    for (const n of cards.children) {
      n.disabled =
        !active() || state.turn !== 0 || state.phase !== "play" || busy;
      n.setAttribute(
        "aria-pressed",
        String(selected.has(Number(n.dataset.card))),
      );
    }
    resizeHand();
  }
  function renderSeat(seat) {
    const box = node(seats, "div", "poker-seat");
    box.dataset.seat = String(seat);
    if (
      motion
        ? motion.seat === seat
        : state.phase !== "end" && state.turn === seat
    )
      box.setAttribute("aria-current", "true");
    const avatar = node(box, "span", "poker-avatar", seatAnimals[seat][0]);
    avatar.setAttribute("aria-hidden", "true");
    if (seat) {
      const count = state.hands[seat].length;
      const badge = node(box, "span", "poker-back poker-count", String(count));
      badge.setAttribute("aria-label", t("remaining", { n: count }));
    }
    node(box, "strong", "poker-name", player(seat));
    if (!fast && state.phase !== "bid")
      node(
        box,
        "small",
        "poker-role",
        t(state.landlord === seat ? "landlord" : "farmer"),
      );
  }
  function renderTrick() {
    // Two consecutive passes end a trick. Only the latest action at each
    // seat in the current trick belongs on the felt.
    const displayed = new Set();
    for (let i = state.plays.length - 1; i >= 0 && displayed.size < 3; i--) {
      const play = state.plays[i];
      if (!play.cards.length && i > 0 && !state.plays[i - 1].cards.length)
        break;
      if (displayed.has(play.seat)) continue;
      displayed.add(play.seat);
      const row = node(center, "div", "poker-play");
      row.dataset.seat = String(play.seat);
      row.setAttribute("aria-label", player(play.seat));
      if (!play.cards.length) node(row, "strong", "", t("pass"));
      else
        for (const id of [...play.cards].sort((a, b) => b - a)) {
          card(row, id).dataset.card = String(id);
        }
    }
  }
  function clearMotion() {
    if (!motion) return;
    const current = motion;
    motion = null;
    hand.dataset.dealing = "false";
    scroll.disabled = false;
    current.tracks.forEach((track) => track.cancel());
    current.overlays.forEach((el) => el.remove());
    current.hidden.forEach((el) => {
      el.style.visibility = "";
    });
    current.layer?.remove();
  }

  // Read the outgoing faces before render removes the played cards and reflows the hand.
  function capturePlay(seat, ids) {
    const origins = new Map();
    if (seat === 0) {
      for (const button of cards.children) {
        const id = Number(button.dataset.card);
        if (!ids.includes(id)) continue;
        const face = button.querySelector(".poker-card-face");
        origins.set(id, { rect: face.getBoundingClientRect(), face });
      }
    } else {
      const rect = seats.children[seat]
        .querySelector(".poker-count")
        .getBoundingClientRect();
      for (const id of ids) origins.set(id, { rect });
    }
    return origins;
  }
  function present(kind, seat, ids) {
    if (!kind) {
      render();
      schedule();
      return;
    }
    const origins = kind === "play" ? capturePlay(seat, ids) : null;
    const current = {
      kind,
      seat,
      tracks: [],
      hidden: [],
      overlays: [],
      layer: null,
    };
    motion = current;
    hand.dataset.dealing = String(kind === "deal" || kind === "kitty");
    render();
    function finish() {
      if (motion !== current) return;
      clearMotion();
      render();
      schedule();
    }
    const bounds = table.getBoundingClientRect();
    if (!bounds.width || !bounds.height) {
      finish();
      return;
    }
    const scaleX = table.offsetWidth / bounds.width,
      scaleY = table.offsetHeight / bounds.height;
    const timing = document.timeline?.currentTime;
    const localBox = (r) => ({
      x: (r.left + r.width / 2 - bounds.left) * scaleX,
      y: (r.top + r.height / 2 - bounds.top) * scaleY,
      width: r.width * scaleX,
      height: r.height * scaleY,
    });
    const box = (el) => localBox(el.getBoundingClientRect());
    function animate(el, frames, duration, delay = 0) {
      const track = WorkTimeApp.ui.animationCompat.animateHeld(
        el,
        frames,
        {
          duration,
          delay,
          easing: "cubic-bezier(.22,.68,.25,1)",
          fill: "both",
        },
        timing,
      );
      current.tracks.push(track);
      return track.finished;
    }
    if (kind === "play") {
      const row = center.querySelector('.poker-play[data-seat="' + seat + '"]');
      row.dataset.flying = "true";
      const targets = Array.from(row.children, (el) => ({
        el,
        end: box(el),
        source: origins.get(Number(el.dataset.card)),
      }));
      for (const { el, end, source } of targets) {
        if (
          !source?.rect.width ||
          !source.rect.height ||
          !end.width ||
          !end.height
        )
          continue;
        const origin = localBox(source.rect);
        const surface =
          source.face || node(el, "span", "poker-back poker-deal-back");
        if (source.face) el.append(source.face);
        surface.setAttribute("aria-hidden", "true");
        current.overlays.push(surface);
        const duration = 340;
        animate(
          surface,
          [{ opacity: 1 }, { opacity: 1, offset: 0.25 }, { opacity: 0 }],
          duration,
        );
        animate(
          el,
          [
            {
              transform: `translate(${origin.x - end.x}px,${origin.y - end.y}px) scale(${origin.width / end.width},${origin.height / end.height})`,
            },
            { transform: "translate(0px,0px) scale(1,1)" },
          ],
          duration,
        );
      }
    } else {
      const layer = (current.layer = node(table, "div", "poker-flight-layer"));
      layer.setAttribute("aria-hidden", "true");
      const kitty = kind === "kitty";
      const sources = kitty
        ? Array.from(header.querySelector(".poker-bottom").children, (el) => ({
            ...box(el),
            width: el.offsetWidth,
            height: el.offsetHeight,
          }))
        : [box(node(layer, "span", "poker-back poker-deck"))];
      const badges = Array.from(seats.children, (box) =>
        box.querySelector(".poker-count"),
      );
      const badgePositions = badges.map((b) => b && box(b));
      const cardNodes = Array.from(cards.children);
      const handPositions = cardNodes.map((n) =>
        box(n.querySelector(".poker-card-face")),
      );
      const viewport = box(hand);
      if (
        [...sources, ...handPositions, ...badgePositions.slice(1)].some(
          (rect) => !rect?.width || !rect.height,
        )
      ) {
        finish();
        return;
      }
      const count = kitty ? 3 : state.hands[0].length;
      const flights = [];
      for (let i = 0; i < count; i++) {
        for (const recipient of kitty ? [seat] : [0, 1, 2]) {
          const id = kitty ? state.bottom[i] : null;
          const index =
            kitty && recipient === 0
              ? cardNodes.findIndex((el) => Number(el.dataset.card) === id)
              : i;
          const end =
            recipient === 0 ? handPositions[index] : badgePositions[recipient];
          const source = sources[kitty ? i : 0];
          const inHand = recipient === 0 && hand.dataset.scrollable !== "true";
          let el, back;
          if (inHand) {
            el = cardNodes[index].querySelector(".poker-card-face");
          } else if (recipient === 0) {
            const target = cardNodes[index];
            el = node(layer, "div", target.className + " poker-flight-hand");
            el.append(target.querySelector(".poker-card-face").cloneNode(true));
            el.style.fontSize = end.width * 0.265 + "px";
          } else {
            el = kitty ? card(layer, id) : node(layer, "span", "poker-back");
          }
          if (!recipient && !kitty) {
            back = node(el, "span", "poker-back poker-deal-back");
            current.overlays.push(back);
          }
          if (!inHand) {
            el.classList.add("poker-flight");
            el.style.width = end.width + "px";
            el.style.height = end.height + "px";
            el.style.left = end.x + "px";
            el.style.top = end.y + "px";
          }
          if (!recipient && !inHand) {
            cardNodes[index].style.visibility = "hidden";
            current.hidden.push(cardNodes[index]);
          } else if (recipient)
            badges[recipient].textContent = String(
              state.hands[recipient].length - count,
            );
          flights.push({ el, back, inHand, source, end, recipient, index, i });
        }
      }
      for (const {
        el,
        back,
        inHand,
        source,
        end,
        recipient,
        index,
        i,
      } of flights) {
        const dx = source.x - end.x,
          dy = source.y - end.y;
        const delay = kitty ? 190 : i * 38;
        const duration = kitty ? 340 : 300;
        // The moving face already has its final dimensions. FLIP from the deck
        // (or bottom card) into its actual slot, including non-square scaling.
        const anchor = inHand ? "" : "translate(-50%,-50%) ";
        const from = `${anchor}translate(${dx}px,${dy}px) scale(${source.width / end.width},${source.height / end.height})`;
        const landing = {
          opacity: 1,
          transform: anchor + "translate(0px,0px) scale(1,1)",
        };
        if (!recipient && hand.dataset.scrollable === "true") {
          const left = Math.max(
            0,
            viewport.x - viewport.width / 2 - (end.x - end.width / 2),
          );
          const right = Math.max(
            0,
            end.x + end.width / 2 - (viewport.x + viewport.width / 2),
          );
          if (left || right)
            landing.clipPath = `inset(-4px ${right || -4}px -4px ${left || -4}px)`;
        }
        if (back)
          animate(
            back,
            [{ opacity: 1 }, { opacity: 1, offset: 0.52 }, { opacity: 0 }],
            duration,
            delay,
          );
        animate(
          el,
          [
            {
              opacity: 0,
              transform: from,
              ...(landing.clipPath && { clipPath: "inset(-4px)" }),
            },
            { opacity: 1, offset: 0.14 },
            landing,
          ],
          duration,
          delay,
        ).then(() => {
          if (motion !== current) return;
          back?.remove();
          if (!inHand) el.remove();
          if (!recipient && !inHand) cardNodes[index].style.visibility = "";
          else if (recipient)
            badges[recipient].textContent = String(
              Number(badges[recipient].textContent) + 1,
            );
        });
      }
    }
    Promise.all(current.tracks.map((track) => track.finished)).then(finish);
  }
  function renderRecords(list) {
    for (const [date, score, matchMode, before, after] of save?.history || []) {
      const values = [
        new Date(date).toLocaleDateString(WorkTimeApp.i18n.locale),
        modeName(matchMode),
        score === null ? t("endedEarly") : points(score),
      ];
      if (matchMode === "ranked")
        values.push(
          t("ratingResult", { delta: points(after - before), total: after }),
        );
      node(list, "li", "", values.join(" · "));
    }
  }
  function renderSetup() {
    const intro = node(center, "section", "poker-intro");
    node(intro, "h2", "", t(mode + ".name"));
    node(intro, "p", "", t(mode + ".description"));
    const choices = node(intro, "div", "poker-mode-options");
    choices.setAttribute("role", "group");
    choices.setAttribute("aria-label", t("modes"));
    for (const choice of ["normal", "ranked"]) {
      const label = modeName(choice);
      const option = button(
        choices,
        label,
        () => {
          selection = choice;
          render();
          center.querySelector('[aria-pressed="true"]')?.focus();
        },
        false,
        choice === selection ? "primary" : "quiet",
      );
      option.classList.add("poker-mode-option");
      option.setAttribute("aria-pressed", String(choice === selection));
    }
    const controls = node(intro, "div", "poker-setup-actions");
    const unfinished = save?.status === "playing";
    const startButton = button(
      controls,
      t("start"),
      () => (unfinished ? ask("replace") : start(true)),
      false,
      "primary",
    );
    startButton.classList.add("poker-start");
    if (unfinished) {
      const resume = button(controls, t("resume"), () => start(false));
      node(resume, "small", "poker-resume-mode", modeName(save.matchMode));
    }
    const info = node(center, "aside", "poker-setup-info");
    info.id = mode + "-setup-info";
    info.tabIndex = 0;
    const switchView = button(
      intro,
      uno(showSetupRules ? "backToRecords" : "viewRules"),
      () => {
        showSetupRules = !showSetupRules;
        render();
        center.querySelector(".poker-setup-info")?.focus();
      },
      false,
      "quiet",
    );
    switchView.setAttribute("aria-controls", info.id);
    const heading = node(
      info,
      "h3",
      "",
      showSetupRules
        ? uno("rules")
        : t("history") + " (" + (save?.history.length || 0) + ")",
    );
    heading.id = info.id + "-title";
    info.setAttribute("aria-labelledby", heading.id);
    if (showSetupRules) {
      node(info, "p", "", t(mode + "Rules"));
      if (selection === "ranked") node(info, "p", "", t(mode + "Rating"));
      return;
    }
    if (selection === "ranked") {
      const rating = save?.rating ?? 0;
      const tier = G.unoRanking.tier(rating);
      const rank = node(info, "section", "poker-rank");
      rank.dataset.tier = tier.name;
      const badge = node(rank, "span", "poker-rank-badge", "♦");
      badge.setAttribute("aria-hidden", "true");
      node(rank, "strong", "", uno(tier.name) + " " + tier.division);
      node(rank, "span", "", uno("points", { n: rating }));
      const label =
        rating === 1500
          ? uno("rankFull")
          : t("nextRank", { n: 100 - tier.progress });
      const bar = node(rank, "progress");
      bar.max = 100;
      bar.value = tier.progress;
      bar.setAttribute("aria-label", label);
      node(rank, "small", "", label);
    }
    if (save?.history.length) renderRecords(node(info, "ol"));
    else node(info, "p", "", uno("noRecords"));
  }
  function renderLeave() {
    leavePanel.hidden = !confirmation;
    toolbar.inert = table.inert = !!confirmation;
    leavePanel.replaceChildren();
    if (!confirmation) return;
    const box = node(leavePanel, "div", "poker-leave-box");
    const title = t(
      confirmation === "replace" ? "replaceMatch" : "returnModes",
    );
    leavePanel.setAttribute("aria-label", title);
    node(box, "h3", "", title);
    if (save.matchMode === "ranked")
      node(box, "p", "", t("forfeitCost", { n: Math.min(15, save.rating) }));
    if (warning) node(box, "p", "", t(warning)).setAttribute("role", "status");
    const controls = node(box, "div", "poker-setup-actions");
    button(
      controls,
      confirmation === "replace" ? uno("cancel") : t("resume"),
      cancelLeave,
    );
    if (confirmation === "leave")
      button(
        controls,
        t("saveLeave"),
        () => {
          if (persist(save)) showSetup();
          else render();
        },
        false,
        "primary",
      );
    button(
      controls,
      t(confirmation === "replace" ? "replaceConfirm" : "endMatch"),
      finishOrReplace,
    );
  }
  function render() {
    drag = null;
    const playing = started && state,
      done = playing && state.phase === "end" && !motion;
    const reveal =
      playing && state.phase === "play" && table.dataset.phase === "bid";
    table.dataset.phase = playing ? state.phase : "lobby";
    modeReturn.textContent = t("returnModes");
    toolbar.hidden = !playing;
    restart.textContent = t("restart");
    restart.hidden = !playing || state.phase === "end";
    renderLeave();
    scroll.setAttribute("aria-label", t("scrollHand"));
    handArea.hidden = !playing;
    for (const n of [header, seats, center, actions]) n.replaceChildren();
    playButton = null;
    message.textContent = [
      warning && t(warning),
      notice && t(notice),
      fallback && t(fallback),
    ]
      .filter(Boolean)
      .join(" ");
    if (!playing) {
      renderSetup();
      status.textContent = "";
      return;
    }
    for (const seat of [0, 1, 2]) renderSeat(seat);
    if (!fast) {
      const bottom = node(
        header,
        "div",
        reveal ? "poker-bottom is-revealed" : "poker-bottom",
      );
      bottom.setAttribute("aria-label", t("bottom"));
      if (state.phase === "bid") {
        for (let i = 0; i < 3; i++)
          node(bottom, "span", "poker-back poker-hidden-card").setAttribute(
            "aria-hidden",
            "true",
          );
      } else state.bottom.forEach((c) => card(bottom, c));
      node(header, "strong", "poker-stake", t("base", { n: state.bid || 1 }));
    } else if (!state.top && !done) {
      node(
        header,
        "strong",
        "poker-lead",
        state.plays.length
          ? t("lead", { name: player(state.turn) })
          : t("first3"),
      );
    }
    if (state.phase === "bid") {
      for (const bid of state.bids) {
        const row = node(
          center,
          "div",
          "poker-play",
          bid.value ? t("bid", { n: bid.value }) : t("noBid"),
        );
        row.dataset.seat = String(bid.seat);
      }
    } else if (!done) renderTrick();
    renderHand();
    status.textContent =
      motion?.kind === "deal"
        ? t("dealing")
        : done
          ? ""
          : t("turn", { name: player(motion?.seat ?? state.turn) }) +
            (busy ? " · " + t("thinking") : "");
    if (done) {
      const result = node(center, "section", "poker-result");
      node(
        result,
        "h2",
        "",
        t(state.scores[0] > 0 ? "win" : "lose") + " " + points(state.scores[0]),
      );
      node(
        result,
        "p",
        "",
        state.scores.map((s, i) => player(i) + " " + points(s)).join(" · "),
      );
      if (!fast)
        node(
          result,
          "p",
          "",
          t("settlement", {
            bid: state.bid,
            bombs: state.bombs,
            multiplier: 2 ** (state.bombs + Number(state.spring)),
          }) + (state.spring ? " · " + t("spring") : ""),
        );
      if (save.matchMode === "ranked")
        node(
          result,
          "strong",
          "",
          t("ratingResult", {
            delta: points(save.rating - save.openingRating),
            total: save.rating,
          }),
        );
      button(result, t("again"), () => start(true), false, "primary");
      return;
    }
    if (state.turn !== 0) return;
    const locked = !active() || busy;
    if (state.phase === "bid") {
      R.legalBids(state).forEach((b) =>
        button(
          actions,
          b ? t("bid", { n: b }) : t("noBid"),
          () => apply(b),
          locked,
          b === 3 ? "primary" : b ? "secondary" : "quiet",
        ),
      );
    } else {
      playButton = button(
        actions,
        t("play"),
        () => {
          if (selected.size) apply([...selected]);
        },
        locked || selected.size === 0,
        "primary",
      );
      button(
        actions,
        t("pass"),
        () => {
          if (!R.generate(R.observe(state)).some((m) => !m.cards.length)) {
            notice = state.top ? "mustBeat" : "mustLead";
            render();
            return;
          }
          apply([]);
        },
        locked,
      );
    }
  }
  signal.addEventListener("abort", stop, { once: true });
  document.addEventListener(
    "worktime:languagechange",
    () => {
      clearMotion();
      render();
      schedule();
    },
    { signal },
  );
  document.addEventListener(
    "visibilitychange",
    () => {
      stop();
      render();
      schedule();
    },
    { signal },
  );
  render();
  return {
    resize({ height } = {}) {
      if (height > 0) {
        panelHeight = height;
        root.style.setProperty("--poker-height", Math.floor(height) + "px");
        table.dataset.short = String(height < 490);
      }
      if (!motion) {
        resizeHand();
        return;
      }
      clearMotion();
      render();
      schedule();
    },
    pause() {
      suspended = true;
      stop();
      render();
    },
    resume() {
      if (!suspended) return;
      suspended = false;
      render();
      schedule();
    },
    dispose() {
      disposed = true;
      stop();
      root.remove();
    },
  };
};
