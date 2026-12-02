"use strict";
(() => {
  const languages = ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"];
  const labels = {
    name: [
      "弹球打砖块",
      "彈球打磚塊",
      "彈球打磚塊",
      "Brick Breaker",
      "ブロック崩し",
      "벽돌 깨기",
    ],
    description: [
      "移动挡板接球，击碎三关的全部砖块。每块 10 分，每局有三条命。",
      "移動擋板接球，擊碎三關的所有磚塊。每塊 10 分，每局有三條命。",
      "移動擋板接球，擊碎三關的所有磚塊。每塊 10 分，每局有三條命。",
      "Bounce the ball through three brick formations. Start with three lives and earn 10 points per brick.",
      "パドルで球を打ち返し、3面のブロックをすべて壊そう。残機は3つ、ブロック1個につき10点。",
      "공을 튕겨 세 스테이지의 벽돌을 모두 깨세요. 목숨은 세 개이며 벽돌 하나당 10점입니다.",
    ],
    controls: [
      "鼠标移动、触屏拖动或按 ← → 控制挡板。空格发球或暂停。",
      "移動滑鼠、觸控拖曳或按 ← → 控制擋板。空白鍵發球或暫停。",
      "移動滑鼠、觸控拖曳或按 ← → 控制擋板。空白鍵發球或暫停。",
      "Move the mouse, drag on the court, or use ← → to steer. Press Space to serve or pause.",
      "マウス、ドラッグ、または ← → でパドルを操作。スペースで発射・一時停止。",
      "마우스를 움직이거나 화면을 드래그하거나 ← → 키로 패들을 움직이세요. 스페이스바로 발사하거나 일시 정지합니다.",
    ],
    level: ["关卡", "關卡", "關卡", "Stage", "ステージ", "스테이지"],
    lives: ["剩余生命", "剩餘生命", "剩餘生命", "Lives", "残機", "목숨"],
    stage1: [
      "第一关 · 彩带",
      "第一關 · 彩帶",
      "第一關 · 彩帶",
      "Stage 1 · Ribbons",
      "第1面 · リボン",
      "1단계 · 리본",
    ],
    stage2: [
      "第二关 · 飞翼",
      "第二關 · 飛翼",
      "第二關 · 飛翼",
      "Stage 2 · Wings",
      "第2面 · 翼",
      "2단계 · 날개",
    ],
    stage3: [
      "第三关 · 花窗",
      "第三關 · 花窗",
      "第三關 · 花窗",
      "Stage 3 · Rosette",
      "第3面 · 花窓",
      "3단계 · 꽃창",
    ],
    aim: [
      "用挡板两端接球，反弹角度更大。",
      "用擋板兩端接球，反彈角度更大。",
      "用擋板兩端接球，反彈角度更大。",
      "Catch the ball near an edge for a wider angle.",
      "パドルの端で打つと球が斜めに飛びます。",
      "패들 끝으로 받으면 공이 더 비스듬하게 튕깁니다.",
    ],
    serve: ["发球", "發球", "發球", "Serve", "発射", "발사"],
    next: [
      "进入下一关",
      "進入下一關",
      "進入下一關",
      "Play next stage",
      "次の面へ",
      "다음 단계",
    ],
    cleared: [
      "本关已清空",
      "本關已清空",
      "本關已清空",
      "Stage cleared",
      "ステージクリア",
      "스테이지 클리어",
    ],
    won: [
      "三关全通！",
      "三關全通！",
      "三關全通！",
      "All stages cleared!",
      "全面クリア！",
      "모든 스테이지 클리어!",
    ],
    lost: [
      "本局结束",
      "本局結束",
      "本局結束",
      "Game over",
      "ゲーム終了",
      "게임 종료",
    ],
  };
  for (const [key, values] of Object.entries(labels))
    languages.forEach((language, index) => {
      WorkTimeApp.data.locales[language]["games.breakout." + key] =
        values[index];
    });
})();
