"use strict";

// IDs stay stable when a source folder or a display label changes.
// Each entry gives the source folder, the localized names, and any frame corrections.
const packs = {
  bat: [
    "Batpack",
    "Bat|蝙蝠|コウモリ|박쥐",
    { gesture: "fly-idle", air: "fly-forward" },
  ],
  bunny: ["Bunnypack", "Bunny|小兔|ウサギ|토끼"],
  cat: ["Catset", "Cat|小猫|ネコ|고양이", { gesture: "sit" }],
  "cat-extra": [
    "Catset Extra",
    "Cat (Extra)|小猫（额外动作）|ネコ（追加モーション）|고양이 (추가 동작)",
    { idle: "slow-blink", gesture: "groom", rest: "yawn", movement: "cat" },
  ],
  kitten: [
    "Catset Kittens",
    "Kitten|幼猫|子猫|아기 고양이",
    { crop: 37, gesture: "sit" },
  ],
  chicken: [
    "Chickenpack",
    "Chicken|鸡|ニワトリ|닭",
    { gesture: "peck", air: "fly" },
  ],
  crane: [
    "Cranepack",
    "Crane|鹤|ツル|두루미",
    { gesture: "dance", air: "fly" },
  ],
  crow: ["Crowpack", "Crow|乌鸦|カラス|까마귀", { gesture: "caw", air: "fly" }],
  deer: ["Deerpack", "Deer|鹿|シカ|사슴", { gesture: "eat" }],
  dog: ["Dogpack", "Dog|狗|イヌ|개", { gesture: "bark" }],
  falcon: [
    "Falconpack",
    "Falcon|隼|ハヤブサ|매",
    { gesture: "call", air: "fly" },
  ],
  fox: ["Foxpack", "Fox|狐狸|キツネ|여우", { gesture: "howl" }],
  frog: ["Frogpack", "Frog|青蛙|カエル|개구리", { crop: 38, gesture: "croak" }],
  goat: ["Goatpack", "Goat|山羊|ヤギ|염소"],
  "baby-axolotl": [
    "Lil Axolotl",
    "Baby Axolotl|幼年美西螈|ウーパールーパーの子|아기 우파루파",
  ],
  puppy: ["Lil Doggies", "Puppy|幼犬|子犬|강아지"],
  "baby-fox": ["Lil Fox", "Fox Cub|幼狐|子ギツネ|아기 여우"],
  "baby-hedgehog": [
    "Lil Hedgehog",
    "Baby Hedgehog|幼年刺猬|ハリネズミの子|아기 고슴도치",
  ],
  "baby-otter": ["Lil Otter", "Otter Pup|幼年水獭|カワウソの子|아기 수달"],
  piglet: ["Lil Pig", "Piglet|幼猪|子ブタ|아기 돼지"],
  lion: ["Lionpack", "Lion|狮子|ライオン|사자", { gesture: "roar" }],
  mouse: ["Mousepack", "Mouse|小鼠|ハツカネズミ|생쥐", { gesture: "sniff" }],
  owl: [
    "Owlpack",
    "Owl|猫头鹰|フクロウ|올빼미",
    { gesture: "call", air: "fly" },
  ],
  panda: ["Pandapack", "Panda|熊猫|パンダ|판다", { gesture: "eat" }],
  parrot: [
    "Parrotpack",
    "Parrot|鹦鹉|オウム|앵무새",
    { gesture: "caw", air: "fly" },
  ],
  pig: ["Pigpack", "Pig|猪|ブタ|돼지"],
  raccoon: ["Raccoonpack", "Raccoon|浣熊|アライグマ|라쿤"],
  sheep: ["Sheeppack", "Sheep|绵羊|ヒツジ|양"],
  squirrel: ["Squirrelpack", "Squirrel|松鼠|リス|다람쥐"],
  tiger: ["Tigerpack", "Tiger|老虎|トラ|호랑이", { gesture: "roar" }],
  turtle: ["Turtlepack", "Turtle|乌龟|カメ|거북이"],
  wolf: ["Wolfpack", "Wolf|狼|オオカミ|늑대", { gesture: "howl" }],
};

