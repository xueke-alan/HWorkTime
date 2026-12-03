"use strict";
const PocketHost = (() => {
  const host = window.frameElement?.pocketHost;
  const locales = ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"];
  const locale = locales.includes(host?.language) ? host.language : "zh-CN";
  const notice = document.querySelector("#notice");
  const status = notice.querySelector("p");
  const back = notice.querySelector("button");
  document.documentElement.lang = locale;
  if (host) {
    document.title = host.t("name");
    status.textContent = host.t("loading");
    back.textContent = host.t("returnToGames");
    back.onclick = () => host.exit();
  } else {
    back.hidden = true;
  }
  notice.hidden = false;
  const fail = (error) => {
    notice.hidden = false;
    status.textContent = String(error?.message || error);
    if (host) back.focus();
  };
  const pin = notice.querySelector("#pin");
  if (host) {
    const label = () => {
      pin.textContent = host.t(host.pinned() ? "unpin" : "pin");
    };
    pin.hidden = false;
    label();
    pin.onclick = () => {
      host.togglePin();
      label();
    };
  }
  const resourceError = (file) => Error(host.t("loadError", { file }));
  async function resource(path, json = true) {
    try {
      const response = await fetch(path);
      if (response.ok) return await (json ? response.json() : response.text());
    } catch {
      // Use the same message for a failed request or malformed data.
    }
    throw resourceError(path);
  }
  async function vocabulary() {
    if (locale === "en") return {};
    if (locale === "zh-TW" || locale === "zh-HK")
      return resource(locale + ".json");
    if (locale !== "zh-CN")
      return { reviewed: await resource(locale + ".json") };
    const [dictionary, reviewed] = await Promise.all([
      resource("zh-CN.json"),
      resource("zh-CN-reviewed.json"),
    ]);
    return { dictionary, reviewed };
  }
  async function start() {
    if (!host) throw Error("请从口袋伙伴小窗打开游戏。");
    const media = await resource("media.json");
    if (!media.ready) throw Error(host.t("unavailable"));
    if (media.menuIcons) {
      document.documentElement.classList.add("pocket-sprite-menu");
      document.documentElement.style.setProperty(
        "--pocket-menu-sprite",
        'url("main-menu-icons.png")',
      );
    }
    const data = host.read();
    const [markup, scripts, words] = await Promise.all([
      resource("screen.html", false),
      resource("scripts.json"),
      vocabulary(),
    ]);
    const link = (file) =>
      new Promise((resolve, reject) => {
        const el = document.createElement("link");
        el.rel = "stylesheet";
        el.href = file;
        el.onload = resolve;
        el.onerror = () => reject(resourceError(file));
        document.head.insertBefore(
          el,
          document.querySelector('link[href="embedded.css"]'),
        );
      });
    await Promise.all(
      [
        "themes.css",
        "styles.css",
        "src/libs/font-awesome/css/fontawesome.min.css",
        "src/libs/font-awesome/css/solid.min.css",
      ].map(link),
    );
    document.body.className = "theme-default";
    document.body.insertAdjacentHTML("beforeend", markup);
    // Every batch is committed to the site archive in the same JS turn as App.save.
    let current = data;
    const commit = (next) => {
      next = JSON.parse(JSON.stringify(next));
      try {
        host.write(next);
        current = next;
      } catch (error) {
        fail(error);
        throw error;
      }
    };
    const omit = (keys) =>
      commit(
        Object.fromEntries(
          Object.entries(current).filter(([k]) => !keys.includes(k)),
        ),
      );
    window.idbKeyval = {
      get: async (key) => current[key],
      entries: async () => Object.entries(current),
      keys: async () => Object.keys(current),
      setMany: async (entries) =>
        commit({ ...current, ...Object.fromEntries(entries) }),
      set: async (key, value) => commit({ ...current, [key]: value }),
      del: async (key) => omit([key]),
      delMany: async (keys) => omit(keys),
      clear: async () => commit({}),
    };
    PocketHost.words = words;
    notice.hidden = true;
    for (const file of scripts) {
      await new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = file;
        script.onload = resolve;
        script.onerror = () => reject(resourceError(file));
        document.body.append(script);
      });
    }
  }
  return { host, locale, start, fail, resourceError };
})();
PocketHost.start().catch(PocketHost.fail);
