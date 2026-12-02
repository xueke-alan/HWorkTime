"use strict";
WorkTimeApp.games.register({
  id: "game-twenty-four",
  nameKey: "games.twentyFour.name",
  descriptionKey: "games.twentyFour.description",
  icon: "calculate",
  create({ container, signal }) {
    const games = WorkTimeApp.games,
      rules = games.twentyFourRules;
    const archive = WorkTimeApp.services.gameArchive;
    const storage = archive.session(),
      key = archive.keys["game-twenty-four"];
    const t = (id, args) => WorkTimeApp.i18n.t("games.twentyFour." + id, args);
    const common = (id) => WorkTimeApp.i18n.t("games.jump." + id);
    let saved,
      lastSave,
      failed = false;
    try {
      lastSave = storage.getItem(key);
      if (lastSave) saved = rules.restore(JSON.parse(lastSave));
    } catch {
      failed = true;
    }
    let state = saved?.state ?? rules.create();
    let best = saved?.best ?? 0,
      highestLevel = saved?.highestLevel ?? 1;
    let paused = !!saved && !rules.finished(state),
      suspended = false,
      disposed = false;
    let selected = null,
      operator = null,
      error = "";
    // 0–4 are sequential card entrances; 5 unlocks the hand and its clock.
    let stage = saved?.dealStage ?? 0,
      timer = null,
      stamp = null;
    let transfer = "";
    const motions = new Set();
    const flightTime = 220,
      discardTime = 260,
      collectTime = 420;
    function node(parent, tag, cls = "") {
      const el = WorkTimeApp.ui.native.createElement(tag);
      el.className = cls;
      parent.append(el);
      return el;
    }
    function button(parent, action, fn, cls = "game-button") {
      const el = node(parent, "button", cls);
      el.type = "button";
      el.dataset.twentyFourAction = action;
      el.addEventListener(
        "click",
        () => {
          if (!blocked() && !el.disabled) fn(el);
        },
        { signal },
      );
      return el;
    }
    container.classList.add("game-content-twenty-four");
    const root = node(container, "section", "game-session game-twenty-four");
    const table = node(root, "div", "twenty-four-table");
    const play = node(table, "div", "twenty-four-play");
    const cards = node(play, "div", "twenty-four-cards");
    const faces = Array.from({ length: 4 }, (_, i) =>
      button(
        cards,
        "card-" + i,
        () => act(() => pick(i)),
        "twenty-four-card poker-card",
      ),
    );
    const discard = node(table, "div", "twenty-four-discard poker-back");
    discard.setAttribute("role", "img");
    const inputs = node(play, "div", "twenty-four-inputs");
    const operators = node(inputs, "div", "twenty-four-operators");
    const opButtons = rules.ops.map((op) => {
      const el = button(operators, op, () =>
        act(() => {
          operator = op;
          error = "";
        }),
      );
      el.textContent = op;
      return el;
    });
    const hint = node(play, "span", "game-sr-only");
    hint.setAttribute("role", "status");
    const actions = node(inputs, "div", "twenty-four-actions");
    const reset = button(actions, "reset", () =>
      act(() => {
        state.moves = [];
        clearInput();
      }),
    );
    const undo = button(actions, "undo", () =>
      act(() => {
        rules.undo(state);
        clearInput();
      }),
    );
    const skip = button(actions, "skip", () => act(() => rules.skip(state)));
    const cover = node(table, "div", "twenty-four-cover");
    cover.hidden = true;
    const paintPause = games.createPauseCover(cover, signal);
    const result = node(table, "div", "twenty-four-cover twenty-four-result");
    const resultTitle = node(result, "h3");
    const resultScore = node(result, "p");
    const resultLife = node(result, "p");
    const levelRecord = node(result, "p");
    const advance = button(result, "advance", () => {
      if (!transfer && rules.finished(state))
        start(rules.lives(state) ? state : null);
    });
    const rail = node(root, "aside", "twenty-four-rail");
    const meters = {};
    for (const id of ["level", "total", "time", "lives", "points", "best"]) {
      const row = node(rail, "div", "game-stat twenty-four-stat");
      row.dataset.stat = id;
      meters[id] = { label: node(row, "span"), value: node(row, "strong") };
    }
    meters.time.value.setAttribute("role", "timer");
    const stock = node(rail, "div", "twenty-four-stock poker-back");
    stock.setAttribute("role", "img");
    const stockCount = node(stock, "strong");
    const jokers = ["little", "big"].map((kind) => {
      const card = node(meters.lives.value, "span", "twenty-four-joker");
      card.dataset.joker = kind;
      card.setAttribute("role", "img");
      const front = node(card, "span", "twenty-four-joker-front");
      front.append(games.createIcon("joker"));
      node(card, "span", "poker-back twenty-four-joker-back").setAttribute(
        "aria-hidden",
        "true",
      );
      return card;
    });
    const controls = node(rail, "div", "twenty-four-controls");
    const pause = button(controls, "pause", () => {
      freeze();
      paused = !paused && !rules.finished(state);
      save();
      render();
    });
    const restart = button(controls, "restart", (el) => prompt.open(el));
    const warning = node(rail, "p", "twenty-four-warning");
    warning.setAttribute("role", "status");
    const help = games.createHelp({
      root,
      controls,
      signal,
      text: () => t("help"),
      onChange(open) {
        if (open) {
          freeze();
          save();
        }
        render();
      },
    });
    const prompt = games.createRestartPrompt({
      host: table,
      signal,
      onOpen() {
        freeze();
        save();
      },
      onCancel: () => render(),
      onConfirm: () => start(null),
    });
    function blocked() {
      return (
        disposed ||
        signal.aborted ||
        suspended ||
        document.hidden ||
        prompt.isOpen() ||
        help.isOpen()
      );
    }
    function clearInput() {
      selected = null;
      operator = null;
      error = "";
    }
    function save() {
      best = Math.max(best, rules.total(state));
      highestLevel = Math.max(highestLevel, state.level);
      try {
        const current = storage.getItem(key);
        if (current && current !== lastSave) {
          const other = rules.restore(JSON.parse(current));
          if (other) {
            best = Math.max(best, other.best);
            highestLevel = Math.max(highestLevel, other.highestLevel);
          }
        }
        const data = JSON.stringify({
          version: 1,
          state,
          best,
          highestLevel,
          dealStage: stage,
        });
        if (current !== data) storage.setItem(key, data);
        lastSave = data;
        failed = false;
      } catch {
        failed = true;
      }
    }
    function start(previous) {
      freeze();
      state = rules.create(previous);
      paused = false;
      stage = 0;
      clearInput();
      save();
      render();
    }
    function freeze() {
      clearTimeout(timer);
      timer = null;
      transfer = "";
      stopFlights();
      if (stamp !== null) {
        rules.elapse(state, Math.max(0, Math.floor(performance.now()) - stamp));
        stamp = null;
      }
    }
    function stopFlights() {
      for (const motion of motions) motion.cancel();
      motions.clear();
    }
    function fly(card, pile, incoming, duration, startTime) {
      const a = card.getBoundingClientRect(),
        b = pile.getBoundingClientRect();
      if (!a.width || !a.height || !b.width || !b.height) return;
      const atPile = {
        transform: `translate(${b.left - a.left}px, ${b.top - a.top}px) scale(${b.width / a.width}, ${b.height / a.height})`,
      };
      const atCard = { transform: "translate(0, 0) scale(1)" };
      const motion = WorkTimeApp.ui.animationCompat.animateHeld(
        card,
        incoming ? [atPile, atCard] : [atCard, atPile],
        { duration, easing: "cubic-bezier(.25,.7,.25,1)", fill: "both" },
        startTime,
      );
      motions.add(motion);
    }
    function discardHand() {
      transfer = "discard";
      render();
      const startTime = document.timeline?.currentTime;
      for (const face of faces)
        if (!face.hidden) fly(face, discard, false, discardTime, startTime);
      timer = setTimeout(() => {
        timer = null;
        stopFlights();
        if (rules.finished(state)) {
          transfer = "collect";
          render();
          fly(discard, stock, false, collectTime);
          timer = setTimeout(() => {
            timer = null;
            transfer = "";
            stopFlights();
            render();
            advance.focus();
          }, collectTime);
        } else {
          transfer = "";
          render();
        }
      }, discardTime);
    }
    function schedule() {
      if (
        timer !== null ||
        transfer ||
        blocked() ||
        paused ||
        rules.finished(state)
      )
        return;
      if (stage < 5) {
        timer = setTimeout(
          () => {
            timer = null;
            if (blocked() || paused) return;
            stopFlights();
            stage++;
            render();
            if (stage <= 4) fly(faces[stage - 1], stock, true, flightTime);
          },
          stage ? flightTime : 0,
        );
      } else {
        stamp = Math.floor(performance.now());
        timer = setTimeout(
          () => {
            freeze();
            save();
            if (rules.finished(state)) {
              discardHand();
            } else {
              paintClock();
              schedule();
            }
          },
          state.remaining % 1000 || 1000,
        );
      }
    }
    function act(change) {
      if (paused || transfer || stage !== 5 || rules.finished(state)) return;
      const before = state.outcomes.length;
      freeze();
      if (!rules.finished(state)) {
        change();
        if (state.outcomes.length !== before) {
          stage = 0;
          clearInput();
        }
      }
      save();
      if (rules.finished(state) || before !== state.outcomes.length)
        discardHand();
      else render();
    }
    function pick(i) {
      error = "";
      if (selected === i) {
        clearInput();
        return;
      }
      if (selected === null || !operator) {
        selected = i;
        return;
      }
      if (!rules.move(state, selected, operator, i)) {
        error = "zero";
        return;
      }
      clearInput();
    }
    function paintClock() {
      const sec = Math.ceil(state.remaining / 1000);
      meters.time.value.textContent =
        Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0");
    }
    function paintFace(el, slot, i, locked) {
      el.hidden = !slot || i >= stage;
      el.disabled = locked || !slot;
      el.setAttribute("aria-pressed", String(i === selected));
      if (!slot) return;
      const [n, d] = slot.value;
      const value = d === 1 ? String(n) : n + "/" + d;
      const identity =
        slot.card === null
          ? slot.expression + ":" + slot.sources.join(",")
          : String(slot.card);
      if (el.dataset.face !== identity) {
        el.dataset.face = identity;
        el.replaceChildren();
        el.classList.remove("red");
        if (slot.card !== null) {
          drawCard(el, slot.card);
        } else {
          const calculation = node(el, "span", "twenty-four-calculation");
          node(calculation, "strong", "twenty-four-value").textContent = value;
          node(calculation, "small").textContent = slot.expression;
          const sources = node(el, "span", "twenty-four-sources");
          sources.setAttribute("aria-hidden", "true");
          for (const id of slot.sources)
            drawCard(node(sources, "span", "twenty-four-mini poker-card"), id);
        }
      }
      const label =
        slot.card === null
          ? slot.expression + " = " + value
          : ["♠", "♥", "♣", "♦"][Math.floor(slot.card / 13)] + " " + value;
      el.setAttribute("aria-label", label);
    }
    function drawCard(el, id) {
      const suit = ["♠", "♥", "♣", "♦"][Math.floor(id / 13)];
      const rank = rules.rank(id);
      el.classList.toggle("red", suit === "♥" || suit === "♦");
      games.renderPlayingCard(
        el,
        { 1: "A", 11: "J", 12: "Q", 13: "K" }[rank] || String(rank),
        suit,
        true,
      );
    }
    function render() {
      if (disposed || signal.aborted) return;
      const done = rules.finished(state),
        lives = rules.lives(state),
        count = rules.solved(state);
      play.hidden = done && !transfer;
      const locked = paused || !!transfer || stage < 5 || done;
      const undealt =
        done && !transfer ? 13 : Math.max(0, 12 - state.outcomes.length);
      stock.classList.toggle(
        "is-empty",
        undealt === 0 && (done || stage >= 4 || !!transfer),
      );
      stockCount.textContent = String(
        !done && !transfer && stage < 4 ? Math.max(1, undealt) : undealt,
      );
      stock.setAttribute("aria-label", t("stock", { n: undealt }));
      stock.style.setProperty("--stock-depth", String(Math.ceil(undealt / 4)));
      discard.setAttribute("aria-label", t("discard"));
      const landed =
        state.outcomes.length -
        Number(transfer === "discard" && state.remaining > 0);
      discard.classList.toggle(
        "is-empty",
        transfer !== "collect" && (landed <= 0 || (done && !transfer)),
      );
      cards.classList.toggle("is-dealing", stage < 5 && !done && !transfer);
      cards.classList.toggle("is-collected", transfer === "collect");
      const exhausted = state.moves.length === 3;
      if (!transfer) {
        const slots = done ? [] : rules.board(state);
        faces.forEach((el, i) =>
          paintFace(el, slots[i], i, locked || exhausted),
        );
      } else
        faces.forEach((el) => {
          el.disabled = true;
        });
      opButtons.forEach((el, i) => {
        el.disabled = locked || exhausted || selected === null;
        el.setAttribute("aria-pressed", String(operator === rules.ops[i]));
      });
      skip.textContent = t("skip");
      skip.disabled = locked;
      reset.textContent = t("reset");
      reset.disabled = locked || (!state.moves.length && selected === null);
      undo.textContent = t("undo");
      undo.disabled = locked || !state.moves.length;
      const hintKey =
        error ||
        (state.moves.length === 3
          ? "miss"
          : selected === null
            ? "choose"
            : operator
              ? "second"
              : "operation");
      hint.textContent = t(hintKey);
      for (const [id, meter] of Object.entries(meters))
        meter.label.textContent = t(id);
      meters.level.value.textContent = String(state.level);
      meters.points.value.textContent = String(rules.points(state));
      meters.total.value.textContent = String(rules.total(state));
      meters.best.value.textContent = String(best);
      paintClock();
      jokers.forEach((el, i) => {
        const spent = lives < (i ? 1 : 2);
        el.classList.toggle("is-spent", spent);
        el.setAttribute(
          "aria-label",
          t(spent ? "spentJoker" : "liveJoker", {
            card: t(i ? "big" : "little"),
          }),
        );
      });
      meters.lives.value.setAttribute("role", "group");
      meters.lives.value.setAttribute(
        "aria-label",
        t("remainingLives", { n: lives }),
      );
      pause.textContent = common(paused ? "resume" : "pause");
      pause.disabled = done;
      restart.textContent = common("restart");
      paintPause(paused && !done, common("paused"));
      cover.hidden = !paused || done;
      play.inert = paused || done;
      result.hidden = !done || !!transfer;
      if (done) {
        levelRecord.hidden = lives > 0;
        levelRecord.textContent = t("levelRecord", { n: highestLevel });
        resultTitle.textContent = t(lives ? "roundEnd" : "gameOver", {
          n: state.level,
        });
        resultScore.textContent = t("summary", {
          n: count,
          p: rules.points(state),
          total: rules.total(state),
        });
        resultLife.textContent = t(
          lives < state.openingLives
            ? "lostLife"
            : lives > state.openingLives
              ? "wonLife"
              : "kept",
        );
        advance.textContent = lives ? t("next") : common("again");
      }
      warning.hidden = !failed;
      warning.textContent = failed
        ? WorkTimeApp.i18n.t("games.memory.saveFailed")
        : "";
      schedule();
    }
    function park() {
      freeze();
      paused = !rules.finished(state);
      save();
      render();
    }
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden) park();
        else render();
      },
      { signal },
    );
    window.addEventListener("blur", park, { signal });
    window.addEventListener("pagehide", park, { signal });
    document.addEventListener(
      "worktime:languagechange",
      () => {
        help.refresh();
        render();
      },
      { signal },
    );
    signal.addEventListener("abort", park, { once: true });
    save();
    render();
    return {
      pause() {
        suspended = true;
        park();
      },
      resume() {
        suspended = false;
        render();
      },
      dispose() {
        disposed = true;
        freeze();
        save();
        root.remove();
        container.classList.remove("game-content-twenty-four");
      },
    };
  },
});
