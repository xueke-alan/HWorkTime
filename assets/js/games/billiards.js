"use strict";
WorkTimeApp.games.register({
  id: "game-billiards",
  nameKey: "games.billiards.name",
  descriptionKey: "games.billiards.description",
  icon: "game-billiards",
  create({ container, signal }) {
    const G = WorkTimeApp.games,
      R = G.billiardsRules,
      P = G.billiardsPhysics,
      C = G.billiardsChallenges,
      T = G.billiardsTable;
    const archive = WorkTimeApp.services.gameArchive,
      store = archive.session(),
      key = archive.keys["game-billiards"];
    const t = (k, args) => WorkTimeApp.i18n.t("games.billiards." + k, args);
    const common = (k) => WorkTimeApp.i18n.t("games.jump." + k);
    let s = R.create(),
      setup = false,
      suspended = false,
      disposed = false,
      overlay = false,
      warning = "";
    let sim = null,
      frame = null,
      timer = null,
      last = null,
      angle = 0,
      power = 82,
      color = 16,
      pocket = 0,
      placing = false;
    let normal = null,
      challenges = { active: false, best: {}, attempt: null },
      settingsVariant = s.variant,
      pendingMode = s.mode;
    let charge = null,
      strike = null,
      cueFade = null,
      placementPreview = null,
      drops = [],
      poses = new Map(),
      sound = null,
      soundOn = false;
    const level = () => C.levels.find((l) => l.id === challenges.attempt?.id);
    const bankLevel = () =>
      challenges.active && level()?.route ? level() : null;
    const bankRoute = (l) =>
      [
        ...l.route.map((i) => t("bankRail" + i)),
        t("bankPocket" + l.pocket),
      ].join(" → ");
    const result = () =>
      challenges.active ? C.outcome(challenges.attempt) : "";
    try {
      const raw = store.getItem(key);
      if (raw !== null) {
        const restored = archive.normalize("game-billiards", JSON.parse(raw));
        normal = restored.state;
        challenges = restored.challenges || challenges;
        s =
          (challenges.active ? challenges.attempt.state : normal) || R.create();
      }
    } catch {
      warning = "invalid";
    }
    function save() {
      try {
        if (!setup && !challenges.active) normal = s;
        const data = { version: 1, state: normal };
        if (challenges.attempt) data.challenges = challenges;
        store.setItem(key, JSON.stringify(data));
        warning = "";
      } catch {
        warning = "saveFailed";
      }
    }
    function listen(el, event, fn) {
      el.addEventListener(event, fn, { signal });
    }
    function el(parent, tag, cls = "") {
      const n = WorkTimeApp.ui.native.createElement(tag);
      n.className = cls;
      parent.append(n);
      return n;
    }
    function button(parent, fn) {
      const b = el(parent, "button", "game-button");
      b.type = "button";
      listen(b, "click", fn);
      return b;
    }
    function field(parent, tag) {
      const wrap = el(parent, "label", "billiards-field"),
        label = el(wrap, "span"),
        input = el(wrap, tag);
      return { wrap, label, input };
    }
    function options(select, items, selected) {
      if (select.options.length !== items.length) {
        select.replaceChildren();
        for (const [v] of items) {
          const o = el(select, "option");
          o.value = String(v);
        }
      }
      items.forEach(([value, label], i) => {
        select.options[i].value = String(value);
        select.options[i].textContent = label;
      });
      select.value = String(selected);
    }
    const root = el(container, "section", "game-session game-billiards");
    const stage = el(root, "div", "billiards-stage");
    const panel = el(root, "aside", "billiards-panel");
    const court = el(stage, "div", "billiards-court"),
      canvas = el(court, "canvas");
    canvas.tabIndex = 0;
    canvas.width = T.width * 2;
    canvas.height = T.height * 2;
    const catalog = G.createLevelPage(root, "billiards-level-page", signal);
    const settings = catalog.page;
    catalog.setReturn(enterTable);
    const categories = [...R.variants, "bank"];
    const variants = categories.map((id) => {
      const control = button(catalog.categories, () => {
        settingsVariant = id;
        sync();
        help.refresh();
      });
      control.setAttribute("aria-controls", catalog.entries.id);
      return { id, control };
    });
    const modeHeading = el(catalog.entries, "h4", "billiards-section-title");
    const modeGrid = el(
      catalog.entries,
      "div",
      "game-level-grid billiards-mode-grid",
    );
    const modes = R.modes.map((id) => {
      const control = button(modeGrid, () => {
        if (hasMatch(id)) resumeNormal();
        else requestMatch(id, control);
      });
      return { id, control };
    });
    const restart = button(catalog.entries, () =>
      requestMatch(normal.mode, restart),
    );
    const challengeHeading = el(
      catalog.entries,
      "h4",
      "billiards-section-title",
    );
    const levelGrid = el(
      catalog.entries,
      "div",
      "game-level-grid billiards-level-grid",
    );
    const cards = C.levels.map((item) => ({
      item,
      control: button(levelGrid, () => openLevel(item, true)),
    }));
    function hasMatch(mode) {
      return (
        normal?.winner === null &&
        normal.variant === settingsVariant &&
        normal.mode === mode
      );
    }
    function requestMatch(mode, source) {
      pendingMode = mode;
      if (
        normal?.winner === null &&
        (!normal.opening || (s === normal && (sim || strike !== null)))
      )
        prompt.open(source);
      else newMatch();
    }
    function resumeNormal() {
      if (!normal) return;
      if (normal !== s) {
        resetShot();
        s = normal;
        challenges.active = false;
        resetAim();
      }
      enterTable();
    }
    function newMatch() {
      resetShot();
      challenges.active = false;
      s = R.create(settingsVariant, pendingMode);
      resetAim();
      enterTable();
    }
    function enterTable() {
      setup = false;
      save();
      sync();
      help.refresh();
      canvas.focus();
      schedule();
    }
    function resetShot() {
      stop();
      sim = null;
      strike = null;
      cueFade = null;
      placementPreview = null;
      drops = [];
      poses.clear();
    }
    const match = el(panel, "div", "billiards-match");
    const ruleTitle = el(match, "h3", "billiards-rule-title");
    const scores = el(match, "div", "billiards-scores");
    const sides = [0, 1].map(() => {
      const box = el(scores, "div");
      return { box, label: el(box, "span"), points: el(box, "strong") };
    });
    const info = el(match, "div", "billiards-info");
    const turn = el(info, "strong", "billiards-turn"),
      target = el(info, "div", "billiards-target");
    const status = el(info, "div", "billiards-status");
    status.setAttribute("role", "status");
    const back = button(panel, showSetup);
    back.className += " billiards-back";
    const actions = el(panel, "div", "billiards-actions");
    const nominated = field(actions, "select"),
      called = field(actions, "select");
    const fire = button(actions, () => {
      if (humanReady() && placing) confirmPlace();
    });
    const retry = button(actions, () => openLevel(level(), false));
    const next = button(actions, () => openLevel(C.nextLevel(level()), false));
    const reposition = button(actions, () => {
      if (humanReady()) {
        placing = !placing;
        sync();
        canvas.focus();
      }
    });
    const controls = el(catalog.header, "div", "billiards-tools");
    const audioButton = button(controls, () => {
      if (soundOn) {
        soundOn = false;
        sound?.suspend().catch(() => {});
      } else {
        const Audio = window.AudioContext || window.webkitAudioContext;
        if (Audio) {
          try {
            sound ||= new Audio();
            soundOn = true;
            sound.resume().catch(() => {
              soundOn = false;
              sync();
            });
          } catch {
            soundOn = false;
          }
        }
      }
      sync();
    });
    const error = el(root, "div", "billiards-status");
    error.setAttribute("role", "status");
    const prompt = G.createRestartPrompt({
      host: settings,
      signal,
      onOpen() {
        overlay = true;
        stop();
      },
      onCancel() {
        overlay = false;
        sync();
        schedule();
      },
      onConfirm() {
        overlay = false;
        newMatch();
      },
    });
    const help = G.createHelp({
      root,
      controls,
      signal,
      text: () =>
        [
          t("rules" + settingsVariant),
          ["eight", "nine"].includes(settingsVariant) ? t("poolRules") : "",
          settingsVariant === "bank" ? "" : t("rotation"),
          t("controls"),
        ]
          .filter(Boolean)
          .join("\n\n"),
      onChange(open) {
        overlay = open;
        stop();
        sync();
        schedule();
      },
    });
    function showSetup() {
      stop();
      save();
      setup = true;
      settingsVariant = bankLevel() ? "bank" : s.variant;
      sync();
      help.refresh();
      variants.find((v) => v.id === settingsVariant).control.focus();
    }
    function openLevel(item, resume) {
      if (!item) return;
      const existing =
        resume &&
        challenges.attempt?.id === item.id &&
        !C.outcome(challenges.attempt);
      if (!existing || challenges.attempt.state !== s) {
        resetShot();
        if (!existing) challenges.attempt = C.start(item);
        challenges.active = true;
        s = challenges.attempt.state;
        resetAim();
      }
      enterTable();
    }
    function playSound(type, speed) {
      if (!soundOn || sound?.state !== "running") return;
      const now = sound.currentTime;
      const hz = { cue: 820, ball: 1440, rail: 290, pocket: 134 }[type];
      const osc = sound.createOscillator(),
        gain = sound.createGain(),
        duration = type === "pocket" ? 0.11 : 0.045;
      osc.type = type === "ball" ? "sine" : "triangle";
      osc.frequency.setValueAtTime(hz, now);
      osc.frequency.exponentialRampToValueAtTime(hz * 0.48, now + duration);
      gain.gain.setValueAtTime(0.012 + 0.07 * Math.min(1, speed / 800), now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(sound.destination);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };
      osc.start();
      osc.stop(now + duration);
    }
    const cpu = () => !challenges.active && s.mode === "cpu" && s.turn === 1;
    const active = () =>
      !setup &&
      !suspended &&
      !disposed &&
      !overlay &&
      !signal.aborted &&
      !document.hidden &&
      s.winner === null &&
      !result();
    const humanReady = () => active() && !cpu() && !sim && strike === null;
    const needsPocket = () =>
      s.variant === "eight" && !s.opening && R.targets(s)[0] === 8;
    function pocketHint() {
      if (bankLevel() && !setup) return "target";
      if (setup || s.winner !== null || !needsPocket() || result()) return null;
      if (challenges.active || charge || strike !== null || sim)
        return "target";
      return humanReady() && !placing ? "choose" : null;
    }
    function resetAim() {
      placementPreview = null;
      const cue = s.balls.find((b) => !b.id),
        ids = R.targets(s),
        b = s.balls.find((b) => ids.includes(b.id));
      angle = cue && b ? Math.atan2(b.y - cue.y, b.x - cue.x) : 0;
      power = 0;
      color = 16;
      pocket = challenges.active ? (level().pocket ?? 0) : 0;
      placing = !!s.hand;
    }
    function sideName(side) {
      if (s.mode === "cpu" && side === 1) return t("computer");
      return t(s.mode === "doubles" ? "team" : "player", { n: side + 1 });
    }
    function targetName() {
      if (s.variant === "eight") {
        if (needsPocket()) return t("number", { n: 8 });
        return t(["openTable", "solids", "stripes"][s.groups[s.turn]]);
      }
      if (s.variant === "nine") return t("number", { n: R.targets(s)[0] });
      if (s.stage === "red") return t("red");
      return t("color" + (s.stage === "color" ? color : R.targets(s)[0]));
    }
    function draw() {
      let highlight = null;
      if (!setup && !sim && s.winner === null) {
        if (
          s.variant === "nine" ||
          needsPocket() ||
          (s.variant === "snooker" && s.stage === "clear")
        )
          highlight = R.targets(s)[0];
        if (s.variant === "snooker" && s.stage === "color") highlight = color;
      }
      let shakeX = 0,
        shakeY = 0;
      for (const drop of drops) {
        if (!drop.id || drop.speed < 430 || drop.age >= 0.23) continue;
        const a =
          Math.min(3.4, 0.9 + (drop.speed - 430) / 170) *
          (1 - drop.age / 0.23) ** 2;
        shakeX += a * Math.cos(drop.age * 97);
        shakeY += a * 0.65 * Math.sin(drop.age * 123 + 0.8);
      }
      canvas.style.transform =
        shakeX || shakeY
          ? `translate(${Math.max(-4, Math.min(4, shakeX))}px,${Math.max(-3, Math.min(3, shakeY))}px)`
          : "";
      T.draw(canvas, s, sim, {
        placement: placing && humanReady() ? placementPreview : null,
        cueFade,
        charging: !!charge,
        poses,
        angle,
        power,
        pocket,
        highlight,
        strike: strike === null ? null : 1 - (1 - strike / 0.075) ** 2,
        drops,
        aim: humanReady() && !placing,
        route: bankLevel()?.route,
        pocketHint: pocketHint(),
      });
    }
    function syncCatalog() {
      catalog.refresh();
      catalog.selectCategory(
        settingsVariant,
        categories.indexOf(settingsVariant),
      );
      for (const { id, control } of variants) {
        control.textContent = t(id);
        control.setAttribute("aria-pressed", String(id === settingsVariant));
      }
      modeHeading.textContent = t("mode");
      modeHeading.hidden = modeGrid.hidden = settingsVariant === "bank";
      for (const { id, control } of modes) {
        const draft = hasMatch(id);
        G.paintLevelCard(control, {
          text: t(id),
          label: draft ? t(id) + " · " + t("resumeMatch") : t(id),
          draft,
        });
      }
      restart.hidden = !normal || !hasMatch(normal.mode);
      if (!restart.hidden)
        restart.textContent = common("restart") + " · " + t(normal.mode);
      challengeHeading.textContent = t(
        settingsVariant === "bank" ? "bank" : "challenge",
      );
      let number = 0;
      for (const card of cards) {
        const { item, control } = card;
        control.hidden = (item.category ?? item.variant) !== settingsVariant;
        if (control.hidden) continue;
        const title = t("levelN", { n: ++number }),
          best = challenges.best[item.id],
          draft =
            challenges.attempt?.id === item.id &&
            !C.outcome(challenges.attempt),
          info = item.route
            ? bankRoute(item)
            : [
                t("shotLimit", { n: item.limit }),
                best ? t("bestShots", { n: best }) : "",
              ]
                .filter(Boolean)
                .join(" · ");
        G.paintLevelCard(control, {
          text: title,
          label: title + " · " + info,
          complete: !!best,
          draft,
          current: draft,
        });
        if (!card.detail) {
          const preview = el(control, "canvas", "billiards-level-preview");
          preview.width = T.width / 2;
          preview.height = T.height / 2;
          preview.setAttribute("aria-hidden", "true");
          T.draw(
            preview,
            C.start(item).state,
            null,
            item.route
              ? {
                  route: item.route,
                  pocket: item.pocket,
                  pocketHint: "target",
                  highlight: 9,
                }
              : {},
          );
          card.detail = el(control, "small");
        }
        card.detail.textContent = info;
      }
    }
    function sync() {
      if (disposed || signal.aborted) return;
      settings.hidden = !setup;
      panel.hidden = stage.hidden = setup;
      back.textContent = t("back");
      if (setup) syncCatalog();
      audioButton.textContent = t(soundOn ? "soundOn" : "soundOff");
      audioButton.setAttribute("aria-pressed", String(soundOn));
      error.hidden = !warning;
      error.textContent = warning ? t(warning) : "";
      canvas.setAttribute("aria-label", t("name") + " · " + t("controls"));
      if (!setup) {
        const done = s.winner !== null || !!result(),
          can = humanReady(),
          hint = pocketHint(),
          name = sideName(s.turn);
        const bank = bankLevel();
        ruleTitle.textContent = t(bank ? "bank" : s.variant);
        sides.forEach(({ box, label, points }, i) => {
          box.classList.toggle("is-active", i === (done ? s.winner : s.turn));
          label.textContent = sideName(i);
          points.textContent = String(s.scores[i]);
          box.title = t(s.variant === "snooker" ? "points" : "pots");
        });
        const who =
          s.mode === "doubles"
            ? name +
              " · " +
              t("player", { n: s.turn + 1 + 2 * s.seats[s.turn] })
            : name;
        turn.textContent = done
          ? t("won", { who: sideName(s.winner) })
          : t("turn", { who });
        scores.hidden = challenges.active;
        if (challenges.active) {
          const why = result();
          if (why === "bankWrongRail") {
            const { actual, expected } = C.bankVerdict(
              bank,
              challenges.attempt.bankShot,
            );
            turn.textContent = t(why, {
              actual: t("bankRail" + actual),
              expected: t("bankRail" + expected),
            });
          } else
            turn.textContent = why
              ? t(why)
              : t("shotsLeft", { n: level().limit - challenges.attempt.used });
        }
        target.hidden = done && !bank;
        if (!done)
          target.textContent =
            (s.tiebreak
              ? t("blackDecider")
              : t("target", { ball: targetName() })) +
            (s.variant === "snooker"
              ? " · " + t("breakScore", { n: s.stroke })
              : "");
        if (hint === "target" && !challenges.active)
          target.textContent += " · " + t("pocketN", { n: pocket + 1 });
        if (bank) target.textContent = bankRoute(bank);
        else if (challenges.active && !done) {
          const l = level(),
            goal =
              l.variant === "eight"
                ? t("finishEight", { n: l.pocket + 1 })
                : t(
                    l.variant === "snooker"
                      ? "finishColors"
                      : l.id === "nine-3"
                        ? "finishCombo"
                        : "finishNine",
                  );
          target.textContent =
            goal + " · " + t("target", { ball: targetName() });
        }
        const promptText = done
          ? ""
          : sim
            ? t("rolling")
            : cpu()
              ? t("thinking")
              : placing
                ? t(s.hand === "d" ? "placeD" : "placeAny")
                : s.opening
                  ? t("aimHint")
                  : "";
        status.textContent = [
          challenges.active && !bank && result() === "solved"
            ? t("bestShots", { n: challenges.best[level().id] })
            : !challenges.active && s.reason && !sim
              ? t(s.reason)
              : "",
          promptText,
        ]
          .filter(Boolean)
          .join(" · ");
        status.hidden = !status.textContent;
        nominated.wrap.hidden =
          done || s.variant !== "snooker" || s.stage !== "color";
        nominated.label.textContent = t("nominate");
        options(
          nominated.input,
          R.colors.map((id) => [id, t("color" + id)]),
          color,
        );
        called.wrap.hidden = hint !== "choose";
        called.label.textContent = t("pocket");
        options(
          called.input,
          P.pockets.map((_, i) => [i, t("pocketN", { n: i + 1 })]),
          pocket,
        );
        nominated.input.disabled = !can || placing || !!charge;
        called.input.disabled = called.wrap.hidden;
        actions.hidden = !(
          challenges.active ||
          (can && s.hand) ||
          !called.wrap.hidden ||
          !nominated.wrap.hidden
        );
        fire.hidden = !placing || !can;
        fire.textContent = t("confirmPlace");
        retry.hidden = !challenges.active || (bank && !done);
        retry.textContent = t("retryLevel");
        next.hidden =
          !challenges.active || result() !== "solved" || !C.nextLevel(level());
        next.textContent = t("nextLevel");
        reposition.hidden = !s.hand || placing || !can;
        reposition.textContent = t("reposition");
      }
      if (!setup) draw();
    }
    function cancelCharge() {
      if (!charge) return;
      const { source } = charge;
      charge = null;
      power = 0;
      if (typeof source === "number" && canvas.hasPointerCapture(source))
        canvas.releasePointerCapture(source);
      draw();
    }
    function stop() {
      placementPreview = null;
      cancelCharge();
      if (frame !== null) window.cancelAnimationFrame(frame);
      if (timer !== null) clearTimeout(timer);
      frame = timer = last = null;
    }
    const strength = (ms) =>
      100 * (1 - Math.abs(1 - (Math.max(0, ms) % 2000) / 1000));
    function begin(source) {
      if (!humanReady() || charge || placing) return;
      charge = { source, at: performance.now() };
      power = 0;
      sync();
      schedule();
    }
    function release(source, inside) {
      if (charge?.source !== source) return;
      const value = strength(performance.now() - charge.at);
      cancelCharge();
      if (inside && value > 1e-8 && humanReady()) {
        power = value;
        shoot();
      } else sync();
    }
    function shoot() {
      if (!active() || sim || strike !== null) return;
      save();
      strike = 0;
      last = null;
      sync();
      schedule();
    }
    function impact(type, speed, ball, pocket) {
      playSound(type, speed);
      if (type === "pocket")
        drops.push({
          id: ball.id,
          x: ball.x,
          y: ball.y,
          pose: ball.pose,
          speed,
          pocket,
          age: 0,
        });
    }
    function schedule() {
      if (!active()) return;
      if ((sim || charge || strike !== null) && frame === null)
        frame = window.requestAnimationFrame(tick);
      if (!sim && strike === null && cpu() && timer === null)
        timer = setTimeout(() => {
          timer = null;
          if (!active() || sim || strike !== null || !cpu()) return;
          const shot = G.billiardsAi.choose(s);
          if (shot.place)
            Object.assign(
              s.balls.find((b) => !b.id),
              shot.place,
            );
          angle = shot.angle;
          power = shot.power;
          color = shot.color;
          pocket = shot.pocket;
          placing = false;
          shoot();
        }, 350);
    }
    function tick(now) {
      frame = null;
      if (!active()) return;
      const dt =
        last === null ? 0 : Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      if (charge) {
        power = strength(now - charge.at);
        draw();
      } else if (strike !== null) {
        strike = Math.min(0.075, strike + dt);
        draw();
        if (strike >= 0.075) {
          const cue = s.balls.find((b) => !b.id);
          cueFade = { x: cue.x, y: cue.y, angle, age: 0 };
          strike = null;
          sim = P.forVariant(s.variant).start(
            s.balls,
            angle,
            power,
            impact,
            poses,
          );
          playSound("cue", power * 11);
        }
      } else if (sim) {
        if (cueFade) {
          cueFade.age += dt;
          if (cueFade.age >= T.fadeDuration) cueFade = null;
        }
        for (const drop of drops) drop.age += dt;
        drops = drops.filter((d) => d.age < 0.34);
        if (!sim.done) P.forVariant(s.variant).advance(sim, dt);
        if (sim.done && !drops.length && !cueFade) {
          poses = new Map(sim.balls.map((b) => [b.id, b.pose]));
          if (challenges.active) {
            const a = challenges.attempt;
            C.finish(a, sim, { color, pocket });
            if (result() === "solved")
              challenges.best[a.id] = Math.min(
                challenges.best[a.id] ?? Infinity,
                a.used,
              );
          } else R.finish(s, sim, { color, pocket });
          sim = null;
          last = null;
          resetAim();
          save();
          sync();
        } else draw();
      }
      schedule();
    }
    function confirmPlace() {
      placementPreview = null;
      placing = false;
      sync();
      canvas.focus();
    }
    function place(x, y) {
      if (!R.canPlace(s, x, y)) return false;
      Object.assign(
        s.balls.find((b) => !b.id),
        { x, y },
      );
      return true;
    }
    listen(called.input, "change", () => {
      if (pocketHint() !== "choose") return;
      pocket = Number(called.input.value);
      sync();
    });
    listen(nominated.input, "change", () => {
      color = Number(nominated.input.value);
      sync();
    });
    function aimAt(e) {
      const p = T.point(canvas, e, s.variant),
        cue = s.balls.find((b) => !b.id);
      if (Math.hypot(p.x - cue.x, p.y - cue.y) > 0.01)
        angle = Math.atan2(p.y - cue.y, p.x - cue.x);
    }
    listen(canvas, "pointermove", (e) => {
      if (!e.isPrimary || !humanReady() || charge || e.pointerType === "touch")
        return;
      if (placing) {
        const p = T.point(canvas, e, s.variant);
        placementPreview = { ...p, valid: R.canPlace(s, p.x, p.y) };
      } else aimAt(e);
      draw();
    });
    function clearPreview() {
      if (placementPreview) {
        placementPreview = null;
        draw();
      }
    }
    listen(canvas, "pointerleave", clearPreview);
    listen(canvas, "pointerdown", (e) => {
      if (!humanReady() || charge || e.button !== 0 || !e.isPrimary) return;
      canvas.focus();
      const { x, y } = T.point(canvas, e, s.variant);
      if (placing) {
        if (place(x, y)) confirmPlace();
        return;
      }
      if (pocketHint() === "choose") {
        const geometry = P.forVariant(s.variant);
        const i = geometry.pockets.findIndex(
          ([px, py], i) => Math.hypot(px - x, py - y) < geometry.mouths[i] / 2,
        );
        if (i >= 0) {
          pocket = i;
          sync();
          return;
        }
      }
      e.preventDefault();
      aimAt(e);
      canvas.setPointerCapture(e.pointerId);
      begin(e.pointerId);
    });
    listen(canvas, "pointerup", (e) => {
      const p = T.point(canvas, e, s.variant);
      const geometry = P.forVariant(s.variant);
      const rim = (T.width - P.width) / 2,
        verticalRim = (T.height - geometry.height) / 2;
      release(
        e.pointerId,
        p.x >= -rim &&
          p.y >= -verticalRim &&
          p.x <= P.width + rim &&
          p.y <= geometry.height + verticalRim,
      );
    });
    for (const event of ["pointercancel", "lostpointercapture"])
      listen(canvas, event, (e) => {
        if (charge?.source === e.pointerId) {
          cancelCharge();
          sync();
        }
      });
    listen(canvas, "keydown", (e) => {
      if (
        !humanReady() ||
        !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " "].includes(
          e.key,
        )
      )
        return;
      e.preventDefault();
      if (e.key === " ") {
        if (!e.repeat) {
          if (placing) confirmPlace();
          else begin("key");
        }
        return;
      }
      if (charge) return;
      const x = Number(e.key === "ArrowRight") - Number(e.key === "ArrowLeft");
      const y = Number(e.key === "ArrowDown") - Number(e.key === "ArrowUp");
      if (placing) {
        placementPreview = null;
        const cue = s.balls.find((b) => !b.id);
        place(cue.x + x * 4, cue.y + y * 4);
      } else angle += x * (e.shiftKey ? 0.001 : 0.012);
      sync();
    });
    listen(canvas, "keyup", (e) => {
      if (e.key === " ") {
        e.preventDefault();
        release("key", true);
      }
    });
    const abandon = () => {
      clearPreview();
      if (charge) {
        cancelCharge();
        sync();
      }
    };
    listen(canvas, "blur", abandon);
    listen(window, "blur", abandon);
    listen(document, "worktime:languagechange", () => {
      sync();
      help.refresh();
    });
    listen(document, "visibilitychange", () => {
      stop();
      sync();
      schedule();
    });
    resetAim();
    sync();
    schedule();
    return {
      pause() {
        suspended = true;
        stop();
        sync();
      },
      resume() {
        suspended = false;
        sync();
        schedule();
      },
      dispose() {
        disposed = true;
        stop();
        if (sound) void sound.close().catch(() => {});
        root.remove();
      },
    };
  },
});
