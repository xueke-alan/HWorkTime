"use strict";
// Pack tubes in short, staggered stacks. Shorter stacks can slide into the
// space between their neighbours while keeping a clear lane for each tube.
WorkTimeApp.games.ballSortLayout = function (count, width, height, seed) {
  const size = Math.max(
    44,
    Math.min(count >= 20 ? 46 : 50, Math.floor(height / 11)),
  );
  const pitchX = size + 16;
  const pitchY = size * 3.7 + 36;
  const fit = Math.max(1, Math.floor((width - 12) / pitchX));
  const preferred =
    count <= 9 ? count : Math.ceil(count / (count <= 18 ? 1.6 : 2.45));
  let columns = Math.min(preferred, fit);
  if (columns > 2 && count > columns && count % columns === 0) columns--;
  const tallest = Math.ceil(count / columns);
  const fieldWidth = Math.min(width, columns * pitchX + 12);
  const headroom = size + 8;
  const stagger = size * 1.35;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  // Stratified offsets keep even small puzzles from accidentally lining up.
  const bands = Array.from({ length: columns }, (_, i) => i);
  for (let i = columns - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [bands[i], bands[j]] = [bands[j], bands[i]];
  }
  const phase = Math.floor(random() * columns);
  const points = [];
  for (let col = 0; col < columns; col++) {
    const k = (col + phase) % columns;
    const length =
      Math.floor(((k + 1) * count) / columns) -
      Math.floor((k * count) / columns);
    const offset = (bands[col] + 0.2 + 0.6 * random()) / columns;
    const top = headroom + offset * (stagger + (tallest - length) * pitchY);
    const left = (fieldWidth - (columns * pitchX - 16)) / 2 + col * pitchX;
    for (let i = 0; i < length; i++) {
      points.push({
        x: left + (random() - 0.5) * 5,
        y: top + i * pitchY + (random() - 0.5) * 4,
      });
    }
  }
  const left = Math.min(...points.map((p) => p.x));
  const right = Math.max(...points.map((p) => p.x)) + size;
  const top = Math.min(...points.map((p) => p.y));
  const bottom = Math.max(...points.map((p) => p.y)) + size * 3.7 + 18;
  const boardWidth = Math.max(width, right - left + 12);
  const boardHeight = Math.max(height, bottom - top + headroom + 8);
  const dx = (boardWidth - (right - left)) / 2 - left;
  const dy = Math.max(headroom, (boardHeight - (bottom - top)) / 2) - top;
  return {
    size,
    width: boardWidth,
    height: boardHeight,
    points: points.map(({ x, y }) => ({ x: x + dx, y: y + dy })),
  };
};
// Keep vertical motion inside each tube and round the turn above its rim.
WorkTimeApp.games.ballSortFlight = function (
  start,
  end,
  source,
  target,
  board,
  interrupted,
) {
  const diameter = end.width;
  const dx = end.left - start.left;
  const near = (x, y) => Math.abs(x - y) < diameter * 0.2;
  const sourceX = source.left + (source.width - diameter) / 2;
  const entry = target.top - diameter - 4;
  const exit =
    interrupted && !near(start.left, sourceX)
      ? start.top
      : Math.min(start.top, source.top - diameter - 4);
  const points = [];
  let length = 0;
  function point(x, y, easing = "linear") {
    const last = points.at(-1);
    if (last) {
      const distance = Math.hypot(x - last.x, y - last.y);
      if (distance < 0.001) return;
      length += distance;
    }
    points.push({ x, y, length, easing });
  }
  point(start.left, start.top, "cubic-bezier(.32,.04,.70,.60)");
  const alreadyEntering =
    interrupted &&
    near(start.left, end.left) &&
    start.top >= entry &&
    start.top <= end.top;
  if (!alreadyEntering) {
    point(start.left, exit);
    const arch = Math.min(diameter * 1.5, diameter * 0.48 + Math.abs(dx) * 0.1);
    const ceiling = board.top + 3;
    const controlA = Math.max(ceiling, exit - arch);
    const controlB = Math.max(ceiling, entry - arch);
    // When tubes are stacked, swing into the open side of the board.
    const roomLeft = Math.min(start.left, end.left) - board.left;
    const roomRight = board.right - Math.max(start.left, end.left) - diameter;
    const swing =
      Math.max(0, 1 - Math.abs(dx) / diameter) *
      Math.min(diameter * 1.35, Math.max(0, roomLeft, roomRight)) *
      (roomRight >= roomLeft ? 1 : -1);
    for (let i = 1; i <= 20; i++) {
      const t = i / 20,
        u = 1 - t;
      point(
        start.left +
          dx * t * t * (3 - 2 * t) +
          swing * Math.sin(Math.PI * t) ** 2,
        u ** 3 * exit +
          3 * u * t * (u * controlA + t * controlB) +
          t ** 3 * entry,
      );
    }
  }
  point(end.left, end.top);
  const travel = Math.min(495, 110 + length * 0.63);
  const rebound = Math.min(3, diameter * 0.075, length * 0.045);
  const duration = travel + 92;
  const frame = (x, y, offset, easing) => ({
    transform: `translate(${x - end.left}px, ${y - end.top}px)`,
    offset,
    easing,
  });
  const frames = points.map((p) =>
    frame(
      p.x,
      p.y,
      length ? (p.length / length) * (travel / duration) : 0,
      p.easing,
    ),
  );
  frames.at(-1).easing = "ease-out";
  frames.push(
    frame(end.left, end.top - rebound, (travel + 39) / duration, "ease-in-out"),
  );
  frames.push(frame(end.left, end.top, 1, "linear"));
  return { frames, duration };
};
WorkTimeApp.games.register({
  id: "game-ball-sort",
  nameKey: "games.ballSort.name",
  descriptionKey: "games.ballSort.description",
  icon: "game-ball-sort",
  create({ container, signal }) {
    const games = WorkTimeApp.games,
      rules = games.ballSortRules;
    const levels = WorkTimeApp.data.ballSort;
    const archive = WorkTimeApp.services.gameArchive;
    const storage = archive.session(),
      key = archive.keys["game-ball-sort"];
    const t = (name, args) =>
      WorkTimeApp.i18n.t("games.ballSort." + name, args);
    const common = (name, args) =>
      WorkTimeApp.i18n.t("games.lights." + name, args);
    const codes = "ABCDEFGHIJKLMNOPQRSTUVWXYZabc";
    const marks = [
      "star",
      "game-gem-match",
      "adjust",
      "sort-triangle",
      "heart",
      "add",
      "sort-square",
      "dark-mode",
      "sort-spark",
      "sort-pentagon",
      "game-garden",
      "sun",
    ];
    const tones = [
      "#f2be41",
      "#e685bc",
      "#46c7d4",
      "#5bb675",
      "#f47b79",
      "#f89a43",
      "#679de6",
      "#b187de",
      "#a9c94a",
      "#c49570",
      "#d6ddea",
      "#72a6a7",
      "#f3de87",
      "#e4a3a3",
      "#79ddc2",
      "#94c57e",
      "#e96d96",
      "#efb77c",
      "#87c4ef",
      "#cf9ede",
      "#c7d186",
      "#dca980",
      "#b6bfda",
      "#72bdab",
      "#e2b451",
      "#bb98db",
      "#95cce1",
      "#daa4cb",
      "#94b3d1",
    ];
    let data = rules.fresh(),
      failed = false;
    try {
      const raw = storage.getItem(key);
      if (raw !== null)
        data = archive.normalize("game-ball-sort", JSON.parse(raw));
    } catch {
      failed = true;
    }
    let level = levels.find((entry) => entry.id === data.current);
    let choosing = !level,
      selected = -1,
      paused = false,
      disposed = false;
    function readDraft() {
      const draft = data.drafts[level.id];
      if (!draft) return rules.create(level);
      const state = rules.replay(level, draft.path);
      state.revealed = [...draft.revealed];
      return state;
    }
    let state = level && readDraft();
    function node(parent, tag, className = "") {
      const el = WorkTimeApp.ui.native.createElement(tag);
      el.className = className;
      parent.append(el);
      return el;
    }
    function button(parent, run, className = "game-button") {
      const el = node(parent, "button", className);
      el.type = "button";
      el.addEventListener(
        "click",
        () => {
          if (!paused && !disposed) run();
        },
        { signal },
      );
      return el;
    }
    const root = node(container, "section", "game-ball-sort game-session");
    const catalog = games.createLevelPage(root, "ball-sort-levels", signal);
    const chapters = Array.from({ length: rules.chapterCount }, (_, i) => {
      const el = button(catalog.categories, () => {
        data.chapter = i;
        save();
        render();
      });
      el.setAttribute("aria-controls", catalog.entries.id);
      return el;
    });
    const grid = node(catalog.entries, "div", "game-level-grid");
    const cards = levels.map((entry) => button(grid, () => openLevel(entry)));
    const play = node(root, "div", "ball-sort-play");
    const court = node(play, "div", "ball-sort-court");
    const scroller = node(court, "div", "ball-sort-scroller");
    const board = node(scroller, "div", "ball-sort-board");
    board.setAttribute("role", "group");
    const rail = node(play, "aside", "ball-sort-rail");
    const header = node(rail, "header", "ball-sort-header");
    const heading = node(header, "div", "ball-sort-heading");
    const tierLabel = node(heading, "span");
    const title = node(heading, "h3");
    const stats = node(header, "dl", "ball-sort-stats");
    function stat() {
      const item = node(stats, "div");
      return [node(item, "dt"), node(item, "dd")];
    }
    const moves = stat(),
      best = stat();
    const cover = node(rail, "div", "ball-sort-cover");
    const resultHost = node(cover, "div", "ball-sort-result");
    const result = WorkTimeApp.ui.mountGameResult(resultHost, signal);
    const footer = node(rail, "div", "ball-sort-footer");
    const hint = node(footer, "p", "ball-sort-hint");
    const controls = node(footer, "div", "ball-sort-controls");
    const choose = button(controls, showChooser);
    const undo = button(controls, () => {
      const last = state.path.at(-1);
      if (last) transfer(last[1], last[0], true);
    });
    const restart = button(controls, () => prompt.open(restart));
    const help = games.createHelp({
      root,
      controls,
      signal,
      text: () => t("help"),
    });
    const prompt = games.createRestartPrompt({
      host: court,
      signal,
      labels: () => ({
        title: t("confirm"),
        cancel: common("cancel"),
        accept: common("restart"),
      }),
      onConfirm: reset,
    });
    const warning = node(root, "p", "ball-sort-warning");
    warning.setAttribute("role", "status");
    function save() {
      if (level)
        data.drafts[level.id] = { path: state.path, revealed: state.revealed };
      data.current = choosing ? null : level.id;
      try {
        storage.setItem(key, JSON.stringify(data));
        failed = false;
      } catch {
        failed = true;
      }
    }
    function showChooser() {
      stopFlight();
      choosing = true;
      selected = -1;
      save();
      render();
      chapters[data.chapter].focus();
    }
    function openLevel(entry) {
      stopFlight();
      level = entry;
      data.chapter = rules.chapterFor(levels.indexOf(level));
      choosing = false;
      selected = -1;
      state = readDraft();
      save();
      render();
      focusPlay();
    }
    function focusPlay() {
      if (rules.won(level, state)) result.focus("ball-sort", "continue");
      else board.firstElementChild?.focus({ preventScroll: true });
    }
    function reset() {
      stopFlight();
      state = rules.create(level);
      selected = -1;
      save();
      render();
      focusPlay();
    }
    function selectTube(index) {
      if (choosing || prompt.isOpen() || rules.won(level, state)) return;
      if (selected !== -1 && rules.canMove(level, state, selected, index)) {
        transfer(selected, index, false);
      } else {
        selected = index !== selected && state.tubes[index].length ? index : -1;
        paintBoard();
      }
    }
    let flight;
    function stopFlight() {
      if (!flight) return;
      flight.animation.cancel();
      flight.tube.classList.remove("is-receiving");
      flight = null;
    }
    function transfer(from, to, backward) {
      // Sample before cancelling so an immediate undo takes off from the visible ball.
      const source = board.children[from],
        target = board.children[to];
      const start = source.lastElementChild.getBoundingClientRect();
      const interrupted = flight?.tube === source;
      stopFlight();
      if (!(backward ? rules.undo(state) : rules.move(level, state, from, to)))
        return;
      selected = -1;
      const won = rules.won(level, state),
        record = data.completed[level.id];
      if (won && (!record || state.path.length < record.length))
        data.completed[level.id] = state.path.slice();
      save();
      target.classList.add("is-receiving");
      render();
      const ball = target.lastElementChild,
        end = ball.getBoundingClientRect();
      if (end.width && end.height) {
        const { frames, duration } = games.ballSortFlight(
          start,
          end,
          source.getBoundingClientRect(),
          target.getBoundingClientRect(),
          board.getBoundingClientRect(),
          interrupted,
        );
        const animation = WorkTimeApp.ui.animationCompat.animate(ball, frames, {
          duration,
          fill: "both",
        });
        flight = { tube: target, animation };
        animation.finished.then(() => {
          if (flight?.animation === animation) stopFlight();
        });
      } else target.classList.remove("is-receiving");
      if (won) focusPlay();
    }
    let lastLayout = "";
    function layoutBoard() {
      if (!level || choosing || !play.clientWidth || !play.clientHeight) return;
      const width = scroller.clientWidth;
      const height = scroller.clientHeight;
      if (!width || !height) return;
      const key = [level.id, width, height].join("/");
      if (key === lastLayout) return;
      stopFlight();
      const layout = games.ballSortLayout(
        board.children.length,
        width,
        height,
        Number(level.id.slice(3)),
      );
      board.style.setProperty("--tube-width", layout.size + "px");
      board.style.width = layout.width + "px";
      board.style.height = layout.height + "px";
      layout.points.forEach(({ x, y }, i) => {
        board.children[i].style.left = x + "px";
        board.children[i].style.top = y + "px";
      });
      lastLayout = key;
    }
    const observer = new ResizeObserver(layoutBoard);
    observer.observe(play);
    observer.observe(scroller);
    function paintBoard() {
      if (board.dataset.level !== level.id) {
        board.dataset.level = level.id;
        lastLayout = "";
        scroller.scrollTop = 0;
        board.replaceChildren();
        state.tubes.forEach((_, i) => {
          const el = node(board, "button", "ball-sort-tube");
          el.type = "button";
          el.dataset.tube = String(i);
          el.dataset.number = String(i + 1);
        });
      }
      layoutBoard();
      const names = t("colors").split("|");
      board.setAttribute("aria-label", t("name"));
      for (const [i, tube] of state.tubes.entries()) {
        const el = board.children[i],
          labels = [];
        let allVisible = true;
        el.setAttribute("aria-pressed", String(selected === i));
        el.dataset.target = String(
          selected !== -1 && rules.canMove(level, state, selected, i),
        );
        while (el.children.length > tube.length) el.lastElementChild.remove();
        for (const [slot, id] of tube.entries()) {
          const ball = el.children[slot] || node(el, "span", "ball-sort-ball");
          ball.setAttribute("aria-hidden", "true");
          const known =
            !level.hidden.includes(id) || state.revealed.includes(id);
          ball.classList.toggle("is-hidden", !known);
          if (known) {
            const c = codes.indexOf(rules.color(level, id));
            ball.style.setProperty("--ball-tone", tones[c]);
            if (ball.dataset.mark !== String(c)) {
              if (c < marks.length)
                ball.replaceChildren(games.createIcon(marks[c]));
              else ball.textContent = String(c - marks.length + 1);
              ball.dataset.mark = String(c);
            }
            labels.push(
              c < marks.length
                ? names[c]
                : t("numbered", { n: c - marks.length + 1 }),
            );
          } else {
            allVisible = false;
            ball.style.removeProperty("--ball-tone");
            delete ball.dataset.mark;
            ball.textContent = "?";
            labels.push("?");
          }
        }
        el.classList.toggle(
          "is-sorted",
          allVisible && rules.sorted(level, tube),
        );
        el.setAttribute(
          "aria-label",
          t("tube", {
            n: i + 1,
            balls: labels.reverse().join(" · ") || t("empty"),
          }),
        );
      }
    }
    board.addEventListener(
      "click",
      (event) => {
        const tube = event.target.closest("[data-tube]");
        if (tube && !paused && !disposed) selectTube(Number(tube.dataset.tube));
      },
      { signal },
    );
    board.addEventListener(
      "keydown",
      (event) => {
        if (paused || disposed || !event.target.closest("[data-tube]")) return;
        const i = Number(event.target.closest("[data-tube]").dataset.tube);
        let dest = i;
        const direction = {
          ArrowLeft: [-1, 0],
          ArrowRight: [1, 0],
          ArrowUp: [0, -1],
          ArrowDown: [0, 1],
        }[event.key];
        if (direction) {
          const origin = board.children[i];
          let best = Infinity;
          for (const tube of board.children) {
            const dx = tube.offsetLeft - origin.offsetLeft,
              dy = tube.offsetTop - origin.offsetTop;
            const along = dx * direction[0] + dy * direction[1];
            if (along <= 0) continue;
            const across = Math.abs(dx * direction[1] - dy * direction[0]);
            const score = along + 2 * across + (across * across) / along;
            if (score < best) {
              best = score;
              dest = Number(tube.dataset.tube);
            }
          }
        } else if (event.key === "Home") dest = 0;
        else if (event.key === "End") dest = board.children.length - 1;
        else if (event.key === "Escape") {
          selected = -1;
          paintBoard();
        } else return;
        event.preventDefault();
        board.children[dest].focus();
      },
      { signal },
    );
    function render() {
      help.refresh();
      warning.textContent = failed ? common("saveFailed") : "";
      warning.hidden = !failed;
      catalog.page.hidden = !choosing;
      play.hidden = choosing;
      if (choosing) {
        catalog.refresh();
        catalog.setReturn(
          level
            ? () => {
                if (!paused && !disposed) openLevel(level);
              }
            : null,
        );
        catalog.selectCategory(data.chapter, data.chapter);
        chapters.forEach((el, i) => {
          el.textContent = t("tier" + i);
          el.setAttribute("aria-pressed", String(data.chapter === i));
        });
        cards.forEach((el, i) => {
          el.hidden = rules.chapterFor(i) !== data.chapter;
          if (el.hidden) return;
          const id = levels[i].id,
            draft = data.drafts[id];
          games.paintLevelCard(el, {
            number: i + 1,
            label: common("level", { number: i + 1 }),
            complete: !!data.completed[id],
            draft: !!(draft?.path.length || draft?.revealed.length),
            current: level?.id === id,
          });
        });
        return;
      }
      const index = levels.indexOf(level),
        won = rules.won(level, state);
      title.textContent = common("level", { number: index + 1 });
      tierLabel.textContent = t("tier" + rules.chapterFor(index));
      moves[0].textContent = common("moves");
      moves[1].textContent = String(state.path.length);
      best[0].textContent = common("bestMoves");
      best[1].textContent = data.completed[level.id]?.length ?? "—";
      choose.textContent = common("choose");
      undo.textContent = common("undo");
      undo.disabled = !state.path.length || won;
      restart.textContent = common("restart");
      hint.textContent = t("hint");
      paintBoard();
      board.inert = won;
      cover.hidden = !won;
      if (won) {
        const next = levels[index + 1];
        result.update({
          game: "ball-sort",
          title: t("won"),
          detail: common("recordMoves", { count: state.path.length }),
          actions: [
            {
              id: "again",
              label: common("again"),
              run: () => {
                if (!paused && !disposed) reset();
              },
            },
            {
              id: "continue",
              label: common(next ? "next" : "choose"),
              run: () => {
                if (!paused && !disposed) {
                  if (next) openLevel(next);
                  else showChooser();
                }
              },
            },
          ],
        });
      }
    }
    document.addEventListener("worktime:languagechange", render, { signal });
    function dispose() {
      stopFlight();
      observer.disconnect();
      disposed = true;
    }
    signal.addEventListener("abort", dispose, { once: true });
    render();
    return {
      pause() {
        stopFlight();
        paused = true;
      },
      resume() {
        paused = false;
      },
      dispose,
    };
  },
});
