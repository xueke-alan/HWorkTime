"use strict";
// Give the embedded game a clock that excludes time spent on another tab.
function installPocketClock() {
  const nativeTimeout = window.setTimeout.bind(window);
  const nativeClear = window.clearTimeout.bind(window);
  const nativeFrame = window.requestAnimationFrame.bind(window);
  const nativeCancelFrame = window.cancelAnimationFrame.bind(window);
  const timers = new Map();
  const frames = new Map();
  let nextId = 0;
  let pausedAt = null;
  let pausedDuration = 0;
  const now = () => (pausedAt ?? performance.now()) - pausedDuration;

  const scheduleTimer = (id, timer) => {
    timer.handle = nativeTimeout(() => {
      if (pausedAt !== null || !timers.has(id)) return;
      if (timer.repeat) {
        timer.due = now() + timer.delay;
        scheduleTimer(id, timer);
      } else timers.delete(id);
      timer.callback.apply(window, timer.args);
    }, Math.max(0, timer.due - now()));
  };
  const addTimer = (repeat, callback, delay, args) => {
    const id = ++nextId;
    delay = Math.max(0, Number(delay) || 0);
    const timer = { repeat, callback, delay, args, due: now() + delay };
    timers.set(id, timer);
    if (pausedAt === null) scheduleTimer(id, timer);
    return id;
  };
  const removeTimer = (id) => {
    const timer = timers.get(id);
    if (timer) nativeClear(timer.handle);
    timers.delete(id);
  };
  const scheduleFrame = (id, frame) => {
    frame.handle = nativeFrame((time) => {
      if (pausedAt === null && frames.delete(id))
        frame.callback(Math.max(0, time - pausedDuration));
    });
  };
  window.setTimeout = (callback, delay, ...args) =>
    addTimer(false, callback, delay, args);
  window.setInterval = (callback, delay, ...args) =>
    addTimer(true, callback, delay, args);
  window.clearTimeout = window.clearInterval = removeTimer;
  window.requestAnimationFrame = (callback) => {
    const id = ++nextId;
    const frame = { callback };
    frames.set(id, frame);
    if (pausedAt === null) scheduleFrame(id, frame);
    return id;
  };
  window.cancelAnimationFrame = (id) => {
    const frame = frames.get(id);
    if (frame) nativeCancelFrame(frame.handle);
    frames.delete(id);
  };
  return {
    pause() {
      if (pausedAt !== null) return;
      pausedAt = performance.now();
      for (const timer of timers.values()) nativeClear(timer.handle);
      for (const frame of frames.values()) nativeCancelFrame(frame.handle);
    },
    resume() {
      if (pausedAt === null) return;
      pausedDuration += performance.now() - pausedAt;
      pausedAt = null;
      for (const [id, timer] of timers) scheduleTimer(id, timer);
      for (const [id, frame] of frames) scheduleFrame(id, frame);
    },
  };
}

function createClassroomBoard() {
  // 宠、物、教、室, drawn at the classroom background's native pixel size.
  const lettering = [
    ".....#......  ..#....#....  ..#...#..#..  .....#......",
    ".##########.  #.#....#....  #####.#..#..  .##########.",
    ".#........#.  #.###..#####  ..#..#...###  .#........#.",
    ".....#...#..  #.#...#..#.#  #######.#.#.  ..########..",
    "..########..  ..#...#.##.#  ....#...#.#.  ....#.......",
    ".....#.#....  #####..#.#.#  ...####..##.  ...#...#....",
    "....#..#..#.  ..#...#..#.#  ..#...#..##.  ..########..",
    "....#..#.#..  ..#..#..#..#  .#..##...#..  .....#......",
    "...#...##...  ..#....#...#  ..#####..#..  ..########..",
    "..#....#...#  ..#...#....#  ....#...#.#.  .....#......",
    ".#.....#...#  ..#..#...##.  ....#..#...#  .##########.",
    "........###.  ..#.........  ..##..#.....  ............",
  ];
  const board = document.createElement("canvas");
  board.width = 66;
  board.height = lettering.length;
  const context = board.getContext("2d");
  context.fillStyle = "#31d76b";
  context.fillRect(0, 0, board.width, board.height);
  context.fillStyle = "#ffffff";
  lettering.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] === "#") context.fillRect(x + 6, y, 1, 1);
    }
  });
  return board;
}

