"use strict";
(() => {
  const messages = {
    name: ["步步为营", "步步為營", "Quoridor", "コリドール", "쿼리도"],
    description: [
      "向对岸前进，用围墙迫使对手绕路。",
      "向對岸前進，用圍牆迫使對手繞路。",
      "Race to the far side and use walls to slow your opponent.",
      "壁で相手を遠回りさせながら対岸を目指そう。",
      "벽으로 상대의 길을 늦추며 건너편에 먼저 도착하세요.",
    ],
    guide: ["玩法说明", "玩法說明", "How to play", "遊び方", "게임 방법"],
    rules: [
      "先到达对面底线任意一格即获胜。每回合上下左右走一格，或放一面长两格的墙。与对手相邻且中间无墙时可直跳；直跳被墙或边界挡住时，可跳到对手能通行的侧面。双方各有十面墙，不能重叠、交叉或封死任何一方。路线预览显示绕墙的最短路线，不计棋子占位。",
      "先到達對面底線任意一格即獲勝。每回合上下左右走一格，或放一面長兩格的牆。與對手相鄰且中間無牆時可直跳；直跳被牆或邊界擋住時，可跳到對手能通行的側面。雙方各有十面牆，不能重疊、交叉或封死任何一方。路線預覽顯示繞牆的最短路線，不計棋子佔位。",
      "Reach any square of the opposite row first. Move one square orthogonally or place a two-square wall. Jump over an adjacent opponent if no wall separates you. If a wall or edge blocks the landing, jump to an open side of the opponent. Each player has ten walls. Walls cannot overlap, cross or cut off either player. Routes show the shortest paths around walls, ignoring pawns.",
      "反対側の列に先に着くと勝ちです。縦横に1マス進むか、2マス分の壁を置きます。壁を挟まず隣にいる相手は飛び越せます。着地点が壁や盤端でふさがれている場合は相手の横の空いたマスへ跳べます。壁は各10枚。重ねたり交差させたり、どちらかの道を完全にふさぐことはできません。経路表示は駒を除いて最短の道を示します。",
      "반대편 끝줄에 먼저 도착하면 승리합니다. 상하좌우로 한 칸 이동하거나 두 칸 길이의 벽을 놓습니다. 벽 없이 인접한 상대는 뛰어넘을 수 있습니다. 뒤쪽이 벽이나 가장자리로 막히면 상대 옆의 열린 칸으로 뜁니다. 각자 벽은 열 개입니다. 벽을 겹치거나 교차시키거나 어느 한쪽의 길을 완전히 막을 수 없습니다. 경로는 말을 제외한 최단 거리입니다.",
    ],
    walk: ["走子", "走子", "Move pawn", "駒を動かす", "말 이동"],
    horizontal: ["横墙", "橫牆", "Horizontal wall", "横の壁", "가로 벽"],
    vertical: ["竖墙", "豎牆", "Vertical wall", "縦の壁", "세로 벽"],
    routes: ["路线预览", "路線預覽", "Show routes", "経路表示", "경로 표시"],
    selectWall: [
      "点选格缝预览墙位。",
      "點選格縫預覽牆位。",
      "Select a gap to preview a wall.",
      "隙間を選んで壁を仮置きします。",
      "틈을 선택해 벽을 미리 보세요.",
    ],
    confirmWall: [
      "再点同一位置放墙。",
      "再點同一位置放牆。",
      "Select the same gap again to place the wall.",
      "同じ位置をもう一度選ぶと確定します。",
      "같은 위치를 다시 선택해 벽을 놓으세요.",
    ],
    invalidWall: [
      "这里不能放墙，请换个位置。",
      "這裡不能放牆，請換個位置。",
      "A wall cannot be placed here. Choose another gap.",
      "ここには置けません。別の隙間を選んでください。",
      "여기에는 놓을 수 없습니다. 다른 틈을 선택하세요.",
    ],
    walls: [
      "墙 {count}/10",
      "牆 {count}/10",
      "Walls {count}/10",
      "壁 {count}/10",
      "벽 {count}/10",
    ],
    steps: [
      "步数 {count}",
      "步數 {count}",
      "Moves {count}",
      "{count}手",
      "{count}수",
    ],
    turn: [
      "轮到{side}",
      "輪到{side}",
      "{side} to play",
      "{side}の手番",
      "{side} 차례",
    ],
    normal: ["普通", "普通", "Normal", "ふつう", "보통"],
    first: ["我先手", "我先手", "Play first", "先手で対局", "선공으로 시작"],
    second: ["我后手", "我後手", "Play second", "後手で対局", "후공으로 시작"],
    blue: ["蓝方", "藍方", "Blue", "青", "파랑"],
    red: ["红方", "紅方", "Red", "赤", "빨강"],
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
      WorkTimeApp.data.locales[locale]["games.quoridor." + key] = labels[i];
  }
})();
