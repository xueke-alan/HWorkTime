"use strict";
(() => {
  const messages = {
    first: ["先手", "先手", "Play first", "先手", "선공"],
    second: ["后手", "後手", "Play second", "後手", "후공"],
    name: ["四子连珠", "四子連珠", "Connect Four", "四目並べ", "사목"],
    description: [
      "选择一列投下棋子。先在横、竖或斜线上连成四枚同色棋子的一方获胜。",
      "選擇一列投下棋子。先在橫、豎或斜線上連成四枚同色棋子的一方獲勝。",
      "Choose a column to drop a disc. Connect four horizontally, vertically or diagonally to win.",
      "列を選んでコマを落とし、縦・横・斜めのいずれかに4個並べましょう。",
      "열을 골라 돌을 떨어뜨리세요. 가로, 세로 또는 대각선으로 돌 네 개를 먼저 이으면 이깁니다.",
    ],
    coral: [
      "浅珊瑚色",
      "淺珊瑚色",
      "Pale coral",
      "淡いコーラル",
      "연한 산호색",
    ],
    indigo: ["浅蓝色", "淺藍色", "Soft blue", "淡い青", "연한 파란색"],
    column: ["第{n}列", "第{n}列", "Column {n}", "{n}列目", "{n}열"],
    row: [
      "落在自底向上第{n}格",
      "落在自底向上第{n}格",
      "Lands in row {n} from the bottom",
      "下から{n}段目に落下",
      "아래에서 {n}번째 칸에 착지",
    ],
    full: [
      "此列已满",
      "此列已滿",
      "Column full",
      "この列は満杯です",
      "가득 찬 열",
    ],
  };
  const locales = ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"];
  for (const [i, locale] of locales.entries()) {
    const labels = WorkTimeApp.data.locales[locale];
    for (const [key, values] of Object.entries(messages))
      labels["games.connectFour." + key] = values[[0, 1, 1, 2, 3, 4][i]];
    for (const key of ["turn", "victory", "setup"])
      labels["games.connectFour." + key] = labels["games.reversi." + key];
  }
})();
