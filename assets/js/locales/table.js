"use strict";
(() => {
  const locales = ["zh-CN", "en", "zh-TW", "zh-HK", "ja", "ko"];
  const labels = {
    local: [
      "返回单机",
      "Local game",
      "返回單機",
      "返回單機",
      "ローカルに戻る",
      "로컬로 돌아가기",
    ],
    help: [
      "选择同一共享目录，用房间编号加入。房主负责发牌和判定，请与信任的朋友组局。房主需保持在线，续局请使用原设备。",
      "Join with the same shared folder and room code. Play with a trusted host who deals, checks moves and stays online. Resume on the original device.",
      "選擇相同的共用資料夾，用房間代碼加入。房主負責發牌和判定，請和信任的朋友遊玩。房主需保持連線，續局請使用原裝置。",
      "選擇相同的共用資料夾，用房間編號加入。房主負責發牌及判定，請與信任的朋友遊玩。房主需保持連線，續局請使用原裝置。",
      "同じ共有フォルダーとルームコードで参加します。配布と判定を行うホストは接続を維持してください。信頼できる相手と遊び、再開には元の端末を使います。",
      "같은 공유 폴더와 방 코드로 참가하세요. 신뢰할 수 있는 방장이 패를 나누고 판정하며 연결을 유지해야 합니다. 원래 기기에서 이어 하세요.",
    ],
    hand: [
      "我的手牌",
      "My hand",
      "我的手牌",
      "我的手牌",
      "自分の手札",
      "내 패",
    ],
    race: [
      "共 13 题，每题最先答对得 1 分，以房主收到的顺序为准。",
      "13 hands. First correct answer received by the host earns 1 point.",
      "共 13 題，每題最先答對得 1 分，以房主收到的順序為準。",
      "共 13 題，每題最先答對得 1 分，以房主收到的次序為準。",
      "全13問。ホストに最初に届いた正解に1点。",
      "총 13문제. 방장에게 가장 먼저 도착한 정답이 1점을 얻습니다.",
    ],
    impossible: ["无解", "No solution", "無解", "無解", "解なし", "해답 없음"],
    solvable: [
      "有解，再试试。",
      "Keep trying. There is a solution.",
      "有解，再試試。",
      "有解，再試試。",
      "解があります。再挑戦しましょう。",
      "답이 있습니다. 다시 도전하세요.",
    ],
    pairs: [
      "配对得 1 分并继续翻牌，翻错换人。",
      "Score 1 per pair and play again. A miss passes the turn.",
      "配對得 1 分並繼續翻牌，翻錯換人。",
      "配對得 1 分並繼續翻牌，翻錯換人。",
      "ペアで1点獲得し続行。違えば交代します。",
      "짝을 맞추면 1점을 받고 계속합니다. 틀리면 차례가 넘어갑니다.",
    ],
    group: [
      "组成新组",
      "Make group",
      "組成新組",
      "組成新組",
      "組を作る",
      "새 조합",
    ],
    rearrange: [
      "按顺序选牌组成新组。首次出牌至少 30 分，之后可选桌面上的牌重组。",
      "Select tiles in order to form groups. Open with 30 points before rearranging table tiles.",
      "依序選牌成組。首次出牌至少 30 分，之後可選桌上的牌重組。",
      "依次選牌成組。首次出牌至少 30 分，之後可選桌上的牌重組。",
      "順に選んで組を作ります。初回は30点以上。その後は場の牌も使えます。",
      "순서대로 골라 조합을 만드세요. 첫 등록은 30점 이상이며 그 후에는 테이블의 패도 재배열할 수 있습니다.",
    ],
    hint: ["提示", "Hint", "提示", "提示", "ヒント", "힌트"],
    passes: [
      "牌堆摸空后，所有人连续跳过一轮即结算。",
      "When the stock is empty, a full round of passes ends the hand.",
      "牌堆摸空後，所有人連續跳過一輪即結算。",
      "牌堆摸空後，所有人連續跳過一輪即結算。",
      "山札がなくなり全員が連続でパスすると終了です。",
      "더미가 비고 모두가 연속으로 패스하면 종료됩니다.",
    ],
    single: ["单局", "One hand", "單局", "單局", "一局", "한 판"],
  };
  for (const [key, values] of Object.entries(labels))
    locales.forEach((locale, i) => {
      WorkTimeApp.data.locales[locale]["games.table." + key] = values[i];
    });
})();
