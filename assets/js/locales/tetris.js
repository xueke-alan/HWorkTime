"use strict";
(() => {
  const keys = [
    "name",
    "description",
    "lines",
    "level",
    "next",
    "over",
    "result",
    "board",
    "help",
  ];
  const traditional = [
    "俄羅斯方塊",
    "移動和旋轉方塊，填滿橫行來消除得分。",
    "消除行數",
    "等級",
    "接下來",
    "遊戲結束",
    "得分 {score} · 消除 {lines} 行",
    "俄羅斯方塊棋盤",
    "← → 或 A D 左右移動，↑ 或 W 順時針旋轉，↓ 或 S 加速下落。\n滑鼠左鍵點按向左一格，右鍵點按向右一格。按住左鍵加速下落，放開即停。滾輪向上為順時針旋轉，向下為逆時針。觸控時輕點棋盤左半或右半可移動，長按可下落，向上滑動可旋轉。\n左側依序顯示接下來三個方塊，虛線標示落點。同時消除 1、2、3、4 行可得 100、300、500、800 分，再乘以目前等級。每消除 10 行升一級，加速下落每格加 1 分。",
  ];
  const messages = {
    "zh-CN": [
      "俄罗斯方块",
      "移动和旋转方块，填满横行来消除得分。",
      "消除行数",
      "等级",
      "接下来",
      "游戏结束",
      "得分 {score} · 消除 {lines} 行",
      "俄罗斯方块棋盘",
      "← → 或 A D 左右移动，↑ 或 W 顺时针旋转，↓ 或 S 加速下落。\n鼠标左键单击左移一格，右键单击右移一格。按住左键加速下落，松开即停。滚轮向上顺时针旋转，向下逆时针旋转。触屏时轻点棋盘左半区或右半区移动，长按下落，上滑旋转。\n左侧依次显示接下来三个方块，虚线标示落点。一次消除 1、2、3、4 行分别得 100、300、500、800 分，再乘以当前等级。每消除 10 行升一级，加速下落每格加 1 分。",
    ],
    "zh-TW": traditional,
    "zh-HK": traditional,
    en: [
      "Tetris",
      "Move and rotate pieces to fill and clear rows.",
      "Lines",
      "Level",
      "Up next",
      "Game over",
      "Score {score} · Lines {lines}",
      "Tetris board",
      "Move with ← → or A/D, rotate clockwise with ↑ or W, and soft drop with ↓ or S.\nLeft-click to move one cell left or right-click to move one cell right. Hold the left button to soft drop and release to stop. Scroll up to rotate clockwise or down to rotate counterclockwise. On touchscreens, tap either half to move, hold to drop, or swipe up to rotate.\nThe left panel shows the next three pieces. The outline marks the landing position. Clear 1, 2, 3 or 4 rows for 100, 300, 500 or 800 points times your level. Level up every 10 lines. Soft drops earn 1 point per cell.",
    ],
    ja: [
      "テトリス",
      "ブロックを動かして回転させ、横一列をそろえて消そう。",
      "消したライン",
      "レベル",
      "次のブロック",
      "ゲームオーバー",
      "スコア {score} · {lines} ライン",
      "テトリスの盤面",
      "← → または A・D で左右移動、↑ または W で右回転、↓ または S でソフトドロップします。\n左クリックで左に1マス、右クリックで右に1マス移動します。左ボタンを長押しするとソフトドロップし、離すと止まります。ホイールを上に回すと右回転、下に回すと左回転します。タッチ操作は盤面の左右をタップして移動、長押しで落下、上スワイプで回転です。\n左側に次の3個が順番に表示され、点線は落下地点を示します。一度に1、2、3、4ラインを消すと、それぞれ100、300、500、800点に現在のレベルを掛けた得点になります。10ラインごとにレベルアップし、ソフトドロップは1マス1点です。",
    ],
    ko: [
      "테트리스",
      "블록을 옮기고 돌려 가로줄을 채우세요.",
      "지운 줄",
      "레벨",
      "다음 블록",
      "게임 종료",
      "점수 {score} · 지운 줄 {lines}",
      "테트리스 보드",
      "← → 또는 A/D로 좌우 이동하고, ↑ 또는 W로 시계 방향으로 회전하세요. ↓ 또는 S를 누르면 빠르게 내려갑니다.\n왼쪽 클릭으로 왼쪽 한 칸, 오른쪽 클릭으로 오른쪽 한 칸 이동합니다. 왼쪽 버튼을 길게 누르면 빠르게 내려가고 놓으면 멈춥니다. 휠을 위로 굴리면 시계 방향, 아래로 굴리면 반시계 방향으로 회전합니다. 터치 화면에서는 보드의 왼쪽이나 오른쪽을 탭해 이동하고, 길게 눌러 내리거나 위로 밀어 회전하세요.\n왼쪽에는 다음 블록 3개가 순서대로 표시됩니다. 점선은 착지 위치입니다. 한 번에 1·2·3·4줄을 지우면 각각 100·300·500·800점에 현재 레벨을 곱한 점수를 얻습니다. 10줄마다 레벨이 오르고 수동으로 내리면 칸당 1점입니다.",
    ],
  };
  for (const [locale, values] of Object.entries(messages)) {
    keys.forEach((key, i) => {
      WorkTimeApp.data.locales[locale]["games.tetris." + key] = values[i];
    });
  }
  const trophyRequirements = {
    "zh-CN": "在单局手动对局中达到 {score} 分",
    "zh-TW": "在單局手動對局中達到 {score} 分",
    "zh-HK": "在單局手動對局中達到 {score} 分",
    en: "Score {score} points in a single manual game",
    ja: "手動プレイの1ゲームで {score} 点に到達する",
    ko: "직접 플레이한 한 게임에서 {score}점 달성하기",
  };
  for (const [locale, text] of Object.entries(trophyRequirements))
    WorkTimeApp.data.locales[locale]["games.tetris.trophy"] = text;
})();
