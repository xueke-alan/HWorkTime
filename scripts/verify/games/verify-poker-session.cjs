"use strict";
const assert = require("node:assert/strict");
module.exports = async function verifySession(app, context, load) {
  let laidOut = false;
  let handWidth = 720;
  const tracks = [];
  app.ui = {
    animationCompat: {
      animateHeld(el, frames, options, start) {
        let finish;
        const finished = new Promise((resolve) => {
          finish = resolve;
        });
        tracks.push({ el, frames, options, start, finish });
        return { finished, cancel: finish };
      },
    },
  };
  async function land() {
    tracks.splice(0).forEach((t) => t.finish());
    await new Promise((resolve) => setImmediate(resolve));
  }
  function verifyFlight(track, start) {
    const end = track.el.getBoundingClientRect();
    const dx = start.left - end.left + (start.width - end.width) / 2;
    const dy = start.top - end.top + (start.height - end.height) / 2;
    assert.equal(
      track.frames[0].transform,
      `translate(${dx}px,${dy}px) scale(${start.width / end.width},${start.height / end.height})`,
    );
    assert.equal(
      track.frames.at(-1).transform,
      "translate(0px,0px) scale(1,1)",
    );
  }
  // Exercise the registered session without a browser or real timeouts.
  class Element {
    getBoundingClientRect() {
      if (!laidOut) return { width: 0, height: 0 };
      if (this.className === "poker-card-face") {
        const index = this.parent?.parent?.children.indexOf(this.parent) ?? 0;
        const left =
          80 + index * 28 - (this.parent?.parent?.parent?.scrollLeft || 0);
        const top = this.parent?.["aria-pressed"] === "true" ? 446 : 460;
        return { left, top, width: 84, height: 120, right: left + 84 };
      }
      if (this.className === "poker-hand")
        return {
          left: 80,
          top: 450,
          width: handWidth,
          height: 140,
          right: 80 + handWidth,
        };
      const seat = Number(this.parent?.dataset.seat);
      if (this.className.includes("poker-count")) {
        const left = seat === 1 ? 80 : 704;
        return { left, top: 200, width: 18, height: 25, right: left + 18 };
      }
      if (this.parent?.className === "poker-play") {
        const left = 280 + this.parent.children.indexOf(this) * 32;
        return { left, top: 215, width: 48, height: 68, right: left + 48 };
      }
      const left =
        this.className === "poker-avatar" ? [100, 40, 740][seat] : 300;
      const top =
        this.className === "poker-avatar" ? [460, 180, 180][seat] : 180;
      const width = this.className === "poker-table" ? 800 : 40,
        height = this.className === "poker-table" ? 500 : 50;
      return { left, top, width, height, right: left + width };
    }
    constructor() {
      this.children = [];
      this.dataset = {};
      this.events = {};
      this.scrollLeft = 0;
      this.clientWidth = handWidth;
      this.style = new Map();
      this.style.setProperty = this.style.set;
      this.offsetWidth = 800;
      this.offsetHeight = 500;
      this.classList = {
        contains: (cls) => (this.className || "").split(/\s+/).includes(cls),
        add: (cls) => {
          this.className += " " + cls;
        },
      };
    }
    append(...items) {
      items.forEach((el) => (el.parent = this));
      this.children.push(...items);
    }
    insertBefore(el, before) {
      el.remove();
      el.parent = this;
      this.children.splice(this.children.indexOf(before), 0, el);
    }
    cloneNode(deep) {
      const copy = new Element();
      copy.className = this.className;
      copy.textContent = this.textContent;
      if (deep) copy.append(...this.children.map((el) => el.cloneNode(true)));
      return copy;
    }
    replaceChildren() {
      this.children = [];
    }
    setAttribute(key, value) {
      this[key] = value;
    }
    addEventListener(type, handler) {
      this.events[type] = handler;
    }
    remove() {
      if (this.parent)
        this.parent.children = this.parent.children.filter((el) => el !== this);
    }
    querySelector(selector) {
      const seat = selector.match(/data-seat="(\d)"/)?.[1];
      return this.find(
        (n) =>
          n.className?.split(" ").includes(selector.slice(1).split("[")[0]) &&
          (seat === undefined || n.dataset.seat === seat),
      );
    }
    focus() {}
    closest(selector) {
      return selector === "[data-card]" && this.dataset.card !== undefined
        ? this
        : null;
    }
    setPointerCapture() {}
    find(test) {
      if (test(this)) return this;
      for (const child of this.children) {
        const found = child.find(test);
        if (found) return found;
      }
    }
  }
  const timers = new Map(),
    workers = [],
    storage = new Map();
  let timerId = 0;
  class Worker {
    constructor() {
      workers.push(this);
    }
    terminate() {
      this.terminated = true;
    }
    postMessage(msg) {
      this.message = msg;
    }
    answer(cards) {
      this.onmessage({ data: { cards } });
    }
  }
  Object.assign(context, {
    document: {
      baseURI: "https://offline.test/HWorkTime/",
      createElement: () => new Element(),
      addEventListener() {},
    },
    Worker,
    URL,
    crypto,
    setTimeout(fn, ms) {
      timers.set(++timerId, { fn, ms });
      return timerId;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
  });
  const G = app.games,
    R = G.pokerRules,
    A = G.pokerAi;
  app.i18n = { locale: "en", t: (key) => key.split(".").at(-1) };
  const scope = (mode) => "game-" + mode;
  const modes = ["paodekuai", "doudizhu"];
  app.services.gameArchive = {
    keys: Object.fromEntries(modes.map((m) => [scope(m), m])),
    session: () => ({
      getItem: (k) => storage.get(k) || null,
      setItem: (k, v) => storage.set(k, v),
    }),
  };
  const entries = {};
  Object.assign(G, {
    register: (e) => (entries[e.id] = e),
    createIcon: (name) => {
      const icon = new Element();
      icon.className = "ui-icon";
      icon.dataset.icon = name;
      return icon;
    },
    createRestartPrompt: (options) => ({
      open() {
        options.onOpen();
        options.onConfirm();
      },
    }),
  });
  load("assets/js/games/playing-card.js");
  load("assets/js/games/poker-table.js");
  for (const mode of modes) {
    load("assets/js/games/" + mode + ".js");
    const game = entries[scope(mode)];
    let host, signal, controller;
    function mount() {
      host = new Element();
      signal = new AbortController();
      controller = game.create({ container: host, signal: signal.signal });
    }
    function leave() {
      signal.abort();
      controller.dispose();
    }
    function click(name) {
      const b = host.find(
        (n) => n.textContent === name && n.onclick && !n.disabled,
      );
      assert(b, "Missing enabled control: " + name);
      b.onclick();
    }
    function tick() {
      const timer = [...timers].find(([, v]) => v.ms === 420);
      assert(timer);
      timers.delete(timer[0]);
      timer[1].fn();
    }
    const snapshot = () => JSON.parse(storage.get(mode));
    const setSave = (seed, actions) =>
      storage.set(
        mode,
        JSON.stringify({ version: 1, seed, actions, history: [] }),
      );
    const part = (cls) =>
      host.find((n) => n.className?.split(" ").includes(cls));
    const humanSeed = Array.from({ length: 100 }, (_, i) => i).find(
      (i) => R.create(mode, i).turn === 0,
    );
    laidOut = true;
    mount();
    assert.deepEqual(
      part("poker-center").children.map((n) => n.className),
      ["poker-intro", "poker-setup-info"],
    );
    assert(part("poker-setup-info").find((n) => n.textContent === "noRecords"));
    assert.equal(
      part("poker-intro").find((n) => n.textContent === "viewRules")[
        "aria-controls"
      ],
      part("poker-setup-info").id,
    );
    click("viewRules");
    assert(
      part("poker-setup-info").find((n) => n.textContent === mode + "Rules"),
    );
    click("rankedMode");
    assert(
      part("poker-setup-info").find((n) => n.textContent === mode + "Rating"),
    );
    click("backToRecords");
    assert.equal(part("poker-rank").parent, part("poker-setup-info"));
    click("casualMode");
    click("start");
    const count = mode === "doudizhu" ? 17 : 16;
    assert.equal(tracks.length, count * 4);
    const opponentFlights = tracks.filter(
      (t) =>
        t.el.classList.contains("poker-flight") &&
        t.el.classList.contains("poker-back"),
    );
    assert.equal(opponentFlights.length, count * 2);
    assert(
      opponentFlights.every(
        (t) =>
          t.frames[0].transform.endsWith(`scale(${40 / 18},2)`) &&
          t.frames.at(-1).transform.endsWith("scale(1,1)"),
      ),
    );
    const faces = part("poker-cards").children.map((el) => el.children[0]);
    for (const face of faces) {
      const track = tracks.find((t) => t.el === face);
      assert(track, "the real hand face flies into its own stationary hitbox");
      assert(
        track.frames[0].transform.includes(
          "scale(" + 40 / 84 + "," + 50 / 120 + ")",
        ),
      );
      assert.equal(
        track.frames.at(-1).transform,
        "translate(0px,0px) scale(1,1)",
      );
    }
    assert.equal(timers.size, 0, "AI waits for the deal");
    controller.pause();
    await land();
    assert(!part("poker-flight-layer"));
    assert(!part("poker-deal-back"));
    controller.resume();
    assert.equal(tracks.length, 0);
    leave();
    handWidth = 260;
    storage.delete(mode);
    mount();
    click("start");
    const movingHand = tracks.filter((t) =>
      t.el.className.includes("poker-flight-hand"),
    );
    assert.equal(movingHand.length, count);
    assert.equal(movingHand[0].el.style.width, "84px");
    assert(movingHand.some((t) => t.frames.at(-1).clipPath));
    assert(part("poker-scroll").disabled);
    await land();
    assert(!part("poker-flight-layer"));
    assert(
      part("poker-cards").children.every((el) => el.style.visibility === ""),
    );
    assert(!part("poker-scroll").disabled);
    leave();
    handWidth = 720;
    if (mode === "doudizhu") {
      setSave(humanSeed, []);
      mount();
      click("resume");
      for (let i = 0; i < 3; i++) {
        if (i === 0) part("poker-actions").children[0].onclick();
        else {
          const old = A.bid;
          A.bid = () => 0;
          tick();
          A.bid = old;
        }
      }
      assert.equal(tracks.length, 68, "all pass redeals with hand faces");
      await land();
      leave();
      setSave(humanSeed, []);
      mount();
      click("resume");
      const oldHand = Array.from(part("poker-cards").children);
      part("poker-actions").children.at(-1).onclick();
      assert.equal(tracks.length, 3, "kitty goes to landlord");
      assert(
        oldHand.every((el) => part("poker-cards").children.includes(el)),
        "receiving the kitty preserves the original 17 hand nodes",
      );
      await land();
      leave();
    }
    for (const actor of [1, 2]) {
      const seed = Array.from({ length: 200 }, (_, i) => i).find((i) => {
        const s = R.create(mode, i);
        if (mode === "doudizhu") R.apply(s, 3);
        return s.turn === actor && R.generate(R.observe(s)).length > 1;
      });
      setSave(seed, mode === "doudizhu" ? [3] : []);
      mount();
      click("resume");
      assert.equal(tracks.length, 0);
      tick();
      const worker = workers.at(-1),
        options = R.generate(worker.message.observation);
      const move = options.at(-1).cards;
      const badge = part("poker-seats")
        .children[actor].querySelector(".poker-count")
        .getBoundingClientRect();
      worker.answer(move);
      const moving = tracks.filter(
        (t) => t.el.parent.className === "poker-play",
      );
      assert.equal(moving.length, move.length);
      assert.equal(tracks.length, 2 * moving.length);
      for (const track of moving) {
        assert.equal(track.el.parent.dataset.seat, String(actor));
        assert(track.el.querySelector(".poker-deal-back"));
        verifyFlight(track, badge);
      }
      if (actor === 2) controller.pause();
      await land();
      assert(!part("poker-deal-back"));
      leave();
    }
    laidOut = false;
    setSave(humanSeed, []);
    mount();
    click("resume");
    function checkHand(count) {
      const fan = part("poker-cards"),
        viewport = part("poker-hand"),
        range = part("poker-scroll");
      assert.equal(fan.children.length, count);
      for (const available of [260, 600, 1400]) {
        viewport.clientWidth = available;
        controller.resize();
        const w = parseFloat(fan.style.get("--card-width")),
          step = parseFloat(fan.style.get("--card-step"));
        assert(w <= 90);
        assert(step >= 24 && step < w);
        const gutter = parseFloat(fan.style.get("--hand-gutter"));
        assert(gutter >= 4);
        const total = w + (count - 1) * step + 2 * gutter;
        assert.equal(Number(range.max), Math.max(0, total - available));
        assert.equal(range.hidden, available >= total);
        if (available === 260) {
          range.value = range.max;
          range.oninput();
          assert.equal(
            viewport.scrollLeft + available,
            total,
            "last card fully reachable",
          );
        } else if (available === 1400) assert(range.hidden);
      }
    }
    const seating = part("poker-seats");
    assert.deepEqual(
      Array.from(seating.children, (n) => n.dataset.seat),
      ["0", "1", "2"],
    );
    assert.equal(seating.children[0]["aria-current"], "true");
    assert.equal(seating.children.filter((n) => n["aria-current"]).length, 1);
    assert.equal(
      seating.children[1].find((n) => n.className?.includes("poker-count"))
        .textContent,
      mode === "doudizhu" ? "17" : "16",
    );
    const roster = () =>
      part("poker-seats").children.map((seat) => [
        seat.querySelector(".poker-avatar").textContent,
        seat.querySelector(".poker-name").textContent,
      ]);
    const players = roster();
    assert.equal(new Set(players.map(([avatar]) => avatar)).size, 3);
    assert.equal(new Set(players.map(([, name]) => name)).size, 3);
    assert(!part("poker-menu"));
    assert.deepEqual(part("poker-game").children.slice(0, 2), [
      part("poker-toolbar"),
      part("poker-table"),
    ]);
    assert.deepEqual(
      part("poker-toolbar").children.map((n) => n.textContent),
      ["returnModes", "restart"],
    );
    if (mode === "doudizhu") {
      checkHand(17);
      assert.equal(part("poker-actions").children[0].dataset.tone, "quiet");
      assert.equal(
        part("poker-actions").children.at(-1).dataset.tone,
        "primary",
      );
      assert(
        part("poker-bottom").children.every((n) =>
          n.className.includes("poker-hidden-card"),
        ),
      );
      part("poker-actions").children.at(-1).onclick();
      checkHand(20);
      assert.equal(part("poker-bottom").children.length, 3);
      assert(
        part("poker-bottom").children.every((n) =>
          n.className.includes("poker-card"),
        ),
      );
    } else {
      checkHand(16);
      assert(!part("poker-bottom"));
    }
    const viewport = part("poker-hand"),
      card = part("poker-cards").children[0];
    assert.equal(part("poker-actions").children[0].dataset.tone, "primary");
    assert.equal(card.children[0].className, "poker-card-face");
    viewport.events.pointermove({ target: card, pointerId: 12 });
    assert.equal(card["aria-pressed"], "false");
    viewport.events.pointerdown({
      target: card,
      isPrimary: true,
      button: 0,
      pointerId: 12,
    });
    assert.equal(card["aria-pressed"], "true");
    viewport.events.lostpointercapture();
    viewport.events.pointermove({ target: card, pointerId: 12 });
    assert.equal(card["aria-pressed"], "true");
    viewport.events.click({ target: card, detail: 0 });
    assert.equal(card["aria-pressed"], "false");
    click("returnModes");
    click("saveLeave");
    leave();
    mount();
    click("resume");
    assert.deepEqual(roster(), players);
    click("restart");
    assert.deepEqual(snapshot().actions, []);
    leave();
    if (mode === "doudizhu") {
      const seed = Array.from({ length: 500 }, (_, i) => i).find((i) => {
        const round = R.create(mode, i);
        return (
          round.turn === 0 &&
          round.bottom.includes(52) &&
          round.hands[0].includes(53)
        );
      });
      setSave(seed, []);
      mount();
      click("resume");
      part("poker-actions").children.at(-1).onclick();
      for (const id of [52, 53]) {
        const joker = part("poker-cards").children.find(
          (n) => n.dataset.card === String(id),
        );
        assert(
          joker
            .querySelector(".poker-pip")
            .find((n) => n.dataset.icon === "joker"),
        );
        assert.equal(joker.classList.contains("red"), id === 53);
        for (const corner of [".poker-corner", ".poker-opposite"])
          assert.equal(
            joker.querySelector(corner).children[0].textContent,
            "JOCKER",
          );
        assert.equal(joker["aria-label"], id === 52 ? "little" : "big");
      }
      const bottomJoker = part("poker-bottom").querySelector(".poker-joker");
      assert.equal(
        bottomJoker.querySelector(".poker-corner").children[0].textContent,
        "JOCKER",
      );
      assert.equal(bottomJoker["aria-label"], "little");
      assert(
        part("poker-bottom")
          .querySelector(".poker-joker")
          .find((n) => n.dataset.icon === "joker"),
      );
      leave();
    }
    const round = R.create(mode, humanSeed),
      log = [];
    if (mode === "doudizhu") {
      R.apply(round, 3);
      log.push(3);
    }
    do {
      const obs = R.observe(round);
      const moves = R.generate(obs);
      const action = (
        moves.find((m) => !m.cards.length) || A.ordered(obs, moves)[0]
      ).cards;
      assert(R.apply(round, action));
      log.push(action);
    } while (round.top && round.phase === "play");
    assert.equal(round.top, null);
    setSave(humanSeed, log);
    mount();
    click("resume");
    assert.equal(
      part("poker-center").children.length,
      0,
      "both passes clear the felt",
    );
    leave();
    const leader = round.turn;
    const lead = R.generate(R.observe(round))[0].cards;
    setSave(humanSeed, [...log, lead]);
    mount();
    click("resume");
    assert.equal(part("poker-center").children.length, 1);
    assert.equal(part("poker-play").dataset.seat, String(leader));
    leave();
    const seed = Array.from({ length: 100 }, (_, i) => i).find((i) => {
      const s = R.create(mode, i);
      if (mode === "doudizhu") R.apply(s, 3);
      return s.turn !== 0 && R.generate(R.observe(s)).length > 1;
    });
    setSave(seed, mode === "doudizhu" ? [3] : []);
    mount();
    click("resume");
    tick();
    const worker = workers.at(-1),
      o = worker.message.observation,
      move = R.generate(o)[0].cards;
    if (mode === "doudizhu") {
      assert([...timers.values()].some((t) => t.ms === 90000));
      worker.onmessage({ data: { ready: true } });
      assert(![...timers.values()].some((t) => t.ms === 90000));
      assert([...timers.values()].some((t) => t.ms === 12000));
    }
    const before = storage.get(mode);
    controller.pause();
    worker.answer(move);
    assert.equal(storage.get(mode), before);
    controller.resume();
    tick();
    const retry = workers.at(-1);
    retry.onerror();
    assert.equal(
      snapshot().actions.length,
      JSON.parse(before).actions.length + 1,
    );
    const advanced = storage.get(mode);
    retry.answer(move);
    assert.equal(storage.get(mode), advanced);
    leave();
    retry.answer(move);
    assert.equal(storage.get(mode), advanced);
    // Follow the real file-entry dispatch through lazy loading and worker startup.
    const httpBase = context.document.baseURI;
    context.document.baseURI = "file:///offline/index.html";
    context.Blob = Blob;
    const requested = [];
    app.services.assets = {
      script: async (file) => {
        requested.push(file);
      },
    };
    setSave(seed, mode === "doudizhu" ? [3] : []);
    mount();
    click("resume");
    tick();
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(requested, [
      "assets/vendor/douzero/file-worker.js",
      ...(mode === "doudizhu" ? ["assets/vendor/douzero/file-models.js"] : []),
    ]);
    assert(workers.at(-1).message.reportReady);
    leave();
    context.document.baseURI = httpBase;
    // Restore just before a winning human move and select the cards manually.
    let finalSeed = 0,
      actions,
      winning;
    for (; finalSeed < 100; finalSeed++) {
      const s = R.create(mode, finalSeed);
      actions = [];
      if (mode === "doudizhu") {
        R.apply(s, 3);
        actions.push(3);
      }
      while (s.phase === "play") {
        const obs = R.observe(s),
          m = A.ordered(obs, R.generate(obs))[0];
        if (
          s.turn === 0 &&
          m.cards.length > 1 &&
          m.cards.length === s.hands[0].length
        ) {
          winning = m.cards;
          break;
        }
        actions.push(m.cards);
        R.apply(s, m.cards);
      }
      if (winning) break;
    }
    assert(winning);
    setSave(finalSeed, actions);
    mount();
    click("resume");
    const saved = storage.get(mode);
    const [play, pass] = part("poker-actions").children;
    assert.deepEqual(
      part("poker-actions").children.map((n) => n.textContent),
      ["play", "pass"],
    );
    assert(play.disabled);
    assert(!pass.disabled);
    play.onclick();
    assert.equal(storage.get(mode), saved);
    const hand = part("poker-hand");
    const winningCards = part("poker-cards").children;
    const firstCard = winningCards[0];
    hand.events.pointerdown({
      target: firstCard,
      button: 0,
      isPrimary: true,
      pointerId: 1,
    });
    hand.events.lostpointercapture();
    assert(!play.disabled);
    hand.events.click({ target: firstCard, detail: 0 });
    assert(play.disabled);
    for (const card of winningCards)
      hand.events.click({ target: card, detail: 0 });
    assert(!play.disabled);
    assert.equal(storage.get(mode), saved);
    laidOut = true;
    const selectedFaces = new Map(
      winningCards.map((button) => {
        assert.equal(button["aria-pressed"], "true");
        const face = button.querySelector(".poker-card-face");
        return [
          button.dataset.card,
          { face, rect: face.getBoundingClientRect() },
        ];
      }),
    );
    click("play");
    assert(!part("poker-result"), "last play lands before the result");
    const played = tracks.filter((t) => t.el.parent.className === "poker-play");
    assert.equal(played.length, winning.length);
    for (const t of played) {
      const origin = selectedFaces.get(t.el.dataset.card);
      assert.equal(t.el.parent.dataset.seat, "0");
      assert.equal(t.el.querySelector(".poker-card-face"), origin.face);
      verifyFlight(t, origin.rect);
    }
    await land();
    laidOut = false;
    assert(part("poker-result").find((n) => n.textContent === "again"));
    assert.equal(snapshot().history.length, 1);
    assert.equal(R.restore(mode, snapshot()).phase, "end");
    const after = storage.get(mode);
    controller.pause();
    controller.resume();
    leave();
    mount();
    assert.equal(storage.get(mode), after);
    click("start");
    assert.equal(snapshot().history.length, 1);
    leave();
    const archived = snapshot();
    Object.assign(archived, {
      rating: 305,
      openingRating: 305,
      matchMode: "ranked",
      status: "playing",
    });
    storage.set(mode, JSON.stringify(archived));
    mount();
    assert(part("poker-rank"));
    for (const height of [750, 470, 310]) {
      controller.resize({ height });
      assert.equal(
        part("poker-game").style.get("--poker-height"),
        height + "px",
      );
      assert.equal(part("poker-table").dataset.short, String(height < 490));
    }
    click("resume");
    click("restart");
    assert(part("poker-table").inert);
    assert(part("poker-toolbar").inert);
    click("cancel");
    assert(!part("poker-toolbar").inert);
    assert.equal(snapshot().rating, 305);
    click("returnModes");
    assert(part("poker-table").inert);
    click("saveLeave");
    assert.equal(snapshot().rating, 305);
    assert.equal(snapshot().status, "playing");
    assert(!timers.size);
    leave();
    mount();
    click("resume");
    click("returnModes");
    click("endMatch");
    assert.equal(snapshot().status, "abandoned");
    assert.equal(snapshot().rating, 290);
    assert.deepEqual(snapshot().history[0].slice(1), [
      null,
      "ranked",
      305,
      290,
    ]);
    assert(R.restore(mode, snapshot()));
    click("start");
    assert.equal(snapshot().openingRating, 290);
    click("returnModes");
    click("saveLeave");
    click("casualMode");
    click("start");
    click("cancel");
    assert.equal(snapshot().rating, 290);
    click("start");
    click("replaceConfirm");
    assert.equal(snapshot().matchMode, "normal");
    assert.equal(snapshot().rating, 275);
    assert(R.restore(mode, snapshot()));
    leave();
  }
};
