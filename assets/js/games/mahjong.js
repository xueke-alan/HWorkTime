"use strict";
WorkTimeApp.games.register({
  id: "game-mahjong",
  nameKey: "games.mahjong.name",
  descriptionKey: "games.mahjong.description",
  icon: "game-mahjong",
  create({ container, signal }) {
    const { mahjongRules: rules, mahjongAssets: manifest } = WorkTimeApp.games;
    const t = (key) => WorkTimeApp.i18n.t("games.mahjong." + key);
    const isLocal = (mode) => mode === "hongzhong" || mode === "sichuan";
    const archive = WorkTimeApp.services.gameArchive,
      storage = archive.session(),
      key = archive.keys["game-mahjong"];
    let save,
      view,
      actions = [],
      worker,
      load,
      epoch = 0,
      timer,
      busy = false,
      paused = false,
      suspended = false,
      screen = "menu",
      reason = "",
      done = 0,
      total = 0,
      failedSave = false;
    let tables = {},
      pendingReply = null,
      localFiles;
    try {
      const stored = rules.restoreArchive(JSON.parse(storage.getItem(key)));
      if (stored) {
        tables = stored.tables;
        save = tables[stored.mode];
      }
    } catch {
      save = null;
    }
    const el = (tag, cls, text) => {
      const n = document.createElement(tag);
      if (cls) n.className = cls;
      if (text !== undefined) n.textContent = text;
      return n;
    };
    const root = el("section", "game-session mahjong-game");
    container.append(root);
    const stage = el("div", "mahjong-stage"),
      controls = el("div", "mahjong-controls");
    root.append(stage, controls);
    const board = el("div", "mahjong-board");
    const field = el("div", "mahjong-field");
    const racks = [0, 1, 2, 3].map((i) =>
      el("div", (i ? "mahjong-rack" : "mahjong-tray") + " seat-" + i),
    );
    const rivers = racks.map((_, i) => el("div", "mahjong-river seat-" + i));
    const center = el("div", "mahjong-center");
    const roundInfo = el("div", "mahjong-round-info");
    const compass = el("span", "mahjong-turn");
    compass.setAttribute("role", "img");
    for (let i = 0; i < 4; i++)
      compass.append(el("i", "mahjong-turn-edge seat-" + i));
    center.append(roundInfo, compass);
    const badges = racks.map((_, i) => el("div", "mahjong-badge seat-" + i));
    const badgeDetails = badges.map((badge) => {
      const details = el("div");
      badge.append(details);
      return details;
    });
    field.append(...rivers, center, ...badges);
    const victory = el("span", "mahjong-victory");
    victory.setAttribute("role", "img");
    victory.hidden = true;
    const motions = new Set();
    let selectedTile,
      motionSeat = -1;
    const selfMelds = el("div", "mahjong-melds");
    const actionSlot = el("div", "mahjong-action-slot");
    const calls = el("div", "mahjong-actions");
    const hand = el("div", "mahjong-hand");
    actionSlot.append(calls);
    actionSlot.addEventListener(
      "transitionend",
      (event) => {
        if (
          event.target === actionSlot &&
          event.propertyName === "opacity" &&
          actionSlot.dataset.open === "false"
        ) {
          calls.replaceChildren();
        }
      },
      { signal },
    );
    const handGroup = el("div", "mahjong-hand-group");
    handGroup.append(hand, actionSlot);
    racks[0].append(selfMelds, handGroup);
    board.append(field, ...racks, victory);
    let settlement;
    const picker = WorkTimeApp.games.createLevelPage(
      root,
      "mahjong-level-page",
      signal,
      "games.mahjong.choose",
    );
    picker.categories.hidden = true;
    const grid = el("div", "game-level-grid mahjong-mode-grid");
    const rulesDetails = el("details", "mahjong-rules");
    const ruleTitle = el("summary");
    const ruleKeys = ["tileRules", "winRules", "birdRules", "kongRules"];
    const ruleTexts = ruleKeys.map(() => el("p"));
    rulesDetails.append(ruleTitle, ...ruleTexts);
    const hangRules = el("details", "mahjong-rules"),
      hangTitle = el("summary"),
      hangText = el("p");
    hangRules.append(hangTitle, hangText);
    const sourceLink = el("a", "mahjong-sources");
    sourceLink.href = "licenses/mahjong/NOTICE.txt";
    sourceLink.target = "_blank";
    sourceLink.rel = "noopener";
    const bloodDetails = el("details", "mahjong-rules");
    const bloodTitle = el("summary"),
      bloodText = el("p"),
      bloodScoring = el("p");
    bloodDetails.append(bloodTitle, bloodText, bloodScoring);
    picker.entries.append(
      grid,
      rulesDetails,
      bloodDetails,
      hangRules,
      sourceLink,
    );
    const modeCards = new Map();
    const btn = (where, label, fn, cls = "game-button") => {
      const b = el("button", cls, label);
      b.type = "button";
      b.onclick = fn;
      where.append(b);
      return b;
    };
    function tableControl(key, icon, run) {
      const label = t(key);
      const button = btn(controls, "", run);
      button.setAttribute("aria-label", label);
      button.append(
        WorkTimeApp.games.createIcon(icon),
        el("span", null, label),
      );
    }
    function stop() {
      epoch++;
      clearTimeout(timer);
      for (const animation of motions) animation.cancel();
      motions.clear();
      clearCallArt();
      victory.hidden = true;
      motionSeat = -1;
      rivers.forEach((river) => river.replaceChildren());
      selectedTile = null;
      load?.abort();
      worker?.terminate();
      worker = null;
      busy = false;
      pendingReply = null;
    }
    function persist() {
      tables[save.mode] = save;
      try {
        storage.setItem(
          key,
          JSON.stringify({ version: 1, mode: save.mode, tables }),
        );
        failedSave = false;
      } catch {
        failedSave = true;
      }
    }
    function menu() {
      stop();
      screen = "menu";
      view = null;
      paused = false;
      render();
    }
    function start(mode, fresh) {
      save = tables[mode];
      if (fresh || !save || save.mode !== mode) {
        const random = crypto.getRandomValues(new Uint32Array(2));
        save = {
          version: 1,
          mode,
          seed: random[0],
          salt: random[1],
          moves: [],
          ...(mode === "riichi"
            ? {
                lineup: Array.from(
                  crypto.getRandomValues(new Uint8Array(3)),
                  (n) => (n < 128 ? "mortal" : "tanyao"),
                ),
              }
            : {}),
        };
        persist();
      }
      boot();
    }
    async function boot() {
      stop();
      const current = epoch;
      load = new AbortController();
      paused = false;
      screen = "loading";
      done = 0;
      const local = isLocal(save.mode);
      total = local ? 0 : bytes(save.mode);
      reason = "";
      view = null;
      render();
      try {
        const files = local
          ? {}
          : await rules.resources(
              save.mode,
              load.signal,
              (n, size) => {
                if (epoch === current) {
                  done = n;
                  total = size;
                  const meter = stage.querySelector("progress");
                  if (meter) {
                    meter.value = n;
                    meter.max = size;
                  }
                  const amount = stage.querySelector(".mahjong-bytes");
                  if (amount) amount.textContent = mb(n) + " / " + mb(size);
                }
              },
              localFiles,
              save.lineup,
            );
        if (epoch !== current) return;
        const script = URL.createObjectURL(
          new Blob(
            [
              local
                ? save.mode === "sichuan"
                  ? "(" +
                    WorkTimeApp.games.sichuanEngine.toString() +
                    ")((" +
                    WorkTimeApp.games.hongzhongEngine.toString() +
                    ")()).listen();"
                  : "(" +
                    WorkTimeApp.games.hongzhongEngine.toString() +
                    ")().listen();"
                : files["worker.mjs"],
            ],
            { type: "text/javascript" },
          ),
        );
        try {
          worker = new Worker(script, {
            type: "module",
            name: "mahjong-" + save.mode,
          });
        } finally {
          URL.revokeObjectURL(script);
        }
        delete files["worker.mjs"];
        worker.onerror = (e) => {
          if (epoch === current) error(e.message);
        };
        worker.onmessage = ({ data }) => {
          if (epoch !== current) return;
          if (data.error) {
            error(data.error);
            return;
          }
          pendingReply = data;
          acceptReply();
        };
        busy = true;
        worker.postMessage(
          { type: "init", ...save, files },
          Object.values(files),
        );
      } catch (e) {
        if (epoch === current) error(e.message);
      }
    }
    function error(message) {
      stop();
      screen = "error";
      reason = message;
      render();
    }
    function acceptReply() {
      if (!pendingReply || paused || suspended) return;
      const data = pendingReply;
      pendingReply = null;
      if (data.move !== undefined) {
        delete save.exchange;
        save.moves.push(data.move);
        persist();
      }
      const before =
        Array.isArray(data.move) &&
        view &&
        !view.result &&
        view.round === data.view.round
          ? captureMove(data.view)
          : null;
      const piaoSeat = before
        ? data.view.players.findIndex((p, i) => p.piao > view.players[i].piao)
        : -1;
      const newWinners = data.view.players.flatMap((p, i) =>
        before && p.wonOrder && !view.players[i].wonOrder ? [i] : [],
      );
      selectedTile = null;
      busy = !!before;
      motionSeat = before?.actor ?? -1;
      view = data.view;
      actions = data.actions;
      if (!before || view.result) clearCallArt();
      screen = "table";
      render();
      if (before) {
        if (piaoSeat >= 0) showCallArt(piaoSeat, "piao");
        if (before.call && !view.result) showCallArt(before.actor, before.call);
        if (!view.result) for (const i of newWinners) showCallArt(i, "hora");
        animateMove(before);
        if (motions.size) return;
        motionSeat = -1;
        busy = false;
        render();
      }
      schedule();
    }
    function handNodes(i) {
      const row = i ? racks[i].querySelector(".mahjong-backs") : hand;
      return Array.from(row.children);
    }
    function clearCallArt() {
      for (const badge of badges)
        badge.querySelector(".mahjong-call-art")?.remove();
    }
    function showCallArt(actor, kind) {
      const badge = badges[actor];
      badge.querySelector(".mahjong-call-art")?.remove();
      const art = el("span", "mahjong-call-art");
      art.dataset.kind = kind;
      if (kind === "piao") art.textContent = t("piao");
      art.setAttribute("role", "img");
      art.setAttribute("aria-label", seat(actor) + " · " + t(kind));
      art.onanimationend = () => art.remove();
      badge.append(art);
    }
    function captureMove(next) {
      const hands = racks.map((_, i) =>
        handNodes(i).map((node) => ({
          id: node.dataset.tile,
          rect: node.getBoundingClientRect(),
        })),
      );
      const transfers = [];
      let call;
      let actor = -1;
      const giver = next.players.findIndex(
        (p, i) => p.river.length < view.players[i].river.length,
      );
      for (const [i, player] of next.players.entries()) {
        const previous = view.players[i];
        const pool = hands[i];
        function take(id) {
          const index = i
            ? pool.length - 1
            : pool.findIndex((tile) => tile.id === id);
          return index < 0 ? null : pool.splice(index, 1)[0].rect;
        }
        if (player.river.length > previous.river.length) {
          actor = i;
          let rect;
          if (i === 0 && selectedTile) {
            pool.splice(selectedTile.index, 1);
            rect = selectedTile.rect;
          } else rect = take(player.river.at(-1));
          transfers.push({ seat: i, rect });
        }
        player.melds.forEach((group, groupIndex) => {
          const settled = previous.melds[groupIndex]?.length ?? 0;
          if (group.length <= settled) return;
          actor = i;
          if (group.length === 4)
            call = settled ? "kakan" : giver < 0 ? "ankan" : "daiminkan";
          else
            call = group.every((id) => id[0] === group[0][0]) ? "pon" : "chi";
          const offered =
            giver >= 0 && !settled ? view.players[giver].river.at(-1) : null;
          const claimedIndex = group.lastIndexOf(offered);
          for (let index = settled; index < group.length; index++) {
            const rect =
              index === claimedIndex
                ? rivers[giver].lastElementChild.getBoundingClientRect()
                : take(group[index]);
            // Seats are quarter turns apart. Carry the claimed tile's old facing into the meld.
            const angle =
              index === claimedIndex ? (((i - giver + 6) % 4) - 2) * 90 : 0;
            transfers.push({ seat: i, groupIndex, index, rect, angle });
          }
        });
      }
      return { actor, hands, transfers, call };
    }
    function animateMove({ hands, transfers }) {
      for (const { seat, groupIndex, index, rect, angle } of transfers) {
        const target =
          groupIndex === undefined
            ? rivers[seat].lastElementChild
            : racks[seat].querySelector(".mahjong-melds").children[groupIndex]
                .children[index];
        slideTile(target, rect, seat === 2 ? -1 : 1, 390, angle);
      }
      hands.forEach((pool, i) => {
        for (const node of handNodes(i)) {
          const index = pool.findIndex((tile) => tile.id === node.dataset.tile);
          if (index >= 0)
            slideTile(node, pool.splice(index, 1)[0].rect, 1, 240);
        }
      });
    }
    function slideTile(target, rect, direction, duration, angle = 0) {
      if (!rect?.width || !rect.height) return;
      const end = target.getBoundingClientRect();
      if (!end.width || !end.height) return;
      const dx =
        direction * (rect.left - end.left + (rect.width - end.width) / 2);
      const dy =
        direction * (rect.top - end.top + (rect.height - end.height) / 2);
      if (
        !angle &&
        Math.abs(dx) +
          Math.abs(dy) +
          Math.abs(rect.width - end.width) +
          Math.abs(rect.height - end.height) <
          0.5
      )
        return;
      target.dataset.flying = "";
      const sideways = Math.abs(angle) === 90;
      const scaleX = (sideways ? rect.height : rect.width) / end.width;
      const scaleY = (sideways ? rect.width : rect.height) / end.height;
      const rotation = angle ? ` rotate(${angle}deg)` : "";
      const animation = target.animate(
        [
          {
            transform: `translate(${dx}px, ${dy}px)${rotation} scale(${scaleX}, ${scaleY})`,
          },
          { transform: "none" },
        ],
        { duration, easing: "cubic-bezier(.25,.7,.28,1)" },
      );
      motions.add(animation);
      animation.onfinish = () => {
        if (!motions.delete(animation)) return;
        delete target.dataset.flying;
        if (motions.size) return;
        motionSeat = -1;
        busy = false;
        render();
        schedule();
      };
    }
    function bytes(mode) {
      return rules
        .filesFor(mode, tables[mode]?.lineup)
        .reduce((sum, f) => sum + manifest.resources[f].size, 0);
    }
    const mb = (n) => (n / 1000000).toFixed(1) + " MB";
    const seat = (i) => [t("you"), t("right"), t("across"), t("left")][i];
    const wind = (i) => ["東", "南", "西", "北"][i];
    const honors = {
      E: "東",
      S: "南",
      W: "西",
      N: "北",
      P: "白",
      F: "發",
      C: "中",
    };
    const tileLabel = (id) =>
      id.length === 1
        ? t("tile" + (id === "?" ? "Back" : id))
        : (id.endsWith("r") ? t("redFive") + " · " : "") +
          id[0] +
          " " +
          t("tile" + id[1]);
    const tile = (id, click, mode = save?.mode) => {
      const node = el(click ? "button" : "span", "mahjong-tile");
      node.dataset.tile = id;
      node.setAttribute("aria-label", tileLabel(id));
      if (!click) node.setAttribute("role", "img");
      const face = el("span", "mahjong-face");
      face.setAttribute("aria-hidden", "true");
      const suit = id[1],
        rank = Number(id[0]);
      if (suit === "m") {
        face.append(
          el("b", "mahjong-numeral", "一二三四五六七八九"[rank - 1]),
          el("b", "mahjong-wan", "萬"),
        );
      } else if (suit === "p" || suit === "s") {
        // Each row has nine ordinary faces followed by the red five.
        const art = el("span", "mahjong-suit-art");
        const column = id.endsWith("r") ? 9 : rank - 1;
        art.style.backgroundPosition =
          (column * 100) / 9 + "% " + (suit === "s" ? "100%" : "0%");
        face.append(art);
      } else if (id !== "?")
        face.append(el("b", "mahjong-honor", id === "P" ? "" : honors[id]));
      node.append(face);
      if (id === "P" && mode === "hangzhou") {
        node.append(el("small", "mahjong-god", t("god")));
        node.setAttribute("aria-label", tileLabel(id) + " · " + t("god"));
      }
      if (id.endsWith("r")) node.dataset.red = "";
      if (click) {
        node.type = "button";
        node.onclick = click;
      }
      return node;
    };
    function choose(code, type = "step", source) {
      if (busy || paused || suspended || !worker || screen !== "table") return;
      clearTimeout(timer);
      selectedTile = source && {
        index: Array.from(hand.children).indexOf(source),
        rect: source.getBoundingClientRect(),
      };
      busy = true;
      render();
      worker.postMessage({ type, code });
    }
    function thinkingSeat() {
      if (actions.some((action) => action.event.type !== "none")) return -1;
      if (view.turnSeat > 0) return view.turnSeat;
      return view.players.findIndex(
        (p, i) => i > 0 && !p.wonOrder && p.count % 3 === 2,
      );
    }
    function schedule() {
      clearTimeout(timer);
      if (screen !== "table" || view?.result || paused || suspended || busy)
        return;
      if (
        !actions.length ||
        (actions.length === 1 && actions[0].event.type === "none")
      ) {
        const thinking = thinkingSeat() > 0;
        const delay = thinking
          ? 780 + Math.random() * 620
          : 310 + Math.random() * 240;
        timer = setTimeout(() => choose(actions[0]?.code ?? -1), delay);
      }
    }
    function syncFlight() {
      compass.dataset.paused = String(paused || suspended);
      board.dataset.paused = compass.dataset.paused;
      for (const animation of motions) {
        if (paused || suspended) animation.pause();
        else animation.play();
      }
    }
    function pause() {
      paused = !paused;
      syncFlight();
      acceptReply();
      render();
      schedule();
    }
    function render() {
      const focus = document.activeElement?.dataset?.move;
      if (screen !== "table") {
        stage.replaceChildren();
        calls.replaceChildren();
        actionSlot.dataset.open = "false";
      } else if (board.parentNode !== stage) stage.replaceChildren(board);
      settlement?.remove();
      settlement = null;
      controls.replaceChildren();
      root.dataset.screen = screen;
      picker.page.hidden = screen !== "menu";
      if (screen === "menu") {
        picker.refresh();
        picker.setReturn(save ? () => start(save.mode, false) : null);
        for (const mode of rules.modes) {
          const info = t(mode + "Info");
          const resource = isLocal(mode)
            ? t("localAI")
            : mode === "riichi" && !tables[mode]
              ? "Mortal · TanyaoDojo"
              : mb(bytes(mode));
          const meta = (tables[mode] ? t("resume") + " · " : "") + resource;
          let card = modeCards.get(mode);
          if (!card) {
            const button = btn(
              grid,
              "",
              () => start(mode, false),
              "game-button game-level-card mahjong-mode",
            );
            card = {
              button,
              detail: el("span", "mahjong-mode-info"),
              meta: el("small"),
            };
            modeCards.set(mode, card);
          }
          WorkTimeApp.games.paintLevelCard(card.button, {
            text: t(mode),
            label: [t(mode), info, meta].join(" · "),
            draft: !!tables[mode],
          });
          if (!card.detail.parentNode) {
            const sample = el("span", "mahjong-sample");
            sample.setAttribute("aria-hidden", "true");
            sample.append(
              tile(
                {
                  mcr: "1s",
                  riichi: "5pr",
                  hongzhong: "C",
                  sichuan: "8s",
                  hangzhou: "P",
                }[mode],
                null,
                mode,
              ),
            );
            card.button.append(sample, card.detail, card.meta);
          }
          card.detail.textContent = info;
          card.meta.textContent = meta;
        }
        hangTitle.textContent = t("hangzhou");
        hangText.textContent = t("hangRules");
        bloodTitle.textContent = t("sichuan");
        bloodText.textContent = t("bloodRules");
        bloodScoring.textContent = t("bloodScoring");
        ruleTitle.textContent = t("hongzhongRules");
        ruleTexts.forEach((p, i) => (p.textContent = t(ruleKeys[i])));
        sourceLink.textContent = t("sources");
        return;
      }
      if (screen === "error" || screen === "loading") {
        stage.append(
          el("h3", null, t(save.mode)),
          el(
            "p",
            null,
            t(
              isLocal(save.mode)
                ? screen === "error"
                  ? "tableFailed"
                  : "dealing"
                : screen === "error"
                  ? "failed"
                  : "loading",
            ),
          ),
        );
        if (screen === "error") {
          stage.append(el("small", null, reason));
          btn(controls, t("retry"), boot);
          if (!isLocal(save.mode) && location.protocol === "file:") {
            const label = el("label", "game-button", t("local"));
            const input = el("input");
            input.type = "file";
            input.setAttribute("webkitdirectory", "");
            input.onchange = () => {
              localFiles = new Map(
                Array.from(input.files || [], (f) => [f.name, f]),
              );
              boot();
            };
            label.append(input);
            controls.append(label);
          }
          btn(controls, t("restart"), () =>
            prompt.open(document.activeElement),
          );
        } else if (!isLocal(save.mode)) {
          const meter = el("progress");
          meter.max = total;
          meter.value = done;
          stage.append(
            meter,
            el("small", "mahjong-bytes", mb(done) + " / " + mb(total)),
          );
        }
        btn(controls, t("types"), menu);
        return;
      }
      board.dataset.paused = String(paused || suspended);
      victory.hidden = !["hora", "bloodEnd"].includes(view.result?.type);
      victory.setAttribute("aria-label", t("hora"));
      if (!motions.size) {
        selfMelds.replaceChildren();
        hand.replaceChildren();
      }
      const dealer = view.dealer ?? view.round % 4;
      const thinking =
        paused || suspended || view.result || busy ? -1 : thinkingSeat();
      for (const i of [2, 3, 1, 0]) {
        const p = view.players[i];
        const badge = badges[i];
        if (i === thinking) badge.dataset.thinking = "";
        else delete badge.dataset.thinking;
        if (i === dealer) badge.dataset.dealer = "";
        else delete badge.dataset.dealer;
        badgeDetails[i].replaceChildren(
          el("strong", null, seat(i)),
          el("span", "mahjong-wind", wind((i - dealer + 4) % 4)),
          el("span", "mahjong-score", String(p.score)),
        );
        if (save.mode === "riichi" && i > 0)
          badgeDetails[i].append(
            el(
              "small",
              null,
              save.lineup?.[i - 1] === "tanyao" ? "TanyaoDojo" : "Mortal",
            ),
          );
        if (save.mode === "hangzhou" && i)
          badgeDetails[i].append(el("small", null, "r2600"));
        if (p.voidSuit >= 0)
          badgeDetails[i].append(
            el("small", null, t("void") + " " + t("tile" + "mps"[p.voidSuit])),
          );
        if (p.wonOrder)
          badgeDetails[i].append(
            el("strong", "mahjong-won", t("hora") + " #" + p.wonOrder),
          );
        if (i === dealer || p.riichi)
          badgeDetails[i].append(
            el(
              "small",
              null,
              [i === dealer && t("dealer"), p.riichi && t("reach")]
                .filter(Boolean)
                .join(" · "),
            ),
          );
        const river = rivers[i];
        river.setAttribute("role", "group");
        river.setAttribute("aria-label", seat(i) + " · " + t("river"));
        // Keep settled tiles and any in-flight tile mounted across UI refreshes.
        let matched = 0;
        while (
          matched < p.river.length &&
          river.children[matched]?.dataset.tile === p.river[matched]
        )
          matched++;
        while (river.children.length > matched) river.lastElementChild.remove();
        for (const id of p.river.slice(matched)) river.append(tile(id));
        if (motions.size) continue;
        const rack = racks[i];
        if (i) {
          rack.replaceChildren();
          const backs = el("div", "mahjong-backs");
          backs.setAttribute("role", "img");
          backs.setAttribute(
            "aria-label",
            seat(i) + " · " + t("concealed") + " " + p.count,
          );
          if (p.wonOrder) {
            backs.setAttribute(
              "aria-label",
              seat(i) + " · " + p.hand.map(tileLabel).join("、"),
            );
            p.hand.forEach((id) => backs.append(tile(id)));
          } else
            for (let n = 0; n < p.count; n++)
              backs.append(el("i", "mahjong-back"));
          rack.append(backs);
        }
        const melds = i ? el("div", "mahjong-melds") : selfMelds;
        for (const group of p.melds) {
          const set = el("span", "mahjong-set");
          group.forEach((id) => set.append(tile(id)));
          melds.append(set);
        }
        if (i) rack.append(melds);
      }
      let active = motionSeat >= 0 ? motionSeat : view.turnSeat;
      if (active == null || active < 0)
        active = actions.some((a) => a.event.type !== "none")
          ? 0
          : view.players.findIndex((p) => p.count % 3 === 2);
      if (active < 0) active = view.offered?.seat ?? -1;
      compass.hidden = !!view.result || active < 0;
      compass.dataset.seat = String(active);
      compass.dataset.paused = String(paused || suspended);
      if (!compass.hidden) compass.setAttribute("aria-label", seat(active));
      const round =
        isLocal(save.mode) || save.mode === "hangzhou"
          ? t("handNumber") + " " + (view.round + 1) + " / 4"
          : save.mode === "riichi"
            ? wind(Math.floor(view.round / 4)) +
              ((view.round % 4) + 1) +
              " · " +
              view.honba +
              " " +
              t("honba")
            : wind(Math.floor(view.round / 4)) + " · " + t("wind");
      roundInfo.replaceChildren(
        el("strong", null, t(save.mode)),
        el("span", null, round),
        el("span", null, t("leftTiles") + " " + view.remaining),
      );
      const status = el(
        "span",
        "mahjong-status",
        paused
          ? t("paused")
          : view.result
            ? t(view.result.type)
            : busy || !actions.length
              ? t(view.players[0].wonOrder ? "spectate" : "thinking")
              : t(
                  view.phase === "exchange"
                    ? "exchangePrompt"
                    : view.phase === "void"
                      ? "voidPrompt"
                      : "yourTurn",
                ),
      );
      status.setAttribute("role", "status");
      roundInfo.append(status);
      if (view.catchSeat >= 0 && !view.result)
        roundInfo.append(
          el("small", null, seat(view.catchSeat) + " · " + t("catchPlay")),
        );
      if (view.phase === "void")
        roundInfo.append(
          el(
            "small",
            null,
            t(
              ["", "exchangeNext", "exchangeAcross", "exchangePrev"][
                view.direction
              ],
            ),
          ),
        );
      if (view.offered && !view.result) {
        const offered = el(
          "div",
          "mahjong-dora",
          seat(view.offered.seat) + " ",
        );
        offered.append(tile(view.offered.tile));
        roundInfo.append(offered);
      }
      if (view.dora?.length) {
        const indicators = el("div", "mahjong-dora", t("dora") + " ");
        view.dora.forEach((id) => indicators.append(tile(id)));
        roundInfo.append(indicators);
      }
      const order = [
        "1m",
        "2m",
        "3m",
        "4m",
        "5m",
        "5mr",
        "6m",
        "7m",
        "8m",
        "9m",
        "1p",
        "2p",
        "3p",
        "4p",
        "5p",
        "5pr",
        "6p",
        "7p",
        "8p",
        "9p",
        "1s",
        "2s",
        "3s",
        "4s",
        "5s",
        "5sr",
        "6s",
        "7s",
        "8s",
        "9s",
        "E",
        "S",
        "W",
        "N",
        "P",
        "F",
        "C",
      ];
      const interactive = !busy && !paused && !suspended && !view.result;
      const sorted = [...view.players[0].hand].sort(
        (a, b) => order.indexOf(a) - order.indexOf(b),
      );
      if (view.drawn && sorted.includes(view.drawn))
        sorted.push(...sorted.splice(sorted.indexOf(view.drawn), 1));
      const exchanging = view.phase === "exchange";
      const selection = save.exchange || [];
      const selectedIds = selection.map((i) => sorted[i]);
      if (!motions.size)
        for (const [index, id] of sorted.entries()) {
          const move =
            interactive &&
            actions.find((a) => a.event.type === "dahai" && a.event.pai === id);
          const node = tile(
            id,
            exchanging &&
              interactive &&
              (selection.includes(index) ||
                (selection.length < 3 &&
                  (!selection.length || selectedIds[0]?.[1] === id[1])))
              ? () => {
                  save.exchange = selection.includes(index)
                    ? selection.filter((i) => i !== index)
                    : [...selection, index];
                  persist();
                  render();
                }
              : move
                ? () => choose(move.code, "step", node)
                : null,
          );
          if (exchanging)
            node.setAttribute(
              "aria-pressed",
              String(selection.includes(index)),
            );
          if (view.drawn && index === sorted.length - 1)
            node.classList.add("mahjong-drawn");
          if (move) node.dataset.move = String(move.code);
          hand.append(node);
        }
      const choices = interactive
        ? actions.filter((a) => !["dahai", "exchange"].includes(a.event.type))
        : [];
      const showCalls =
        (interactive && exchanging) ||
        (choices.length > 0 &&
          !(actions.length === 1 && choices[0].event.type === "none"));
      actionSlot.dataset.open = String(showCalls);
      calls.inert = !showCalls;
      if (showCalls) {
        calls.replaceChildren();
        if (exchanging) {
          const ids = selectedIds.slice().sort().join(",");
          const exchange = actions.find(
            (a) => a.event.tiles?.slice().sort().join(",") === ids,
          );
          const confirm = btn(
            calls,
            t("exchange") + " " + selection.length + "/3",
            () => {
              if (exchange) choose(exchange.code);
            },
          );
          confirm.disabled = !exchange;
        }
        for (const a of choices) {
          const e = a.event;
          const desc =
            e.type === "chi"
              ? [...(e.consumed || []), e.pai].sort(
                  (a, b) => Number.parseInt(a) - Number.parseInt(b),
                )
              : e.type === "ankan"
                ? [e.consumed?.[0] || e.pai]
                : [e.pai];
          const button = btn(
            calls,
            e.type === "void"
              ? t("void") + " " + t("tile" + "mps"[e.suit])
              : t(e.type),
            () => {
              if (!calls.inert && calls.contains(button)) choose(a.code);
            },
          );
          button.dataset.kind = e.type;
          button.dataset.move = String(a.code);
          const samples = el("span", "mahjong-action-tiles");
          for (const id of desc.filter(Boolean)) {
            const preview = tile(id);
            if (e.type === "chi" && id === e.pai) preview.dataset.claimed = "";
            samples.append(preview);
          }
          if (samples.children.length) button.append(samples);
        }
      }
      if (view.result) {
        const resultPanel = el("section", "mahjong-results");
        settlement = resultPanel;
        resultPanel.append(el("h3", null, t(view.result.type)));
        stage.append(resultPanel);
        const r = view.result;
        if (save.mode === "hongzhong") {
          if (r.type === "hora") {
            resultPanel.append(
              el("p", "mahjong-settlement", seat(r.seat) + " · " + t(r.kind)),
            );
            const birds = el("div", "mahjong-birds", t("birds") + " ");
            r.birds.forEach((id) => birds.append(tile(id)));
            birds.append(el("span", null, t("hits") + " " + r.hits));
            resultPanel.append(birds);
          }
          const table = el("table", "mahjong-ledger");
          const header = el("tr");
          for (const key of [
            "seat",
            "baseScore",
            "birdScore",
            "kongScore",
            "totalScore",
          ])
            header.append(el("th", null, t(key)));
          table.append(header);
          for (const [s, player] of view.players.entries()) {
            const row = el("tr");
            row.append(el("th", null, seat(s)));
            for (const n of [
              r.baseDelta?.[s] || 0,
              r.birdDelta?.[s] || 0,
              r.kongDelta[s],
              player.score,
            ])
              row.append(el("td", null, String(n)));
            table.append(row);
          }
          resultPanel.append(table);
        }
        if (save.mode === "sichuan") {
          for (const w of r.wins)
            resultPanel.append(
              el(
                "p",
                "mahjong-settlement",
                seat(w.seat) +
                  " · " +
                  [t(w.kind), ...w.patterns.map(t)].join(" · ") +
                  " · " +
                  w.fan +
                  " " +
                  t("fan") +
                  " · +" +
                  w.points,
              ),
            );
          const log = el("details", "mahjong-rules");
          log.append(el("summary", null, t("ledger")));
          for (const entry of r.ledger)
            log.append(
              el(
                "p",
                null,
                t(entry.kind) +
                  " · " +
                  seat(entry.from) +
                  " → " +
                  seat(entry.to) +
                  " +" +
                  entry.amount,
              ),
            );
          resultPanel.append(log);
        }
        if (save.mode === "hangzhou") {
          if (r.type === "hora") {
            const factors = r.factors.map(([key, n]) => t(key) + " ×" + n);
            resultPanel.append(
              el(
                "p",
                "mahjong-settlement",
                seat(r.seat) +
                  " · " +
                  factors.join(" · ") +
                  " = " +
                  r.fan +
                  " " +
                  t("fan"),
              ),
            );
          }
          const ledger = el("table", "mahjong-ledger");
          const head = el("tr");
          for (const key of ["seat", "handDelta", "totalScore"])
            head.append(el("th", null, t(key)));
          ledger.append(head);
          for (const [s, p] of view.players.entries()) {
            const row = el("tr");
            row.append(
              el(
                "th",
                null,
                seat(s) + (s === dealer ? " · " + t("dealer") : ""),
              ),
              el("td", null, (r.delta[s] > 0 ? "+" : "") + r.delta[s]),
              el("td", null, String(p.score)),
            );
            ledger.append(row);
          }
          resultPanel.append(ledger);
        }
        const winners =
          r.winners ||
          (r.type === "hora" && !["hangzhou", "hongzhong"].includes(save.mode)
            ? [r]
            : []);
        for (const w of winners)
          resultPanel.append(
            el(
              "p",
              "mahjong-settlement",
              seat(w.seat) +
                " · " +
                w.labels.join("、") +
                " · " +
                (w.points ?? w.total) +
                " " +
                t(w.points === undefined ? "fan" : "points"),
            ),
          );
        if (view.ended) {
          const ranking = view.players
            .map((p, i) => ({ i, score: p.score }))
            .sort((a, b) => b.score - a.score);
          resultPanel.append(
            el(
              "p",
              "mahjong-ranking",
              ranking
                .map(
                  (p, i) =>
                    (isLocal(save.mode) || save.mode === "hangzhou"
                      ? ranking.findIndex((v) => v.score === p.score) + 1
                      : i + 1) +
                    ". " +
                    seat(p.i) +
                    " " +
                    p.score,
                )
                .join("　"),
            ),
          );
        } else tableControl("nextHand", "play-arrow", () => choose(-1, "next"));
      } else
        tableControl(
          paused ? "resume" : "pause",
          paused ? "play-arrow" : "pause",
          pause,
        );
      tableControl("restart", "restart-alt", () =>
        prompt.open(document.activeElement),
      );
      tableControl("types", "grid-4x4", menu);
      if (failedSave) controls.append(el("small", null, t("saveFailed")));
      if (focus)
        root
          .querySelector('[data-move="' + focus + '"]')
          ?.focus({ preventScroll: true });
    }
    let previousPause = false;
    const prompt = WorkTimeApp.games.createRestartPrompt({
      host: root,
      signal,
      onOpen() {
        previousPause = paused;
        paused = true;
        syncFlight();
        clearTimeout(timer);
      },
      onCancel() {
        paused = previousPause;
        syncFlight();
        acceptReply();
        render();
        schedule();
      },
      onConfirm() {
        start(save.mode, true);
      },
    });
    render();
    signal.addEventListener("abort", stop, { once: true });
    document.addEventListener("worktime:languagechange", render, { signal });
    return {
      dispose() {
        stop();
        root.remove();
      },
      pause() {
        suspended = true;
        syncFlight();
        clearTimeout(timer);
      },
      resume() {
        suspended = false;
        syncFlight();
        acceptReply();
        render();
        schedule();
      },
      refresh: render,
    };
  },
});
