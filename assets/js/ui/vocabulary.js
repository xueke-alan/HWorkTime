"use strict";
WorkTimeApp.ui.createVocabularyWorkspace = () => {
  const S = WorkTimeApp.services.vocabularyStorage;
  const E = WorkTimeApp.services.vocabularyEngine;
  const localDictionary = WorkTimeApp.services.vocabularyLocalDictionary;
  const catalog = WorkTimeApp.data.vocabularyCatalog;
  const entries = catalog.entries;
  const { byId: lookup, byBook } = E.indexCatalog(catalog);
  let data = S.read(),
    panel,
    session = null,
    current = null,
    busy = false,
    failed = null;
  let query = "",
    booksQuery = "",
    wordReturn = "book",
    disposed = false,
    draftTimer,
    inputDraft = null,
    renderCount = 0,
    viewedBook = null,
    viewedEntry = null,
    bookScroll = 0,
    revealAnimation = null,
    previousReview = null,
    correction = null,
    advanceTimer,
    advancePending = false,
    savedScroll = 0;
  let pageView = null,
    studyHosts = null,
    saveStatus = null,
    saveRetry = null;
  let localSelection, selectedDetailTab;
  let bindingDictionary = false;
  let localDictionaryLoaded = false;
  const unavailableAudio = new Set();
  const unavailableMeaning = new Set();
  const answerEffects = new Set();
  function stopAnswerEffects() {
    for (const effect of answerEffects) effect.cancel();
    answerEffects.clear();
  }
  function playAnswer(surface, effects) {
    if (document.hidden) return;
    const startTime = document.timeline?.currentTime;
    const selector =
      ".vocabulary-meaning, .vocabulary-right, .vocabulary-wrong, .vocabulary-detail-section, .vocabulary-detail-tabs";
    for (const element of surface.querySelectorAll(selector)) {
      if (surface.contains(element.parentElement.closest(selector))) continue;
      const effect = WorkTimeApp.ui.animationCompat.animate(
        element,
        [
          { opacity: 0, transform: "translateY(8px)" },
          { opacity: 1, transform: "translateY(0px)" },
        ],
        { duration: 320, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
        startTime,
      );
      effects.add(effect);
      void effect.finished.then(() => effects.delete(effect));
    }
  }
  void localDictionary.load().then(() => {
    localDictionaryLoaded = true;
    if (!disposed) render();
  });
  let audioReady = false,
    view = "home",
    notice = "saved";
  const t = (key, values) => WorkTimeApp.i18n.t("vocabulary." + key, values);
  const sidebarApp = WorkTimeApp.ui.sidebarApps.forApp("vocabulary");
  const { panel: host, mini: miniPanel } = sidebarApp;
  const isMini = () => sidebarApp.mode === "mini";
  const content = node("div", undefined, "vocabulary-content");
  content.id = "vocabularyContent";
  const drawerViewport = node("div", undefined, "vocabulary-drawer-viewport");
  const drawerBody = node("div", undefined, "vocabulary-drawer-body");
  const pageSurface = node("div", undefined, "vocabulary-page-surface");
  const navigation = node("nav", undefined, "vocabulary-navigation");
  drawerBody.append(pageSurface, navigation);
  drawerViewport.append(drawerBody);
  content.append(drawerViewport);
  host.replaceChildren(content);
  const navView = WorkTimeApp.ui.mountVocabularyNavigation(navigation, (id) => {
    if (!busy && !failed) id === "learning" ? enterReview() : changePage(id);
  });
  const mini = node("div", undefined, "vocabulary-mini vocabulary-content");
  mini.dataset.page = "study";
  let miniView = null;
  miniPanel.append(mini);
  panel = content;
  const visible = () => sidebarApp.available("sidebar");
  let suspended = !visible();
  function node(tag, text, className) {
    const el = WorkTimeApp.ui.native.createElement(tag);
    if (text !== undefined) el.textContent = text;
    if (className) el.className = className;
    return el;
  }
  function button(text, fn, className = "ui-button") {
    const el = node("button", text, className);
    if (className.includes("vocabulary-primary")) el.classList.add("primary");
    el.type = "button";
    el.disabled = busy || !!failed;
    el.onclick = fn;
    return el;
  }
  async function persist(candidate, after, rerender = true, redraw = render) {
    if (busy) return false;
    clearTimeout(draftTimer);
    busy = true;
    const previousRender = renderCount;
    if (rerender) redraw();
    try {
      const result = await S.save(candidate);
      if (!result?.persisted) throw Error("Save not persisted");
      data = candidate;
      failed = null;
      notice = "saved";
      after?.();
      return true;
    } catch {
      if (candidate.draft && candidate.draft.id === current?.id)
        data.draft = structuredClone(candidate.draft);
      failed = { candidate, after, redraw };
      notice = "saveFailed";
      return false;
    } finally {
      busy = false;
      if (rerender || failed || renderCount !== previousRender) redraw();
    }
  }
  function retrySave() {
    if (!failed || busy) return;
    const job = failed;
    failed = null;
    return persist(job.candidate, job.after, true, job.redraw);
  }
  async function setSplitWords(value) {
    if (busy || failed || data.settings.splitWords === value) return;
    const focus = document.activeElement;
    const focusSelector = focus?.matches(".vocabulary-word-split")
      ? ".vocabulary-word-split"
      : '[data-setting="splitWords"]';
    const next = structuredClone(data);
    if (inputDraft && inputDraft.id === next.draft?.id) {
      next.draft.answer = inputDraft.answer;
      inputDraft = null;
    }
    next.settings.splitWords = value;
    if (!(await persist(next, null, false, renderStudyView)) || disposed)
      return;
    if (view === "preferences" && !isMini()) refreshPreferences();
    else renderStudyView();
    if (
      focus?.matches(focusSelector) &&
      !focus.isConnected &&
      document.activeElement === document.body
    ) {
      (isMini() ? mini : content)
        .querySelector(focusSelector)
        ?.focus({ preventScroll: true });
    }
  }
  function updateSettings(key, value, after) {
    localDictionary.stop();
    const next = structuredClone(data);
    if (key === "accent" && inputDraft && inputDraft.id === next.draft?.id)
      next.draft.answer = inputDraft.answer;
    inputDraft = null;
    next.settings[key] = value;
    if (key === "wordOrder" && value === "random")
      next.settings.orderSeed = crypto.getRandomValues(new Uint32Array(1))[0];
    if (!["accent", "autoRead"].includes(key)) next.draft = null;
    const settingsPanel =
      view === "preferences" ||
      (["wordOrder", "mode"].includes(key) && view === "books")
        ? panel
        : null;
    const focused = settingsPanel?.contains(document.activeElement)
      ? document.activeElement
      : null;
    if (settingsPanel) settingsPanel.inert = true;
    return persist(
      next,
      () => {
        if (key !== "autoRead") {
          session = null;
          current = null;
          previousReview = correction = null;
        }
        audioReady = false;

        after?.();
      },
      !settingsPanel,
    ).finally(() => {
      if (settingsPanel) settingsPanel.inert = false;
      if (
        !failed &&
        focused?.isConnected &&
        document.activeElement === document.body
      )
        focused.focus({ preventScroll: true });
      if (
        key === "mode" &&
        settingsPanel?.isConnected &&
        !failed &&
        document.activeElement === document.body
      )
        settingsPanel
          .querySelector('[data-setting-field="mode"] [role="combobox"]')
          ?.focus({ preventScroll: true });
    });
  }
  function eligibleEntries() {
    const { mode, accent } = data.settings;
    return byBook
      .get(data.settings.book)
      .filter((entry) =>
        mode === "dictation"
          ? localDictionary.has(entry.id, accent) &&
            !unavailableAudio.has(accent + ":" + entry.id)
          : localDictionary.has(entry.id, "meaning") &&
            !unavailableMeaning.has(entry.id),
      );
  }
  function studyQueue() {
    return E.queue(data, eligibleEntries());
  }
  function localFor(entry) {
    if (!entry) return null;
    if (localSelection?.entry !== entry) {
      const selection = { entry, value: undefined };
      localSelection = selection;
      selection.pending = localDictionary.read(entry).then((record) => {
        selection.value = record;
        if (!disposed && localSelection === selection) {
          if (
            view === "study" &&
            current === entry &&
            data.settings.mode !== "dictation" &&
            !record?.meaning
          ) {
            unavailableMeaning.add(entry.id);
            correction = null;
            if (!busy) nextCard();
          } else if (isMini() || view === "study" || view === "word") {
            renderStudyView();
          }
        }
        return record;
      });
    }
    return localSelection;
  }
  async function bindDictionary() {
    if (bindingDictionary || !localDictionary) return;
    bindingDictionary = true;
    refreshPreferences();
    try {
      if (!(await localDictionary.bind())) return;
      localSelection = null;
      unavailableAudio.clear();
      unavailableMeaning.clear();
      session = current = null;
      previousReview = correction = null;
      audioReady = false;
    } finally {
      bindingDictionary = false;
      refreshPreferences();
    }
  }
  function refreshPreferences() {
    if (pageView && view === "preferences") preferences();
  }
  const unsubscribeStorage = S.subscribe((changes, reset) => {
    if (!reset || disposed) return;
    localDictionary.stop();
    clearTimeout(draftTimer);
    data = S.read();
    current = null;
    session = null;
    previousReview = correction = null;
    clearTimeout(advanceTimer);
    view = "home";
    failed = null;
    render();
  });
  async function play(entry = current, miniPlayback = false, exampleClip) {
    if (!entry || (miniPlayback ? !sidebarApp.available("mini") : !visible()))
      return;
    const id = current?.id;
    const { mode, accent } = data.settings;
    const result = await localDictionary.play(async () => {
      const record = exampleClip?.record || (await localFor(entry)?.pending);
      const reference = exampleClip
        ? exampleClip.audio[accent]
        : record?.readings?.[accent]?.audio;
      return record && localDictionary.clip(record, reference);
    });
    if (
      disposed ||
      miniPlayback ||
      view !== "study" ||
      mode !== "dictation" ||
      data.settings.accent !== accent ||
      current?.id !== id ||
      entry.id !== id ||
      data.draft?.revealed
    )
      return;
    if (result === "played") {
      audioReady = true;
      if (visible()) {
        renderStudyView();
        content.querySelector(".vocabulary-answer")?.focus();
      }
    } else if (result === "unavailable" || !localDictionary.audioAvailable) {
      unavailableAudio.add(accent + ":" + id);
      if (correction) correction = null;
      nextCard();
    }
  }
  function start() {
    if (!localDictionaryLoaded || busy || failed) return;
    panel.scrollTop = 0;
    localDictionary.stop();
    previousReview = correction = null;
    const items = studyQueue().items;
    if (
      data.draft &&
      data.draft.mode === data.settings.mode &&
      items.some((entry) => entry.id === data.draft.id)
    ) {
      const entry = lookup.get(data.draft.id);
      session = [entry, ...items.filter((e) => e.id !== entry.id)];
    } else session = items;
    view = "study";
    nextCard();
  }
  function nextCard() {
    if (isMini()) {
      advancePending = true;
      return;
    }
    advancePending = false;
    panel.scrollTop = 0;
    if (session && !correction) {
      session = studyQueue().items;
      if (data.draft?.mode === data.settings.mode) {
        const index = session.findIndex((entry) => entry.id === data.draft.id);
        if (index > 0) session.unshift(...session.splice(index, 1));
      }
    }
    current = session?.[0] || null;
    audioReady = false;
    if (current) {
      const next = structuredClone(data);
      if (
        !next.draft ||
        next.draft.id !== current.id ||
        next.draft.mode !== data.settings.mode
      )
        next.draft = {
          id: current.id,
          mode: data.settings.mode,
          answer: "",
          revealed: false,
          correct: null,
        };
      void persist(
        next,
        () => {
          if (!visible() || view !== "study") return;
          if (data.settings.mode === "dictation") void play();
        },
        true,
        renderStudyView,
      ).then((saved) => {
        if (
          saved &&
          !disposed &&
          view === "study" &&
          current &&
          data.settings.mode !== "dictation" &&
          unavailableMeaning.has(current.id)
        )
          nextCard();
      });
    } else {
      view = "home";
      render();
    }
  }
  function reveal() {
    if (
      busy ||
      failed ||
      !current ||
      data.draft?.revealed ||
      (data.settings.mode === "dictation"
        ? !audioReady
        : !localFor(current)?.value?.meaning)
    )
      return;
    const next = structuredClone(data);
    const answer =
      content.querySelector(".vocabulary-answer")?.value ?? next.draft.answer;
    inputDraft = null;
    next.draft = {
      ...next.draft,
      answer,
      revealed: true,
      correct:
        data.settings.mode === "recall" ? null : E.correct(current, answer),
    };
    void persist(next, () => {
      if (visible() && view === "study" && current?.id === next.draft.id)
        revealAnimation = next.draft.id;
      if (data.settings.autoRead !== false) void play();
    });
  }
  function grade(value) {
    if (busy || failed || !current || !data.draft?.revealed) return;
    if (data.draft.correct === false) value = 1;
    try {
      const entry = current;
      const mode = data.settings.mode;
      const key = E.key(entry.id, mode);
      const before = {
        entry,
        mode,
        key,
        card: structuredClone(data.cards[key]),
        reinforcement: structuredClone(data.reinforcement),
        draft: structuredClone(data.draft),
        session: [...session],
        grade: value,
      };
      const next = E.review(data, entry, mode, value);
      const correcting = correction?.id === entry.id;
      if (correcting && correction.resumeDraft)
        next.draft = correction.resumeDraft;
      before.log = structuredClone(next.logs.at(-1));
      void persist(next, () => {
        localDictionary.stop();
        previousReview = before;
        correction = null;
        session.shift();
        advanceTimer = setTimeout(nextCard, 0);
      });
    } catch {
      notice = "saveFailed";
      render();
    }
  }
  function undoReview() {
    if (busy || failed || !previousReview || correction) return;
    const previous = previousReview;
    if (
      previous.mode !== data.settings.mode ||
      JSON.stringify(data.logs.at(-1)) !== JSON.stringify(previous.log)
    )
      return;
    const next = structuredClone(data);
    if (previous.card === undefined) delete next.cards[previous.key];
    else next.cards[previous.key] = structuredClone(previous.card);
    next.logs.pop();
    if (previous.reinforcement === undefined) delete next.reinforcement;
    else next.reinforcement = structuredClone(previous.reinforcement);
    const resumeDraft =
      next.draft?.id !== previous.entry.id ? next.draft : null;
    next.draft = structuredClone(previous.draft);
    inputDraft = null;
    void persist(next, () => {
      clearTimeout(advanceTimer);
      localDictionary.stop();
      previousReview = null;
      correction = {
        id: previous.entry.id,
        grade: previous.grade,
        resumeDraft,
      };
      session = [...previous.session];
      current = previous.entry;
      audioReady = true;
      view = "study";
      panel.scrollTop = 0;
    });
  }
  function keyboard(event) {
    if (
      disposed ||
      !visible() ||
      event.defaultPrevented ||
      event.isComposing ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      document.querySelector("dialog[open], .workspace.is-game-expanded") ||
      !["study", "home"].includes(view)
    )
      return;
    const target = event.target;
    if (
      target instanceof Element &&
      (target.closest(
        'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], .vocabulary-detail-tab-list, .vocabulary-detail-tabs-popup',
      ) ||
        (target !== document.body &&
          target !== document.documentElement &&
          !content.contains(target)))
    )
      return;
    const recognized = [
      "ArrowLeft",
      "ArrowDown",
      "ArrowRight",
      "ArrowUp",
    ].includes(event.key);
    if (
      !recognized ||
      (view !== "study" && !(event.key === "ArrowUp" && previousReview))
    )
      return;
    event.preventDefault();
    if (event.repeat || busy || failed) return;
    if (event.key === "ArrowUp") {
      undoReview();
      return;
    }
    const rating = { ArrowLeft: 3, ArrowDown: 2, ArrowRight: 1 }[event.key];
    const choice = content.querySelector(`[data-grade="${rating}"]`);
    if (choice && !choice.disabled) choice.click();
  }
  document.addEventListener("keydown", keyboard);
  function home() {
    const stats = E.statistics(data);
    pageView.home(stats.streak, {
      newLearned: stats.newLearned,
      reviewCount: stats.reviewCount,
      today: stats.today,
      pendingPractice: studyQueue().practice.length,
    });
  }
  function bookSummary(book) {
    const words = byBook.get(book),
      known = new Set(data.logs.map((l) => l.id));
    return words.filter((e) => known.has(e.id)).length + " / " + words.length;
  }
  function books(
    scroll = panel.querySelector(".vocabulary-list")?.scrollTop || 0,
  ) {
    const global = view === "books";
    const book = global ? null : viewedBook || data.settings.book;
    panel.classList.toggle("vocabulary-book-selection", global);
    const queue = studyQueue();
    const days = E.estimateLearningDays(data, eligibleEntries());
    pageView.books({
      book,
      current: data.settings.book,
      entries: book ? byBook.get(book) : entries,
      disabled: busy || !!failed,
      initialQuery: global ? booksQuery : query,
      initialScroll: scroll,
      summaries: Object.fromEntries(
        ["daily", "cet6", "kaoyan", "toefl", "ielts"].map((id) => [
          id,
          bookSummary(id),
        ]),
      ),
      distribution: E.bookDistribution(data, entries),
      counts: {
        pendingReviewShort: queue.due.length + " / " + queue.allDue,
        pendingNew: String(queue.fresh.length),
        pendingPractice: String(queue.practice.length),
      },
      estimate: days ? t("estimatedDays", { days }) : t("estimateComplete"),
      dailyTotal: data.settings.dailyTotal,
      mode: data.settings.mode,
      random: data.settings.wordOrder === "random",
      update: (key, value) =>
        updateSettings(key, value).finally(() => {
          if (!disposed && pageView && view === "books") {
            books();
            navView.update(
              "books",
              new Set(studyQueue().items.map((item) => item.id)).size,
            );
          }
        }),
      remember: (text) => {
        if (global) booksQuery = text;
        else query = text;
      },
      hasAudio: (entry) => localDictionary.has(entry.id, data.settings.accent),
      play: (entry) => play(entry),
      openWord: (entry, scroll) => {
        if (busy || failed) return;
        bookScroll = scroll;
        wordReturn = global ? "books" : "book";
        viewedEntry = entry;
        changePage("word");
        content
          .querySelector(".vocabulary-word-back")
          ?.focus({ preventScroll: true });
      },
      openBook: (id) => {
        viewedBook = id;
        query = "";
        changePage("book");
      },
      back: () => changePage("books"),
      useBook: (id) =>
        updateSettings("book", id, () => {
          view = "home";
        }),
    });
  }
  function analysis() {
    const stats = E.statistics(data);
    const report = E.analysis(data);
    pageView.analysis(
      {
        learned: stats.learned,
        totalReviews: report.total,
        streak: stats.streak,
      },
      report,
    );
  }
  function preferences() {
    panel.classList.add("vocabulary-preferences");
    pageView.preferences({
      disabled: busy || !!failed,
      accent: data.settings.accent,
      autoRead: data.settings.autoRead !== false,
      splitWords: data.settings.splitWords,
      localDictionaryStatus: localDictionary.reason,
      bindDictionary,
      bindingDictionary,
      setAccent: (value) =>
        updateSettings("accent", value).finally(refreshPreferences),
      setAutoRead: (value) =>
        updateSettings("autoRead", value).finally(refreshPreferences),
      setSplitWords,
    });
  }
  function enterReview() {
    if (busy || failed) return;
    if (session && !correction) {
      session = studyQueue().items;
    }
    if (session === null || session.length === 0) {
      start();
      return;
    }
    changePage("study");
  }
  function changePage(next, scroll = 0) {
    flushInput();
    localDictionary.stop();
    view = next;
    render(scroll);
  }
  function isSingleWord(entry) {
    return entry.kind !== "phrase" && !/\s/.test(entry.word);
  }
  function backFromWord(entry) {
    changePage(wordReturn, bookScroll);
    [...panel.querySelectorAll(".vocabulary-word-open")]
      .find((button) => button.dataset.word === entry.id)
      ?.focus({ preventScroll: true });
  }
  function draftFor(entry) {
    const draft = data.draft;
    return draft && draft.id === entry?.id && draft.mode === data.settings.mode
      ? draft
      : null;
  }
  function headerProps(entry, miniPlayback, detail) {
    const { accent, splitWords } = data.settings;
    const single = isSingleWord(entry);
    const record = localFor(entry)?.value;
    const local = record?.readings?.[accent];
    const ipa = local?.ipa;
    const syllables = local?.syllables;
    const syllableBreaks =
      syllables?.status === "split" ? syllables.breaks : undefined;
    return {
      word: entry.word,
      mode: detail ? "recall" : data.settings.mode,
      revealed: detail || !!draftFor(entry)?.revealed,
      disabled: busy || !!failed,
      accent,
      phonetic: ipa ? "/" + ipa + "/" : "",
      singleWord: single,
      splitWords,
      awaitingSyllables: single && splitWords && record === undefined,
      syllableBreaks,
      primaryStress: syllables?.stress?.primary,
      toggleSplit: syllableBreaks
        ? () => setSplitWords(!splitWords)
        : undefined,
      retrySplit:
        miniPlayback &&
        failed &&
        failed.candidate.settings.splitWords !== splitWords
          ? retrySave
          : undefined,
      hasAudio: record
        ? localDictionary.audioAvailable && !!local?.audio
        : localDictionary.has(entry.id, accent),
      play: () => play(entry, miniPlayback),
    };
  }
  function study(detail = false, hosts) {
    const entry = detail ? viewedEntry : current;
    if (!entry) {
      pageView.complete();
      return;
    }
    const header = headerProps(entry, false, detail);
    const local = localFor(entry)?.value;
    const book =
      (detail && wordReturn === "book" && viewedBook) || data.settings.book;
    const bookMeaning = local?.bookMeanings?.[book];
    const meaning =
      typeof bookMeaning === "string" ? bookMeaning : local?.meaning;
    const draft = (detail ? null : draftFor(entry)) || {
      answer: "",
      correct: null,
    };
    const recall = !header.revealed && header.mode === "recall";
    if (!hosts) {
      const headerHost = node("div", undefined, "vocabulary-study-header");
      headerHost.dataset.word = entry.id;
      const actionsHost =
        detail || recall
          ? undefined
          : node("div", undefined, "vocabulary-study-actions");
      pageSurface.insertBefore(headerHost, panel);
      if (actionsHost) pageSurface.append(actionsHost);
      hosts = { entry, detail, recall, headerHost, actionsHost };
    }
    const { headerHost, actionsHost } = hosts;
    if (recall && !headerHost.onclick) {
      panel.classList.add("vocabulary-recall");
      panel.dataset.action = "reveal";
      panel.tabIndex = 0;
      panel.setAttribute("aria-label", t("tapReveal"));
      panel.onclick = headerHost.onclick = (event) => {
        if (
          !event.target.closest("button,input,a,select,textarea,label") &&
          !window.getSelection()?.toString()
        )
          reveal();
      };
      panel.onkeydown = (event) => {
        if (event.target === panel && event.key === "Enter") {
          event.preventDefault();
          reveal();
        }
      };
    }
    const ratings = [];
    if (header.revealed && !detail) {
      const now = Date.now(),
        today = Date.parse(E.day(now));
      for (const [label, value, shortcut] of [
        ["recognized", 3, "ArrowLeft"],
        ["uncertain", 2, "ArrowDown"],
        ["forgotten", 1, "ArrowRight"],
      ]) {
        const result = E.preview(data, entry, header.mode, value, now);
        ratings.push({
          label,
          value,
          shortcut,
          previous:
            correction?.id === entry.id
              ? correction.grade === value
              : undefined,
          delay: result.gap
            ? t("reviewToday")
            : t("reviewDays", {
                n: Math.max(
                  1,
                  (Date.parse(E.day(result.card.due)) - today) / 86400000,
                ),
              }),
        });
      }
    }
    pageView.study({
      header,
      headerHost,
      actionsHost,
      meaning: meaning ?? "",
      draft,
      initialAnswer:
        inputDraft?.id === entry.id ? inputDraft.answer : draft.answer,
      audioReady,
      ratings,
      early:
        !detail &&
        data.reinforcement?.[E.key(entry.id, header.mode)] &&
        studyQueue().early,
      details: header.revealed
        ? {
            entry,
            local,
            disabled: header.disabled,
            accent: header.accent,
            selectedTab: selectedDetailTab,
            onSelectTab: (key) => {
              selectedDetailTab = key;
              renderStudyView();
            },
            speak: localDictionary.audioAvailable
              ? (word, audio) =>
                  play({ word, kind: "example" }, false, {
                    record: local,
                    audio,
                  })
              : undefined,
          }
        : undefined,
      history: detail ? memoryHistory(entry) : undefined,
      back: detail ? () => backFromWord(entry) : undefined,
      input: (answer) => {
        inputDraft = { id: entry.id, answer };
        clearTimeout(draftTimer);
        draftTimer = setTimeout(flushInput, 500);
      },
      reveal,
      grade,
    });
    if (!detail && header.revealed && revealAnimation === entry.id) {
      revealAnimation = null;
      stopAnswerEffects();
      playAnswer(pageSurface, answerEffects);
    }
    return hosts;
  }
  function memoryHistory(entry) {
    const logs = data.logs
      .filter((log) => log.id === entry.id)
      .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    const date = new Intl.DateTimeFormat(WorkTimeApp.i18n.language, {
      dateStyle: "medium",
    });
    const calendarDay = (at) => Date.parse(E.day(at));
    const daysBetween = (later, earlier) =>
      (calendarDay(later) - calendarDay(earlier)) / 86400000;
    const dateTitle = (at) => date.format(new Date(at));
    const first = logs[0]?.at;
    let summary = "";
    if (first) {
      const last = logs.at(-1).at;
      const range =
        E.day(first) === E.day(last)
          ? dateTitle(first)
          : dateTitle(first) + " → " + dateTitle(last);
      summary = t("memoryHistorySummary", { range, n: logs.length });
    }
    const upcoming = [];
    const now = Date.now();
    for (const mode of ["recall", "spelling", "dictation"]) {
      const key = E.key(entry.id, mode);
      const due = data.cards[key]?.due;
      const pending = data.reinforcement?.[key];
      if (!due && !pending) continue;
      let status = t("pendingPractice");
      let overdue = false;
      if (!pending) {
        const days = daysBetween(due, now);
        overdue = days < 0;
        status = overdue
          ? t("memoryHistoryOverdue", { n: -days })
          : days === 0
            ? t("memoryHistoryDueToday")
            : t("memoryHistoryNext", { date: date.format(new Date(due)) });
      }
      upcoming.push({ mode, status, overdue });
    }
    return {
      logs,
      summary,
      due: upcoming,
      dateTitle,
      dayNumber: (at) => daysBetween(at, first) + 1,
    };
  }
  function updateSaveStatus() {
    if (!saveStatus) return;
    saveStatus.textContent = t(notice);
    saveStatus.hidden = !failed;
    if (failed) {
      if (!saveRetry) {
        saveRetry = button(t("retry"), retrySave);
        panel.append(saveRetry);
      }
      saveRetry.disabled = busy;
    } else {
      saveRetry?.remove();
      saveRetry = null;
    }
  }
  function renderStudyView() {
    const detail = view === "word";
    const entry = detail ? viewedEntry : view === "study" ? current : null;
    const recall =
      !detail && !draftFor(entry)?.revealed && data.settings.mode === "recall";
    if (
      isMini() ||
      disposed ||
      !entry ||
      !pageView ||
      !visible() ||
      studyHosts?.entry !== entry ||
      studyHosts.detail !== detail ||
      studyHosts.recall !== recall
    ) {
      render();
      return;
    }
    updateStudy(detail);
  }
  function updateStudy(detail) {
    renderCount++;
    study(detail, studyHosts);
    updateSaveStatus();
    syncUsage();
  }
  function scrollSurface() {
    return panel.querySelector(".vocabulary-list:not([hidden])") || panel;
  }
  function render(restoreScroll) {
    syncUsage();
    if (isMini()) {
      renderMini();
      return;
    }
    if (disposed || !panel || !visible() || !data) return;
    if (view === "word" && !viewedEntry) view = "book";
    if (
      view === "home" &&
      localDictionaryLoaded &&
      session === null &&
      !busy &&
      !failed
    ) {
      start();
      return;
    }
    const detail = view === "word";
    const entry = detail ? viewedEntry : view === "study" ? current : null;
    if (
      restoreScroll === undefined &&
      entry &&
      pageView &&
      studyHosts?.entry === entry &&
      studyHosts.detail === detail &&
      studyHosts.recall ===
        (!detail &&
          !draftFor(entry)?.revealed &&
          data.settings.mode === "recall")
    ) {
      updateStudy(detail);
      return;
    }
    const scroll = restoreScroll ?? scrollSurface().scrollTop;
    const previousPage = pageView && pageSurface.dataset.page;
    const previousStudyId =
      pageView && content.dataset.page === "study"
        ? studyHosts?.entry.id
        : null;
    WorkTimeApp.ui.motion?.stopWithin(pageSurface);
    stopAnswerEffects();
    pageView?.dispose();
    pageView = null;
    studyHosts = null;
    renderCount++;
    pageSurface.replaceChildren();
    content.dataset.page = view;
    const activePage = ["home", "study"].includes(view)
      ? "learning"
      : ["books", "book", "word"].includes(view)
        ? "books"
        : view;
    pageSurface.dataset.page = activePage;
    panel = node("div", undefined, "vocabulary-page");
    panel.id = "vocabularyPage";
    pageSurface.append(panel);
    {
      const host = node("div", undefined, "vocabulary-react-content");
      panel.append(host);
      pageView = WorkTimeApp.ui.mountVocabularyPage(host);
    }
    if (view === "study") studyHosts = study();
    else if (view === "book" || view === "books") books(scroll);
    else if (view === "word") studyHosts = study(true);
    else if (view === "analysis") analysis();
    else if (view === "preferences") preferences();
    else home();
    if (view === "home" && localDictionaryLoaded) {
      const needsAudio =
        localDictionary.available &&
        data.settings.mode === "dictation" &&
        !localDictionary.audioAvailable;
      const prompt = node(
        "p",
        t(
          needsAudio
            ? "dictionaryImportAudio"
            : localDictionary.available
              ? "dictionaryNoStudy"
              : "dictionaryConnect",
        ),
        "vocabulary-muted",
      );
      panel.append(prompt);
      if (needsAudio || !localDictionary.available) {
        const connect = WorkTimeApp.ui.native.createElement("button");
        connect.type = "button";
        connect.className = "ui-button vocabulary-primary";
        connect.textContent = t("preferences");
        connect.onclick = () => changePage("preferences");
        panel.append(connect);
      }
    }
    saveStatus = node("p", undefined, "vocabulary-save-status");
    saveStatus.setAttribute("role", "status");
    panel.append(saveStatus);
    saveRetry = null;
    updateSaveStatus();
    navigation.setAttribute("aria-label", t("title"));
    const planned = new Set(studyQueue().items.map((entry) => entry.id));
    navView.update(activePage, planned.size);
    if (!panel.querySelector(".vocabulary-list:not([hidden])"))
      panel.scrollTop = scroll;
    if (previousPage && previousPage !== activePage)
      WorkTimeApp.ui.motion?.play(pageSurface);
    if (
      view === "study" &&
      previousStudyId &&
      previousStudyId !== current?.id
    ) {
      const startTime = document.timeline?.currentTime;
      studyHosts?.headerHost
        .querySelectorAll(
          data.settings.splitWords
            ? ".vocabulary-pronunciation"
            : ".vocabulary-word-title, .vocabulary-pronunciation",
        )
        .forEach((element) =>
          WorkTimeApp.ui.motion?.play(element, "motion-content", 0, {
            startTime,
          }),
        );
    }
  }
  function flushInput() {
    clearTimeout(draftTimer);
    if (!inputDraft || disposed || failed) return;
    if (busy) {
      draftTimer = setTimeout(flushInput, 50);
      return;
    }
    const pending = inputDraft;
    if (
      !data.draft ||
      data.draft.id !== pending.id ||
      data.draft.revealed ||
      data.draft.answer === pending.answer
    ) {
      inputDraft = null;
      return;
    }
    const next = structuredClone(data);
    next.draft.answer = pending.answer;
    void persist(
      next,
      () => {
        if (inputDraft === pending) inputDraft = null;
      },
      false,
    );
  }
  function syncUsage() {
    const mode = sidebarApp.activeMode;
    const studying = view === "study" && Boolean(current);
    const compactDraft =
      mode === "mini" &&
      view === "home" &&
      (current || lookup.get(data.draft?.id));
    WorkTimeApp.services.usageStats?.setTool(
      "vocabulary",
      Boolean(
        !disposed &&
        mode &&
        sidebarApp.available(mode) &&
        (studying || compactDraft),
      ),
    );
  }
  function synchronizeVisibility() {
    syncUsage();
    const next = !visible();
    if (next && !suspended) {
      WorkTimeApp.ui.motion?.stop(pageSurface);
      WorkTimeApp.ui.motion?.stopWithin(pageSurface);
      stopAnswerEffects();
      revealAnimation = null;
      pageView?.dispose();
      pageView = null;
      localDictionary.stop();
      flushInput();
    }
    const resumed = !next && suspended;
    suspended = next;
    if (resumed) render();
    return resumed;
  }
  function renderMini() {
    syncUsage();
    const detail = sidebarApp.inDrawer && view === "word" && !!viewedEntry;
    const entry = detail ? viewedEntry : current || lookup.get(data.draft?.id);
    miniView ??= WorkTimeApp.ui.mountVocabularyPage(mini);
    miniView.mini({
      header: entry ? headerProps(entry, true, detail) : null,
      streak: entry ? 0 : E.statistics(data).streak,
    });
  }
  const unregister = sidebarApp.attach({
    onVisibility: synchronizeVisibility,
    valid: () => !disposed,
    anchors: [".vocabulary-word-header", ".vocabulary-hero"],
    prepareMini: renderMini,
    pageSurface,
    before(mode, changed) {
      const compact = mode === "mini";
      if (changed) {
        if (compact) savedScroll = scrollSurface().scrollTop;
        else {
          if (view !== "study") savedScroll = 0;
          if (!sidebarApp.inDrawer || view !== "word")
            view = current ? "study" : "home";
        }
      }
      if (compact) renderMini();
    },
    mount(mode) {
      synchronizeVisibility();
      if (mode === "sidebar") {
        if (advancePending) nextCard();
        scrollSurface().scrollTop = savedScroll;
      }
    },
    focusTarget(mode) {
      if (mode === "sidebar") return panel;
    },
  });
  return {
    get isMini() {
      return isMini();
    },
    open({ mini: compact = false, ...options } = {}) {
      return sidebarApp.open(compact ? "mini" : "sidebar", options);
    },
    refresh() {
      if (!synchronizeVisibility()) render();
    },
    hasDraft() {
      return !!data?.draft;
    },
    dispose() {
      disposed = true;
      syncUsage();
      WorkTimeApp.ui.motion?.stop(pageSurface);
      WorkTimeApp.ui.motion?.stopWithin(pageSurface);
      stopAnswerEffects();
      unregister();
      clearTimeout(draftTimer);
      clearTimeout(advanceTimer);
      document.removeEventListener("keydown", keyboard);
      unsubscribeStorage();
      localDictionary.stop();
      pageView?.dispose();
      pageView = null;
      navView.dispose();
      content.remove();
      miniView?.dispose();
      mini.remove();
    },
  };
};