// Source color names and IDs are shared by the adult and young variants.
const colors = {
  炭黑: "charcoal|Charcoal|チャコール|숯검정",
  灰褐: "taupe|Taupe|灰褐色|회갈색",
  红棕: "russet|Russet|赤茶色|적갈색",
  雪白: "snow-white|Snow white|雪白|새하얀색",
  奶油: "cream|Cream|クリーム|크림색",
  墨黑: "ink-black|Ink black|墨黒|먹색",
  黑白花: "black-white|Black and white|黒白まだら|흑백 얼룩",
  暖棕: "warm-brown|Warm brown|暖色の茶|따뜻한 갈색",
  黑毛金眼: "gold-eyed-black|Black with golden eyes|金目の黒毛|금빛 눈 검정",
  浅蓝灰: "light-blue-gray|Light blue-gray|淡い青灰|연한 청회색",
  橘虎斑: "orange-tabby|Orange tabby|茶トラ|주황 줄무늬",
  深灰浅脸:
    "gray-light-face|Dark gray with pale face|淡い顔の濃灰|밝은 얼굴 진회색",
  白羽: "white-feathers|White feathers|白羽|흰 깃털",
  红褐: "red-brown|Red-brown|赤褐色|붉은 갈색",
  乌黑: "jet-black|Jet black|漆黒|칠흑색",
  芦花: "barred|Barred|横縞|가로줄 무늬",
  金颈黑: "gold-neck-black|Black with golden neck|金の首の黒羽|금빛 목 검정",
  白身黑翼:
    "white-black-wings|White with black wings|白い体と黒い翼|흰 몸에 검은 날개",
  灰身黑颈:
    "gray-black-neck|Gray with black neck|灰の体と黒い首|회색 몸에 검은 목",
  栗顶灰羽:
    "gray-chestnut-crown|Gray with chestnut crown|栗色の冠と灰の羽|밤색 머리와 회색 날개",
  蓝黑: "blue-black|Blue-black|青みの黒|청흑색",
  灰背黑翼:
    "gray-back-black-wings|Gray back and black wings|灰の背と黒い翼|회색 등과 검은 날개",
  浅斑鹿: "pale-spotted|Pale spotted|淡い鹿の子斑|연한 점박이",
  金黄: "golden|Golden|黄金色|금빛",
  巧克力: "chocolate|Chocolate|チョコレート|초콜릿색",
  黑褐: "black-tan|Black and tan|黒茶|검정과 황갈색",
  黑白斑: "black-white-spots|Black and white spotted|白黒の斑|흑백 점박이",
  沙棕: "sand-brown|Sand brown|砂色の茶|모래빛 갈색",
  蓝灰: "blue-gray|Blue-gray|青灰色|청회색",
  深褐: "deep-brown|Deep brown|濃褐色|짙은 갈색",
  赤狐: "red-fox|Red fox|赤ギツネ色|붉은여우색",
  银黑: "silver-black|Silver-black|銀黒|은빛 검정",
  沙黄: "sand|Sand|サンド|모래색",
  苔绿: "moss|Moss green|苔色|이끼색",
  橄榄: "olive|Olive|オリーブ|올리브색",
  泥棕: "mud-brown|Mud brown|泥茶色|흙갈색",
  深绿斑: "dark-green-spots|Dark green spotted|濃緑の斑|짙은 초록 점박이",
  奶白: "milk-white|Milk white|乳白色|우윳빛",
  焦糖: "caramel|Caramel|キャラメル|캐러멜색",
  粉白: "pink-white|Pink and white|白とピンク|분홍빛 흰색",
  野生斑褐: "wild-brown|Wild mottled brown|野生型の茶斑|야생 갈색 얼룩",
  深灰: "dark-gray|Dark gray|濃い灰色|진회색",
  冷灰粉鳃:
    "gray-pink-gills|Cool gray with pink gills|青灰と桃色のえら|회색 몸과 분홍 아가미",
  深灰棕: "dark-gray-brown|Dark gray-brown|濃い灰茶|짙은 회갈색",
  浅奶油: "light-cream|Light cream|淡いクリーム|연한 크림색",
  灰棕: "gray-brown|Gray-brown|灰色がかった茶|회색빛 갈색",
  浅喉深棕:
    "pale-throat-brown|Dark brown with pale throat|淡い喉の濃茶|밝은 목의 진갈색",
  黑: "black|Black|黒|검정",
  金砂: "golden-sand|Golden sand|金の砂色|금빛 모래색",
  深赭: "deep-ochre|Deep ochre|濃い赭色|짙은 황토색",
  灰: "gray|Gray|灰色|회색",
  白: "white|White|白|흰색",
  沙褐: "sandy-tan|Sandy tan|砂褐色|모래빛 황갈색",
  栗棕: "chestnut|Chestnut|栗色|밤색",
  深棕斑: "dark-brown-spots|Dark brown spotted|濃茶の斑|진갈색 점박이",
  棕白: "brown-white|Brown and white|茶と白|갈색과 흰색",
  冷灰白: "cool-gray-white|Cool gray and white|寒色の灰と白|푸른 회색과 흰색",
  绯红: "scarlet|Scarlet|緋色|선홍색",
  蓝黄: "blue-yellow|Blue and yellow|青と黄|파랑과 노랑",
  翡翠绿: "jade|Jade green|翡翠色|비취색",
  青蓝: "cyan-blue|Cyan-blue|シアンブルー|청록빛 파랑",
  奶油黄: "cream-yellow|Cream yellow|クリームイエロー|크림빛 노랑",
  银灰: "silver-gray|Silver-gray|銀灰色|은회색",
  灰毛黑脸:
    "gray-black-face|Gray with black face|黒い顔の灰毛|검은 얼굴의 회색 털",
  棕白花:
    "brown-white-spots|Brown and white spotted|茶白まだら|갈색과 흰색 얼룩",
  赤棕: "redwood|Red-brown|赤みの茶|붉은빛 갈색",
  金橘: "gold-orange|Golden orange|金橙|금빛 주황",
  浅金: "pale-gold|Pale gold|淡い金色|연한 금빛",
  白底深纹:
    "white-dark-stripes|White with dark stripes|白地に濃い縞|흰 바탕과 진한 줄무늬",
  深绿: "dark-green|Dark green|濃緑|짙은 초록",
  棕壳: "brown-shell|Brown shell|茶色の甲羅|갈색 등껍질",
  黄纹深壳:
    "dark-yellow-shell|Dark shell with yellow markings|黄模様の濃い甲羅|노란 무늬의 진한 등껍질",
  土褐: "earth-brown|Earth brown|土色|흙빛 갈색",
};

