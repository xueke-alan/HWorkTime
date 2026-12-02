"use strict";
(() => {
  const messages = {
    "paodekuai.name": "跑得快|跑得快|Run Fast|跑得快|파오더콰이",
    "doudizhu.name": "斗地主|鬥地主|Fight the Landlord|闘地主|더우디주",
    "paodekuai.description":
      "三人各持 16 张牌，抢先出完手牌。|三人各持 16 張牌，搶先出完手牌。|Race two opponents to shed your 16 cards.|3人で16枚ずつ配り、先に上がりましょう。|세 명이 16장씩 받고 먼저 손패를 비웁니다.",
    "doudizhu.description":
      "叫分争地主，或与另一名农民合作先出完牌。|叫分爭地主，或與另一名農民合作先出完牌。|Bid to become landlord, or team up as farmers to finish first.|入札で地主になるか、農民同士で協力して上がりましょう。|입찰해 지주가 되거나 농민끼리 협력해 먼저 손패를 비우세요.",
    you: "你|你|You|あなた|나",
    panda: "团团|團團|Bao|バオ|바오",
    fox: "阿狸|阿狸|Foxy|コン|여우",
    rabbit: "小白|小白|Clover|モチ|토리",
    tiger: "虎仔|虎仔|Stripes|トラ|호야",
    koala: "考拉|無尾熊|Gumdrop|コアラ|코코",
    penguin: "小企鹅|小企鵝|Pip|ペン|펭이",
    otter: "水獭豆豆|水獺豆豆|Pebble|ラッコ|수달이",
    owl: "咕咕|咕咕|Hoot|ホー|부엉이",
    dealing: "发牌中|發牌中|Dealing|配札中|패 돌리는 중",
    base: "底分 {n}|底分 {n}|Base {n}|基本点 {n}|기본 {n}점",
    lead: "{name}领出|{name}領出|{name} leads|{name}が先手|{name} 선",
    scrollHand:
      "左右浏览手牌|左右瀏覽手牌|Scroll hand|手札をスクロール|손패 좌우 이동",
    landlord: "地主|地主|Landlord|地主|지주",
    farmer: "农民|農民|Farmer|農民|농민",
    bottom: "底牌|底牌|Kitty|底札|바닥패",
    remaining: "剩 {n} 张|餘 {n} 張|{n} cards|残り {n} 枚|남은 패 {n}장",
    start: "开始游戏|開始遊戲|Start game|ゲーム開始|게임 시작",
    casualMode: "休闲模式|休閒模式|Casual|カジュアル|일반전",
    resume: "继续牌局|繼續牌局|Resume|再開|계속하기",
    restart: "重新开始|重新開始|Restart|やり直す|다시 시작",
    again: "再来一局|再來一局|Play again|もう一局|한 판 더",
    pause: "暂停|暫停|Pause|一時停止|일시 정지",
    history: "最近战绩|最近戰績|Recent results|最近の戦績|최근 전적",
    modes: "对局模式|對局模式|Game mode|対局モード|대국 모드",
    returnModes:
      "返回模式选择|返回模式選擇|Back to modes|モード選択に戻る|모드 선택으로",
    saveLeave:
      "暂离并保存|暫離並儲存|Save and leave|保存して一時退出|저장 후 나가기",
    endMatch: "结束本局|結束本局|End match|対局を終了|대국 종료",
    endedEarly: "已放弃|已放棄|Abandoned|途中終了|기권",
    replaceMatch:
      "结束上局并开始新局？|結束上局並開始新局？|End the previous match and deal again?|前の対局を終了して始めますか？|이전 대국을 끝내고 새로 시작할까요?",
    replaceConfirm:
      "结束并开局|結束並開局|End and deal|終了して開始|종료 후 시작",
    forfeitCost:
      "主动结束将扣 {n} 段位分。|主動結束將扣 {n} 段位分。|Ending this match costs {n} rating points.|途中終了するとレートが {n} 点下がります。|중도 종료 시 등급 점수가 {n}점 감소합니다.",
    nextRank:
      "距升级还需 {n} 分|距升級還需 {n} 分|{n} points to the next division|次の昇格まであと {n} 点|다음 승급까지 {n}점",
    ratingResult:
      "段位 {delta} · 总分 {total}|段位 {delta} · 總分 {total}|Rating {delta} · Total {total}|レート {delta} · 合計 {total}|등급 {delta} · 총점 {total}",
    paodekuaiRating:
      "先出完得 20 分，再按对手余牌每张加 1 分，最多额外加 16 分。负方扣 8 分，再按自己的余牌每张扣 1 分。|先出完得 20 分，再按對手餘牌每張加 1 分，最多額外加 16 分。負方扣 8 分，再按自己的餘牌每張扣 1 分。|Going out earns 20 plus one per opposing card left, up to 16 extra. Others lose 8 plus one per card left in their hand.|先上がりは20点に相手の残り札1枚につき1点加算（最大16点加算）。敗者は8点と自分の残り枚数分を失います。|먼저 나면 20점에 상대의 남은 패당 1점씩 최대 16점을 더합니다. 패자는 8점에 자기 남은 패당 1점씩 잃습니다.",
    doudizhuRating:
      "按阵营结算，胜方加 20 分，负方扣 16 分。叫分每高于 1 分加 2，炸弹及春天各加 3，合计最多 12 分，胜方多得、负方多扣。|按陣營結算，勝方加 20 分，負方扣 16 分。叫分每高於 1 分加 2，炸彈及春天各加 3，合計最多 12 分，勝方多得、負方多扣。|The winning side gains 20 and the losing side loses 16. Add 2 per bid point above 1 and 3 per bomb or spring (up to 12 extra) to the gain or loss.|勝った陣営は20点獲得、負けた陣営は16点減点。入札が1を超えるごとに2点、爆弾と春天ごとに3点、合計最大12点を増減幅に加えます。|승리 진영은 20점을 얻고 패배 진영은 16점을 잃습니다. 입찰 1점 초과분당 2점, 폭탄과 춘천당 3점씩 최대 12점을 증감 폭에 더합니다.",
    turn: "轮到{name}|輪到{name}|{name} to act|{name}の番|{name} 차례",
    thinking: "思考中|思考中|Thinking|思考中|생각 중",
    pass: "过牌|過牌|Pass|パス|패스",
    bid: "叫 {n} 分|叫 {n} 分|Bid {n}|{n} 点|{n}점 입찰",
    noBid: "不叫|不叫|No bid|見送り|입찰 안 함",
    bidPrompt:
      "从 1 至 3 分叫地主|從 1 至 3 分叫地主|Bid 1–3 for the kitty|1〜3点で地主に入札|1~3점으로 지주 입찰",
    landlordFirst:
      "地主先出牌|地主先出牌|Landlord leads|地主から開始|지주가 선",
    play: "出牌|出牌|Play cards|出す|패 내기",
    mustBeat:
      "有牌能压，必须跟牌。|有牌能壓，必須跟牌。|You can beat this play and must follow.|勝てる札があるので出してください。|이길 수 있는 패를 내야 합니다.",
    mustLead:
      "你是领出者，请先出牌。|你是領出者，請先出牌。|You lead this trick. Play a hand.|先手なので札を出してください。|선이므로 패를 내세요.",
    first3:
      "首手须包含黑桃 3。|首手須包含黑桃 3。|Open with a play containing 3♠.|初手はスペードの3を含めます。|첫 수에는 스페이드 3을 포함하세요.",
    highSingle:
      "下家报单，出单张须顶大。|下家報單，出單張須頂大。|Next player has one card. Lead or follow singles with your highest.|次の人は残り1枚。単札は最大の札を出します。|다음 사람이 한 장이면 낱장은 가장 큰 패를 내세요.",
    invalid:
      "所选牌型不能这样出，请重新选牌。|所選牌型不能這樣出，請重新選牌。|This combination cannot be played here. Select again.|この組み合わせは出せません。選び直してください。|이 조합을 낼 수 없습니다. 다시 선택하세요.",
    redeal:
      "无人叫分，已重新发牌。|無人叫分，已重新發牌。|No bids. Cards redealt.|入札なし。配り直しました。|입찰이 없어 다시 돌렸습니다.",
    workerFailed:
      "出牌引擎启动失败，本手使用本地策略。|出牌引擎啟動失敗，本手使用本機策略。|The opponent engine could not start. Local strategy used.|エンジンの起動に失敗したため、ローカル戦略を使用しました。|엔진 시작에 실패해 로컬 전략을 사용했습니다.",
    modelLoad:
      "模型或推理引擎加载失败，本手使用本地策略。|模型或推理引擎載入失敗，本手使用本機策略。|Model or runtime loading failed. Local strategy used.|モデルまたは実行環境の読み込みに失敗し、ローカル戦略を使用しました。|모델 또는 런타임 로딩에 실패해 로컬 전략을 사용했습니다.",
    loadTimeout:
      "等待模型加载超时，本手使用本地策略。|等待模型載入逾時，本手使用本機策略。|Model loading timed out. Local strategy used.|モデルの読み込みがタイムアウトし、ローカル戦略を使用しました。|모델 로딩 시간이 초과되어 로컬 전략을 사용했습니다.",
    inference:
      "模型计算失败，本手使用本地策略。|模型計算失敗，本手使用本機策略。|Model inference failed. Local strategy used.|モデルの計算に失敗し、ローカル戦略を使用しました。|모델 계산에 실패해 로컬 전략을 사용했습니다.",
    inferenceTimeout:
      "模型计算超时，本手使用本地策略。|模型計算逾時，本手使用本機策略。|Model inference timed out. Local strategy used.|モデルの計算がタイムアウトし、ローカル戦略を使用しました。|모델 계산 시간이 초과되어 로컬 전략을 사용했습니다.",
    saveFailed:
      "未能保存本局，可继续游戏。|未能儲存本局，可繼續遊戲。|Could not save. You can keep playing.|保存できません。プレイは続けられます。|저장하지 못했습니다. 계속 플레이할 수 있습니다.",
    little: "小王|小王|Jr|小|소",
    big: "大王|大王|Sr|大|대",
    win: "你赢了|你贏了|You won|勝ち|승리",
    lose: "你输了|你輸了|You lost|負け|패배",
    settlement:
      "底分 {bid} · 炸弹 {bombs} 次 · ×{multiplier}|底分 {bid} · 炸彈 {bombs} 次 · ×{multiplier}|Bid {bid} · bombs {bombs} · ×{multiplier}|基本点 {bid} · 爆弾 {bombs} 回 · ×{multiplier}|기본 {bid}점 · 폭탄 {bombs}번 · ×{multiplier}",
    spring: "春天／反春天|春天／反春天|Spring bonus|春天ボーナス|춘천 보너스",
    paodekuaiRules:
      "三人各 16 张，去双王、三张 2 和一张 A。黑桃 3 首出，有牌必压。下家剩一张时，若出单张须出最大。可出单、对、五张起顺子、两对起连对、三带任意两张、飞机每组三张带两张、四张炸弹。顺子和连张不含 2。末手三张和飞机可少带。先出完者收取另两家的余牌分，每张一分。点选或滑选手牌，再点出牌。|三人各 16 張，去雙王、三張 2 和一張 A。黑桃 3 首出，有牌必壓。下家剩一張時，若出單張須出最大。可出單、對、五張起順子、兩對起連對、三帶任意兩張、飛機每組三張帶兩張、四張炸彈。順子和連張不含 2。末手三張和飛機可少帶。先出完者收取另兩家的餘牌分，每張一分。點選或滑選手牌，再點出牌。|Deal 16 each, removing the jokers, three twos and one ace. Open with 3♠. Beat the last play if able. Against a player with one card left, a single must be your highest. Play singles, pairs, straights of 5+, runs of 2+ pairs, triples with any two kickers, consecutive triples with two kickers each, or four-of-a-kind bombs. Runs exclude twos. Finishing triples may have fewer kickers. The winner gains one point per card left in opposing hands. Tap or drag to select, then play.|ジョーカー、2を3枚、Aを1枚除き16枚ずつ配ります。初手は♠3を含み、勝てる札があれば必ず出します。次の人が残り1枚なら単札は最大札。単札、対、5枚以上の階段、2組以上の連対、三枚＋任意の二枚、その連続形、四枚爆弾が使えます。連続形に2は使えません。上がりの三枚組は添え札を減らせます。勝者は相手の残り1枚につき1点。タップかドラッグで選びます。|조커 둘, 2 세 장, A 한 장을 빼고 16장씩 받습니다. 첫 수는 ♠3을 포함하고 이길 수 있으면 반드시 냅니다. 다음 사람이 한 장이면 낱장은 가장 큰 패로 냅니다. 낱장, 쌍, 5장 이상 연속, 두 쌍 이상 연속, 트리플에 아무 두 장, 연속 트리플과 묶음당 두 장, 포카드 폭탄을 씁니다. 연속패에는 2를 쓸 수 없습니다. 마지막 트리플은 곁패가 부족해도 됩니다. 승자는 상대의 남은 패 한 장당 1점을 받습니다. 탭하거나 끌어 선택하세요.",
    doudizhuRules:
      "每人 17 张，3 张底牌。依次不叫或加叫至 1～3 分，叫 3 分立即当地主，无人叫分则重发。地主取底牌先出，两名农民合作。可出单、对、三张及带单带对、顺子（五张起）、连对（三对起）、飞机及带翅、四带二单或两对。连张不含 2 和王。四张炸弹压普通牌，双王最大。两家过牌后重新领出。炸弹、王炸、春天或反春天各翻倍，地主得失双份。|每人 17 張，3 張底牌。依次不叫或加叫至 1～3 分，叫 3 分立即當地主，無人叫分則重發。地主取底牌先出，兩名農民合作。可出單、對、三張及帶單帶對、順子（五張起）、連對（三對起）、飛機及帶翅、四帶二單或兩對。連張不含 2 和王。四張炸彈壓普通牌，雙王最大。兩家過牌後重新領出。炸彈、王炸、春天或反春天各翻倍，地主得失雙份。|Deal 17 each and reserve three for the highest bidder. Pass or raise to 1–3. Three ends bidding immediately; all passing redeals. The landlord leads against two allied farmers. Play singles, pairs, triples with or without a single or pair, straights of 5+, runs of 3+ pairs, consecutive triples with optional wings, or four with two singles or pairs. Runs exclude twos and jokers. Bombs beat ordinary hands; paired jokers beat everything. Two passes return the lead. Each bomb, rocket or spring doubles the stakes. The landlord gains or loses twice each farmer’s share.|17枚ずつ配り底札は3枚。1～3点まで競り上げ、3点で即決、全員見送りなら配り直します。地主が底札を取り先手、農民二人は協力します。単、対、三枚と添え札、5枚以上の階段、3組以上の連対、連続三枚と翼、四枚と単札2枚か対2組を出せます。連続形に2と王は使えません。四枚爆弾より双王が上。二人パスで先手に戻ります。爆弾、双王、春天はそれぞれ倍、地主の得失は各農民の倍です。|17장씩 받고 3장은 바닥에 둡니다. 패스하거나 1~3점으로 올려 부릅니다. 3점이면 즉시 확정, 전원 패스면 다시 돌립니다. 지주는 바닥패를 받고 먼저 내며 농민 둘은 한 팀입니다. 낱장, 쌍, 트리플과 곁패, 5장 이상 연속, 세 쌍 이상 연속, 연속 트리플과 날개, 포카드와 낱장 둘 또는 두 쌍을 냅니다. 연속패에는 2와 조커를 쓸 수 없습니다. 포카드 폭탄보다 조커 두 장이 셉니다. 두 명이 패스하면 선이 돌아옵니다. 폭탄, 왕폭탄, 춘천마다 두 배이며 지주의 점수는 각 농민의 두 배입니다.",
  };
  const locales = WorkTimeApp.data.locales;
  for (const [key, row] of Object.entries(messages)) {
    const [cn, tw, en, ja, ko] = row.split("|");
    for (const [locale, text] of Object.entries({
      "zh-CN": cn,
      "zh-HK": tw,
      "zh-TW": tw,
      en,
      ja,
      ko,
    }))
      locales[locale]["games.poker." + key] = text;
  }
})();
