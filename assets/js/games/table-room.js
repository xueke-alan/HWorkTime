"use strict";
WorkTimeApp.games.createTableRoom = function (id, { container, signal }) {
  const G = WorkTimeApp.games;
  const rules = G.tableRules(id);
  const game = G.createTableProtocol(id, rules);
  const tr = (key, args) => WorkTimeApp.i18n.t("games." + key, args);
  const text = (key, args) => tr("table." + key, args);
  const node = (parent, tag, cls, value) => {
    const el = WorkTimeApp.ui.native.createElement(tag);
    el.className = cls;
    if (value != null) el.textContent = value;
    parent.append(el);
    return el;
  };
  const root = node(container, "section", "game-session game-table-room");
  const catalog = G.createGameSetup({
    container: root,
    id: "online-table-" + id,
    signal,
    canInteract: () => !paused && !signal.aborted,
  });
  const table = node(root, "section", "table-game");
  table.dataset.table = id;
  let players = 2,
    seats = rules.fixed ? rules.max : 2,
    paused = false,
    position,
    draft,
    timer,
    concealed;
  const count = (n) => tr("chineseCheckers.players", { count: n });
  const bot = (n) => tr("uno.bot", { n });
  const name = (i) => online.names[i] ?? bot(i - online.names.length + 1);
  function configText(c) {
    const description = [count(c.players)];
    if (c.seats > c.players) description.push("+ " + bot(c.seats - c.players));
    if (id === "mahjong") description.push(tr("mahjong.hongzhong"));
    if (rules.bots) description.push(text("single"));
    return description.join(" · ");
  }
  function field(key, label, min, value, onChange) {
    return {
      id: key,
      label,
      value,
      options: game.sides
        .map((i) => i + 1)
        .filter((n) => n >= min)
        .map((n) => ({ id: key + "-" + n, value: n, label: count(n) })),
      onChange(n) {
        onChange(n);
        render();
      },
    };
  }
  const online = G.createBoardOnline({
    game,
    catalog,
    signal,
    render,
    active: () => !paused,
    sideName: (i) => "#" + (i + 1),
    labels: {
      onlineHelp: () =>
        [
          id === "mahjong" ? tr("mahjong.hongzhong") : null,
          rules.bots ? text("single") : null,
          text("help"),
        ]
          .filter(Boolean)
          .join(" · "),
      onlineStatusRoomFull: () => tr("aeroplane.roomFull"),
      onlineStatusWaitingForReturn: () => tr("aeroplane.waitingReturn"),
      onlineStatusBothPresent: () => tr("aeroplane.allPresent"),
      onlineStatusWaitingPlayer: () => tr("aeroplane.waitingPlayers"),
      onlineStatusYourTurn: () =>
        id === "twenty-four"
          ? tr("twentyFour.choose")
          : tr("gomoku.boardStatusYourTurn"),
    },
    fields: () => [
      field("players", tr("aeroplane.onlinePlayers"), 2, players, (n) => {
        players = n;
        seats = rules.bots ? Math.max(seats, n) : n;
      }),
      ...(!rules.fixed && rules.bots
        ? [
            field("seats", tr("uno.players"), players, seats, (n) => {
              seats = n;
            }),
          ]
        : []),
    ],
    getConfig: () => ({ players, seats }),
    ruleName: configText,
    mount({ position: next }) {
      update(next);
      return () => {
        clearTimeout(timer);
        position = draft = null;
      };
    },
    onMove(_, next) {
      update(next);
    },
  });
  function reset() {
    draft = {
      chosen: [],
      moves: [],
      groups: position.board?.map((group) => group.slice()),
      hand: position.hand?.slice(),
    };
  }
  function update(next) {
    clearTimeout(timer);
    position = next;
    reset();
    concealed = false;
    if (next.reveal)
      timer = setTimeout(() => {
        concealed = true;
        if (!signal.aborted && position === next) render();
      }, 1450);
    render();
  }
  const send = (move) => void online.submit(move);
  const row = (parent, extra = "") => node(parent, "div", "table-row " + extra);
  const note = (parent, value) => node(parent, "p", "table-note", value);
  function button(parent, label, click, enabled = true, style = "") {
    const el = node(
      parent,
      "button",
      "game-button table-action " + style,
      label,
    );
    el.type = "button";
    el.disabled = !enabled;
    el.onclick = click;
    return el;
  }
  function card(parent, label, color, click, enabled = true, selected = false) {
    const el = click
      ? button(parent, label, click, enabled, "table-card")
      : node(parent, "span", "table-card", label);
    el.dataset.color = color;
    if (click) el.setAttribute("aria-pressed", String(selected));
    return el;
  }
  function choice(parent, key, label, color, enabled) {
    const order = draft.chosen.indexOf(key);
    const el = card(
      parent,
      label,
      color,
      () => {
        if (order < 0) draft.chosen.push(key);
        else draft.chosen.splice(order, 1);
        render();
      },
      enabled,
      order >= 0,
    );
    if (order >= 0) el.dataset.order = order + 1;
    return el;
  }
  function rack(parent) {
    node(parent, "h4", "table-label", text("hand"));
    return row(parent, "table-rack");
  }
  function render() {
    if (signal.aborted) return;
    catalog.setVisible(!position);
    table.hidden = !position;
    if (!position) {
      online.setup({
        title: tr("reversi.setup"),
        categories: [],
        sections: [],
      });
      return;
    }
    const focus = Array.from(table.querySelectorAll("button")).indexOf(
      document.activeElement,
    );
    table.replaceChildren();
    const p = position,
      me = online.seat;
    const head = row(table, "table-head");
    const scores = row(head, "table-scoreboard");
    const size = (p.counts ?? p.scores).length;
    for (let i = 0; i < size; i++) {
      const item = node(scores, "div", "table-seat");
      item.dataset.active = !p.winners && i === p.turn;
      item.dataset.mine = i === me;
      node(
        item,
        "strong",
        "",
        name(i) + (i === me ? " · " + tr("uno.you") : ""),
      );
      const detail = [];
      if (id === "doudizhu" && p.landlord >= 0 && p.phase !== "bid")
        detail.push(tr("poker." + (p.landlord === i ? "landlord" : "farmer")));
      if (p.counts) detail.push(tr("uno.cards", { n: p.counts[i] }));
      if (p.scores && (id !== "uno" || p.winners))
        detail.push(tr("uno.points", { n: p.scores[i] }));
      node(item, "span", "", detail.join(" · "));
    }
    button(head, online.backLabel, () => online.back());
    const status = node(table, "div", "table-status");
    status.setAttribute("role", "status");
    status.textContent = p.winners
      ? p.winners.length
        ? tr("uno.winner", { name: p.winners.map(name).join(" · ") })
        : tr("uno.drawGame")
      : [
          p.turn >= 0 ? tr("uno.turn", { name: name(p.turn) }) : "",
          online.status,
        ]
          .filter(Boolean)
          .join(" · ");
    const play = node(table, "div", "table-board");
    const can = online.canPlay();

    if (p.waiting) {
      status.textContent =
        tr("aeroplane.waitingReturn") + " " + p.turn + " / " + size;
      note(play, text("race"));
      if (can)
        queueMicrotask(() => {
          if (position === p && online.canPlay()) send("ready");
        });
      return;
    }
    if (id === "uno") uno(play, p, can);
    else if (id === "mahjong") mahjong(play, p, can);
    else if (id === "rummikub") rummikub(play, p, can);
    else if (id === "memory") memory(play, p, can);
    else if (id === "twenty-four") race(play, p, can);
    else poker(play, p, can);
    if (focus >= 0)
      table.querySelectorAll("button")[focus]?.focus({ preventScroll: true });
  }
  function uno(parent, p, can) {
    const R = G.unoRules;
    const face = (id) => {
      const c = R.cards[id];
      return c.value < 10
        ? String(c.value)
        : ["⊘", "⇄", "+2", "✦", "+4"][c.value - 10];
    };
    const center = row(parent, "table-center");
    const top = card(center, face(p.top), R.cards[p.top].color);
    top.classList.add("table-top");
    note(
      center,
      [
        tr("uno." + p.color),
        tr("uno." + (p.direction === 1 ? "clockwise" : "counterclockwise")),
        tr("rummikub.stock") + " " + p.deckCount,
      ].join(" · "),
    );
    if (p.last?.count)
      note(parent, name(p.last.target ?? p.last.player) + " +" + p.last.count);
    const hand = rack(parent);
    for (const value of p.hand) {
      const c = R.cards[value];
      const action = p.actions.find((a) => a.card === value);
      const btn = card(
        hand,
        face(value),
        c.color,
        () => {
          if (c.color === "wild") {
            draft.wild = value;
            render();
          } else send(action);
        },
        can && !!action,
        draft.wild === value,
      );
      btn.setAttribute(
        "aria-label",
        tr("uno." + c.color) +
          " " +
          (c.value < 10 ? c.value : tr("uno.value" + c.value)),
      );
    }
    const actions = row(parent);
    if (p.actions.some((a) => a.type === "color") || draft.wild != null) {
      note(actions, tr("uno.chooseColor"));
      for (const a of p.actions.filter(
        (a) =>
          a.type === "color" || (a.card === draft.wild && a.type === "play"),
      ))
        card(actions, tr("uno." + a.color), a.color, () => send(a), can);
      if (draft.wild != null)
        button(actions, tr("uno.cancel"), () => {
          delete draft.wild;
          render();
        });
    } else
      for (const a of p.actions.filter(
        (a) => a.type === "draw" || a.type === "pass",
      ))
        button(actions, tr("uno." + a.type), () => send(a), can);
  }
  function poker(parent, p, can) {
    const R = G.pokerRules;
    function draw(group, value, interactive = false) {
      const rank = R.rank(value),
        suit = value % 4;
      const label =
        rank >= 13
          ? tr(rank === 13 ? "poker.little" : "poker.big")
          : ["3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A", "2"][
              rank
            ] + "♠♥♣♦"[suit];
      const color =
        rank === 14 || (rank < 13 && suit % 2 === 1) ? "heart" : "ink";
      if (interactive)
        return choice(group, value, label, color, can && p.phase === "play");
      return card(group, label, color);
    }
    if (p.bottom.length) {
      const bottom = row(parent);
      note(bottom, tr("poker.bottom"));
      p.bottom.forEach((value) => draw(bottom, value));
    }
    if (p.phase === "bid") {
      const bids = row(parent);
      for (const b of p.bids)
        note(
          bids,
          name(b.seat) +
            " · " +
            tr(b.value ? "poker.bid" : "poker.noBid", { n: b.value }),
        );
    } else {
      const top = row(parent, "table-center");
      if (p.top) {
        note(top, name(p.leader));
        p.top.cards.forEach((value) => draw(top, value));
      } else
        note(
          top,
          id === "paodekuai" && p.first
            ? tr("poker.first3")
            : tr("poker.lead", { name: name(p.turn) }),
        );
      for (const play of p.plays.filter((a) => !a.cards.length))
        note(top, name(play.seat) + " · " + tr("poker.pass"));
    }
    const hand = rack(parent);
    p.hand.forEach((v) => draw(hand, v, true));
    if (!can) return;
    const actions = row(parent);
    if (p.phase === "bid") {
      for (const n of R.legalBids(p))
        button(actions, tr(n ? "poker.bid" : "poker.noBid", { n }), () =>
          send(n),
        );
      return;
    }
    const observation = { ...p, mode: id, seat: p.turn };
    const moves = R.generate(observation);
    const selected = draft.chosen;
    const valid =
      selected.length &&
      moves.some((m) => R.ranksKey(m.cards) === R.ranksKey(selected)) &&
      !(p.first && id === "paodekuai" && !selected.includes(0));
    button(
      actions,
      tr("poker.play"),
      () => send(selected),
      !!valid,
      "table-primary",
    );
    if (moves.some((m) => !m.cards.length))
      button(actions, tr("poker.pass"), () => send([]));
    const plays = G.pokerAi
      .ordered(observation, moves)
      .filter((m) => m.cards.length);
    if (plays.length)
      button(actions, text("hint"), () => {
        const index = plays.findIndex(
          (m) => R.ranksKey(m.cards) === R.ranksKey(selected),
        );
        draft.chosen = plays[(index + 1) % plays.length].cards.slice();
        render();
      });
    if (selected.length)
      button(actions, tr("uno.cancel"), () => {
        reset();
        render();
      });
  }

  function mahjong(parent, p, can) {
    const tile = (v) =>
      v === null
        ? "▧"
        : v === 27
          ? tr("mahjong.tileC")
          : (v % 9) + 1 + tr("mahjong.tile" + "mps"[Math.floor(v / 9)]);
    const color = (v) =>
      v === 27
        ? "heart"
        : (["ink", "blue", "green"][Math.floor(v / 9)] ?? "ink");
    note(
      parent,
      [
        tr("mahjong.hongzhong"),
        tr("mahjong.leftTiles") + " " + p.remaining,
        p.offered ? name(p.offered.seat) + " · " + tile(p.offered.tile) : "",
      ]
        .filter(Boolean)
        .join(" · "),
    );
    const rivers = node(parent, "div", "table-rivers");
    p.players.forEach(({ river, melds }, i) => {
      const line = node(rivers, "div", "table-river");
      node(line, "strong", "", name(i));
      for (const m of melds)
        node(
          line,
          "span",
          "table-meld",
          tr("mahjong." + m.type) + " " + tile(m.tile),
        );
      const pile = row(line);
      for (const v of river) card(pile, tile(v), color(v));
    });
    const hand = rack(parent);
    for (const v of p.hand) {
      const discard = p.actions.find((a) => a.type === "dahai" && a.tile === v);
      card(hand, tile(v), color(v), () => send(discard.code), can && !!discard);
    }
    const actions = row(parent);
    if (p.drawn != null) note(actions, tr("uno.draw") + " · " + tile(p.drawn));
    for (const a of p.actions.filter((a) => a.type !== "dahai"))
      button(
        actions,
        tr("mahjong." + a.type) + (a.tile == null ? "" : " · " + tile(a.tile)),
        () => send(a.code),
        can,
      );
  }
  function rummikub(parent, p, can) {
    const R = G.rummikubRules;
    note(parent, text("rearrange") + " " + text("passes"));
    note(
      parent,
      tr("rummikub." + (p.opened ? "opened" : "unopened")) +
        " · " +
        tr("rummikub.stock") +
        " " +
        p.deckCount,
    );
    const area = row(parent, "table-groups");
    const { groups, chosen, hand } = draft;
    function draw(parent, id, enabled) {
      const tile = R.tiles[id],
        face = tile.joker ? p.faces[id] : tile.face;
      const color = face === undefined ? "wild" : R.colors[R.colorOf(face)];
      const label =
        (tile.joker ? "★" : "") + (face === undefined ? "" : R.rankOf(face));
      const el = choice(parent, id, label, color, enabled);
      el.setAttribute(
        "aria-label",
        tr("rummikub.tile", {
          color: color === "wild" ? tr("uno.wild") : tr("rummikub." + color),
          rank: label,
        }),
      );
    }
    for (const group of groups) {
      const line = row(area, "table-group");
      for (const v of group)
        draw(line, v, can && (p.opened || p.hand.includes(v)));
    }
    const own = rack(parent);
    for (const v of hand) draw(own, v, can);
    if (!can) return;
    const controls = row(parent);
    button(
      controls,
      text("group"),
      () => {
        draft.groups = groups
          .map((g) => g.filter((n) => !chosen.includes(n)))
          .filter((g) => g.length);
        draft.groups.push(chosen);
        draft.hand = hand.filter((n) => !chosen.includes(n));
        draft.chosen = [];
        render();
      },
      chosen.length >= 3 && R.meldOptions(chosen).length > 0,
    );
    const options = R.playOptions(p, groups);
    if (!options.length) button(controls, tr("rummikub.play"), () => {}, false);
    for (const opt of options) {
      const faces = Object.values(opt.faces).map((f) =>
        tr("rummikub.tile", {
          color: tr("rummikub." + R.colors[R.colorOf(f)]),
          rank: R.rankOf(f),
        }),
      );
      const label = [tr("rummikub.play"), ...faces].join(" · ");
      button(
        controls,
        label,
        () => send({ type: "play", board: groups, faces: opt.faces }),
        !chosen.length,
        "table-primary",
      );
    }
    button(controls, tr("rummikub.reset"), () => {
      reset();
      render();
    });
    button(
      controls,
      tr(p.deckCount ? "rummikub.draw" : "rummikub.pass", { count: 1 }),
      () => send(R.drawAction(p)),
    );
    button(controls, text("hint"), () => {
      const suggestion = G.rummikubAi.fallback(p);
      reset();
      if (suggestion.type === "play") {
        draft.groups = suggestion.board;
        draft.hand = p.hand.filter((id) => !draft.groups.flat().includes(id));
      } else
        draft.notice = tr(p.deckCount ? "rummikub.draw" : "rummikub.pass", {
          count: 1,
        });
      render();
    });
    if (draft.notice) note(parent, draft.notice);
  }
  function memory(parent, p, can) {
    note(parent, text("pairs"));
    const grid = node(parent, "div", "table-memory");
    p.faces.forEach((face, i) => {
      const visible =
        p.matched[i] || (face !== null && (!p.reveal || !concealed));
      const label = visible
        ? [
            "🌱",
            "☀️",
            "🌙",
            "🌷",
            "🍄",
            "🦋",
            "🌵",
            "❄️",
            "🐚",
            "🌈",
            "🍁",
            "🌊",
          ][face]
        : "?";
      const el = button(
        grid,
        label,
        () => send(i),
        can && !visible && (!p.reveal || concealed),
        "table-flip",
      );
      el.dataset.matched = p.matched[i];
      el.dataset.visible = visible;
      el.setAttribute(
        "aria-label",
        tr("memory.card", { n: i + 1 }) +
          (visible ? " · " + tr("memory.nature" + face) : ""),
      );
    });
  }
  function race(parent, p, can) {
    const R = G.twentyFourRules;
    note(parent, text("race"));
    if (p.last)
      note(
        parent,
        name(p.last.seat) +
          " +1 · " +
          (p.last.expression
            ? p.last.expression + " = 24"
            : text("impossible")),
      );
    if (p.winners) return;
    const state = { deck: p.cards, moves: draft.moves, outcomes: [] };
    const slots = R.board(state);
    note(parent, p.round + 1 + " / 13");
    const values = row(parent, "table-numbers");
    for (const [i, slot] of slots.entries()) {
      if (!slot) continue;
      const [n, d] = slot.value;
      const el = card(
        values,
        d === 1 ? String(n) : n + "/" + d,
        "ink",
        () => {
          draft.notice = "";
          if (!draft.op) {
            draft.left = i;
            render();
            return;
          }
          const next = [...draft.moves, [draft.left, draft.op, i]];
          const result = R.board({ ...state, moves: next });
          if (!result) {
            draft.notice = tr("twentyFour.zero");
            render();
            return;
          }
          draft.moves = next;
          draft.left = draft.op = null;
          if (next.length === 3) {
            const [n, d] = result.find(Boolean).value;
            if (n === 24 && d === 1) {
              send(next);
              return;
            }
            draft.notice = tr("twentyFour.miss");
          }
          render();
        },
        can && (!draft.op || draft.left !== i) && draft.moves.length < 3,
        draft.left === i,
      );
      el.dataset.slot = i;
    }
    note(
      parent,
      slots
        .filter(Boolean)
        .map((slot) => slot.expression)
        .join("   ·   "),
    );
    const ops = row(parent);
    for (const op of R.ops) {
      const el = button(
        ops,
        op,
        () => {
          draft.op = op;
          render();
        },
        can && draft.left != null,
        "table-op",
      );
      el.setAttribute("aria-pressed", String(draft.op === op));
    }
    const controls = row(parent);
    button(
      controls,
      tr("twentyFour.undo"),
      () => {
        draft.moves.pop();
        draft.left = draft.op = null;
        draft.notice = "";
        render();
      },
      can && draft.moves.length > 0,
    );
    button(
      controls,
      tr("twentyFour.reset"),
      () => {
        reset();
        render();
      },
      can,
    );
    button(
      controls,
      text("impossible"),
      () => {
        if (!R.solvable(p.cards)) send("impossible");
        else {
          draft.notice = text("solvable");
          render();
        }
      },
      can,
    );
    note(
      parent,
      draft.notice ||
        tr(
          "twentyFour." +
            (draft.op ? "second" : draft.left != null ? "operation" : "choose"),
        ),
    );
  }
  document.addEventListener("worktime:languagechange", render, { signal });
  online.open();
  return {
    pause() {
      paused = true;
      online.stop();
    },
    resume() {
      paused = false;
      online.refresh();
    },
    dispose() {
      clearTimeout(timer);
      online.dispose();
      catalog.dispose();
      root.remove();
    },
  };
};
