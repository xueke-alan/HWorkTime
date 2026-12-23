"use strict";

WorkTimeApp.games.createRummikubHistoryView = function ({
  parent,
  signal,
  onClose,
  botName,
}) {
  const G = WorkTimeApp.games;
  const R = G.rummikubRules;
  const store = WorkTimeApp.services.rummikubHistory;
  const t = (key) => WorkTimeApp.i18n.t("games.rummikub." + key);
  const root = document.createElement("section");
  root.className = "game-rummikub tm-history";
  parent.append(root);
  let generation = 0,
    timer,
    cursor,
    match,
    step = 0,
    seat = -1,
    speed = 1;
  const node = (host, tag, label, cls) => {
    const el = document.createElement(tag);
    if (label) el.textContent = label;
    if (cls) el.className = cls;
    host.append(el);
    return el;
  };
  function button(host, key, click, disabled = false) {
    const el = node(host, "button", t(key), "game-button");
    el.type = "button";
    el.disabled = disabled;
    el.onclick = click;
    return el;
  }
  function stop() {
    clearInterval(timer);
    timer = null;
  }
  function close() {
    stop();
    generation++;
    root.remove();
    onClose();
  }
  const title = node(root, "header", null, "tm-history-header");
  button(title, "backRoom", close).focus({ preventScroll: true });
  node(title, "h2", t("history"));
  const content = node(root, "div", null, "tm-history-content");
  const status = node(root, "p", null, "tm-history-status");
  status.setAttribute("role", "status");
  function failure() {
    status.textContent = t("historyError");
  }
  function download(value, name) {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(value)], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function list(append = false) {
    stop();
    match = null;
    const ticket = append ? generation : ++generation;
    if (!append) {
      cursor = null;
      content.replaceChildren();
    }
    status.textContent = "";
    try {
      const rows = await store.list(cursor);
      if (ticket !== generation || signal.aborted) return;
      if (!append) {
        const controls = node(content, "div", null, "tm-history-controls");
        button(controls, "historyExport", async () => {
          try {
            download(await store.capture(), "rummikub-history.json");
          } catch {
            failure();
          }
        });
        const input = node(controls, "input");
        input.type = "file";
        input.accept = ".json";
        input.hidden = true;
        button(controls, "historyImport", () => input.click());
        input.onchange = async () => {
          try {
            await store.merge(JSON.parse(await input.files[0].text()));
            await list();
          } catch {
            failure();
          }
        };
      }
      for (const row of rows) {
        const item = node(content, "article", null, "tm-history-match");
        const names = row.result.scores.map(
          (_, i) => row.names[i] ?? botName(i - row.names.length + 1),
        );
        node(item, "strong", names.join(" · "));
        node(item, "time", new Date(row.completedAt).toLocaleString());
        node(
          item,
          "span",
          names.map((name, i) => `${name} ${row.result.scores[i]}`).join(" · "),
        );
        button(item, "historyReplay", async () => {
          try {
            const next = await store.get(row.id);
            if (ticket !== generation || !next) return;
            match = next;
            step = 0;
            seat = -1;
            speed = 1;
            generation++;
            replay();
          } catch {
            failure();
          }
        });
        button(item, "historyDelete", async () => {
          if (!window.confirm(t("historyDeleteConfirm"))) return;
          try {
            await store.remove(row.id);
            await list();
          } catch {
            failure();
          }
        });
      }
      if (!rows.length && !append) node(content, "p", t("historyEmpty"));
      if (rows.length === 20) {
        const last = rows.at(-1);
        cursor = [last.completedAt, last.id];
        const more = button(content, "historyMore", () => {
          more.remove();
          void list(true);
        });
      }
    } catch {
      failure();
    }
  }
  function tile(host, id, faces = {}) {
    const tile = R.tiles[id];
    const el = node(host, "span", null, "tm-tile");
    el.dataset.color = tile.joker ? "joker" : R.colors[tile.color];
    el.setAttribute("role", "img");
    el.setAttribute(
      "aria-label",
      tile.joker
        ? t("historyJoker")
        : `${t(R.colors[tile.color])} ${tile.rank}`,
    );
    node(el, "span", tile.joker ? "★" : String(tile.rank), "tm-rank");
    if (tile.joker && faces[id] !== undefined) {
      const face = node(
        el,
        "span",
        String(R.rankOf(faces[id])),
        "tm-joker-face",
      );
      face.dataset.faceColor = R.colors[R.colorOf(faces[id])];
    }
    return el;
  }
  function replay() {
    if (!match || signal.aborted) return;
    const scrollTop = content.scrollTop;
    content.replaceChildren();
    const controls = node(content, "div", null, "tm-history-controls");
    button(controls, "history", () => void list());
    const end = match.steps.length - 1;
    const seek = (n) => {
      step = Math.max(0, Math.min(end, n));
      if (step === end) stop();
      replay();
    };
    button(controls, "historyPrevious", () => seek(step - 1), step === 0);
    button(controls, timer ? "historyPause" : "historyPlay", () => {
      if (timer) stop();
      else {
        if (step === end) step = 0;
        timer = setInterval(() => seek(step + 1), 1000 / speed);
      }
      replay();
    });
    button(controls, "historyNext", () => seek(step + 1), step === end);
    const range = node(controls, "input");
    range.type = "range";
    range.min = "0";
    range.max = String(end);
    range.value = String(step);
    range.setAttribute("aria-label", t("historyProgress"));
    range.onchange = () => seek(Number(range.value));
    node(controls, "span", `${step} / ${end}`);
    const speedSelect = node(controls, "select");
    speedSelect.setAttribute("aria-label", t("historySpeed"));
    for (const value of [0.5, 1, 2, 4]) {
      const opt = node(speedSelect, "option", `${value}×`);
      opt.value = String(value);
    }
    speedSelect.value = String(speed);
    speedSelect.onchange = () => {
      speed = Number(speedSelect.value);
      if (timer) {
        stop();
        timer = setInterval(() => seek(step + 1), 1000 / speed);
      }
    };
    const current = match.steps[step];
    const { deal } = current;
    const playerName = (i) =>
      match.names[i] ?? botName(i - match.names.length + 1);
    const views = node(content, "div", null, "tm-history-controls");
    for (let i = -1; i < deal.hands.length; i++) {
      const el = node(
        views,
        "button",
        i < 0 ? t("historyAll") : playerName(i),
        "game-button",
      );
      el.type = "button";
      el.setAttribute("aria-pressed", String(seat === i));
      el.onclick = () => {
        seat = i;
        replay();
      };
    }
    node(
      content,
      "p",
      `${t("historyProgress")} ${step} · ${current.operation === "start" ? t("historyStart") : `${playerName(match.steps[step - 1].deal.turn)} · ${t(current.operation)}`} · ${t("stock")} ${deal.deck.length}`,
    );
    const board = node(content, "div", null, "tm-history-board");
    const grid = node(board, "div", null, "tm-history-grid");
    const { rowOf, columnOf } = G.rummikubGrid;
    const minRow = Math.min(0, ...current.layout.map(([slot]) => rowOf(slot)));
    const minColumn = Math.min(
      0,
      ...current.layout.map(([slot]) => columnOf(slot)),
    );
    for (const [slot, id] of current.layout) {
      const element = tile(grid, id, deal.faces);
      element.style.gridRow = String(rowOf(slot) - minRow + 1);
      element.style.gridColumn = String(columnOf(slot) - minColumn + 1);
    }
    for (const [i, hand] of deal.hands.entries()) {
      const item = node(content, "section", null, "tm-history-hand");
      node(
        item,
        "h3",
        `${playerName(i)} · ${hand.length}${deal.turn === i ? " ▶" : ""}`,
      );
      if (seat === -1 || seat === i) {
        const rack = node(item, "div", null, "tm-history-tiles");
        for (const id of hand) tile(rack, id);
      }
    }
    if (step === end)
      node(
        content,
        "p",
        match.result.scores
          .map((score, i) => `${playerName(i)} ${score}`)
          .join(" · "),
      );
    content.scrollTop = scrollTop;
  }
  void list();
  signal.addEventListener(
    "abort",
    () => {
      stop();
      generation++;
      root.remove();
    },
    { once: true },
  );
  return {
    close,
    pause() {
      stop();
      if (match) replay();
    },
  };
};
