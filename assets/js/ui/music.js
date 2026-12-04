"use strict";
/** A listening room that expands from the calendar without replacing its state. */
WorkTimeApp.ui.music = (() => {
  const t = (key, n) => {
    if (key === "importFiles")
      return WorkTimeApp.ui.runtimeFolderText("importFiles");
    if (key === "importFolder")
      return WorkTimeApp.ui.runtimeFolderText("importFolder");
    if (key === "emptyText")
      return WorkTimeApp.ui.runtimeFolderText("location", { name: "music/" });
    if (key === "accessHint")
      return WorkTimeApp.ui.runtimeFolderText("mediaUnavailable");
    if (key === "label") return WorkTimeApp.ui.runtimeFolderText(key);
    return WorkTimeApp.ui.musicText(key, n);
  };
  const musicAnimations = new Map();
  const menuGhosts = new Set();
  const motionEase = "cubic-bezier(0.22, 1, 0.36, 1)";
  function stopMusicMotion() {
    for (const animation of musicAnimations.values()) animation.cancel();
    musicAnimations.clear();
    for (const ghost of menuGhosts) ghost.remove();
    menuGhosts.clear();
  }
  function musicMotion(element, frames, duration = 260) {
    if (!element || !element.getClientRects().length) return;
    const previous = musicAnimations.get(element);
    const painted = previous && getComputedStyle(element);
    const start = painted && {
      opacity: painted.opacity,
      transform: painted.transform,
    };
    previous?.cancel();
    musicAnimations.delete(element);
    if (document.hidden || WorkTimeApp.i18n.changing) return;
    const animation = WorkTimeApp.ui.animationCompat.animate(
      element,
      start ? [start, frames[frames.length - 1]] : frames,
      { duration, easing: motionEase, fill: "backwards" },
    );
    musicAnimations.set(element, animation);
    animation.finished.then(() => {
      if (musicAnimations.get(element) === animation)
        musicAnimations.delete(element);
    });
    return animation;
  }
  function revealMusic(element, distance = 4) {
    if (dialog.dataset.state !== "open") return;
    for (const [child, animation] of musicAnimations)
      if (child !== element && element.contains(child)) {
        animation.cancel();
        musicAnimations.delete(child);
      }
    musicMotion(element, [
      { opacity: 0.4, transform: `translateY(${distance}px)` },
      { opacity: 1, transform: "none" },
    ]);
  }
  function pulseMusic(element) {
    musicMotion(
      element,
      [
        { opacity: 0.65, transform: "scale(.9)" },
        { opacity: 1, transform: "none" },
      ],
      160,
    );
  }
  function stopLyricScroll() {
    if (scrollFrame) cancelAnimationFrame(scrollFrame);
    scrollFrame = null;
    lyricView.scrollTo({ top: lyricView.scrollTop, behavior: "instant" });
  }
  function musicVisibility() {
    if (document.hidden) {
      stopMusicMotion();
      stopLyricScroll();
    }
  }
  document.addEventListener("visibilitychange", musicVisibility);
  const updateRange = WorkTimeApp.ui.native.updateSlider;
  const controller = WorkTimeApp.ui.createMusicController();
  const dialog = document.createElement("section");
  dialog.id = "musicDialog";
  dialog.className = "music-dialog";
  dialog.hidden = true;
  const bindings = [],
    labels = [];
  let registerBindings = true;
  function node(tag, cls, parent) {
    const element = WorkTimeApp.ui.native.createElement(tag);
    if (cls) element.className = cls;
    parent?.append(element);
    return element;
  }
  function copy(element, key, n) {
    if (registerBindings) bindings.push({ element, key, n });
    element.textContent = t(key, n);
    return element;
  }
  function accessible(element, key) {
    if (registerBindings) labels.push({ element, key });
    element.setAttribute("aria-label", t(key));
    if (key === "returnMain") element.removeAttribute("data-hint-text");
    else element.dataset.hintText = t(key);
  }
  const musicIcons = {
    back: "chevron-left",
    play: "play-arrow",
    pause: "pause",
    previous: "skip-previous",
    next: "skip-next",
    heart: "heart",
    note: "music-notes",
    library: "library-books",
    folder: "folder",
    search: "search",
    locate: "crosshair",
    volume: "text-to-speech",
    muted: "speaker-slash",
    shuffle: "shuffle",
    repeat: "repeat",
    more: "more-horiz",
    plus: "add",
    minimize: "horizontal-rule",
    expand: "window-maximize",
  };
  function icon(name) {
    const id = musicIcons[name] || musicIcons.note;
    return (
      '<svg fill="currentColor" aria-hidden="true"><use href="#icon-' +
      id +
      '"/></svg>'
    );
  }
  function glyphName(glyph) {
    return (
      {
        "‹": "back",
        "▶": "play",
        "⏮": "previous",
        "⏭": "next",
        "♡": "heart",
        "♪": "volume",
        "◎": "locate",
        "+": "plus",
      }[glyph] || glyph
    );
  }
  function setGlyph(element, name) {
    if (element.dataset.musicGlyph === name) return;
    const changed = Boolean(element.dataset.musicGlyph);
    element.dataset.musicGlyph = name;
    element.firstChild.innerHTML = icon(name);
    if (changed) pulseMusic(element.firstChild);
  }
  function button(parent, key, action, glyph) {
    const element = node("button", "music-button", parent);
    element.type = "button";
    if (["importFiles", "importFolder"].includes(key))
      element.dataset.runtimeAction = "import";
    if (glyph) {
      const glyphElement = node("span", "music-glyph", element);
      glyphElement.innerHTML = icon(glyphName(glyph));
      element.dataset.musicGlyph = glyphName(glyph);
      glyphElement.setAttribute("aria-hidden", "true");
      accessible(element, key);
    } else copy(element, key);
    element.addEventListener("click", (event) => {
      if (!element.disabled) pulseMusic(element.querySelector(".music-glyph"));
      action(event);
    });
    return element;
  }
  const selectControls = WorkTimeApp.ui.createMediaSelectGroup("music");
  function select(parent, key, options, change) {
    const label = node("div", "music-select-label", parent);
    const caption = copy(node("label", "", label), key);
    const element = node("select", "", label);
    accessible(element, key);
    for (const [value, text, n] of options) {
      const option = node("option", "", element);
      option.value = value;
      copy(option, text, n);
    }
    element.onchange = () => change(element.value);
    selectControls.add(label, element, caption);
    return element;
  }
  const header = node("div", "music-header workspace-toolbar");
  const toolbarView = WorkTimeApp.ui.mountMusicToolbar(
    header,
    async (action) => {
      switch (action) {
        case "exit":
          close();
          break;
        case "minimize":
          minimize();
          break;
        case "library":
          setRail(dialog.dataset.railOpen !== "true", true);
          break;
        case "access":
          await rescanLibrary();
          break;
        case "cancel":
          controller.cancelScan();
          break;
      }
    },
    t,
  );
  const railToggle = header.querySelector("#musicLibraryToggle");
  const feedback = node("div", "music-feedback", dialog);
  const notice = node("p", "music-notice", feedback);
  notice.setAttribute("role", "status");
  const storageNotice = copy(
    node("p", "music-notice", feedback),
    "storageIssue",
  );
  const statusActions = node("div", "music-status-actions", feedback);
  const playlistFeedback = node("p", "music-notice", feedback);
  playlistFeedback.hidden = true;
  playlistFeedback.setAttribute("role", "status");
  toolbarView.setStatusHost(statusActions);
  const body = node("div", "music-body", dialog);
  const railShade = node("div", "music-rail-shade", body);
  railShade.setAttribute("aria-hidden", "true");
  railShade.onclick = () => setRail(false, true);
  const rail = node("nav", "music-library-rail", body);
  rail.id = "musicLibraryRail";
  accessible(rail, "libraryMenu");
  const navigation = node("div", "music-library-nav", rail);
  const allSongs = button(navigation, "allSongs", () =>
    selectCollection("all"),
  );
  allSongs.id = "musicAllSongs";
  const favoritesButton = button(navigation, "collection", () =>
    selectCollection("favorites"),
  );
  favoritesButton.id = "musicFavorites";
  const laterButton = button(navigation, "listenLater", () =>
    selectCollection("later"),
  );
  laterButton.id = "musicListenLater";
  for (const control of [allSongs, favoritesButton, laterButton])
    control.setAttribute("aria-controls", "musicLibrary");
  const newPlaylist = button(rail, "playlistNew", () =>
    openPlaylistDialog("create"),
  );
  newPlaylist.classList.add("music-new-playlist");
  const playlistList = node("div", "music-playlist-list", rail);
  const management = node("div", "music-rail-management", rail);
  button(management, "importFiles", () => openImport());
  button(management, "importFolder", () => openImport(true));
  const rescanButton = button(management, "rescan", () => void rescanLibrary());
  const library = node("section", "music-library", body);
  library.id = "musicLibrary";
  accessible(library, "library");
  const filters = node("div", "music-filters", library);
  const libraryActions = node("div", "music-library-actions", filters);
  const collectionTitle = node("h3", "music-collection-title", libraryActions);
  const collectionCount = node("p", "music-collection-count", libraryActions);
  collectionCount.setAttribute("role", "status");
  const playList = button(libraryActions, "playVisible", () => {
    if (filteredTracks.length)
      controller.select(filteredTracks[0], filteredTracks);
  });
  playList.classList.add("music-play-list");
  const playlistActions = node(
    "details",
    "music-playlist-actions",
    libraryActions,
  );
  playlistActions.hidden = true;
  const playlistActionsToggle = node(
    "summary",
    "music-menu-toggle",
    playlistActions,
  );
  playlistActionsToggle.innerHTML = icon("more");
  accessible(playlistActionsToggle, "playlistActions");
  const playlistActionPanel = node("div", "music-menu-panel", playlistActions);
  button(playlistActionPanel, "playlistRename", () =>
    openPlaylistDialog("rename"),
  );
  button(playlistActionPanel, "playlistDelete", () =>
    openPlaylistDialog("delete"),
  );
  const filterRow = node("div", "music-filter-row", filters);
  const searchBox = node("div", "music-search-box", filterRow);
  node("span", "music-glyph", searchBox).innerHTML = icon("search");
  const query = node("input", "hw-field music-search", searchBox);
  query.type = "search";
  accessible(query, "search");
  query.placeholder = t("search");
  const sort = select(
    filterRow,
    "sort",
    [
      ["joined", "playlistAddedOrder"],
      ["asc", "asc"],
      ["desc", "desc"],
    ],
    () => {
      selectSignature = "";
      render();
    },
  );
  const joinedSort = sort.firstElementChild || sort.firstChild;
  joinedSort.remove();
  sort.value = "asc";
  const locate = button(
    filterRow,
    "locate",
    () => {
      const path = controller.snapshot().current?.path;
      if (!path) return;
      if (!filteredTracks.some((track) => track.path === path))
        selectCollection("all", false);
      setMobile("songs");
      render();
      const current = list.querySelector('[aria-current="true"]');
      current?.focus({ preventScroll: true });
      current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    },
    "◎",
  );
  const onboarding = node("div", "music-onboarding", library);
  copy(node("h3", "", onboarding), "emptyLibraryTitle");
  copy(node("p", "music-onboarding-text", onboarding), "emptyText");
  const emptyActions = node("div", "music-empty-actions", onboarding);
  const choose = button(emptyActions, "importFiles", () => openImport());
  choose.id = "musicChoose";
  button(emptyActions, "importFolder", () => openImport(true));
  const list = node("ul", "music-tracks", library);
  const playlistDialog = node("dialog", "music-playlist-dialog", dialog);
  playlistDialog.setAttribute("aria-labelledby", "musicPlaylistDialogTitle");
  const playlistForm = node("form", "", playlistDialog);
  const playlistDialogTitle = node("h3", "", playlistForm);
  playlistDialogTitle.id = "musicPlaylistDialogTitle";
  const playlistPrompt = node("p", "", playlistForm);
  const playlistName = node("input", "hw-field", playlistForm);
  playlistName.type = "text";
  accessible(playlistName, "playlistName");
  const playlistDestination = node("select", "", playlistForm);
  accessible(playlistDestination, "playlistAdd");
  const playlistError = node("p", "music-playlist-error", playlistForm);
  playlistError.setAttribute("role", "alert");
  const dialogActions = node(
    "div",
    "music-playlist-dialog-actions",
    playlistForm,
  );
  const playlistCancel = button(dialogActions, "playlistCancel", () =>
    playlistDialog.close(),
  );
  const playlistSubmit = node(
    "button",
    "music-button music-playlist-submit",
    dialogActions,
  );
  playlistSubmit.type = "submit";
  const inspector = node("section", "music-inspector", body);
  inspector.id = "musicNowPlaying";
  accessible(inspector, "nowPlaying");
  const now = node("div", "music-now", inspector);
  const art = node("div", "music-art", now);
  const placeholder = node("span", "music-art-placeholder", art);
  placeholder.innerHTML = '<span class="music-record"></span>';
  placeholder.setAttribute("aria-hidden", "true");
  const cover = node("img", "music-cover", art);
  cover.alt = "";
  cover.hidden = true;
  const nowInfo = node("div", "music-now-info", now);
  const song = node("h3", "music-song-title", nowInfo);
  const songMeta = node("p", "music-song-meta", nowInfo);
  const lyricPane = node("section", "music-lyrics-pane", inspector);
  lyricPane.id = "musicLyrics";
  const lyricHeader = node("div", "music-lyric-header", lyricPane);
  const lyricTitle = copy(
    node("h3", "music-lyric-title", lyricHeader),
    "lyrics",
  );
  lyricTitle.id = "musicLyricsTitle";
  lyricPane.setAttribute("aria-labelledby", lyricTitle.id);
  const lyricFollow = button(lyricHeader, "followLyrics", () => {
    lyricFollowing = true;
    lyricView.focus({ preventScroll: true });
    syncLyricFollow();
    scrollToLyric();
  });
  lyricFollow.classList.add("music-lyric-follow");
  const lyricView = node("div", "music-lyrics", lyricPane);
  lyricView.tabIndex = 0;
  accessible(lyricView, "lyrics");
  const libraryView = WorkTimeApp.ui.mountMusicLibrary(list, lyricView);
  const tabs = node("div", "music-mobile-tabs", dialog);
  tabs.setAttribute("role", "group");
  accessible(tabs, "title");
  const songsTab = button(tabs, "songs", () => setMobile("songs"));
  const mobileNowTab = button(tabs, "nowPlaying", () => setMobile("now"));
  songsTab.setAttribute("aria-controls", library.id);
  mobileNowTab.setAttribute("aria-controls", inspector.id);
  const footer = node("div", "music-controls", dialog);
  const currentInfo = node("div", "music-current", footer);
  const compactSong = node("p", "music-compact-song", currentInfo);
  const currentFavorite = button(
    currentInfo,
    "favorite",
    () => {
      const track = controller.snapshot().current;
      if (track) controller.favorite(track);
    },
    "♡",
  );
  currentFavorite.classList.add("music-favorite");
  currentFavorite.id = "musicCurrentFavorite";
  const centerControls = node("div", "music-player-center", footer);
  const transport = node("div", "music-transport", centerControls);
  const transportView = WorkTimeApp.ui.mountMusicTransport(
    transport,
    (action, source) => {
      pulseMusic(source.querySelector(".music-glyph"));
      const mode = controller.snapshot().mode;
      if (action === "shuffle")
        controller.mode(mode === "shuffle" ? "list" : "shuffle");
      else if (action === "repeat")
        controller.mode(
          mode === "list" ? "one" : mode === "one" ? "order" : "list",
        );
      else controller[action]();
    },
  );
  const progressRow = node("div", "music-progress-row", centerControls);
  const elapsed = node("output", "music-time", progressRow);
  const progress = node("input", "music-progress media-range", progressRow);
  progress.type = "range";
  progress.min = "0";
  progress.step = "0.1";
  progress.value = "0";
  accessible(progress, "progress");
  const duration = node("output", "music-time", progressRow);
  const controls = node("div", "music-control-row", footer);
  const volumeGroup = node("div", "music-volume", controls);
  const mute = button(volumeGroup, "mute", () => controller.mute(), "♪");
  const volume = node("input", "media-range", volumeGroup);
  volume.type = "range";
  volume.min = "0";
  volume.max = "1";
  volume.step = "0.01";
  accessible(volume, "volume");
  volume.oninput = () => {
    updateRange(volume);
    controller.volume(volume.value);
  };
  const settings = node("details", "music-menu music-settings", controls);
  const settingsToggle = node("summary", "music-menu-toggle", settings);
  settingsToggle.innerHTML = icon("more");
  accessible(settingsToggle, "options");
  const settingPanel = node("div", "music-menu-panel", settings);
  const mode = select(
    settingPanel,
    "mode",
    ["order", "list", "one", "shuffle"].map((value) => [value, value]),
    (value) => controller.mode(value),
  );
  const speed = select(settingPanel, "speed", [], (value) =>
    controller.rate(value),
  );
  for (const value of [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]) {
    const option = node("option", "", speed);
    option.value = String(value);
    option.textContent = value + "×";
  }
  const timer = select(
    settingPanel,
    "sleep",
    [
      ["off", "off"],
      ["15", "minutes", 15],
      ["30", "minutes", 30],
      ["60", "minutes", 60],
      ["90", "minutes", 90],
      ["track", "track"],
    ],
    (value) => controller.setSleep(value),
  );
  copy(node("p", "music-shortcut", settingPanel), "shortcut");
  const miniPanel = document.getElementById("musicPanel");
  const mini = node("div", "music-mini-player", miniPanel);
  mini.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    event.preventDefault();
    event.stopPropagation();
    close();
  });
  const miniExpand = button(mini, "expand", () => void expand(), "expand");
  miniExpand.id = "musicMiniExpand";
  const miniContent = node("div", "music-mini-content", mini);
  const miniInfo = node("div", "music-mini-info", miniContent);
  const miniCoverArt = node("div", "music-art music-mini-cover-art", miniInfo);
  miniCoverArt.innerHTML =
    '<span class="music-record" aria-hidden="true"></span>';
  const miniWindowCover = node("img", "music-cover", miniCoverArt);
  miniWindowCover.alt = "";
  miniWindowCover.hidden = true;
  const miniDetails = node("div", "music-mini-details", miniInfo);
  const miniSong = node("h3", "music-mini-song", miniDetails);
  const miniArtist = node("p", "music-mini-artist", miniDetails);
  const miniFeedback = node("div", "music-mini-feedback", miniContent);
  const miniProgressRow = node(
    "div",
    "music-mini-progress music-progress-row",
    mini,
  );
  const miniElapsed = node("output", "music-time", miniProgressRow);
  const miniProgress = node(
    "input",
    "music-progress media-range",
    miniProgressRow,
  );
  miniProgress.id = "musicMiniProgress";
  miniProgress.type = "range";
  miniProgress.min = "0";
  miniProgress.step = "0.1";
  miniProgress.value = "0";
  accessible(miniProgress, "progress");
  const miniDuration = node("output", "music-time", miniProgressRow);
  const miniTransport = node("div", "music-mini-transport", mini);
  const miniPrevious = button(
    miniTransport,
    "previous",
    () => controller.previous(),
    "previous",
  );
  miniPrevious.id = "musicMiniPrevious";
  const miniPlay = button(
    miniTransport,
    "play",
    () => controller.toggle(),
    "play",
  );
  miniPlay.id = "musicMiniPlay";
  const miniNext = button(
    miniTransport,
    "next",
    () => controller.next(),
    "next",
  );
  miniNext.id = "musicMiniNext";
  const miniStatus = node("p", "music-mini-status", miniFeedback);
  miniStatus.setAttribute("role", "status");
  const miniImport = button(miniFeedback, "openLibrary", () => {
    setMobile("songs");
    void expand();
  });
  miniImport.classList.add("music-mini-action");
  const miniAccess = button(miniFeedback, "access", () => {
    if (runtime.state.status === "available") void controller.rescan();
    else void importer.requestAccess();
  });
  miniAccess.classList.add("music-mini-action");
  const workspace = document.querySelector(".workspace");
  const panel = workspace.querySelector(":scope > .work-main");
  panel.querySelector(".panel-content-viewport").append(dialog);
  const runtime = WorkTimeApp.services.runtimeFolder;
  const importer = WorkTimeApp.ui.createRuntimeImport({
    host: dialog,
    statusHost: feedback,
    kind: "music",
    refresh: (result) => controller.rescan(result),
  });
  registerBindings = false;
  let selectedCollection = "all",
    playlistRequest = null,
    playlistSaving = false,
    displayedTracks = [],
    filteredTracks = [],
    filterSignature = "",
    listSignature = "",
    lyricSignature = "",
    lastLyrics,
    lastCover = "",
    lyricIndex = -1,
    dragging = null,
    coverFailed = false,
    disposed = false;
  let lyricFollowing = true,
    lastStatus = "",
    scrollFrame = null,
    renderTimer = null;
  let presentation,
    pendingMini = false,
    openRevision = 0,
    openedFull = false;
  let presentationIssue = false;
  const presentationReady = WorkTimeApp.services.musicStorage
    .readPresentation()
    .then((value) => {
      presentation ??= value === "mini" || value === "full" ? "mini" : "full";
    })
    .catch(() => {
      presentationIssue = true;
      if (!miniPanel.hidden) render();
    });
  let presentationWrites = presentationReady;
  function rememberPresentation(value) {
    if (presentation === value) return;
    presentation = value;
    presentationWrites = presentationWrites
      .catch(() => {})
      .then(() => WorkTimeApp.services.musicStorage.writePresentation(value))
      .catch(() => {
        presentationIssue = true;
        render();
      });
  }
  const main = node("div", "music-main");
  main.append(...dialog.children);
  dialog.append(main);
  const expansion = WorkTimeApp.ui.createWorkspacePageTransition({
    document,
    window,
    workspace,
    panel,
    shell: dialog,
    toolbar: header,
    viewport: main,
    titleId: "musicTitle",
    closeSettings: (options) =>
      WorkTimeApp.ui.workspaceSettingsNavigation?.closeSettings(options),
    returnFocus: () =>
      miniPanel.hidden ? document.getElementById("musicOpen") : miniExpand,
    onEscape: close,
    onFadeOut: showPendingMini,
    onChange(state) {
      if (disposed) return;
      if (state !== "open") {
        stopMusicMotion();
        stopLyricScroll();
        setRail(false);
        if (playlistDialog.open) playlistDialog.close();
      }
      if (state === "open") {
        if (!openedFull) {
          openedFull = true;
          setMobile(controller.snapshot().paused ? "songs" : "now");
        }
        rememberPresentation("full");
        rememberVisibility(true);
      } else if (state === "closed") {
        showPendingMini();
      }
      render();
      if (state === "open") scrollToLyric();
    },
  });
  function format(seconds) {
    const value = Math.floor(seconds || 0);
    return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}`;
  }
  function dynamicLabel(element, key) {
    if (key === "returnMain") element.removeAttribute("data-hint-text");
    else element.dataset.hintText = t(key);
    element.setAttribute("aria-label", t(key));
  }
  const playlistButtons = new Map();
  let railSignature = "";
  function setRail(open, focus = false) {
    const wasOpen = dialog.dataset.railOpen === "true";
    dialog.dataset.railOpen = String(open);
    railToggle.setAttribute("aria-expanded", String(open));
    library.inert = inspector.inert = open && dialog.clientWidth < 1080;
    if (open) {
      settings.open = playlistActions.open = false;
      if (!wasOpen) revealMusic(rail);
      if (focus)
        (
          playlistButtons.get(selectedCollection) ||
          { all: allSongs, favorites: favoritesButton, later: laterButton }[
            selectedCollection
          ] ||
          allSongs
        ).focus();
    } else if (focus && wasOpen) railToggle.focus({ preventScroll: true });
  }
  setRail(false);
  function selectCollection(key, refresh = true) {
    if (selectedCollection !== key) {
      selectedCollection = key;
      query.value = "";
      playlistFeedback.hidden = true;
      const ordered = key !== "all" && key !== "favorites";
      if (ordered) {
        joinedSort.textContent = t("playlistAddedOrder");
        sort.prepend(joinedSort);
      } else joinedSort.remove();
      sort.value = ordered ? "joined" : "asc";
      playlistActions.open = false;
      list.scrollTop = 0;
    }
    setMobile("songs");
    setRail(false, true);
    if (refresh) render();
  }
  function activePlaylist(state) {
    return state.collections.lists.find(
      (item) => item.id === selectedCollection,
    );
  }
  function renderRail(state) {
    const selected = activePlaylist(state);
    if (
      !selected &&
      !["all", "favorites", "later"].includes(selectedCollection)
    )
      selectCollection("all", false);
    rescanButton.disabled = state.busy || state.readingTags;
    const signature = [
      state.collectionsRevision,
      state.collectionsLoaded,
      selectedCollection,
      WorkTimeApp.i18n.locale,
    ].join("/");
    if (signature === railSignature) return;
    railSignature = signature;
    const lists = new Set(state.collections.lists.map((item) => item.id));
    for (const [key, control] of playlistButtons) {
      if (lists.has(key)) continue;
      control.remove();
      playlistButtons.delete(key);
    }
    for (const item of state.collections.lists) {
      let control = playlistButtons.get(item.id);
      if (!control) {
        control = node("button", "music-button", playlistList);
        control.type = "button";
        control.setAttribute("aria-controls", library.id);
        control.dataset.musicPlaylist = item.id;
        control.onclick = () => selectCollection(item.id);
        playlistButtons.set(item.id, control);
      }
      if (control.textContent !== item.name) control.textContent = item.name;
      control.dataset.hintText = item.name;
      control.setAttribute(
        "aria-pressed",
        String(item.id === selectedCollection),
      );
    }
    const labels = {
      all: "allSongs",
      favorites: "collection",
      later: "listenLater",
    };
    collectionTitle.textContent =
      selected?.name || t(labels[selectedCollection]);
    collectionTitle.dataset.hintText = collectionTitle.textContent;
    playlistActions.hidden = !selected;
    newPlaylist.disabled = !state.collectionsLoaded;
    allSongs.setAttribute("aria-pressed", String(selectedCollection === "all"));
    favoritesButton.setAttribute(
      "aria-pressed",
      String(selectedCollection === "favorites"),
    );
    laterButton.setAttribute(
      "aria-pressed",
      String(selectedCollection === "later"),
    );
  }
  function openPlaylistDialog(action, trackId) {
    if (playlistSaving || playlistDialog.open) return;
    const state = controller.snapshot();
    const item = activePlaylist(state);
    const naming = action === "create" || action === "rename";
    if ((action === "rename" || action === "delete") && !item) return;
    const headings = {
      create: "playlistNew",
      rename: "playlistRename",
      delete: "playlistDelete",
      add: "playlistAdd",
    };
    playlistRequest = {
      action,
      trackId,
      listId: item?.id,
      name: item?.name || "",
      source: document.activeElement,
    };
    playlistActions.open = false;
    playlistDialogTitle.textContent = t(headings[action]);
    playlistPrompt.hidden = action !== "delete";
    playlistPrompt.textContent =
      action === "delete" ? t("playlistDeleteConfirm", item.name) : "";
    playlistName.hidden = !naming;
    playlistName.value = action === "rename" ? item.name : "";
    playlistDestination.hidden = action !== "add";
    playlistDestination.replaceChildren();
    if (action === "add") {
      for (const list of state.collections.lists) {
        const option = node("option", "", playlistDestination);
        option.value = list.id;
        option.textContent = list.name;
        option.disabled = list.tracks.includes(trackId);
      }
      const destination = state.collections.lists.find(
        (list) => !list.tracks.includes(trackId),
      );
      if (destination) playlistDestination.value = destination.id;
      else showPlaylistError("playlistAlreadyAdded");
      playlistSubmit.disabled = !destination;
    } else playlistSubmit.disabled = false;
    if (!playlistSubmit.disabled) showPlaylistError("");
    playlistSubmit.textContent = t(
      action === "delete"
        ? "playlistDelete"
        : action === "add"
          ? "playlistAdd"
          : "playlistSave",
    );
    playlistDialog.showModal();
    (naming
      ? playlistName
      : action === "add" && !playlistSubmit.disabled
        ? playlistDestination
        : playlistCancel
    ).focus();
  }
  function showPlaylistError(key) {
    playlistError.hidden = !key;
    playlistError.textContent = key ? t(key) : "";
  }
  playlistDialog.oncancel = (event) => {
    if (playlistSaving) event.preventDefault();
  };
  playlistDialog.onclose = () => {
    if (playlistDialog.open) return;
    const source = playlistRequest?.source;
    playlistRequest = null;
    if (source?.isConnected && source.getClientRects().length)
      source.focus({ preventScroll: true });
    else if (playlistActionsToggle.getClientRects().length)
      playlistActionsToggle.focus({ preventScroll: true });
    else playList.focus({ preventScroll: true });
  };
  playlistForm.onsubmit = async (event) => {
    event.preventDefault();
    if (!playlistRequest || playlistSaving || playlistSubmit.disabled) return;
    const { action, trackId, listId } = playlistRequest;
    playlistSaving = playlistSubmit.disabled = playlistCancel.disabled = true;
    const result = await controller.changeCollection(action, {
      trackId,
      listId: action === "add" ? playlistDestination.value : listId,
      name: playlistName.value,
    });
    playlistSaving = playlistSubmit.disabled = playlistCancel.disabled = false;
    if (disposed) return;
    if (result.error) return showPlaylistError(result.error);
    if (action === "create") selectCollection(result.id);
    else if (action === "delete") selectCollection("all");
    else render();
    playlistDialog.close();
  };
  async function rescanLibrary() {
    setRail(false, true);
    if (runtime.state.status === "available") await controller.rescan();
    else await importer.requestAccess();
  }
  function setMobile(view) {
    const previousView = dialog.dataset.mobileView;
    dialog.dataset.mobileView = view;
    songsTab.setAttribute("aria-pressed", String(view === "songs"));
    mobileNowTab.setAttribute("aria-pressed", String(view === "now"));
    if (previousView && previousView !== view) {
      revealMusic(view === "now" ? inspector : library);
      if (view === "now") scrollToLyric();
    }
  }
  setMobile("songs");
  const lyricResize =
    typeof ResizeObserver === "function"
      ? new ResizeObserver(() => {
          if (dialog.clientWidth >= 1080 && dialog.dataset.railOpen === "true")
            setRail(false);
          scrollToLyric();
        })
      : null;
  lyricResize?.observe(lyricView);
  lyricResize?.observe(dialog);
  const covers = [cover, miniWindowCover];
  for (const image of covers) {
    image.onload = () => revealMusic(image);
    image.onerror = () => {
      if (image.getAttribute("src") !== lastCover) return;
      coverFailed = true;
      render();
    };
  }
  dialog.addEventListener("click", (event) => {
    if (!settings.contains(event.target)) settings.open = false;
    if (!playlistActions.contains(event.target)) playlistActions.open = false;
  });
  function animateMenu(menu, panel) {
    let snapshot = null;
    menu.addEventListener("toggle", () => {
      if (menu.open) {
        for (const ghost of menuGhosts) ghost.remove();
        menuGhosts.clear();
        const rect = panel.getBoundingClientRect();
        const style = getComputedStyle(panel);
        snapshot = { rect, display: style.display, gap: style.gap };
        revealMusic(panel);
      } else if (snapshot) {
        const { rect, display, gap } = snapshot;
        const content = panel.cloneNode(true);
        snapshot = null;
        if (dialog.dataset.state !== "open") return;
        content.removeAttribute("id");
        for (const child of content.querySelectorAll("[id]"))
          child.removeAttribute("id");
        content.inert = true;
        content.setAttribute("aria-hidden", "true");
        content.classList.add("music-menu-leaving");
        Object.assign(content.style, {
          position: "fixed",
          display,
          gap,
          top: `${rect.top}px`,
          left: `${rect.left}px`,
          bottom: "auto",
          right: "auto",
          width: `${rect.width}px`,
          height: `${rect.height}px`,
          pointerEvents: "none",
        });
        dialog.append(content);
        menuGhosts.add(content);
        const animation = musicMotion(
          content,
          [
            { opacity: 1, transform: "none" },
            {
              opacity: 0,
              transform: "translateY(4px)",
            },
          ],
          160,
        );
        const remove = () => {
          content.remove();
          menuGhosts.delete(content);
        };
        if (animation) animation.finished.then(remove);
        else remove();
      }
    });
  }
  animateMenu(settings, settingPanel);
  function openImport(folder = false) {
    setRail(false, true);
    importer.open(folder);
  }
  query.oninput = () => render();
  for (const [input, time] of [
    [progress, elapsed],
    [miniProgress, miniElapsed],
  ]) {
    input.addEventListener("pointerdown", () => {
      dragging = input;
    });
    input.oninput = () => {
      updateRange(input);
      time.textContent = format(Number(input.value));
      input.setAttribute(
        "aria-valuetext",
        `${format(Number(input.value))} / ${format(Number(input.max))}`,
      );
    };
    input.onchange = () => {
      dragging = null;
      controller.seek(Number(input.value));
    };
    input.addEventListener("pointercancel", () => {
      dragging = null;
      render();
    });
  }
  const endDrag = () => {
    if (dragging) {
      const input = dragging;
      dragging = null;
      controller.seek(Number(input.value));
    }
  };
  window.addEventListener("pointerup", endDrag);
  function pauseLyricFollow() {
    if (!lastLyrics?.lines?.length || !lyricFollowing) return;
    lyricFollowing = false;
    stopLyricScroll();
    syncLyricFollow();
  }
  for (const event of ["wheel", "touchstart", "pointerdown"])
    lyricView.addEventListener(event, pauseLyricFollow, { passive: true });
  lyricView.addEventListener("keydown", (event) => {
    if (
      ["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"].includes(
        event.key,
      ) ||
      (event.key === " " && event.target === lyricView)
    )
      pauseLyricFollow();
  });
  lyricView.addEventListener("focusin", (event) => {
    if (event.target !== lyricView && event.target.matches(":focus-visible"))
      pauseLyricFollow();
  });
  function visibleMusicRows() {
    const rows = list.children;
    const viewport = list.getBoundingClientRect();
    let low = 0,
      high = rows.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (rows[middle].getBoundingClientRect().bottom < viewport.top)
        low = middle + 1;
      else high = middle;
    }
    const visible = [];
    for (let index = low; index < rows.length; index++) {
      const row = rows[index],
        rect = row.getBoundingClientRect();
      if (rect.top > viewport.bottom) break;
      visible.push({ row, rect });
    }
    return visible;
  }
  let previousListOrder = [];
  const memberKey = (track) => track.collectionKey || controller.trackId(track);
  function collectionTracks(state, members) {
    if (selectedCollection === "all") return state.tracks;
    if (selectedCollection === "favorites")
      return state.tracks.filter((track) => controller.isFavorite(track));
    const byKey = new Map(
      state.tracks.map((track) => [controller.trackId(track), track]),
    );
    return members.map((key) => {
      if (byKey.has(key)) return byKey.get(key);
      const path = key.slice(0, key.lastIndexOf("|"));
      return {
        path,
        title: path.split("/").at(-1),
        collectionKey: key,
        missing: true,
        error: "playlistTrackUnavailable",
      };
    });
  }
  async function editMembership(action, listId, track) {
    const result = await controller.changeCollection(action, {
      listId,
      trackId: memberKey(track),
    });
    if (disposed) return;
    if (result.error) {
      playlistFeedback.textContent = t(result.error);
      playlistFeedback.hidden = false;
    } else {
      playlistFeedback.hidden = true;
    }
    render();
  }
  function renderList(state) {
    const search = query.value.trim().toLocaleLowerCase();
    const members =
      selectedCollection === "later"
        ? state.collections.later
        : activePlaylist(state)?.tracks || [];
    const nextFilter = JSON.stringify([
      search,
      selectedCollection,
      sort.value,
      WorkTimeApp.i18n.locale,
      state.libraryRevision,
      state.collectionsRevision,
    ]);
    if (nextFilter !== filterSignature) {
      filterSignature = nextFilter;
      const collator = new Intl.Collator(WorkTimeApp.i18n.locale, {
        numeric: true,
      });
      const direction = sort.value === "desc" ? -1 : 1;
      displayedTracks = collectionTracks(state, members).filter(
        (track) =>
          !search ||
          [track.title, track.artist, track.album, track.path].some((value) =>
            value?.toLocaleLowerCase().includes(search),
          ),
      );
      if (sort.value !== "joined")
        displayedTracks.sort(
          (a, b) =>
            direction * collator.compare(a.title, b.title) ||
            a.path.localeCompare(b.path),
        );
      filteredTracks = displayedTracks.filter((track) => !track.missing);
    }
    const signature = JSON.stringify([
      filterSignature,
      state.current?.path,
      state.paused,
      state.needsAccess,
      state.collectionsLoaded,
    ]);
    if (signature === listSignature) return;
    listSignature = signature;
    const oldRows = new Map();
    const viewport = list.getBoundingClientRect();
    for (const { row, rect } of visibleMusicRows()) {
      if (!row.dataset.musicRowKey) continue;
      if (rect.bottom >= viewport.top && rect.top <= viewport.bottom)
        oldRows.set(row.dataset.musicRowKey, {
          top: rect.top,
          current: row.classList.contains("is-current"),
          favorite: row
            .querySelector("[data-music-favorite]")
            ?.getAttribute("aria-pressed"),
        });
    }
    const scroll = list.scrollTop,
      focus = document.activeElement,
      focusedRow = focus?.closest(".music-track"),
      focusedIndex = focusedRow
        ? Array.prototype.indexOf.call(list.children, focusedRow)
        : -1,
      focusedTrack = focusedRow?.dataset.musicRowKey;
    const order = displayedTracks.map((track) => memberKey(track));
    const oldOrder = previousListOrder;
    previousListOrder = order;
    const reordered =
      oldOrder.length !== order.length ||
      oldOrder.some((path, index) => path !== order[index]);
    for (const [element, animation] of musicAnimations)
      if (element !== list && list.contains(element)) {
        animation.cancel();
        musicAnimations.delete(element);
      }
    const emptyCollection =
      selectedCollection === "favorites"
        ? !state.tracks.some((track) => controller.isFavorite(track)) &&
          "emptyFavorites"
        : selectedCollection !== "all" && !members.length && "playlistEmpty";
    const emptyState = !displayedTracks.length
      ? emptyCollection || (search && "noResults") || undefined
      : undefined;
    const later = new Set(state.collections.later);
    libraryView.tracks({
      tracks: displayedTracks,
      memberKey,
      current: state.current?.path,
      paused: state.paused,
      canPlay: !state.needsAccess,
      emptyState,
      inLater: (track) => later.has(memberKey(track)),
      toggleLater: state.collectionsLoaded
        ? (track) => editMembership("toggle", "later", track)
        : undefined,
      addToPlaylist: state.collections.lists.length
        ? (track) => openPlaylistDialog("add", memberKey(track))
        : undefined,
      removeFromPlaylist: !["all", "favorites", "later"].includes(
        selectedCollection,
      )
        ? (track) => editMembership("remove", selectedCollection, track)
        : undefined,
      favorite: (track) => controller.isFavorite(track),
      play: (track) => controller.select(track, filteredTracks),
      toggle(track, icon) {
        pulseMusic(icon);
        controller.favorite(track);
      },
      clear() {
        query.value = "";
        if (emptyCollection) {
          selectCollection("all");
          (query.getClientRects().length ? query : choose).focus();
        } else {
          render();
          query.focus();
        }
      },
      text: t,
    });
    const resultCount = t("count", displayedTracks.length);
    if (collectionCount.textContent !== resultCount)
      collectionCount.textContent = resultCount;
    collectionCount.classList.toggle(
      "is-unfiltered",
      !search && selectedCollection === "all",
    );
    playList.disabled = state.needsAccess || !filteredTracks.length;
    list.scrollTop = scroll;
    if (reordered && oldRows.size) {
      const oldPaths = new Set(oldOrder);
      const sameTracks =
        oldPaths.size === order.length &&
        order.every((path) => oldPaths.has(path));
      if (sameTracks && dialog.dataset.state === "open") {
        const plans = visibleMusicRows().map(({ row, rect }) => {
          return { row, rect, old: oldRows.get(row.dataset.musicRowKey) };
        });
        for (const { row, rect, old } of plans)
          if (rect.bottom >= viewport.top && rect.top <= viewport.bottom) {
            if (old)
              musicMotion(row, [
                { transform: `translateY(${old.top - rect.top}px)` },
                { transform: "none" },
              ]);
            else revealMusic(row);
          }
      } else revealMusic(list);
    } else if (!reordered) {
      for (const { row } of visibleMusicRows()) {
        const old = oldRows.get(row.dataset.musicRowKey);
        if (!old) continue;
        if (old.current !== row.classList.contains("is-current"))
          revealMusic(row, 2);
        const star = row.querySelector("[data-music-favorite]");
        if (old.favorite !== star?.getAttribute("aria-pressed"))
          pulseMusic(star?.firstChild);
      }
    } else revealMusic(list);
    if (focusedTrack && (focus !== document.activeElement || focus.disabled)) {
      const target = Math.max(0, order.indexOf(focusedTrack));
      const row =
        list.children[
          order.includes(focusedTrack)
            ? target
            : Math.min(focusedIndex, order.length - 1)
        ];
      const control = row?.querySelector(
        focus.matches(".music-track-later")
          ? ".music-track-later"
          : focus.matches(".music-track-more")
            ? ".music-track-more"
            : focus.dataset.musicFavorite
              ? ".music-track-favorite"
              : ".music-track-select:not(:disabled)",
      );
      (
        control ||
        list.querySelector("[data-music-empty-action]") ||
        query
      ).focus({ preventScroll: true });
    }
  }
  function syncLyricFollow() {
    lyricFollow.hidden = lyricFollowing || lyricIndex < 0;
  }
  function scrollToLyric() {
    const line = lyricView.children[lyricIndex];
    if (
      !expansion.isOpen ||
      !lyricFollowing ||
      !line ||
      !lyricView.clientHeight
    )
      return;
    if (scrollFrame) cancelAnimationFrame(scrollFrame);
    scrollFrame = requestAnimationFrame(() => {
      scrollFrame = null;
      if (!expansion.isOpen || !lyricFollowing || !line.isConnected) return;
      const bounds = line.getBoundingClientRect(),
        viewport = lyricView.getBoundingClientRect();
      lyricView.scrollTo({
        top:
          lyricView.scrollTop +
          bounds.top -
          viewport.top +
          (bounds.height - viewport.height) / 2,
        behavior: "smooth",
      });
    });
  }
  function renderLyrics(state) {
    const value = state.details?.lyrics;
    const changed = value !== lastLyrics;
    if (changed) {
      lastLyrics = value;
      lyricFollowing = true;
      stopLyricScroll();
      lyricView.scrollTop = 0;
      revealMusic(lyricView);
    }
    let low = 0,
      high = value?.lines?.length ?? 0;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (value.lines[middle].time <= state.position) low = middle + 1;
      else high = middle;
    }
    const active = low - 1;
    const waiting = Boolean(
      state.current &&
      !state.current.error &&
      !state.details &&
      !state.needsAccess,
    );
    const canSeek = state.duration > 0 && !state.needsAccess;
    const signature = [active, waiting, canSeek].join("/");
    if (!changed && signature === lyricSignature) return;
    lyricSignature = signature;
    lyricIndex = active;
    libraryView.lyrics({
      lines: value?.lines,
      plain: value?.text,
      active,
      waiting,
      canSeek,
      seek(time) {
        lyricFollowing = true;
        controller.seek(time);
        render();
        syncLyricFollow();
        scrollToLyric();
      },
      text: t,
    });
    syncLyricFollow();
    scrollToLyric();
  }
  function updateButton(state) {
    const entry = document.getElementById("musicOpen");
    if (!entry) return;
    entry.classList.toggle("is-playing", !state.paused);
    delete entry.dataset.hint;
    entry.dataset.hintText = `${t("title")}${state.current ? " · " + state.current.title : ""}`;
    entry.setAttribute(
      "aria-label",
      `${entry.dataset.hintText}${!state.paused ? " · " + t("play") : ""}`,
    );
  }
  function renderMini(state) {
    // Keep the hidden player ready for switching between sizes.
    // The expansion remains open throughout its closing animation.
    const name = state.current?.title || t("emptyLibraryTitle"),
      artist = state.current ? state.current.artist || state.current.path : "";
    if (miniSong.textContent !== name) miniSong.textContent = name;
    miniSong.dataset.hintText = name;
    if (miniArtist.textContent !== artist) miniArtist.textContent = artist;
    miniArtist.dataset.hintText = artist;
    setGlyph(miniPlay, state.paused ? "play" : "pause");
    dynamicLabel(miniPlay, state.paused ? "play" : "pause");
    const needsAccess =
      state.needsAccess ||
      (runtime.state.supported && runtime.state.status !== "available");
    for (const control of [miniPlay, miniPrevious, miniNext])
      control.disabled = !state.current || needsAccess;
    miniProgressRow.hidden = miniTransport.hidden =
      !state.current || needsAccess;
    miniImport.hidden = Boolean(state.current) || needsAccess;
    miniAccess.hidden = !needsAccess && state.status !== "accessHint";
    miniAccess.disabled =
      !runtime.state.supported ||
      runtime.state.busy ||
      state.busy ||
      importer.isImporting;
    miniAccess.textContent = t(
      runtime.state.status === "available"
        ? "rescan"
        : runtime.state.name
          ? "access"
          : "label",
    );
    const status =
      presentationIssue || state.storageIssue
        ? t("storageIssue")
        : needsAccess && runtime.state.status !== "available"
          ? t(runtime.state.name ? "reconnectHint" : "musicFolderRequired")
          : [
                "loading",
                "accessHint",
                "allFailed",
                "skipError",
                "sleepDone",
              ].includes(state.status)
            ? t(state.status)
            : "";
    if (miniStatus.textContent !== status) miniStatus.textContent = status;
    miniStatus.dataset.hintText = status;
    miniStatus.hidden = !status;
  }
  let lastTrackPath;
  let selectSignature = "";
  const visibleMusicStates = new WeakMap();
  function render() {
    const state = controller.snapshot();
    renderPlayer(state);
    const signature = [
      state.mode,
      state.sleep,
      state.rate,
      selectedCollection,
      sort.value,
      WorkTimeApp.i18n.locale,
    ].join("/");
    if (expansion.isOpen && signature !== selectSignature) {
      selectSignature = signature;
      selectControls.sync();
    }
  }
  function renderPlayer(state) {
    if (disposed) return;
    const trackChanged =
      lastTrackPath !== undefined &&
      lastTrackPath !== (state.current?.path || null);
    lastTrackPath = state.current?.path || null;
    updateButton(state);
    if (state.coverURL !== lastCover) {
      lastCover = state.coverURL;
      coverFailed = false;
      for (const image of covers) {
        if (lastCover) image.src = lastCover;
        else image.removeAttribute("src");
      }
    }
    for (const image of covers) image.hidden = !state.coverURL || coverFailed;
    placeholder.hidden = Boolean(state.coverURL) && !coverFailed;
    for (const [input, time, total] of [
      [progress, elapsed, duration],
      [miniProgress, miniElapsed, miniDuration],
    ]) {
      input.disabled = !state.current || !state.duration || state.needsAccess;
      input.max = String(state.duration || 1);
      if (dragging !== input) input.value = String(state.position);
      time.textContent = format(Number(input.value));
      total.textContent = format(state.duration);
      input.setAttribute(
        "aria-valuetext",
        `${format(Number(input.value))} / ${format(state.duration)}`,
      );
      updateRange(input);
    }
    renderMini(state);
    if (trackChanged && !miniPanel.hidden) {
      musicMotion(miniInfo, [
        { opacity: 0.4, transform: "translateY(4px)" },
        { opacity: 1, transform: "none" },
      ]);
    }
    if (!expansion.isOpen) return;
    const empty = !state.tracks.length;
    renderRail(state);
    const onboardingVisible = empty && selectedCollection === "all";
    dialog.classList.toggle("is-empty", empty);
    dialog.classList.toggle("is-playing", !state.paused);
    onboarding.hidden = !onboardingVisible;
    filters.hidden = onboardingVisible;
    list.hidden = onboardingVisible;
    locate.disabled = !state.current || state.needsAccess;
    transportView.update(state.mode, state.paused, empty, state.needsAccess);
    renderList(state);
    renderLyrics(state);
    const status = state.status || (state.readingTags ? "readingTags" : "");
    const statusText =
      status &&
      !["chooseHint", "emptyFolder"].includes(status) &&
      (status !== "accessHint" || runtime.state.status === "available")
        ? t(status) + (state.busy ? ` ${state.count}` : "")
        : "";
    if (statusText !== lastStatus) {
      notice.textContent = statusText;
      lastStatus = statusText;
    }
    notice.hidden = !statusText;
    storageNotice.hidden = !state.storageIssue && !presentationIssue;
    const canReconnect =
      !state.busy &&
      runtime.state.status === "available" &&
      (state.needsAccess || state.status === "accessHint");
    statusActions.hidden = !state.busy && !state.readingTags && !canReconnect;
    toolbarView.update(state.busy, state.readingTags, canReconnect);
    const title = state.current?.title || t("idle");
    song.textContent = compactSong.textContent = title;
    song.dataset.hintText = compactSong.dataset.hintText = title;
    const metadata = [state.current?.artist, state.current?.album]
      .filter(Boolean)
      .join(" · ");
    songMeta.textContent = metadata;
    songMeta.dataset.hintText = metadata;
    songMeta.hidden = !metadata;
    const isFavorite = state.current && controller.isFavorite(state.current);
    currentFavorite.disabled = !state.current;
    currentFavorite.setAttribute("aria-pressed", String(Boolean(isFavorite)));
    dynamicLabel(currentFavorite, isFavorite ? "unfavorite" : "favorite");
    volume.value = String(state.volume);
    updateRange(volume);
    mute.setAttribute("aria-pressed", String(state.muted));
    setGlyph(mute, state.muted ? "muted" : "volume");
    dynamicLabel(mute, state.muted ? "unmute" : "mute");
    mode.value = state.mode;
    speed.value = String(state.rate);
    timer.value = state.sleep;
    settingsToggle.classList.toggle("has-timer", state.sleep !== "off");
    if (trackChanged) {
      for (const element of [song.parentElement, compactSong, art])
        revealMusic(element);
    }
    for (const element of [
      onboarding,
      notice,
      storageNotice,
      ...statusActions.children,
    ]) {
      const visible = !element.hidden;
      if (visible && visibleMusicStates.get(element) === false)
        revealMusic(element);
      visibleMusicStates.set(element, visible);
    }
  }
  function scheduleRender() {
    if (renderTimer === null)
      renderTimer = setTimeout(() => {
        renderTimer = null;
        render();
      }, 80);
  }
  const footerConnection = WorkTimeApp.services.appBridge.register("music", {
    previous: () => controller.previous(),
    toggle: () => controller.toggle(),
    next: () => controller.next(),
  });
  let playbackStarted = false;
  function publishPlayback() {
    const { current, tracks, paused, needsAccess } = controller.snapshot();
    if (!tracks.length) playbackStarted = false;
    else if (current && !paused) playbackStarted = true;
    footerConnection.publishFooter(
      playbackStarted && current
        ? {
            kind: "playback",
            title: current.title || current.name || "",
            paused,
            canControl: !needsAccess,
          }
        : null,
    );
  }
  const unsubscribe = controller.subscribe(() => {
    publishPlayback();
    scheduleRender();
  });
  publishPlayback();
  const unsubscribeRuntime = runtime.subscribe(scheduleRender);
  function language() {
    // Dynamic list buttons are rebuilt below; static nodes keep their identity/focus.
    for (const { element, key, n } of bindings)
      if (element.isConnected) element.textContent = t(key, n);
    for (const { element, key } of labels)
      if (element.isConnected) dynamicLabel(element, key);
    query.placeholder = t("search");
    filterSignature = "";
    listSignature = "";
    railSignature = "";
    lyricSignature = "";
    selectSignature = "";
    render();
  }
  const unlanguage = WorkTimeApp.i18n.subscribe(language);
  function onWorkspaceKeydown(event) {
    if (playlistDialog.open) return;
    if (event.key !== "Tab") event.stopPropagation();
    if (event.key === "Escape") {
      event.preventDefault();
      if (settings.open || playlistActions.open) {
        const toggle = settings.open ? settingsToggle : playlistActionsToggle;
        settings.open = playlistActions.open = false;
        toggle.focus();
        return;
      }
      if (dialog.dataset.railOpen === "true") {
        setRail(false, true);
        return;
      }
      close();
      return;
    }
    if (
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.target.closest(
        "input,select,textarea,[contenteditable=true],button,summary",
      )
    )
      return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      controller.seek(
        controller.snapshot().position + (event.key === "ArrowRight" ? 5 : -5),
      );
    }
  }
  dialog.addEventListener("keydown", onWorkspaceKeydown);
  header.addEventListener("keydown", onWorkspaceKeydown);
  dialog.tabIndex = -1;
  function dispose() {
    if (disposed) return;
    disposed = true;
    clearTimeout(renderTimer);
    stopMusicMotion();
    stopLyricScroll();
    lyricResize?.disconnect();
    document.removeEventListener("visibilitychange", musicVisibility);
    if (scrollFrame) cancelAnimationFrame(scrollFrame);
    unsubscribe();
    unsubscribeRuntime();
    footerConnection.dispose();
    importer.dispose();
    unlanguage();
    expansion.dispose();
    controller.dispose();
    window.removeEventListener("pointerup", endDrag);
    window.removeEventListener("pagehide", dispose);
    selectControls.dispose();
    toolbarView.dispose();
    transportView.dispose();
    libraryView.dispose();
    dialog.remove();
    mini.remove();
    document.removeEventListener("worktime:failed", dispose);
  }
  document.addEventListener("worktime:failed", dispose);
  window.addEventListener("pagehide", dispose, { once: true });
  function showPendingMini() {
    if (!pendingMini) return;
    const valid = pendingMini;
    pendingMini = false;
    if (valid()) showMini(true);
  }
  function rememberVisibility(visible) {
    try {
      if (visible) localStorage.setItem("worktime.music.restore", "1");
      else localStorage.removeItem("worktime.music.restore");
    } catch {}
  }
  function showMini(instant = false) {
    rememberVisibility(false);
    WorkTimeApp.ui.dateInfo.showMusicPanel({ instant });
  }
  function close() {
    if (disposed) return;
    openRevision++;
    pendingMini = false;
    rememberVisibility(false);
    if (expansion.isOpen) {
      void expansion.close();
      return;
    }
    const restoreFocus = mini.contains(document.activeElement);
    WorkTimeApp.ui.dateInfo.hideMusicPanel();
    if (restoreFocus)
      document.getElementById("musicOpen")?.focus({ preventScroll: true });
  }
  function minimize() {
    if (disposed) return;
    openRevision++;
    rememberPresentation("mini");
    if (!expansion.isOpen) return showMini(true);
    pendingMini = () => true;
    void expansion.close();
  }
  async function expand() {
    const revision = ++openRevision;
    const current = () => !disposed && revision === openRevision;
    pendingMini = false;
    try {
      await WorkTimeApp.services.assets.style("assets/css/music.css");
      if (!current()) return;
      if (expansion.isOpen && dialog.dataset.state !== "closing") return;
      const enter = async () => {
        if (!current()) return;
        try {
          await expansion.open();
        } catch {
          showLoadFailure();
        }
      };
      const navigation = WorkTimeApp.ui.workspaceSettingsNavigation;
      if (navigation) navigation.requestSettingsLeave(enter);
      else await enter();
    } catch {
      showLoadFailure();
    }
    function showLoadFailure() {
      if (current()) indicateLoadFailure();
    }
  }
  function indicateLoadFailure() {
    const entry = document.getElementById("musicOpen");
    if (!entry) return;
    entry.dataset.hintText = t("loadFailed");
    entry.dataset.hint = "detail";
    entry.setAttribute("aria-label", entry.dataset.hintText);
  }
  return {
    get isMini() {
      return presentation === "mini";
    },
    async open({
      mini: compact = false,
      restore = false,
      valid = () => true,
    } = {}) {
      const revision = ++openRevision;
      const current = () => !disposed && revision === openRevision && valid();
      if (!compact) await presentationReady;
      if (!current()) return;
      if (!compact && presentation !== "mini") return expand();
      if (compact) rememberPresentation("mini");
      try {
        await WorkTimeApp.services.assets.style("assets/css/music.css");
        if (!current()) return;
        if (expansion.isOpen) {
          pendingMini = current;
          await expansion.close();
        } else {
          showMini(restore);
        }
      } catch {
        if (current()) indicateLoadFailure();
      }
    },
    minimize,
    expand,
    refresh: () => render(),
    close,
    dispose,
  };
})();
