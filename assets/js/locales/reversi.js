"use strict";
(() => {
  const messages = {
    name: ["黑白棋", "黑白棋", "Reversi", "リバーシ", "오델로"],
    description: [
      "夹住并翻转对手的棋子，终局时棋子多的一方获胜。",
      "夾住並翻轉對手的棋子，終局時棋子多的一方獲勝。",
      "Bracket and flip opposing discs. Finish with the most discs to win.",
      "相手の石を挟んで裏返し、最後に石が多い側が勝ちます。",
      "상대 돌을 양쪽에서 끼워 뒤집으세요. 마지막에 돌이 더 많은 쪽이 이깁니다.",
    ],
    local: [
      "同屏双人",
      "同屏雙人",
      "Two players",
      "ふたりで対局",
      "둘이서 대국",
    ],
    setup: ["对局设置", "對局設定", "Match setup", "対局設定", "대국 설정"],
    black: ["黑方", "黑方", "Black", "黒", "흑"],
    white: ["白方", "白方", "White", "白", "백"],
    turn: [
      "轮到{side}落子",
      "輪到{side}落子",
      "{side} to move",
      "{side}の手番",
      "{side} 차례",
    ],
    pass: [
      "{side}无棋可下，跳过一回合。",
      "{side}無棋可下，跳過一回合。",
      "{side} has no legal move and passes.",
      "{side}は置ける場所がないためパス。",
      "{side}은 둘 곳이 없어 차례를 넘깁니다.",
    ],
    victory: [
      "{side}获胜",
      "{side}獲勝",
      "{side} wins",
      "{side}の勝ち",
      "{side} 승리",
    ],
    legal: ["可落子", "可落子", "Legal move", "着手可能", "둘 수 있음"],
    last: ["上一手", "上一手", "Last move", "直前の手", "마지막 수"],
  };
  const languages = ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"];
  for (const [key, labels] of Object.entries(messages))
    [0, 1, 1, 2, 3, 4].forEach((column, i) => {
      WorkTimeApp.data.locales[languages[i]]["games.reversi." + key] =
        labels[column];
    });
})();
