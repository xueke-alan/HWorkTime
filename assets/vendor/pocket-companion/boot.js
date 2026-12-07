"use strict";
const PocketHost = (() => {
  const host = window.frameElement?.pocketHost;
  const locales = ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"];
  const locale = locales.includes(host?.language) ? host.language : "zh-CN";
  const loading = document.querySelector(".loading-text");
  const notice = document.querySelector("#notice");
  const gameError = document.querySelector("#game-error");
  const status = notice.querySelector("p");
  let mediaReady = false;
  document.documentElement.lang = locale;
  if (host) {
    document.addEventListener(
      "contextmenu",
      (event) => {
        if (
          event.button === 2 &&
          (event.pointerType === "mouse" || event.pointerType === undefined)
        )
          event.preventDefault();
      },
      true,
    );
    document.title = host.t("name");
    loading
      .querySelector(".loading-spinner")
      .setAttribute("aria-label", host.t("loading"));
    for (const panel of [notice, gameError]) {
      const back = panel.querySelector("button");
      back.textContent = host.t("returnToGames");
      back.onclick = () => host.exit();
    }
  } else {
    notice.querySelector("button").hidden = true;
  }
  const fail = (error) => {
    const panel = mediaReady ? gameError : notice;
    panel.querySelector("p").textContent = String(error?.message || error);
    loading.hidden = true;
    panel.hidden = false;
    if (host) panel.querySelector("button").focus();
  };
  const folder = notice.querySelector("#folder");
  const importButton = notice.querySelector("#import");
  const input = notice.querySelector("#media-zip");
  const translateError = (error, fallback) =>
    host.t(
      ["invalidPack", "missingFiles", "saveConflict", "invalidSave"].includes(
        error.message,
      )
        ? error.message
        : fallback,
    );
  function showImport() {
    if (!host.importZip) return;
    const state = host.folderState();
    folder.hidden = !state.supported || state.status === "available";
    folder.textContent = host.t(
      state.status === "permission" ? "authorizeFolder" : "chooseFolder",
    );
    importButton.hidden = state.status !== "available";
    importButton.textContent = host.t("importPack");
  }
  async function setup(action, busy, fallback) {
    folder.disabled = importButton.disabled = true;
    status.textContent = host.t(busy);
    try {
      if (await action()) host.restart();
      else status.textContent = host.t("unavailable");
    } catch (error) {
      fail(Error(translateError(error, fallback)));
    } finally {
      folder.disabled = importButton.disabled = false;
      showImport();
    }
  }
  folder.onclick = () =>
    setup(() => host.chooseFolder(), "loading", "folderFailed");
  importButton.onclick = () => input.click();
  input.onchange = () => {
    const file = input.files[0];
    input.value = "";
    if (file)
      void setup(() => host.importZip(file), "importingPack", "importFailed");
  };
  let offline;
  let localMedia;
  const asset = (path) => {
    if (typeof path !== "string") return path;
    const name = path.replace(/^\.\//, "");
    if (name.startsWith("economy-art/")) return host?.codeURL?.(name) || path;
    return localMedia?.url(name) || path;
  };
  const mediaMarkup = (markup) =>
    localMedia && typeof markup === "string"
      ? markup.replace(
          /(<img\b[^>]*?\ssrc\s*=\s*)(["'])(.*?)\2/gi,
          (match, prefix, quote, path) => prefix + quote + asset(path) + quote,
        )
      : markup;
  function useMediaMarkup() {
    // Upstream creates image markup in activity and menu templates throughout
    // the game. This setter is scoped to the disposable game frame.
    const innerHTML = Object.getOwnPropertyDescriptor(
      Element.prototype,
      "innerHTML",
    );
    Object.defineProperty(Element.prototype, "innerHTML", {
      ...innerHTML,
      set(markup) {
        innerHTML.set.call(this, mediaMarkup(markup));
      },
    });
  }
  const resourceError = (file) => Error(host.t("loadError", { file }));
  async function resource(path, json = true) {
    if (offline) return offline.resources[path];
    try {
      const response = await fetch(path);
      if (response.ok) return await (json ? response.json() : response.text());
    } catch {
      // Use the same message for a failed request or malformed data.
    }
    throw resourceError(path);
  }
  async function vocabulary() {
    if (offline) return host.words(locale);
    if (locale === "en") return {};
    if (locale === "zh-TW" || locale === "zh-HK")
      return resource(locale + ".json");
    if (locale !== "zh-CN")
      return { reviewed: await resource(locale + ".json") };
    const [dictionary, reviewed, names, letterCorpus] = await Promise.all([
      resource("zh-CN.json"),
      resource("zh-CN-reviewed.json"),
      resource("zh-CN-names.json"),
      resource("zh-CN-letters.json"),
    ]);
    return { dictionary, reviewed, names, letterCorpus };
  }
  async function measured(name, read) {
    const end = host.startup?.phase(name);
    try {
      return await read();
    } finally {
      end?.();
    }
  }
  function prefetch(name, read) {
    const pending = measured(name, read);
    // The result is used only after the media path has been selected.
    void pending.catch(() => {});
    return pending;
  }
  const bundleURL = (file) => host.codeURL?.(file) ?? file;
  let preloadedBundle;
  function preloadBundle(file) {
    if (!file || host.offline || preloadedBundle === file) return;
    preloadedBundle = file;
    const preload = document.createElement("link");
    preload.rel = "preload";
    preload.as = "script";
    preload.href = bundleURL(file);
    const done = host.startup?.phase("scriptPreload");
    preload.onload = preload.onerror = done ?? null;
    document.head.append(preload);
  }
  async function start() {
    if (!host) throw Error("请从口袋伙伴小窗打开游戏。");
    host.startup?.frameReady();
    const saveRead =
      host.prefetchSave && prefetch("saveRead", () => host.prefetchSave());
    const embeddedData =
      !host.offline &&
      host.offlineData &&
      prefetch("embeddedData", () => host.offlineData());
    if (embeddedData)
      void embeddedData
        .then((data) => preloadBundle(data.resources["scripts.json"]?.bundle))
        .catch(() => {});
    try {
      localMedia = await measured("media", () => host.openMedia?.());
    } catch (error) {
      showImport();
      throw Error(translateError(error, "folderFailed"));
    }
    mediaReady = Boolean(localMedia);
    offline = host.offline || (localMedia && (await embeddedData));
    const media = await resource("media.json").catch((error) => {
      if (!localMedia) showImport();
      throw error;
    });
    if (!localMedia && (host.offline || !media.ready)) {
      showImport();
      throw Error(
        host.t(
          host.folderState && !host.folderState().supported
            ? "unsupportedFolder"
            : "unavailable",
        ),
      );
    }
    mediaReady = true;
    if (!localMedia && media.menuIcons) {
      document.documentElement.classList.add("pocket-sprite-menu");
      document.documentElement.style.setProperty(
        "--pocket-menu-sprite",
        'url("main-menu-icons.png")',
      );
    }
    const link = (file) => {
      if (offline) {
        const style = document.createElement("style");
        style.textContent = offline.styles[file].replace(
          /url\(\s*(?:["']([^"']+)["']|([^\s)]+))\s*\)/g,
          (match, quoted, bare) => {
            const reference = quoted || bare;
            const source = host.codeURL(file);
            const referenceURL = new URL(reference, source);
            const root = host.codeURL("");
            const name = referenceURL.href.startsWith(root)
              ? decodeURIComponent(referenceURL.href.slice(root.length))
              : "";
            return (
              'url("' + (localMedia?.url(name) || referenceURL.href) + '")'
            );
          },
        );
        document.head.insertBefore(
          style,
          document.querySelector("#embedded-style,link[href='embedded.css']"),
        );
        return Promise.resolve();
      }
      return new Promise((resolve, reject) => {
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
    };
    const scriptPlan = async () => {
      const config = await resource("scripts.json");
      if (Array.isArray(config))
        return config.map((file) => [
          file,
          offline ? host.codeURL(file) : file,
        ]);
      if (typeof config?.bundle !== "string" || !config.bundle)
        throw resourceError("scripts.json");
      preloadBundle(config.bundle);
      return [[config.bundle, bundleURL(config.bundle)]];
    };
    const [data, [markup, words], scripts] = await Promise.all([
      saveRead
        ? saveRead.then(() => host.read())
        : measured("saveRead", () => host.read()),
      measured("interfaceData", () =>
        Promise.all([resource("screen.html", false), vocabulary()]),
      ),
      scriptPlan(),
      measured("styles", () =>
        Promise.all(
          [
            "themes.css",
            "styles.css",
            "src/libs/font-awesome/css/fontawesome.min.css",
            "src/libs/font-awesome/css/solid.min.css",
          ].map(link),
        ),
      ),
    ]);
    document.body.className = "theme-default";
    if (localMedia) useMediaMarkup();
    document.body.insertAdjacentHTML("beforeend", mediaMarkup(markup));
    // Every batch is committed to the site archive in the same JS turn as App.save.
    let current = data;
    let writeRevision = 0;
    let appliedRevision = 0;
    const commit = async (next, confirmed = false, fallback) => {
      const revision = ++writeRevision;
      next = JSON.parse(JSON.stringify(next));
      try {
        const written = host.write(next, confirmed, fallback);
        const accepted = confirmed || fallback ? await written : undefined;
        if (revision > appliedRevision) {
          current = accepted ?? next;
          appliedRevision = revision;
        }
      } catch (error) {
        if (!confirmed && !fallback) fail(error);
        throw error;
      }
    };
    const withoutKeys = (keys) =>
      Object.fromEntries(
        Object.entries(current).filter(([key]) => !keys.includes(key)),
      );
    const resetSave = async (retained = {}) => {
      const revision = ++writeRevision;
      // Keep the reset newer than a portable copy that is unavailable now.
      const next = {
        ...retained,
        reset_at: Math.max(
          Date.now(),
          current.last_time ?? 0,
          (current.reset_at ?? 0) + 1,
        ),
      };
      if (!(await host.clear(next))) return false;
      if (revision > appliedRevision) {
        current = next;
        appliedRevision = revision;
      }
      return true;
    };
    window.idbKeyval = {
      get: async (key) => current[key],
      entries: async () => Object.entries(current),
      keys: async () => Object.keys(current),
      setMany: async (entries, confirmed, rollbackPet) => {
        const snapshot = { ...current, ...Object.fromEntries(entries) };
        const fallback =
          rollbackPet &&
          JSON.parse(JSON.stringify({ ...snapshot, pet: rollbackPet }));
        return commit(snapshot, confirmed, fallback);
      },
      replace: (next) => commit(next, true),
      set: async (key, value) => commit({ ...current, [key]: value }),
      del: async (key) => commit(withoutKeys([key])),
      delMany: async (keys) => commit(withoutKeys(keys)),
      resetPet: () => resetSave(withoutKeys(["last_time", "pet"])),
      clear: () => resetSave(),
    };
    PocketHost.words = words;
    if (host.startup) host.startup.scriptRequests = scripts.length;
    await measured("scripts", async () => {
      for (const [file, url] of scripts) {
        await new Promise((resolve, reject) => {
          const script = document.createElement("script");
          script.src = url;
          script.onload = resolve;
          script.onerror = () => reject(resourceError(file));
          document.body.append(script);
        });
      }
    });
  }
  function saveStatus(key) {
    const hint = document.querySelector("#save-status");
    hint.hidden = !key;
    hint.textContent = key ? host.t(key) : "";
  }
  window.PocketHostStatus = saveStatus;
  return { host, locale, start, fail, resourceError, asset, saveStatus };
})();
PocketHost.start().catch(PocketHost.fail);
