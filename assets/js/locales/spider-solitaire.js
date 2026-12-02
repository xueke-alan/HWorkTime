"use strict";
(() => {
  const labels = {
    name: [
      "蜘蛛纸牌",
      "蜘蛛紙牌",
      "Spider Solitaire",
      "スパイダー ソリティア",
      "스파이더 솔리테어",
    ],
    description: [
      "在十列纸牌间移牌，收齐八组从 K 到 A 的同花顺。",
      "在十列紙牌間移牌，收齊八組從 K 到 A 的同花順。",
      "Build eight suited runs from King to Ace across ten columns.",
      "10列のカードを移動し、同じスートでKからAまでの組を8つ完成させましょう。",
      "열 개의 열에서 카드를 옮겨 같은 무늬의 K부터 A까지 여덟 세트를 완성하세요.",
    ],
    level1: ["单花色", "單花色", "1 suit", "1スート", "무늬 1개"],
    level2: ["双花色", "雙花色", "2 suits", "2スート", "무늬 2개"],
    level4: ["四花色", "四花色", "4 suits", "4スート", "무늬 4개"],
    moves: ["步数", "步數", "Moves", "手数", "이동 횟수"],
    time: ["用时", "用時", "Time", "経過時間", "시간"],
    runs: ["已收组数", "已收組數", "Runs", "完成した組", "완성 세트"],
    stock: [
      "发牌 · 剩 {n} 轮",
      "發牌 · 剩 {n} 輪",
      "Deal · {n} left",
      "配る · 残り{n}回",
      "카드 배분 · {n}회 남음",
    ],
    undo: ["撤销", "復原", "Undo", "元に戻す", "실행 취소"],
    card: [
      "第 {n} 列，{card}",
      "第 {n} 列，{card}",
      "Column {n}, {card}",
      "{n}列目、{card}",
      "{n}열, {card}",
    ],
    empty: [
      "第 {n} 列，空列",
      "第 {n} 列，空列",
      "Column {n}, empty",
      "{n}列目、空き列",
      "{n}열, 빈 열",
    ],
    fill: [
      "填满空列后才能发下一轮牌。",
      "填滿空列後才能發下一輪牌。",
      "Fill every empty column before dealing.",
      "空き列をすべて埋めてから配ってください。",
      "모든 빈 열을 채운 뒤 카드를 배분하세요.",
    ],
    won: [
      "八组同花顺已收齐",
      "八組同花順已收齊",
      "All eight runs complete",
      "8組すべて完成",
      "여덟 세트 완성",
    ],
    summary: [
      "共 {n} 步，用时 {time}。",
      "共 {n} 步，用時 {time}。",
      "{n} moves in {time}.",
      "{n}手、経過時間 {time}。",
      "{n}회 이동 · 소요 시간 {time}",
    ],
    help: [
      "将牌接在点数大一的明牌上，或移入空列。只有同花色连续降序的牌可以整叠移动。从 K 到 A 的同花顺会自动收走，收齐八组即获胜。没有空列时，可从余牌堆给每列发一张。按住一张牌或同花顺，拖到目标列后松开。方向键定位，回车选牌或落牌，Esc 取消。",
      "將牌接在點數大一的明牌上，或移入空列。只有同花色連續降序的牌可以整疊移動。從 K 到 A 的同花順會自動收走，收齊八組即獲勝。沒有空列時，可從餘牌堆給每列發一張。按住一張牌或同花順，拖到目標列後放開。方向鍵定位，Enter 選牌或放牌，Esc 取消。",
      "Place cards on a card one rank higher or in an empty column. A stack moves together only in descending order of one suit. A suited King-to-Ace run clears automatically. Complete eight to win. Deal one card to every column when none are empty. Press and hold a card or suited run, drag it to a column, then release. Use arrow keys to navigate, Enter to pick up or place, and Esc to cancel.",
      "数字が1つ大きいカードの上か空き列に移せます。同じスートの連番だけをまとめて動かせます。KからAまで揃うと自動的に回収され、8組でクリアです。空き列がないときは各列に1枚ずつ配れます。カードや組を押したまま移動先の列にドラッグし、離してください。矢印キーで移動、Enterで選択・配置、Escで取り消します。",
      "한 단계 높은 카드 위나 빈 열로 옮기세요. 같은 무늬의 내림차순 연속 카드만 함께 옮길 수 있습니다. 같은 무늬로 K부터 A까지 모으면 자동으로 수거되며 여덟 세트를 완성하면 승리합니다. 빈 열이 없을 때 각 열에 한 장씩 배분할 수 있습니다. 카드나 같은 무늬의 연속 카드를 누른 채 원하는 열로 끌어 놓으세요. 방향키로 이동하고 Enter로 선택하거나 놓고 Esc로 취소하세요.",
    ],
  };
  for (const [locale, index] of Object.entries({
    "zh-CN": 0,
    "zh-TW": 1,
    "zh-HK": 1,
    en: 2,
    ja: 3,
    ko: 4,
  })) {
    for (const [key, words] of Object.entries(labels))
      WorkTimeApp.data.locales[locale]["games.spider." + key] = words[index];
  }
})();
