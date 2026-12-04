"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const postcss = require("postcss");

class Element extends EventTarget {
  constructor(tag, owner) {
    super();
    this.tag = tag;
    this.owner = owner;
    this.children = [];
    this.dataset = {};
    this.attributes = new Map();
    this.className = "";
    this.textContent = "";
    this.value = "";
    this.scrollTop = 0;
    this.clientHeight = 100;
  }
  get firstChild() {
    return this.children[0];
  }
  get classList() {
    return {
      contains: (name) => this.className.split(" ").includes(name),
      add: (name) => this.classList.toggle(name, true),
      toggle: (name, on) => {
        const names = new Set(this.className.split(" ").filter(Boolean));
        if (on) names.add(name);
        else names.delete(name);
        this.className = [...names].join(" ");
      },
    };
  }
  append(...children) {
    for (const child of children) {
      child.remove();
      child.parentElement = this;
      this.children.push(child);
      if (this.tag === "select" && child.tag === "option")
        this.value ||= child.value;
    }
  }
  prepend(child) {
    child.remove();
    child.parentElement = this;
    this.children.unshift(child);
  }
  replaceChildren(...children) {
    for (const child of [...this.children]) child.remove();
    this.append(...children);
  }
  showModal() {
    this.open = true;
  }
  close() {
    this.open = false;
    this.onclose?.();
  }
  remove() {
    if (!this.parentElement) return;
    const siblings = this.parentElement.children;
    siblings.splice(siblings.indexOf(this), 1);
    this.parentElement = null;
  }
  setAttribute(key, value) {
    this.attributes.set(key, String(value));
  }
  getAttribute(key) {
    return this.attributes.get(key) ?? null;
  }
  removeAttribute(key) {
    this.attributes.delete(key);
  }
  find(match) {
    for (const child of this.children) {
      if (match(child)) return child;
      const found = child.find(match);
      if (found) return found;
    }
  }
  querySelector(selector) {
    const match = selector.match(/[.#][\w-]+$/)?.[0];
    if (!match) return null;
    return this.find((node) =>
      match.startsWith("#")
        ? node.id === match.slice(1)
        : node.classList.contains(match.slice(1)),
    );
  }
  get isConnected() {
    return this === this.owner.body || Boolean(this.parentElement?.isConnected);
  }
  contains(element) {
    return (
      this === element || this.children.some((node) => node.contains(element))
    );
  }
  closest() {
    return null;
  }
  getClientRects() {
    return [];
  }
  getBoundingClientRect() {
    return { height: 20, top: this.top || 0 };
  }
  scrollTo({ top, behavior }) {
    this.scrollTop = top;
    this.lastScroll = behavior;
  }
  focus() {
    this.owner.activeElement = this;
  }
  click() {
    const event = new Event("click");
    this.dispatchEvent(event);
    this.onclick?.(event);
  }
}

async function verify() {
  const root = path.resolve(__dirname, "../../..");
  const document = Object.assign(new EventTarget(), { hidden: false });
  document.createElement = (tag) => new Element(tag, document);
  document.body = document.activeElement = document.createElement("body");
  document.querySelector = (selector) => document.body.querySelector(selector);
  document.getElementById = (id) => document.querySelector("#" + id);
  function add(parent, name, id) {
    const child = document.createElement("div");
    child.className = name;
    child.id = id;
    parent.append(child);
    return child;
  }
  const workspace = add(document.body, "workspace");
  const main = add(workspace, "work-main");
  const header = add(main, "workspace-header");
  add(main, "panel-content-viewport");
  const launcher = add(workspace, "", "musicOpen");
  const sidebar = add(workspace, "editor");
  const sidebarContent = add(sidebar, "", "sidebarContent");
  const sidebarPage = add(sidebarContent, "", "dayForm");
  sidebarPage.hidden = false;
  const functions = add(sidebar, "sidebar-functions");
  const area = add(functions, "date-info-area");
  const countdown = add(area, "", "dateInfoPanel");
  const musicPanel = add(area, "music-panel", "musicPanel");
  musicPanel.hidden = true;
  musicPanel.setAttribute("role", "tabpanel");
  launcher.setAttribute("aria-controls", musicPanel.id);
  const preferences = new Map();
  const favorites = new Set();
  const selections = [];
  const state = {
    tracks: [],
    libraryRevision: 0,
    collections: { lists: [], later: [] },
    collectionsRevision: 0,
    collectionsLoaded: true,
    paused: true,
    needsAccess: false,
    mode: "list",
    volume: 0.5,
    rate: 1,
    sleep: "off",
    duration: 0,
    position: 0,
  };
  let trackView,
    lyricView,
    footerView,
    footerStatus,
    footerActions,
    controllerCreations = 0,
    accessRequests = 0;
  const controllerListeners = new Set();
  function notifyController() {
    for (const listener of controllerListeners) listener();
  }
  const controller = {
    snapshot: () => state,
    subscribe(listener) {
      controllerListeners.add(listener);
      return () => controllerListeners.delete(listener);
    },
    trackId: (track) => `${track.path}|fixture`,
    async changeCollection(action, { name, listId, trackId }) {
      const { lists, later } = state.collections;
      const list = lists.find((item) => item.id === listId);
      let id;
      if (action === "create") {
        id = "fixture-list";
        lists.push({ id, name: name.trim(), tracks: [] });
      } else if (action === "add") list.tracks.push(trackId);
      else if (action === "rename") list.name = name;
      else if (action === "delete") lists.splice(lists.indexOf(list), 1);
      else if (action === "toggle") {
        if (later.includes(trackId)) later.splice(later.indexOf(trackId), 1);
        else later.push(trackId);
      }
      state.collectionsRevision++;
      return { id, changed: true };
    },
    isFavorite: (track) => favorites.has(track),
    favorite(track) {
      if (!favorites.delete(track)) favorites.add(track);
      state.libraryRevision++;
    },
    select: (track, queue) =>
      selections.push([track.path, [...queue].map((item) => item.path)]),
    seek: (position) => {
      state.position = position;
    },
    toggle() {
      state.paused = !state.paused;
      notifyController();
    },
    previous() {
      state.current = state.tracks.at(-1);
      notifyController();
    },
    next() {
      state.current = state.tracks[0];
      notifyController();
    },
    dispose() {},
  };
  const runtime = {
    state: { status: "available", supported: true, name: "Fixture" },
    subscribe: () => () => {},
  };
  const presentation = Promise.withResolvers();
  let miniOpens = 0;
  const app = {
    services: {
      appBridge: {
        register(appId, actions) {
          assert.equal(appId, "music");
          assert.equal(footerActions, undefined);
          footerActions = actions;
          return {
            publishFooter(status) {
              footerStatus = status && { ...status };
            },
            dispose() {
              footerActions = undefined;
              footerStatus = null;
            },
          };
        },
      },
      assets: { style: async () => {} },
      musicStorage: {
        readPresentation: () => presentation.promise,
        writePresentation: async () => {},
      },
      runtimeFolder: runtime,
    },
    i18n: { locale: "en", subscribe: () => () => {} },
    ui: {
      secondaryControllers: { request: (_names, run) => run(() => true) },
      native: { createElement: document.createElement, updateSlider() {} },
      musicText: (key) => key,
      runtimeFolderText: (key) => key,
      createMusicController() {
        controllerCreations++;
        return controller;
      },
      createMediaSelectGroup: () => ({ add() {}, sync() {}, dispose() {} }),
      mountMusicToolbar(header, activate) {
        add(header, "", "musicLibraryToggle").onclick = () =>
          activate("library");
        return { setStatusHost() {}, update() {}, dispose() {} };
      },
      mountMusicLibrary(_list, lyrics) {
        return {
          tracks(props) {
            trackView = props;
          },
          lyrics(props) {
            lyricView = props;
            lyrics.children.length = 0;
            props.lines?.forEach((_, index) => {
              const line = add(lyrics, "");
              line.top = index * 40;
            });
          },
          dispose() {},
        };
      },
      mountMusicTransport(_host, activate) {
        return {
          update(_mode, paused) {
            footerView = { activate, paused };
          },
          dispose() {},
        };
      },
      createRuntimeImport: () => ({
        requestAccess() {
          accessRequests++;
        },
        dispose() {},
      }),
      dateInfo: {
        showMusicPanel() {
          miniOpens++;
          musicPanel.hidden = false;
          countdown.hidden = true;
          app.ui.music.refresh();
        },
        hideMusicPanel() {
          musicPanel.hidden = true;
          countdown.hidden = false;
        },
      },
      createWorkspacePageTransition({
        shell,
        toolbar,
        onChange,
        onFadeOut,
        returnFocus,
      }) {
        header.append(toolbar);
        toolbar.hidden = true;
        return {
          isOpen: false,
          async open() {
            this.isOpen = true;
            shell.dataset.state = "opening";
            onChange("opening");
            shell.hidden = false;
            toolbar.hidden = false;
            shell.dataset.state = "open";
            onChange("open");
          },
          async close() {
            if (!this.isOpen) return;
            shell.dataset.state = "closing";
            onChange("closing");
            shell.hidden = true;
            toolbar.hidden = true;
            onFadeOut();
            this.isOpen = false;
            shell.dataset.state = "closed";
            onChange("closed");
            returnFocus()?.focus();
          },
          dispose() {
            toolbar.remove();
          },
        };
      },
    },
  };
  const frames = new Map();
  let serial = 0;
  function flushFrames() {
    for (const [id, run] of frames) {
      frames.delete(id);
      run();
    }
  }
  const context = vm.createContext({
    WorkTimeApp: app,
    document,
    window: new EventTarget(),
    localStorage: {
      setItem: (key, value) => preferences.set(key, value),
      removeItem: (key) => preferences.delete(key),
    },
    requestAnimationFrame(callback) {
      frames.set(++serial, callback);
      return serial;
    },
    cancelAnimationFrame(id) {
      frames.delete(id);
    },
    setTimeout,
    clearTimeout,
  });
  function runSource(file) {
    const filename = path.resolve(process.argv[2] || root, "assets/js", file);
    vm.runInContext(fs.readFileSync(filename, "utf8"), context, { filename });
  }
  const assetsReady = Promise.withResolvers();
  let requests = 0;
  app.ui.loadFeature = async (id, { validate }) => {
    assert.equal(id, "music");
    requests++;
    await assetsReady.promise;
    runSource("ui/music.js");
    assert.ok(validate());
  };
  runSource("music.js");
  assert.equal(controllerCreations, 0, "Music remains lazy");
  assert.equal(footerActions, undefined);
  let selected = true;
  const abandoned = app.ui.music.open({ mini: true, valid: () => selected });
  selected = false;
  const firstOpen = app.ui.music.open({ mini: true });
  assert.equal(requests, 1, "Concurrent requests share the first runtime load");
  assetsReady.resolve();
  await abandoned;
  await new Promise(setImmediate);
  const find = (selector) => document.querySelector(selector);
  const mini = find("#musicPanel");
  const miniPlayer = find(".music-mini-player");
  const miniExpand = find("#musicMiniExpand");
  const full = find("#musicDialog");
  assert.equal(mini.parentElement, area);
  assert.equal(miniPlayer.parentElement, mini);
  assert.ok(!mini.querySelector("#musicMiniClose"));
  assert.ok(!mini.querySelector(".music-mini-title"));
  assert.ok(!mini.querySelector(".music-mini-label"));
  assert.equal(miniExpand.parentElement, miniPlayer);
  assert.equal(mini.getAttribute("role"), "tabpanel");
  assert.equal(
    mini.hidden,
    false,
    "The first selection opens before storage responds",
  );
  assert.equal(full.hidden, true);
  await firstOpen;
  assert.equal(controllerCreations, 1);
  assert.equal(footerStatus, null);
  assert.equal(
    miniOpens,
    1,
    "An abandoned request does not reselect the mini player",
  );
  miniExpand.focus();
  miniExpand.click();
  await new Promise(setImmediate);
  assert.equal(mini.hidden, false);
  assert.equal(countdown.hidden, true);
  assert.equal(full.hidden, false);
  assert.equal(preferences.get("worktime.music.restore"), "1");
  presentation.resolve("mini");
  await presentation.promise;
  assert.equal(
    app.ui.music.isMini,
    false,
    "Late storage preserves the chosen mode",
  );
  app.ui.music.close();
  assert.equal(full.hidden, true);
  assert.equal(mini.hidden, false);
  assert.equal(countdown.hidden, true);
  assert.equal(document.activeElement, miniExpand);
  assert.equal(preferences.has("worktime.music.restore"), false);
  await app.ui.music.expand();
  app.ui.music.minimize();
  assert.equal(mini.hidden, false);
  assert.equal(full.hidden, true);
  assert.equal(sidebarPage.hidden, false);
  assert.equal(countdown.hidden, true);
  assert.equal(launcher.getAttribute("aria-controls"), mini.id);
  assert.equal(document.activeElement, find("#musicMiniExpand"));
  assert.equal(preferences.has("worktime.music.restore"), false);
  const escape = Object.assign(new Event("keydown", { cancelable: true }), {
    key: "Escape",
  });
  miniPlayer.dispatchEvent(escape);
  assert.equal(mini.hidden, true);
  assert.equal(document.activeElement, launcher);
  assert.equal(countdown.hidden, false);
  assert.equal(preferences.has("worktime.music.restore"), false);
  await app.ui.music.expand();
  assert.equal(full.hidden, false);
  assert.equal(mini.hidden, true);
  assert.equal(countdown.hidden, false);
  app.ui.music.close();
  assert.equal(full.hidden, true);
  assert.equal(countdown.hidden, false);
  await app.ui.music.open({ mini: true, restore: true });
  assert.equal(mini.hidden, false);
  assert.equal(document.activeElement, launcher);
  await app.ui.music.expand();
  await app.ui.music.open({ mini: true });
  assert.equal(full.hidden, true);
  assert.equal(mini.hidden, false);
  await app.ui.music.expand();
  assert.equal(mini.hidden, false);
  assert.equal(full.hidden, false);
  assert.equal(launcher.getAttribute("aria-controls"), mini.id);

  const redraw = () => app.ui.music.refresh();
  const emptyAction = find(".music-mini-action");
  assert.equal(find("#musicDialog").dataset.mobileView, "songs");
  assert.equal(find(".music-onboarding").hidden, false);
  assert.equal(emptyAction.hidden, false);
  const alpha = { path: "A.wav", title: "Alpha" };
  const beta = {
    path: "B.wav",
    title: "Beta",
    artist: "Singer",
    album: "Album",
  };
  Object.assign(state, {
    tracks: [beta, alpha],
    current: beta,
    libraryRevision: 1,
    duration: 30,
    coverURL: "blob:cover",
  });
  notifyController();
  assert.equal(footerStatus, null, "Import alone leaves the footer empty");
  redraw();
  assert.equal(find(".music-onboarding").hidden, true);
  assert.equal(
    find("#musicPanel").querySelector(".music-cover").src,
    "blob:cover",
  );
  assert.equal(find(".music-mini-song").textContent, "Beta");
  assert.equal(find(".music-song-meta").textContent, "Singer · Album");
  assert.equal(find(".music-mini-progress").hidden, false);
  assert.equal(find(".music-mini-transport").hidden, false);
  assert.equal(footerView.paused, true);
  Object.assign(state, { paused: false, position: 12 });
  notifyController();
  assert.deepEqual(footerStatus, {
    kind: "playback",
    title: "Beta",
    paused: false,
    canControl: true,
  });
  mini.hidden = true;
  redraw();
  assert(launcher.classList.contains("is-playing"));
  assert.equal(state.position, 12);
  assert.equal(state.current, beta);
  assert.equal(
    state.paused,
    false,
    "A different compact tab leaves playback running",
  );
  mini.hidden = false;
  footerActions.toggle();
  assert.equal(footerStatus.paused, true, "The footer pauses the same player");
  footerActions.previous();
  assert.equal(state.current, alpha);
  assert.equal(footerStatus.title, "Alpha");
  footerActions.next();
  assert.equal(state.current, beta);
  assert.equal(footerStatus.title, "Beta");
  state.position = 0;
  redraw();
  assert(!launcher.classList.contains("is-playing"));

  const longTitle =
    "本地音乐中的一首特别长的歌曲名称 · A long local song title".repeat(3);
  beta.title = longTitle;
  state.libraryRevision++;
  redraw();
  for (const selector of [
    ".music-song-title",
    ".music-compact-song",
    ".music-mini-song",
  ]) {
    assert.equal(find(selector).textContent, longTitle);
    assert.equal(find(selector).dataset.hintText, longTitle);
  }
  beta.title = "Beta";
  state.libraryRevision++;
  redraw();

  const search = find(".music-search");
  const count = find(".music-collection-count");
  assert.equal(count.classList.contains("is-unfiltered"), true);
  assert.equal(
    find(".music-library-actions").contains(find(".music-play-list")),
    true,
  );
  assert.equal(find(".music-filter-row").contains(search), true);
  search.value = "Singer";
  search.oninput();
  assert.equal(count.classList.contains("is-unfiltered"), false);
  trackView.play(beta);
  assert.deepEqual(selections.pop(), ["B.wav", ["B.wav"]]);
  search.value = "";
  search.oninput();
  find(".music-play-list").click();
  assert.deepEqual(selections.pop(), ["A.wav", ["A.wav", "B.wav"]]);
  find("#musicFavorites").click();
  assert.equal(trackView.emptyState, "emptyFavorites");
  assert.equal(count.classList.contains("is-unfiltered"), false);
  trackView.clear();
  assert.equal(find("#musicAllSongs").getAttribute("aria-pressed"), "true");
  const currentFavorite = find("#musicCurrentFavorite");
  currentFavorite.click();
  redraw();
  assert.equal(currentFavorite.getAttribute("aria-pressed"), "true");
  find("#musicFavorites").click();
  search.value = "missing";
  search.oninput();
  assert.equal(trackView.emptyState, "noResults");
  trackView.clear();
  assert.equal(document.activeElement, search);
  assert.equal(trackView.tracks.length, 1);
  assert.equal(find("#musicFavorites").getAttribute("aria-pressed"), "true");

  const railToggle = find("#musicLibraryToggle");
  assert.equal(railToggle.parentElement.parentElement, header);
  const musicWorkspace = find("#musicDialog");
  musicWorkspace.clientWidth = 900;
  railToggle.click();
  assert.equal(railToggle.getAttribute("aria-expanded"), "true");
  assert.equal(find("#musicLibrary").inert, true);
  railToggle.parentElement.dispatchEvent(
    Object.assign(new Event("keydown"), { key: "Escape" }),
  );
  assert.equal(find("#musicLibrary").inert, false);
  assert.equal(document.activeElement, railToggle);
  railToggle.click();
  const modal = find(".music-playlist-dialog");
  const form = modal.children[0];
  const submit = () => form.onsubmit({ preventDefault() {} });
  find(".music-new-playlist").click();
  assert.equal(modal.open, true);
  form.children[2].value = "  晚间  ";
  await submit();
  assert.equal(modal.open, false);
  assert.equal(railToggle.getAttribute("aria-expanded"), "false");
  assert.equal(find(".music-collection-title").textContent, "晚间");
  assert.equal(trackView.emptyState, "playlistEmpty");
  find("#musicAllSongs").click();
  trackView.addToPlaylist(beta);
  await submit();
  trackView.addToPlaylist(alpha);
  await submit();
  const customButton = find(".music-playlist-list").firstChild;
  customButton.click();
  assert.deepEqual(
    Array.from(trackView.tracks, (track) => track.path),
    [beta.path, alpha.path],
  );
  find(".music-play-list").click();
  assert.deepEqual(selections.pop(), [beta.path, [beta.path, alpha.path]]);
  state.tracks = [alpha];
  state.libraryRevision++;
  redraw();
  assert.equal(trackView.tracks[0].missing, true);
  find(".music-play-list").click();
  assert.deepEqual(selections.pop(), [alpha.path, [alpha.path]]);
  state.tracks = [beta, alpha];
  state.libraryRevision++;
  redraw();
  const listActions = find(".music-playlist-actions").children[1];
  listActions.children[0].click();
  form.children[2].value = "轻音乐";
  await submit();
  assert.equal(customButton.textContent, "轻音乐");
  listActions.children[1].click();
  assert.equal(modal.open, true);
  assert.equal(state.collections.lists.length, 1);
  await submit();
  assert.equal(state.collections.lists.length, 0);
  assert.equal(find("#musicAllSongs").getAttribute("aria-pressed"), "true");
  await trackView.toggleLater(beta);
  find("#musicListenLater").click();
  assert.equal(trackView.tracks[0], beta);
  await trackView.toggleLater(beta);
  assert.equal(trackView.emptyState, "playlistEmpty");
  find("#musicAllSongs").click();

  state.position = 7;
  app.ui.music.minimize();
  find("#musicMiniPlay").click();
  assert.equal(
    footerStatus.paused,
    false,
    "The mini player updates the footer",
  );
  await app.ui.music.expand();
  redraw();
  assert.equal(state.position, 7);
  assert.equal(footerView.paused, false);
  assert.equal(trackView.paused, false);
  assert.equal(find("#musicMiniPlay").getAttribute("aria-label"), "pause");
  const tabs = find(".music-mobile-tabs");
  assert.equal(tabs.children.length, 2);
  const details = find("#musicNowPlaying");
  const lyricPane = find("#musicLyrics");
  assert.equal(details.contains(find(".music-now")), true);
  assert.equal(details.contains(lyricPane), true);
  assert.equal(lyricPane.getAttribute("aria-labelledby"), "musicLyricsTitle");
  assert.equal(
    find(".music-controls").find((node) => node.tag === "img"),
    undefined,
  );
  tabs.children[1].click();
  assert.equal(find("#musicDialog").dataset.mobileView, "now");
  assert.equal(Boolean(details.hidden), false);
  assert.equal(Boolean(lyricPane.hidden), false);
  state.details = {
    lyrics: {
      lines: [
        { time: 0, text: "First" },
        { time: 10, text: "Second" },
      ],
    },
  };
  redraw();
  flushFrames();
  assert.equal(lyricView.active, 0);
  const lyrics = find(".music-lyrics");
  const follow = find(".music-lyric-follow");
  assert.equal(find(".music-lyric-header").contains(follow), true);
  lyrics.dispatchEvent(new Event("wheel"));
  state.position = 12;
  redraw();
  flushFrames();
  assert.equal(follow.hidden, false);
  assert.equal(lyricView.active, 1);
  assert.equal(lyrics.lastScroll, "instant");
  follow.click();
  flushFrames();
  assert.equal(lyrics.lastScroll, "smooth");
  assert.equal(follow.hidden, true);
  lyricView.seek(0);
  assert.equal(state.position, 0);
  tabs.children[0].click();
  assert.equal(find("#musicDialog").dataset.mobileView, "songs");
  assert.equal(state.paused, false);
  state.details = { lyrics: { text: "Plain local lyrics" } };
  redraw();
  assert.equal(lyricView.plain, "Plain local lyrics");
  assert.equal(follow.hidden, true);
  state.details = { lyrics: {} };
  redraw();
  assert.equal(lyricView.waiting, false);
  assert.equal(lyricView.plain, undefined);

  state.needsAccess = true;
  runtime.state.status = "permission";
  notifyController();
  assert.equal(footerStatus.canControl, false);
  redraw();
  assert.equal(find("#musicMiniPlay").disabled, true);
  assert.equal(find(".music-mini-progress").hidden, true);
  assert.equal(find(".music-mini-transport").hidden, true);
  assert.equal(trackView.canPlay, false);
  const miniAccess = find(".music-mini-feedback").children.at(-1);
  miniAccess.click();
  assert.equal(accessRequests, 1);
  Object.assign(state, { tracks: [], current: null, paused: true });
  notifyController();
  assert.equal(footerStatus, null, "Emptying the library clears the footer");
  Object.assign(state, { tracks: [alpha], current: alpha, needsAccess: false });
  notifyController();
  assert.equal(
    footerStatus,
    null,
    "The first-play latch resets with the library",
  );
  footerActions.toggle();
  assert.equal(footerStatus.title, "Alpha");
  app.ui.music.dispose();
  assert.equal(footerStatus, null);
  assert.equal(footerActions, undefined);
  assert.equal(controllerListeners.size, 0);
  console.log(
    "Music UI: library rail, playlist editing, filtered playback, lyrics, authorization and footer communication passed.",
  );
}

function verifyArtifacts(directory) {
  const read = (file) => fs.readFileSync(path.join(directory, file), "utf8");
  const css = postcss.parse(read("assets/css/music.css"));
  const panes = css.nodes.find(
    (node) => node.selector === ":is(.music-library, .music-inspector)",
  );
  assert.ok(panes);
  assert.ok(
    !panes.nodes.some((node) =>
      /^(border|border-radius|background|box-shadow)$/.test(node.prop),
    ),
  );
  const inspector = css.nodes.find(
    (node) => node.selector === ".music-inspector",
  );
  assert.equal(
    inspector?.nodes.find((node) => node.prop === "border-inline-start")?.value,
    "1px solid var(--music-edge)",
  );
  const artwork = css.nodes.find((node) => node.selector === ".music-art");
  assert.ok(
    artwork &&
      !artwork.nodes.some((node) =>
        /^(border|background|box-shadow)$/.test(node.prop),
      ),
  );
  assert.ok(
    css.nodes.some(
      (node) =>
        node.name === "container" &&
        node.params === "music-details (height < 460px)",
    ),
  );
  const mini = postcss
    .parse(read("assets/css/site-runtime.css"))
    .nodes.find(
      (node) =>
        node.selector === "body .editor .date-info-area>.media-mini-panel",
    );
  assert.ok(
    mini?.nodes.some((node) => node.prop === "flex" && node.value === "1"),
  );
  css.walkRules(/\.music-mini-player|\.music-panel/, (rule) => {
    assert.ok(
      !rule.nodes.some(
        (node) => node.prop === "position" && node.value === "fixed",
      ),
    );
  });
  assert.doesNotMatch(
    css.toString(),
    /#sidebarContent|\.music-sidebar-heading/,
  );
  assert.ok(
    css.nodes.some(
      (node) =>
        node.name === "container" &&
        node.params === "music-player (width < 760px)",
    ),
  );
  const railDrawer = css.nodes.find(
    (node) =>
      node.name === "container" &&
      node.params === "music-player (width < 1080px)",
  );
  assert.ok(
    railDrawer?.nodes.some(
      (node) =>
        node.selector === ".music-library-rail" &&
        node.nodes.some(
          (decl) => decl.prop === "position" && decl.value === "absolute",
        ),
    ),
  );
  const columns = css.nodes.find((node) => node.selector === ".music-body");
  assert.ok(
    columns?.nodes.some(
      (node) =>
        node.prop === "grid-template-columns" &&
        node.value.startsWith("208px "),
    ),
  );
  const manifest = JSON.parse(read("workspace/.vite/manifest.json"));
  const musicEntry = manifest["src/media/music-entry.ts"].file;
  assert.match(read("workspace/" + musicEntry), /mountMusicToolbar/);
  assert.doesNotMatch(
    read("workspace/" + musicEntry),
    /mountMusicSidebarHeader/,
  );
  const sidebarRuntime = read("assets/js/ui/view-runtime.min.js");
  assert.ok(sidebarRuntime.includes("showMusicPanel"));
  assert.ok(sidebarRuntime.includes("musicPanel"));
  const musicRuntime = read("assets/js/ui/music-runtime.min.js");
  assert.ok(musicRuntime.includes("followLyrics"));
  assert.ok(musicRuntime.includes("showMusicPanel"));
  assert.ok(!musicRuntime.includes("musicMiniClose"));
  assert.ok(!musicRuntime.includes("music-mini-label"));
  const context = vm.createContext({ self: {} });
  vm.runInContext(read("offline-shell.js"), context);
  const musicApp = context.self.WORKTIME_SHELL.apps.find(
    (app) => app.id === "music",
  );
  const files = musicApp.files.map((file) => file.split("?")[0]);
  assert.ok(files.includes("assets/css/music.css"));
  assert.ok(files.includes("workspace/" + musicEntry));
  context.WorkTimeApp = { data: { locales: {}, localeGroups: {} } };
  for (const locale of ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"]) {
    context.WorkTimeApp.data.locales[locale] = {};
    const file = "assets/js/locales/runtime/music/" + locale + ".js";
    assert.ok(files.includes(file), file);
    vm.runInContext(read(file), context);
    for (const key of [
      "playVisible",
      "emptyFavorites",
      "followLyrics",
      "reconnectHint",
      "listenLaterAdd",
      "playlistNew",
      "playlistDeleteConfirm",
    ]) {
      assert.ok(
        context.WorkTimeApp.data.locales[locale]["media.music." + key],
        locale + " " + key,
      );
    }
  }
  console.log(
    "Built music assets: responsive styles, player entry, offline files and all six locales passed.",
  );
}

verify()
  .then(() => {
    if (process.argv[2]) verifyArtifacts(process.argv[2]);
  })
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
