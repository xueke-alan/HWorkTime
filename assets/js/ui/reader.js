"use strict";

WorkTimeApp.ui.readerShelfState = function (snap, category, group, search) {
  const books = Object.values(snap.state.books);
  const query = search.trim().toLocaleLowerCase();
  const matchesCategory = (book, key) =>
    key === "all" ||
    (key === "recent" && book.lastRead > 0) ||
    (key === "favorites" && book.favorite) ||
    book.status === key;
  const results = books.filter(
    (book) =>
      (!query ||
        (book.title + " " + book.author).toLocaleLowerCase().includes(query)) &&
      matchesCategory(book, category) &&
      (!group || book.group === group),
  );
  const byRecent = (a, b) => (b.lastRead || 0) - (a.lastRead || 0);
  const sort = snap.settings.sort;
  results.sort((a, b) =>
    sort === "name"
      ? a.title.localeCompare(b.title)
      : sort === "author"
        ? a.author.localeCompare(b.author)
        : sort === "progress"
          ? b.progress - a.progress
          : byRecent(a, b),
  );
  const resume =
    category === "all" && !group && !query
      ? books
          .filter(
            (book) =>
              book.lastRead > 0 &&
              book.status === "reading" &&
              snap.entries.has(book.id),
          )
          .sort(byRecent)[0]
      : undefined;
  return {
    results,
    resume,
    empty: results.length
      ? ""
      : !books.length
        ? "library"
        : query
          ? "search"
          : "category",
    countCategory: (key) =>
      books.filter((book) => matchesCategory(book, key)).length,
  };
};

