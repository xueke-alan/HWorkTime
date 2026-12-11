"use strict";
/** Game save validation, summaries and recoverable localStorage transactions. */
WorkTimeApp.services.gameArchive = (() => {
  const sudokuPuzzles = (group) => [
    ...group.puzzles,
    ...(group.legacyPuzzles || []),
  ];
  const TYPE = "worktime-games";
  const REVISION = "worktime.games.archive.revision.v1";
  const JOURNAL = "worktime.games.archive.journal.v1";
  const BACKUP = "worktime.games.archive.before.v1";
  const retired = "game-tile-meld";
  const isRetiredGame = (id) => id === retired;
  // BEGIN GENERATED GAME ARCHIVE REGISTRATIONS
  // prettier-ignore
  const declaredArchives = {"game-hanzi-search":{"storageKey":"worktime.games.hanzi-search.v1","trophies":[{"tier":"bronze","target":8,"requirementKey":"games.hanziSearch.trophyBronze"},{"tier":"silver","target":3,"requirementKey":"games.hanziSearch.trophySilver"},{"tier":"gold","target":9,"requirementKey":"games.hanziSearch.trophyGold"}]},"game-pocket-pet":{"storageKey":"worktime.games.pocket-pet.v1","aliases":{"game-tamaweb":"worktime.games.tamaweb.v1"}},"game-mine-survey":{"storageKey":"worktime.games.mine-survey.v1"},"game-mahjong":{"storageKey":"worktime.games.mahjong.v1"},"game-2048":{"storageKey":"worktime.games.2048.v1","trophies":[{"tier":"bronze","target":2048,"requirementKey":"games.puzzle.trophy"},{"tier":"silver","target":4096,"requirementKey":"games.puzzle.trophy"},{"tier":"gold","target":8192,"requirementKey":"games.puzzle.trophy"}]},"game-twenty-four":{"storageKey":"worktime.games.twenty-four.v1"},"game-gem-match":{"storageKey":"worktime.games.gem-match.v1"},"game-watermelon":{"storageKey":"worktime.games.watermelon.v1","trophies":[{"tier":"bronze","target":1000,"requirementKey":"games.watermelon.trophy"},{"tier":"silver","target":2000,"requirementKey":"games.watermelon.trophy"},{"tier":"gold","target":4000,"requirementKey":"games.watermelon.trophy"}],"achievementDatesKey":"worktime.games.watermelon.v1.achievement-dates"},"game-minesweeper":{"storageKey":"worktime.games.minesweeper.v1","trophies":[{"tier":"bronze","target":300,"requirementKey":"games.mine.trophyBronze"},{"tier":"silver","target":180,"requirementKey":"games.mine.trophySilver"},{"tier":"gold","target":120,"requirementKey":"games.mine.trophyGold"}]},"game-snake":{"storageKey":"worktime.games.snake.v1"},"game-tetris":{"storageKey":"worktime.games.tetris.v1","trophies":[{"tier":"bronze","target":10000,"requirementKey":"games.tetris.trophy"},{"tier":"silver","target":30000,"requirementKey":"games.tetris.trophy"},{"tier":"gold","target":100000,"requirementKey":"games.tetris.trophy"}]},"game-sudoku":{"storageKey":"worktime.games.sudoku.v1","trophies":[{"tier":"bronze","target":1,"requirementKey":"games.sudoku.trophyBronze"},{"tier":"silver","target":5,"requirementKey":"games.sudoku.trophySilver"},{"tier":"gold","target":15,"requirementKey":"games.sudoku.trophyGold"}]},"game-jump":{"storageKey":"worktime.games.jump.best.v1","trophies":[{"tier":"bronze","target":100,"requirementKey":"games.jump.trophy"},{"tier":"silver","target":300,"requirementKey":"games.jump.trophy"},{"tier":"gold","target":600,"requirementKey":"games.jump.trophy"}],"achievementDatesKey":"worktime.games.jump.best.v1.achievement-dates"},"game-ball-sort":{"storageKey":"worktime.games.ball-sort.v1"},"game-screw-sort":{"storageKey":"worktime.games.screw-sort.v1"},"game-bubble-shooter":{"storageKey":"worktime.games.bubble-shooter.v1"},"game-zuma":{"storageKey":"worktime.games.zuma.v1"},"game-sokoban":{"storageKey":"worktime.games.sokoban.v1","trophies":[{"tier":"bronze","target":20,"requirementKey":"games.sokoban.trophyBronze"},{"tier":"silver","target":60,"requirementKey":"games.sokoban.trophySilver"},{"tier":"gold","target":100,"requirementKey":"games.sokoban.trophyGold"}],"completionHistory":true},"game-link":{"storageKey":"worktime.games.link.v1"},"game-memory":{"storageKey":"worktime.games.memory.v1"},"game-spider-solitaire":{"storageKey":"worktime.games.spider-solitaire.v1"},"game-garden":{"storageKey":"worktime.games.garden.v1"},"game-tank":{"storageKey":"worktime.games.tank.v1"},"game-xiangqi":{"storageKey":"worktime.games.xiangqi.v1","completionHistory":true,"matchHistory":true},"game-chess":{"storageKey":"worktime.games.chess.v1","matchHistory":true},"game-gomoku":{"storageKey":"worktime.games.gomoku.v1","completionHistory":true,"matchHistory":true},"game-go":{"storageKey":"worktime.games.go.v1","matchHistory":true},"game-draughts":{"storageKey":"worktime.games.draughts.v1","matchHistory":true},"game-chinese-checkers":{"storageKey":"worktime.games.chinese-checkers.v1","matchHistory":true},"game-junqi":{"storageKey":"worktime.games.junqi.v1","matchHistory":true},"game-reversi":{"storageKey":"worktime.games.reversi.v1","matchHistory":true},"game-connect-four":{"storageKey":"worktime.games.connect-four.v1","matchHistory":true},"game-battleship":{"storageKey":"worktime.games.battleship.v1"},"game-sliding-puzzle":{"storageKey":"worktime.games.sliding-puzzle.v1"},"game-klotski":{"storageKey":"worktime.games.klotski.v1","completionHistory":true},"game-lights-out":{"storageKey":"worktime.games.lights-out.v1","completionHistory":true},"game-jungle":{"storageKey":"worktime.games.jungle.v1","trophies":[{"tier":"bronze","target":1,"requirementKey":"games.jungle.trophyBronze"},{"tier":"silver","target":2,"requirementKey":"games.jungle.trophySilver"},{"tier":"gold","target":3,"requirementKey":"games.jungle.trophyGold"}],"matchHistory":true},"game-ultimate-ttt":{"storageKey":"worktime.games.ultimate-ttt.v1","trophies":[{"tier":"bronze","target":1,"requirementKey":"games.uttt.trophyBronze"},{"tier":"silver","target":2,"requirementKey":"games.uttt.trophySilver"},{"tier":"gold","target":3,"requirementKey":"games.uttt.trophyGold"}],"matchHistory":true},"game-dots-and-boxes":{"storageKey":"worktime.games.dots-and-boxes.v1","matchHistory":true},"game-quoridor":{"storageKey":"worktime.games.quoridor.v1","matchHistory":true},"game-uno":{"storageKey":"worktime.games.uno.v1"},"game-paodekuai":{"storageKey":"worktime.games.paodekuai.v1"},"game-doudizhu":{"storageKey":"worktime.games.doudizhu.v1"},"game-rummikub":{"storageKey":"worktime.games.rummikub.v1"},"game-aeroplane":{"storageKey":"worktime.games.aeroplane.v1"},"game-breakout":{"storageKey":"worktime.games.breakout.v1"},"game-billiards":{"storageKey":"worktime.games.billiards.v1"},"game-akari":{"storageKey":"worktime.games.akari.v1"},"game-nonogram":{"storageKey":"worktime.games.nonogram.v1","trophies":[{"tier":"bronze","target":20,"requirementKey":"games.nonogram.trophyBronze"},{"tier":"silver","target":25,"requirementKey":"games.nonogram.trophySilver"},{"tier":"gold","target":30,"requirementKey":"games.nonogram.trophyGold"}]},"game-queens":{"storageKey":"worktime.games.queens.v1"},"game-shikaku":{"storageKey":"worktime.games.shikaku.v1"},"game-number-path":{"storageKey":"worktime.games.number-path.v1"}};
  // END GENERATED GAME ARCHIVE REGISTRATIONS
  const adapters = new Map(
    Object.entries(WorkTimeApp.data?.gameArchiveAdapters ?? {}),
  );
  const retiredHanziLevels = new Set(
    Object.entries({
      easy: "日目 土士 人入 白百 王玉 千干 刀力 牛午 兔免 犬太",
      medium: "摧催 拨拔 洒酒 折拆 戊戌 申甲 祸锅 眨贬 钓钩 评坪",
      hard: "已己巳 未末朱 晴睛清 辩辨辫 峰锋蜂 俏悄峭 篮蓝监 涂途徐 锡踢惕 待侍持",
      expert: "缘椽 誊誉 镜境 蓬篷 歉谦 驶使 楫辑 箱霜 措惜",
      master: "瀚翰 焰馅陷 澡躁燥 赡瞻檐 踪棕综 碑牌脾 砺厉励 谴遣缱 概慨溉",
      grandmaster:
        "戍戌戊戎 荼茶余 狼狠很恨 限垠银眼 解懈邂蟹 濡孺儒嚅 辐幅福蝠 魄魂魁魏 簿薄博搏",
    }).flatMap(([id, groups]) =>
      groups.split(" ").map((group) => id + "-" + group),
    ),
  );
  const keys = Object.freeze(
    Object.fromEntries(
      Object.entries(declaredArchives).flatMap(
        ([id, { storageKey, aliases }]) => [
          [id, storageKey],
          ...Object.entries(aliases ?? {}),
        ],
      ),
    ),
  );
  const plain = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  const scoreDateKeys = Object.freeze(
    Object.fromEntries(
      Object.entries(declaredArchives)
        .filter(([, value]) => value.achievementDatesKey)
        .map(([id, value]) => [id, value.achievementDatesKey]),
    ),
  );
  const storageKeys = Object.freeze([
    ...Object.values(keys),
    ...Object.values(scoreDateKeys),
  ]);
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const integer = (n, max = Number.MAX_SAFE_INTEGER) =>
    Number.isSafeInteger(n) && n >= 0 && n <= max;
  const hanziTrophyLevels = {
    bronze: ["expert-shake"],
    silver: ["creative-number", "creative-letter", "creative-emoji"],
    gold: ["grandmaster-shake"],
  };
  const trophiesFor = (id) => declaredArchives[id]?.trophies ?? [];
  function achievementTiers(id, value) {
    return Array.isArray(value)
      ? trophiesFor(id)
          .map(({ tier }) => tier)
          .filter((tier) => value.includes(tier))
      : [];
  }
  function achievementDates(id, value) {
    if (!plain(value)) return {};
    return Object.fromEntries(
      trophiesFor(id)
        .map(({ tier }) => [tier, value[tier]])
        .filter(([, date]) => integer(date, 8640000000000000) && date > 0),
    );
  }
  function earnedAchievements(id, values) {
    if (id === "game-minesweeper")
      return trophiesFor(id)
        .filter(({ target }) =>
          values.some(
            (value) =>
              Number.isFinite(value) && value >= 0 && value <= target * 1000,
          ),
        )
        .map(({ tier }) => tier);
    const reached = Math.max(0, ...values);
    return trophiesFor(id)
      .filter(({ target }) => reached >= target)
      .map(({ tier }) => tier);
  }
  function parseJSON(text) {
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  }
  function archiveScoreDates(games, dates) {
    const result = {};
    if (!plain(dates)) return result;
    for (const id of Object.keys(scoreDateKeys)) {
      if (!Object.hasOwn(games, id)) continue;
      const unlocked = earnedAchievements(id, [games[id]]);
      const validDates = Object.fromEntries(
        Object.entries(achievementDates(id, dates[id])).filter(([tier]) =>
          unlocked.includes(tier),
        ),
      );
      if (Object.keys(validDates).length) result[id] = validDates;
    }
    return result;
  }
  function aiMatchAchievements(id, save) {
    const rules =
      id === "game-jungle"
        ? WorkTimeApp.games.jungleRules
        : WorkTimeApp.games.ultimateTttRules;
    if (save?.version !== 1 || !rules) return [];
    const values = [
      save.state,
      ...(save.matchHistory || []).map(({ config, path }) => ({
        ...config,
        path,
      })),
    ].map((config) => {
      if (config?.mode !== "ai") return 0;
      const restored = rules.restore({ version: 1, state: config });
      if (!restored) return 0;
      const state = rules.replay(config.path, config.chain);
      return state.status === "won" && state.winner === config.human
        ? ["easy", "normal", "hard"].indexOf(config.difficulty) + 1
        : 0;
    });
    return earnedAchievements(id, values);
  }
  function sudokuAchievements(save) {
    const groups = WorkTimeApp.data.sudoku?.groups;
    if (save?.version !== 1 || !groups?.length) return [];
    const categories = new Map();
    for (const group of groups) {
      const classic = ["easy", "medium", "hard", "expert"].includes(group.id);
      const category = classic ? "classic" : group.id;
      if (!categories.has(category)) categories.set(category, new Map());
      const entries = categories.get(category);
      for (const puzzle of sudokuPuzzles(group)) {
        const record = save.completed?.[puzzle.id];
        if (
          !record ||
          record.hints !== 0 ||
          !Number.isFinite(record.elapsed) ||
          record.elapsed < 0 ||
          record.elapsed > 315360000
        )
          continue;
        entries.set(
          puzzle.id,
          (classic && ["hard", "expert"].includes(group.id)) ||
            puzzle.difficulty === "hard",
        );
      }
    }
    const counts = [...categories.values()].map((entries) => ({
      total: entries.size,
      hard: [...entries.values()].filter(Boolean).length,
    }));
    const gold = counts.every(({ total, hard }) => total >= 15 || hard >= 3);
    const silver = counts.every(({ total, hard }) => total >= 5 || hard >= 1);
    const bronze = counts.some(({ hard }) => hard >= 1);
    // Higher trophies also grant any lower tiers that have not been earned.
    return achievementTiers(
      "game-sudoku",
      gold
        ? ["bronze", "silver", "gold"]
        : silver
          ? ["bronze", "silver"]
          : bronze
            ? ["bronze"]
            : [],
    );
  }
  const sokobanCompletionCache = new WeakMap();
  function sokobanAchievements(save) {
    const bank = WorkTimeApp.data.sokoban;
    const rules = WorkTimeApp.games.sokobanRules;
    if (save?.version !== 1 || !bank || !rules) return [];
    const completed = new Set();
    for (const level of bank.levels) {
      const path = save.completed?.[level.id]?.path;
      if (typeof path !== "string") continue;
      let cached = sokobanCompletionCache.get(level);
      if (!cached || cached.path !== path) {
        const map = rules.parse(level);
        const state = rules.restore(map, { path });
        cached = { path, won: !!state && rules.won(map, state) };
        sokobanCompletionCache.set(level, cached);
      }
      if (cached.won) completed.add(level.id);
    }
    const counts = bank.chapters.map(
      ({ start, count }) =>
        bank.levels
          .slice(start, start + count)
          .filter(({ id }) => completed.has(id)).length,
    );
    return achievementTiers("game-sokoban", [
      ...(completed.size >= 20 &&
      counts.slice(2).reduce((a, b) => a + b, 0) >= 5
        ? ["bronze"]
        : []),
      ...(completed.size >= 60 && counts.slice(3).every((count) => count >= 5)
        ? ["silver"]
        : []),
      ...(completed.size >= 100 && counts.slice(4).every((count) => count >= 10)
        ? ["gold"]
        : []),
    ]);
  }
  function hanziAchievements(bestTimes) {
    if (!plain(bestTimes)) return [];
    return trophiesFor("game-hanzi-search")
      .filter(({ tier, target }) => {
        const maxTime = target * 1000 - (tier === "silver" ? 1 : 0);
        return hanziTrophyLevels[tier].every((level) =>
          integer(bestTimes[level], maxTime),
        );
      })
      .map(({ tier }) => tier);
  }
  const puzzleAchievements = {
    "game-sudoku": sudokuAchievements,
    "game-sokoban": sokobanAchievements,
  };
  function gameDefinition(id) {
    return WorkTimeApp.games.resources?.().find((game) => game.id === id);
  }
  function puzzleTrophyState(id, save) {
    const adapter = adapters.get(id);
    if (!adapter?.trophyState) return;
    const state = adapter.trophyState(save, {
      definition: gameDefinition(id),
      trophies: trophiesFor(id),
      plain,
      integer,
    });
    state.achievementDates = achievementDates(id, state.achievementDates);
    return state;
  }
  function earnedPuzzleTiers(id, save) {
    return puzzleAchievements[id]?.(save) ?? [];
  }
  function readAchievementTiers(id, text) {
    try {
      const save = JSON.parse(text);
      if (Object.hasOwn(scoreDateKeys, id))
        return integer(save) ? earnedAchievements(id, [save]) : [];
      if (id === "game-hanzi-search")
        return plain(save) && (save.version === undefined || save.version === 1)
          ? hanziAchievements(save.bestTimes)
          : [];
      return save?.version === 1
        ? achievementTiers(id, [
            ...(Array.isArray(save.achievements) ? save.achievements : []),
            ...earnedPuzzleTiers(id, save),
          ])
        : [];
    } catch {
      return [];
    }
  }
  function fail(code, game = "") {
    const error = Error(code);
    error.code = code;
    error.game = game;
    throw error;
  }
  function requireValue(condition, id) {
    if (!condition) fail("invalid", id);
  }
  function fields(value, names) {
    return Object.fromEntries(
      names
        .filter((name) => Object.hasOwn(value, name))
        .map((name) => [name, clone(value[name])]),
    );
  }
  const newMatchSession = (recorded = false) => ({
    id: window.crypto.randomUUID(),
    recorded,
  });
  function mergeMatches(a = [], b = []) {
    return [
      ...new Map([...a, ...b].map((record) => [record.id, record])).values(),
    ]
      .sort((x, y) => y.finishedAt - x.finishedAt || y.id.localeCompare(x.id))
      .slice(0, 10);
  }
  function restoreRecordedMatch(id, config, path) {
    const G = WorkTimeApp.games,
      match = { ...config, path };
    if (id === "game-chess") return G.chessRules.restoreMatch(match);
    if (id === "game-xiangqi") return G.xiangqiRules.restoreMatch(match);
    if (id === "game-gomoku") {
      if (config.mode !== "online") return G.gomokuRules.restoreMatch(match);
      if (
        ![1, 2].includes(config.human) ||
        typeof config.forbidden !== "boolean"
      )
        return null;
      return G.gomokuRules.restoreDuel(path, config.forbidden, config.human);
    }
    if (id === "game-go") return G.goRules.restoreMatch(match);
    if (id === "game-draughts") return G.draughtsRules.restoreMatch(match);
    if (id === "game-junqi") return G.junqiRules.restoreMatch(match);
    if (id === "game-reversi") return G.reversiRules.restoreMatch(match);
    if (id === "game-connect-four")
      return G.connectFourRules.restoreMatch(match);
    if (id === "game-chinese-checkers")
      return G.chineseCheckersRules.restoreMatch(match);
    if (id === "game-dots-and-boxes") return G.dotsRules.restoreMatch(match);
    if (id === "game-quoridor") return G.quoridorRules.restoreMatch(match);
    const rules = id === "game-jungle" ? G.jungleRules : G.ultimateTttRules;
    if (!rules.restore({ version: 1, state: match })) return null;
    return rules.replay(path, config.chain);
  }
  function matchWinner(id, state, config) {
    if (!state || !["won", "lost"].includes(state.status)) return 0;
    if (id === "game-xiangqi")
      return (state.status === "won") === config.humanRed ? 1 : -1;
    if (id === "game-gomoku")
      return state.status === "won" ? config.human : 3 - config.human;
    return state.winner;
  }
  function normalizeMatches(id, input) {
    requireValue(Array.isArray(input) && input.length <= 10, id);
    return mergeMatches(
      input.map((record) => {
        requireValue(
          plain(record) &&
            typeof record.id === "string" &&
            record.id.length > 0 &&
            record.id.length <= 128 &&
            integer(record.finishedAt, 8640000000000000) &&
            plain(record.config) &&
            Array.isArray(record.path),
          id,
        );
        const state = restoreRecordedMatch(id, record.config, record.path);
        const winner = matchWinner(id, state, record.config);
        requireValue(
          (winner !== 0 ||
            (([
              "game-junqi",
              "game-draughts",
              "game-reversi",
              "game-chess",
              "game-dots-and-boxes",
              "game-connect-four",
            ].includes(id) ||
              (id === "game-gomoku" && record.config.mode === "online")) &&
              state?.status === "draw")) &&
            (record.winner === undefined || record.winner === winner),
          id,
        );
        const names =
          id === "game-chess"
            ? ["difficulty", "human", "undosRemaining"]
            : id === "game-xiangqi"
              ? [
                  "difficulty",
                  "humanRed",
                  "handicaps",
                  "undosRemaining",
                  "initialBoard",
                ]
              : id === "game-gomoku"
                ? record.config.mode === "online"
                  ? ["mode", "human", "forbidden"]
                  : ["difficulty", "human", "forbidden"]
                : [
                    "mode",
                    "difficulty",
                    "human",
                    ...(id === "game-junqi" ? ["seed"] : []),
                    ...(id === "game-ultimate-ttt" ? ["chain"] : []),
                    ...(id === "game-chinese-checkers" ? ["players"] : []),
                    ...(["game-go", "game-dots-and-boxes"].includes(id)
                      ? ["size"]
                      : []),
                  ];
        return {
          ...fields(record, ["id", "finishedAt", "path"]),
          config: fields(record.config, names),
          winner,
        };
      }),
    );
  }
  function recordMatch(save, id, config, path) {
    save.matchSession ||= newMatchSession();
    if (save.matchHistory?.some((record) => record.id === save.matchSession.id))
      save.matchSession.recorded = true;
    if (save.matchSession.recorded) return;
    const state = restoreRecordedMatch(id, config, path);
    if (
      !matchWinner(id, state, config) &&
      !(
        [
          "game-junqi",
          "game-draughts",
          "game-reversi",
          "game-chess",
          "game-dots-and-boxes",
          "game-connect-four",
        ].includes(id) && state?.status === "draw"
      )
    )
      return;
    const [record] = normalizeMatches(id, [
      { id: save.matchSession.id, finishedAt: Date.now(), config, path },
    ]);
    save.matchHistory = mergeMatches([record], save.matchHistory);
    save.matchSession.recorded = true;
  }
  function mergeHistory(a = {}, b = {}) {
    return Object.fromEntries(
      [...new Set([...Object.keys(a), ...Object.keys(b)])].map((level) => [
        level,
        [
          ...new Map(
            [...(a[level] || []), ...(b[level] || [])].map((record) => [
              record.id,
              record,
            ]),
          ).values(),
        ]
          .sort(
            (x, y) => y.finishedAt - x.finishedAt || y.id.localeCompare(x.id),
          )
          .slice(0, 3),
      ]),
    );
  }
  function addCompletion(save, level, path) {
    const record = {
      id: window.crypto.randomUUID(),
      finishedAt: Date.now(),
      path: typeof path === "string" ? path : clone(path),
    };
    save.completionHistory = mergeHistory(
      { [level]: [record] },
      save.completionHistory,
    );
  }
  function normalizeHistory(id, input = {}) {
    requireValue(plain(input), id);
    const bank =
      id === "game-klotski"
        ? [
            ...WorkTimeApp.data.klotski,
            ...(WorkTimeApp.data.klotskiRetired || []),
          ]
        : id === "game-sokoban"
          ? WorkTimeApp.data.sokoban.levels
          : id === "game-lights-out"
            ? [
                ...WorkTimeApp.data.lightsOut,
                ...(WorkTimeApp.data.lightsOutRetired || []),
              ]
            : id === "game-gomoku"
              ? [
                  ...WorkTimeApp.data.gomoku,
                  ...(WorkTimeApp.data.gomokuRetired || []),
                ]
              : [
                  ...WorkTimeApp.data.xiangqi,
                  ...(WorkTimeApp.data.xiangqiRetired || []),
                ];
    const G = WorkTimeApp.games;
    const result = {};
    for (const [levelId, records] of Object.entries(input)) {
      const level = bank.find((value) => value.id === levelId);
      requireValue(level && Array.isArray(records) && records.length <= 3, id);
      result[levelId] = records.map((record) => {
        requireValue(
          plain(record) &&
            typeof record.id === "string" &&
            record.id.length > 0 &&
            record.id.length <= 128 &&
            integer(record.finishedAt, 8640000000000000),
          id,
        );
        let won = false;
        if (id === "game-klotski") {
          const state = G.klotskiRules.replay(level, record.path);
          won = state && G.klotskiRules.won(state);
        } else if (id === "game-sokoban") {
          const map = G.sokobanRules.parse(level);
          const state = G.sokobanRules.restore(map, record);
          won = state && G.sokobanRules.won(map, state);
        } else if (id === "game-lights-out") {
          requireValue(
            Array.isArray(record.path) && record.path.length <= 100000,
            id,
          );
          const state = G.lightsOutRules.create(level);
          won =
            record.path.every((index) =>
              G.lightsOutRules.move(state, index, level.size),
            ) && G.lightsOutRules.won(state.board);
        } else {
          const state = (
            id === "game-gomoku" ? G.gomokuRules : G.xiangqiRules
          ).restore(level, record.path);
          won = state?.status === "won";
        }
        requireValue(won, id);
        return fields(record, ["id", "finishedAt", "path"]);
      });
    }
    return mergeHistory(result);
  }
  function normalize(id, input) {
    const result = normalizeBase(id, input);
    if (trophiesFor(id).length && plain(input?.achievementDates))
      result.achievementDates = achievementDates(id, input.achievementDates);
    if (id === "game-hanzi-search") return result;
    if (trophiesFor(id).length && Object.hasOwn(input, "achievements")) {
      const achievements = achievementTiers(id, input.achievements);
      requireValue(
        Array.isArray(input.achievements) &&
          achievements.length === input.achievements.length,
        id,
      );
      result.achievements = achievements;
    }
    const state = puzzleTrophyState(id, input);
    if (state) Object.assign(result, state);
    const puzzleTiers = earnedPuzzleTiers(id, result);
    if (puzzleTiers.length)
      result.achievements = achievementTiers(id, [
        ...(result.achievements || []),
        ...puzzleTiers,
      ]);
    if (
      declaredArchives[id]?.completionHistory &&
      input.completionHistory !== undefined
    )
      result.completionHistory = normalizeHistory(id, input.completionHistory);
    if (declaredArchives[id]?.matchHistory) {
      if (input.matchHistory !== undefined)
        result.matchHistory = normalizeMatches(id, input.matchHistory);
      if (input.matchSession !== undefined) {
        requireValue(
          plain(input.matchSession) &&
            typeof input.matchSession.id === "string" &&
            input.matchSession.id.length > 0 &&
            input.matchSession.id.length <= 128 &&
            typeof input.matchSession.recorded === "boolean",
          id,
        );
        result.matchSession = fields(input.matchSession, ["id", "recorded"]);
        if (
          result.matchHistory?.some(
            (record) => record.id === result.matchSession.id,
          )
        )
          result.matchSession.recorded = true;
      }
    }
    if (["game-ultimate-ttt", "game-jungle"].includes(id)) {
      const earned = aiMatchAchievements(id, result);
      if (earned.length)
        result.achievements = achievementTiers(id, [
          ...(result.achievements || []),
          ...earned,
        ]);
    }
    return result;
  }
  function normalizeBase(id, input) {
    requireValue(Object.hasOwn(keys, id), id);
    if (id === "game-zuma") {
      const progress = WorkTimeApp.games.zumaRules.restoreProgress(input);
      requireValue(progress, id);
      return progress;
    }
    if (["game-jump", "game-breakout", "game-watermelon"].includes(id)) {
      requireValue(integer(input), id);
      return input;
    }
    requireValue(plain(input), id);
    if (id === "game-pocket-pet" || id === "game-tamaweb") {
      const rules = WorkTimeApp.games.pocketPetRules;
      requireValue(
        id === "game-pocket-pet" ? rules.legacy(input) : rules.restore(input),
        id,
      );
      return input;
    }
    if (Object.hasOwn(input, "version") && input.version !== 1)
      fail("version", id);
    const G = WorkTimeApp.games;
    let result;
    const adapter = adapters.get(id);
    if (adapter) {
      result = adapter.restore(input, G);
      requireValue(result, id);
      return result;
    }
    if (id === "game-mine-survey") {
      result = G.mineSurveyRules.normalizeProfile(input);
      requireValue(result, id);
      return result;
    }
    if (id === "game-hanzi-search") {
      const { bestTimes } = input;
      requireValue(plain(bestTimes), id);
      const levelIds = new Set([
        ...G.hanziSearchRules.levels.map((level) => level.id),
        ...retiredHanziLevels,
      ]);
      requireValue(
        Object.entries(bestTimes).every(
          ([level, time]) => levelIds.has(level) && integer(time),
        ),
        id,
      );
      return { version: 1, bestTimes: { ...bestTimes } };
    }
    if (id === "game-twenty-four") {
      result = G.twentyFourRules.restore(input);
      requireValue(result, id);
      return result;
    }
    if (id === "game-gem-match") {
      result = G.gemMatchRules.restore(input);
      requireValue(result, id);
      return result;
    }
    if (id === "game-battleship") {
      const state = G.battleshipRules.restore(input.state);
      requireValue(state, id);
      return { version: 1, state: G.battleshipRules.encode(state) };
    }
    if (id === "game-paodekuai" || id === "game-doudizhu") {
      requireValue(G.pokerRules.restore(id.slice(5), input), id);
      return fields(input, [
        "version",
        "seed",
        "actions",
        "history",
        "status",
        "matchMode",
        "openingRating",
        "rating",
      ]);
    }
    if (id === "game-spider-solitaire") {
      result = G.spiderRules.restore(input);
      requireValue(result, id);
      return G.spiderRules.encode(result);
    }
    if (id === "game-memory") {
      result = G.memoryRules.restore(input);
      requireValue(result, id);
      return result;
    }
    if (id === "game-mahjong") {
      result = G.mahjongRules.restoreArchive(input);
      requireValue(result, id);
      return result;
    }
    if (id === "game-billiards") {
      result = G.billiardsRules.restore(input.state);
      if (input.challenges !== undefined) {
        const challenges = G.billiardsChallenges.restore(input.challenges);
        requireValue(challenges && (result || input.state === null), id);
        return { version: 1, state: result, challenges };
      }
      requireValue(result, id);
      return { version: 1, state: result };
    }
    if (id === "game-bubble-shooter") {
      requireValue(integer(input.best), id);
      if (input.campaign !== undefined) {
        const campaign = G.bubbleShooterRules.restoreCampaign(input.campaign);
        requireValue(campaign, id);
        return { version: 1, best: input.best, campaign };
      }
      return { version: 1, best: input.best };
    }
    if (id === "game-klotski") {
      result = G.klotskiRules.restore(input);
      requireValue(result, id);
      return result;
    }
    if (id === "game-aeroplane") {
      result = G.aeroplaneRules.restore(input.state);
      requireValue(result, id);
      return { version: 1, state: result };
    }
    if (id === "game-rummikub") {
      const { rummikubRules: rules, rummikubGrid: grid } = G;
      result = rules.restore(input.state);
      requireValue(result, id);
      const legacyLayout = input.layoutVersion === undefined;
      requireValue(
        legacyLayout || input.layoutVersion === grid.layoutVersion,
        id,
      );
      const layout = grid.restore(input.layout, result.board, legacyLayout);
      requireValue(layout, id);
      const rackLayout = grid.restoreRackLayout(
        input.rackLayout,
        result.hands[0],
      );
      const active = !rules.finished(result) && !rules.checking(result);
      const draft =
        input.draft === undefined
          ? null
          : active &&
            result.turn === 0 &&
            grid.restoreDraft(
              input.draft,
              layout,
              result.hands[0],
              result.opened[0],
              legacyLayout,
            );
      requireValue(input.draft === undefined || draft, id);
      const choice = input.draftChoice;
      if (choice !== undefined) {
        const options =
          draft && rules.playOptions(rules.view(result), grid.groups(draft));
        requireValue(
          options?.length > 1 && integer(choice, options.length - 1),
          id,
        );
      }
      const clock = input.clock;
      const timed = active && result.timed;
      requireValue(
        timed
          ? plain(clock) &&
              integer(clock.remaining, rules.turnLimit) &&
              (clock.deadline === null || integer(clock.deadline))
          : clock === undefined,
        id,
      );
      return {
        version: 1,
        state: result,
        layoutVersion: grid.layoutVersion,
        layout: grid.ordered(layout),
        ...(rackLayout ? { rackLayout } : {}),
        ...(draft ? { draft: grid.ordered(draft) } : {}),
        ...(choice === undefined ? {} : { draftChoice: choice }),
        ...(timed ? { clock: fields(clock, ["remaining", "deadline"]) } : {}),
      };
    }
    if (id === "game-uno") {
      requireValue(
        input.countdownPending === undefined ||
          typeof input.countdownPending === "boolean",
        id,
      );
      const countdown =
        input.countdownPending === undefined
          ? {}
          : { countdownPending: input.countdownPending };
      if (input.state === null) {
        requireValue(
          input.match === undefined && input.profile !== undefined,
          id,
        );
        const profile = G.unoRanking.restoreProfile(input.profile);
        requireValue(profile, id);
        return { version: 1, state: null, profile, ...countdown };
      }
      result = G.unoRules.restore(input.state);
      requireValue(result, id);
      // Preserve the legacy shape until a profile or match is actually written.
      if (input.profile === undefined && input.match === undefined)
        return { version: 1, state: result, ...countdown };
      const profile = G.unoRanking.restoreProfile(input.profile);
      requireValue(profile, id);
      const match =
        input.match === undefined
          ? null
          : G.unoRanking.restoreMatch(input.match, result, profile);
      requireValue(input.match === undefined || match, id);
      return {
        version: 1,
        state: result,
        profile,
        ...(match ? { match } : {}),
        ...countdown,
      };
    }

    if (id === "game-lights-out") {
      result = G.lightsOutRules.restore(input);
      requireValue(result, id);
      return result;
    }
    if (id === "game-screw-sort") {
      result = G.screwSortRules.restore(input);
      requireValue(result, id);
      return result;
    }
    if (id === "game-ball-sort") {
      result = G.ballSortRules.restore(input);
      requireValue(result, id);
      return result;
    }
    if (id === "game-tetris") {
      result = G.tetrisRules.restore(input);
      requireValue(result, id);
      return result;
    }
    if (id === "game-sliding-puzzle") {
      result = G.slidingPuzzleRules.restore(input);
      requireValue(result, id);
      return result;
    }
    if (id === "game-chess") {
      const state = G.chessRules.restoreMatch(input.state);
      requireValue(state, id);
      return {
        version: 1,
        state: fields(input.state, [
          "difficulty",
          "human",
          "undosRemaining",
          "path",
        ]),
        status: state.status,
      };
    }
    if (id === "game-draughts") {
      const bank = WorkTimeApp.data.draughts,
        rules = G.draughtsRules;
      const level = bank.find((l) => l.id === input.puzzle);
      requireValue(input.puzzle == null || level, id);
      const match = input.state;
      requireValue(match == null || rules.restoreMatch(match), id);
      requireValue(match || level, id);
      requireValue(plain(input.solved ?? {}), id);
      const solved = {};
      for (const [key, record] of Object.entries(input.solved ?? {})) {
        const entry = bank.find((l) => l.id === key);
        requireValue(
          entry &&
            plain(record) &&
            rules.solved(entry, record.path) &&
            integer(record.finishedAt, 8640000000000000),
          id,
        );
        solved[key] = fields(record, ["path", "finishedAt"]);
      }
      const path = input.puzzlePath ?? [];
      requireValue(
        Array.isArray(path) &&
          (!path.length || (level && rules.solved(level, path))),
        id,
      );
      return {
        version: 1,
        state: match
          ? fields(match, ["mode", "human", "difficulty", "path"])
          : null,
        puzzle: level?.id ?? null,
        puzzlePath: clone(path),
        solved,
      };
    }
    if (id === "game-go") {
      const state = G.goRules.restoreMatch(input.state);
      requireValue(state, id);
      return {
        version: 1,
        state: fields(input.state, [
          "size",
          "mode",
          "difficulty",
          "human",
          "path",
        ]),
        status: state.status,
      };
    }
    if (
      id === "game-junqi" ||
      id === "game-reversi" ||
      id === "game-chinese-checkers" ||
      id === "game-connect-four"
    ) {
      const state = restoreRecordedMatch(id, input.state, input.state?.path);
      requireValue(state, id);
      return {
        version: 1,
        state: fields(input.state, [
          "mode",
          "difficulty",
          "human",
          "path",
          ...(id === "game-junqi" ? ["seed"] : []),
          ...(id === "game-chinese-checkers" ? ["players"] : []),
        ]),
        status: state.status,
      };
    }
    if (id === "game-ultimate-ttt") {
      result = G.ultimateTttRules.restore(input);
      requireValue(result, id);
      return result;
    }
    if (id === "game-dots-and-boxes") {
      const state = G.dotsRules.restoreMatch(input.state);
      requireValue(state, id);
      return {
        version: 1,
        state: fields(input.state, [
          "size",
          "mode",
          "human",
          "difficulty",
          "path",
        ]),
        status: state.status,
      };
    }
    if (id === "game-quoridor") {
      const state = G.quoridorRules.restoreMatch(input.state);
      requireValue(state, id);
      return {
        version: 1,
        state: fields(input.state, ["mode", "human", "difficulty", "path"]),
        status: state.status,
      };
    }
    if (id === "game-jungle") {
      result = G.jungleRules.restore(input);
      requireValue(result, id);
      return result;
    }
    if (["game-2048", "game-minesweeper", "game-snake"].includes(id)) {
      const rules =
        id === "game-2048"
          ? G.rules2048
          : id === "game-snake"
            ? G.snakeRules
            : G.minesweeperRules;
      if (id === "game-snake") {
        requireValue(
          plain(input.best) &&
            Object.keys(G.snakeRules.modes).every((m) =>
              integer(input.best[m]),
            ),
          id,
        );
      }
      result = rules.restore(input);
      requireValue(result, id);
      result.version = 1;
      if (id === "game-snake") {
        result.state = fields(result.state, [
          "mode",
          "columns",
          "rows",
          "body",
          "direction",
          "food",
          "bonus",
          "alternative",
          "score",
          "eaten",
          "ticks",
          "combo",
          "status",
        ]);
        for (const name of ["food", "alternative", "bonus"])
          if (result.state[name])
            result.state[name] = fields(
              result.state[name],
              name === "bonus" ? ["x", "y", "ttl", "duration"] : ["x", "y"],
            );
        result.state.body = result.state.body.map((cell) =>
          fields(cell, ["x", "y"]),
        );
      }
      return result;
    }
    if (id === "game-tank") {
      requireValue(integer(input.best), id);
      requireValue(
        input.custom == null ||
          (Array.isArray(input.custom) &&
            input.custom.length === 2704 &&
            input.custom.every((v) => integer(v, 5))),
        id,
      );
      requireValue(
        input.muted === undefined || typeof input.muted === "boolean",
        id,
      );
      return {
        best: input.best,
        custom: input.custom == null ? null : [...input.custom],
        ...(input.muted === undefined ? {} : { muted: input.muted }),
      };
    }
    if (id === "game-link") {
      requireValue(
        plain(input.best) &&
          ["zen", "quest", "tide"].every((m) =>
            integer(input.best[m], 10000000),
          ),
        id,
      );
      const state =
        input.state === null ? null : G.linkRules.restore(input.state);
      requireValue(input.state === null || state, id);
      return { state, best: fields(input.best, ["zen", "quest", "tide"]) };
    }
    requireValue(input.version === 1, id);
    if (id === "game-xiangqi" || id === "game-gomoku") {
      const gomoku = id === "game-gomoku";
      const levels = new Map(
        [
          ...(gomoku ? WorkTimeApp.data.gomoku : WorkTimeApp.data.xiangqi),
          ...(gomoku
            ? (WorkTimeApp.data.gomokuRetired ?? [])
            : (WorkTimeApp.data.xiangqiRetired ?? [])),
        ].map((level) => [level.id, level]),
      );
      const result = {
        version: 1,
        current: input.current ?? null,
        drafts: {},
        completed: {},
      };
      requireValue(result.current === null || levels.has(result.current), id);
      for (const kind of ["drafts", "completed"]) {
        requireValue(plain(input[kind]), id);
        for (const [level, value] of Object.entries(input[kind])) {
          const entry = levels.get(level);
          const restored =
            entry &&
            plain(value) &&
            (gomoku ? G.gomokuRules : G.xiangqiRules).restore(
              entry,
              value.path,
            );
          const legacyStalemate =
            !gomoku &&
            kind === "drafts" &&
            restored?.status === "won" &&
            restored.outcome === "stalemate";
          requireValue(
            restored &&
              (legacyStalemate ||
                (restored.status === "won") === (kind === "completed")),
            id,
          );
          result[legacyStalemate ? "completed" : kind][level] = {
            path: [...(gomoku ? restored.path : value.path)],
          };
        }
      }
      if (gomoku) {
        requireValue(
          input.forbidden === undefined || typeof input.forbidden === "boolean",
          id,
        );
        result.forbidden = input.forbidden ?? false;
      }
      if (gomoku && input.match != null) {
        requireValue(G.gomokuRules.restoreMatch(input.match), id);
        result.match = {
          forbidden: input.match.forbidden ?? false,
          difficulty: input.match.difficulty,
          human: input.match.human,
          path: [...input.match.path],
        };
      }
      if (!gomoku && input.match != null) {
        requireValue(G.xiangqiRules.restoreMatch(input.match), id);
        result.match = fields(input.match, [
          "difficulty",
          "humanRed",
          "handicaps",
          "undosRemaining",
          "initialBoard",
          "path",
        ]);
      }
      return fixSelection(id, result);
    }
    if (id === "game-garden") {
      const state = G.gardenRules.restore(input.state);
      const previous =
        input.previous == null ? null : G.gardenRules.restore(input.previous);
      requireValue(state && (input.previous == null || previous), id);
      requireValue(
        Array.isArray(input.records) &&
          input.records.length <= G.gardenRules.levelCount &&
          input.records.every((n) => integer(n, 3)),
        id,
      );
      requireValue(
        !previous ||
          (previous.level === state.level &&
            previous.seed === state.seed &&
            previous.layoutVersion === state.layoutVersion &&
            previous.moves + 1 === state.moves &&
            previous.undoLeft === state.undoLeft),
        id,
      );
      return {
        version: 1,
        state,
        previous,
        records: Array.from(
          { length: G.gardenRules.levelCount },
          (_, index) => input.records[index] ?? 0,
        ),
      };
    }
    const sudoku = id === "game-sudoku";
    const bank = sudoku
      ? WorkTimeApp.data.sudoku.groups.flatMap(sudokuPuzzles)
      : WorkTimeApp.data.sokoban.levels;
    // Retired levels are skipped so older backups remain importable.
    const retired = (level) => sudoku && /^fog-[1-6]$/.test(level);
    const lookup = new Map(bank.map((entry) => [entry.id, entry]));
    const drafts = {},
      completed = {};
    requireValue(plain(input.drafts) && plain(input.completed), id);
    for (const [kind, output] of [
      ["drafts", drafts],
      ["completed", completed],
    ]) {
      for (const [level, value] of Object.entries(input[kind])) {
        if (retired(level)) continue;
        const entry = lookup.get(level);
        requireValue(entry && plain(value), id);
        if (sudoku && kind === "completed") {
          requireValue(
            Number.isFinite(value.elapsed) &&
              value.elapsed >= 0 &&
              value.elapsed <= 315360000 &&
              integer(value.hints, 1000000),
            id,
          );
          output[level] = fields(value, ["elapsed", "hints"]);
          const replay = G.sudokuRules.restoreReplay(entry, value.replay);
          if (replay) output[level].replay = replay;
        } else if (sudoku) {
          const restored = G.sudokuRules.restore(entry, value);
          requireValue(restored, id);
          output[level] = fields(restored, [
            "values",
            "notes",
            "elapsed",
            "hints",
            "branches",
            "activeBranch",
          ]);
          const replay = G.sudokuRules.restoreReplay(
            entry,
            value.replay,
            restored,
          );
          if (replay || value.replay === null) output[level].replay = replay;
        } else {
          const map = G.sokobanRules.parse(entry);
          const restored = G.sokobanRules.restore(map, value);
          requireValue(
            restored &&
              (kind !== "completed" || G.sokobanRules.won(map, restored)),
            id,
          );
          output[level] = { path: restored.path };
        }
      }
    }
    requireValue(
      input.current == null ||
        retired(input.current) ||
        lookup.has(input.current),
      id,
    );
    if (sudoku)
      requireValue(
        input.group === "fog" ||
          WorkTimeApp.data.sudoku.groups.some((g) => g.id === input.group),
        id,
      );
    else
      requireValue(
        integer(input.chapter, WorkTimeApp.data.sokoban.chapters.length - 1),
        id,
      );
    result = {
      version: 1,
      ...(sudoku
        ? {
            group:
              input.group === "fog"
                ? WorkTimeApp.data.sudoku.groups[0].id
                : input.group,
          }
        : { chapter: input.chapter }),
      current: retired(input.current) ? null : (input.current ?? null),
      drafts,
      completed,
    };
    return fixSelection(id, result);
  }
  function fixSelection(id, value) {
    if (!value.current) return value;
    if (id === "game-xiangqi" || id === "game-gomoku") {
      if (
        !Object.hasOwn(value.drafts, value.current) ||
        !(
          id === "game-gomoku"
            ? WorkTimeApp.data.gomoku
            : WorkTimeApp.data.xiangqi
        ).some(({ id }) => id === value.current)
      )
        value.current = null;
      return value;
    }
    const sudoku = id === "game-sudoku";
    const group = sudoku
      ? WorkTimeApp.data.sudoku.groups.find((g) =>
          sudokuPuzzles(g).some((p) => p.id === value.current),
        )
      : null;
    const levels = sudoku
      ? sudokuPuzzles(group)
      : WorkTimeApp.data.sokoban.levels;
    const index = levels.findIndex((p) => p.id === value.current);
    if (!value.drafts[value.current]) value.current = null;
    else if (sudoku) value.group = group.id;
    else value.chapter = Math.floor(index / 20);
    return value;
  }
  function validate(value) {
    if (!plain(value) || value.type !== TYPE) fail("wrongType");
    if (value.version !== 1) fail("version");
    requireValue(
      typeof value.exportedAt === "string" &&
        Number.isFinite(Date.parse(value.exportedAt)) &&
        plain(value.games),
      "",
    );
    const games = {};
    for (const [id, save] of Object.entries(value.games))
      if (!isRetiredGame(id)) games[id] = normalize(id, save);
    const dates = archiveScoreDates(games, value.achievementDates);
    return {
      type: TYPE,
      version: 1,
      exportedAt: value.exportedAt,
      games,
      ...(Object.keys(dates).length && { achievementDates: dates }),
    };
  }
  function create(getStorage, notify = () => {}, notifySaved = () => {}) {
    let recovering = false;
    function achievements(id) {
      const trophies = trophiesFor(id);
      if (!trophies.length) return [];
      let unlocked = [];
      let dates = {};
      try {
        const storage = getStorage();
        if (!storage.getItem(JOURNAL)) {
          const text = storage.getItem(keys[id]);
          const save = JSON.parse(text);
          const state = puzzleTrophyState(id, save);
          unlocked = state?.achievements ?? readAchievementTiers(id, text);
          dates =
            state?.achievementDates ??
            achievementDates(
              id,
              Object.hasOwn(scoreDateKeys, id)
                ? parseJSON(storage.getItem(scoreDateKeys[id]))
                : save?.achievementDates,
            );
        }
      } catch {
        // Restricted storage still allows the menu to show the requirements.
      }
      return trophies.map((trophy) => ({
        ...trophy,
        unlocked: unlocked.includes(trophy.tier),
        ...(unlocked.includes(trophy.tier) && dates[trophy.tier]
          ? { earnedAt: dates[trophy.tier] }
          : {}),
      }));
    }
    function progressSummary(id) {
      if (!Object.hasOwn(keys, id)) return { kind: "empty" };
      let save;
      try {
        const storage = getStorage();
        if (storage.getItem(JOURNAL)) return { kind: "unavailable" };
        if (id === "game-pocket-pet") {
          return {
            kind: storage.getItem(keys["game-tamaweb"]) ? "saved" : "empty",
          };
        }
        save = JSON.parse(storage.getItem(keys[id]));
      } catch {
        return { kind: "unavailable" };
      }
      const positive = (n) => integer(n) && n > 0;
      const values = (record) => (plain(record) ? Object.values(record) : []);
      const summary = (kind, value, saved = false) =>
        positive(value) ? { kind, value } : { kind: saved ? "saved" : "empty" };
      if (id === "game-zuma" && integer(save)) return summary("best", save);
      if (["game-jump", "game-breakout", "game-watermelon"].includes(id))
        return summary("best", save);
      if (!plain(save) || (save.version !== undefined && save.version !== 1))
        return { kind: "empty" };
      const adapter = adapters.get(id);
      if (adapter)
        return adapter.summarize(save, {
          definition: gameDefinition(id),
          summary,
          values,
          integer,
        });
      switch (id) {
        case "game-mine-survey":
          return summary("best", save.best, Boolean(save.checkpoint));
        case "game-hanzi-search":
          return summary(
            "completed",
            Object.entries(plain(save.bestTimes) ? save.bestTimes : {}).filter(
              ([level, time]) =>
                !retiredHanziLevels.has(level) && integer(time),
            ).length,
          );
        case "game-zuma":
          return positive(save.completed)
            ? summary("completed", save.completed)
            : summary("best", save.best);
        case "game-ball-sort":
        case "game-screw-sort":
          return summary(
            "completed",
            values(save.completed).filter(Array.isArray).length,
            values(save.drafts).some(
              (draft) => draft?.path?.length || draft?.revealed?.length,
            ),
          );
        case "game-bubble-shooter": {
          const total = save.campaign?.completed;
          return integer(total, 20) && total
            ? summary("completed", total)
            : summary("best", save.best);
        }
        case "game-klotski": {
          // The generated lazy catalog supplies these IDs before the bank loads.
          const retiredKlotskiIds = new Set(
            WorkTimeApp.data.klotskiRetired?.map((l) => l.id) ||
              WorkTimeApp.games.get?.(id)?.retiredIds ||
              [],
          );
          const active = (record) =>
            Object.entries(plain(record) ? record : {})
              .filter(([id]) => !retiredKlotskiIds.has(id))
              .map(([, value]) => value);
          return summary(
            "completed",
            active(save.completed).filter(plain).length,
            active(save.drafts).some((s) => s?.started),
          );
        }
        case "game-aeroplane":
          return summary("best", 0, Array.isArray(save.state?.pieces));
        case "game-billiards":
          return summary(
            "completed",
            Object.keys(save.challenges?.best || {}).length,
            !!save.challenges?.attempt || Array.isArray(save.state?.balls),
          );
        case "game-doudizhu":
        case "game-paodekuai":
          return summary(
            "completed",
            Array.isArray(save.history)
              ? save.history.filter(
                  (row) => Array.isArray(row) && row[1] !== null,
                ).length
              : 0,
            Array.isArray(save.actions) &&
              (!save.status || save.status === "playing"),
          );
        case "game-mahjong":
          return summary("best", 0, !!save.tables?.[save.mode]);
        case "game-twenty-four": {
          const s = save.state;
          if (!Array.isArray(s?.outcomes)) return { kind: "empty" };
          const settled = s.remaining === 0 || s.outcomes.length === 13;
          return summary(
            "best",
            save.best,
            !settled ||
              s.openingLives === 2 ||
              s.outcomes.filter(Boolean).length >= 11,
          );
        }
        case "game-spider-solitaire":
          return summary(
            "best",
            0,
            Array.isArray(save.deck) && save.deck.length === 104,
          );
        case "game-memory":
          return summary(
            "completed",
            values(save.best).filter(plain).length,
            save.state?.phase === "playing",
          );
        case "game-gem-match":
          return summary(
            "best",
            save.best,
            positive(save.state?.moves) && save.state?.over === false,
          );
        case "game-rummikub":
          return summary("best", 0, Array.isArray(save.state?.hands));
        case "game-uno":
          return summary(
            "best",
            0,
            Array.isArray(save.state?.hands) || !!save.profile?.history?.length,
          );
        case "game-sliding-puzzle":
          return summary(
            "completed",
            values(save.best).filter(plain).length,
            values(save.sessions).some((s) => s?.started),
          );
        case "game-chess":
        case "game-draughts":
          return summary(
            "completed",
            values(save.solved).length + (save.matchHistory?.length || 0),
            !!(save.state || save.puzzle),
          );
        case "game-go":
          return summary(
            "completed",
            save.matchHistory?.length || 0,
            save.status !== "won",
          );
        case "game-junqi":
        case "game-reversi":
        case "game-connect-four":
        case "game-chinese-checkers":
        case "game-dots-and-boxes":
        case "game-quoridor":
          return summary(
            "completed",
            save.matchHistory?.length || 0,
            save.status === "playing",
          );
        case "game-battleship":
          return summary(
            "completed",
            save.state?.phase === "finished" ? 1 : 0,
            ["battle", "placement"].includes(save.state?.phase),
          );
        case "game-ultimate-ttt":
        case "game-jungle":
          return summary(
            "best",
            0,
            Array.isArray(save.state?.path) && save.state.path.length > 0,
          );
        case "game-2048":
          return summary(
            "best",
            save.best,
            positive(save.state?.score) || plain(save.previous),
          );
        case "game-minesweeper":
          return summary(
            "wins",
            values(save.stats)
              .map((stat) => stat?.wins)
              .filter(positive)
              .reduce((total, wins) => total + wins, 0),
            save.state?.status === "playing",
          );
        case "game-snake":
        case "game-link":
          return summary(
            "best",
            values(save.best)
              .filter(positive)
              .reduce((best, score) => Math.max(best, score), 0),
            id === "game-snake"
              ? positive(save.state?.ticks)
              : positive(save.state?.score) || positive(save.state?.level),
          );
        case "game-tetris":
          return summary("best", save.best, save.state?.status === "playing");
        case "game-lights-out": {
          const active = (record) =>
            Object.entries(plain(record) ? record : {})
              .filter(([id]) =>
                /^lights-hard-[4-7]-(0[1-9]|1\d|2[0-5])$/.test(id),
              )
              .map(([, value]) => value);
          return summary(
            "completed",
            active(save.completed).filter(plain).length,
            active(save.drafts).some((draft) => draft?.started),
          );
        }
        case "game-sudoku":
        case "game-sokoban":
          return summary(
            "completed",
            values(save.completed).filter(plain).length,
            values(save.drafts).some((draft) =>
              id === "game-sudoku"
                ? positive(draft?.elapsed) || positive(draft?.hints)
                : Array.isArray(draft?.path) && draft.path.length > 0,
            ),
          );
        case "game-gomoku": {
          const active = (record) =>
            Object.entries(plain(record) ? record : {})
              .filter(([id]) => {
                const legacy = /^gm-(\d+)$/.exec(id);
                return !legacy;
              })
              .map(([, value]) => value);
          return summary(
            "completed",
            active(save.completed).filter(plain).length,
            !!save.match ||
              active(save.drafts).some((draft) => draft?.path?.length > 0),
          );
        }
        case "game-xiangqi": {
          // Menu summaries run before the lazy puzzle bank is loaded. These
          // stable IDs are permanently retired; retain their backup records.
          const retired = new Set([
            "xq-35",
            "xq-36",
            "xq-37",
            "xq-38",
            "xq-39",
            "xq-40",
            "xq-41",
            "xq-42",
            "xq-43",
            "xq-44",
            "xq-67",
            "xq-68",
            "xq-69",
            "xq-70",
            "xq-71",
            "xq-96",
            "xq-97",
            "xq-98",
            "xq-99",
            "xq-100",
          ]);
          const active = (record) =>
            Object.entries(plain(record) ? record : {})
              .filter(([id]) => !retired.has(id))
              .map(([, value]) => value);
          return summary(
            "completed",
            active(save.completed).filter(plain).length,
            !!save.match ||
              active(save.drafts).some((draft) => draft?.path?.length > 0),
          );
        }
        case "game-garden":
          return summary(
            "completed",
            Array.isArray(save.records)
              ? save.records.filter((stars) => positive(stars) && stars <= 3)
                  .length
              : 0,
            positive(save.state?.moves),
          );
        default:
          return summary("best", save.best);
      }
    }
    function restoreRaw(raw, rawAchievementDates = {}) {
      // Older journals contain only the games available when they were written.
      const originalGames = [
        "game-2048",
        "game-minesweeper",
        "game-snake",
        "game-sudoku",
        "game-jump",
        "game-sokoban",
        "game-link",
        "game-garden",
        "game-tank",
      ];
      const ids = Object.keys(keys).filter(
        (id) => originalGames.includes(id) || Object.hasOwn(raw ?? {}, id),
      );
      requireValue(
        plain(raw) &&
          Object.keys(raw).filter((id) => !isRetiredGame(id)).length ===
            ids.length &&
          ids.every((id) => raw[id] === null || typeof raw[id] === "string"),
        "",
      );
      requireValue(
        plain(rawAchievementDates) &&
          Object.entries(rawAchievementDates).every(
            ([id, value]) =>
              Object.hasOwn(scoreDateKeys, id) &&
              (value === null || typeof value === "string"),
          ),
        "",
      );
      const storage = getStorage();
      for (const id of ids) {
        const key = keys[id];
        if (raw[id] === null) storage.removeItem(key);
        else storage.setItem(key, raw[id]);
      }
      for (const [id, value] of Object.entries(rawAchievementDates)) {
        const key = scoreDateKeys[id];
        if (value === null) storage.removeItem(key);
        else storage.setItem(key, value);
      }
    }
    function recover() {
      const storage = getStorage();
      const raw = storage.getItem(JOURNAL);
      if (!raw || recovering) return;
      recovering = true;
      try {
        const journal = JSON.parse(raw);
        requireValue(
          journal.version === 1 && typeof journal.revision === "string",
          "",
        );
        restoreRaw(journal.before, journal.beforeAchievementDates);
        storage.setItem(REVISION, journal.revision);
        storage.removeItem(JOURNAL);
        notify();
      } catch {
        fail("recovery");
      } finally {
        recovering = false;
      }
    }
    function read() {
      const storage = getStorage();
      const revision = storage.getItem(REVISION);
      if (storage.getItem(JOURNAL)) fail("recovery");
      const raw = Object.fromEntries(
        Object.entries(keys).map(([id, key]) => [id, storage.getItem(key)]),
      );
      const rawAchievementDates = Object.fromEntries(
        Object.entries(scoreDateKeys).map(([id, key]) => [
          id,
          storage.getItem(key),
        ]),
      );
      if (storage.getItem(JOURNAL) || storage.getItem(REVISION) !== revision)
        fail("changed");
      const games = {};
      for (const [id, value] of Object.entries(raw)) {
        if (value !== null) {
          try {
            games[id] = normalize(id, JSON.parse(value));
          } catch {
            fail("localInvalid", id);
          }
        }
      }
      const dates = archiveScoreDates(
        games,
        Object.fromEntries(
          Object.entries(rawAchievementDates).map(([id, text]) => [
            id,
            parseJSON(text),
          ]),
        ),
      );
      return {
        raw,
        rawAchievementDates,
        games,
        achievementDates: dates,
      };
    }
    function snapshot() {
      const { games, achievementDates } = read();
      return {
        type: TYPE,
        version: 1,
        exportedAt: new Date().toISOString(),
        games,
        ...(Object.keys(achievementDates).length && { achievementDates }),
      };
    }
    async function replace(archive, apply) {
      const incoming = validate(archive),
        latest = read(),
        storage = getStorage();
      const revision =
        Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
      storage.setItem(
        BACKUP,
        JSON.stringify({
          version: 1,
          exportedAt: new Date().toISOString(),
          raw: latest.raw,
          rawAchievementDates: latest.rawAchievementDates,
        }),
      );
      storage.setItem(
        JOURNAL,
        JSON.stringify({
          version: 1,
          revision,
          before: latest.raw,
          beforeAchievementDates: latest.rawAchievementDates,
        }),
      );
      let result;
      try {
        storage.setItem(REVISION, revision);
        restoreRaw(
          Object.fromEntries(
            Object.keys(keys).map((id) => [
              id,
              Object.hasOwn(incoming.games, id)
                ? JSON.stringify(incoming.games[id])
                : id === "game-tamaweb" &&
                    Object.hasOwn(incoming.games, "game-pocket-pet")
                  ? latest.raw[id]
                  : null,
            ]),
          ),
          Object.fromEntries(
            Object.keys(scoreDateKeys).map((id) => {
              const dates = incoming.achievementDates?.[id];
              return [id, dates ? JSON.stringify(dates) : null];
            }),
          ),
        );
        result = await apply();
        if (!result.persisted) {
          recover();
          return result;
        }
        storage.removeItem(JOURNAL);
      } catch (error) {
        if (!result?.persisted) recover();
        throw error;
      }
      notify();
      return result;
    }
    function session() {
      let revision,
        unavailable = null;
      try {
        revision = getStorage().getItem(REVISION);
      } catch (error) {
        unavailable = error;
      }
      function currentStorage() {
        if (unavailable) throw unavailable;
        const storage = getStorage();
        if (
          storage.getItem(JOURNAL) ||
          storage.getItem(REVISION) !== revision
        ) {
          notify();
          fail("stale");
        }
        return storage;
      }
      return {
        getItem(key) {
          return getStorage().getItem(key);
        },
        setItem(key, text) {
          const storage = currentStorage();
          const id = Object.keys(keys).find((id) => keys[id] === key);
          if (!id) fail("wrongType");
          let unlocked = [];
          let scoreDates = null;
          if (Object.hasOwn(scoreDateKeys, id)) {
            const score = JSON.parse(text);
            requireValue(integer(score), id);
            const previous = Number(storage.getItem(key));
            const best = Math.max(score, integer(previous) ? previous : 0);
            const existing = readAchievementTiers(id, storage.getItem(key));
            unlocked = earnedAchievements(id, [best]).filter(
              (tier) => !existing.includes(tier),
            );
            text = String(best);
            if (unlocked.length) {
              scoreDates = achievementDates(
                id,
                parseJSON(storage.getItem(scoreDateKeys[id])),
              );
              const now = Date.now();
              for (const tier of unlocked) scoreDates[tier] = now;
            }
          } else if (id === "game-gomoku") {
            const incoming = JSON.parse(text);
            let previous;
            try {
              previous = JSON.parse(storage.getItem(key));
            } catch {
              // A replacement save can repair a damaged local draft.
            }
            const history = previous?.matchHistory;
            if (
              Array.isArray(history) &&
              history.some((record) => record?.config?.mode === "online")
            ) {
              const online = history.filter(
                (record) => record?.config?.mode === "online",
              );
              try {
                incoming.matchHistory = mergeMatches(
                  incoming.matchHistory,
                  normalizeMatches(id, online),
                );
                text = JSON.stringify(incoming);
              } catch {
                // A damaged record must not block saving regular progress.
              }
            }
          } else if (id === "game-hanzi-search") {
            const update = normalize(id, JSON.parse(text));
            let previous;
            try {
              previous = normalize(id, JSON.parse(storage.getItem(key)));
            } catch {
              // A missing or invalid saved result has no record to merge.
            }
            const bestTimes = previous?.bestTimes ?? {};
            const existing = hanziAchievements(bestTimes);
            for (const [level, time] of Object.entries(update.bestTimes))
              bestTimes[level] = Math.min(bestTimes[level] ?? time, time);
            unlocked = hanziAchievements(bestTimes).filter(
              (tier) => !existing.includes(tier),
            );
            const dates = previous?.achievementDates ?? {};
            const now = Date.now();
            for (const tier of unlocked) dates[tier] = now;
            text = JSON.stringify({
              version: 1,
              bestTimes,
              ...(Object.keys(dates).length && { achievementDates: dates }),
            });
          } else if (adapters.get(id)?.trophyState) {
            const save = JSON.parse(text);
            const incoming = puzzleTrophyState(id, save);
            const previous = puzzleTrophyState(
              id,
              parseJSON(storage.getItem(key)),
            );
            unlocked = incoming.achievements.filter(
              (tier) => !previous.achievements.includes(tier),
            );
            const now = Date.now();
            for (const tier of incoming.achievements) {
              if (unlocked.includes(tier))
                incoming.achievementDates[tier] = now;
              else if (previous.achievementDates[tier])
                incoming.achievementDates[tier] =
                  previous.achievementDates[tier];
            }
            text = JSON.stringify({ ...save, ...incoming });
          } else if (trophiesFor(id).length) {
            const save = JSON.parse(text);
            const incoming = achievementTiers(id, [
              ...(Array.isArray(save?.achievements) ? save.achievements : []),
              ...earnedPuzzleTiers(id, save),
              ...(["game-ultimate-ttt", "game-jungle"].includes(id)
                ? aiMatchAchievements(id, save)
                : []),
            ]);
            const existing = readAchievementTiers(id, storage.getItem(key));
            unlocked = incoming.filter((tier) => !existing.includes(tier));
            if (existing.length || incoming.length) {
              save.achievements = achievementTiers(id, [
                ...existing,
                ...incoming,
              ]);
              const dates = existing.length
                ? achievementDates(
                    id,
                    JSON.parse(storage.getItem(key))?.achievementDates,
                  )
                : {};
              const now = Date.now();
              for (const tier of unlocked) dates[tier] = now;
              if (Object.keys(dates).length) save.achievementDates = dates;
              text = JSON.stringify(save);
            }
          }
          storage.setItem(key, text);
          if (scoreDates) {
            try {
              storage.setItem(scoreDateKeys[id], JSON.stringify(scoreDates));
            } catch {
              // Optional date metadata must not invalidate a saved score.
            }
          }
          notifySaved(id);
          return unlocked;
        },
        recordOnlineGomoku({ roomId, finishedAt, human, forbidden, path }) {
          const id = "game-gomoku";
          requireValue(
            typeof roomId === "string" && /^[a-f0-9]{32}$/.test(roomId),
            id,
          );
          const storage = currentStorage();
          const raw = storage.getItem(keys[id]);
          const save =
            raw === null
              ? { version: 1, current: null, drafts: {}, completed: {} }
              : normalize(id, JSON.parse(raw));
          const history = save.matchHistory ?? [];
          const matchId = "online:" + roomId;
          if (history.some((record) => record.id === matchId)) return history;
          const records = normalizeMatches(id, [
            {
              id: matchId,
              finishedAt,
              config: { mode: "online", human, forbidden },
              path,
            },
          ]);
          const next = mergeMatches(history, records);
          if (next.some((record) => record.id === matchId)) {
            save.matchHistory = next;
            storage.setItem(keys[id], JSON.stringify(save));
            notifySaved(id);
          }
          return next;
        },
      };
    }
    return {
      read,
      achievements,
      progressSummary,
      recover,
      snapshot,
      replace,
      session,
      pendingRecovery: () => !!getStorage().getItem(JOURNAL),
    };
  }
  const owner = create(
    () => window.localStorage,
    () => window.dispatchEvent(new Event("worktime:gamearchive")),
    (id) =>
      window.dispatchEvent(
        new CustomEvent("worktime:gamesaved", { detail: id }),
      ),
  );
  const exclusive = (run) =>
    window.navigator.locks
      ? window.navigator.locks.request("worktime-game-archive", run)
      : Promise.resolve().then(run);
  return {
    TYPE,
    keys,
    storageKeys,
    isRetiredGame,
    REVISION,
    JOURNAL,
    BACKUP,
    normalize,
    earnedAchievements,
    normalizeHistory,
    newMatchSession,
    recordMatch,
    restoreRecordedMatch,
    normalizeMatches,
    addCompletion,
    validate,
    create,
    ...owner,
    initialize: () => exclusive(owner.recover),
    replace: (value, apply) => exclusive(() => owner.replace(value, apply)),
  };
})();
