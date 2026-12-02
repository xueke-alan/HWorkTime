"use strict";
WorkTimeApp.games.register({
  id: "game-spider-solitaire",
  nameKey: "games.spider.name",
  descriptionKey: "games.spider.description",
  icon: "game-spider-solitaire",
  create({ container, signal }) {
    const rules = WorkTimeApp.games.spiderRules;
    const archive = WorkTimeApp.services.gameArchive;
    const storage = archive.session(),
      key = archive.keys["game-spider-solitaire"];
    const t = (id, params) => WorkTimeApp.i18n.t("games.spider." + id, params);
    const common = (id) => WorkTimeApp.i18n.t("games.jump." + id);
    const suits = ["♠", "♥", "♣", "♦"];
    const ranks = [
      "",
      "A",
      "2",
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
    ];
    let state,
      lastSave,
      failed = false;
    try {
      lastSave = storage.getItem(key);
      if (lastSave) state = rules.restore(JSON.parse(lastSave));
      failed = !!lastSave && !state;
    } catch {
      failed = true;
    }
    const fresh = !state;
    state ??= rules.create();
    const won = () => state.runs.length === 8;
    let started = state.elapsed > 0 || state.path.length > 0;
    let paused = started && !won(),
      suspended = false,
      disposed = false;
    let selected = null,
      dragging = null,
      presentation = null,
      showFillNotice = false;
    let focusColumn = 0,
      focusRow = state.columns[0].length - 1;
    let pendingLevel = state.level,
      stamp = null,
      timer = null;
    const listen = (host, event, fn) =>
      host.addEventListener(event, fn, { signal });
    function node(parent, tag, cls = "") {
      const el = WorkTimeApp.ui.native.createElement(tag);
      el.className = cls;
      parent.append(el);
      return el;
    }
    function button(parent, cls, fn) {
      const el = node(parent, "button", cls);
      el.type = "button";
      listen(el, "click", () => {
        if (!blocked()) fn(el);
      });
      return el;
    }
    container.classList.add("game-content-spider");
    const root = node(container, "section", "game-session game-spider");
    const table = node(root, "div", "spider-table");
    const scroll = node(table, "div", "spider-scroll");
    const dock = node(table, "div", "spider-dock");
    const progress = node(dock, "div", "spider-progress");
    const foundations = node(progress, "div", "spider-foundations poker-card");
    foundations.setAttribute("aria-hidden", "true");
    const rail = node(root, "aside", "spider-rail");
    const levels = node(rail, "fieldset", "spider-levels");
    const legend = node(levels, "legend");
    const choices = rules.levels.map((level) =>
      button(levels, "game-button", (el) => {
        if (state.level !== level) requestGame(level, el);
      }),
    );
    const stats = node(rail, "div", "spider-stats");
    const meters = Object.fromEntries(
      ["moves", "time", "runs"].map((id) => {
        const box = node(
          id === "runs" ? progress : stats,
          "div",
          id === "runs" ? "spider-meter" : "game-stat",
        );
        return [id, { label: node(box, "span"), value: node(box, "strong") }];
      }),
    );
    const actions = node(rail, "div", "spider-actions");
    const undo = button(actions, "game-button", () => {
      if (paused || !state.path.length) return;
      stopClock();
      rules.undo(state);
      clearInput();
      save();
      render();
    });
    const pause = button(actions, "game-button", () => {
      if (won()) return;
      stopClock();
      paused = !paused;
      clearInput();
      save();
      render();
      if (!paused) focusCard();
    });
    const restart = button(actions, "game-button", (el) =>
      requestGame(state.level, el),
    );
    const stock = button(dock, "spider-stock", () => {
      if (paused || won() || presentation) return;
      if (rules.canDeal(state)) commit([]);
      else {
        showFillNotice = true;
        render();
      }
    });
    const stockArt = node(stock, "span", "spider-stock-art poker-back");
    stockArt.setAttribute("aria-hidden", "true");
    const stockText = node(stock, "span");
    const message = node(rail, "p", "spider-message");
    message.setAttribute("role", "status");
    const warning = node(rail, "p", "spider-warning");
    warning.setAttribute("role", "status");
    const board = node(scroll, "div", "spider-board");
    WorkTimeApp.ui.native.setGroup(board);
    const columns = Array.from({ length: 10 }, (_, i) => {
      const col = node(board, "div", "spider-column");
      col.dataset.column = String(i);
      return col;
    });
    const layer = node(table, "div", "spider-flying");
    layer.setAttribute("aria-hidden", "true");
    layer.inert = true;
    const cover = node(table, "div", "spider-cover");
    cover.hidden = true;
    const paintPause = WorkTimeApp.games.createPauseCover(cover, signal);
    const result = node(table, "div", "spider-cover spider-result");
    const resultView = WorkTimeApp.ui.mountSessionCover(
      result,
      "spider",
      signal,
      () => newGame(state.level),
    );
    const help = WorkTimeApp.games.createHelp({
      root,
      controls: actions,
      signal,
      text: () => t("help"),
      onChange(open) {
        if (open) {
          stopClock();
          clearInput();
          save();
        }
        render();
      },
    });
    const prompt = WorkTimeApp.games.createRestartPrompt({
      host: table,
      signal,
      onOpen() {
        if (presentation) render();
        stopClock();
        clearInput();
        save();
      },
      onCancel() {
        render();
      },
      onConfirm() {
        newGame(pendingLevel);
      },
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
      endDrag();
      selected = null;
      showFillNotice = false;
    }
    function save() {
      const text = JSON.stringify(rules.encode(state));
      try {
        if (text !== lastSave) storage.setItem(key, text);
        lastSave = text;
        failed = false;
      } catch {
        failed = true;
      }
    }
    function stopClock() {
      if (stamp !== null)
        state.elapsed += Math.max(0, Math.floor(performance.now()) - stamp);
      stamp = null;
      clearTimeout(timer);
      timer = null;
    }
    function clockText() {
      const seconds = Math.floor(
        (state.elapsed + (stamp === null ? 0 : performance.now() - stamp)) /
          1000,
      );
      return (
        Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0")
      );
    }
    function clock() {
      if (blocked() || paused || !started || won()) {
        stopClock();
        return;
      }
      stamp ??= Math.floor(performance.now());
      clearTimeout(timer);
      meters.time.value.textContent = clockText();
      timer = setTimeout(
        clock,
        1000 - (Math.floor(state.elapsed + performance.now() - stamp) % 1000),
      );
    }
    function requestGame(level, el) {
      pendingLevel = level;
      if (started && !won()) prompt.open(el);
      else newGame(level);
    }
    function newGame(level) {
      stopClock();
      state = rules.create(level);
      started = paused = false;
      clearInput();
      focusColumn = 0;
      focusRow = state.columns[0].length - 1;
      save();
      render();
      focusCard();
      present(state.deck.slice(0, 54), []);
    }
    function commit(action) {
      const dealt = action.length ? [] : state.stock.slice(0, 10);
      const groups = [];
      if (!rules.play(state, action, groups)) return false;
      stopClock();
      started = true;
      clearInput();
      if (action.length) focusColumn = action[2];
      focusRow = state.columns[focusColumn].length - 1;
      save();
      render();
      if (action.length && !won()) focusCard();
      present(dealt, groups);
      return true;
    }
    function position(target) {
      const col = target?.closest(".spider-column");
      if (!col || !board.contains(col)) return null;
      const index = Number(col.dataset.column);
      const row = target.closest(".spider-card")?.dataset.row;
      return [
        index,
        row === undefined ? state.columns[index].length - 1 : Number(row),
      ];
    }
    function activate(col, row) {
      if (blocked() || paused || won()) return;
      focusColumn = col;
      focusRow = row;
      if (selected && commit([...selected, col])) return;
      const same = selected?.[0] === col && selected[1] === row;
      clearInput();
      if (!same && rules.movable(state, col, row)) selected = [col, row];
      render();
      focusCard();
    }
    function focusCard() {
      columns[focusColumn].children[Math.max(0, focusRow)]?.focus();
    }
    function paintFoundation(count, arrivingCard) {
      const suit =
        arrivingCard === undefined
          ? state.runs[count - 1]
          : rules.suit(arrivingCard, state.level);
      const value =
        arrivingCard === undefined ? "K" : ranks[rules.rank(arrivingCard)];
      foundations.replaceChildren();
      if (suit !== undefined)
        WorkTimeApp.games.renderPlayingCard(
          foundations,
          value,
          suits[suit],
          true,
        );
      foundations.classList.toggle("is-filled", suit !== undefined);
      foundations.classList.toggle("red", suit % 2 === 1);
      foundations.style.setProperty(
        "--depth",
        String(Math.min(3, Math.max(0, count - 1))),
      );
      meters.runs.value.textContent = count + " / 8";
    }
    function ghost(card, rect, origin) {
      const copy = card.cloneNode(true);
      copy.classList.add("spider-ghost");
      copy.tabIndex = -1;
      Object.assign(copy.style, {
        left: rect.left - origin.left + "px",
        top: rect.top - origin.top + "px",
        width: rect.width + "px",
        height: rect.height + "px",
      });
      layer.append(copy);
      return copy;
    }
    function stopPresentation() {
      if (!presentation) return;
      const batch = presentation;
      presentation = null;
      batch.effect?.cancel();
      batch.copy?.remove();
      for (const el of batch.hidden) el.classList.remove("in-flight");
    }
    // Store the final game immediately. Only this temporary view visits the
    // position between landing a card and collecting the resulting run.
    async function present(dealt, groups) {
      if ((!dealt.length && !groups.length) || blocked() || paused) return;
      const batch = { effect: null, copy: null, hidden: new Set() };
      let completed = state.runs.length - groups.length;
      const focusAfterMotion = board.contains(document.activeElement);
      presentation = batch;
      if (groups.length) {
        const piles = state.columns.map((col) => [...col]);
        const hidden = [...state.hidden];
        for (const group of [...groups].reverse()) {
          piles[group.column].push(...group.cards);
          hidden[group.column] = group.hidden;
        }
        renderBoard(piles, hidden);
        paintFoundation(completed);
        result.hidden = true;
      }
      const elements = new Map();
      for (const column of columns)
        for (const card of column.children)
          elements.set(Number(card.dataset.card), card);
      function hide(card) {
        card.classList.add("in-flight");
        batch.hidden.add(card);
      }
      function fly(card, collecting, duration) {
        const rect = card.getBoundingClientRect();
        const pile = (
          collecting ? foundations : stockArt
        ).getBoundingClientRect();
        const dx = pile.left - rect.left,
          dy = pile.top - rect.top;
        const sx = pile.width / Math.max(1, rect.width),
          sy = pile.height / Math.max(1, rect.height);
        const atPile = {
          transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`,
        };
        const atColumn = { transform: "none" };
        batch.copy = ghost(card, rect, layer.getBoundingClientRect());
        batch.copy.classList.remove("in-flight");
        batch.effect = WorkTimeApp.ui.animationCompat.animateHeld(
          batch.copy,
          collecting ? [atColumn, atPile] : [atPile, atColumn],
          { duration, easing: "cubic-bezier(.22,.7,.2,1)", fill: "both" },
        );
        return batch.effect.finished;
      }
      function land() {
        batch.effect.cancel();
        batch.copy.remove();
        batch.effect = batch.copy = null;
      }
      for (const id of dealt) hide(elements.get(id));
      for (const id of dealt) {
        const card = elements.get(id);
        await fly(card, false, dealt.length > 10 ? 65 : 115);
        if (presentation !== batch) return;
        land();
        card.classList.remove("in-flight");
        batch.hidden.delete(card);
      }
      for (const group of groups) {
        // Lift from the exposed ace down to the king, leaving the rest in place.
        for (let i = group.cards.length - 1; i >= 0; i--) {
          const id = group.cards[i],
            card = elements.get(id);
          hide(card);
          await fly(card, true, 95);
          if (presentation !== batch) return;
          land();
          if (i === 0) completed++;
          paintFoundation(completed, id);
        }
      }
      stopPresentation();
      if (groups.length) {
        render();
        if (won()) resultView.focus("again");
        else if (focusAfterMotion) focusCard();
      }
    }
    function renderBoard(piles = state.columns, hidden = state.hidden) {
      const focused = state.columns[focusColumn];
      focusRow = focused.length
        ? Math.max(
            state.hidden[focusColumn],
            Math.min(focusRow, focused.length - 1),
          )
        : -1;
      board.inert = paused || blocked() || won();
      board.setAttribute("aria-label", t("name"));
      for (const [i, col] of columns.entries()) {
        const cards = piles[i];
        col.style.setProperty("--backs", String(hidden[i]));
        col.style.setProperty(
          "--face-gaps",
          String(Math.max(1, cards.length - hidden[i] - 1)),
        );
        col.replaceChildren();
        col.classList.toggle(
          "is-target",
          !!selected && rules.canMove(state, ...selected, i),
        );
        for (let j = 0; j < Math.max(1, cards.length); j++) {
          const down = j < hidden[i],
            empty = !cards.length;
          const card = node(col, down ? "span" : "button", "spider-card");
          card.dataset.row = String(empty ? -1 : j);
          if (!empty) card.dataset.card = String(cards[j]);
          if (down) {
            card.classList.add("spider-back", "poker-back");
            card.setAttribute("aria-hidden", "true");
            continue;
          }
          card.type = "button";
          card.tabIndex =
            focusColumn === i && (empty || focusRow === j) ? 0 : -1;
          const picked = selected?.[0] === i && j >= selected[1];
          card.classList.toggle("is-selected", !!picked);
          card.setAttribute("aria-pressed", String(!!picked));
          if (empty) {
            card.classList.add("spider-empty");
            card.setAttribute("aria-label", t("empty", { n: i + 1 }));
            continue;
          }
          const suit = rules.suit(cards[j], state.level);
          const symbol = suits[suit],
            value = ranks[rules.rank(cards[j])];
          card.classList.add("poker-card");
          card.classList.toggle("red", suit % 2 === 1);
          card.classList.toggle("is-movable", rules.movable(state, i, j));
          WorkTimeApp.games.renderPlayingCard(card, value, symbol, true);
          card.setAttribute(
            "aria-label",
            t("card", { n: i + 1, card: value + symbol }),
          );
        }
      }
    }
    function render() {
      if (disposed || signal.aborted) return;
      stopPresentation();
      renderBoard();
      legend.textContent = WorkTimeApp.i18n.t("games.memory.difficulty");
      choices.forEach((b, i) => {
        b.textContent = t("level" + rules.levels[i]);
        b.setAttribute("aria-pressed", String(rules.levels[i] === state.level));
      });
      for (const [id, meter] of Object.entries(meters))
        meter.label.textContent = t(id);
      meters.moves.value.textContent = String(state.path.length);
      meters.time.value.textContent = clockText();
      stockText.textContent = t("stock", { n: state.stock.length / 10 });
      stock.disabled = paused || !state.stock.length || won();
      paintFoundation(state.runs.length);
      stockArt.style.setProperty(
        "--depth",
        String(Math.max(0, state.stock.length / 10 - 1)),
      );
      undo.textContent = t("undo");
      undo.disabled = paused || !state.path.length;
      pause.textContent = common(paused ? "resume" : "pause");
      pause.disabled = won();
      restart.textContent = common("restart");
      message.textContent = showFillNotice ? t("fill") : "";
      warning.hidden = !failed;
      warning.textContent = failed
        ? WorkTimeApp.i18n.t("games.memory.saveFailed")
        : "";
      paintPause(paused, common("paused"));
      cover.hidden = !paused;
      result.hidden = !won();
      if (won())
        resultView.display({
          title: t("won"),
          detail: t("summary", { n: state.path.length, time: clockText() }),
          confirming: false,
          actions: [{ id: "again", label: common("again") }],
        });
      clock();
    }
    listen(board, "keydown", (e) => {
      const pos = position(e.target);
      if (!pos || presentation || blocked() || paused || won()) return;
      if (dragging && e.key !== "Escape") return;
      const [col, row] = pos;
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        activate(col, row);
        return;
      }
      if (e.key === "Escape") {
        clearInput();
        e.stopPropagation();
      } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        focusColumn = Math.max(
          0,
          Math.min(9, col + (e.key === "ArrowLeft" ? -1 : 1)),
        );
        focusRow = state.columns[focusColumn].length - 1;
      } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        focusColumn = col;
        focusRow = row + (e.key === "ArrowUp" ? -1 : 1);
      } else return;
      e.preventDefault();
      renderBoard();
      focusCard();
    });
    function endDrag() {
      if (!dragging) return;
      const drag = dragging;
      dragging = null;
      if (board.hasPointerCapture(drag.id))
        board.releasePointerCapture(drag.id);
      for (const { card, copy } of drag.stack) {
        card.classList.remove("in-flight");
        copy.remove();
      }
      for (const col of columns) col.classList.remove("is-target");
    }
    listen(board, "pointerdown", (e) => {
      const pos = position(e.target);
      if (
        e.button !== 0 ||
        e.isPrimary === false ||
        dragging ||
        presentation ||
        blocked() ||
        paused ||
        won() ||
        !pos ||
        !e.target.closest(".spider-card") ||
        !rules.movable(state, ...pos)
      )
        return;
      e.preventDefault();
      clearInput();
      [focusColumn, focusRow] = pos;
      focusCard();
      board.setPointerCapture(e.pointerId);
      dragging = {
        id: e.pointerId,
        pos,
        x: e.clientX,
        y: e.clientY,
        stack: [],
      };
    });
    listen(board, "pointermove", (e) => {
      if (!dragging || dragging.id !== e.pointerId) return;
      const dx = e.clientX - dragging.x,
        dy = e.clientY - dragging.y;
      if (!dragging.stack.length) {
        if (Math.hypot(dx, dy) < 4) return;
        const [col, row] = dragging.pos;
        const origin = layer.getBoundingClientRect();
        dragging.stack = Array.from(columns[col].children)
          .slice(row)
          .map((card) => {
            const copy = ghost(card, card.getBoundingClientRect(), origin);
            card.classList.add("in-flight");
            return { card, copy };
          });
        columns.forEach((el, i) =>
          el.classList.toggle("is-target", rules.canMove(state, col, row, i)),
        );
      }
      for (const { copy } of dragging.stack)
        copy.style.transform = "translate(" + dx + "px," + dy + "px)";
      const bounds = scroll.getBoundingClientRect();
      if (e.clientX < bounds.left + 20) scroll.scrollLeft -= 12;
      if (e.clientX > bounds.right - 20) scroll.scrollLeft += 12;
      if (e.clientY < bounds.top + 20) scroll.scrollTop -= 12;
      if (e.clientY > bounds.bottom - 20) scroll.scrollTop += 12;
    });
    listen(board, "pointerup", (e) => {
      if (!dragging || dragging.id !== e.pointerId) return;
      const { pos, stack } = dragging;
      const to = position(document.elementFromPoint(e.clientX, e.clientY));
      endDrag();
      if (
        stack.length &&
        to &&
        !blocked() &&
        !paused &&
        commit([...pos, to[0]])
      )
        return;
      render();
      focusCard();
    });
    for (const event of ["pointercancel", "lostpointercapture"])
      listen(board, event, (e) => {
        if (dragging?.id === e.pointerId) {
          endDrag();
          render();
        }
      });
    function park() {
      stopClock();
      if (started && !won()) paused = true;
      clearInput();
      save();
      render();
    }
    listen(document, "worktime:languagechange", () => {
      clearInput();
      help.refresh();
      render();
    });
    listen(document, "visibilitychange", () => {
      if (document.hidden) park();
    });
    listen(window, "blur", park);
    listen(window, "pagehide", park);
    render();
    if (fresh) present(state.deck.slice(0, 54), []);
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
        endDrag();
        stopPresentation();
        stopClock();
        save();
        root.remove();
        container.classList.remove("game-content-spider");
      },
    };
  },
});
