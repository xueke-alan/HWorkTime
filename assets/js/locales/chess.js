"use strict";
(() => {
  const labels = {
    engineName: [
      "Stockfish 19 Lite 引擎 提供运算",
      "Stockfish 19 Lite 引擎 提供運算",
      "Powered by the Stockfish 19 Lite engine",
      "Stockfish 19 Lite エンジンで演算",
      "Stockfish 19 Lite 엔진으로 연산",
    ],
    name: ["国际象棋", "西洋棋", "Chess", "チェス", "체스"],
    description: [
      "选择黑白执方，与三种难度的 Stockfish 对弈。",
      "選擇黑白執方，與三種難度的 Stockfish 對弈。",
      "Play White or Black against Stockfish at three difficulty levels.",
      "白か黒を選び、3段階の強さのStockfishと対局します。",
      "백이나 흑을 골라 세 가지 난이도의 Stockfish와 대국하세요.",
    ],
    easy: ["简单", "簡單", "Easy", "簡単", "쉬움"],
    white: ["执白先手", "執白先手", "Play as White", "白で先手", "백으로 선공"],
    black: ["执黑后手", "執黑後手", "Play as Black", "黒で後手", "흑으로 후공"],
    mate: ["将死", "將死", "Checkmate", "チェックメイト", "체크메이트"],
    check: ["将军", "將軍", "Check", "チェック", "체크"],
    stalemate: [
      "和棋 · 逼和",
      "和棋 · 逼和",
      "Draw · Stalemate",
      "引き分け · ステイルメイト",
      "무승부 · 스테일메이트",
    ],
    material: [
      "和棋 · 子力不足",
      "和棋 · 子力不足",
      "Draw · Insufficient material",
      "引き分け · 戦力不足",
      "무승부 · 기물 부족",
    ],
    repetition: [
      "和棋 · 三次重复局面",
      "和棋 · 三次重複局面",
      "Draw · Threefold repetition",
      "引き分け · 同一局面3回",
      "무승부 · 동일 국면 3회",
    ],
    fifty: [
      "和棋 · 五十回合规则",
      "和棋 · 五十回合規則",
      "Draw · Fifty-move rule",
      "引き分け · 50手ルール",
      "무승부 · 50수 규칙",
    ],
    promote: [
      "选择升变棋子",
      "選擇升變棋子",
      "Promote pawn to",
      "昇格する駒を選択",
      "승격할 기물 선택",
    ],
    p: ["兵", "兵", "Pawn", "ポーン", "폰"],
    n: ["马", "馬", "Knight", "ナイト", "나이트"],
    b: ["象", "象", "Bishop", "ビショップ", "비숍"],
    r: ["车", "車", "Rook", "ルーク", "룩"],
    q: ["后", "后", "Queen", "クイーン", "퀸"],
    k: ["王", "王", "King", "キング", "킹"],
    captures: [
      "已吃棋子",
      "已吃棋子",
      "Captured pieces",
      "取った駒",
      "잡은 기물",
    ],
    retry: [
      "重试引擎",
      "重試引擎",
      "Retry engine",
      "エンジンを再試行",
      "엔진 재시도",
    ],
    error: [
      "电脑未能应答，棋局已保留。",
      "電腦未能應答，棋局已保留。",
      "The engine could not move. Your position is preserved.",
      "エンジンが応答しません。局面は保持されています。",
      "엔진이 응답하지 않았습니다. 현재 국면을 유지합니다.",
    ],
  };
  const languages = ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"];
  for (const [i, locale] of languages.entries()) {
    const catalog = WorkTimeApp.data.locales[locale];
    for (const [key, values] of Object.entries(labels))
      catalog["games.chess." + key] = values[[0, 1, 1, 2, 3, 4][i]];
    if (locale === "zh-HK") catalog["games.chess.name"] = "國際象棋";
    for (const key of ["normal", "hard"])
      catalog["games.chess." + key] = catalog["games.xiangqi.ai" + key];
  }
})();
