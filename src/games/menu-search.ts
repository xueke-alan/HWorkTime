import type { MenuEntry } from "./menu";

function normalize(text: string) {
  return text.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
}

// Only start matches at syllable boundaries, including ones inside a title.
function terms(names: string[], ...readings: string[]) {
  const syllableRuns = new Set<string>();
  const suffixes: string[] = [];
  const initials: string[] = [];
  for (const reading of readings) {
    const syllables = reading.split(" ");
    initials.push(syllables.map((syllable) => syllable[0]).join(""));
    for (let start = 0; start < syllables.length; start++) {
      let run = "";
      for (let end = start; end < syllables.length; end++) {
        run += syllables[end];
        syllableRuns.add(run);
      }
      suffixes.push(run);
    }
  }
  return { names: names.map(normalize), syllableRuns, suffixes, initials };
}

const chess = terms(["棋类", "棋類"], "qi lei");
const cards = terms(["纸牌", "紙牌", "卡牌"], "zhi pai", "ka pai");
const puzzle = terms(["益智"], "yi zhi");
const matching = terms(["消除"], "xiao chu");
const arcade = terms(["街机", "街機"], "jie ji");
const billiards = terms(["台球", "桌球"], "tai qiu", "zhuo qiu");

// The first group holds title aliases; subsequent groups are shared categories.
const catalog: Record<string, ReturnType<typeof terms>[]> = {
  "game-hanzi-search": [
    terms(
      ["字里找字", "字裡找字", "找字", "形近字"],
      "zi li zhao zi",
      "xing jin zi",
    ),
    puzzle,
  ],
  "game-pocket-pet": [
    terms(
      [
        "口袋伙伴",
        "口袋夥伴",
        "口袋宝贝",
        "口袋寶貝",
        "Pocket Companion",
        "Pocket Pet",
      ],
      "kou dai huo ban",
      "kou dai bao bei",
    ),
  ],
  "game-zoo-ranch": [
    terms(
      [
        "动物园牧场",
        "動物園牧場",
        "牧场",
        "牧場",
        "Zoo Ranch",
        "どうぶつ牧場",
        "동물 목장",
      ],
      "dong wu yuan mu chang",
    ),
  ],
  "game-mine-survey": [
    terms(
      ["矿脉勘探", "礦脈勘探", "Mine Survey", "挖矿", "挖礦"],
      "kuang mai kan tan",
      "wa kuang",
    ),
    arcade,
  ],
  "game-mahjong": [terms(["麻将", "麻將"], "ma jiang"), puzzle],
  "game-2048": [terms(["2048"]), puzzle],
  "game-watermelon": [
    terms(["合成大西瓜", "Watermelon Merge"], "he cheng da xi gua"),
    puzzle,
    matching,
  ],
  "game-twenty-four": [
    terms(
      ["24点", "24點", "二十四点", "二十四點", "Make 24", "24 Game"],
      "er shi si dian",
    ),
    cards,
    puzzle,
  ],
  "game-gem-match": [
    terms(
      ["宝石消除", "寶石消除", "三消", "Match 3", "Gem Match"],
      "bao shi xiao chu",
      "san xiao",
    ),
    puzzle,
    matching,
  ],
  "game-minesweeper": [
    terms(["扫雷", "踩地雷"], "sao lei", "cai di lei"),
    puzzle,
  ],
  "game-snake": [
    terms(["贪吃蛇", "貪吃蛇", "貪食蛇"], "tan chi she", "tan shi she"),
    arcade,
  ],
  "game-tetris": [
    terms(["俄罗斯方块", "俄羅斯方塊"], "e luo si fang kuai"),
    arcade,
    matching,
  ],
  "game-sudoku": [terms(["数独", "數獨"], "shu du"), puzzle],
  "game-nonogram": [
    terms(["数织", "數織", "Nonogram", "Picross"], "shu zhi"),
    puzzle,
  ],
  "game-jump": [terms(["跳一跳"], "tiao yi tiao"), arcade],
  "game-screw-sort": [terms(["拧螺丝", "擰螺絲"], "ning luo si"), puzzle],
  "game-ball-sort": [
    terms(["试管分球", "試管分球"], "shi guan fen qiu"),
    puzzle,
  ],
  "game-bubble-shooter": [
    terms(["泡泡龙", "泡泡龍"], "pao pao long"),
    arcade,
    matching,
  ],
  "game-zuma": [terms(["祖玛", "祖瑪"], "zu ma"), arcade, matching],
  "game-sokoban": [terms(["推箱子"], "tui xiang zi"), puzzle],
  "game-link": [terms(["连连看", "連連看"], "lian lian kan"), puzzle, matching],
  "game-memory": [terms(["记忆翻牌", "記憶翻牌"], "ji yi fan pai"), puzzle],
  "game-spider-solitaire": [
    terms(["蜘蛛纸牌", "蜘蛛紙牌"], "zhi zhu zhi pai"),
    cards,
  ],
  "game-garden": [
    terms(["羊了个羊", "羊了個羊"], "yang le ge yang"),
    puzzle,
    matching,
  ],
  "game-tank": [terms(["坦克大战", "坦克大戰"], "tan ke da zhan"), arcade],
  "game-chess": [
    terms(
      ["国际象棋", "國際象棋", "西洋棋", "Chess"],
      "guo ji xiang qi",
      "xi yang qi",
    ),
    chess,
  ],
  "game-xiangqi": [terms(["象棋"], "xiang qi"), chess],
  "game-gomoku": [terms(["五子棋"], "wu zi qi"), chess],
  "game-connect-four": [
    terms(
      ["四子连珠", "四子連珠", "四连棋", "四連棋", "Connect Four", "Connect 4"],
      "si zi lian zhu",
      "si lian qi",
    ),
    chess,
  ],
  "game-go": [
    terms(["围棋", "圍棋", "Go", "Weiqi", "Baduk", "囲碁", "바둑"], "wei qi"),
    chess,
  ],
  "game-battleship": [
    terms(["海战棋", "海戰棋", "Battleship"], "hai zhan qi"),
    chess,
  ],
  "game-draughts": [
    terms(
      [
        "国际跳棋",
        "國際跳棋",
        "西洋跳棋",
        "International Draughts",
        "Checkers",
      ],
      "guo ji tiao qi",
      "tiao qi",
    ),
    chess,
  ],
  "game-chinese-checkers": [
    terms(
      ["中国跳棋", "中國跳棋", "跳棋", "Chinese Checkers"],
      "zhong guo tiao qi",
      "tiao qi",
    ),
    chess,
  ],
  "game-junqi": [
    terms(
      ["军棋", "軍棋", "陆战棋", "陸戰棋", "翻棋", "Junqi", "Luzhanqi"],
      "jun qi",
      "lu zhan qi",
    ),
    chess,
  ],
  "game-reversi": [
    terms(
      ["黑白棋", "翻转棋", "翻轉棋", "Reversi", "Othello"],
      "hei bai qi",
      "fan zhuan qi",
    ),
    chess,
  ],
  "game-sliding-puzzle": [
    terms(["数字华容道", "數字華容道"], "shu zi hua rong dao"),
    puzzle,
  ],
  "game-klotski": [
    terms(["三国华容道", "三國華容道"], "san guo hua rong dao"),
    puzzle,
  ],
  "game-lights-out": [terms(["熄灯谜题", "熄燈謎題"], "xi deng mi ti"), puzzle],
  "game-jungle": [terms(["斗兽棋", "鬥獸棋"], "dou shou qi"), chess],
  "game-quoridor": [
    terms(["步步为营", "步步為營", "Quoridor"], "bu bu wei ying"),
    chess,
  ],
  "game-dots-and-boxes": [
    terms(["点格棋", "點格棋", "Dots and Boxes"], "dian ge qi"),
    chess,
  ],
  "game-ultimate-ttt": [
    terms(["超级井字棋", "超級井字棋"], "chao ji jing zi qi"),
    chess,
  ],
  "game-uno": [terms(["UNO"]), cards],
  "game-paodekuai": [terms(["跑得快"], "pao de kuai"), cards],
  "game-doudizhu": [terms(["斗地主", "鬥地主"], "dou di zhu"), cards],
  "game-rummikub": [terms(["拉密"], "la mi"), puzzle],
  "game-aeroplane": [terms(["飞行棋", "飛行棋"], "fei xing qi"), chess],
  "game-breakout": [
    terms(["弹球打砖块", "彈球打磚塊"], "tan qiu da zhuan kuai"),
    arcade,
  ],
  "game-billiards": [billiards],
};

function matchRank(id: string, displayName: string, query: string) {
  const groups = catalog[id] ?? [];
  if (displayName === query || groups[0]?.names.includes(query)) return 0;
  if (displayName.includes(query)) return 1;
  for (const group of groups) {
    if (
      group.names.some((name) => name.includes(query)) ||
      group.syllableRuns.has(query) ||
      group.initials.some((initials) => initials.includes(query))
    )
      return 1;
  }
  if (
    groups.some((group) =>
      group.suffixes.some((suffix) => suffix.startsWith(query)),
    )
  )
    return 2;
  return -1;
}

export function searchGames(
  entries: MenuEntry[],
  text: string,
  title: (key: string) => string,
) {
  const query = normalize(text);
  if (!query) return entries;
  const ranked: MenuEntry[][] = [[], [], []];
  for (const entry of entries) {
    const rank = matchRank(entry.id, normalize(title(entry.nameKey)), query);
    if (rank >= 0) ranked[rank].push(entry);
  }
  return ranked.flat();
}
