"use strict";
(() => {
  const host = PocketHost.host;
  const locale = PocketHost.locale;
  const chinese = locale.startsWith("zh-");
  const simplified = locale === "zh-CN";
  const translate =
    locale === "en"
      ? (value) => value
      : PocketLanguage.translator(
          PocketHost.words,
          () => [App.userName, App.petDefinition?.name],
          locale,
        );
  App.translateText = translate;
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
  window.frameElement.pocketGame = { save };
  window.addEventListener("pagehide", save);
  document.querySelector("[data-open-main-menu]").onclick = () =>
    App.handlers.open_main_menu();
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
    care: "Pet care",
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
            name: host.t(host.pinned() ? "unpin" : "pin"),
            onclick: () => {
              host.togglePin();
            },
          },
          { name: host.t("returnToGames"), onclick: host.exit },
        );
      if (locale !== "en" && method === "displayList") {
        for (const item of visible) {
          if (args[1] === "Care" && item.name === "pet")
            item.name = translate("Pet the pet");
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
