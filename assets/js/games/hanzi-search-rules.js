"use strict";
WorkTimeApp.games.hanziSearchRules = (() => {
  // Scores use all three pairwise glyph comparisons, with more weight on the least similar pair.
  const difficulties = [
    {
      id: "easy",
      columns: 4,
      groups: [
        ["旦亘宣", 74],
        ["川州卅", 74],
        ["昌冒吕", 74],
        ["日曰目", 75],
        ["兔免冕", 75],
        ["天夭矢", 76],
        ["王主壬", 76],
        ["珠诛蛛", 77],
        ["司同周", 77],
      ],
    },
    {
      id: "medium",
      columns: 5,
      groups: [
        ["陈栋阵", 78],
        ["抱泡炮", 78],
        ["格洛络", 78],
        ["约钓钩", 79],
        ["陡徒徙", 79],
        ["砺砸砾", 80],
        ["洒酒晒", 80],
        ["挂桂洼", 81],
        ["祸锅涡", 81],
      ],
    },
    {
      id: "hard",
      columns: 6,
      groups: [
        ["戊戌戍", 82],
        ["拘驹枸", 82],
        ["扭纽钮", 82],
        ["捡检睑", 82],
        ["大太犬", 83],
        ["岛乌鸟", 83],
        ["煤媒谋", 83],
        ["晴清睛", 84],
        ["折拆析", 84],
      ],
    },
    {
      id: "expert",
      columns: 7,
      groups: [
        ["夫失矢", 85],
        ["困因囚", 85],
        ["佯详洋", 85],
        ["侍待持", 85],
        ["慨概溉", 85],
        ["眯咪眛", 85],
        ["樵憔瞧", 85],
        ["换唤焕", 86],
        ["暑署著", 86],
      ],
    },
    {
      id: "master",
      columns: 8,
      groups: [
        ["己已巳", 87],
        ["辨辩辫", 87],
        ["檐瞻赡", 87],
        ["牌碑脾", 87],
        ["垠根银", 87],
        ["未末朱", 88],
        ["园国围", 88],
        ["赛塞寨", 88],
        ["簿蒲薄", 88],
      ],
    },
    {
      id: "grandmaster",
      columns: 9,
      groups: [
        ["摧催璀", 89],
        ["缓援媛", 89],
        ["幅蝠辐", 89],
        ["悍捍焊", 89],
        ["傅博搏", 90],
        ["杈衩钗", 90],
        ["折析祈", 91],
        ["募幕暮", 91],
        ["倩情请", 93],
      ],
    },
  ];
  const challengeModes = ["streak", "gradient", "shake"];
  const hanziLevels = difficulties.flatMap(({ id, columns, groups }) => [
    ...groups.map(([group, score], index) => ({
      id: `${id}-trio-${group}`,
      categoryId: id,
      number: index + 1,
      columns,
      group,
      score,
    })),
    ...challengeModes.map((mode, index) => ({
      id: `${id}-${mode}`,
      categoryId: id,
      number: groups.length + index + 1,
      columns,
      mode,
    })),
  ]);
  const creativeLevels = [
    { id: "creative-number", kind: "numbers", columns: 20 },
    { id: "creative-letter", kind: "letters", columns: 20 },
    { id: "creative-emoji", kind: "emoji", columns: 10 },
  ].map((level, index) => ({
    ...level,
    categoryId: "creative",
    number: index + 1,
  }));
  const levels = [...hanziLevels, ...creativeLevels];
  const creativeGroups = {
    numbers: ["80693"],
    letters: [
      // Look-alikes reviewed in the bundled HarmonyOS Sans Medium face.
      "Bβß",
      "EΣĚ",
      "O0Q",
      "O0Θ",
      "OØǾ",
      "ΘØΦ",
      "ÖŐΘ",
      "S5§",
      "6бδ",
      "ðδ∂",
      "uυ∪",
      "uυü",
      "ıιl",
      "|!ι",
      "pρþ",
      "κkќ",
      "ηήń",
      "αάà",
      "bьþ",
      "ƒfſ",
      "ιίϊ",
      "υύϋ",
      "ИЍЙ",
      "ГЃҐ",
      "КЌҚ",
      "УЎҮ",
      "ЕЁЄ",
      "ЬЪБ",
      // Small changes to the same base shape, such as a stroke or accent.
      "AÂÄ",
      "AÃĀ",
      "CÇĆ",
      "CČĈ",
      "DĐĎ",
      "EÊË",
      "EĒĖ",
      "HĦĤ",
      "IÎÏ",
      "LŁĹ",
      "NŃÑ",
      "OÔÖ",
      "RŔŘ",
      "TŤŢ",
      "UÛÜ",
      "UŮŬ",
      "YÝŸ",
      "aàá",
      "aâä",
      "cçć",
      "cčĉ",
      "eêë",
      "gğġ",
      "hħĥ",
      "iîï",
      "oòó",
      "oôö",
      "tťţ",
      "uûü",
    ],
    emoji: [
      ["😃", "😄", "😁"],
      ["😗", "😙", "😚"],
      ["😕", "🙁", "😟"],
      ["😐", "😑", "😶"],
    ],
  };

  const groupKey = (group) => [...group].sort().join("");

  const challengeMinimumScore = 86;
  const supplementalGroups = [
    [
      86,
      "困固囿 秧殃映 咯格络 略路骆 伺词饲 伺祠饲 枷咖伽 惨掺碜 低抵坻 很恨狠 很狠根 煺腿褪 阁闰闻 闻闽间 闻闽闵 阚阕阙 哨捎销 萧箫肃 挑桃佻 桃挑姚 搏缚膊 钠纳讷 焰陷馅 俺掩淹 署薯著 烤拷铐 睑险脸 碟蝶牒 块诀快 愉偷喻 梯悌睇 沦论伦 话活恬 话恬括 喃楠腩 嚎壕濠 酪酤酩 酷酪酤 谤傍镑 麾摩磨 逢遂邃 鲫唧卿 童章竟 摘嫡谪 滴嘀谪 蹄啼缔 晌响饷 春舂泰 誊誉誓 埔哺脯 晖辉珲 饱抱袍 儒嚅孺 缭燎撩 披彼坡 披坡玻 坡彼玻 素索萦 槟摈殡 麋糜縻 遣遛邀 遣逵遛 置署暑 楷揩偕 揩偕谐 措猎惜 借惜错 赐踢锡 倚椅绮 掉焯绰 娥蛾饿 愧槐瑰 擢曜濯 俭捡检 咽烟胭 狙祖阻 揭竭谒",
    ],
    [
      87,
      "束朿柬 汩汨泊 眯咪脒 坻抵诋 阔阖阁 阈阀闽 狼粮踉 抒纾杼 晴腈蜻 狰铮挣 淮准谁 椎推锥 礁瞧樵 待恃持 堵睹褚 琉硫疏 睑硷殓 墓募摹 裆铛档 楼搂喽 谅惊掠 追道遣 章童意 幢撞憧 撞幢瞳 幢瞳憧 秦泰奉 奉春秦 馥腹蝮 缭撩嘹 楫揖辑 悼焯绰 哩埋理 理哩狸 借惜措 幅福蝠 棵稞裸 场扬杨",
    ],
    [
      88,
      "困国固 戌戍戎 悔海诲 骗偏编 棒捧俸 闺闱闰 闹闸阐 捎梢稍 梢稍销 溥傅博 钠纳呐 稚锥椎 侍待恃 娲祸锅 濑獭懒 塘搪糖 塘瑭糖 康唐庸 输榆瑜 姗珊栅 搞槁稿 搞稿镐 槁稿镐 嵩蒿篙 靡糜縻 镜獍境 侮悔海 禅惮婵 儒嚅濡 眛昧妹 稀晞烯 谰澜斓 悼掉淖 嵯磋蹉 埋哩狸 隔膈镉 嗝膈镉 填慎镇 缜镇填 填慎缜 棍琨锟 棉绵锦 娥峨蛾 哽埂梗 愉渝谕",
    ],
    [
      89,
      "枸拘狗 珈咖枷 璜磺横 喊缄碱 倩情清 暧暖媛 塘搪瑭 镂楼缕 楼搂镂 搞槁镐 膘嫖镖 栗票粟 瞳撞憧 檀膻擅 脯哺铺 味昧妹 昧味眛 稀晞唏 隔嗝膈 镉嗝隔 镇慎缜 棍锟馄 倩清请 哺埔铺 侮海诲 募墓暮",
    ],
    [
      90,
      "掾椽缘 墓幕暮 幕墓慕 褛缕搂 偷愉谕 婵禅掸 嫖瞟缥 嫖瞟膘 瞟缥膘 魑魍魉 揖楫缉 琨锟馄 捎梢销",
    ],
    [91, "晴睛腈 情清请 慵墉镛 缕褛楼 棹悼掉"],
    [92, "侮悔诲"],
  ].flatMap(([score, groups]) =>
    groups.split(" ").map((group) => [group, score]),
  );
  const challengePool = [
    ...difficulties.flatMap(({ groups }) => groups),
    ...supplementalGroups,
  ].filter(([, score]) => score >= challengeMinimumScore);

  function shuffle(items, random) {
    const shuffled = [...items];
    for (let index = shuffled.length - 1; index > 0; index--) {
      const swap = Math.floor(random() * (index + 1));
      [shuffled[index], shuffled[swap]] = [shuffled[swap], shuffled[index]];
    }
    return shuffled;
  }

  function createLevel(
    { group, columns, score },
    random = Math.random,
    target = group[0],
  ) {
    const distractors = [...group].filter((glyph) => glyph !== target);
    const cells = Array.from(
      { length: columns ** 2 - 1 },
      (_, i) => distractors[i % distractors.length],
    );
    cells.push(target);
    return { group, target, columns, score, cells: shuffle(cells, random) };
  }

  function createAttempt(
    level,
    { random = Math.random, previous = [], artworkIds = [] } = {},
  ) {
    if (level.kind) {
      const bank = artworkIds.length
        ? [artworkIds]
        : creativeGroups[level.kind];
      const last = previous[0];
      const choices =
        last && bank.length > 1
          ? bank.filter((group) => groupKey(group) !== groupKey(last.group))
          : bank;
      const group = shuffle(
        choices[Math.floor(random() * choices.length)],
        random,
      );
      if (group[0] === last?.target) group.push(group.shift());
      return [createLevel({ ...level, group }, random)];
    }
    if (!level.mode) {
      const targets = [...level.group].filter(
        (glyph) => glyph !== previous[0]?.target,
      );
      const target = targets[Math.floor(random() * targets.length)];
      return [createLevel(level, random, target)];
    }
    const used = new Set(previous.flatMap(({ group }) => [...group]));
    return Array.from({ length: 3 }, () => {
      const remaining = challengePool.filter(([group]) =>
        [...group].every((glyph) => !used.has(glyph)),
      );
      const [group, score] = remaining[Math.floor(random() * remaining.length)];
      for (const glyph of group) used.add(glyph);
      const target = group[Math.floor(random() * group.length)];
      return createLevel({ ...level, group, score }, random, target);
    });
  }

  function resultRemarkTier(elapsed, columns, targetCount) {
    const extraColumns = columns - 4;
    const perTarget = Math.round(elapsed) / targetCount;
    if (perTarget <= 500 + extraColumns * 100) return "awe";
    if (perTarget <= 1500 + extraColumns * 150) return "impressed";
    if (perTarget <= 4000 + extraColumns * 400) return "normal";
    if (perTarget <= 8000 + extraColumns * 800) return "teasing";
    return "mocking";
  }

  return { createLevel, createAttempt, difficulties, levels, resultRemarkTier };
})();
