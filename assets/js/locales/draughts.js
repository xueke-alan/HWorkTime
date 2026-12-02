"use strict";
(() => {
  const labels = {
    name: [
      "国际跳棋",
      "國際跳棋",
      "International draughts",
      "国際ドラフツ",
      "국제 체커",
    ],
    description: [
      "在百格棋盘上沿斜线行棋。有子必吃，选择能吃最多子的一条路线。",
      "在百格棋盤上沿斜線行棋。有子必吃，選擇能吃最多子的一條路線。",
      "Play on 100 squares. Captures are compulsory. Choose a route that takes the most pieces.",
      "100マスの盤で斜めに進みます。取れるときは最も多く取る手を選びます。",
      "100칸의 판에서 대각선으로 움직입니다. 잡을 수 있으면 가장 많은 말을 잡아야 합니다.",
    ],
    whiteFirst: [
      "执白 · 先手",
      "執白 · 先手",
      "White · First",
      "白・先手",
      "백 · 선공",
    ],
    blackSecond: [
      "执黑 · 后手",
      "執黑 · 後手",
      "Black · Second",
      "黒・後手",
      "흑 · 후공",
    ],
    engine: [
      "Scan 3.1 · 自我对弈训练权重",
      "Scan 3.1 · 自我對弈訓練權重",
      "Scan 3.1 · Self-play trained weights",
      "Scan 3.1・自己対局で学習した重み",
      "Scan 3.1 · 자가 대국 학습 가중치",
    ],
    engineError: [
      "电脑对手加载或运算失败，棋局已保留。",
      "電腦對手載入或運算失敗，棋局已保留。",
      "The engine could not finish its turn. Your position is preserved.",
      "エンジンが着手できませんでした。局面は保持されています。",
      "엔진이 수를 두지 못했습니다. 현재 위치를 유지합니다.",
    ],
    retry: ["重试", "重試", "Retry", "再試行", "다시 시도"],
    practice: ["战术闯关", "戰術闖關", "Tactics", "戦術問題", "전술 문제"],
    beginner: ["入门", "入門", "Beginner", "入門", "입문"],
    intermediate: ["进阶", "進階", "Intermediate", "中級", "중급"],
    challenge: ["挑战", "挑戰", "Challenge", "上級", "도전"],
    capture: [
      "一手吃 {n} 子",
      "一手吃 {n} 子",
      "Capture {n} in one turn",
      "1手で{n}枚取る",
      "한 수에 말 {n}개 잡기",
    ],
    crown: [
      "并升王",
      "並升王",
      "and promote",
      "・キングに昇格",
      " · 킹으로 승격",
    ],
    target: [
      "停在 {s} 号格",
      "停在 {s} 號格",
      "Finish on {s}",
      "{s}番で止まる",
      "{s}번에서 끝내기",
    ],
    king: ["王棋", "王棋", "King", "キング", "킹"],
    nextJump: [
      "继续连吃，选择下一个落点。",
      "繼續連吃，選擇下一個落點。",
      "Continue the capture. Choose the next landing square.",
      "次に着地するマスを選んでください。",
      "연속 잡기를 이어 갈 착지점을 고르세요.",
    ],
    tryAgain: [
      "这条路线没有完成目标，再试一次。",
      "這條路線沒有完成目標，再試一次。",
      "That route missed the goal. Try another.",
      "目標に届きませんでした。別の経路を試してください。",
      "목표에 도달하지 못했습니다. 다른 경로를 시도하세요.",
    ],
    solved: ["已通关", "已通關", "Solved", "クリア", "완료"],
    next: ["下一题", "下一題", "Next puzzle", "次の問題", "다음 문제"],
    resume: ["继续对局", "繼續對局", "Resume match", "対局を再開", "대국 계속"],
    compulsory: [
      "须吃 {n} 子",
      "須吃 {n} 子",
      "Must capture {n}",
      "{n}枚取る必要があります",
      "말 {n}개를 잡아야 합니다",
    ],
  };
  const locales = ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"];
  for (const [key, columns] of Object.entries(labels))
    [0, 1, 1, 2, 3, 4].forEach((c, i) => {
      WorkTimeApp.data.locales[locales[i]]["games.draughts." + key] =
        columns[c];
    });
})();