(() => {
  const host = PocketHost.host;
  const clock = installPocketClock();
  const advancedAudio = new Set();
  const pausedMedia = new Set();
  let paused = false;
  let pausedAnimations = [];
  let suspendedAudio;
  let pendingPoopClick;
  let leaveDialog;
  function clearPoopClick() {
    window.clearTimeout(pendingPoopClick?.timer);
    pendingPoopClick = undefined;
  }
  const playAdvancedSound = App.playAdvancedSound;
  App.playAdvancedSound = function (config) {
    const sound = playAdvancedSound.call(this, config);
    const { element } = sound;
    advancedAudio.add(element);
    const release = () => {
      advancedAudio.delete(element);
      pausedMedia.delete(element);
      element.removeEventListener("ended", release);
      element.removeEventListener("emptied", release);
    };
    element.addEventListener("ended", release);
    element.addEventListener("emptied", release);
    if (paused) {
      pausedMedia.add(element);
      element.pause();
    }
    return sound;
  };
  function pause() {
    if (paused) return;
    paused = true;
    leaveDialog?.close();
    clearPoopClick();
    clock.pause();
    App.mouse.isDown = App.mouse.isInBounds = false;
    pausedAnimations = (document.getAnimations?.() ?? []).filter(
      (animation) => animation.playState === "running",
    );
    for (const animation of pausedAnimations) animation.pause();
    for (const media of [
      ...advancedAudio,
      ...document.querySelectorAll("video"),
    ]) {
      if (media.paused || media.ended) continue;
      pausedMedia.add(media);
      media.pause();
    }
    const audio = App.audioChannel?.audioContext;
    if (audio?.state === "running") {
      suspendedAudio = audio;
      void audio.suspend().catch(() => {});
    }
  }
  function resume() {
    if (!paused) return;
    paused = false;
    clock.resume();
    for (const animation of pausedAnimations) {
      if (animation.playState === "paused") animation.play();
    }
    pausedAnimations = [];
    for (const media of pausedMedia) {
      if (advancedAudio.has(media) || media.isConnected)
        media.play()?.catch?.(() => {});
    }
    pausedMedia.clear();
    if (suspendedAudio) {
      void suspendedAudio.resume().catch(() => {});
      suspendedAudio = null;
    }
  }
  const locale = PocketHost.locale;
  const chinese = locale.startsWith("zh-");
  const simplified = locale === "zh-CN";
  const resolvePetName = PocketLanguage.petNameResolver(PocketHost.words.names);
  App.getPetDisplayName = (pet) => resolvePetName(
    pet,
    !pet?.stats?.is_player_family && App.petDefinition?.friends?.includes(pet),
  );
  App.petNameHtml = (pet) => App.getPetDisplayName(pet)
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const translate =
    locale === "en"
      ? (value) => value
      : PocketLanguage.translator(
          PocketHost.words,
          () => [App.userName, App.petDefinition?.name, App.getPetDisplayName(App.petDefinition)],
          locale,
        );
  const translateMarkup =
    locale === "en"
      ? translate
      : PocketLanguage.translator(
          {
            reviewed: Object.fromEntries(
              Object.entries(PocketHost.words.reviewed ?? {}).filter(([text]) =>
                /<[a-z]/i.test(text),
              ),
            ),
          },
          undefined,
          locale,
        );
  App.translateText = translate;
  App.formatPetDialog = (parts, ...values) => {
    // Translate the template before inserting names, which can contain its wording.
    const message = translate(parts.join("◆"), { protectExactName: false });
    let index = 0;
    return message.replaceAll("◆", () => {
      const value = values[index++];
      if (typeof value === "string") return value; // Game-generated markup or text.
      const name =
        App.petNameHtml(value) || translate("Unknown", { protectExactName: false });
      return `<span class="pocket-dialog-pet-name text-transform-none" translate="no">${name}</span>`;
    });
  };
  App.renderPetSpeech = PocketLanguage.petSpeechRenderer(
    PocketHost.words.reviewed,
  );
  App.renderStoryText = PocketLanguage.storyRenderer(
    PocketHost.words.reviewed,
    () => [App.userName, App.petDefinition?.name],
    locale,
  );
  App.getDialogPages = (text) => PocketLanguage.dialogPages(text, translate);
  const loadClassroom = App.scene.classroom.onLoad;
  let classroomBoard;
  App.scene.classroom.onLoad = () => {
    loadClassroom();
    classroomBoard ??= createClassroomBoard();
    new Object2d({
      parent: App.currentSceneObject,
      z: App.constants.BACKGROUND_Z + 0.1,
      invisible: true,
      onDraw: () => App.drawer.context.drawImage(classroomBoard, 15, 34),
    });
  };
  App.setShellBackground = function (value) {
    this.shellBackground = value;
  };
  const resize = () =>
    document.documentElement.style.setProperty(
      "--screen-scale",
      Math.min(innerWidth, innerHeight) / 192,
    );
  resize();
  window.addEventListener("resize", resize);
  const save = () => App.save();
  function requestLeave(restoreFocus) {
    if (
      !host ||
      paused ||
      !App.loadingEnded ||
      !document.querySelector("#game-error").hidden
    )
      return false;
    if (leaveDialog?.isConnected) {
      leaveDialog.querySelector(".back-btn").focus({ preventScroll: true });
      return true;
    }

    const cancel = () => {
      dialog.close();
      restoreFocus();
    };
    const dialog = App.displayConfirm(
      `<strong id="pocket-leave-title">${host.t("leaveTitle")}</strong><br><span id="pocket-leave-message">${host.t("leaveMessage")}</span>`,
      [
        {
          name: host.t("leaveYes"),
          onclick() {
            dialog.close();
            host.exit();
            return true;
          },
        },
        {
          name: host.t("leaveNo"),
          class: "back-btn",
          onclick() {
            cancel();
            return true;
          },
        },
      ],
    );
    leaveDialog = dialog;
    const close = dialog.close;
    dialog.close = () => {
      close();
      leaveDialog = undefined;
    };
    dialog.style.zIndex = "4";
    dialog.setAttribute("role", "alertdialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-labelledby", "pocket-leave-title");
    dialog.setAttribute("aria-describedby", "pocket-leave-message");
    const [yes, no] = dialog.querySelectorAll("button");
    dialog.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" && event.key !== "Tab") return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "Escape") cancel();
      else
        (document.activeElement === yes ? no : yes).focus({ preventScroll: true });
    });
    no.focus({ preventScroll: true });
    const audio = App.audioChannel?.audioContext;
    if (App.settings.playSound && audio?.state === "suspended")
      void audio.resume().catch(() => {});
    App.playSound("resources/sounds/ui_click_06.ogg", true);
    return true;
  }
  window.frameElement.pocketGame = { save, pause, resume, requestLeave };
  if (host?.isPaused?.()) pause();
  window.addEventListener("pagehide", save);
  let previousPetStatus;
  App.publishPetStatus = () => {
    if (!host?.publishPetStatus) return;
    const next = PocketPetOffline.status(App.pet?.petDefinition);
    if (
      previousPetStatus === next ||
      (previousPetStatus &&
        next &&
        previousPetStatus.hunger === next.hunger &&
        previousPetStatus.mood === next.mood &&
        previousPetStatus.moodLevel === next.moodLevel &&
        previousPetStatus.egg === next.egg &&
        previousPetStatus.name === next.name &&
        previousPetStatus.nameOrigin === next.nameOrigin &&
        previousPetStatus.nameParts?.root === next.nameParts?.root &&
        previousPetStatus.nameParts?.suffix === next.nameParts?.suffix &&
        previousPetStatus.sprite === next.sprite &&
        previousPetStatus.frameSize === next.frameSize &&
        previousPetStatus.stage === next.stage &&
        previousPetStatus.ageHours === next.ageHours &&
        previousPetStatus.sleeping === next.sleeping)
    )
      return;
    previousPetStatus = next;
    host.publishPetStatus(next);
  };
  const canvas = document.querySelector("[data-open-main-menu]");
  const doubleClickMs = 400;
  const canUseCanvas = () =>
    !paused &&
    !App.disableGameplayControls &&
    !App.preventNextGameplayControl &&
    !App.haveAnyDisplays();
  const canCleanRoom = () =>
    canUseCanvas() &&
    App.currentScene === App.scene.home &&
    App.pet?.stats.has_poop_out > 0 &&
    !App.pet.isDuringScriptedState();
  canvas.onclick = (event) => {
    const previous = pendingPoopClick;
    clearPoopClick();
    if (event.detail > 0 && event.button === 0 && canUseCanvas()) {
      const rect = canvas.getBoundingClientRect();
      const x = ((event.clientX - rect.left) * canvas.width) / rect.width;
      const y = ((event.clientY - rect.top) * canvas.height) / rect.height;
      const camera = App.drawer.cameraPosition;
      const hits = (object) => {
        if (
          object.isRemoved ||
          object.hidden ||
          object.absHidden ||
          object.invisible
        )
          return false;
        const box = object.getBoundingBox();
        const left =
          box.x + (object.static ? 0 : camera.x) + (object.positionOffset?.x ?? 0);
        const top =
          box.y + (object.static ? 0 : camera.y) + (object.positionOffset?.y ?? 0);
        return (
          x >= left && x < left + box.width && y >= top && y < top + box.height
        );
      };
      const bubble = App.pet?.activeBubble;
      if (
        bubble?.openWantName &&
        bubble.opacity > 0.05 &&
        hits(bubble) &&
        bubble.openWantName()
      )
        return;

      const poop =
        canCleanRoom() &&
        !hits(App.pet) &&
        App.drawer.selectObjects("poop").find(hits);
      if (poop) {
        const room = App.currentSceneObject;
        if (
          previous?.poop === poop &&
          previous.room === room &&
          previous.pointerType === event.pointerType &&
          event.timeStamp - previous.time <= doubleClickMs
        ) {
          App.handlers.clean();
          return;
        }
        // A single click on the sprite still opens the menu after the gesture window.
        const timer = window.setTimeout(() => {
          pendingPoopClick = undefined;
          if (
            App.currentSceneObject === room &&
            canCleanRoom() &&
            !poop.isRemoved
          )
            App.handlers.open_main_menu();
        }, doubleClickMs);
        pendingPoopClick = {
          poop,
          room,
          pointerType: event.pointerType,
          time: event.timeStamp,
          timer,
        };
        return;
      }
    }
    App.handlers.open_main_menu();
  };
  document.querySelector("[data-close-error]").onclick = () =>
    UI.hide(document.querySelector(".error-container"));
  const excluded = new Set([
    "shell settings",
    "install app",
    "+ view size",
    "- view size",
    "reset view size",
    "notifications",
  ]);
  const excludedSettings = new Set([
    "mods",
    "input code",
    "credits",
    `version ${VERSION || "???"}`.toLowerCase(),
  ]);
  const mainMenuLabels = {
    stats: "Pet information",
    feeding: "Feeding",
    bath: "Cleaning",
    care: "Pet room",
    activity: "Activities",
    stuff: "Items",
    phone: "Phone",
    settings: "Settings",
    back: "Back",
  };
  const displayGrid = App.displayGrid;
  App.displayGrid = function (items) {
    const grid = displayGrid.call(this, items);
    if (items[0]?.id === "stats") {
      grid.classList.add("pocket-main-menu");
      items.forEach((item, index) => {
        const action = item.id ?? "back";
        const labels = mainMenuLabels[action];
        if (!labels) return;
        const button = grid.children[index];
        button.dataset.pocketAction = action;
        button.setAttribute("aria-label", translate(labels));
        const keyBase = document.createElement("span");
        keyBase.className = "pocket-menu-key-base";
        keyBase.setAttribute("aria-hidden", "true");
        button.prepend(keyBase);
      });
    }
    return grid;
  };
  const twoColumnMenus = new Set([
    "Information",
    "Feeding",
    "Cleaning",
    "Stuff",
  ]);
  for (const method of ["displayList", "displayPhoneMenu"]) {
    const originalList = App[method];
    App[method] = function (items, ...args) {
      const isSettings = args[1] === "Settings";
      const filtered = items.filter((item) => {
        const label = String(item.name || "")
          .replace(/<[^>]*>/g, "")
          .trim()
          .toLowerCase();
        return (
          !item.hideInEmbedded &&
          !excluded.has(label) &&
          !item.link &&
          !(isSettings && excludedSettings.has(label))
        );
      });
      const visible = isSettings
        ? filtered.filter(
            (item, index) =>
              item.type !== "separator" ||
              filtered[index - 1]?.type !== "separator",
          )
        : filtered;
      if (isSettings)
        visible.push(
          {
            _mount: (button) => {
              button.textContent = host.t(
                host.isFooterVisible() ? "hideFooterStatus" : "showFooterStatus",
              );
            },
            onclick: (button) => {
              host.setFooterVisible(!host.isFooterVisible());
              button._mount();
              return true;
            },
          },
          { name: host.t("returnToGames"), onclick: host.exit },
        );
      if (locale !== "en" && method === "displayList") {
        for (const item of visible) {
          if (item.type === "info" && item.name?.includes("<"))
            item.name = translateMarkup(item.name);
          const { name, ellipsisLength = 15 } = item;
          if (name === "past generations") {
            item.class = [item.class, "pocket-menu-single-line"]
              .filter(Boolean)
              .join(" ");
          }
          if (
            name?.length > ellipsisLength &&
            !/[</]/.test(name) &&
            translate(name) !== name
          )
            item.ellipsisLength = name.length;
        }
      }
      const list = originalList.call(this, visible, ...args);
      if (method === "displayList" && twoColumnMenus.has(args[1])) {
        list.classList.add("pocket-menu-two-columns");
      }
      return list;
    };
  }
  document.addEventListener("click", (event) => {
    const element = event.target.closest(
      "[data-popup],[data-copy],[data-rewards]",
    );
    if (element?.hasAttribute("data-popup"))
      App.displayPopup(element.dataset.popup);
    if (element?.hasAttribute("data-copy"))
      App.handlers.copyToClipboard(element.dataset.copy);
    if (element?.hasAttribute("data-rewards")) Missions.openRewardsMenu();
  });
  if (locale !== "en") {
    for (const method of ["displayConfirm", "displayPopup", "displayPrompt"]) {
      const original = App[method];
      App[method] = function (content, ...args) {
        // Only reviewed whole messages can replace a dialog's markup.
        if (typeof content === "string" && content.includes("<"))
          content = translateMarkup(content);
        return original.call(this, content, ...args);
      };
    }
    if (chinese)
      moment.defineLocale(locale.toLowerCase(), {
        parentLocale: "en",
        months:
          "一月_二月_三月_四月_五月_六月_七月_八月_九月_十月_十一月_十二月".split(
            "_",
          ),
        relativeTime: {
          future: simplified ? "%s后" : "%s後",
          past: "%s前",
          s: simplified ? "几秒" : "幾秒",
          ss: "%d 秒",
          m: simplified ? "1 分钟" : "1 分鐘",
          mm: simplified ? "%d 分钟" : "%d 分鐘",
          h: simplified ? "1 小时" : "1 小時",
          hh: simplified ? "%d 小时" : "%d 小時",
          d: "1 天",
          dd: "%d 天",
          M: simplified ? "1 个月" : "1 個月",
          MM: simplified ? "%d 个月" : "%d 個月",
          y: "1 年",
          yy: "%d 年",
        },
      });
    if (locale === "ja")
      moment.defineLocale("ja", {
        parentLocale: "en",
        months: Array.from({ length: 12 }, (_, index) => `${index + 1}月`),
        relativeTime: {
          future: "%s後",
          past: "%s前",
          s: "数秒",
          ss: "%d秒",
          m: "1分",
          mm: "%d分",
          h: "1時間",
          hh: "%d時間",
          d: "1日",
          dd: "%d日",
          M: "1か月",
          MM: "%dか月",
          y: "1年",
          yy: "%d年",
        },
      });
    if (locale === "ko")
      moment.defineLocale("ko", {
        parentLocale: "en",
        months: Array.from({ length: 12 }, (_, index) => `${index + 1}월`),
        relativeTime: {
          future: "%s 후",
          past: "%s 전",
          s: "몇 초",
          ss: "%d초",
          m: "1분",
          mm: "%d분",
          h: "1시간",
          hh: "%d시간",
          d: "1일",
          dd: "%d일",
          M: "1개월",
          MM: "%d개월",
          y: "1년",
          yy: "%d년",
        },
      });
    PocketLanguage.install(translate);
    const goToActivities = Activities.goToActivities;
    Activities.goToActivities = function ({ activities, ...options }) {
      // Translate location names before the game numbers and shortens them.
      return goToActivities.call(this, {
        ...options,
        activities: activities.map((activity) => ({
          ...activity,
          name: translate(activity.name),
        })),
      });
    };
  }
})();