// Names from the creative palette collection, with stable IDs for saved pets.
const creativeColors = {
  暮紫薄翼: "dusk-wing|Dusk Wing|宵紫の翼|황혼 보랏빛 날개",
  霓虹回声: "neon-echo|Neon Echo|ネオンのこだま|네온 메아리",
  炭火蝠: "ember-bat|Ember Bat|熾火コウモリ|숯불 박쥐",
  莓果奶霜: "berry-frosting|Berry Frosting|ベリークリーム|베리 크림",
  月桂兔: "bay-leaf-bunny|Bay Leaf Bunny|月桂樹ウサギ|월계수 토끼",
  月霜兔: "moon-frost-bunny|Moon Frost Bunny|月霜ウサギ|달서리 토끼",
  镜湖青猫: "mirror-lake-cat|Mirror Lake Cat|鏡湖の青猫|거울 호수 푸른 고양이",
  绛霞暹罗: "crimson-siamese|Crimson Siamese|紅霞シャム|진홍 노을 샴고양이",
  雪夜星猫:
    "snowy-night-cat|Snowy Night Cat|雪夜の星猫|눈 내리는 밤의 별 고양이",
  双子晨昏:
    "dawn-and-dusk-kittens|Dawn and Dusk Kittens|朝夕の双子猫|새벽과 황혼 쌍둥이 고양이",
  双子海盐:
    "sea-salt-kittens|Sea Salt Kittens|海塩の双子猫|바다 소금 쌍둥이 고양이",
  双子糖纸:
    "candy-wrapper-kittens|Candy Wrapper Kittens|キャンディ包みの双子猫|사탕 포장지 쌍둥이 고양이",
  蓝釉彩鸡:
    "blue-porcelain-chicken|Blue Porcelain Chicken|青釉のニワトリ|푸른 유약 닭",
  日落冠鸡: "sunset-comb|Sunset Comb|夕焼けトサカ|노을 볏 닭",
  绿松石尾鸡: "turquoise-tail|Turquoise Tail|トルコ石の尾|터키석 꼬리 닭",
  墨染银鹤: "ink-silver-crane|Ink Silver Crane|墨染めの銀鶴|먹빛 은빛 두루미",
  赤霞鹤: "crimson-dawn-crane|Crimson Dawn Crane|赤霞の鶴|붉은 노을 두루미",
  瓷纹鹤: "porcelain-crane|Porcelain Crane|陶磁模様の鶴|도자기 무늬 두루미",
  油膜渡鸦:
    "iridescent-raven|Iridescent Raven|玉虫色のワタリガラス|무지갯빛 큰까마귀",
  铜锈乌鸦: "copper-crow|Copper Crow|緑青のカラス|녹청빛 까마귀",
  月光鸦: "moonlit-crow|Moonlit Crow|月光のカラス|달빛 까마귀",
  星斑鹿: "star-dapple-deer|Star Dapple Deer|星斑のシカ|별무늬 사슴",
  白桦鹿: "birch-deer|Birch Deer|白樺のシカ|자작나무 사슴",
  苔角鹿: "moss-antler-deer|Moss Antler Deer|苔角のシカ|이끼뿔 사슴",
  汽水蓝犬: "soda-blue-dog|Soda Blue Dog|ソーダブルーの犬|소다 블루 강아지",
  蜜炭猎犬:
    "honey-charcoal-hound|Honey and Charcoal Hound|蜂蜜と炭の猟犬|꿀과 숯빛 사냥개",
  极光牧犬: "aurora-shepherd|Aurora Shepherd|オーロラシェパード|오로라 셰퍼드",
  电蓝猎隼:
    "electric-blue-falcon|Electric Blue Falcon|電光ブルーのハヤブサ|전광 블루 매",
  沙暴隼: "sandstorm-falcon|Sandstorm Falcon|砂嵐のハヤブサ|모래폭풍 매",
  黑铜隼:
    "black-copper-falcon|Black Copper Falcon|黒銅のハヤブサ|검은 구릿빛 매",
  幽火狐狸: "ghostfire-fox|Ghostfire Fox|狐火のキツネ|도깨비불 여우",
  霜莓狐狸: "frostberry-fox|Frostberry Fox|霜ベリーのキツネ|서리 베리 여우",
  枫糖烟狐:
    "maple-smoke-fox|Maple Smoke Fox|メープル煙のキツネ|메이플 안개 여우",
  毒莓蛙: "poison-berry-frog|Poison Berry Frog|毒ベリーのカエル|독베리 개구리",
  透明池蛙: "clear-pond-frog|Clear Pond Frog|澄んだ池のカエル|맑은 연못 개구리",
  黑曜金蛙:
    "obsidian-gold-frog|Obsidian Gold Frog|黒曜金のカエル|흑요금 개구리",
  玻璃角羊: "glass-horn-goat|Glass Horn Goat|ガラス角のヤギ|유리뿔 염소",
  矿脉岩羊: "ore-vein-goat|Ore Vein Goat|鉱脈のヤギ|광맥 염소",
  绛雪山羊: "crimson-snow-goat|Crimson Snow Goat|紅雪のヤギ|진홍 눈 염소",
  粉晶鳃:
    "crystal-pink-gills|Crystal Pink Gills|ピンク結晶のえら|분홍 수정 아가미",
  沼泽信使: "marsh-messenger|Marsh Messenger|沼地の使い|늪의 전령",
  深海星点: "deep-sea-stars|Deep Sea Stars|深海の星模様|심해 별무늬",
  草莓牛奶:
    "strawberry-milk-puppy|Strawberry Milk Puppy|イチゴミルクの子犬|딸기 우유 강아지",
  汽水气泡: "soda-pop-puppy|Soda Pop Puppy|ソーダ泡の子犬|소다 거품 강아지",
  午夜饼干:
    "midnight-cookie-puppy|Midnight Cookie Puppy|真夜中クッキーの子犬|한밤의 쿠키 강아지",
  薄荷尾狐:
    "mint-tail-fox|Mint Tail Fox|ミント尾の子ギツネ|민트 꼬리 아기 여우",
  蓝莓狐:
    "blueberry-fox|Blueberry Fox|ブルーベリーの子ギツネ|블루베리 아기 여우",
  樱桃焰狐:
    "cherry-flame-fox|Cherry Flame Fox|チェリー炎の子ギツネ|체리 불꽃 아기 여우",
  刺栗夜灯: "chestnut-lantern|Chestnut Lantern|イガ栗ランタン|밤송이 등불",
  冰糖刺猬:
    "rock-candy-hedgehog|Rock Candy Hedgehog|氷砂糖のハリネズミ|얼음사탕 고슴도치",
  苔藓小团: "little-mossball|Little Mossball|小さな苔玉|작은 이끼 뭉치",
  潮汐水獭: "ocean-tide-otter|Ocean Tide Otter|潮のカワウソ|물결 수달",
  可可珊瑚: "cocoa-coral|Cocoa Coral|ココアサンゴ|코코아 산호",
  冰湖水獭: "ice-lake-otter|Ice Lake Otter|氷湖のカワウソ|얼음 호수 수달",
  蜜桃小猪: "peach-piglet|Peach Piglet|桃色の子ブタ|복숭아 아기 돼지",
  午夜斑猪: "midnight-spots|Midnight Spots|真夜中のまだらブタ|한밤의 얼룩 돼지",
  青柠斑猪: "lime-spots|Lime Spots|ライム色のまだらブタ|라임 얼룩 돼지",
  日晕狮: "sun-halo-lion|Sun Halo Lion|日暈のライオン|햇무리 사자",
  雾蓝狮: "misty-blue-lion|Misty Blue Lion|霧青のライオン|안개 푸른 사자",
  赤砂狮: "red-sand-lion|Red Sand Lion|赤砂のライオン|붉은 모래 사자",
  灰蓝鼠: "slate-blue-mouse|Slate Blue Mouse|青灰色のネズミ|회청색 생쥐",
  白茶鼠: "white-tea-mouse|White Tea Mouse|白茶のネズミ|백차빛 생쥐",
  铜币鼠: "copper-coin-mouse|Copper Coin Mouse|銅貨のネズミ|구리 동전 생쥐",
  星夜鸮: "starry-owl|Starry Owl|星夜のフクロウ|별밤 올빼미",
  苔纹鸮: "moss-pattern-owl|Moss Pattern Owl|苔模様のフクロウ|이끼 무늬 올빼미",
  陶土鸮: "terracotta-owl|Terracotta Owl|テラコッタのフクロウ|테라코타 올빼미",
  抹茶熊猫: "matcha-panda|Matcha Panda|抹茶パンダ|말차 판다",
  蓝瓷熊猫:
    "blue-porcelain-panda|Blue Porcelain Panda|青磁パンダ|푸른 도자기 판다",
  暮莓熊猫: "duskberry-panda|Duskberry Panda|宵ベリーパンダ|황혼 베리 판다",
  热带汽水: "tropical-soda|Tropical Soda|トロピカルソーダ|열대 소다",
  紫藤鹦鹉: "wisteria-parrot|Wisteria Parrot|藤色のオウム|등나무빛 앵무새",
  青金鹦鹉:
    "jade-and-gold-parrot|Jade and Gold Parrot|翡翠金のオウム|비취와 금빛 앵무새",
  玫瑰陶猪:
    "rose-ceramic-pig|Rose Ceramic Pig|バラ色陶器のブタ|장밋빛 도자기 돼지",
  电光浣熊: "electric-raccoon|Electric Raccoon|電光アライグマ|전광 라쿤",
  南瓜浣熊: "pumpkin-raccoon|Pumpkin Raccoon|カボチャアライグマ|호박 라쿤",
  霜雾浣熊:
    "frost-mist-raccoon|Frost Mist Raccoon|霜霧のアライグマ|서리 안개 라쿤",
  泡泡羊: "bubblegum-sheep|Bubblegum Sheep|バブルガムのヒツジ|풍선껌 양",
  浆果绒羊: "berry-fleece|Berry Fleece|ベリーの羊毛|베리 솜털 양",
  炭火绒羊: "ember-fleece|Ember Fleece|熾火の羊毛|숯불 솜털 양",
  枫露松鼠: "maple-dew-squirrel|Maple Dew Squirrel|楓露のリス|단풍 이슬 다람쥐",
  银雾松鼠:
    "silver-mist-squirrel|Silver Mist Squirrel|銀霧のリス|은빛 안개 다람쥐",
  开心果松鼠:
    "pistachio-squirrel|Pistachio Squirrel|ピスタチオのリス|피스타치오 다람쥐",
  墨瓷虎:
    "ink-porcelain-tiger|Ink Porcelain Tiger|墨磁のトラ|먹빛 도자기 호랑이",
  赤焰虎: "red-flame-tiger|Red Flame Tiger|赤炎のトラ|붉은 불꽃 호랑이",
  霓虹斑虎:
    "neon-stripe-tiger|Neon Stripe Tiger|ネオン縞のトラ|네온 줄무늬 호랑이",
  海玻璃龟: "sea-glass-turtle|Sea Glass Turtle|シーグラスのカメ|바다 유리 거북",
  彩釉龟: "glazed-shell-turtle|Glazed Shell Turtle|彩釉のカメ|오색 유약 거북",
  星图龟: "star-chart-turtle|Star Chart Turtle|星図のカメ|별자리 거북",
  极光狼: "aurora-wolf|Aurora Wolf|オーロラオオカミ|오로라 늑대",
  黑盐狼: "black-salt-wolf|Black Salt Wolf|黒塩のオオカミ|검은 소금 늑대",
  余烬狼: "ember-wolf|Ember Wolf|残り火のオオカミ|잉걸불 늑대",
};

module.exports = { packs, colors, creativeColors };