/** Local library and reading desk, sharing the calendar workspace transition. */
WorkTimeApp.ui.createReaderWorkspace = (mountToolbar) => {
  const enabled = () => location.hash === "#dev";
  const runtime = WorkTimeApp.services.runtimeFolder;
  const t = (key, n) => {
    if (key === "choose")
      return WorkTimeApp.ui.runtimeFolderText("importFiles");
    if (key === "importFolder")
      return WorkTimeApp.ui.runtimeFolderText("importFolder");
    if (["folder", "manage"].includes(key))
      return WorkTimeApp.ui.runtimeFolderText("folderLabel");
    if (["accessHint", "chooseHint"].includes(key))
      return runtime.state.status !== "available"
        ? ""
        : WorkTimeApp.ui.runtimeFolderText(
            key === "chooseHint" ? "emptyLibrary" : "mediaUnavailable",
          );
    return WorkTimeApp.ui.readerText(key, n);
  };
  function updateRange(input) {
    const percent = WorkTimeApp.ui.native.updateSlider(input);
    input.setAttribute("aria-valuetext", Math.round(percent) + "%");
  }
  const controller = WorkTimeApp.ui.createReaderController();
  const bindings = [];
  let registerBindings = true;
  function node(tag, cls, parent, text) {
    const e = WorkTimeApp.ui.native.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    parent?.append(e);
    return e;
  }
  function label(e, key) {
    e.textContent = t(key);
    if (registerBindings) bindings.push(() => (e.textContent = t(key)));
    return e;
  }
  const readerIcons = {
    exit: "chevron-left",
    sidebar: "right-panel-close",
    shelf: "library-books",
    all: "apps",
    recent: "history",
    favorites: "heart",
    unread: "book-5",
    reading: "menu-book",
    finished: "check",
    choose: "folder-plus",
    importFolder: "folder",
    reconnect: "link",
    refresh: "restart-alt",
    cancel: "close",
    newGroup: "add",
    groups: "folder",
    stats: "bar-chart",
    export: "download",
    restore: "upload-simple",
    exportNotes: "file-text",
    continue: "play-arrow",
    toc: "list",
    bookmarks: "bookmark",
    bookmark: "bookmark-simple",
    notes: "pencil-simple",
    note: "note",
    search: "search",
    thumbnails: "grid-4x4",
    settings: "sliders-horizontal",
    previous: "chevron-left",
    next: "chevron-right",
    back: "undo",
    previousChapter: "skip-previous",
    nextChapter: "skip-next",
    highlight: "highlighter",
    copy: "copy",
    more: "more-horiz",
    covers: "apps",
    list: "list-details",
    clearSearch: "close",
    showAll: "apps",
    connectFolder: "link",
    closeSidebar: "close",
    closeSettings: "close",
    expand: "window-maximize",
    openReaderSidebar: "arrow-bar-to-up",
    openLibrary: "library-books",
  };
  function icon(parent, name) {
    const glyph = node("span", "reader-glyph", parent);
    glyph.innerHTML =
      '<svg fill="currentColor" aria-hidden="true"><use href="#icon-' +
      name +
      '"/></svg>';
    return glyph;
  }
  function button(parent, key, action, id, { mode = false } = {}) {
    const e = node(
      "button",
      mode ? "reader-mode-button" : "reader-button",
      parent,
    );
    if (mode) {
      e.innerHTML = WorkTimeApp.ui
        .createElements(document)
        .icon(readerIcons[key]);
    } else {
      if (readerIcons[key]) icon(e, readerIcons[key]);
      label(node("span", "reader-button-label", e), key);
    }
    const accessible = () => {
      e.dataset.hintText = e.ariaLabel = t(key);
    };
    accessible();
    if (registerBindings) bindings.push(accessible);
    e.type = "button";
    if (["choose", "importFolder"].includes(key))
      e.dataset.runtimeAction = "import";
    if (id) e.id = id;
    e.addEventListener("click", () => {
      controller.activity();
      void action?.();
    });
    return e;
  }
  function field(parent, key, type = "text") {
    const wrap = node("label", "reader-field", parent);
    label(node("span", "", wrap), key);
    const e = node("input", "", wrap);
    e.type = type;
    e.ariaLabel = t(key);
    if (registerBindings) bindings.push(() => (e.ariaLabel = t(key)));
    return e;
  }
  const selectControls = WorkTimeApp.ui.createMediaSelectGroup("reader");
  function select(parent, key, options, action) {
    const wrap = node("div", "reader-field", parent);
    const caption = label(node("label", "", wrap), key);
    const e = node("select", "", wrap);
    e.ariaLabel = t(key);
    if (registerBindings) bindings.push(() => (e.ariaLabel = t(key)));
    for (const [value, name] of options) {
      const option = node("option", "", e);
      option.value = value;
      if (name.startsWith("=")) option.textContent = name.slice(1);
      else label(option, name);
    }
    e.onchange = () => void action(e.value);
    selectControls.add(wrap, e, caption);
    return e;
  }
  function download(name, value, type) {
    const url = URL.createObjectURL(new Blob([value], { type })),
      a = node("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  const shell = node("section", "reader-dialog");
  shell.id = "readerDialog";
  shell.hidden = true;
  shell.tabIndex = -1;
  const header = node("div", "reader-header workspace-toolbar");
  const minimizeHost = node("span", "hw-btn-mount");
  const toolbarView = mountToolbar(
    header,
    (action) => {
      controller.activity();
      if (action === "exit") close();
      if (action === "shelf") returnToShelf();
      if (action === "sidebar") setSidebar(!sidebarVisible());
      if (action === "minimize") void minimize();
    },
    minimizeHost,
  );
  const sidebarToggle = header.querySelector("#readerSidebarToggle");
  const bookActions = node("details", "reader-book-actions", header);
  const bookActionsSummary = label(
    node("summary", "reader-more", bookActions),
    "more",
  );
  bookActionsSummary.ariaLabel = t("more");
  bindings.push(
    () =>
      (bookActionsSummary.dataset.hintText = bookActionsSummary.ariaLabel =
        t("more")),
  );
  const bookActionsMenu = node("div", "reader-menu", bookActions);
  const addBookmark = button(bookActionsMenu, "bookmark", async () => {
    bookActions.open = false;
    const value = await ask("bookmark", new Date().toLocaleString());
    if (value !== null) controller.bookmark(value);
  });
  const markFinished = button(bookActionsMenu, "finished", () => {
    const b = controller.snapshot().current;
    if (b)
      controller.updateBook(b.id, {
        status: b.status === "finished" ? "reading" : "finished",
      });
  });
  button(bookActionsMenu, "exportNotes", exportNotes);
  header.append(minimizeHost);
  for (const control of header.querySelectorAll(":scope > button"))
    control.classList.add("ui-button", "icon-only", "workspace-toolbar-action");
  bookActionsSummary.classList.add("workspace-toolbar-action");
  const main = node("div", "reader-main", shell);
  const notices = node("div", "reader-notices", main);
  const status = node("p", "reader-status", notices);
  status.setAttribute("role", "status");
  status.ariaLive = "polite";
  const warning = label(node("p", "reader-warning", notices), "storageIssue");
  warning.hidden = true;
  const library = node("section", "reader-library", main);
  const librarySidebar = node("aside", "reader-library-sidebar", library);
  librarySidebar.id = "readerLibrarySidebar";
  label(node("h3", "reader-sidebar-brand", librarySidebar), "libraryFilters");
  button(librarySidebar, "closeSidebar", () => setSidebar(false)).classList.add(
    "reader-icon-button",
    "reader-drawer-close",
  );
  const libraryNav = node("nav", "reader-library-nav", librarySidebar);
  libraryNav.ariaLabel = t("shelf");
  const filter = { value: "all" },
    groupFilter = { value: "" };
  const categoryButtons = new Map();
  for (const key of [
    "all",
    "recent",
    "favorites",
    "unread",
    "reading",
    "finished",
  ]) {
    const b = button(libraryNav, key, () => selectCategory(key));
    b.classList.add("reader-nav-button");
    b.dataset.category = key;
    const count = node("span", "reader-nav-count", b);
    categoryButtons.set(key, { b, count });
  }
  const groupHeader = node("div", "reader-group-heading", librarySidebar);
  label(node("h4", "", groupHeader), "groups");
  button(
    groupHeader,
    "newGroup",
    async () => {
      const value = await ask("newGroup");
      if (value !== null) controller.group(value);
    },
    "readerNewGroup",
  ).classList.add("reader-icon-button");
  const groupNav = node("nav", "reader-group-nav", librarySidebar);
  const removeGroup = button(librarySidebar, "deleteGroup", () => {
    if (groupFilter.value) {
      const name = groupFilter.value;
      groupFilter.value = "";
      controller.removeGroup(name);
    }
  });
  const libraryFooter = node("div", "reader-library-footer", librarySidebar);
  button(
    libraryFooter,
    "stats",
    () => {
      showPanel("stats");
      if (narrow()) setSidebar(false);
    },
    "readerStats",
  ).classList.add("reader-nav-button");
  const sourceBar = node("details", "reader-source-bar", libraryFooter);
  label(node("summary", "", sourceBar), "folder");
  const directory = node("p", "reader-directory", sourceBar);
  button(sourceBar, "choose", choose, "readerChoose");
  button(
    sourceBar,
    "importFolder",
    () => importer.open(true),
    "readerImportFolder",
  );
  button(
    sourceBar,
    "refresh",
    async () => {
      if (!(await controller.refresh())) void importer.requestAccess();
    },
    "readerRefresh",
  );
  const cancelScan = button(
    notices,
    "cancel",
    () => controller.cancelScan(),
    "readerCancelScan",
  );
  const backupMenu = node("details", "reader-backup-menu", libraryFooter);
  label(node("summary", "", backupMenu), "backup");
  button(
    backupMenu,
    "export",
    () =>
      download(
        "reading-backup-" + Date.now() + ".json",
        JSON.stringify(controller.backup(), null, 2),
        "application/json",
      ),
    "readerExport",
  );
  button(backupMenu, "restore", () => backupInput.click(), "readerRestore");
  button(backupMenu, "exportNotes", exportNotes);
  const libraryMain = node("div", "reader-library-main", library);
  const libraryHeader = node("div", "reader-library-header", libraryMain);
  const libraryIntro = node("div", "", libraryHeader);
  const categoryTitle = node("h3", "", libraryIntro),
    bookCount = node("p", "reader-book-count", libraryIntro);
  categoryTitle.tabIndex = -1;
  bookCount.setAttribute("role", "status");
  const headerActions = node("div", "reader-library-actions", libraryHeader);
  const libraryImport = button(
    headerActions,
    "choose",
    choose,
    "readerLibraryImport",
  );
  const libraryConnect = button(headerActions, "connectFolder", () =>
    importer.requestAccess(),
  );
  libraryConnect.classList.add("reader-connect-action");
  const statsBack = button(headerActions, "showAll", () => {
    selectCategory("all");
    categoryTitle.focus({ preventScroll: true });
  });
  const resumeCard = node("section", "reader-resume", libraryMain);
  const resumeMark = icon(resumeCard, "menu-book");
  const resumeInfo = node("div", "reader-resume-info", resumeCard);
  label(node("h4", "", resumeInfo), "resumeTitle");
  const resumeTitle = node("p", "reader-resume-title", resumeInfo);
  const resumeMeter = node("progress", "", resumeInfo);
  resumeMeter.max = 1;
  bindings.push(() => (resumeMeter.ariaLabel = t("progress")));
  const resumePercent = node("span", "reader-resume-percent", resumeCard);
  let resumeBookId;
  const continueButton = button(
    resumeCard,
    "continue",
    () => resumeBookId && open(resumeBookId, continueButton),
    "readerContinue",
  );
  resumeMark.setAttribute("aria-hidden", "true");
  const filters = node("div", "reader-filters", libraryMain);
  const shelfQuery = field(filters, "searchBooks", "search");
  icon(shelfQuery.parentElement, "search");
  shelfQuery.id = "readerBookSearch";
  shelfQuery.placeholder = t("searchBooks");
  bindings.push(() => (shelfQuery.placeholder = t("searchBooks")));
  shelfQuery.oninput = () => {
    shelfSignature = "";
    libraryScroll.scrollTop = 0;
    render();
  };
  const sort = select(
    filters,
    "sort",
    ["recent", "name", "author", "progress"].map((x) => [x, x]),
    (value) => controller.settings({ sort: value }),
  );
  const views = node("div", "reader-shelf-views", filters);
  views.setAttribute("role", "group");
  bindings.push(() => (views.ariaLabel = t("view")));
  const viewButtons = ["covers", "list"].map((view) => {
    const control = button(views, view, () => controller.settings({ view }));
    control.classList.add("reader-icon-button");
    return [view, control];
  });
  const libraryScroll = node("div", "reader-library-content", libraryMain);
  libraryScroll.append(resumeCard);
  const shelf = node("div", "reader-books", libraryScroll);
  const shelfView = toolbarView.mountShelf(shelf);
  shelf.id = "readerBooks";
  const emptyState = node("section", "reader-shelf-empty", libraryScroll);
  const emptyIcon = icon(emptyState, "library-books");
  const emptyTitle = node("h4", "", emptyState);
  const emptyMessage = node("p", "", emptyState);
  const emptyActions = node("div", "reader-empty-actions", emptyState);
  const emptyChoose = button(
    emptyActions,
    "choose",
    choose,
    "readerEmptyChoose",
  );
  const emptyFolder = button(emptyActions, "importFolder", () =>
    importer.open(true),
  );
  const emptyConnect = button(emptyActions, "connectFolder", () =>
    importer.requestAccess(),
  );
  emptyConnect.classList.add("reader-connect-action");
  const clearQuery = button(emptyActions, "clearSearch", () => {
    shelfQuery.value = "";
    shelfQuery.oninput();
    shelfQuery.focus({ preventScroll: true });
  });
  const showAll = button(emptyActions, "showAll", () => {
    selectCategory("all");
    categoryTitle.focus({ preventScroll: true });
  });
  const standalonePanel = node(
    "section",
    "reader-standalone-panel",
    libraryScroll,
  );
  standalonePanel.hidden = true;
  const desk = node("section", "reader-desk", main);
  desk.hidden = true;
  const body = node("div", "reader-body", desk);
  const panel = node("aside", "reader-side-panel", body);
  panel.id = "readerToolSidebar";
  const toolbar = node("nav", "reader-tool-nav", panel);
  for (const key of [
    "toc",
    "search",
    "bookmarks",
    "notes",
    "thumbnails",
    "settings",
  ]) {
    const b = button(toolbar, key, () => showPanel(key), "reader-" + key);
    b.setAttribute("aria-controls", "readerPanelContent");
  }
  const panelHeader = node("div", "reader-panel-header", panel),
    panelTitle = node("h3", "", panelHeader);
  panelTitle.id = "readerPanelTitle";
  panel.setAttribute("aria-labelledby", panelTitle.id);
  button(panelHeader, "closeSidebar", () => setSidebar(false)).classList.add(
    "reader-icon-button",
  );
  const panelContent = node("div", "reader-panel-content", panel);
  panelContent.id = "readerPanelContent";
  const readingMain = node("div", "reader-reading-main", body);
  const openingNotice = label(
    node("p", "reader-opening-notice", readingMain),
    "opening",
  );
  openingNotice.setAttribute("role", "status");
  const viewport = node("div", "reader-viewport", readingMain);
  viewport.id = "readerViewport";
  viewport.tabIndex = 0;
  viewport.ariaLabel = t("title");
  const selectionBar = node("div", "reader-selection", readingMain);
  selectionBar.hidden = true;
  WorkTimeApp.ui.native.setGroup(selectionBar, { inline: true });
  const selectedText = node("span", "reader-selection-text", selectionBar);
  const highlightColor = field(selectionBar, "color", "color");
  highlightColor.value = "#ffe08a";
  button(
    selectionBar,
    "highlight",
    () => controller.annotate(highlightColor.value, ""),
    "readerHighlight",
  ).classList.add("reader-icon-button");
  button(selectionBar, "note", async () => {
    const value = await ask("note");
    if (value !== null) await controller.annotate(highlightColor.value, value);
  }).classList.add("reader-icon-button");
  button(selectionBar, "copy", async () => {
    try {
      await navigator.clipboard.writeText(controller.snapshot().selection.text);
    } catch {
      localStatus = t("copyFailed");
      render();
    }
  }).classList.add("reader-icon-button");
  button(selectionBar, "cancel", () =>
    controller.clearSelection(),
  ).classList.add("reader-icon-button");
  const navigation = node("div", "reader-navigation", readingMain);
  const backButton = button(navigation, "back", () => controller.back());
  backButton.classList.add("reader-icon-button");
  const previousPage = button(
    navigation,
    "previous",
    () => controller.next(-1),
    "readerPrevious",
  );
  previousPage.classList.add("reader-icon-button");
  const progress = field(navigation, "progress", "range");
  progress.min = "0";
  progress.max = "1000";
  progress.step = "1";
  progress.classList.add("media-range");
  progress.oninput = () => updateRange(progress);
  progress.onchange = () => controller.go(Number(progress.value) / 1000);
  const percent = node("output", "reader-percent", navigation);
  const nextPage = button(
    navigation,
    "next",
    () => controller.next(1),
    "readerNext",
  );
  nextPage.classList.add("reader-icon-button");
  const pageInput = field(navigation, "page", "number");
  pageInput.min = "1";
  pageInput.required = true;
  const pageTotal = node("span", "reader-page-total", pageInput.parentElement);
  pageTotal.id = "readerPageTotal";
  pageInput.setAttribute("aria-describedby", pageTotal.id);
  pageInput.onchange = () => {
    if (pageInput.checkValidity())
      void controller.go({ page: Number(pageInput.value) });
    else pageInput.value = controller.snapshot().adapter?.position().page || 1;
  };
  const drawerBackdrop = node("button", "reader-drawer-backdrop", main);
  drawerBackdrop.type = "button";
  drawerBackdrop.tabIndex = -1;
  drawerBackdrop.ariaLabel = t("cancel");
  drawerBackdrop.onclick = () => setSidebar(false);
  const sidebarApp = WorkTimeApp.ui.sidebarApps.forApp("reader");
  const { mini: miniPanel, panel: sidebarPanel } = sidebarApp;
  const sidebarHeading = node(
    "div",
    "reader-sidebar-heading-source",
    sidebarPanel,
  );
  toolbarView.mountSidebarHeading(sidebarHeading);
  const mini = node("div", "reader-mini", miniPanel);
  const sidebar = node("div", "reader-mini", sidebarPanel);
  const miniHeader = node("header", "reader-mini-header", mini);
  const miniSettingsToggle = button(
    miniHeader,
    "settings",
    () => setMiniSettings(miniSettings.hidden),
    "readerMiniSettingsToggle",
  );
  miniSettingsToggle.classList.add("reader-icon-button");
  miniSettingsToggle.setAttribute("aria-expanded", "false");
  miniSettingsToggle.setAttribute("aria-controls", "readerMiniSettings");
  const miniSidebar = button(
    miniHeader,
    "openReaderSidebar",
    undefined,
    "readerMiniSidebar",
    { mode: true },
  );
  miniSidebar.dataset.sidebarAppExpand = "reader";
  miniSidebar.setAttribute("aria-controls", sidebarPanel.id);
  const miniExpand = button(miniHeader, "expand", expand, "readerMiniExpand", {
    mode: true,
  });
  miniExpand.setAttribute("aria-controls", shell.id);
  const miniSettings = node("section", "reader-mini-settings", mini);
  miniSettings.id = "readerMiniSettings";
  miniSettings.hidden = true;
  miniSettings.setAttribute("role", "region");
  const miniSettingsHeader = node(
    "div",
    "reader-mini-settings-header",
    miniSettings,
  );
  const miniSettingsTitle = label(
    node("h4", "", miniSettingsHeader),
    "settings",
  );
  miniSettingsTitle.id = "readerMiniSettingsTitle";
  miniSettings.setAttribute("aria-labelledby", miniSettingsTitle.id);
  button(miniSettingsHeader, "closeSettings", () =>
    setMiniSettings(false, true),
  ).classList.add("reader-icon-button");
  const miniSettingsFields = node(
    "div",
    "reader-mini-settings-fields",
    miniSettings,
  );
  const miniFontSize = field(miniSettingsFields, "fontSize", "number");
  miniFontSize.id = "readerMiniFontSize";
  miniFontSize.min = "12";
  miniFontSize.max = "48";
  miniFontSize.step = "1";
  miniFontSize.onchange = () => {
    if (miniFontSize.checkValidity())
      changeMiniSetting("fontSize", Number(miniFontSize.value));
  };
  const miniFont = select(
    miniSettingsFields,
    "font",
    ["serif", "sans", "mono"].map((key) => [key, key]),
    (value) => changeMiniSetting("font", value),
  );
  miniFont.id = "readerMiniFont";
  const miniFlow = select(
    miniSettingsFields,
    "flow",
    [
      ["pages", "pages"],
      ["scroll", "scroll"],
    ],
    (value) => changeMiniSetting("flow", value),
  );
  miniFlow.id = "readerMiniFlow";
  const miniTheme = select(
    miniSettingsFields,
    "theme",
    ["light", "sepia", "dark", "custom"].map((key) => [key, key]),
    (value) => changeMiniSetting("theme", value),
  );
  miniTheme.id = "readerMiniTheme";
  function changeMiniSetting(key, value) {
    panelSignature = "";
    void controller.settings({ [key]: value });
  }
  function setMiniSettings(open, restoreFocus = false) {
    const viewport = compactViewport();
    miniSettings.hidden = !open;
    compactRoot().classList.toggle("is-settings-open", open);
    viewport.inert = open;
    viewport.setAttribute("aria-hidden", String(open));
    miniSettingsToggle.setAttribute("aria-expanded", String(open));
    renderMini(controller.snapshot());
    if (open) {
      const firstField = miniFontSize.disabled
        ? document.getElementById(miniFlow.id + "Trigger")
        : miniFontSize;
      (firstField || miniSettings.querySelector("button")).focus({
        preventScroll: true,
      });
    } else if (restoreFocus) miniSettingsToggle.focus({ preventScroll: true });
  }
  function createCompactViewport(host, id) {
    const viewport = node("div", "reader-viewport reader-mini-viewport", host);
    viewport.id = id;
    viewport.tabIndex = 0;
    return viewport;
  }
  const miniViewport = createCompactViewport(mini, "readerMiniViewport");
  const sidebarViewport = createCompactViewport(
    sidebar,
    "readerSidebarViewport",
  );
  const miniEmpty = node("div", "reader-mini-empty", mini);
  icon(miniEmpty, "library-books");
  label(node("h3", "", miniEmpty), "miniIdleTitle");
  label(node("p", "", miniEmpty), "miniEmpty");
  button(miniEmpty, "openLibrary", expand).setAttribute(
    "aria-controls",
    shell.id,
  );
  const miniNavigation = node("div", "reader-mini-navigation", mini);
  const miniPrevious = button(
    miniNavigation,
    "previous",
    () => controller.next(-1),
    "readerMiniPrevious",
  );
  miniPrevious.classList.add("reader-icon-button");
  const miniProgress = field(miniNavigation, "progress", "range");
  miniProgress.id = "readerMiniProgress";
  miniProgress.min = "0";
  miniProgress.max = "1000";
  miniProgress.step = "1";
  miniProgress.classList.add("media-range");
  miniProgress.oninput = () => updateRange(miniProgress);
  miniProgress.onchange = () =>
    controller.go(Number(miniProgress.value) / 1000, false);
  const miniPercent = node("output", "reader-mini-percent", miniNavigation);
  const miniNext = button(
    miniNavigation,
    "next",
    () => controller.next(1),
    "readerMiniNext",
  );
  miniNext.classList.add("reader-icon-button");
  const miniStatus = node("p", "reader-mini-status", mini);
  miniStatus.setAttribute("role", "status");
  function compactRoot() {
    return miniHeader.parentElement;
  }
  function compactPanel() {
    return sidebarApp.mode === "sidebar" ? sidebarPanel : miniPanel;
  }
  function compactViewport() {
    return sidebarApp.mode === "sidebar" ? sidebarViewport : miniViewport;
  }
  function moveCompactControls(root) {
    if (compactRoot() === root) return;
    if (!miniSettings.hidden) setMiniSettings(false);
    root.append(
      miniHeader,
      miniSettings,
      miniEmpty,
      miniNavigation,
      miniStatus,
    );
  }
  const importer = WorkTimeApp.ui.createRuntimeImport({
    host: shell,
    statusHost: notices,
    kind: "ebooks",
    refresh: (result) => controller.refresh(result),
  });
  const backupInput = node("input", "", shell);
  backupInput.type = "file";
  backupInput.accept = ".json,application/json";
  backupInput.hidden = true;
  backupInput.onchange = async () => {
    const file = backupInput.files[0];
    backupInput.value = "";
    if (!file) return;
    try {
      if (file.size > 32 * 1024 * 1024) throw Error();
      await controller.restore(JSON.parse(await file.text()));
    } catch {
      localStatus = t("restoreFailed");
      render();
    }
  };
  const workspace = document.querySelector(".workspace");
  const leftPanel = workspace.querySelector(":scope > .work-main");
  leftPanel.querySelector(".panel-content-viewport").append(shell);
  let panelName = "",
    panelSignature = "",
    shelfSignature = "",
    localStatus = "",
    lastLanguage = "",
    searchToken = 0,
    thumbnailToken = 0;
  let thumbnailObserver;
  let presentation = "full",
    presentationIssue = false,
    pendingMini = null,
    presentationRevision = 0,
    mounting = false;
  let presentationWrites = Promise.resolve();
  let resumePending = true;
  const presentationReady = WorkTimeApp.services.readerStorage
    .readPresentation()
    .then((value) => {
      presentation =
        value === "sidebar"
          ? value
          : value === "mini" || value === "full"
            ? "mini"
            : "full";
    })
    .catch(() => {
      presentationIssue = true;
    });
  function rememberPresentation(value) {
    if (presentation === value) return;
    presentation = value;
    presentationWrites = presentationWrites
      .catch(() => {})
      .then(() => WorkTimeApp.services.readerStorage.writePresentation(value))
      .catch(() => {
        presentationIssue = true;
        render();
      });
  }
  function compactVisible() {
    const panel = compactPanel();
    if (
      panel.hidden ||
      !shell.hidden ||
      !miniSettings.hidden ||
      panel.closest("[inert]")
    )
      return false;
    const rect = compactViewport().getBoundingClientRect();
    return (
      !document.querySelector("dialog:modal") &&
      rect.width > 0 &&
      rect.height > 0 &&
      rect.bottom > 0 &&
      rect.right > 0 &&
      rect.top < innerHeight &&
      rect.left < innerWidth
    );
  }
  function syncActivity() {
    const active =
      enabled() &&
      !mounting &&
      !document.hidden &&
      ((shell.dataset.state === "open" && presentation === "full") ||
        compactVisible());
    controller.setActive(active);
    const { current, loading, adapter } = controller.snapshot();
    WorkTimeApp.services.usageStats?.setTool(
      "reader",
      active &&
        Boolean(current && adapter && !loading) &&
        !document.querySelector("dialog:modal"),
    );
  }
  function renderEntry() {
    const entry = document.getElementById("readerOpen");
    if (!entry) return;
    delete entry.dataset.hint;
    entry.dataset.hintText = entry.ariaLabel = t("title");
    if (presentation === "full") entry.setAttribute("aria-haspopup", "dialog");
    else entry.removeAttribute("aria-haspopup");
    entry.setAttribute(
      "aria-controls",
      { mini: miniPanel.id, sidebar: sidebarPanel.id, full: shell.id }[
        presentation
      ],
    );
    entry.setAttribute(
      "aria-expanded",
      String(!compactPanel().hidden || expansion.isOpen),
    );
  }
  function renderMini(snap) {
    const viewport = compactViewport();
    if ((compactPanel().hidden || !snap.current) && !miniSettings.hidden)
      setMiniSettings(false);
    for (const [input, key] of [
      [miniFontSize, "fontSize"],
      [miniFont, "font"],
      [miniFlow, "flow"],
      [miniTheme, "theme"],
    ]) {
      if (document.activeElement !== input)
        input.value = String(snap.settings[key]);
      input.disabled =
        snap.loading ||
        mounting ||
        (!!snap.current && !snap.adapter) ||
        ((key === "fontSize" || key === "font") &&
          !!snap.adapter &&
          !snap.adapter.capabilities.reflow);
    }
    viewport.setAttribute("aria-busy", String(mounting || snap.loading));
    const book = snap.current;
    const busy = snap.loading || mounting;
    const hasBook = !!book || busy;
    miniExpand.disabled = busy;

    miniSidebar.disabled = miniExpand.disabled;
    miniSettingsToggle.hidden = !hasBook;
    miniSettingsToggle.disabled = busy || !snap.adapter;
    miniEmpty.hidden = hasBook;
    viewport.hidden = !hasBook;
    miniNavigation.hidden = !book || !miniSettings.hidden;
    const disabled = !book || !snap.adapter || busy;
    for (const element of [miniPrevious, miniNext, miniProgress])
      element.disabled = disabled;
    if (document.activeElement !== miniProgress)
      miniProgress.value = Math.round((book?.progress || 0) * 1000);
    updateRange(miniProgress);
    miniPercent.textContent = Math.round((book?.progress || 0) * 100) + "%";
    const unavailable =
      snap.state.resumeBookId &&
      !snap.scanning &&
      !snap.entries.has(snap.state.resumeBookId);
    miniStatus.textContent =
      snap.storageIssue || presentationIssue
        ? t("storageIssue")
        : !busy &&
            (["openFailed", "drm"].includes(snap.message) ||
              (book && snap.message))
          ? t(snap.message)
          : !hasBook && unavailable
            ? t("miniUnavailable")
            : "";
    miniStatus.hidden = !miniStatus.textContent;
    const [bg, fg] = WorkTimeApp.services.readerAdapters.colors(snap.settings);
    viewport.style.backgroundColor = bg;
    viewport.style.color = fg;
    viewport.ariaLabel = book?.title || t("title");
    syncActivity();
  }
  sidebarApp.attach({
    valid: enabled,
    onVisibility: syncActivity,
    ready: waitForBook,
    reparent(parent) {
      return controller.reparentViewport(sidebarPanel, parent, sidebarViewport);
    },
    before(mode) {
      rememberPresentation(mode);
      mounting = !!controller.snapshot().current;
      moveCompactControls(mode === "sidebar" ? sidebar : mini);
    },
    async mount(mode, valid) {
      render();
      try {
        await controller.remount(compactViewport(), { mini: true });
      } finally {
        if (valid()) {
          mounting = false;
          render();
        }
      }
    },
    focusTarget: () =>
      controller.snapshot().current ? compactViewport() : miniExpand,
  });
  function activateCompact(revision, options) {
    if (revision !== presentationRevision || presentation === "full") return;
    return sidebarApp.open(presentation, options);
  }
  function waitForBook() {
    if (!controller.snapshot().loading) return;
    return new Promise((resolve) => {
      const unsubscribe = controller.subscribe(() => {
        if (controller.snapshot().loading) return;
        unsubscribe();
        resolve();
      });
    });
  }
  function minimize({ focus = true } = {}) {
    if (!enabled()) return;
    if (sidebarApp.activeMode === "sidebar")
      return sidebarApp.open("mini", { focus });
    return minimizeFull();
  }
  async function minimizeFull() {
    if (
      shell.dataset.state !== "open" ||
      controller.snapshot().loading ||
      mounting
    )
      return;
    const revision = ++presentationRevision;
    pendingMini = revision;
    rememberPresentation("mini");
    closeFull();
    if (!enabled() || revision !== presentationRevision) return;
    if (!expansion.isOpen && pendingMini === revision) {
      pendingMini = null;
      await activateCompact(revision, { instant: true });
    }
  }
  async function expand() {
    if (!enabled() || (expansion.isOpen && shell.dataset.state !== "closing"))
      return;
    sidebarApp.cancel();
    const revision = ++presentationRevision;
    pendingMini = null;
    const current = () => enabled() && revision === presentationRevision;
    let opening;
    let remount;
    const reportFailure = (error) => {
      if (!current()) return;
      localStatus = t("loadFailed");
      render();
      const entry = document.getElementById("readerOpen");
      entry?.setAttribute("data-hint-text", localStatus);
      const status = entry?.querySelector('[role="status"]');
      if (status) status.textContent = localStatus;
      console.error(error);
    };
    const mountReader = () => {
      if (!current()) return;
      const snap = controller.snapshot();
      desktopSidebar = snap.settings.sidebarOpen !== false;
      mounting = !!snap.current;
      rememberPresentation("full");
      sidebarApp.close({ instant: true, focus: false });
      render();
      // The book needs a measurable viewport before its renderer can move.
      remount = controller
        .remount(viewport, { mini: false })
        .catch(reportFailure)
        .finally(() => {
          if (!current()) return;
          mounting = false;
          render();
        });
    };
    const enter = () => {
      if (!current()) return;
      opening = expansion
        .open(() => mountReader)
        .then(() => remount)
        .catch(reportFailure);
      return opening;
    };
    try {
      await presentationReady;
      await WorkTimeApp.services.assets.style("assets/css/reader.css");
      await controller.ready;
      if (!current()) return;
      const navigation = WorkTimeApp.ui.workspaceSettingsNavigation;
      if (navigation) navigation.requestSettingsLeave(enter);
      else enter();
      await opening;
    } catch (error) {
      reportFailure(error);
    }
  }
  let desktopSidebar = true,
    drawerOpen = false,
    shelfScroll = 0,
    shelfOpener = null,
    groupSignature = "";
  const mobile = matchMedia("(max-width: 700px)");
  const narrow = () => mobile.matches;
  const isReading = () => {
    const snap = controller.snapshot();
    return !!snap.current || snap.loading;
  };
  const sidebarVisible = () =>
    narrow() ? drawerOpen : isReading() ? desktopSidebar : true;
  function setSidebar(value) {
    const wasOpen = sidebarVisible();
    const active = isReading() ? panel : librarySidebar;
    const restoreFocus =
      !value &&
      ((narrow() && wasOpen) || active.contains(document.activeElement));
    if (narrow()) drawerOpen = value;
    else {
      desktopSidebar = value;
      void controller.settings({ sidebarOpen: value });
    }
    render();
    if (restoreFocus) sidebarToggle.focus({ preventScroll: true });
    if (value && narrow())
      (
        active.querySelector('[aria-pressed="true"]') ||
        active.querySelector("button")
      )?.focus({ preventScroll: true });
  }
  function selectCategory(key, group = "") {
    filter.value = key;
    groupFilter.value = group;
    panelName = "";
    panelSignature = "";
    shelfSignature = "";
    libraryScroll.scrollTop = 0;
    render();
    if (narrow()) setSidebar(false);
  }
  async function returnToShelf() {
    bookActions.open = false;
    drawerOpen = false;
    panelName = "";
    panelSignature = "";
    await controller.closeBook({ forget: true });
    libraryScroll.scrollTop = shelfScroll;
    restoreShelfFocus();
  }
  function restoreShelfFocus() {
    const target =
      shelfOpener?.isConnected &&
      !shelfOpener.closest("[hidden]") &&
      !shelfOpener.disabled
        ? shelfOpener
        : filters.hidden
          ? categoryTitle
          : shelfQuery;
    target.focus({ preventScroll: true });
  }
  async function navigate(location) {
    await controller.go(location);
    if (narrow()) {
      setSidebar(false);
      viewport.focus({ preventScroll: true });
    }
  }
  function closeCompact() {
    if (compactPanel().hidden) return;
    ++presentationRevision;
    pendingMini = null;
    mounting = false;
    dialogPending?.(null);
    sidebarApp.close();
    void controller.flush();
    if (shell.dataset.state === "opening") closeFull();
  }
  function close() {
    if (!compactPanel().hidden) return closeCompact();
    ++presentationRevision;
    pendingMini = null;
    mounting = false;
    sidebarApp.close({ instant: true, focus: false });
    closeFull();
  }
  function closeFull() {
    void controller.flush();
    void expansion.close();
  }
  let dialogPending = null;
  async function ask(key, initial = "", type = "text") {
    if (dialogPending) dialogPending(null);
    return new Promise((resolve) => {
      const modal = node(
          "dialog",
          "reader-prompt",
          compactPanel().hidden ? shell : compactRoot(),
        ),
        form = node("form", "", modal);
      form.method = "dialog";
      const heading = node("h3", "", form, t(key));
      const value = node(type === "text" ? "textarea" : "input", "", form);
      value.value = initial;
      value.maxLength = key === "newGroup" ? 100 : 20000;
      value.ariaLabel = heading.textContent;
      if (type !== "text") value.type = type;
      const actions = node("div", "reader-prompt-actions", form);
      const done = (answer) => {
        dialogPending = null;
        modal.close();
        modal.remove();
        resolve(answer);
      };
      const no = node("button", "reader-button", actions, t("cancel"));
      no.type = "button";
      no.onclick = () => done(null);
      const yes = node("button", "reader-button", actions, t("save"));
      yes.type = "submit";
      form.onsubmit = (event) => {
        event.preventDefault();
        done(value.value);
      };
      modal.oncancel = (event) => {
        event.preventDefault();
        done(null);
      };
      dialogPending = done;
      modal.showModal();
      value.focus();
    });
  }
  const password = (reason) =>
    ask(reason === 2 ? "passwordWrong" : "password", "", "password");
  async function choose() {
    localStatus = "";
    importer.open();
  }
  async function open(id, trigger) {
    thumbnailObserver?.disconnect();
    shelfScroll = libraryScroll.scrollTop;
    shelfOpener = trigger;
    panelName = "toc";
    panelSignature = "";
    desktopSidebar = controller.snapshot().settings.sidebarOpen !== false;
    drawerOpen = false;
    localStatus = "";
    desk.hidden = false;
    library.hidden = true;
    const opened = await controller.open(id, viewport, password);
    render();
    if (opened && controller.snapshot().current?.id === id)
      viewport.focus({ preventScroll: true });
    else if (!library.hidden) restoreShelfFocus();
  }
  function chapter(direction) {
    const snap = controller.snapshot(),
      toc = snap.adapter?.toc || [];
    if (!toc.length) return;
    const pos = snap.adapter.position();
    let index = 0;
    if (pos.offset !== undefined)
      index = toc.findLastIndex((x) => x.location.offset <= pos.offset);
    else if (pos.page !== undefined)
      index = toc.findLastIndex((x) => x.location.page <= pos.page);
    else if (pos.spineIndex !== undefined) {
      index = toc.findLastIndex((x) => x.location.spineIndex <= pos.spineIndex);
    } else if (pos.cfi) {
      try {
        const parser = window.WorkTimeReaderEPUB.ePub.CFI;
        if (parser)
          index = toc.findLastIndex(
            (x) =>
              x.location.cfi &&
              new parser().compare(x.location.cfi, pos.cfi) <= 0,
          );
        else
          index = toc.findIndex(
            (x) => x.location.href?.split("#")[0] === snap.adapter.href,
          );
      } catch {
        index = 0;
      }
    }
    const target =
      toc[Math.max(0, Math.min(toc.length - 1, index + direction))];
    if (target) void controller.go(target.location);
  }
  function showPanel(name) {
    if (!name) {
      setSidebar(false);
      return;
    }
    thumbnailObserver?.disconnect();
    panelName = name;
    panelSignature = "";
    ++searchToken;
    ++thumbnailToken;
    controller.cancelSearch();
    if (controller.snapshot().current) {
      if (narrow()) drawerOpen = true;
      else desktopSidebar = true;
    }
    render();
  }
  function renderNavigation(snap, model) {
    const books = Object.values(snap.state.books);
    for (const [key, { b, count }] of categoryButtons) {
      count.textContent = model.countCategory(key);
      b.setAttribute(
        "aria-pressed",
        String(
          panelName !== "stats" && !groupFilter.value && filter.value === key,
        ),
      );
    }
    document
      .getElementById("readerStats")
      .setAttribute("aria-pressed", String(panelName === "stats"));
    const signature = JSON.stringify([
      snap.state.groups,
      books.map((b) => b.group),
      WorkTimeApp.i18n.language,
    ]);
    if (groupSignature !== signature) {
      groupSignature = signature;
      groupNav.replaceChildren();
      for (const group of snap.state.groups) {
        const b = button(groupNav, "groups", () =>
          selectCategory("all", group),
        );
        b.querySelector(".reader-button-label").textContent = group;
        b.dataset.hintText = b.ariaLabel = group;
        b.classList.add("reader-nav-button");
        node(
          "span",
          "reader-nav-count",
          b,
          books.filter((book) => book.group === group).length,
        );
      }
    }
    for (const item of groupNav.querySelectorAll("button"))
      item.setAttribute(
        "aria-pressed",
        String(panelName !== "stats" && item.ariaLabel === groupFilter.value),
      );
    removeGroup.hidden = !groupFilter.value;
    categoryTitle.textContent =
      panelName === "stats"
        ? t("stats")
        : groupFilter.value ||
          t(filter.value === "all" ? "shelf" : filter.value);
    standalonePanel.hidden = panelName !== "stats";
  }
  function renderShelf(snap) {
    if (groupFilter.value && !snap.state.groups.includes(groupFilter.value))
      groupFilter.value = "";
    const folder = runtime.state;
    const stats = panelName === "stats";
    const hasBooks = Object.keys(snap.state.books).length > 0;
    const hasAccess = folder.status === "available";
    const canConnect = folder.supported && !hasAccess;
    libraryImport.hidden = stats || !hasBooks || !hasAccess;
    libraryConnect.hidden = stats || !hasBooks || !canConnect;
    emptyConnect.disabled = libraryConnect.disabled =
      folder.busy || importer.isImporting;
    statsBack.hidden = !stats;
    bookCount.hidden = stats;
    filters.hidden = stats || !hasBooks;
    const signature = JSON.stringify([
      Object.values(snap.state.books).map((b) => [
        b.id,
        b.title,
        b.author,
        b.format,
        b.progress,
        b.favorite,
        b.group,
        b.status,
        b.lastRead,
      ]),
      snap.state.groups,
      [...snap.entries.keys()],
      [...snap.covers],
      shelfQuery.value,
      filter.value,
      groupFilter.value,
      snap.settings.view,
      snap.settings.sort,
      WorkTimeApp.i18n.language,
      stats,
      hasAccess,
      canConnect,
      snap.scanning,
    ]);
    if (signature === shelfSignature) return;
    const active = document.activeElement,
      focusedBook = active?.closest(".reader-book,.reader-card-editor"),
      focusedId = focusedBook?.dataset.bookId;
    shelfSignature = signature;
    shelf.dataset.view = snap.settings.view;
    const model = WorkTimeApp.ui.readerShelfState(
      snap,
      filter.value,
      groupFilter.value,
      shelfQuery.value,
    );
    const { results, resume, empty } = model;
    renderNavigation(snap, model);
    for (const [value, control] of viewButtons)
      control.setAttribute(
        "aria-pressed",
        String(value === snap.settings.view),
      );
    const count = t("bookCount").replace("{n}", results.length);
    if (bookCount.textContent !== count) bookCount.textContent = count;
    resumeCard.hidden = stats || !resume;
    resumeBookId = resume?.id;
    if (resume) {
      resumeTitle.textContent = resume.title;
      resumeMeter.value = resume.progress || 0;
      resumePercent.textContent = Math.round(resumeMeter.value * 100) + "%";
      continueButton.ariaLabel = t("continue") + " · " + resume.title;
    }
    shelf.hidden = stats || !!empty;
    emptyState.hidden = stats || !empty;
    if (!emptyState.hidden) {
      const isLibrary = empty === "library";
      const isSearch = empty === "search";
      const scanning = isLibrary && snap.scanning;
      emptyIcon
        .querySelector("use")
        .setAttribute(
          "href",
          isSearch ? "#icon-search" : "#icon-library-books",
        );
      emptyTitle.textContent = t(
        scanning
          ? "scanning"
          : isLibrary
            ? "emptyShelf"
            : isSearch
              ? "noResults"
              : "emptyCategory",
      );
      emptyMessage.textContent = t(
        scanning
          ? "scanShelfHint"
          : isLibrary
            ? "emptyShelfHint"
            : isSearch
              ? "searchEmptyHint"
              : "categoryEmptyHint",
      );
      emptyChoose.hidden = emptyFolder.hidden =
        !isLibrary || scanning || !hasAccess;
      emptyConnect.hidden = !isLibrary || scanning || !canConnect;
      clearQuery.hidden = !isSearch;
      showAll.hidden = empty !== "category";
    }
    shelfView.render({
      books: results.map((book) => ({
        ...book,
        cover: snap.covers.get(book.id),
        available: snap.entries.has(book.id),
      })),
      groups: snap.state.groups,
      text: t,
      open,
      update: (id, changes) => controller.updateBook(id, changes),
    });
    if (focusedId && !results.some((book) => book.id === focusedId))
      shelfQuery.focus({ preventScroll: true });
  }
  function settingUI(snap, parent) {
    const s = snap.settings,
      reflow = snap.adapter?.capabilities.reflow;
    const section = (key) => {
      const group = node("section", "reader-settings-group", parent);
      node("h4", "", group, t(key));
      return node("div", "reader-settings-fields", group);
    };
    const set = (host, key, options) => {
      const e = select(host, key, options, (value) =>
        controller.settings({ [key]: value }),
      );
      e.value = s[key];
      return e;
    };
    const layoutSettings = section("readingLayout");
    set(layoutSettings, "flow", [
      ["pages", "pages"],
      ["scroll", "scroll"],
    ]);
    if (reflow) {
      set(
        layoutSettings,
        "font",
        ["serif", "sans", "mono"].map((x) => [x, x]),
      );
      set(layoutSettings, "spread", [
        ["single", "single"],
        ["double", "double"],
      ]);
      for (const [key, min, max, step] of [
        ["fontSize", 12, 48, 1],
        ["lineHeight", 1.2, 3, 0.1],
        ["paragraph", 0, 40, 2],
        ["margin", 8, 100, 4],
        ["width", 360, 1400, 40],
      ]) {
        const e = field(layoutSettings, key, "number");
        e.min = min;
        e.max = max;
        e.step = step;
        e.value = s[key];
        e.onchange = () => {
          if (e.checkValidity())
            void controller.settings({ [key]: Number(e.value) });
        };
      }
    }
    const appearanceSettings = section("appearance");
    const theme = set(
      appearanceSettings,
      "theme",
      ["light", "sepia", "dark", "custom"].map((x) => [x, x]),
    );
    for (const key of ["background", "foreground"]) {
      const e = field(appearanceSettings, key, "color");
      e.value = /^#[a-f\d]{6}$/i.test(s[key]) ? s[key] : "#ffffff";
      e.onchange = () => {
        theme.value = "custom";
        void controller.settings({ [key]: e.value, theme: "custom" });
      };
    }
    if (snap.adapter?.capabilities.encoding) {
      const e = select(
        section("formatSettings"),
        "encoding",
        [
          ["auto", "auto"],
          ["utf-8", "=UTF-8"],
          ["utf-16le", "=UTF-16 LE"],
          ["utf-16be", "=UTF-16 BE"],
          ["gb18030", "=GB18030"],
        ],
        (value) => controller.encoding(value, viewport, password),
      );
      e.value = snap.current.encoding || "auto";
    }
    if (snap.adapter?.capabilities.pdf) {
      const formatSettings = section("formatSettings");
      set(formatSettings, "zoom", [
        ["width", "fitWidth"],
        ["page", "fitPage"],
        ["0.5", "=50%"],
        ["1", "=100%"],
        ["1.5", "=150%"],
        ["2", "=200%"],
        ["3", "=300%"],
      ]);
      button(formatSettings, "rotate", () =>
        controller.settings({
          rotation: (controller.snapshot().settings.rotation + 90) % 360,
        }),
      );
    }
  }
  function dynamicButton(parent, text, action) {
    const b = node("button", "reader-button reader-result", parent, text);
    b.type = "button";
    b.onclick = () => void action();
    return b;
  }
  function stats(parent, state) {
    const entries = Object.entries(state.daily).sort(([a], [b]) =>
        b.localeCompare(a),
      ),
      seconds = entries.reduce((sum, [, value]) => sum + value, 0);
    let streak = 0;
    const day = new Date();
    day.setHours(12, 0, 0, 0);
    const key = () =>
      `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
    if (!state.daily[key()]) day.setDate(day.getDate() - 1);
    while (state.daily[key()]) {
      streak++;
      day.setDate(day.getDate() - 1);
    }
    const summary = node("dl", "reader-stat-totals", parent);
    for (const [key, value] of [
      ["minutes", Math.floor(seconds / 60)],
      ["days", streak],
      [
        "finished",
        Object.values(state.books).filter((b) => b.status === "finished")
          .length,
      ],
    ]) {
      const metric = node("div", "", summary);
      node("dt", "", metric, t(key));
      node("dd", "", metric, value.toLocaleString(WorkTimeApp.i18n.language));
    }
    for (const [date, value] of entries)
      node(
        "p",
        "reader-stat-day",
        parent,
        date + " · " + Math.floor(value / 60) + " " + t("minutes"),
      );
  }
  function renderPanel(snap) {
    if (shell.hidden || shell.dataset.state === "closing") return;
    if (!snap.current || panelName !== "thumbnails")
      thumbnailObserver?.disconnect();

    standalonePanel.hidden = panelName !== "stats" || !!snap.current;
    if (!panelName) return;
    const signature = JSON.stringify([
      panelName,
      snap.current?.id,
      snap.current?.annotations,
      snap.current?.bookmarks,
      panelName === "stats"
        ? [
            snap.state.daily,
            Object.values(snap.state.books).map((b) => b.status),
          ]
        : null,
      !!snap.adapter,
      WorkTimeApp.i18n.language,
    ]);
    if (signature === panelSignature) return;
    panelSignature = signature;
    panelContent.replaceChildren();
    standalonePanel.replaceChildren();
    panelTitle.textContent = t(panelName);
    const parent = snap.current ? panelContent : standalonePanel;
    if (panelName === "stats") {
      stats(parent, snap.state);
      return;
    }
    if (!snap.current || !snap.adapter) return;
    panelContent.dataset.panel = panelName;
    if (panelName === "settings") settingUI(snap, parent);
    if (panelName === "toc") {
      const chapterNav = node("div", "reader-chapter-nav", parent);
      button(chapterNav, "previousChapter", () => chapter(-1)).classList.add(
        "reader-icon-button",
      );
      button(chapterNav, "nextChapter", () => chapter(1)).classList.add(
        "reader-icon-button",
      );
      if (!snap.adapter.toc.length)
        node("p", "reader-empty", parent, t("noResults"));
      for (const entry of snap.adapter.toc)
        dynamicButton(parent, entry.label, () => navigate(entry.location));
    }
    if (panelName === "bookmarks" || panelName === "notes") {
      const key = panelName === "notes" ? "annotations" : "bookmarks",
        items = snap.current[key];
      if (!items.length) node("p", "reader-empty", parent, t("noResults"));
      for (const item of items) {
        const row = node("div", "reader-note", parent);
        if (item.color) row.style.borderLeftColor = item.color;
        dynamicButton(row, item.text, () => navigate(item.location));
        if (item.note) node("p", "", row, item.note);
        if (key === "annotations")
          button(row, "edit", async () => {
            const value = await ask("note", item.note || "");
            if (value !== null) await controller.editAnnotation(item.id, value);
          });
        button(row, "remove", () => controller.removeItem(key, item.id));
      }
      button(parent, "exportNotes", exportNotes);
    }
    if (panelName === "search") {
      const query = field(parent, "search", "search"),
        results = node("div", "reader-search-results", parent);
      query.id = "readerFulltextSearch";
      const cancel = button(parent, "cancel", () => {
        ++searchToken;
        controller.cancelSearch();
      });
      const run = async () => {
        const token = ++searchToken;
        results.replaceChildren();
        if (!query.value.trim()) {
          controller.cancelSearch();
          return;
        }
        node("p", "", results, t("searching"));
        cancel.disabled = false;
        const matches = await controller.search(query.value);
        if (token !== searchToken || !matches || !query.isConnected) return;
        results.replaceChildren();
        cancel.disabled = true;
        if (!matches.length) node("p", "", results, t("noResults"));
        if (matches.length >= 1000) node("p", "", results, t("searchLimit"));
        for (const result of matches)
          dynamicButton(results, result.label, () => navigate(result.location));
      };
      let debounce;
      query.oninput = () => {
        clearTimeout(debounce);
        controller.cancelSearch();
        debounce = setTimeout(run, 300);
      };
      query.onkeydown = (e) => {
        if (e.key === "Enter") {
          clearTimeout(debounce);
          void run();
        }
      };
      query.focus();
    }
    if (panelName === "thumbnails" && snap.adapter.capabilities.pdf) {
      const token = ++thumbnailToken;
      thumbnailObserver?.disconnect();
      const observer = (thumbnailObserver = new IntersectionObserver(
        async (items) => {
          for (const item of items)
            if (item.isIntersecting) {
              observer.unobserve(item.target);
              if (token !== thumbnailToken) {
                observer.disconnect();
                return;
              }
              try {
                const src = await snap.adapter.thumbnail(
                  Number(item.target.dataset.page),
                );
                if (token !== thumbnailToken) return;
                const image = node("img", "", item.target);
                image.src = src;
                image.alt = item.target.ariaLabel;
              } catch {
                /* Page remains navigable without a preview. */
              }
            }
        },
        { root: panelContent },
      ));
      for (let n = 1; n <= snap.adapter.total; n++) {
        const b = dynamicButton(parent, String(n), () => navigate({ page: n }));
        b.classList.add("reader-thumbnail");
        b.dataset.page = n;
        b.ariaLabel = t("page") + " " + n;
        observer.observe(b);
      }
    }
  }
  function exportNotes() {
    const snap = controller.snapshot(),
      books = snap.current ? [snap.current] : Object.values(snap.state.books);
    const escape = (value) =>
      String(value || "").replace(/[\\`*_{}[\]<>#]/g, "\\$&");
    const content = books
      .map(
        (b) =>
          "# " +
          escape(b.title) +
          "\n\n" +
          b.annotations
            .map(
              (a) =>
                "> " +
                escape(a.text).replace(/\n/g, "\n> ") +
                "\n\n" +
                escape(a.note) +
                "\n\n",
            )
            .join(""),
      )
      .join("\n");
    download("reading-notes.md", content, "text/markdown;charset=utf-8");
  }
  function render() {
    renderReader();
    selectControls.sync();
  }
  function renderReader() {
    const snap = controller.snapshot(),
      reading = !!snap.current || snap.loading;
    renderEntry();
    renderMini(snap);
    library.hidden = reading;
    desk.hidden = !reading;
    bookActions.hidden = !snap.current;
    viewport.setAttribute("aria-busy", String(snap.loading || mounting));
    openingNotice.hidden =
      !mounting || presentation !== "full" || shell.dataset.state === "closing";
    const visible = sidebarVisible();
    shell.dataset.sidebar = String(visible);
    librarySidebar.hidden = !visible;
    panel.hidden = !visible;
    toolbarView.update(
      reading,
      narrow(),
      visible,
      reading ? panel.id : librarySidebar.id,
      snap.current?.title || "",
      snap.loading || mounting,
    );
    drawerBackdrop.hidden = !narrow() || !visible;
    libraryMain.inert = !reading && narrow() && visible;
    readingMain.inert = reading && narrow() && visible;
    for (const b of toolbar.querySelectorAll("button"))
      b.setAttribute("aria-pressed", String(b.id === "reader-" + panelName));
    status.textContent =
      localStatus ||
      (snap.message &&
      !(
        ["chooseHint", "empty"].includes(snap.message) &&
        !Object.keys(snap.state.books).length
      )
        ? t(snap.message) +
          (snap.scanning ? ` ${snap.count}/${snap.total}` : "")
        : "");
    status.hidden = !status.textContent;
    notices.hidden =
      !status.textContent &&
      !snap.storageIssue &&
      !presentationIssue &&
      !snap.scanning &&
      !importer.hasFeedback;
    warning.hidden = !snap.storageIssue && !presentationIssue;
    cancelScan.hidden = !snap.scanning;

    directory.textContent =
      snap.state.directory ||
      WorkTimeApp.ui.runtimeFolderText("location", { name: "ebooks/" });
    sort.value = snap.settings.sort;
    if (!reading) renderShelf(snap);
    backButton.disabled = !snap.canBack;
    addBookmark.disabled = !snap.current;
    markFinished.setAttribute(
      "aria-pressed",
      String(snap.current?.status === "finished"),
    );
    selectionBar.hidden = !snap.selection || !snap.current;
    selectedText.textContent = snap.selection?.text.slice(0, 80) || "";
    progress.disabled = !snap.current || snap.loading || mounting;
    previousPage.disabled = nextPage.disabled = progress.disabled;
    if (document.activeElement !== progress)
      progress.value = Math.round((snap.current?.progress || 0) * 1000);
    updateRange(progress);
    percent.textContent = Math.round((snap.current?.progress || 0) * 100) + "%";
    pageInput.parentElement.hidden = !snap.adapter?.capabilities.pdf;
    if (snap.adapter?.capabilities.pdf) {
      pageInput.max = snap.adapter.total;
      pageTotal.textContent = "/ " + snap.adapter.total;
      if (document.activeElement !== pageInput)
        pageInput.value = snap.adapter.position().page;
    }
    document.getElementById("reader-thumbnails").hidden =
      !snap.adapter?.capabilities.pdf;
    const [bg, fg] = WorkTimeApp.services.readerAdapters.colors(snap.settings);
    viewport.style.backgroundColor = bg;
    viewport.style.color = fg;
    renderPanel(snap);
  }
  const expansion = WorkTimeApp.ui.createWorkspacePageTransition({
    document,
    window,
    workspace,
    panel: leftPanel,
    shell,
    toolbar: header,
    viewport: main,
    titleId: "readerTitle",
    closeSettings: (options) =>
      WorkTimeApp.ui.workspaceSettingsNavigation?.closeSettings(options),
    returnFocus: () =>
      compactPanel().hidden
        ? document.getElementById("readerOpen")
        : miniExpand,
    onEscape: close,
    onFadeOut() {
      if (pendingMini !== null && enabled()) {
        void activateCompact(pendingMini, { instant: true, focus: false });
      }
    },
    onChange(state) {
      if (state === "closing") {
        if (pendingMini !== null) mounting = !!controller.snapshot().current;
        thumbnailObserver?.disconnect();
        ++thumbnailToken;
        ++searchToken;
        controller.cancelSearch();
        if (panelName === "thumbnails") panelSignature = "";
      }
      if (state === "closed") {
        mounting = false;
        const revision = pendingMini;
        pendingMini = null;
        if (revision !== null)
          void activateCompact(revision, { instant: true });
      }
      render();
    },
  });
  header.addEventListener("pointerdown", () => controller.activity());
  shell.addEventListener("pointerdown", () => controller.activity());
  shell.addEventListener("readeractivity", () => controller.activity());
  shell.addEventListener("wheel", () => controller.activity(), {
    passive: true,
  });
  function onCompactKeydown(event) {
    controller.activity();
    if (
      event.defaultPrevented ||
      event.target.closest("dialog") ||
      event.target.closest('[role="combobox"][aria-expanded="true"]')
    )
      return;
    if (event.key === "Escape") {
      event.preventDefault();
      if (!miniSettings.hidden) setMiniSettings(false, true);
      else closeCompact();
      return;
    }
    if (
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.shiftKey ||
      event.target.matches("input,button,select,textarea") ||
      event.target.closest(".reader-mini-settings")
    )
      return;
    if (["ArrowRight", "PageDown"].includes(event.key)) {
      event.preventDefault();
      void controller.next(1);
    }
    if (["ArrowLeft", "PageUp"].includes(event.key)) {
      event.preventDefault();
      void controller.next(-1);
    }
  }
  for (const root of [mini, sidebar]) {
    for (const name of ["pointerdown", "readeractivity", "wheel"])
      root.addEventListener(name, () => controller.activity(), {
        passive: true,
      });
    root.addEventListener("keydown", onCompactKeydown);
  }
  function onWorkspaceKeydown(e) {
    controller.activity();
    if (
      e.defaultPrevented ||
      e.target.closest?.("dialog") ||
      (e.key === "Escape" &&
        e.target.closest?.('[role="combobox"][aria-expanded="true"]'))
    )
      return;
    if (narrow() && drawerOpen && e.key === "Tab") {
      const aside = isReading() ? panel : librarySidebar;
      const focusable = [
        ...aside.querySelectorAll(
          "button,summary,input,select,textarea,[role=combobox]",
        ),
      ].filter(
        (element) =>
          !element.disabled &&
          element.getAttribute("aria-disabled") !== "true" &&
          element.tabIndex >= 0 &&
          element.getClientRects().length,
      );
      const at = focusable.indexOf(document.activeElement);
      if (e.shiftKey ? at <= 0 : at < 0 || at === focusable.length - 1) {
        e.preventDefault();
        (e.shiftKey ? focusable.at(-1) : focusable[0])?.focus();
        return;
      }
    }
    if (
      (e.ctrlKey || e.metaKey) &&
      e.key.toLowerCase() === "f" &&
      controller.snapshot().current
    ) {
      e.preventDefault();
      showPanel("search");
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      const details = [
        ...header.querySelectorAll("details[open]"),
        ...shell.querySelectorAll("details[open]"),
      ];
      if (details.length) {
        const focused = details.find((element) =>
          element.contains(document.activeElement),
        );
        details.forEach((d) => (d.open = false));
        focused?.querySelector("summary")?.focus({ preventScroll: true });
        return;
      }
      if (narrow() && drawerOpen) setSidebar(false);
      else if (controller.snapshot().selection) controller.clearSelection();
      else if (controller.snapshot().current || controller.snapshot().loading)
        void returnToShelf();
      else void close();
      return;
    }
    if (
      e.target.matches?.("input,textarea,select,button") ||
      e.ctrlKey ||
      e.metaKey
    )
      return;
    if (["ArrowRight", "PageDown"].includes(e.key)) {
      e.preventDefault();
      void controller.next(1);
    }
    if (["ArrowLeft", "PageUp"].includes(e.key)) {
      e.preventDefault();
      void controller.next(-1);
    }
  }
  shell.addEventListener("keydown", onWorkspaceKeydown);
  header.addEventListener("keydown", onWorkspaceKeydown);
  let resizeTimer;
  const observer = new ResizeObserver(() => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const snap = controller.snapshot();
      if (
        !mounting &&
        snap.adapter &&
        ((presentation === "full" && expansion.isOpen) || compactVisible())
      )
        void controller.resize();
      syncActivity();
    }, 180);
  });
  observer.observe(viewport);
  observer.observe(miniViewport);
  observer.observe(sidebarViewport);
  const visibility = new IntersectionObserver(() => syncActivity());
  visibility.observe(miniViewport);
  visibility.observe(sidebarViewport);
  document.addEventListener("focusin", () => syncActivity());
  mobile.addEventListener("change", () => {
    drawerOpen = false;
    render();
  });
  document.addEventListener("pointerdown", (event) => {
    if (bookActions.open && !bookActions.contains(event.target))
      bookActions.open = false;
  });
  document.addEventListener("visibilitychange", () => {
    syncActivity();
    if (document.hidden) void controller.flush();
  });
  window.addEventListener("pagehide", () => void controller.flush());
  registerBindings = false;
  controller.subscribe(render);
  runtime.subscribe(render);
  return {
    get isMini() {
      return sidebarApp.activeMode === "mini";
    },
    get isSidebar() {
      return sidebarApp.activeMode === "sidebar";
    },
    async open({ mini: compact = false } = {}) {
      const request = presentationRevision;
      if (!enabled()) return;
      await presentationReady;
      await WorkTimeApp.services.assets.style("assets/css/reader.css");
      await controller.ready;
      if (!enabled() || request !== presentationRevision) return;
      if (compact) rememberPresentation("mini");
      this.refresh();
      if (presentation !== "full") {
        if (expansion.isOpen) await minimize();
        else {
          const revision = ++presentationRevision;
          const opened = await activateCompact(revision);
          if (opened && resumePending && revision === presentationRevision) {
            await controller.libraryReady;
            if (revision !== presentationRevision || compactPanel().hidden)
              return;
            const snap = controller.snapshot();
            const id =
              snap.state.resumeBookId === undefined
                ? Object.values(snap.state.books)
                    .filter((book) => book.lastRead > 0)
                    .sort((a, b) => b.lastRead - a.lastRead)[0]?.id
                : snap.state.resumeBookId;
            if (!snap.current && id && snap.entries.has(id)) {
              resumePending = !(await controller.open(
                id,
                compactViewport(),
                password,
              ));
            } else if (snap.current || !id) resumePending = false;
          }
        }
      } else await expand();
    },
    leaveDevelopment() {
      ++presentationRevision;
      pendingMini = null;
      mounting = false;
      controller.setActive(false);
      controller.cancelSearch();
      closeCompact();
      if (expansion.isOpen) closeFull();
    },
    close,
    minimize,
    expand,
    expandSidebar: (options) => sidebarApp.open("sidebar", options),
    refresh() {
      libraryNav.ariaLabel = t("shelf");
      groupNav.ariaLabel = t("groups");
      toolbar.ariaLabel = t("title");
      selectionBar.ariaLabel = t("notes");
      drawerBackdrop.ariaLabel = t("closeSidebar");
      viewport.ariaLabel = t("title");
      if (lastLanguage !== WorkTimeApp.i18n.language) {
        lastLanguage = WorkTimeApp.i18n.language;
        bindings.forEach((fn) => fn());
        shelfSignature = panelSignature = "";
      }
      render();
    },
  };
};
