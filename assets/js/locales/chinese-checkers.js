"use strict";
(() => {
  const messages = {
    name: [
      "中国跳棋",
      "中國跳棋",
      "Chinese Checkers",
      "ダイヤモンドゲーム",
      "차이니즈 체커",
    ],
    description: [
      "在六角星棋盘上搭桥连跳，先将十颗棋子移入对面营地的一方获胜。",
      "在六角星棋盤上搭橋連跳，先將十顆棋子移入對面營地的一方獲勝。",
      "Step or chain hops across the star. Get all ten marbles into the opposite camp to win.",
      "星形の盤で連続ジャンプし、先に10個の駒を向かいの陣地に入れると勝利です。",
      "별 모양 판에서 연속으로 뛰어 구슬 10개를 먼저 맞은편 진영에 넣으면 이깁니다.",
    ],
    instructions: [
      "红方先行。选中己方棋子，再点高亮终点。每回合可走一格，或越过相邻的任意棋子连续跳跃，途中可以转向。十子全部进入对面营地即获胜。",
      "紅方先行。選中己方棋子，再點選亮起的終點。每回合可走一格，或越過相鄰的任意棋子連續跳躍，途中可以轉向。十子全部進入對面營地即獲勝。",
      "Red moves first. Select a marble, then a highlighted destination. Step one space or hop over adjacent marbles of either color, changing direction between hops. Move all ten into the opposite camp to win.",
      "赤が先手です。自分の駒を選び、光った目的地を選びます。隣へ1歩進むか、隣の駒を色に関係なく飛び越えます。連続ジャンプ中は方向を変えられます。10個すべてを向かいの陣地に入れると勝利です。",
      "빨강이 먼저 둡니다. 내 구슬을 선택한 뒤 표시된 도착점을 누르세요. 한 칸 이동하거나 어느 쪽 구슬이든 바로 옆 구슬을 뛰어넘을 수 있습니다. 연속 점프 중에는 방향을 바꿀 수 있습니다. 구슬 10개를 모두 맞은편 진영에 넣으면 이깁니다.",
    ],
    red: ["红方", "紅方", "Red", "赤", "빨강"],
    local: [
      "同屏对局",
      "同屏對局",
      "Pass and play",
      "同じ端末で対局",
      "한 기기에서 대국",
    ],
    playerCount: ["对局人数", "對局人數", "Players", "参加人数", "참가 인원"],
    players: [
      "{count} 人",
      "{count} 人",
      "{count} players",
      "{count} 人",
      "{count}명",
    ],
    green: ["绿方", "綠方", "Green", "緑", "초록"],
    purple: ["紫方", "紫方", "Purple", "紫", "보라"],
    gold: ["黄方", "黃方", "Yellow", "黄", "노랑"],
    cyan: ["青方", "青方", "Teal", "青緑", "청록"],
    blue: ["蓝方", "藍方", "Blue", "青", "파랑"],
    turn: [
      "轮到{side}走棋",
      "輪到{side}走棋",
      "{side} to move",
      "{side}の手番",
      "{side} 차례",
    ],
    moving: [
      "{side}走棋中",
      "{side}走棋中",
      "{side} is moving",
      "{side}が移動中",
      "{side} 이동 중",
    ],
  };
  const locales = WorkTimeApp.data.locales;
  for (const [locale, i] of Object.entries({
    "zh-CN": 0,
    "zh-TW": 1,
    "zh-HK": 1,
    en: 2,
    ja: 3,
    ko: 4,
  }))
    for (const [key, labels] of Object.entries(messages))
      locales[locale]["games.chineseCheckers." + key] = labels[i];
})();
