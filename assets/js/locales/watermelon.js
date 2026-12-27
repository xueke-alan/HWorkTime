"use strict";
(() => {
  const labels = {
    name: [
      "合成大西瓜",
      "合成大西瓜",
      "合成大西瓜",
      "Watermelon Merge",
      "大玉スイカをつくろう",
      "수박 합치기",
    ],
    description: [
      "投下水果，让相同的两颗碰在一起。从一粒葡萄，一路合成大西瓜。",
      "放下水果，讓相同的兩顆碰在一起。從一顆葡萄，一路合成大西瓜。",
      "放下水果，讓相同的兩顆碰在一起。從一顆提子，一路合成大西瓜。",
      "Drop fruit and bring matching pairs together. Grow a single grape into a whole watermelon.",
      "同じ果物をぶつけて合体させ、小さなぶどうから大きなスイカを作ろう。",
      "같은 과일을 떨어뜨려 합치고 작은 포도알로 커다란 수박을 만드세요.",
    ],
    controls: [
      "移动鼠标瞄准，点击投下。触屏拖动后松手投下。键盘用 ← → 瞄准，空格投放。",
      "移動滑鼠瞄準，點擊投下。觸控拖曳後放開投下。鍵盤用 ← → 瞄準，空白鍵投放。",
      "移動滑鼠瞄準，點擊投下。觸控拖曳後放開投下。鍵盤用 ← → 瞄準，空白鍵投放。",
      "Move the mouse to aim and click to drop. On touchscreens, drag and release. Use ← → and Space on a keyboard.",
      "マウスで狙い、クリックで落とします。タッチ操作ではドラッグして離します。キーボードは ← → とスペースで操作できます。",
      "마우스로 조준한 뒤 클릭해 떨어뜨리세요. 터치 화면에서는 드래그한 뒤 손을 떼세요. 키보드는 ← →와 스페이스바를 사용하세요.",
    ],
    score: ["分数", "分數", "分數", "Score", "スコア", "점수"],
    next: ["下一个", "下一個", "下一個", "Next", "つぎ", "다음"],
    trophy: [
      "单局达到 {score} 分",
      "單局達到 {score} 分",
      "單局達到 {score} 分",
      "Reach {score} points in one game",
      "1回のプレイで{score}点に到達",
      "한 게임에서 {score}점 달성",
    ],
    best: [
      "最高分数",
      "最高分數",
      "最高分數",
      "Best score",
      "最高スコア",
      "최고 점수",
    ],
    sequence: [
      "合成顺序",
      "合成順序",
      "合成次序",
      "Fruit sequence",
      "果物の順番",
      "합성 순서",
    ],
    warning: [
      "水果快堆到红线了",
      "水果快堆到紅線了",
      "水果快堆到紅線了",
      "Fruit is nearing the line",
      "果物が線に近づいています",
      "과일이 선에 가까워졌어요",
    ],
    whole: [
      "合成大西瓜！",
      "合成大西瓜！",
      "合成大西瓜！",
      "Watermelon!",
      "大玉スイカ完成！",
      "수박 완성!",
    ],
    fruits: [
      "葡萄、樱桃、橘子、柠檬、猕猴桃、番茄、桃子、菠萝、椰子、半个西瓜、大西瓜",
      "葡萄、櫻桃、橘子、檸檬、奇異果、番茄、桃子、鳳梨、椰子、半個西瓜、大西瓜",
      "提子、車厘子、橙、檸檬、奇異果、番茄、桃、菠蘿、椰子、半個西瓜、大西瓜",
      "Grape,Cherry,Orange,Lemon,Kiwi,Tomato,Peach,Pineapple,Coconut,Half watermelon,Watermelon",
      "ぶどう、さくらんぼ、みかん、レモン、キウイ、トマト、桃、パイナップル、ココナッツ、半分のスイカ、大玉スイカ",
      "포도,체리,귤,레몬,키위,토마토,복숭아,파인애플,코코넛,반쪽 수박,수박",
    ],
  };
  ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"].forEach((lang, i) => {
    for (const [key, values] of Object.entries(labels))
      WorkTimeApp.data.locales[lang]["games.watermelon." + key] = values[i];
  });
})();
