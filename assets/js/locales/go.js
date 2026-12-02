"use strict";
(() => {
  const messages = {
    name: ["围棋", "圍棋", "Go", "囲碁", "바둑"],
    description: [
      "黑先。围住对方棋子的最后一口气即可提子。连续停两手后确认死活，按中国数子法结算，黑贴 3¾ 子。",
      "黑先。圍住對方棋子的最後一口氣即可提子。連續停兩手後確認死活，按中國數子法結算，黑貼 3¾ 子。",
      "Black plays first. Capture stones by taking their last liberty. After two passes, agree on dead stones and count Chinese area with 7.5 komi for White.",
      "黒が先手。相手の石の最後の呼吸点を詰めると取れます。連続パス後に死石を確認し、中国式で数えます。コミは7目半です。",
      "흑이 먼저 둡니다. 상대 돌의 마지막 활로를 막으면 잡습니다. 연속 두 번 패스한 뒤 사석을 확인하고 중국식으로 계산합니다. 백 덤은 7집 반입니다.",
    ],
    size: ["棋盘", "棋盤", "Board size", "盤の大きさ", "바둑판"],
    easy: ["简单", "簡單", "Easy", "初級", "쉬움"],
    normal: ["普通", "普通", "Normal", "中級", "보통"],
    hard: ["困难", "困難", "Hard", "上級", "어려움"],
    komi: [
      "黑贴 3¾ 子",
      "黑貼 3¾ 子",
      "White komi 7.5",
      "コミ7目半",
      "백 덤 7집 반",
    ],
    pass: ["停一手", "停一手", "Pass", "パス", "한 수 쉼"],
    passed: [
      "{side}停了一手。",
      "{side}停了一手。",
      "{side} passed.",
      "{side}がパスしました。",
      "{side}이 한 수 쉬었습니다.",
    ],
    resign: ["认输", "認輸", "Resign", "投了", "기권"],
    confirmResign: [
      "确认认输",
      "確認認輸",
      "Confirm resignation",
      "投了する",
      "기권 확정",
    ],
    resume: [
      "继续对弈",
      "繼續對弈",
      "Continue play",
      "対局を続ける",
      "대국 계속",
    ],
    confirm: ["确认数子", "確認數子", "Accept score", "地を確認", "계가 확인"],
    agree: [
      "点棋块可标记或撤销死子。请{side}确认数子。",
      "點棋塊可標記或撤銷死子。請{side}確認數子。",
      "Select a group to toggle dead stones. {side} to accept the score.",
      "石の一団を選んで死石を切り替えます。{side}が地を確認してください。",
      "돌무리를 눌러 사석 표시를 바꾸세요. {side}이 계가를 확인할 차례입니다.",
    ],
    review: [
      "请核对死子标记。点棋块可修改，有争议可继续对弈。",
      "請核對死子標記。點棋塊可修改，有爭議可繼續對弈。",
      "Review marked dead groups. Select a group to change it, or continue play to settle a dispute.",
      "死石を確認してください。石を選んで変更するか、対局を再開できます。",
      "사석을 확인하세요. 돌무리를 눌러 수정하거나 대국을 계속할 수 있습니다.",
    ],
    dead: ["死子", "死子", "Dead", "死石", "사석"],
    points: [
      "黑占 {black} 点 · 白占 {white} 点，另加贴点 7.5",
      "黑佔 {black} 點 · 白佔 {white} 點，另加貼點 7.5",
      "Black area {black} · White area {white} + 7.5 komi",
      "黒の面積 {black}・白の面積 {white} ＋ コミ7目半",
      "흑 점유 {black} · 백 점유 {white} + 덤 7.5",
    ],
    result: [
      "{side}胜 {n} 子",
      "{side}勝 {n} 子",
      "{side} wins by {n} points",
      "{side}の{n}目勝ち",
      "{side} {n}집 승",
    ],
    resigned: [
      "{side}认输，{winner}获胜",
      "{side}認輸，{winner}獲勝",
      "{side} resigned. {winner} wins.",
      "{side}が投了し、{winner}の勝ち",
      "{side} 기권, {winner} 승리",
    ],
    failed: [
      "围棋模型加载或计算失败，可重试。",
      "圍棋模型載入或計算失敗，可重試。",
      "KataGo could not finish. Retry to continue.",
      "囲碁モデルの処理に失敗しました。再試行できます。",
      "바둑 모델을 실행하지 못했습니다. 다시 시도하세요.",
    ],
    retry: ["重试", "重試", "Retry", "再試行", "다시 시도"],
    illegal: [
      "此处不能落子：禁自杀或全局同形。",
      "此處不能落子：禁自殺或全局同形。",
      "Illegal move: suicide or repeated position.",
      "自殺手または同形反復のため打てません。",
      "자충 또는 동형 반복으로 둘 수 없습니다.",
    ],
  };
  for (const size of [19, 13, 9])
    messages["size" + size] = [
      size + " 路",
      size + " 路",
      size + " × " + size,
      size + "路盤",
      size + "줄",
    ];
  for (const [key, labels] of Object.entries(messages)) {
    ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"].forEach((lang, i) => {
      WorkTimeApp.data.locales[lang]["games.go." + key] =
        labels[[0, 1, 1, 2, 3, 4][i]];
    });
  }
})();
