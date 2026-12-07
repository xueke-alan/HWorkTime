"use strict";
/** Offline typing workspace. Input, rendering, and persistence have separate lifetimes. */
WorkTimeApp.ui.typing = (() => {
  const E = WorkTimeApp.services.typingEngine,
    store = WorkTimeApp.services.typingStorage;
  const t = (key, values) => WorkTimeApp.i18n.t("typing." + key, values);
  const events = WorkTimeApp.ui.createEventScope();
  let data = store.read(),
    page = "courses",
    chapter = Math.floor((data.unlocked.en - 1) / 50),
    courseScrollTop = null,
    courseFocus = "",
    restoreCourseFocus = false,
    historyPage = 0,
    statisticsPanel = "overview",
    panelObservers = [],
    session = null,
    paused = false,
    composing = false,
    result = null;
  data.settings.language = "en";
  let saveGeneration = 0;
  let disposed = false,
    saveTimer = null,
    saveChain = Promise.resolve(),
    saveIssue = false,
    writing = 0,
    frame = null,
    stamp = 0,
    replayState = null,
    openRevision = 0,
    loadToken = 0;
  let textArea = null,
    textView = null,
    liveStats = null,
    keyboard = null,
    fingerView = null,
    progressView = null;
  const loads = new Map();
  const workspace = document.querySelector(".workspace");
  const panel = workspace.querySelector(":scope > .work-main");
  const shell = node("section", "typing-dialog");
  shell.id = "typingDialog";
  shell.hidden = true;
  shell.tabIndex = -1;
  const toolbar = node("div", "typing-toolbar workspace-toolbar");
  toolbar.dataset.ui = "toolbar";
  const view = WorkTimeApp.ui.mountTyping(shell, toolbar, navigate, close);
  const body = shell.querySelector(".typing-main");

  const content = body.querySelector(".typing-content");
  const status = body.querySelector(".typing-notice");
  panel.querySelector(".panel-content-viewport").append(shell);
  const expansion = WorkTimeApp.ui.createWorkspacePageTransition({
    document,
    window,
    workspace,
    panel,
    shell,
    toolbar,
    viewport: body,
    titleId: "typingTitle",
    closeSettings: (options) =>
      WorkTimeApp.ui.workspaceSettingsNavigation?.closeSettings(options),
    returnFocus() {
      const dateInfo = WorkTimeApp.ui.dateInfo;
      if (dateInfo.isDevelopmentEnabled()) {
        if (dateInfo.isActive("tools"))
          return document.getElementById("typingOpen");
        dateInfo.showToolsPanel("typing");
      }
      return document.getElementById("date-tab-tools");
    },
    onChange(state) {
      if (state === "open") {
        stamp = performance.now();
        tick();
      } else if (state === "closing") {
        ++loadToken;
        clearTimeout(frame);
        pause();
        if (replayState) replayState.playing = false;
      }
      syncUsage();
    },
  });
  function node(tag, cls = "", parent, text) {
    const element = WorkTimeApp.ui.native.createElement(tag);
    if (cls) element.className = cls;
    if (text !== undefined) element.textContent = text;
    parent?.append(element);
    return element;
  }
  function button(key, action, parent, primary = false) {
    const element = node(
      "button",
      "typing-button" + (primary ? " is-primary" : ""),
      parent,
      t(key),
    );
    element.type = "button";
    element.onclick = action;
    return element;
  }
  function card(parent = content, cls = "") {
    return node("section", "typing-card " + cls, parent);
  }
  function label(text, control, parent) {
    const row = node("label", "typing-field", parent);
    node("span", "", row, text);
    row.append(control);
    return row;
  }
  function language() {
    return "en";
  }
  function unit(lang = language()) {
    return t(lang === "zh" ? "unitZh" : "unitEn");
  }
  function dayKey(date = new Date()) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }
  function duration(ms) {
    const seconds = Math.floor(ms / 1000);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  }
  function rows() {
    return WorkTimeApp.data.typingCatalog[language()];
  }
  function totals() {
    const values = Object.entries(data.lessons)
      .filter(([id]) => id.startsWith("en-"))
      .map(([, row]) => row);
    let cursor = new Date(),
      streak = 0;
    if (!(data.daily[dayKey(cursor)] > 0)) cursor.setDate(cursor.getDate() - 1);
    while (data.daily[dayKey(cursor)] > 0) {
      streak++;
      cursor.setDate(cursor.getDate() - 1);
    }
    let longest = 0,
      run = 0,
      previous = null;
    for (const key of Object.keys(data.daily)
      .filter((key) => data.daily[key] > 0)
      .sort()) {
      const date = Date.parse(key + "T00:00:00Z");
      run = previous !== null && date - previous === 86400000 ? run + 1 : 1;
      longest = Math.max(longest, run);
      previous = date;
    }
    return {
      longest,
      passed: values.filter((r) => r.stars > 0).length,
      stars: values.reduce((sum, r) => sum + r.stars, 0),
      streak,
    };
  }
  function updateStatus() {
    status.replaceChildren();
    status.hidden = !saveIssue;
    if (saveIssue) {
      node("span", "", status, t("saveFailed"));
      button("retry", () => persist(), status);
    }
  }
  function notice(message) {
    status.textContent = message;
    status.hidden = false;
  }
  function persist() {
    clearTimeout(saveTimer);
    saveTimer = null;
    const snapshot = structuredClone(data),
      generation = saveGeneration;
    writing++;
    updateStatus();
    const job = saveChain
      .catch(() => {})
      .then(() =>
        generation === saveGeneration
          ? store.save(snapshot)
          : { persisted: true },
      );
    saveChain = job
      .then((saved) => {
        saveIssue = !saved.persisted;
      })
      .catch(() => {
        saveIssue = true;
      })
      .finally(() => {
        writing--;
        if (!disposed) updateStatus();
      });
    return saveChain;
  }
  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(persist, 350);
    updateStatus();
  }
  function accountTime() {
    if (!session) return;
    const delta = Math.max(
      0,
      Math.floor(session.elapsed) - (session.accounted || 0),
    );
    data.daily[dayKey()] = (data.daily[dayKey()] || 0) + delta;
    session.accounted = Math.floor(session.elapsed);
  }
  function checkpoint() {
    accountTime();
    if (session && !session.finished) {
      data.draft = structuredClone(session);
      scheduleSave();
    }
  }
  async function lessons(lang, index) {
    if (WorkTimeApp.data.typingLessons[lang][index])
      return WorkTimeApp.data.typingLessons[lang][index];
    const id = lang + index;
    if (!loads.has(id))
      loads.set(
        id,
        WorkTimeApp.services.assets
          .script(WorkTimeApp.data.typingCatalog[lang][index].path)
          .catch((error) => {
            loads.delete(id);
            throw error;
          }),
      );
    await loads.get(id);
    return WorkTimeApp.data.typingLessons[lang][index];
  }
  function stopReplay() {
    if (replayState) replayState.playing = false;
    replayState = null;
  }
  function navigate(next) {
    if (next !== "courses" && next !== "statistics") return;
    ++loadToken;
    pause();
    session = null;
    result = null;
    stopReplay();
    restoreCourseFocus = next === "courses" && Boolean(courseFocus);
    page = next;
    render();
  }
  function render() {
    if (disposed) return;
    syncUsage();
    view.setPage(page);

    view.practice.reset();
    content.replaceChildren();
    content.dataset.view = replayState
      ? "replay"
      : result
        ? "result"
        : session
          ? "session"
          : page;
    panelObservers.forEach((observer) => observer.disconnect());
    panelObservers = [];
    textArea =
      textView =
      liveStats =
      keyboard =
      fingerView =
      progressView =
        null;
    if (replayState) renderReplay();
    else if (result) renderResult();
    else if (session) renderSession();
    else if (page === "courses") renderCourses();
    else renderStatistics();
    updateStatus();
  }
  function observeSize(element, update, dialog) {
    update();
    if (!window.ResizeObserver) return;
    const observer = new window.ResizeObserver(update);
    observer.observe(element);
    panelObservers.push(observer);
    dialog?.addEventListener(
      "close",
      () => {
        observer.disconnect();
        panelObservers = panelObservers.filter((item) => item !== observer);
      },
      { once: true },
    );
  }
  function panelChoices(parent, keys, selected, select, title, className = "") {
    const controls = node("nav", "typing-panel-choices " + className, parent);
    controls.setAttribute("aria-label", t(title));
    const actions = keys.map((key) => {
      const action = button(key, () => choose(key), controls);
      action.dataset.typingPanel = key;
      return action;
    });
    function choose(key) {
      actions.forEach((action, index) =>
        action.setAttribute("aria-pressed", String(keys[index] === key)),
      );
      select(key);
    }
    choose(selected);
    return controls;
  }
  function panelDialog(title, className = "") {
    const dialog = node("dialog", "typing-panel-dialog " + className, shell);
    dialog.setAttribute("aria-label", t(title));
    node("h3", "", dialog, t(title));
    dialog.onclose = () => dialog.remove();
    return dialog;
  }
  function metric(parent, name, value) {
    const item = node("div", "typing-metric", parent);
    node("span", "typing-muted", item, t(name));
    return node("strong", "", item, value);
  }
  function exerciseName(row) {
    return row.lessonId
      ? t("lesson", { n: Number(row.lessonId.slice(3)) })
      : row.articleTitle || t(row.mode);
  }
  function renderCourses() {
    const lang = language(),
      unlocked = data.unlocked[lang];
    const currentChapter = Math.floor((unlocked - 1) / 50);
    const draft = data.draft?.language === lang ? data.draft : null;
    const taskChapter = draft?.lessonId
      ? Math.floor((Number(draft.lessonId.slice(3)) - 1) / 50)
      : currentChapter;
    const hero = card(content, "typing-task");
    const intro = node("div", "", hero);
    node(
      "p",
      "typing-eyebrow",
      intro,
      draft ? t("resume") : t("currentLesson"),
    );
    node(
      "h3",
      "",
      intro,
      draft && !draft.lessonId
        ? exerciseName(draft)
        : t(rows()[taskChapter].key),
    );
    const primary = button(
      draft ? "resume" : "start",
      () => {
        courseFocus = "current";
        if (draft) resumeDraft();
        else openNumber(unlocked);
      },
      hero,
      true,
    );
    primary.dataset.courseFocus = "current";
    if (draft?.lessonId) primary.textContent += " · " + exerciseName(draft);
    if (!draft)
      primary.textContent = t(
        unlocked === 1 && !data.lessons["en-001"]
          ? "startLesson"
          : "continueLesson",
        { n: unlocked },
      );
    const dailyText = () =>
      t("daily") +
      " · " +
      duration(data.daily[dayKey()] || 0) +
      " / " +
      data.settings.dailyMinutes +
      ":00";
    const daily = button(
      "daily",
      () => {
        const dialog = panelDialog("daily", "typing-daily-editor");
        const minutes = node("input");
        minutes.type = "number";
        minutes.min = "1";
        minutes.max = "120";
        minutes.value = String(data.settings.dailyMinutes);
        label(t("daily"), minutes, dialog);
        minutes.onchange = () => {
          data.settings.dailyMinutes = Math.min(
            120,
            Math.max(1, Math.round(Number(minutes.value) || 10)),
          );
          minutes.value = String(data.settings.dailyMinutes);
          daily.textContent = dailyText();
          scheduleSave();
        };
        button("back", () => dialog.close(), dialog);
        dialog.showModal();
      },
      hero,
    );
    daily.classList.add("typing-goal");
    daily.textContent = dailyText();
    const layout = node("div", "typing-course-layout", content);
    const sidebar = node("aside", "typing-course-sidebar", layout);
    const picker = node("select", "typing-chapter-picker", sidebar);
    picker.setAttribute("aria-label", t("chapters"));
    const nav = node("nav", "typing-chapters", sidebar);
    nav.setAttribute("aria-label", t("chapters"));
    const selectChapter = (index) => {
      if (chapter === index) return;
      chapter = index;
      courseScrollTop = null;
      courseFocus = "";
      render();
      const picker = content.querySelector(".typing-chapter-picker");
      (picker.offsetWidth
        ? picker
        : content.querySelector('.typing-chapter[aria-current="true"]')
      ).focus();
    };
    picker.onchange = () => selectChapter(Number(picker.value));
    function passed(first, count) {
      let total = 0;
      for (let i = first; i < first + count; i++)
        if (data.lessons["en-" + String(i).padStart(3, "0")]?.stars) total++;
      return total;
    }
    rows().forEach((row, index) => {
      const title = t(row.key),
        num = String(index + 1).padStart(2, "0");
      const opt = node("option", "", picker, num + " · " + title);
      opt.value = String(index);
      opt.selected = index === chapter;
      const item = node("button", "typing-chapter", nav);
      item.type = "button";
      item.setAttribute("aria-current", String(index === chapter));
      const cardHeader = node("span", "typing-chapter-meta", item);
      node("span", "typing-chapter-number", cardHeader, num);
      if (index === currentChapter)
        node("small", "typing-current-mark", cardHeader, t("current"));
      node("span", "typing-chapter-title", item, title);
      item.onclick = () => selectChapter(index);
    });
    const row = rows()[chapter],
      list = card(layout, "typing-lessons-card");
    const head = node("header", "typing-course-head", list),
      titles = node("div", "", head);
    node("p", "typing-eyebrow", titles, t("chapter", { n: chapter + 1 }));
    node("h3", "", titles, t(row.key));
    node(
      "p",
      "typing-muted",
      titles,
      row.low +
        "–" +
        row.high +
        " " +
        unit() +
        " · " +
        t("accuracy") +
        " ≥ 95% · " +
        t("completed") +
        " " +
        passed(row.first, row.count) +
        "/" +
        row.count,
    );
    const available = row.first <= unlocked;
    if (!available)
      node("p", "typing-muted", list, t("unlockAfter", { n: chapter }));
    const lessonList = node("div", "typing-lesson-list", list),
      token = ++loadToken;
    lessonList.tabIndex = 0;
    lessonList.setAttribute("role", "region");
    lessonList.setAttribute("aria-label", t(row.key));
    lessonList.setAttribute("aria-busy", "true");
    node("p", "typing-muted", lessonList, t("loading"));
    lessons(lang, chapter)
      .then((items) => {
        if (token !== loadToken || disposed || !lessonList.isConnected) return;
        lessonList.replaceChildren();
        lessonList.removeAttribute("aria-busy");
        if (available) {
          const exam = button(
            "chapterExam",
            () => {
              courseFocus = "exam";
              startLesson(items.at(-1));
            },
            head,
          );
          exam.dataset.courseFocus = "exam";
        }
        let currentEntry;
        for (const lesson of items) {
          const stars = data.lessons[lesson.id]?.stars || 0;
          const locked = !E.canOpenLesson(lesson.number, unlocked, row);
          const entry = node("button", "typing-lesson", lessonList);
          entry.type = "button";
          entry.disabled = locked;
          entry.dataset.courseFocus = lesson.id;
          if (lesson.number === unlocked) currentEntry = entry;
          node(
            "span",
            "typing-row-num",
            entry,
            String(lesson.number).padStart(2, "0"),
          );
          node(
            "strong",
            "",
            entry,
            t(lesson.type === "words" ? "textDrill" : lesson.type),
          );
          node("span", "typing-muted", entry, lesson.goal + " " + unit());
          node(
            "span",
            stars ? "typing-stars" : "typing-row-state",
            entry,
            stars
              ? "★".repeat(stars)
              : t(
                  locked
                    ? "unavailable"
                    : lesson.number === unlocked
                      ? "current"
                      : "available",
                ),
          );
          entry.onclick = () => {
            courseFocus = lesson.id;
            startLesson(lesson);
          };
        }
        if (courseScrollTop !== null) lessonList.scrollTop = courseScrollTop;
        else if (currentEntry) lessonList.scrollTop = currentEntry.offsetTop;
        lessonList.onscroll = () => {
          if (lessonList.isConnected) courseScrollTop = lessonList.scrollTop;
        };
        if (restoreCourseFocus) {
          restoreCourseFocus = false;
          const target = content.querySelector(
            '[data-course-focus="' + courseFocus + '"]',
          );
          if (target?.parentElement === lessonList) {
            const start = target.offsetTop;
            const end = start + target.offsetHeight;
            if (start < lessonList.scrollTop) lessonList.scrollTop = start;
            else if (end > lessonList.scrollTop + lessonList.clientHeight)
              lessonList.scrollTop = end - lessonList.clientHeight;
          }
          target?.focus({ preventScroll: true });
        }
      })
      .catch(() => {
        if (token === loadToken) {
          lessonList.replaceChildren();
          lessonList.removeAttribute("aria-busy");
          button("loadFailed", render, lessonList);
        }
      });
  }
  async function openNumber(number) {
    const lang = language(),
      index = Math.floor((number - 1) / (lang === "en" ? 50 : 20)),
      token = ++loadToken;
    try {
      const items = await lessons(lang, index);
      if (!disposed && token === loadToken)
        startLesson(items.find((l) => l.number === number));
    } catch {
      if (token === loadToken && !disposed) notice(t("loadFailed"));
    }
  }
  function startLesson(lesson) {
    begin({
      text: lesson.text,
      language: lesson.language,
      goal: lesson.goal,
      mode: "lesson",
      lessonId: lesson.id,
      focus: lesson.focus,
    });
  }
  function begin(options, replace = false) {
    if (data.draft?.language === "en" && !replace) {
      if (options.lessonId && options.lessonId === data.draft.lessonId)
        return resumeDraft();
      const dialog = node("dialog", "typing-draft-choice", shell);
      dialog.setAttribute("aria-labelledby", "typingDraftTitle");
      node(
        "h3",
        "",
        dialog,
        t("resume") + " · " + exerciseName(data.draft),
      ).id = "typingDraftTitle";
      node("p", "typing-muted", dialog, t("replaceDraft"));
      const actions = node("div", "typing-actions", dialog);
      button(
        "resume",
        () => {
          dialog.close();
          resumeDraft();
        },
        actions,
        true,
      );
      button(
        "replace",
        () => {
          dialog.close();
          begin(options, true);
        },
        actions,
      );
      button("back", () => dialog.close(), actions);
      dialog.onclose = () => dialog.remove();
      dialog.showModal();
      return;
    }
    if (options.lessonId && courseFocus !== "current") {
      const n = Number(options.lessonId.slice(3));
      const lessonChapter = Math.floor((n - 1) / 50);
      if (chapter !== lessonChapter) courseScrollTop = null;
      chapter = lessonChapter;
      if (courseFocus !== "exam") courseFocus = options.lessonId;
    }
    ++loadToken;
    pause();
    stopReplay();
    result = null;
    session = E.create(options);
    Object.assign(session, options);
    paused = false;
    composing = false;
    stamp = performance.now();
    data.draft = structuredClone(session);
    scheduleSave();
    render();
    requestAnimationFrame(() => {
      if (shell.dataset.state === "open")
        textArea?.focus({ preventScroll: true });
    });
  }
  function resumeDraft() {
    if (!data.draft || data.draft.language !== "en") return;
    session = structuredClone(data.draft);
    // Old placement drafts remain readable as ordinary practice; no jump is awarded.
    if (session.mode === "placement") {
      session.mode = "custom";
      delete session.placementChapter;
    }
    data.settings.language = session.language;
    session.finished = false;
    result = null;
    unpause();
    render();
    textArea?.focus();
  }
  function options(parent) {
    const controls = node("div", "typing-options", parent);
    for (const key of session?.language === "zh"
      ? ["sound"]
      : ["keyboard", "fingers", "sound"]) {
      const field = node("label", "typing-check", controls),
        input = node("input", "", field);
      input.type = "checkbox";
      input.checked = data.settings[key];
      node("span", "", field, t(key));
      input.onchange = () => {
        data.settings[key] = input.checked;
        scheduleSave();
        updateLive();
      };
    }
  }
  function renderSession() {
    const bar = node("div", "typing-session-header", content);
    node("h3", "", bar, exerciseName(session));
    const controls = node("div", "typing-actions", bar);
    button(
      paused ? "continue" : "pause",
      () => {
        if (paused) unpause();
        else pause();
        render();
        if (!paused) textArea?.focus();
      },
      controls,
    );
    button(
      "back",
      () => {
        navigate(page);
        notice(t("replaceDraft"));
      },
      controls,
    );
    const layout = node("div", "typing-session-body", content);
    const writingCard = card(layout, "typing-writing");
    const rail = node("aside", "typing-session-rail", layout);
    rail.setAttribute("aria-label", t("statistics"));
    liveStats = node("div", "typing-session-stats", rail);
    const settings = button(
      "trainingSettings",
      () => {
        if (!paused) {
          pause();
          textArea.disabled = true;
          controls.querySelector("button").textContent = t("continue");
        }
        const dialog = panelDialog("trainingSettings");
        options(dialog);
        button("back", () => dialog.close(), dialog);
        dialog.showModal();
      },
      controls,
    );
    writingCard.dataset.language = session.language;
    const writingArea = node("div", "typing-writing-area", writingCard);
    const guidance = node("aside", "typing-guidance", writingCard);
    node(
      "p",
      "typing-muted",
      writingArea,
      t(session.language === "zh" ? "hintZh" : "hintEn"),
    );
    if (session.focus)
      node("p", "typing-muted", writingArea, t("focusKeys") + " · ≥ 95%");
    if (session.mode === "race") {
      progressView = node("div", "typing-race", writingArea);
      for (const name of ["you", "opponent"]) {
        const row = node("label", "", progressView);
        node("span", "", row, t(name));
        const progress = node("progress", "", row);
        progress.max = 1;
      }
    }
    if (session.mode === "words")
      node("p", "typing-muted", writingArea, t("wordsInfo"));
    textView = node(
      "div",
      "typing-text" + (session.mode === "words" ? " typing-word-cloud" : ""),
      writingArea,
    );
    textView.setAttribute("aria-label", t("input"));
    node("div", "typing-text-page typing-muted", writingArea);
    if (
      session.language === "en" &&
      session.mode === "lesson" &&
      Number(session.lessonId?.slice(3)) <= 250
    )
      textView.classList.add("typing-character-cards");
    textArea = node("textarea", "typing-input", writingArea);
    textArea.id = "typingInput";
    textArea.setAttribute("aria-label", t("input"));
    textArea.spellcheck = false;
    textArea.autocomplete = "off";
    textArea.setAttribute("autocapitalize", "off");
    textArea.setAttribute("autocorrect", "off");
    textArea.setAttribute("data-typing-input", "");
    textArea.value = session.input;
    textArea.disabled = paused;
    const focusInput = () => {
      if (paused) return;
      textArea.focus({ preventScroll: true });
      textArea.setSelectionRange(textArea.value.length, textArea.value.length);
    };
    writingCard.onclick = (event) => {
      if (!event.target.closest("button,input,select,textarea")) focusInput();
    };
    textArea.onpaste = textArea.ondrop = (event) => {
      event.preventDefault();
      notice(t("paste"));
    };
    textArea.onbeforeinput = (event) => {
      if (
        event.inputType === "insertFromPaste" ||
        event.inputType === "insertFromDrop"
      ) {
        event.preventDefault();
        notice(t("paste"));
      }
    };
    textArea.onkeydown = (event) => {
      if (event.repeat && !event.isComposing) event.preventDefault();
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        pause();
        render();
      }
    };
    textArea.addEventListener("compositionstart", () => {
      if (!paused) {
        tickTime();
        composing = true;
        if (!session.started) {
          session.started = true;
          stamp = performance.now();
        }
        syncUsage();
      }
    });
    textArea.addEventListener("compositionend", () => {
      composing = false;
      writingArea.querySelector(".typing-composition")?.remove();
      if (!session || !textArea) return;
      if (paused) {
        textArea.value = session.input;
        return;
      }
      acceptInput();
    });
    textArea.addEventListener("compositionupdate", (event) => {
      let preview = writingArea.querySelector(".typing-composition");
      if (!preview) preview = node("span", "typing-composition", writingArea);
      preview.textContent = event.data;
      positionInput();
    });
    textArea.oninput = (event) => {
      if (!composing && !event.isComposing) acceptInput();
    };
    const inputElement = textArea;
    textArea.onblur = (event) => {
      if (event.relatedTarget === settings) {
        pause();
        inputElement.disabled = true;
        controls.querySelector("button").textContent = t("continue");
        return;
      }
      setTimeout(() => {
        if (
          !disposed &&
          textArea === inputElement &&
          session &&
          !session.finished &&
          !paused
        ) {
          pause();
          render();
        }
      }, 0);
    };
    if (paused) {
      const cover = node("div", "typing-pause", writingArea);
      node("p", "", cover, t("paused"));
      button(
        "continue",
        () => {
          unpause();
          render();
          textArea?.focus();
        },
        cover,
        true,
      );
    }
    keyboard = node("div", "typing-keyboard", guidance);
    fingerView = node("div", "typing-finger-guide", guidance);
    observeSize(textView, updateLive);
  }
  function positionInput() {
    if (!textArea || !textView) return;
    const cursor = textView.querySelector(".is-cursor");
    const area = textArea.parentElement.getBoundingClientRect();
    const rect = (cursor || textView).getBoundingClientRect();
    const top = Math.max(0, Math.min(area.height - 24, rect.top - area.top));
    const left = Math.max(0, Math.min(area.width - 24, rect.left - area.left));
    textArea.style.top = top + "px";
    textArea.style.left = left + "px";
    const preview = textArea.parentElement.querySelector(".typing-composition");
    if (preview) {
      preview.style.top = top + 28 + "px";
      preview.style.left = left + "px";
    }
  }
  function tickTime() {
    const now = performance.now();
    if (
      session &&
      session.started &&
      !session.finished &&
      !paused &&
      !document.hidden
    ) {
      session.elapsed += Math.max(0, now - stamp);
      if (session.limit)
        session.elapsed = Math.min(session.elapsed, session.limit);
    }
    stamp = now;
  }
  function syncUsage() {
    WorkTimeApp.services.usageStats?.setTool(
      "typing",
      Boolean(
        !disposed &&
        shell.dataset.state === "open" &&
        session?.started &&
        !paused &&
        !session.finished,
      ),
    );
  }
  function pause() {
    tickTime();
    if (session && !session.finished) {
      paused = true;
      composing = false;
      checkpoint();
      void persist();
    }
    syncUsage();
  }
  function unpause() {
    paused = false;
    stamp = performance.now();
    syncUsage();
  }
  function acceptInput() {
    if (!session || paused || session.finished || !textArea) return;
    tickTime();
    if (session.limit && session.started && session.elapsed >= session.limit) {
      finish();
      return;
    }
    const value = textArea.value.replace(/\r\n/g, "\n").normalize("NFC");
    if (value === session.input) return;
    E.input(session, value);
    syncUsage();
    if (textArea.value !== session.input) textArea.value = session.input;
    if (data.settings.sound) sound();
    checkpoint();
    if (E.complete(session)) finish();
    else updateLive();
  }
  let audio = null;
  function sound() {
    try {
      audio ||= new AudioContext();
      void audio.resume();
      const oscillator = audio.createOscillator(),
        gain = audio.createGain();
      oscillator.frequency.value = 480;
      gain.gain.setValueAtTime(0.025, audio.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.035);
      oscillator.connect(gain);
      gain.connect(audio.destination);
      oscillator.start();
      oscillator.stop(audio.currentTime + 0.04);
    } catch {}
  }
  const textLayouts = new WeakMap();
  let textMeasure;
  function paintText(target, typed, host) {
    if (!host) return;
    const width = host.clientWidth || 640;
    const height = host.clientHeight || 140;
    const style = window.getComputedStyle?.(host);
    const font = style
      ? style.fontSize + " " + style.fontFamily
      : "20px monospace";
    const letterSpacing = parseFloat(style?.letterSpacing) || 0;
    const lineHeight = parseFloat(style?.lineHeight) || 32;
    const cards = host.classList.contains("typing-character-cards");
    const layout = [
      width,
      height,
      font,
      letterSpacing,
      lineHeight,
      document.fonts?.status,
    ].join("|");
    let cache = textLayouts.get(host);
    if (cache?.target !== target || cache.layout !== layout) {
      const chars = E.characters(target);
      if (!textMeasure && document.createElement)
        textMeasure = document.createElement("canvas").getContext("2d");
      if (textMeasure) textMeasure.font = font;
      const widths = new Map();
      const measure = (char) => {
        if (!widths.has(char)) {
          const displayed = char === "\n" ? "↵" : char;
          widths.set(
            char,
            (textMeasure?.measureText(displayed).width ?? 12) + letterSpacing,
          );
        }
        return widths.get(char);
      };
      const starts = cards
        ? Array.from(
            {
              length: Math.max(
                1,
                Math.ceil(chars.length / Math.max(1, Math.floor(width / 58))),
              ),
            },
            (_, index) => index * Math.max(1, Math.floor(width / 58)),
          )
        : E.textLines(chars, Math.max(12, width - 2), measure);
      cache = { target, layout, chars, starts };
      textLayouts.set(host, cache);
    }
    if (cache.typed === typed) return;
    cache.typed = typed;
    const input = E.characters(typed);
    const { page, total, lines } = E.textPage(
      cache.starts,
      cache.chars.length,
      input.length,
      cards ? 1 : Math.max(1, Math.floor(height / lineHeight)),
    );
    view.practice.text(host, { chars: cache.chars, input, lines, cards });
    const indicator = host.parentElement.querySelector(".typing-text-page");
    if (indicator)
      indicator.textContent =
        total > 1 ? t("pageCount", { current: page, total }) : "";
  }
  function updateLive() {
    if (!session || session.finished || !liveStats) return;
    const m = E.metrics(session);
    const measures = [
      {
        label: t("speed"),
        value: m.speed.toFixed(1) + " " + unit(session.language),
      },
      { label: t("accuracy"), value: m.accuracy.toFixed(1) + "%" },
      {
        label: t("time"),
        value: duration(
          session.limit
            ? Math.max(0, session.limit - session.elapsed)
            : session.elapsed,
        ),
      },
      { label: t("goal"), value: session.goal + " " + unit(session.language) },
    ];
    if (session.mode === "words")
      measures.push({ label: t("points"), value: String(wordPoints(session)) });
    view.practice.metrics(liveStats, measures);
    paintText(session.text, session.input, textView);
    positionInput();
    if (progressView) {
      const bars = progressView.querySelectorAll("progress");
      bars[0].value = Math.min(
        1,
        m.units / Math.max(1, E.count(session.text, session.language)),
      );
      bars[1].value = Math.min(1, session.elapsed / session.limit);
    }
    const hint = E.keyHint(
      E.characters(session.text)[E.characters(session.input).length],
    );
    keyboard.hidden = session.language !== "en" || !data.settings.keyboard;
    fingerView.hidden = session.language !== "en" || !data.settings.fingers;
    keyboard.parentElement.hidden = keyboard.hidden && fingerView.hidden;
    if (!keyboard.hidden) renderKeyboard(keyboard, hint);
    if (!fingerView.hidden) renderFingers(hint);
  }
  function renderKeyboard(parent, hint, heat) {
    view.practice.keyboard(parent, E.rows, hint, heat);
  }
  function renderFingers(hint) {
    if (!fingerView.childElementCount) {
      const ns = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(ns, "svg");
      svg.setAttribute("viewBox", "0 0 800 360");
      svg.setAttribute("aria-hidden", "true");
      svg.classList.add("typing-hand-diagram");
      fingerView.append(svg);
      const outlines = [
        "M132 356 C127 314 130 278 141 242 L156 164 Q161 146 174 151 Q186 155 183 173 L175 213 L199 112 Q204 93 218 98 Q231 102 227 121 L210 201 L240 88 Q245 69 260 74 Q274 79 269 98 L245 198 L280 108 Q287 91 300 98 Q313 106 306 124 L274 228 Q269 245 283 247 L316 211 Q330 198 343 211 Q353 222 341 237 L303 294 Q292 313 292 356",
        "M668 356 C673 314 670 278 659 242 L644 164 Q639 146 626 151 Q614 155 617 173 L625 213 L601 112 Q596 93 582 98 Q569 102 573 121 L590 201 L560 88 Q555 69 540 74 Q526 79 531 98 L555 198 L520 108 Q513 91 500 98 Q487 106 494 124 L526 228 Q531 245 517 247 L484 211 Q470 198 457 211 Q447 222 459 237 L497 294 Q508 313 508 356",
      ];
      for (const d of outlines) {
        const path = document.createElementNS(ns, "path");
        path.setAttribute("d", d);
        path.classList.add("typing-hand-outline");
        svg.append(path);
      }
      const traces = [
        "M151 270 Q154 211 169 164",
        "M183 264 Q199 173 213 110",
        "M211 265 Q236 158 254 87",
        "M240 275 Q271 173 292 111",
        "M278 303 Q307 254 330 222",
        "M522 303 Q493 254 470 222",
        "M560 275 Q529 173 508 111",
        "M589 265 Q564 158 546 87",
        "M617 264 Q601 173 587 110",
        "M649 270 Q646 211 631 164",
      ];
      traces.forEach((d, i) => {
        const path = document.createElementNS(ns, "path");
        path.setAttribute("d", d);
        path.dataset.finger = String(i);
        path.dataset.outline = d;
        path.classList.add("typing-hand-finger");
        svg.append(path);
      });
      node("p", "typing-muted", fingerView);
    }
    for (const finger of fingerView.querySelectorAll("[data-finger]")) {
      const index = Number(finger.dataset.finger);
      let trace = finger.dataset.outline;
      finger.classList.toggle(
        "is-next",
        hint?.finger === index ||
          (hint?.shift && index === (hint.shiftHand === "left" ? 0 : 9)),
      );
      if (finger.classList.contains("is-next") && !keyboard.hidden) {
        const targetKey =
          index === hint?.finger ? hint.key : "shift-" + hint.shiftHand;
        const cap = Array.from(keyboard.querySelectorAll(".typing-key")).find(
          (key) => key.dataset.key === targetKey,
        );
        if (cap) {
          const svg = finger.ownerSVGElement;
          const matrix = svg.getScreenCTM();
          if (matrix) {
            const keyBounds = cap.getBoundingClientRect();
            const point = svg.createSVGPoint();
            point.x = keyBounds.left + keyBounds.width / 2;
            point.y = keyBounds.top + keyBounds.height / 2;
            const { x, y } = point.matrixTransform(matrix.inverse());
            const baseX = [151, 183, 211, 240, 278, 522, 560, 589, 617, 649][
              index
            ];
            trace = `M${baseX} 290 Q${baseX} ${y + 80} ${x} ${y}`;
          }
        }
      }
      if (finger.getAttribute("d") !== trace) finger.setAttribute("d", trace);
    }
    fingerView.querySelector("p").textContent = hint
      ? `${t("finger" + hint.finger)}${hint.shift ? " · " + t("shift" + hint.shiftHand) : ""}`
      : t("fingerGuide");
  }
  function wordPoints(row) {
    const parts = row.text.split(" ");
    let cursor = 0,
      points = 0;
    for (const part of parts) {
      if (
        row.input.slice(cursor, cursor + part.length) !== part ||
        row.input.length < cursor + part.length
      )
        break;
      points++;
      cursor += part.length + 1;
    }
    return points;
  }
  function displayKey(key) {
    return key === " " ? "␣" : key === "\n" ? "↵" : key;
  }
  function finish() {
    if (!session || session.finished) return;
    tickTime();
    session.elapsed = Math.floor(session.elapsed);
    session.finished = true;
    paused = true;
    syncUsage();
    const m = E.metrics(session),
      stars = E.stars(m.speed, m.accuracy, session.goal, m.focusAccuracy);
    const attempt = {
      ...structuredClone(session),
      ...m,
      id: crypto.randomUUID(),
      date: dayKey(),
      stars,
      points: session.mode === "words" ? wordPoints(session) : m.speed,
    };
    delete attempt.input;
    delete attempt.correct;
    delete attempt.attempts;
    delete attempt.started;
    delete attempt.finished;
    data.attempts.push(attempt);
    data.attempts = data.attempts.slice(-10000);
    data.attempts.slice(0, -200).forEach((row) => {
      delete row.events;
      delete row.text;
    });
    accountTime();
    for (const [key, n] of Object.entries(session.errors))
      data.weak[session.language][key] =
        (data.weak[session.language][key] || 0) + n;
    if (session.mode === "lesson") {
      const old = data.lessons[session.lessonId] || {
        stars: 0,
        speed: 0,
        accuracy: 0,
      };
      data.lessons[session.lessonId] = {
        stars: Math.max(old.stars, stars),
        speed: Math.max(old.speed, m.speed),
        accuracy: Math.max(old.accuracy, m.accuracy),
      };
      if (stars)
        data.unlocked[session.language] = Math.max(
          data.unlocked[session.language],
          Math.min(
            session.language === "en" ? 600 : 100,
            Number(session.lessonId.slice(3)) + 1,
          ),
        );
    }
    if (["words", "race"].includes(session.mode)) {
      const key = `${session.language}-${session.mode}-${session.difficulty}`;
      data.best[key] = Math.max(data.best[key] || 0, attempt.points);
    }
    data.draft = null;
    result = attempt;
    session = null;
    void persist();
    render();
  }
  function renderResult() {
    const panel = card(content, "typing-result");
    node("p", "typing-eyebrow", panel, exerciseName(result));
    const game = ["words", "race"].includes(result.mode);
    const headline =
      result.mode === "words"
        ? t("points") + " · " + result.points
        : result.mode === "race"
          ? t(
              result.speed >= result.goal && result.progress >= 1
                ? "raceWon"
                : "raceLost",
            )
          : t(result.stars ? "passed" : "notPassed");
    node("h3", "", panel, headline);
    if (!game && result.stars)
      node("p", "typing-result-stars", panel, "★".repeat(result.stars));
    if (!game && !result.stars) {
      const gaps = [];
      if (result.speed < result.goal) gaps.push(t("speed"));
      if (result.accuracy < 95) gaps.push(t("accuracy"));
      if (result.focusAccuracy < 95) gaps.push(t("focusKeys"));
      node(
        "p",
        "typing-muted",
        panel,
        t("belowGoal") + " · " + gaps.join(" / "),
      );
    }
    const metrics = node("div", "typing-session-stats", panel);
    metric(
      metrics,
      "speed",
      `${result.speed.toFixed(1)} / ${result.goal} ${unit(result.language)}`,
    );
    metric(metrics, "accuracy", `${result.accuracy.toFixed(1)}% / 95%`);
    metric(metrics, "time", duration(result.elapsed));
    if (result.focus) {
      const missed = [...result.focus].filter((key) => result.errors[key]);
      node(
        "p",
        "typing-muted",
        panel,
        t("focusKeys") + " · " + result.focusAccuracy.toFixed(1) + "% / 95%",
      );
      if (missed.length)
        button(
          "wrongChars",
          () => {
            const details = panelDialog("wrongChars");
            const list = node("div", "typing-data-list", details);
            const back = button("back", () => details.close(), details);
            details.showModal();
            paginate(missed, details, list, 38, (key) => {
              node(
                "p",
                "typing-data-row",
                list,
                displayKey(key) + " ×" + result.errors[key],
              );
            });
            details.append(back);
          },
          panel,
        );
    }
    const actions = node("div", "typing-actions", panel);
    button(
      "retry",
      () =>
        begin({
          text: result.text,
          language: result.language,
          goal: result.goal,
          mode: result.mode,
          limit: result.limit,
          lessonId: result.lessonId,
          difficulty: result.difficulty,
          focus: result.focus,
          articleTitle: result.articleTitle,
        }),
      actions,
      !result.stars || result.mode !== "lesson",
    );
    const n = Number(result.lessonId?.slice(3));
    const final = result.mode === "lesson" && result.stars && n === 600;
    if (result.mode === "lesson" && result.stars && !final) {
      const next = button(
        n % 50 === 0 ? "nextChapter" : "next",
        () => {
          courseFocus = "";
          openNumber(n + 1);
        },
        actions,
        true,
      );
      actions.prepend(next);
    }
    button("replay", () => openReplay(result), actions);
    const destination = result.mode === "lesson" ? "courses" : page;
    const back = button(
      destination,
      () => navigate(destination),
      actions,
      Boolean(final),
    );
    if (final) actions.prepend(back);
  }
  function paginate(
    items,
    parent,
    list,
    rowHeight,
    draw,
    { offset = 0, remember = () => {} } = {},
  ) {
    parent.classList.add("typing-paged-panel");
    let current = 0,
      total = 1,
      pageSize = 0;
    const controls = node("div", "typing-pagination", parent);
    const previous = button("previousPage", () => show(current - 1), controls);
    const count = node("span", "typing-muted", controls);
    count.setAttribute("role", "status");
    const next = button("nextPage", () => show(current + 1), controls);
    function show(index) {
      current = Math.min(total - 1, Math.max(0, index));
      remember(current * pageSize);
      list.replaceChildren();
      for (const item of items.slice(
        current * pageSize,
        (current + 1) * pageSize,
      ))
        draw(item);
      if (!items.length) node("p", "typing-muted", list, t("empty"));
      previous.disabled = current === 0;
      next.disabled = current >= total - 1;
      count.textContent = t("pageCount", { current: current + 1, total });
      controls.style.visibility = total === 1 ? "hidden" : "";
    }
    observeSize(
      list,
      () => {
        if (!list.clientHeight && pageSize) return;
        const size = Math.max(
          1,
          Math.min(12, Math.floor((list.clientHeight || 240) / rowHeight)),
        );
        if (size === pageSize) return;
        const anchor = pageSize ? current * pageSize : offset;
        pageSize = size;
        total = Math.max(1, Math.ceil(items.length / pageSize));
        show(Math.floor(anchor / pageSize));
      },
      parent.classList.contains("typing-panel-dialog") ? parent : null,
    );
  }
  function weakKeys() {
    return Object.entries(data.weak[language()])
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([key]) => key);
  }
  function startWeak() {
    const keys = weakKeys();
    if (!keys.length) return;
    const text = Array.from({ length: 10 }, (_, i) =>
      keys
        .slice(i % keys.length)
        .concat(keys.slice(0, i % keys.length))
        .join(" "),
    ).join(" ");
    begin({ text, language: language(), goal: 20, mode: "weak" });
  }
  function chart(parent, attempts) {
    const panel = card(parent, "typing-trend-card");
    node("h3", "", panel, t("trend"));
    const recent = attempts.slice(-30);
    if (!recent.length) {
      node("p", "typing-muted typing-empty", panel, t("empty"));
      return;
    }
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.classList.add("typing-chart");
    svg.setAttribute("viewBox", "0 0 600 180");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", t("trend"));
    const maxSpeed = Math.max(60, ...recent.map((a) => a.speed));
    for (const [key, max, cls] of [
      ["speed", maxSpeed, "typing-speed-line"],
      ["accuracy", 100, "typing-accuracy-line"],
    ]) {
      const line = document.createElementNS(svg.namespaceURI, "polyline");
      line.setAttribute(
        "points",
        recent
          .map(
            (r, i) =>
              `${20 + (i / Math.max(1, recent.length - 1)) * 560},${160 - (r[key] / max) * 140}`,
          )
          .join(" "),
      );
      line.setAttribute("class", cls);
      svg.append(line);
    }
    panel.append(svg);
    node(
      "p",
      "typing-chart-legend",
      panel,
      `${t("speed")} 0–${Math.ceil(maxSpeed)} ${unit()} · ${t("accuracy")} 0–100%`,
    );
    button(
      "trendDetails",
      () => {
        const details = panelDialog("trendDetails");
        const list = node("div", "typing-data-list", details);
        const back = button("back", () => details.close(), details);
        details.showModal();
        paginate(recent.slice().reverse(), details, list, 38, (attempt) => {
          node(
            "p",
            "typing-data-row",
            list,
            `${attempt.date} · ${attempt.speed.toFixed(1)} ${unit()} · ${attempt.accuracy.toFixed(1)}%`,
          );
        });
        details.append(back);
      },
      panel,
    );
  }
  function renderStatistics() {
    const choices = node("div", "", content);
    const slot = node("div", "typing-panel-slot", content);
    const panels = {};
    const overview = (panels.overview = card(
      slot,
      "typing-statistics-overview",
    ));
    node("h3", "", overview, t("overview"));
    const totalsData = totals(),
      summary = node(
        "div",
        "typing-session-stats typing-statistics-summary",
        overview,
      );
    metric(summary, "completed", String(totalsData.passed));
    metric(summary, "stars", String(totalsData.stars));
    metric(summary, "streak", t("days", { n: totalsData.streak }));
    metric(
      summary,
      "time",
      duration(Object.values(data.daily).reduce((a, b) => a + b, 0)),
    );
    const badges = node("div", "typing-badges", overview);
    for (const [key, earned] of [
      ["badge1", data.attempts.length > 0],
      ["badge10", totalsData.passed >= 10],
      ["badge100", totalsData.passed >= 100],
      ["badge7", totalsData.longest >= 7],
    ])
      node(
        "span",
        "typing-badge" + (earned ? " is-earned" : ""),
        badges,
        `${earned ? "✦" : "◇"} ${t(key)}`,
      );
    const attempts = data.attempts.filter((a) => a.language === language());
    const trend = (panels.trendPanel = node("div", "typing-trend-panel", slot));
    chart(trend, attempts);
    const activity = (panels.activityPanel = card(
      slot,
      "typing-activity-panel",
    ));
    const daily = node("section", "typing-activity-card", activity);
    node("h3", "", daily, t("time"));
    const calendar = node("div", "typing-activity", daily);
    for (let i = 27; i >= 0; i--) {
      const date = new Date();
      date.setDate(date.getDate() - i);
      const key = dayKey(date),
        ms = data.daily[key] || 0;
      const square = node("span", "", calendar, String(date.getDate()));
      square.dataset.hintText = `${key} · ${duration(ms)}`;
      if (ms > 0) square.className = "is-active";
    }
    const weak = (panels.heatmapPanel = card(slot, "typing-weak-card"));
    node("h3", "", weak, t(language() === "en" ? "heatmap" : "wrongChars"));
    if (language() === "en")
      renderKeyboard(node("div", "typing-keyboard", weak), null, data.weak.en);
    else {
      const chars = Object.entries(data.weak.zh)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 30);
      for (const [key, n] of chars)
        node("span", "typing-error-chip", weak, `${key} · ${n}`);
      if (!chars.length) node("p", "typing-muted", weak, t("empty"));
    }
    if (weakKeys().length) button("weak", startWeak, weak);
    const history = (panels.historyPanel = card(slot, "typing-history-card"));
    node("h3", "", history, t("history"));
    const list = node("div", "typing-history", history);
    const recent = attempts.slice().reverse();
    paginate(
      recent,
      history,
      list,
      66,
      (row) => {
        const line = node("div", "typing-history-row", list);
        node("span", "typing-muted", line, row.date);
        node(
          "strong",
          "",
          line,
          row.lessonId
            ? t("lesson", { n: Number(row.lessonId.slice(3)) })
            : t(
                row.mode === "test"
                  ? "test"
                  : row.mode === "placement"
                    ? "placement"
                    : row.mode === "custom"
                      ? "custom"
                      : row.mode === "weak"
                        ? "weak"
                        : row.mode,
              ),
        );
        node(
          "span",
          "",
          line,
          `${row.speed.toFixed(1)} ${unit()} · ${row.accuracy.toFixed(1)}% · ${duration(row.elapsed)}`,
        );
        if (row.events) button("replay", () => openReplay(row), line);
      },
      {
        offset: historyPage,
        remember: (value) => {
          historyPage = value;
        },
      },
    );
    panelChoices(
      choices,
      Object.keys(panels),
      statisticsPanel,
      (key) => {
        statisticsPanel = key;
        for (const [name, panel] of Object.entries(panels))
          panel.hidden = key !== name;
      },
      "statistics",
    );
    activity.append(badges);
  }
  function openReplay(attempt) {
    pause();
    session = null;
    replayState = { attempt, time: 0, speed: 1, playing: false };
    render();
  }
  function renderReplay() {
    const panel = card(content, "typing-replay");
    node("p", "typing-eyebrow", panel, t("replay"));
    node("h3", "", panel, exerciseName(replayState.attempt));
    textView = node("div", "typing-text", panel);
    node("div", "typing-text-page typing-muted", panel);
    const controls = node("div", "typing-actions", panel);
    const play = button(
      "continue",
      () => {
        replayState.playing = !replayState.playing;
        if (replayState.time >= replayState.attempt.elapsed)
          replayState.time = 0;
        play.textContent = t(replayState.playing ? "pause" : "continue");
        stamp = performance.now();
      },
      controls,
    );
    play.id = "typingReplayPlay";
    const speed = node("select", "typing-select", controls);
    speed.setAttribute("aria-label", t("speed"));
    for (const value of [1, 2, 4]) {
      const option = node("option", "", speed, value + "×");
      option.value = String(value);
    }
    speed.onchange = () => {
      replayState.speed = Number(speed.value);
    };
    const slider = node("input", "typing-replay-slider", panel);
    slider.type = "range";
    slider.min = "0";
    slider.max = String(Math.max(1, replayState.attempt.elapsed));
    slider.step = "1";
    slider.value = "0";
    slider.setAttribute("aria-label", t("timeline"));
    slider.oninput = () => {
      replayState.time = Number(slider.value);
      updateReplay();
    };
    button(
      "back",
      () => {
        stopReplay();
        render();
      },
      controls,
    );
    observeSize(textView, updateReplay);
  }
  function updateReplay() {
    if (!replayState) return;
    const { attempt, time } = replayState;
    paintText(attempt.text, E.replay(attempt.events, time), textView);
    const slider = content.querySelector(".typing-replay-slider");
    if (slider) slider.value = String(time);
    if (time >= attempt.elapsed) {
      replayState.playing = false;
      const play = document.getElementById("typingReplayPlay");
      if (play) play.textContent = t("continue");
    }
  }
  function tick() {
    if (disposed || shell.dataset.state !== "open") return;
    const now = performance.now(),
      delta = Math.max(0, now - stamp);
    if (replayState?.playing && !document.hidden) {
      replayState.time = Math.min(
        replayState.attempt.elapsed,
        replayState.time + delta * replayState.speed,
      );
      updateReplay();
    }
    tickTime();
    if (session?.started && !paused && !session.finished) {
      if (E.complete(session)) finish();
      else if (!composing) updateLive();
    }
    frame = setTimeout(tick, 100);
  }
  events.listen(document, "visibilitychange", () => {
    if (document.hidden) {
      pause();
      if (replayState) replayState.playing = false;
      if (session) render();
    }
    stamp = performance.now();
  });
  events.listen(window, "pagehide", () => {
    pause();
  });
  events.listen(window, "resize", () => {
    if (session && shell.dataset.state === "open") updateLive();
  });
  events.listen(window, "beforeunload", (event) => {
    if (saveIssue || writing || saveTimer) {
      event.preventDefault();
      event.returnValue = "";
    }
  });
  events.listen(document, "worktime:languagechange", () => {
    pause();
    render();
  });
  const unsubscribe = store.subscribe((changes, reset) => {
    if (!reset || disposed) return;
    ++loadToken;
    ++saveGeneration;
    clearTimeout(saveTimer);
    saveTimer = null;
    session = null;
    result = null;
    stopReplay();
    data = store.read();
    chapter = Math.floor((data.unlocked.en - 1) / 50);
    courseScrollTop = null;
    courseFocus = "";
    historyPage = 0;
    data.settings.language = "en";
    saveIssue = false;
    render();
  });
  function refresh() {}
  async function open() {
    const dateInfo = WorkTimeApp.ui.dateInfo;
    if (
      disposed ||
      !dateInfo.isDevelopmentEnabled() ||
      (expansion.isOpen && shell.dataset.state !== "closing")
    )
      return;
    if (!dateInfo.isActive("tools")) dateInfo.showToolsPanel();
    const revision = ++openRevision;
    const current = () =>
      !disposed && revision === openRevision && dateInfo.isDevelopmentEnabled();
    const enter = () => {
      if (!current()) return;
      return expansion
        .open(() => render)
        .catch(() => {
          if (!current()) return;
          const entry = document.getElementById("typingOpen");
          const status = entry?.querySelector('[role="status"]');
          if (entry) entry.dataset.hintText = t("loadFailed");
          if (status) status.textContent = t("loadFailed");
        });
    };
    const navigation = WorkTimeApp.ui.workspaceSettingsNavigation;
    if (navigation) await navigation.requestSettingsLeave(enter);
    else await enter();
  }
  function close() {
    ++openRevision;
    return expansion.close();
  }
  return {
    hasDraft: () => !!(saveIssue || writing || saveTimer),
    open,
    refresh,
    close,
    dispose() {
      if (disposed) return;
      pause();
      disposed = true;
      clearTimeout(frame);
      clearTimeout(saveTimer);
      panelObservers.forEach((observer) => observer.disconnect());
      events.dispose();
      unsubscribe();
      expansion.dispose();
      view.dispose();
      shell.remove();
      void audio?.close();
    },
  };
})();
