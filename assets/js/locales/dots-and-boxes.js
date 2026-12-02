"use strict";
(() => {
  const messages = {
    name: [
      "点格棋",
      "點格棋",
      "Dots and Boxes",
      "ドット＆ボックス",
      "점과 상자",
    ],
    description: [
      "连接相邻的点，封住方格得分。",
      "連接相鄰的點，封住方格得分。",
      "Join neighboring dots and claim boxes.",
      "隣り合う点を結び、マスを囲もう。",
      "이웃한 점을 이어 칸을 차지하세요.",
    ],
    rules: [
      "每次画一条横边或竖边。补上第四条边就占领该格，并继续画边。棋盘填满时，占格多的一方获胜。",
      "每次畫一條橫邊或豎邊。補上第四條邊就佔領該格，並繼續畫邊。棋盤填滿時，佔格多的一方獲勝。",
      "Draw one horizontal or vertical edge. Close a box to claim it and play again. The player with more boxes at the end wins.",
      "横か縦に線を1本引きます。マスを閉じると自分のものになり、続けて線を引けます。最後にマスの多い方が勝ちです。",
      "가로나 세로로 선 하나를 그으세요. 칸을 닫으면 그 칸을 얻고 한 번 더 둡니다. 마지막에 더 많은 칸을 차지한 쪽이 이깁니다.",
    ],
    size: ["棋盘大小", "棋盤大小", "Board size", "盤の大きさ", "판 크기"],
    normal: ["普通", "普通", "Normal", "ふつう", "보통"],
    first: ["我先手", "我先手", "Play first", "先手で対局", "선공으로 시작"],
    second: ["我后手", "我後手", "Play second", "後手で対局", "후공으로 시작"],
    blue: ["蓝方", "藍方", "Blue", "青", "파랑"],
    red: ["红方", "紅方", "Red", "赤", "빨강"],
    turn: [
      "轮到{side}画边",
      "輪到{side}畫邊",
      "{side} to draw",
      "{side}の手番",
      "{side} 차례",
    ],
    again: [
      "{side} +{gain}，继续画边",
      "{side} +{gain}，繼續畫邊",
      "{side} +{gain}, play again",
      "{side} +{gain}、続けてもう一手",
      "{side} +{gain}, 한 번 더",
    ],
    open: ["未画", "未畫", "open", "未使用", "빈 선"],
    edge: [
      "{from} 到 {to}，{side}",
      "{from} 到 {to}，{side}",
      "{from} to {to}, {side}",
      "{from} から {to}、{side}",
      "{from}에서 {to}, {side}",
    ],
  };
  for (const [locale, i] of Object.entries({
    "zh-CN": 0,
    "zh-TW": 1,
    "zh-HK": 1,
    en: 2,
    ja: 3,
    ko: 4,
  })) {
    for (const [key, labels] of Object.entries(messages))
      WorkTimeApp.data.locales[locale]["games.dots." + key] = labels[i];
  }
})();
