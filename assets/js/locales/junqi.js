"use strict";
(() => {
  const messages = {
    name: ["军棋", "軍棋", "Junqi", "軍棋", "군기"],
    description: [
      "翻开军棋，沿铁路调兵，排雷夺旗。",
      "翻開軍棋，沿鐵路調兵，排雷奪旗。",
      "Reveal pieces, use the railways and clear mines to capture the flag.",
      "駒をめくり、鉄道を使い、地雷を除いて軍旗を奪います。",
      "말을 뒤집고 철도를 이용해 지뢰를 제거하고 군기를 차지하세요.",
    ],
    rules: [
      "红方先行。每回合翻一枚暗子，或移动己方明子。铁路可直行，工兵可转弯，行营内的棋子受保护。军衔高者胜，同级或遇炸弹同归于尽。工兵可排雷，炸弹可与雷同毁。清除敌方三枚地雷后可夺旗。无棋可走判负，连续 80 手无人翻棋或吃子判和。",
      "紅方先行。每回合翻一枚暗子，或移動己方明子。鐵路可直行，工兵可轉彎，行營內的棋子受保護。軍階高者勝，同級或遇炸彈同歸於盡。工兵可排雷，炸彈可與雷同毀。清除敵方三枚地雷後可奪旗。無棋可走判負，連續 80 手無人翻棋或吃子判和。",
      "Red starts. Reveal any tile or move a friendly piece. Rail moves are straight except for engineers. Camps protect occupants. Higher rank wins, ties and bombs remove both. Engineers clear mines. Clear all three enemy mines to take the flag. No action loses. 80 plies without a reveal or capture draw.",
      "赤が先手。駒をめくるか自軍の駒を動かします。鉄道では工兵だけが曲がれ、行営の駒は守られます。上位が勝ち、同格・爆弾は相打ち。工兵で地雷を除き、敵の地雷3個を除くと軍旗を奪えます。手詰まりは負け、80手進展がないと引き分けです。",
      "빨강이 선공합니다. 말을 뒤집거나 내 말을 움직이세요. 철도에서 공병만 방향을 바꿀 수 있고 진지 안의 말은 보호됩니다. 높은 계급이 이기고 동급과 폭탄은 함께 사라집니다. 공병은 지뢰를 제거합니다. 적 지뢰 셋을 없앤 뒤 군기를 차지하세요. 둘 수 없으면 패배, 80수 동안 공개나 포획이 없으면 무승부입니다.",
    ],
    ranks: [
      "工兵|排长|连长|营长|团长|旅长|师长|军长|司令|炸弹|地雷|军旗",
      "工兵|排長|連長|營長|團長|旅長|師長|軍長|司令|炸彈|地雷|軍旗",
      "Eng|Lt|Capt|Maj|Col|Brig|Div|Gen|Cmd|Bomb|Mine|Flag",
      "工兵|小隊|中隊|大隊|連隊|旅団|師団|軍長|司令|爆弾|地雷|軍旗",
      "공병|소대장|중대장|대대장|연대장|여단장|사단장|군단장|사령관|폭탄|지뢰|군기",
    ],
    covered: ["暗子", "暗子", "Hidden piece", "伏せ駒", "숨은 말"],
    target: ["可到达", "可到達", "Destination", "移動先", "이동 가능"],
    turn: [
      "轮到{side}翻棋或走棋",
      "輪到{side}翻棋或走棋",
      "{side} to reveal or move",
      "{side}の手番",
      "{side} 차례",
    ],
    redFirst: [
      "执红先手",
      "執紅先手",
      "Red · first",
      "赤・先手",
      "빨강 · 선공",
    ],
    blueSecond: [
      "执蓝后手",
      "執藍後手",
      "Blue · second",
      "青・後手",
      "파랑 · 후공",
    ],
  };
  const languages = ["zh-CN", "zh-TW", "zh-HK", "en", "ja", "ko"];
  for (const [key, labels] of Object.entries(messages))
    [0, 1, 1, 2, 3, 4].forEach((col, i) => {
      WorkTimeApp.data.locales[languages[i]]["games.junqi." + key] =
        labels[col];
    });
})();
