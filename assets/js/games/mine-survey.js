"use strict";
WorkTimeApp.games.register({
  id: "game-mine-survey",
  nameKey: "games.mineSurvey.name",
  descriptionKey: "games.mineSurvey.description",
  icon: "game-mine-survey",
  create({ container, signal }) {
    const { games, i18n, ui } = WorkTimeApp;
    const rules = games.mineSurveyRules;
    const archive = WorkTimeApp.services.gameArchive;
    const storage = archive?.session();
    const saveKey = archive?.keys["game-mine-survey"];
    const { width, height, stepTime, chamberCount, ticksPerSecond } = rules;
    const feedbackSeconds = 0.72;
    const t = (key, values) => i18n.t("games.mineSurvey." + key, values);
    const common = (key) => i18n.t("games.jump." + key);
    let profile = { version: 1, best: 0, checkpoint: null };
    let saved = null;
    let saveFailed = false;
    try {
      saved = storage?.getItem(saveKey);
      if (saved) profile = rules.normalizeProfile(JSON.parse(saved)) ?? profile;
    } catch {
      saveFailed = true;
    }
    let restored = Boolean(profile.checkpoint);
    let state = restored
      ? rules.restoreCheckpoint(profile.checkpoint)
      : rules.create();
    let confirmingRestart = false;
    let paused = false;
    let suspended = false;
    let frame = null;
    let last = null;
    let carry = 0;
    let lastEvent = null;
    let feedback = null;
    let released = null;
    let jaws = null;
    let sound = null;
    let soundOn = false;
    let backgroundIndex = -1;
    let selectedOffer = 0;
    let touchCast = null;
    let lastTouch = null;
    let directPress = null;

    function node(parent, tag, className = "") {
      const element = ui.native.createElement(tag);
      element.className = className;
      parent?.append(element);
      return element;
    }
    const listen = (target, event, callback) =>
      target.addEventListener(event, callback, { signal });
    function button(parent, handler) {
      const element = node(parent, "button", "game-button");
      element.type = "button";
      listen(element, "click", handler);
      return element;
    }
    const setText = (element, value) => {
      if (element.textContent !== value) element.textContent = value;
    };
    const enable = (element, enabled) =>
      element.setAttribute("aria-disabled", String(!enabled));
    function counter(parent, className) {
      const group = node(parent, "div", className);
      return { group, label: node(group, "dt"), value: node(group, "dd") };
    }

    const root = node(container, "section", "game-session mine-survey");
    const board = node(root, "div", "mine-survey-board");
    board.tabIndex = 0;
    ui.native.setGroup(board);
    board.setAttribute("aria-keyshortcuts", "Space ArrowDown ArrowUp B P E");
    const canvas = node(board, "canvas");
    canvas.width = width * 2;
    canvas.height = height * 2;
    canvas.setAttribute("aria-hidden", "true");
    const ctx = canvas.getContext("2d");
    ctx.scale(2, 2);
    const background = node(null, "canvas");
    background.width = canvas.width;
    background.height = canvas.height;
    const backdrop = background.getContext("2d");
    backdrop.scale(2, 2);
    const pauseCover = node(board, "div", "mine-survey-pause");
    const paintPause = games.createPauseCover(pauseCover, signal);

    const shop = node(board, "div", "mine-survey-shop");
    const shopSign = node(shop, "h2", "mine-survey-shop-sign");
    const notice = node(shop, "section", "mine-survey-notice");
    const noticeTitle = node(notice, "h3");
    noticeTitle.tabIndex = -1;
    const noticeMetrics = node(notice, "dl", "mine-survey-notice-metrics");
    const nextGoal = counter(noticeMetrics);
    const nextNeeded = node(notice, "p", "mine-survey-notice-needed");
    const shopIntel = node(notice, "p", "mine-survey-intel");
    const shopHint = node(notice, "p", "mine-survey-hint");
    const shelf = node(shop, "div", "mine-survey-shelf");
    const offers = Array.from({ length: 3 }, (_, index) => {
      const item = node(shelf, "button", "mine-survey-display");
      item.type = "button";
      listen(item, "click", () => {
        if (suspended || state.phase !== "shop") return;
        selectedOffer = index;
        sync();
        shop.scrollTop = shop.scrollHeight - shop.clientHeight;
      });
      const art = node(item, "canvas", "mine-survey-supply");
      art.width = 192;
      art.height = 160;
      art.setAttribute("aria-hidden", "true");
      const ink = art.getContext("2d");
      ink.scale(2, 2);
      const tag = node(item, "span", "mine-survey-price-tag");
      const name = node(tag, "strong");
      const price = node(tag, "span");
      return { item, ink, name, price };
    });
    const checkout = node(shop, "div", "mine-survey-counter");
    const offerSummary = node(checkout, "div", "mine-survey-offer-summary");
    offerSummary.setAttribute("aria-live", "polite");
    offerSummary.setAttribute("aria-atomic", "true");
    const offerName = node(offerSummary, "h3");
    const offerDescription = node(offerSummary, "p");
    const offerPreview = node(offerSummary, "p", "mine-survey-offer-preview");
    const purchase = button(checkout, purchaseSupply);
    const shopControls = node(checkout, "div", "mine-survey-shop-controls");
    const shopStock = node(shopControls, "div", "mine-survey-shop-stock");
    const shopTools = node(shopStock, "p", "mine-survey-tools");
    const shopInfo = node(shopStock, "p", "mine-survey-hint");
    const shopSound = button(shopControls, toggleSound);
    const checkoutFooter = node(checkout, "div", "mine-survey-checkout-footer");
    const wallet = node(checkoutFooter, "dl", "mine-survey-shop-balance");
    wallet.setAttribute("aria-live", "polite");
    wallet.setAttribute("aria-atomic", "true");
    const shopBalance = counter(wallet);
    const nextChamber = button(checkoutFooter, (event) => {
      if (state.phase === "shop") act(event);
    });
    const shopRestart = button(checkoutFooter, () => prompt.open(shopRestart));
    shopRestart.className += " mine-survey-restart";

    const panel = node(root, "div", "mine-survey-panel");
    const chamber = node(panel, "p", "mine-survey-chamber");
    const title = node(panel, "h2", "mine-survey-title");
    const counters = node(panel, "dl", "mine-survey-counters");
    const clock = counter(counters);
    const goalGap = counter(counters, "mine-survey-goal-gap");
    goalGap.group.setAttribute("aria-live", "polite");
    goalGap.group.setAttribute("aria-atomic", "true");
    const balance = counter(counters);
    const goal = counter(counters);
    const clockGauge = node(panel, "progress", "mine-survey-time");
    const status = node(panel, "p", "mine-survey-status");
    status.setAttribute("role", "status");

    const result = node(panel, "dl", "mine-survey-result");
    const opening = counter(result);
    const gained = counter(result);
    const extra = counter(result);
    const tools = node(panel, "p", "mine-survey-tools");
    const controls = node(panel, "div", "mine-survey-controls");
    const action = button(controls, (event) => {
      if (state.phase !== "shop") act(event);
    });
    const release = button(controls, useRelease);
    const pauseButton = button(controls, togglePause);
    const soundButton = button(controls, toggleSound);
    shopSound.hidden = soundButton.hidden = !(
      window.AudioContext || window.webkitAudioContext
    );
    const brakeButton = button(controls, useBrake);
    const leaveButton = button(controls, leaveEarly);
    leaveButton.className += " mine-survey-leave";
    const hint = node(panel, "p", "mine-survey-hint");
    const restartButton = button(panel, () => prompt.open(restartButton));
    restartButton.className += " mine-survey-restart";
    const record = node(panel, "p", "mine-survey-hint");
    const shopWarning = node(shopControls, "p", "mine-survey-hint");
    const saveWarning = node(panel, "p", "mine-survey-hint");
    shopWarning.setAttribute("role", "status");
    saveWarning.setAttribute("role", "status");
    const prompt = games.createRestartPrompt({
      host: root,
      signal,
      labels: () => ({
        title: t("restartConfirm"),
        accept: t("newExpedition"),
        cancel: i18n.t("games.restartCancel"),
      }),
      onOpen() {
        confirmingRestart = true;
      },
      onCancel() {
        confirmingRestart = false;
      },
      onConfirm() {
        confirmingRestart = false;
        startNewExpedition();
        sync();
        draw();
        action.focus({ preventScroll: true });
      },
    });

    const colors = {
      amber: ["#ffca79", "#945031", "#ffe6ae"],
      cluster: ["#ffca79", "#945031", "#ffe6ae"],
      jade: ["#68e1b7", "#245e62", "#c3f9d6"],
      violet: ["#b9a2ff", "#553d8d", "#f1d9ff"],
      stone: ["#788997", "#394b5e", "#a6b5c1"],
      geode: ["#d0a3ce", "#564861", "#eacce9"],
      sampleBox: ["#537f79", "#284a48", "#eac183"],
      cart: ["#de8f5d", "#643941", "#ffcb95"],
    };

    function polygon(ink, color, points) {
      ink.fillStyle = color;
      ink.beginPath();
      ink.moveTo(...points[0]);
      for (const point of points.slice(1)) ink.lineTo(...point);
      ink.closePath();
      ink.fill();
    }

    function disc(ink, color, x, y, radius) {
      ink.fillStyle = color;
      ink.beginPath();
      ink.arc(x, y, radius, 0, 2 * Math.PI);
      ink.fill();
    }

    function paintBackdrop() {
      backgroundIndex = state.chamber;
      const themes = [
        ["#f6e8d1", "#eac4a9", "#bb846e"],
        ["#eef0df", "#d4dfcb", "#8ca188"],
        ["#f3e7ee", "#e3d2e9", "#a48bb3"],
      ];
      const [top, bottom, fault] = themes[backgroundIndex % themes.length];
      const gradient = backdrop.createLinearGradient(0, 38, width, height);
      gradient.addColorStop(0, top);
      gradient.addColorStop(1, bottom);
      backdrop.fillStyle = gradient;
      backdrop.fillRect(0, 0, width, height);
      for (let band = 0; band < 7; band++) {
        const y = 63 + band * 57;
        const tilt = Math.sin(band + backgroundIndex) * 29;
        backdrop.beginPath();
        backdrop.moveTo(0, y);
        backdrop.bezierCurveTo(
          195,
          y + 48,
          419,
          y - 42 + tilt,
          width,
          y + tilt,
        );
        backdrop.lineWidth = band % 3 === 0 ? 12 : 2;
        backdrop.strokeStyle = fault + (band % 3 === 0 ? "54" : "87");
        backdrop.stroke();
      }
      backdrop.fillStyle = fault + "aa";
      for (let grain = 0; grain < 94; grain++) {
        const x = (grain * 197 + 18) % width;
        const y = 64 + ((grain * grain * 17 + grain * 47) % 330);
        backdrop.fillRect(x, y, 2 + (grain % 4), 1 + (grain % 2));
      }
      backdrop.fillStyle = "#dff0eb";
      backdrop.fillRect(0, 0, width, 53);
      polygon(backdrop, "#bcdacd", [
        [0, 25],
        [56, 11],
        [123, 33],
        [180, 18],
        [245, 38],
        [325, 27],
        [390, 37],
        [478, 13],
        [542, 31],
        [596, 16],
        [width, 30],
        [width, 53],
        [0, 53],
      ]);
      backdrop.fillStyle = "#b78f6d";
      backdrop.fillRect(0, 50, width, 8);
      backdrop.fillStyle = "#fff4dc";
      backdrop.fillRect(0, 48, width, 3);
      for (let x = 12; x < width; x += 29) backdrop.fillRect(x, 51, 3, 6);
      for (let x = 22; x < width; x += width - 51) {
        backdrop.fillStyle = "#8b745c";
        backdrop.fillRect(x, 28, 9, 12);
        backdrop.fillStyle = "#ffedaa";
        backdrop.fillRect(x + 2, 31, 5, 6);
      }
    }

    function paintShop() {
      ctx.fillStyle = "#e3f2e9";
      ctx.fillRect(0, 0, width, height);
      disc(ctx, "#fff8d6", 572, 49, 26);
      polygon(ctx, "#bfdccd", [
        [0, 177],
        [62, 120],
        [120, 169],
        [193, 109],
        [274, 181],
        [383, 159],
        [464, 108],
        [530, 160],
        [587, 118],
        [width, 176],
        [width, 326],
        [0, 326],
      ]);
      ctx.fillStyle = "#f7eacf";
      ctx.fillRect(36, 89, width - 72, 236);
      ctx.fillStyle = "#fff6e3";
      ctx.fillRect(56, 116, width - 112, 187);
      for (const x of [76, 484]) {
        ctx.fillStyle = "#b7d5c6";
        ctx.fillRect(x, 123, 82, 98);
        ctx.fillStyle = "#e6f4ed";
        ctx.fillRect(x + 5, 128, 72, 88);
        ctx.fillStyle = "#b7d5c6";
        ctx.fillRect(x + 39, 128, 4, 88);
        ctx.fillRect(x + 5, 169, 72, 4);
      }
      ctx.fillStyle = "#deb998";
      ctx.fillRect(36, 98, 16, 226);
      ctx.fillRect(width - 52, 98, 16, 226);
      polygon(ctx, "#80b5a3", [
        [15, 100],
        [51, 61],
        [width - 51, 61],
        [width - 15, 100],
      ]);
      ctx.fillStyle = "#a5ccba";
      ctx.fillRect(15, 100, width - 30, 13);
      ctx.fillStyle = "#f0d9b7";
      ctx.fillRect(0, 321, width, height - 321);
      for (const [y, offset] of [
        [325, 31],
        [353, 4],
        [387, -28],
      ]) {
        line(0, y, width, y, "#d4b393", 1.5);
        for (let x = offset; x < width; x += 88)
          line(x, y, x - 18, y + 29, "#d4b393", 1);
      }
      for (const x of [17, width - 53]) {
        ctx.fillStyle = "#d4ab81";
        ctx.fillRect(x, 293, 36, 38);
        ctx.fillStyle = "#f4d7af";
        ctx.fillRect(x + 3, 296, 30, 31);
        line(x + 3, 326, x + 33, 296, "#d4ab81", 4);
      }
    }

    function paintSupply({ item, ink }, id) {
      if (item.dataset.supply === id) return;
      item.dataset.supply = id;
      ink.clearRect(0, 0, 96, 80);
      ink.fillStyle = "#79584029";
      ink.beginPath();
      ink.ellipse(48, 70, 32, 6, 0, 0, 2 * Math.PI);
      ink.fill();
      const block = (edge, fill, x, y, w, h, radius = 3) => {
        ink.beginPath();
        ink.roundRect(x, y, w, h, radius);
        ink.fillStyle = fill;
        ink.fill();
        ink.strokeStyle = edge;
        ink.lineWidth = 2;
        ink.stroke();
      };
      if (id === "release") {
        ink.save();
        ink.translate(48, 43);
        ink.rotate(0.53);
        block("#805741", "#eab882", -6, -12, 12, 35, 4);
        disc(ink, "#895b40", 0, -17, 14);
        disc(ink, "#f8d68f", 0, -17, 12);
        disc(ink, "#fff3cf", 0, -17, 6);
        ink.restore();
      } else if (id === "oil") {
        block("#7d583e", "#efc17a", 23, 29, 48, 38, 9);
        block("#7d583e", "#f9dfaa", 34, 21, 25, 9);
        polygon(ink, "#906751", [
          [55, 34],
          [76, 15],
          [85, 15],
          [85, 21],
          [64, 43],
        ]);
        disc(ink, "#fff3cd", 47, 49, 10);
        polygon(ink, "#b77b40", [
          [47, 43],
          [42, 51],
          [44, 55],
          [50, 55],
          [52, 51],
        ]);
      } else if (id === "assay") {
        block("#756e9a", "#bba8e2", 20, 32, 56, 35, 5);
        block("#756e9a", "#ebdef9", 27, 45, 42, 14);
        polygon(ink, "#7d6ba9", [
          [33, 30],
          [48, 12],
          [59, 29],
          [49, 40],
        ]);
        polygon(ink, "#d7bdfa", [
          [37, 29],
          [48, 17],
          [54, 28],
          [48, 35],
        ]);
      } else if (id === "reserve") {
        block("#577c72", "#95c5b3", 21, 37, 54, 30, 5);
        block("#577c72", "#c3ded1", 34, 17, 28, 30, 8);
        disc(ink, "#f7ffef", 48, 32, 9);
        block("#577c72", "#f7ffef", 47, 27, 2, 8, 1);
      } else if (id === "core") {
        ink.save();
        ink.translate(48, 43);
        ink.rotate(0.52);
        block("#977457", "#f8e3b9", -18, -24, 36, 46, 3);
        block("#977457", "#d8ab79", -10, -28, 20, 8);
        polygon(ink, "#ad775a", [
          [-11, 6],
          [-7, -6],
          [9, -7],
          [12, 5],
          [4, 11],
        ]);
        polygon(ink, "#ebc18f", [
          [-7, 3],
          [-4, -3],
          [7, -4],
          [7, 4],
          [1, 7],
        ]);
        ink.restore();
      } else if (id === "brake") {
        block("#537e72", "#b7dac8", 23, 52, 50, 14, 4);
        ink.save();
        ink.translate(48, 54);
        ink.rotate(0.55);
        block("#537e72", "#e2f3e3", -4, -31, 8, 32, 3);
        disc(ink, "#7cac99", 0, -34, 9);
        ink.restore();
      }
    }

    function line(x, y, toX, toY, color, weight) {
      ctx.strokeStyle = color;
      ctx.lineWidth = weight;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(toX, toY);
      ctx.stroke();
    }

    function deposit({ material, radius, shape }, x, y) {
      const [fill, shadow, rim] = colors[material];
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(radius, radius);
      ctx.beginPath();
      shape.forEach(([dx, dy], index) => {
        if (index === 0) ctx.moveTo(dx, dy);
        else ctx.lineTo(dx, dy);
      });
      ctx.closePath();
      ctx.fillStyle = shadow;
      ctx.fill();
      ctx.strokeStyle = rim;
      ctx.lineWidth = 1.5 / radius;
      ctx.stroke();
      if (material === "sampleBox") {
        polygon(ctx, fill, [
          [-0.88, -0.36],
          [0.63, -0.57],
          [0.84, -0.28],
          [-0.78, -0.05],
        ]);
        line(-0.78, -0.04, 0.84, -0.28, rim, 0.07);
        ctx.fillStyle = rim;
        ctx.fillRect(-0.15, -0.25, 0.3, 0.38);
        disc(ctx, shadow, 0, -0.06, 0.055);
        ctx.restore();
        return;
      }
      ctx.beginPath();
      ctx.moveTo(-0.65, -0.15);
      ctx.lineTo(0.08, -0.62);
      ctx.lineTo(0.59, -0.15);
      ctx.lineTo(0.14, 0.48);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-0.39, -0.13);
      ctx.lineTo(0.08, -0.55);
      ctx.lineTo(0.19, -0.17);
      ctx.closePath();
      ctx.fillStyle = rim;
      ctx.fill();
      if (material === "cart") {
        ctx.fillStyle = "#171823";
        for (const wheel of [-0.51, 0.51]) {
          ctx.beginPath();
          ctx.arc(wheel, 0.63, 0.2, 0, 2 * Math.PI);
          ctx.fill();
        }
      } else if (material === "geode") {
        line(-0.6, 0.3, 0.25, -0.42, "#fff2d0", 0.08);
        line(0.1, -0.23, 0.48, 0.15, "#fff2d0", 0.045);
      } else if (material === "cluster") {
        line(-0.51, 0.5, -0.22, 0.42, rim, 0.07);
        line(0.53, 0.28, 0.7, 0.05, rim, 0.055);
      }
      ctx.restore();
    }

    function jawGap(tick = state.ticks) {
      if (!jaws || state.result) return 8;
      const progress = Math.min((tick - jaws.tick) / 12, 1);
      const eased = 1 - (1 - progress) ** 2;
      return jaws.from + (jaws.to - jaws.from) * eased;
    }

    function drawHook(head, model) {
      const { held } = model;
      const age = held ? model.ticks - held.caughtAt : Infinity;
      const closure = Math.min(age / 12, 1);
      const open = held
        ? 3 + 5 * (1 - closure) ** 2
        : !touchCast
          ? jawGap()
          : 8;
      ctx.save();
      ctx.translate(head.x, head.y);
      ctx.rotate(-model.angle);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (const side of [-1, 1]) {
        const contact = held?.jawSide === side && age < 16;
        ctx.strokeStyle = contact ? "#b25d2b" : "#8c5a39";
        ctx.lineWidth = rules.clawStroke + (contact ? 1 - age / 16 : 0);
        const [[x, y], ...points] = rules.jawPath(open, side);
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (const [px, py] of points) ctx.lineTo(px, py);
        ctx.stroke();
      }
      ctx.fillStyle = "#9e683d";
      ctx.fillRect(-2, -7, 4, 5);
      ctx.restore();
    }

    function loadSway(mineral, tick) {
      const age = tick - mineral.caughtAt;
      return rules.heavyLoad(mineral.material)
        ? Math.sin(age * 0.19) * 0.14 * Math.exp(-age / 44)
        : 0;
    }

    function movingDeposit(mineral, head, rotation, opacity = 1) {
      const { gripX, gripY, dx, dy } = mineral;
      ctx.save();
      ctx.globalAlpha = opacity;
      ctx.translate(head.x + gripX, head.y + gripY);
      ctx.rotate(rotation);
      deposit(mineral, dx - gripX, dy - gripY);
      ctx.restore();
    }

    function drawCable(head, underLoad, tension, releaseAge, model) {
      const { origin, angle, phase } = model;
      const progress = releaseAge / 0.24;
      const bend =
        phase === "back" && progress < 1
          ? 8 * Math.sin(2 * Math.PI * progress) * (1 - progress) ** 2
          : 0;
      ctx.beginPath();
      ctx.moveTo(origin.x, origin.y);
      ctx.quadraticCurveTo(
        (origin.x + head.x) / 2 + Math.cos(angle) * bend,
        (origin.y + head.y) / 2 - Math.sin(angle) * bend,
        head.x,
        head.y,
      );
      ctx.strokeStyle = "#7c675d";
      ctx.lineWidth = 3.5;
      ctx.stroke();
      ctx.strokeStyle = "#fff4dc";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      if (underLoad && tension > 0) {
        ctx.save();
        ctx.globalAlpha = tension;
        ctx.strokeStyle = "#efa966";
        ctx.lineWidth += tension * 0.65;
        ctx.stroke();
        ctx.restore();
      }
    }

    function drawCastGuide(head, model) {
      const { phase, angle } = model;
      const queued = rules.queuedGuide(model);
      if (!queued) {
        const next = !paused && rules.canQueueCast(model);
        if (!next && phase !== "swing" && phase !== "ready") return;
        const start = next ? rules.tip(model, 34) : head;
        const end = rules.tip(model, 55);
        const color = next ? "#776146" : "#997051";
        ctx.setLineDash([2, 4]);
        line(start.x, start.y, end.x, end.y, color, next ? 2 : 1.5);
        ctx.setLineDash([]);
        if (next) {
          const x = Math.cos(angle) * 4;
          const y = -Math.sin(angle) * 4;
          line(end.x - x, end.y - y, end.x + x, end.y + y, color, 2);
        }
        return;
      }
      const { start, end } = queued;
      const pending = touchCast && !state.queuedCast;
      const color = pending ? "#776146" : "#358571";
      const dx = Math.sin(angle);
      const dy = Math.cos(angle);
      if (pending) ctx.setLineDash([4, 4]);
      line(start.x, start.y, end.x, end.y, "#fff4dc", 4);
      line(start.x, start.y, end.x, end.y, color, 2.3);
      if (pending) ctx.setLineDash([]);
      else disc(ctx, color, start.x, start.y, 3);
      for (const side of [-1, 1])
        line(
          end.x - 8 * dx + side * 4 * dy,
          end.y - 8 * dy - side * 4 * dx,
          end.x,
          end.y,
          color,
          2.3,
        );
    }

    function drawEmptyReturn(model) {
      if (paused || model.queuedCast) return;
      const returning = model.phase === "back" && !model.held;
      const returned = model.phase === "swing" && model.emptyReturnTick != null;
      if (!returning && !returned) return;
      const age = returned
        ? (model.ticks - model.emptyReturnTick) / ticksPerSecond
        : 0;
      if (age >= 0.2) return;
      const socket = rules.tip(model, rules.restLength);
      const progress = returning
        ? Math.max(0, 1 - (model.length - rules.restLength) / 66)
        : 1;
      if (progress === 0) return;
      ctx.save();
      ctx.globalAlpha = 1 - age / 0.2;
      ctx.strokeStyle = returning ? "#96734d" : "#358571";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(
        socket.x,
        socket.y,
        10,
        -Math.PI / 2,
        (2 * progress - 0.5) * Math.PI,
      );
      ctx.stroke();
      ctx.restore();
    }

    function draw() {
      const snapshot = touchCast?.proposal ?? state;
      const pose = rules.aimPose(snapshot, carry);
      const model = pose === snapshot ? snapshot : { ...snapshot, ...pose };
      if (model.phase === "shop") {
        paintShop();
        return;
      }
      if (backgroundIndex !== model.chamber) paintBackdrop();
      ctx.drawImage(background, 0, 0, width, height);
      for (const item of model.deposits) {
        if (!item.travel) continue;
        const y = item.y + 18;
        const color = model.brakeTicks ? "#358571" : "#b67747";
        line(
          item.center - item.travel - item.radius,
          y,
          item.center + item.travel + item.radius,
          y,
          "#806e6080",
          1.5,
        );
        for (const side of [-1, 1]) {
          const edge = item.x + side * item.radius;
          line(edge, y - 3, edge, y + 3, color, 1.5);
        }
        line(item.x - item.radius, y, item.x + item.radius, y, color, 2.5);
      }
      for (const item of model.deposits) deposit(item, item.x, item.y);
      const { origin } = model;
      const head = rules.tip(model);
      const releaseAge =
        released && !model.result
          ? (model.ticks - released.tick) / ticksPerSecond
          : Infinity;
      if (releaseAge < 0.58) {
        const direction = Math.sin(released.angle) < 0 ? -1 : 1;
        movingDeposit(
          released.mineral,
          {
            x: released.x + direction * 22 * releaseAge,
            y: released.y + 38 * releaseAge + 230 * releaseAge ** 2,
          },
          released.sway + direction * releaseAge * 2.2,
          Math.min(1, (0.58 - releaseAge) * 5),
        );
      }
      const underLoad = rules.heavyLoad(model.held?.material);
      const tension = underLoad ? rules.loadTension(model) : 0;
      drawCable(head, underLoad, tension, releaseAge, model);
      ctx.fillStyle = "#926f53";
      ctx.fillRect(origin.x - 28, 45, 56, 15);
      ctx.fillStyle = "#e2bf91";
      ctx.fillRect(origin.x - 26, 42, 52, 11);
      ctx.fillStyle = "#719588";
      ctx.fillRect(origin.x - 17, 23, 34, 26);
      ctx.fillStyle = "#eac183";
      ctx.beginPath();
      ctx.arc(origin.x, 39, 11, 0, 2 * Math.PI);
      ctx.fill();
      ctx.fillStyle = "#675849";
      ctx.beginPath();
      ctx.arc(origin.x, 39, 7, 0, 2 * Math.PI);
      ctx.fill();
      const reel = model.length * 0.12;
      line(
        origin.x - Math.cos(reel) * 6,
        39 - Math.sin(reel) * 6,
        origin.x + Math.cos(reel) * 6,
        39 + Math.sin(reel) * 6,
        "#efcb88",
        2.5,
      );
      if (underLoad) {
        for (const side of [-1, 1]) {
          for (let mark = 0; mark < 3; mark++) {
            const x = origin.x + side * (16 + mark * 4);
            line(
              x,
              30,
              x,
              39,
              tension >= (mark + 1) / 3 ? "#ffd183" : "#8f5f4d",
              2,
            );
          }
        }
      }
      if (model.held) {
        movingDeposit(model.held, head, loadSway(model.held, model.ticks));
      }
      drawEmptyReturn(model);
      drawCastGuide(head, model);
      drawHook(head, model);
      drawFeedback(model);
    }

    function drawFeedback(model) {
      if (model.result) return;
      const preview = touchCast?.proposal.event;
      const effect =
        preview && (preview.kind === "catch" || preview.kind === "miss")
          ? preview
          : feedback;
      if (!effect) return;
      const age = (model.ticks - effect.tick) / ticksPerSecond;
      if (age >= feedbackSeconds) return;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - age / feedbackSeconds);
      if (effect.kind === "catch") {
        ctx.globalAlpha = Math.max(0, 1 - age / 0.2);
        disc(ctx, "#995128", effect.x, effect.y, 2.8 + age * 9);
        disc(ctx, "#fff4cf", effect.x, effect.y, 1.5);
      } else if (effect.kind === "bank") {
        const x = model.origin.x + 32;
        const y = 88 - age * 25;
        ctx.font = "700 23px system-ui, sans-serif";
        ctx.lineWidth = 4;
        ctx.strokeStyle = "#fff4d9";
        ctx.fillStyle = "#755437";
        ctx.strokeText("+" + effect.amount, x, y);
        ctx.fillText("+" + effect.amount, x, y);
      } else {
        ctx.fillStyle = effect.kind === "released" ? "#508b9e" : "#bd7a43";
        for (let ray = 0; ray < 6; ray++) {
          const angle = (ray * Math.PI) / 3;
          const radius = 6 + age * 41;
          ctx.fillRect(
            effect.x + Math.cos(angle) * radius,
            effect.y + Math.sin(angle) * radius,
            3,
            3,
          );
        }
      }
      ctx.restore();
    }

    function toggleSound() {
      if (soundOn) {
        soundOn = false;
        sync();
        return;
      }
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      try {
        sound ||= new Audio();
        soundOn = true;
        void sound.resume().catch(() => {
          soundOn = false;
          if (!signal.aborted) sync();
        });
      } catch {
        soundOn = false;
      }
      sync();
    }

    function playSound(event) {
      if (!soundOn || sound?.state !== "running") return;
      const tones = {
        cast: [300, 180, 0.09],
        catch: [290, 200, 0.09],
        heavyCatch: [128, 57, 0.22],
        miss: [140, 75, 0.1],
        bank: [510, 910, 0.19],
        released: [370, 140, 0.18],
        brake: [235, 95, 0.14],
        purchase: [430, 680, 0.12],
        cleared: [580, 980, 0.35],
        won: [650, 1200, 0.42],
        lost: [265, 125, 0.26],
      };
      const tone =
        event.kind === "catch" && rules.heavyLoad(event.material)
          ? "heavyCatch"
          : event.kind;
      const [start, end, seconds] = tones[tone];
      const now = sound.currentTime;
      const oscillator = sound.createOscillator();
      const gain = sound.createGain();
      oscillator.type = tone === "heavyCatch" ? "sine" : "triangle";
      oscillator.frequency.setValueAtTime(start, now);
      oscillator.frequency.exponentialRampToValueAtTime(end, now + seconds);
      gain.gain.setValueAtTime(0.045, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
      oscillator.connect(gain).connect(sound.destination);
      oscillator.start(now);
      oscillator.stop(now + seconds);
    }

    function takeEvent(event = state.event) {
      if (event === lastEvent) return;
      lastEvent = event;
      if (!event) {
        feedback = null;
        return;
      }
      if (event.kind === "cast") jaws = null;
      if (event.kind === "released")
        released = { ...event, sway: loadSway(event.mineral, event.tick) };
      if (["catch", "bank", "released"].includes(event.kind)) {
        jaws = {
          from: jawGap(event.tick),
          to: event.kind === "catch" ? 3 : 8,
          tick: event.tick,
        };
      }
      if (["catch", "bank", "released", "miss"].includes(event.kind))
        feedback = event;
      if (state.ticks - event.tick < 16) playSound(event);
    }

    const number = (value) => Number(value).toLocaleString(i18n.locale);
    const signed = (value) => (value > 0 ? "+" : "") + number(value);
    function displayCounter(field, key, value) {
      setText(field.label, t(key));
      setText(field.value, value);
    }

    function bankReceipt() {
      return feedback?.kind === "bank" &&
        !state.result &&
        (state.phase === "swing" ||
          (state.event?.buffered &&
            state.ticks - feedback.tick < feedbackSeconds * ticksPerSecond))
        ? feedback
        : null;
    }

    function saveProfile(next) {
      profile = next;
      if (!storage) return;
      const text = JSON.stringify(profile);
      if (text === saved) return;
      try {
        storage.setItem(saveKey, text);
        saved = text;
        saveFailed = false;
      } catch {
        saveFailed = true;
      }
    }

    function persist(starting = false) {
      const { phase } = state;
      if (phase === "lost" || phase === "won") {
        saveProfile({
          ...profile,
          best:
            phase === "won"
              ? Math.max(profile.best, state.balance)
              : profile.best,
          checkpoint: null,
        });
        return;
      }
      if (
        phase === "ready" &&
        state.chamber === 0 &&
        !profile.checkpoint &&
        !starting
      )
        return;
      const checkpoint = rules.checkpoint(state);
      if (checkpoint) saveProfile({ ...profile, checkpoint });
    }

    function sync() {
      persist();
      const { phase } = state;
      const active = rules.playing(state);
      const shopping = phase === "shop";
      const seconds = Math.ceil(state.remaining / ticksPerSecond);
      const shortfall = state.goal - state.balance;
      const minutes = Math.floor(seconds / 60);
      const time = minutes + ":" + String(seconds % 60).padStart(2, "0");
      root.dataset.phase = phase;
      root.dataset.urgent = String(active && seconds <= 10);
      root.dataset.onTarget = String(
        state.balance >= (shopping ? state.nextGoal : state.goal),
      );
      board.tabIndex = shopping ? -1 : 0;
      board.setAttribute("aria-label", t(shopping ? "shop" : "board"));
      setText(
        chamber,
        t("chamber", {
          n: state.chamber + 1,
          total: chamberCount,
        }),
      );
      setText(title, t(state.name));
      displayCounter(clock, "time", time);
      goalGap.group.hidden = Boolean(state.result) || shopping;
      if (!goalGap.group.hidden) {
        const key =
          shortfall > 0
            ? "shortfall"
            : state.nextGoal
              ? "carrySurplus"
              : "surplus";
        displayCounter(
          goalGap,
          key,
          shortfall < 0 ? signed(-shortfall) : number(shortfall),
        );
      }
      displayCounter(
        shopping ? shopBalance : balance,
        "balance",
        number(state.balance),
      );
      displayCounter(goal, "goal", number(state.goal));
      clockGauge.max = state.remaining + state.ticks;
      clockGauge.value = state.remaining;
      clockGauge.setAttribute("aria-label", t("time"));
      result.hidden = !state.result || shopping;
      if (!result.hidden) {
        displayCounter(opening, "opening", number(state.result.opening));
        displayCounter(gained, "gained", "+" + number(state.result.gained));
        displayCounter(
          extra,
          shortfall > 0 ? "shortfall" : "surplus",
          number(Math.abs(shortfall)),
        );
      }
      panel.hidden = shopping;
      shop.hidden = !shopping;
      if (shopping) {
        setText(shopSign, t("shop"));
        setText(noticeTitle, t("bulletin"));
        displayCounter(nextGoal, "nextGoal", number(state.nextGoal));
        const needed = Math.max(0, state.nextGoal - state.balance);
        setText(nextNeeded, t("nextNeeded", { amount: number(needed) }));
        setText(nextChamber, t("next"));
        setText(shopInfo, t("spent", { amount: number(state.spent) }));
        const {
          name,
          rocks,
          shallow,
          carts,
          deep,
          coreRoutes,
          brakeRoutes,
          sample,
          releaseRoute,
          cartReleaseLane,
        } = state.intel;
        const report = t("intelRocks", {
          name: t(name),
          rocks: number(rocks),
          shallow: number(shallow),
        });
        const feature = carts
          ? t("intelCarts", { n: number(carts) })
          : deep
            ? t("intelDeep", { n: number(deep) })
            : "";
        const routes = coreRoutes
          .slice(0, rules.coreLoads)
          .map(({ material, sector }) =>
            t("intelCoreRoute", {
              target: t(material),
              side: t("lane_" + sector),
            }),
          );
        if (!routes.length && rocks > 0 && shallow === 0)
          routes.push(t("intelCoreDeep"));
        if (routes.length === 1 && shallow === 1 && rocks > 1)
          routes.push(t("intelCoreOne"));
        const railReport = brakeRoutes.map(({ material, sector }) =>
          t("intelBrakeRoute", {
            target: t(material),
            side: t("lane_" + sector),
          }),
        );
        const sampleReport = sample
          ? t(sample.shallow ? "intelSampleShallow" : "intelSampleDeep", {
              side: t("lane_" + sample.sector),
              amount: number(rules.minSampleReward),
            })
          : "";
        let releaseReport = "";
        if (name === "crossing") {
          releaseReport = cartReleaseLane
            ? t("intelReleaseCartLane", {
                side: t("lane_" + cartReleaseLane),
              })
            : releaseRoute
              ? t("intelReleaseRoute", {
                  side: t("lane_" + releaseRoute.sector),
                  target: t(releaseRoute.material),
                })
              : t("intelReleaseCart");
        }
        setText(
          shopIntel,
          [
            report,
            sampleReport,
            releaseReport,
            feature,
            ...railReport,
            ...routes,
          ]
            .filter(Boolean)
            .join(" "),
        );
        offers.forEach((display, index) => {
          const { id, price } = state.offers[index];
          const { item, name, price: priceTag } = display;
          setText(name, t(id));
          setText(priceTag, number(price));
          item.setAttribute("aria-pressed", String(index === selectedOffer));
          paintSupply(display, id);
        });
        const { id } = state.offers[selectedOffer];
        const { price, stocked, canBuy, nextShortfall } = rules.purchaseQuote(
          state,
          id,
        );
        setText(offerName, t(id));
        setText(offerDescription, supplyDescription(id, price, rocks));
        const pinCount = number(state.stock.release);
        setText(
          offerPreview,
          canBuy
            ? t("purchasePreview", {
                n: pinCount,
                amount: number(nextShortfall),
              })
            : t("releaseCount", { n: pinCount }),
        );
        setText(
          purchase,
          stocked ? t("stocked") : t("buy", { amount: number(price) }),
        );
        purchase.setAttribute(
          "aria-label",
          stocked
            ? `${t(id)} · ${t("stocked")}`
            : t("buyItem", { item: t(id), amount: number(price) }),
        );
        enable(purchase, canBuy);
      }
      const extras = shopping ? state.stock : state.effects;
      const equipped = ["oil", "assay", "reserve"]
        .filter((id) => extras[id])
        .map((id) => t(id));
      if (state.stock.brake) equipped.push(t("brake"));
      if (extras.core)
        equipped.push(
          shopping ? t("core") : t("coreRemaining", { n: number(extras.core) }),
        );
      if (shopping) {
        shopTools.hidden = equipped.length === 0;
        setText(shopTools, equipped.join(" · "));
      } else
        setText(
          tools,
          [t("releaseCount", { n: state.stock.release }), ...equipped].join(
            " · ",
          ),
        );
      let message = t(phase);
      if (phase === "back")
        message = state.held
          ? t("held", { item: t(state.held.material) })
          : t("emptyReeling");
      if (phase === "swing" && state.emptyReturnTick != null)
        message = t("emptyReturned");
      if (phase === "out" && state.event?.buffered)
        message = t("bufferedCastOut");
      if (state.queuedCast) message = t("castQueuedStatus");
      const receipt = bankReceipt();
      if (receipt) {
        const bankMessage = receipt.pin
          ? "sampleBankPin"
          : receipt.bonus
            ? "coreBanked"
            : "banked";
        const delivery = t(bankMessage, {
          item: t(receipt.material),
          amount: number(receipt.amount),
          bonus: number(receipt.bonus),
        });
        message =
          phase === "swing" && !state.queuedCast
            ? delivery
            : delivery + " " + message;
      }
      if (state.result && !shopping) {
        const reason = {
          empty: "mineEmpty",
          expired: "timeUp",
          left: "leftEarly",
        }[state.result.reason];
        message = t(reason) + " " + message;
      }
      if (restored && phase === "ready")
        message = t("restoredChamber") + " " + message;
      setText(status, message);
      const canQueue = rules.canQueueCast(state);
      const label = {
        ready: "start",
        swing: "cast",
        out: "extending",
        back: canQueue ? "queueCast" : "reeling",
        cleared: "openShop",
        lost: "restart",
        won: "restart",
      }[phase];
      if (!shopping)
        setText(action, t(state.queuedCast ? "castQueued" : label));
      enable(
        action,
        !paused &&
          !state.queuedCast &&
          phase !== "out" &&
          (phase !== "back" || canQueue),
      );
      release.hidden = !active;
      setText(release, t("releaseAction", { n: state.stock.release }));
      enable(
        release,
        !paused &&
          phase === "back" &&
          Boolean(state.held) &&
          state.stock.release > 0,
      );
      const braking = Math.ceil(state.brakeTicks / ticksPerSecond);
      const canBrake = rules.canBrake(state);
      brakeButton.hidden = !active || (!braking && !canBrake);
      setText(
        brakeButton,
        braking
          ? t("brakeRunning", { seconds: number(braking) })
          : t("brakeAction"),
      );
      enable(brakeButton, !paused && canBrake);
      pauseButton.hidden = !active;
      setText(pauseButton, common(paused ? "resume" : "pause"));
      leaveButton.hidden =
        state.balance < state.goal || (!active && phase !== "ready");
      setText(leaveButton, t("leaveChamber"));
      leaveButton.setAttribute("aria-keyshortcuts", "E");
      enable(leaveButton, !paused && rules.canLeave(state));
      restartButton.hidden = phase !== "ready" && phase !== "cleared";
      if (phase === "ready" && state.chamber === 0 && !restored)
        restartButton.hidden = true;
      setText(restartButton, t("newExpedition"));
      setText(shopRestart, t("newExpedition"));
      record.hidden = profile.best === 0;
      if (!record.hidden)
        setText(record, t("bestBalance", { amount: number(profile.best) }));
      for (const warning of [saveWarning, shopWarning]) {
        warning.hidden = !saveFailed;
        setText(warning, saveFailed ? common("saveFailed") : "");
      }
      const soundControl = shopping ? shopSound : soundButton;
      setText(soundControl, t(soundOn ? "soundOn" : "soundOff"));
      soundControl.setAttribute("aria-pressed", String(soundOn));
      if (shopping) setText(shopHint, t("shopHint"));
      else if (
        phase === "ready" &&
        state.deposits.some(({ material }) => material === "sampleBox")
      )
        setText(
          hint,
          t("sampleHint", { amount: number(rules.minSampleReward) }),
        );
      else setText(hint, t(leaveButton.hidden ? "hint" : "leaveHint"));
      paintPause(paused, common("paused"));
      pauseCover.hidden = !paused;
    }

    function supplyDescription(id, price, rocks) {
      if (id === "brake")
        return t("brakeInfo", { seconds: number(rules.brakeSeconds) });
      if (id !== "core") return t(id + "Info");
      const info = t("coreInfo", {
        n: number(rules.coreLoads),
        bonus: number(rules.coreReward),
      });
      if (!rocks) return info;
      const one = signed(rules.coreReward - price);
      const two = signed(rules.coreReward * rules.coreLoads - price);
      const net =
        rocks >= rules.coreLoads
          ? t("coreNetTwo", { one, two })
          : t("coreNetOne", { one });
      return info + " " + net;
    }

    function stop() {
      if (frame !== null) window.cancelAnimationFrame(frame);
      frame = last = null;
    }

    function clockRunning() {
      return (
        rules.playing(state) || (touchCast && rules.playing(touchCast.proposal))
      );
    }

    function schedule() {
      if (
        frame === null &&
        clockRunning() &&
        !paused &&
        !suspended &&
        !signal.aborted
      )
        frame = window.requestAnimationFrame(update);
    }

    function update(time) {
      frame = null;
      if (paused || suspended || signal.aborted) return;
      const previous = state.phase;
      const couldQueue = rules.canQueueCast(state);
      const seconds = Math.ceil(state.remaining / ticksPerSecond);
      const braking = Math.ceil(state.brakeTicks / ticksPerSecond);
      const event = state.event;
      const receipt = bankReceipt();
      const focused = document.activeElement;
      advanceClock(time);
      if (
        (!touchCast || !state.result) &&
        (previous !== state.phase ||
          couldQueue !== rules.canQueueCast(state) ||
          seconds !== Math.ceil(state.remaining / ticksPerSecond) ||
          braking !== Math.ceil(state.brakeTicks / ticksPerSecond) ||
          event !== state.event ||
          receipt !== bankReceipt())
      )
        sync();
      if (state.result && !touchCast) finishClock(focused);
      draw();
      schedule();
    }

    function advanceClock(time) {
      const elapsed = time - (last ?? time);
      if (elapsed < 0) return;
      carry += elapsed / 1000;
      last = time;
      while (carry + 1e-9 >= stepTime && clockRunning()) {
        if (touchCast) {
          tickTouchBranch(state, touchCast.baselineEvents);
          tickTouchBranch(touchCast.proposal, touchCast.proposalEvents);
        } else {
          rules.tick(state);
          takeEvent();
        }
        carry = Math.max(0, carry - stepTime);
      }
    }

    function tickTouchBranch(model, events) {
      const previous = model.event;
      rules.tick(model);
      if (model.event !== previous) events.push(model.event);
    }

    function inputTime(event) {
      const now = window.performance.now();
      const stamp = event?.timeStamp;
      return stamp >= 0 && stamp <= now ? stamp : now;
    }

    function finishClock(focused = document.activeElement) {
      stop();
      if (root.contains(focused) && focused !== soundButton)
        action.focus({ preventScroll: true });
    }

    function advanceToInput(time) {
      if (!rules.playing(state)) return true;
      advanceClock(time);
      if (!state.result) return true;
      finishClock();
      sync();
      draw();
      return false;
    }

    function startNewExpedition() {
      restored = false;
      state = rules.create();
      saveProfile({ ...profile, checkpoint: null });
      feedback = released = jaws = lastEvent = null;
      selectedOffer = 0;
      stop();
    }

    function act(event) {
      if (paused || suspended || confirmingRestart || signal.aborted) return;
      const time = inputTime(event);
      resolveTouch(time);
      if (!advanceToInput(time)) return;
      const previous = state.phase;
      restored = false;
      if (previous === "lost" || previous === "won") {
        startNewExpedition();
      } else {
        if (previous === "ready") persist(true);
        rules.advance(state, carry);
        if (previous === "cleared") selectedOffer = 0;
        if (previous === "ready" && rules.playing(state)) {
          last = time;
          carry = 0;
        }
      }
      if (previous === "shop") feedback = released = jaws = lastEvent = null;
      takeEvent();
      sync();
      draw();
      if (previous === "cleared") {
        shop.scrollTop = 0;
        noticeTitle.focus({ preventScroll: true });
      } else if (
        previous === "shop" ||
        previous === "lost" ||
        previous === "won"
      ) {
        action.focus({ preventScroll: true });
      }
      schedule();
    }

    function useTool(event, tool) {
      const time = inputTime(event);
      resolveTouch(time);
      if (paused || suspended || signal.aborted || !rules.playing(state))
        return;
      if (!advanceToInput(time)) return;
      tool(state);
      takeEvent();
      sync();
      draw();
    }

    function useRelease(event) {
      useTool(event, rules.release);
    }

    function useBrake(event) {
      useTool(event, rules.brake);
    }

    function leaveEarly(event) {
      if (paused || suspended || confirmingRestart || signal.aborted) return;
      const time = inputTime(event);
      resolveTouch(time);
      if (!advanceToInput(time) || !rules.leave(state)) return;
      takeEvent();
      restored = false;
      finishClock(leaveButton);
      sync();
      draw();
    }

    function purchaseSupply() {
      if (suspended || signal.aborted || state.phase !== "shop") return;
      if (!rules.buy(state, state.offers[selectedOffer].id)) return;
      takeEvent();
      sync();
    }

    function togglePause(event) {
      const time = inputTime(event);
      resolveTouch(time);
      if (!rules.playing(state) || suspended || signal.aborted) return;
      if (!paused && !advanceToInput(time)) return;
      paused = !paused;
      if (paused) rules.cancelCast(state);
      stop();
      if (!paused) last = time;
      sync();
      draw();
      schedule();
    }

    function park(event) {
      const time = inputTime(event);
      resolveTouch(time);
      if (paused || !rules.playing(state) || signal.aborted) return;
      if (!advanceToInput(time)) return;
      paused = true;
      rules.cancelCast(state);
      stop();
      sync();
      draw();
    }

    function rememberTouch(event, time) {
      lastTouch = {
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        time,
      };
    }

    function withinTap(event, point) {
      return Math.hypot(event.clientX - point.x, event.clientY - point.y) <= 10;
    }

    function beginTouch(event) {
      if (event.pointerType !== "touch") return;
      const time = inputTime(event);
      rememberTouch(event, time);
      if (event.isPrimary === false) {
        resolveTouch(time);
        return;
      }
      if (
        touchCast ||
        paused ||
        suspended ||
        confirmingRestart ||
        signal.aborted
      )
        return;
      if (state.phase !== "ready" && !rules.playing(state)) return;
      if (!advanceToInput(time)) return;
      // Run the cast from the press without committing a gesture that may scroll.
      const proposal = {
        ...state,
        deposits: state.deposits.map((item) => ({ ...item })),
        stock: { ...state.stock },
        effects: { ...state.effects },
      };
      if (!rules.advance(proposal, carry)) return;
      touchCast = {
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        proposal,
        proposalEvents: proposal.event !== state.event ? [proposal.event] : [],
        baselineEvents: [],
      };
      if (state.phase === "ready") {
        last = time;
        carry = 0;
      }
      draw();
      schedule();
    }

    function resolveTouch(time, commit = false) {
      if (!touchCast) return;
      advanceClock(time);
      const { proposal, proposalEvents, baselineEvents } = touchCast;
      touchCast = null;
      if (commit) {
        if (state.phase === "ready") {
          persist(true);
          restored = false;
        }
        Object.assign(state, proposal);
      }
      for (const event of commit ? proposalEvents : baselineEvents)
        takeEvent(event);
      if (state.result) finishClock();
      else if (!rules.playing(state)) stop();
      sync();
      draw();
    }

    function endTouch(event) {
      if (
        event.pointerType !== "touch" ||
        event.pointerId !== lastTouch?.pointerId
      )
        return;
      const time = inputTime(event);
      rememberTouch(event, time);
      if (!touchCast || event.pointerId !== touchCast.pointerId) return;
      const inside = withinTap(event, touchCast);
      if (event.type === "pointermove" && inside) return;
      const commit = event.type === "pointerup" && inside;
      if (commit) board.focus({ preventScroll: true });
      resolveTouch(time, commit);
      schedule();
    }

    listen(canvas, "pointerdown", (event) => {
      if (event.pointerType === "touch") {
        beginTouch(event);
      } else if (
        event.button === 0 &&
        event.isPrimary !== false &&
        (state.phase === "ready" || rules.playing(state))
      ) {
        directPress = {
          pointerId: event.pointerId,
          x: event.clientX,
          y: event.clientY,
        };
        board.focus({ preventScroll: true });
        act(event);
      }
    });
    listen(window, "pointermove", endTouch);
    listen(window, "pointerup", endTouch);
    listen(window, "pointercancel", endTouch);
    listen(canvas, "click", (event) => {
      if (
        event.pointerType === "touch" ||
        event.sourceCapabilities?.firesTouchEvents ||
        (!event.pointerType &&
          event.detail > 0 &&
          lastTouch &&
          inputTime(event) - lastTouch.time < 500 &&
          withinTap(event, lastTouch))
      )
        return;
      if (
        directPress &&
        ((event.pointerId != null &&
          event.pointerId === directPress.pointerId) ||
          (event.detail > 0 && withinTap(event, directPress)))
      ) {
        directPress = null;
        return;
      }
      if (state.phase !== "ready" && !rules.playing(state)) return;
      board.focus({ preventScroll: true });
      act(event);
    });
    listen(root, "keydown", (event) => {
      if (confirmingRestart || event.altKey || event.ctrlKey || event.metaKey)
        return;
      const playing = rules.playing(state);
      const canCast = state.phase === "ready" || playing;
      const castKey =
        canCast &&
        ((event.code === "Space" && event.target === board) ||
          event.code === "ArrowDown");
      const repeatedAction =
        (event.target === action ||
          event.target === leaveButton ||
          event.target === purchase ||
          event.target === nextChamber) &&
        (event.code === "Space" || event.code === "Enter");
      if (event.repeat) {
        if (
          castKey ||
          repeatedAction ||
          (event.code === "KeyE" && !leaveButton.hidden)
        )
          event.preventDefault();
        return;
      }
      if (castKey) {
        event.preventDefault();
        act(event);
      } else if (event.code === "KeyE" && !leaveButton.hidden) {
        event.preventDefault();
        leaveEarly(event);
      } else if (!playing) {
        return;
      } else if (event.code === "ArrowUp") {
        event.preventDefault();
        useRelease(event);
      } else if (event.code === "KeyB") {
        event.preventDefault();
        useBrake(event);
      } else if (event.code === "KeyP") togglePause(event);
    });
    listen(window, "blur", park);
    listen(document, "visibilitychange", () => {
      if (document.hidden) park();
    });
    listen(document, "worktime:languagechange", sync);
    function disposeSound() {
      if (!sound) return;
      void sound.close().catch(() => {});
      sound = null;
    }
    signal.addEventListener("abort", disposeSound, { once: true });
    sync();
    draw();
    return {
      pause() {
        suspended = true;
        park();
      },
      resume() {
        suspended = false;
        schedule();
      },
      dispose() {
        touchCast = null;
        stop();
        disposeSound();
        root.remove();
      },
    };
  },
});
