"use strict";
/** One audio element owns playback; opening/closing the dialog never recreates it. */
WorkTimeApp.ui.createMusicController = function () {
  const library = WorkTimeApp.services.musicLibrary;
  const storage = WorkTimeApp.services.musicStorage;
  const audio = new Audio();
  audio.preload = "metadata";
  const usage = WorkTimeApp.services.usageStats?.musicMeter();
  let playingForUsage = false;
  function sampleUsage(playing = playingForUsage, discontinuity = false) {
    playingForUsage = playing;
    usage?.observe(
      audio.currentTime,
      audio.playbackRate,
      playing,
      discontinuity,
    );
  }
  const listeners = new Set(),
    failed = new Set();
  let tracks = [],
    index = new Map(),
    handle = null,
    lastDirectoryHandle = null,
    directory = "";
  let current = null,
    details = null,
    favorites = new Set(),
    mode = "list";
  let queue = null,
    libraryRevision = 0;
  let collections = { lists: [], later: [] },
    collectionsRevision = 0,
    collectionsLoaded = false;
  let legacyTracks = [],
    legacyCurrent = null;
  let autoplayRequested = false;
  let history = [],
    historyAt = -1,
    bag = [];
  let scanning = 0,
    loading = 0,
    busy = false,
    readingTags = false,
    count = 0,
    status = "chooseHint",
    storageIssue = false;
  let audioURL = null,
    coverURL = null,
    sleep = "off",
    deadline = 0,
    sleepTimer;
  let pendingPosition = 0,
    saving,
    saveQueue = Promise.resolve(),
    disposed = false;
  let lastSavedSecond = -1,
    lastPublishedSecond = -1;
  const id = (track) => `${track.path}|${track.fingerprint}`;
  const emit = () => {
    if (!disposed) for (const listener of listeners) listener();
  };
  function playbackTracks() {
    if (!queue) return tracks;
    const byId = new Map(tracks.map((track) => [id(track), track]));
    return queue.map((key) => byId.get(key)).filter(Boolean);
  }
  function snapshot() {
    return {
      tracks,
      libraryRevision,
      collections,
      collectionsRevision,
      collectionsLoaded,
      current,
      details,
      coverURL,
      directory,
      mode,
      busy,
      readingTags,
      count,
      status,
      storageIssue,
      sleep,
      deadline,
      handle: Boolean(handle),
      needsAccess: tracks.length > 0 && !handle,
      paused: audio.paused,
      duration: Number.isFinite(audio.duration) ? audio.duration : 0,
      position: pendingPosition || audio.currentTime || 0,
      volume: audio.volume,
      muted: audio.muted,
      rate: audio.playbackRate,
      favorites,
    };
  }
  function memberIds(value) {
    return Array.isArray(value)
      ? [
          ...new Set(
            value.filter((key) => typeof key === "string" && key.includes("|")),
          ),
        ]
      : [];
  }
  function readCollections(value) {
    return {
      later: memberIds(value?.later),
      lists: Array.isArray(value?.lists)
        ? value.lists
            .filter(
              (list) =>
                typeof list?.id === "string" && typeof list?.name === "string",
            )
            .map(({ id, name, tracks }) => ({
              id,
              name,
              tracks: memberIds(tracks),
            }))
        : [],
    };
  }
  function acceptCollections(value) {
    if (disposed) return;
    collections = value;
    collectionsRevision++;
    emit();
  }
  async function restoreCollections() {
    try {
      const saved = await storage.readCollections();
      if (disposed) return;
      collectionsLoaded = true;
      acceptCollections(readCollections(saved));
    } catch {
      collectionsLoaded = true;
      storageIssue = true;
      emit();
    }
  }
  const collectionsReady = restoreCollections();
  async function updateCollections(change) {
    await collectionsReady;
    if (disposed) return { error: "storageIssue" };
    try {
      const result = await storage.updateCollections((saved) => {
        const value = readCollections(saved);
        return { value, ...change(value) };
      });
      collectionsLoaded = true;
      acceptCollections(result.value);
      return result;
    } catch {
      storageIssue = true;
      emit();
      return { error: "storageIssue" };
    }
  }
  function changeCollection(action, { listId, name = "", trackId } = {}) {
    return updateCollections((value) => {
      const list =
        action === "create"
          ? undefined
          : value.lists.find((entry) => entry.id === listId);
      if (action === "create" || action === "rename") {
        if (action === "rename" && !list) return { error: "playlistMissing" };
        name = name.trim();
        if (!name || Array.from(name).length > 60)
          return { error: "playlistInvalidName" };
        const normalized = name.normalize("NFKC").toLowerCase();
        if (
          value.lists.some(
            (entry) =>
              entry !== list &&
              entry.name.normalize("NFKC").toLowerCase() === normalized,
          )
        )
          return { error: "playlistDuplicateName" };
        if (list) {
          list.name = name;
          return { changed: true, id: list.id };
        }
        const id =
          globalThis.crypto?.randomUUID?.() ??
          `playlist-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        value.lists.push({ id, name, tracks: [] });
        return { changed: true, id };
      }
      const members = listId === "later" ? value.later : list?.tracks;
      if (!members) return { error: "playlistMissing" };
      if (action === "delete" && list) {
        value.lists = value.lists.filter((entry) => entry !== list);
        return { changed: true };
      }
      const index = members.indexOf(trackId);
      if ((action === "remove" || action === "toggle") && index !== -1)
        members.splice(index, 1);
      else if ((action === "add" || action === "toggle") && index === -1) {
        if (!tracks.some((track) => id(track) === trackId))
          return { error: "fileUnavailable" };
        members.push(trackId);
      } else return { changed: false };
      return { changed: true };
    });
  }
  async function migrateCollections(replacements) {
    if (!replacements.size) return;
    await updateCollections((value) => {
      let changed = false;
      for (const list of [
        value.later,
        ...value.lists.map((item) => item.tracks),
      ]) {
        if (!list.some((key) => replacements.has(key))) continue;
        const mapped = [
          ...new Set(list.map((key) => replacements.get(key) || key)),
        ];
        list.splice(0, list.length, ...mapped);
        changed = true;
      }
      return { changed };
    });
  }
  function serialized() {
    return {
      handle,
      directory,
      tracks: tracks.map(
        ({
          path,
          fingerprint,
          title,
          artist,
          album,
          name,
          size,
          modified,
        }) => ({
          path,
          fingerprint,
          title,
          artist,
          album,
          name,
          size,
          modified,
        }),
      ),
      current: current ? id(current) : null,
      position: pendingPosition || audio.currentTime || 0,
      favorites: [...favorites],
      mode,
      volume: audio.volume,
      muted: audio.muted,
      rate: audio.playbackRate,
      legacyTracks,
      legacyCurrent,
      runtimeLibrary: true,
    };
  }
  function persist(immediate = false) {
    clearTimeout(saving);
    const write = () => {
      if (disposed) return;
      const value = serialized();
      saveQueue = saveQueue
        .catch(() => {})
        .then(() => storage.write(value))
        .catch(() => {
          if (!storageIssue) {
            storageIssue = true;
            emit();
          }
        });
    };
    if (immediate) write();
    else saving = setTimeout(write, 400);
  }
  function media() {
    if (!("mediaSession" in navigator)) return;
    try {
      navigator.mediaSession.playbackState = audio.paused
        ? "paused"
        : "playing";
      if (current && "MediaMetadata" in window)
        navigator.mediaSession.metadata = new MediaMetadata({
          title: current.title,
          artist: current.artist,
          album: current.album,
          artwork: coverURL ? [{ src: coverURL }] : [],
        });
      else if (!current) navigator.mediaSession.metadata = null;
      if (Number.isFinite(audio.duration) && audio.duration > 0)
        navigator.mediaSession.setPositionState?.({
          duration: audio.duration,
          playbackRate: audio.playbackRate,
          position: Math.min(audio.currentTime, audio.duration),
        });
    } catch {
      /* Media Session actions vary by browser. */
    }
  }
  function release() {
    sampleUsage(false);
    autoplayRequested = false;
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    if (audioURL) URL.revokeObjectURL(audioURL);
    if (coverURL) URL.revokeObjectURL(coverURL);
    audioURL = coverURL = null;
    details = null;
  }
  function resetShuffle(start = current) {
    history = start ? [id(start)] : [];
    historyAt = history.length - 1;
    bag = playbackTracks()
      .filter((track) => track !== start)
      .map(id);
  }
  function record(track) {
    if (history[historyAt] === id(track)) return;
    history = history.slice(0, historyAt + 1);
    history.push(id(track));
    if (history.length > 1000) history.shift();
    historyAt = history.length - 1;
  }
  async function play() {
    if (disposed) return;
    autoplayRequested = true;
    const token = loading;
    if (!current || !current.getFile) {
      status = current ? "accessHint" : "chooseHint";
      emit();
      return;
    }
    if (!audioURL) return select(current, true, pendingPosition);
    try {
      await audio.play();
      if (token !== loading || disposed || !autoplayRequested) return;
      status = "";
    } catch (error) {
      if (token !== loading || disposed || !autoplayRequested) return;
      if (error.name === "NotAllowedError") status = "playHint";
      else if (error.name !== "AbortError") return failCurrent();
    }
    emit();
  }
  function failCurrent(access = false) {
    if (!current || failed.has(id(current))) return;
    current.error = access ? "fileUnavailable" : "unsupported";
    libraryRevision++;
    failed.add(id(current));
    status = access ? "accessHint" : "skipError";
    audio.pause();
    emit();
    if (!autoplayRequested) return;
    if (
      !playbackTracks().some((track) => track.getFile && !failed.has(id(track)))
    ) {
      status = "allFailed";
      emit();
      return;
    }
    void advance(false, true);
  }
  async function select(
    track,
    autoplay = true,
    position = 0,
    recordHistory = true,
  ) {
    if (!track || disposed) return;
    const token = ++loading;
    release();
    autoplayRequested = autoplay;
    current = track;
    bag = bag.filter((key) => key !== id(track));
    pendingPosition = Math.max(0, Number(position) || 0);
    if (recordHistory) record(track);
    if (!track.getFile) {
      status = "accessHint";
      persist();
      emit();
      return;
    }
    status = "loading";
    emit();
    try {
      const file = await track.getFile();
      if (token !== loading || disposed) return;
      audioURL = URL.createObjectURL(file);
      audio.src = audioURL;
      audio.load();
      if (autoplayRequested) void play();
      else {
        status = "";
        emit();
      }
      const extra = await library.details(track, index).catch(() => ({
        title: track.title,
        artist: track.artist,
        album: track.album,
        lyrics: library.lyrics(""),
      }));
      if (token !== loading || disposed) return;
      updateTags(track, extra);
      details = extra;
      if (extra.cover) coverURL = URL.createObjectURL(extra.cover);
      media();
      persist();
      emit();
    } catch (error) {
      if (token === loading && !disposed)
        failCurrent(
          error.name === "NotAllowedError" || error.name === "NotFoundError",
        );
    }
  }
  function updateTags(track, tags) {
    let changed = false;
    for (const key of ["title", "artist", "album"]) {
      if (!tags[key] || track[key] === tags[key]) continue;
      track[key] = tags[key];
      changed = true;
    }
    if (changed) libraryRevision++;
    return changed;
  }
  function startTrack(track, visibleTracks) {
    const byId = new Map(tracks.map((item) => [id(item), item]));
    const selected = track && byId.get(id(track));
    if (!selected || disposed) return;
    if (visibleTracks) {
      queue = [...new Set(visibleTracks.map(id))].filter((key) =>
        byId.has(key),
      );
      if (!queue.includes(id(selected))) queue = null;
      resetShuffle(selected);
    } else if (queue && !queue.includes(id(selected))) {
      queue = null;
      resetShuffle(selected);
    }
    failed.clear();
    if (selected === current && audioURL && !current.error) {
      void play();
    } else {
      void select(selected);
    }
  }
  function nextTrack(previous = false, skipFailure = false) {
    const ordered = playbackTracks();
    const available = ordered.filter(
      (track) => track.getFile && !failed.has(id(track)),
    );
    const availableById = new Map(available.map((track) => [id(track), track]));
    const availableTracks = new Set(available);
    if (!available.length) return null;
    if (mode === "shuffle") {
      if (previous) {
        while (historyAt > 0) {
          const track = availableById.get(history[--historyAt]);
          if (track) return track;
        }
        return availableTracks.has(current) ? current : available[0];
      }
      while (historyAt < history.length - 1) {
        const track = availableById.get(history[++historyAt]);
        if (track) return track;
      }
      bag = bag.filter((key) => availableById.has(key));
      if (!bag.length)
        bag = available.filter((track) => track !== current).map(id);
      if (!bag.length) return skipFailure ? null : available[0];
      const key = bag.splice(Math.floor(Math.random() * bag.length), 1)[0];
      return availableById.get(key);
    }
    const start = ordered.indexOf(current);
    if (start < 0) return previous ? available.at(-1) : available[0];
    for (let offset = 1; offset <= ordered.length; offset++) {
      const raw = start + (previous ? -offset : offset);
      if (!previous && mode === "order" && raw >= ordered.length) return null;
      const track = ordered[(raw + ordered.length) % ordered.length];
      if (availableTracks.has(track)) return track;
    }
    return null;
  }
  async function advance(previous = false, skipFailure = false) {
    const track = nextTrack(previous, skipFailure);
    if (track)
      await select(
        track,
        true,
        0,
        mode !== "shuffle" || history[historyAt] !== id(track),
      );
    else {
      audio.pause();
      persist();
      emit();
    }
  }
  function seek(position) {
    if (Number.isFinite(audio.duration)) {
      sampleUsage(false);
      audio.currentTime = Math.max(0, Math.min(audio.duration, position));
      pendingPosition = 0;
      media();
      persist();
      emit();
    }
  }
  function setSleep(value) {
    clearTimeout(sleepTimer);
    sleep = value;
    deadline = 0;
    if (["15", "30", "60", "90"].includes(value)) {
      deadline = Date.now() + Number(value) * 60000;
      sleepTimer = setTimeout(expireSleep, Number(value) * 60000);
    }
    emit();
  }
  function expireSleep() {
    audio.pause();
    clearTimeout(sleepTimer);
    sleep = "off";
    deadline = 0;
    status = "sleepDone";
    emit();
  }
  async function scan(
    newHandle,
    files = [],
    name = directory,
    restore = false,
    token = ++scanning,
  ) {
    if (disposed || token !== scanning) return false;
    readingTags = false;
    busy = true;
    count = 0;
    status = "scanning";
    emit();
    try {
      const result = await library.scan(newHandle, files, {
        cancelled: () => token !== scanning || disposed,
        progress: (value) => {
          count = value;
          emit();
        },
      });
      if (token !== scanning || disposed) return;
      const oldId = current ? id(current) : legacyCurrent?.id,
        oldPosition = current
          ? pendingPosition || audio.currentTime || 0
          : legacyCurrent?.position || 0,
        wasPlaying = !audio.paused;
      const sameDirectory =
        directory === name &&
        (!lastDirectoryHandle?.isSameEntry ||
          lastDirectoryHandle === newHandle ||
          (await lastDirectoryHandle
            .isSameEntry(newHandle)
            .catch(() => false)));
      if (token !== scanning || disposed) return;
      const aliases = new Map(
        (WorkTimeApp.services.runtimeFolder.state.migration || []).map(
          (alias) => [alias.path, alias],
        ),
      );
      const replacements = new Map();
      for (const track of result.tracks) {
        const fingerprints = aliases.get(track.path)?.fingerprints;
        if (!fingerprints?.includes(track.fingerprint)) continue;
        for (const fingerprint of fingerprints) {
          const from = `${track.path}|${fingerprint}`;
          if (from !== id(track)) replacements.set(from, id(track));
          if (favorites.delete(from)) favorites.add(id(track));
        }
      }
      const migrated = result.tracks.find((track) => {
        const alias = aliases.get(track.path);
        return (
          alias?.fingerprints.includes(track.fingerprint) &&
          alias.fingerprints.some(
            (fingerprint) => `${alias.path}|${fingerprint}` === oldId,
          )
        );
      });
      tracks = result.tracks;
      libraryRevision++;
      if (queue) {
        const present = new Set(tracks.map(id));
        queue = sameDirectory ? queue.filter((key) => present.has(key)) : null;
        if (!queue?.length) queue = null;
      }
      index = result.index;
      handle = lastDirectoryHandle = newHandle;
      directory = name;
      current =
        migrated ||
        (sameDirectory
          ? tracks.find((track) => id(track) === oldId) || null
          : null);
      if (current && legacyCurrent?.id === oldId) legacyCurrent = null;
      if (!current) {
        ++loading;
        release();
      }
      // Keep unmatched favorites until their source files are imported.
      failed.clear();
      resetShuffle();
      busy = false;
      status = tracks.length ? "" : "emptyFolder";
      if (current && !audioURL)
        await select(current, restore ? false : wasPlaying, oldPosition);
      else if (!current && tracks.length)
        await select(playbackTracks()[0], false);
      if (token !== scanning || disposed) return;
      await migrateCollections(replacements);
      if (token !== scanning || disposed) return;
      persist();
      readingTags = true;
      emit();
      // Sequential optional tag work yields between files and never retains cover blobs.
      for (const track of tracks) {
        if (token !== scanning || disposed) return;
        try {
          const tags = await library.metadata(await track.getFile());
          if (token !== scanning || disposed) return;
          if (updateTags(track, tags)) emit();
        } catch {
          /* Missing tags are harmless. */
        }
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      readingTags = false;
      persist();
      emit();
      return true;
    } catch (error) {
      if (token !== scanning || disposed) return;
      busy = false;
      status = error.name === "AbortError" ? "cancelled" : "accessHint";
      emit();
      return false;
    }
  }
  function cancelScan() {
    ++scanning;
    busy = false;
    readingTags = false;
    status = "cancelled";
    emit();
  }
  function detachLibrary() {
    ++loading;
    pendingPosition = pendingPosition || audio.currentTime || 0;
    const currentId = current && id(current);
    release();
    tracks = tracks.map(({ getFile, file, handle, ...track }) => track);
    libraryRevision++;
    index.clear();
    handle = null;
    current = tracks.find((track) => id(track) === currentId) || null;
    status = "accessHint";
  }
  async function rescan(importResult) {
    if (disposed) return false;
    const token = ++scanning;
    try {
      const runtime = WorkTimeApp.services.runtimeFolder;
      const selected = await runtime.getDirectory("music");
      if (disposed || token !== scanning) return false;
      if (
        !(await scan(selected, [], runtime.state.name + "/music", true, token))
      )
        return false;
      if (disposed || token !== scanning) return false;
      const replacements = new Map();
      for (const item of importResult?.imported || []) {
        const previous = legacyTracks.find(
          (track) =>
            track.fingerprint === item.fingerprint &&
            (track.path === item.source ||
              item.source.endsWith("/" + track.path)),
        );
        const next = tracks.find((track) => track.path === item.target);
        if (!previous || !next) continue;
        if (id(previous) !== id(next)) replacements.set(id(previous), id(next));
        if (favorites.has(id(previous))) {
          favorites.add(id(next));
          if (id(previous) !== id(next)) favorites.delete(id(previous));
          libraryRevision++;
        }
        if (legacyCurrent?.id === id(previous) && !autoplayRequested) {
          await select(next, false, legacyCurrent.position);
          legacyCurrent = null;
        }
      }
      await migrateCollections(replacements);
      if (disposed || token !== scanning) return false;
      persist();
      emit();
      return true;
    } catch {
      if (disposed || token !== scanning) return false;
      busy = readingTags = false;
      // Missing authorization must not erase the saved library or playhead.
      detachLibrary();
      emit();
      return false;
    }
  }
  function forget() {
    ++scanning;
    ++loading;
    busy = false;
    readingTags = false;
    release();
    setSleep("off");
    handle = lastDirectoryHandle = null;
    directory = "";
    tracks = [];
    queue = null;
    libraryRevision++;
    index.clear();
    current = null;
    pendingPosition = 0;
    favorites.clear();
    failed.clear();
    history = [];
    historyAt = -1;
    bag = [];
    status = "chooseHint";
    persist(true);
    media();
    emit();
  }
  const handlers = {
    loadedmetadata() {
      if (current?.error) {
        delete current.error;
        libraryRevision++;
      }
      if (current) {
        failed.delete(id(current));
      }
      if (pendingPosition && Number.isFinite(audio.duration))
        audio.currentTime = Math.min(
          pendingPosition,
          Math.max(0, audio.duration - 0.01),
        );
      pendingPosition = 0;
      media();
      emit();
    },
    timeupdate() {
      if (!audio.seeking) sampleUsage();
      if (deadline && Date.now() >= deadline) expireSleep();
      const second = Math.floor(audio.currentTime);
      if (Math.abs(second - lastSavedSecond) >= 5) {
        lastSavedSecond = second;
        persist();
      }
      if (second !== lastPublishedSecond) {
        lastPublishedSecond = second;
        media();
        emit();
      }
    },
    play() {
      media();
      emit();
    },
    playing() {
      sampleUsage(true, !playingForUsage);
    },
    waiting() {
      sampleUsage(false);
    },
    seeking() {
      sampleUsage(false, true);
    },
    seeked() {
      sampleUsage(!audio.paused && audio.readyState >= 3, true);
    },
    pause() {
      sampleUsage(false, audio.seeking);
      persist();
      media();
      emit();
    },
    durationchange() {
      emit();
    },
    ratechange() {
      sampleUsage(playingForUsage, audio.seeking);
      media();
      emit();
    },
    error() {
      sampleUsage(false, audio.seeking);
      if (audio.getAttribute("src")) failCurrent();
    },
    ended() {
      sampleUsage(false);
      if (sleep === "track" || (deadline && Date.now() >= deadline))
        return expireSleep();
      if (mode === "one") {
        seek(0);
        void play();
      } else void advance();
    },
  };
  for (const [event, fn] of Object.entries(handlers))
    audio.addEventListener(event, fn);
  if ("mediaSession" in navigator)
    for (const [action, fn] of Object.entries({
      play: () => void play(),
      pause: () => {
        autoplayRequested = false;
        audio.pause();
      },
      previoustrack: () => void advance(true),
      nexttrack: () => void advance(),
      seekto: (event) => seek(event.seekTime),
      seekbackward: (event) =>
        seek(audio.currentTime - (event.seekOffset || 10)),
      seekforward: (event) =>
        seek(audio.currentTime + (event.seekOffset || 10)),
    })) {
      try {
        navigator.mediaSession.setActionHandler(action, fn);
      } catch {
        /* Optional action. */
      }
    }
  async function restore() {
    try {
      const value = await storage.read();
      legacyTracks =
        value.legacyTracks ||
        (value.runtimeLibrary ? [] : value.tracks || []).map(
          ({ path, fingerprint }) => ({
            path,
            fingerprint,
          }),
        );
      legacyCurrent = Object.hasOwn(value, "legacyCurrent")
        ? value.legacyCurrent
        : !value.runtimeLibrary && value.current
          ? { id: value.current, position: value.position || 0 }
          : null;
      if (disposed) return;
      directory = typeof value.directory === "string" ? value.directory : "";
      tracks = Array.isArray(value.tracks)
        ? value.tracks.filter(
            (track) =>
              typeof track.path === "string" &&
              typeof track.fingerprint === "string",
          )
        : [];
      libraryRevision++;
      favorites = new Set(
        Array.isArray(value.favorites) ? value.favorites : [],
      );
      mode = ["list", "order", "one", "shuffle"].includes(value.mode)
        ? value.mode
        : "list";
      audio.volume = Number.isFinite(value.volume)
        ? Math.max(0, Math.min(1, value.volume))
        : 0.7;
      audio.muted = Boolean(value.muted);
      audio.playbackRate = Number.isFinite(value.rate)
        ? Math.max(0.5, Math.min(2, value.rate))
        : 1;
      current = tracks.find((track) => id(track) === value.current) || null;
      pendingPosition = Math.max(0, Number(value.position) || 0);
      handle = null;
      if (tracks.length) status = "accessHint";
      emit();
      await rescan();
    } catch {
      storageIssue = true;
      emit();
    }
  }
  const ready = Promise.all([restore(), collectionsReady]);
  const runtimeChanged = () => {
    if (current)
      legacyCurrent = {
        id: id(current),
        position: pendingPosition || audio.currentTime || 0,
      };
    const history = new Map(legacyTracks.map((track) => [id(track), track]));
    for (const track of tracks)
      history.set(id(track), {
        path: track.path,
        fingerprint: track.fingerprint,
      });
    legacyTracks = [...history.values()];
    ++scanning;
    detachLibrary();
    if (
      directory !==
      WorkTimeApp.services.runtimeFolder.state.name + "/music"
    ) {
      current = null;
      tracks = [];
      queue = null;
      pendingPosition = 0;
    }
    emit();
    void ready.then(rescan);
  };
  if (typeof document !== "undefined")
    document.addEventListener("worktime:runtimefolderchange", runtimeChanged);
  function onPageHide() {
    sampleUsage(false, audio.seeking);
    persist(true);
  }
  function onPageShow() {
    sampleUsage(!audio.paused && !audio.seeking && audio.readyState >= 3, true);
    if (deadline && Date.now() >= deadline) expireSleep();
  }
  window.addEventListener("pagehide", onPageHide, true);
  window.addEventListener("pageshow", onPageShow);
  return {
    ready,
    snapshot,
    trackId: id,
    changeCollection,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    rescan,
    cancelScan,
    forget,
    async importFiles(files, options) {
      const result = await WorkTimeApp.services.runtimeFolder.importFiles(
        "music",
        files,
        options,
      );
      await rescan(result);
      return result;
    },
    select: startTrack,
    toggle() {
      if (audio.paused && !(status === "loading" && autoplayRequested)) {
        failed.clear();
        if (status === "loading" && !audioURL) autoplayRequested = true;
        else if (current?.error) void select(current, true, pendingPosition);
        else void play();
      } else {
        autoplayRequested = false;
        audio.pause();
        emit();
      }
    },
    previous() {
      failed.clear();
      void advance(true);
    },
    next() {
      failed.clear();
      void advance();
    },
    seek,
    volume(value) {
      audio.volume = Math.max(0, Math.min(1, Number(value)));
      audio.muted = false;
      persist();
      emit();
    },
    mute() {
      audio.muted = !audio.muted;
      persist();
      emit();
    },
    rate(value) {
      audio.playbackRate = Math.max(0.5, Math.min(2, Number(value)));
      persist();
    },
    mode(value) {
      if (["list", "order", "one", "shuffle"].includes(value)) {
        mode = value;
        resetShuffle();
        persist();
        emit();
      }
    },
    favorite(track) {
      const key = id(track);
      if (favorites.has(key)) favorites.delete(key);
      else favorites.add(key);
      libraryRevision++;
      persist();
      emit();
    },
    isFavorite(track) {
      return favorites.has(id(track));
    },
    setSleep,
    dispose() {
      if (disposed) return;
      if (typeof document !== "undefined")
        document.removeEventListener(
          "worktime:runtimefolderchange",
          runtimeChanged,
        );
      persist(true);
      ++loading;
      ++scanning;
      disposed = true;
      clearTimeout(sleepTimer);
      clearTimeout(saving);
      for (const [event, fn] of Object.entries(handlers))
        audio.removeEventListener(event, fn);
      release();
      usage?.close();
      listeners.clear();
      window.removeEventListener("pagehide", onPageHide, true);
      window.removeEventListener("pageshow", onPageShow);
      if ("mediaSession" in navigator) {
        for (const action of [
          "play",
          "pause",
          "previoustrack",
          "nexttrack",
          "seekto",
          "seekbackward",
          "seekforward",
        ])
          try {
            navigator.mediaSession.setActionHandler(action, null);
          } catch {
            /* Optional. */
          }
        navigator.mediaSession.metadata = null;
        navigator.mediaSession.playbackState = "none";
      }
    },
  };
};
