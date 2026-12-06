"use strict";

// IDs stay stable when a source folder or a display label changes.
// Each entry gives the source folder, the localized names, and any frame corrections.
const packs = {
  bat: [
    "Batpack",
    "Bat|蝙蝠|コウモリ|박쥐",
    { gesture: "fly-idle", air: "fly-forward" },
  ],
  bear: ["Bearpack", "Bear|熊|クマ|곰", { gesture: "roar" }],
  bunny: ["Bunnypack", "Bunny|小兔|ウサギ|토끼"],
  cat: [
    "Catset",
    "Cat|小猫|ネコ|고양이",
    { idle: "slow-blink", gesture: "sit", groom: "groom", yawn: "yawn" },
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
  dragonfly: [
    "Dragonflypack",
    "Dragonfly|蜻蜓|トンボ|잠자리",
    { gesture: "fly-idle", air: "fly-forward" },
  ],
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
  沙背深翼:
    "sand-back-dark-wings|Sand back and dark wings|砂色の背と濃い翼|모래색 등과 진한 날개",
  栗背暗翼:
    "chestnut-back-dark-wings|Chestnut back and dark wings|栗色の背と暗い翼|밤색 등과 어두운 날개",
  米灰深耳:
    "beige-gray-dark-ears|Beige gray with dark ears|灰ベージュと濃い耳|회베이지 몸과 진한 귀",
  墨棕浅翼:
    "ink-brown-pale-wings|Ink brown with pale wings|墨茶色と淡い翼|먹갈색 몸과 연한 날개",
  灰背白腹:
    "gray-back-white-belly|Gray back and white belly|灰色の背と白い腹|회색 등과 흰 배",
  奶油棕耳:
    "cream-brown-ears|Cream with brown ears|クリーム色と茶色の耳|크림색 몸과 갈색 귀",
  黑耳白身:
    "black-ears-white-body|White with black ears|黒い耳と白い体|검은 귀와 흰 몸",
  奶油重点: "cream-point|Cream point|クリームポイント|크림 포인트",
  银底虎斑: "silver-tabby|Silver tabby|シルバータビー|은빛 줄무늬",
  黑橘玳瑁:
    "black-orange-tortoiseshell|Black and orange tortoiseshell|黒と橙のサビ柄|검정과 주황 얼룩",
  金羽黑尾:
    "gold-feathers-black-tail|Gold feathers and black tail|金の羽と黒い尾|금빛 깃과 검은 꼬리",
  灰羽白颈:
    "gray-feathers-white-neck|Gray feathers and white neck|灰色の羽と白い首|회색 깃과 흰 목",
  栗底白斑:
    "chestnut-white-spots|Chestnut with white spots|栗色に白い斑|밤색 바탕과 흰 반점",
  灰翼白颈:
    "gray-wings-white-neck|Gray wings and white neck|灰色の翼と白い首|회색 날개와 흰 목",
  沙灰深翼:
    "sand-gray-dark-wings|Sand gray with dark wings|砂灰色と濃い翼|모래빛 회색과 진한 날개",
  暗褐幼羽:
    "dark-brown-juvenile|Dark brown juvenile plumage|暗褐色の幼羽|어두운 갈색 어린 깃",
  银灰黑尖:
    "silver-gray-black-tips|Silver gray with black tips|銀灰色に黒い先端|은회색과 검은 끝",
  白身赤冠:
    "white-body-red-crown|White body and red crown|白い体と赤い冠|흰 몸과 붉은 머리",
  炭黑深喙:
    "charcoal-dark-beak|Charcoal with dark beak|炭黒と濃いくちばし|숯빛 몸과 진한 부리",
  烟黑浅颈:
    "smoky-black-pale-neck|Smoky black with pale neck|煙黒と淡い首|그을린 검정과 연한 목",
  褐背黑翼:
    "brown-back-black-wings|Brown back and black wings|茶色の背と黒い翼|갈색 등과 검은 날개",
  灰颈黑尾:
    "gray-neck-black-tail|Gray neck and black tail|灰色の首と黒い尾|회색 목과 검은 꼬리",
  黑背灰肩:
    "black-back-gray-shoulders|Black back and gray shoulders|黒い背と灰色の肩|검은 등과 회색 어깨",
  淡灰深翼:
    "pale-gray-dark-wings|Pale gray with dark wings|淡灰色と濃い翼|연회색 몸과 진한 날개",
  栗背白臀:
    "chestnut-back-white-rump|Chestnut back and white rump|栗色の背と白い尻|밤색 등과 흰 엉덩이",
  灰白浅斑:
    "gray-white-pale-spots|Gray white with pale spots|灰白色に淡い斑|회백색 바탕과 연한 반점",
  沙金背线:
    "sand-gold-dorsal-stripe|Sand gold with dorsal stripe|砂金色と背筋の模様|금모래색과 등줄무늬",
  棕背白腿:
    "brown-back-white-legs|Brown back and white legs|茶色の背と白い脚|갈색 등과 흰 다리",
  深褐浅喉:
    "deep-brown-pale-throat|Deep brown with pale throat|濃褐色と淡い喉|짙은 갈색과 연한 목",
  蓝灰斑: "blue-gray-spots|Blue-gray spotted|青灰色の斑|청회색 점박이",
  栗斑白胸:
    "chestnut-spots-white-chest|Chestnut spots and white chest|栗色の斑と白い胸|밤색 반점과 흰 가슴",
  黑背金眉:
    "black-back-gold-brows|Black back and golden brows|黒い背と金色の眉|검은 등과 금빛 눈썹",
  银背暗翼:
    "silver-back-dark-wings|Silver back and dark wings|銀色の背と暗い翼|은빛 등과 어두운 날개",
  斑点米胸:
    "speckled-beige-chest|Speckled beige chest|斑点のあるベージュの胸|점박이 베이지 가슴",
  锈腹暗翅:
    "rust-belly-dark-wings|Rust belly and dark wings|錆色の腹と暗い翼|녹슨 적갈색 배와 어두운 날개",
  浅沙褐纹:
    "pale-sand-brown-markings|Pale sand with brown markings|淡い砂色に茶の模様|연한 모래색과 갈색 무늬",
  灰顶暖背:
    "gray-crown-warm-back|Gray crown and warm brown back|灰色の頭と暖色の背|회색 머리와 따뜻한 갈색 등",
  灰背赤耳:
    "gray-back-red-ears|Gray back and red ears|灰色の背と赤い耳|회색 등과 붉은 귀",
  黑十字纹:
    "black-cross-markings|Black cross markings|黒い十字模様|검은 십자 무늬",
  奶油红尾:
    "cream-red-tail|Cream with red tail|クリーム色と赤い尾|크림색 몸과 붉은 꼬리",
  浅褐白腹:
    "pale-brown-white-belly|Pale brown with white belly|淡褐色と白い腹|연한 갈색과 흰 배",
  赤褐背线:
    "red-brown-dorsal-stripe|Red-brown dorsal stripe|赤褐色の背筋模様|적갈색 등줄무늬",
  浅绿深点:
    "pale-green-dark-spots|Pale green with dark spots|淡緑色に濃い斑点|연두색 바탕과 진한 점",
  黄褐白喉:
    "tan-white-throat|Tan with white throat|黄褐色と白い喉|황갈색과 흰 목",
  黑背白腹:
    "black-back-white-belly|Black back and white belly|黒い背と白い腹|검은 등과 흰 배",
  白额栗棕:
    "chestnut-white-blaze|Chestnut with white blaze|栗色と白い額|밤색 몸과 흰 이마",
  灰脸浅沙:
    "pale-sand-gray-face|Pale sand with gray face|淡い砂色と灰色の顔|연한 모래색과 회색 얼굴",
  米白深鳃:
    "ivory-dark-gills|Ivory with dark gills|生成り色と濃いえら|아이보리 몸과 진한 아가미",
  棕底黑点:
    "brown-black-spots|Brown with black spots|茶色に黒い斑点|갈색 바탕과 검은 점",
  金背粉鳃:
    "gold-back-pink-gills|Gold back and pink gills|金色の背と桃色のえら|금빛 등과 분홍 아가미",
  浅金深刺:
    "pale-gold-dark-spines|Pale gold with dark spines|淡い金色と濃い針|연한 금빛 몸과 진한 가시",
  烟灰浅脸:
    "smoky-gray-pale-face|Smoky gray with pale face|煙灰色と淡い顔|연기빛 회색과 연한 얼굴",
  棕白环刺:
    "brown-white-banded-spines|Brown and white banded spines|茶白の帯模様の針|갈색과 흰색 띠가 있는 가시",
  灰棕暗鼻:
    "gray-brown-dark-nose|Gray brown with dark nose|灰茶色と暗い鼻|회갈색 몸과 어두운 코",
  奶油褐冠:
    "cream-brown-crown|Cream with brown crown|クリーム色と茶色の頭|크림색 몸과 갈색 정수리",
  银嘴深棕:
    "deep-brown-silver-muzzle|Deep brown with silver muzzle|濃茶色と銀色の口元|짙은 갈색과 은빛 주둥이",
  红棕淡喉:
    "russet-pale-throat|Russet with pale throat|赤茶色と淡い喉|적갈색과 연한 목",
  浅棕深背:
    "pale-brown-dark-back|Pale brown with dark back|淡茶色と濃い背|연갈색 몸과 진한 등",
  淡颊赤棕:
    "russet-pale-cheeks|Russet with pale cheeks|赤茶色と淡い頬|적갈색과 연한 뺨",
  灰褐白颌:
    "taupe-white-jaw|Taupe with white jaw|灰褐色と白いあご|회갈색 몸과 흰 턱",
  灰斑粉底:
    "pink-gray-spots|Pink with gray spots|桃色に灰色の斑|분홍 바탕과 회색 반점",
  黑背白肩:
    "black-back-white-shoulders|Black back and white shoulders|黒い背と白い肩|검은 등과 흰 어깨",
  棕背浅腹:
    "brown-back-pale-belly|Brown back and pale belly|茶色の背と淡い腹|갈색 등과 연한 배",
  粉底红耳: "pink-red-ears|Pink with red ears|桃色と赤い耳|분홍 몸과 붉은 귀",
  浅金炭鬃:
    "pale-gold-charcoal-mane|Pale gold with charcoal mane|淡金色と炭黒のたてがみ|연한 금빛 몸과 숯빛 갈기",
  黄褐栗鬃:
    "tan-chestnut-mane|Tan with chestnut mane|黄褐色と栗色のたてがみ|황갈색 몸과 밤색 갈기",
  红金深鬃:
    "red-gold-dark-mane|Red gold with dark mane|赤金色と濃いたてがみ|붉은 금빛 몸과 진한 갈기",
  灰沙淡鬃:
    "gray-sand-pale-mane|Gray sand with pale mane|灰砂色と淡いたてがみ|회모래색 몸과 연한 갈기",
  淡黄深耳:
    "pale-yellow-dark-ears|Pale yellow with dark ears|淡黄色と濃い耳|연노랑 몸과 진한 귀",
  棕背白腹:
    "brown-back-white-belly|Brown back and white belly|茶色の背と白い腹|갈색 등과 흰 배",
  黑背灰腹:
    "black-back-gray-belly|Black back and gray belly|黒い背と灰色の腹|검은 등과 회색 배",
  奶油浅耳:
    "cream-pale-ears|Cream with pale ears|クリーム色と淡い耳|크림색 몸과 연한 귀",
  灰棕背线:
    "gray-brown-dorsal-stripe|Gray-brown dorsal stripe|灰茶色の背筋模様|회갈색 등줄무늬",
  粉灰脸盘:
    "pink-gray-face-disc|Pink-gray facial disc|桃灰色の顔盤|분홍빛 회색 얼굴판",
  米黄横纹: "beige-bars|Beige with crossbars|ベージュの横縞|베이지색 가로줄",
  深灰白眉:
    "dark-gray-white-brows|Dark gray with white brows|濃灰色と白い眉|진회색 몸과 흰 눈썹",
  棕白翼斑:
    "brown-white-wing-spots|Brown and white wing spots|茶白の翼の斑|갈색과 흰색 날개 반점",
  炭黑宽罩:
    "charcoal-wide-mask|Broad charcoal mask|炭黒の広いマスク|넓은 숯빛 얼굴 무늬",
  烟黑窄罩:
    "smoky-black-narrow-mask|Narrow smoky-black mask|煙黒の細いマスク|좁은 연기빛 검은 얼굴 무늬",
  浅灰深耳:
    "light-gray-dark-ears|Light gray with dark ears|淡灰色と濃い耳|연회색 몸과 진한 귀",
  深棕浅鼻:
    "deep-brown-pale-nose|Deep brown with pale nose|濃茶色と淡い鼻|짙은 갈색과 연한 코",
  焦糖暖白:
    "caramel-warm-white|Caramel and warm white|キャラメルと暖かみの白|캐러멜색과 따뜻한 흰색",
  灰褐白肩:
    "taupe-white-shoulders|Taupe with white shoulders|灰褐色と白い肩|회갈색 몸과 흰 어깨",
  绿身红尾:
    "green-body-red-tail|Green body and red tail|緑の体と赤い尾|초록 몸과 붉은 꼬리",
  黄颈深绿:
    "deep-green-yellow-neck|Deep green with yellow neck|濃緑色と黄色い首|짙은 초록 몸과 노란 목",
  蓝翼红胸:
    "blue-wings-red-chest|Blue wings and red chest|青い翼と赤い胸|파란 날개와 붉은 가슴",
  白背灰环:
    "white-back-gray-rings|White back and gray rings|白い背と灰色の輪|흰 등과 회색 고리",
  灰棕深环:
    "gray-brown-dark-rings|Gray brown with dark rings|灰茶色と濃い輪|회갈색 몸과 진한 고리",
  红棕浅脸:
    "russet-pale-face|Russet with pale face|赤茶色と淡い顔|적갈색과 연한 얼굴",
  乌灰银眉:
    "charcoal-gray-silver-brows|Charcoal gray with silver brows|黒灰色と銀の眉|숯회색 몸과 은빛 눈썹",
  蜜棕深罩:
    "honey-brown-dark-mask|Honey brown with dark mask|蜜茶色と濃いマスク|꿀빛 갈색과 진한 얼굴 무늬",
  栗背白腿:
    "chestnut-back-white-legs|Chestnut back and white legs|栗色の背と白い脚|밤색 등과 흰 다리",
  浅灰斑: "pale-gray-spots|Pale gray spotted|淡灰色の斑|연회색 점박이",
  米白黑眼:
    "ivory-black-eyes|Ivory with black eyes|生成り色と黒い目|아이보리 몸과 검은 눈",
  栗背白腹:
    "chestnut-back-white-belly|Chestnut back and white belly|栗色の背と白い腹|밤색 등과 흰 배",
  黑背红尾:
    "black-back-red-tail|Black back and red tail|黒い背と赤い尾|검은 등과 붉은 꼬리",
  灰背金腹:
    "gray-back-gold-belly|Gray back and gold belly|灰色の背と金色の腹|회색 등과 금빛 배",
  奶白棕尾:
    "milk-white-brown-tail|Milk white with brown tail|乳白色と茶色の尾|우윳빛 몸과 갈색 꼬리",
  赭橘细纹:
    "ochre-orange-fine-stripes|Ochre orange with fine stripes|赭橙色に細い縞|황토빛 주황과 가는 줄무늬",
  奶油宽纹:
    "cream-wide-stripes|Cream with broad stripes|クリーム色に太い縞|크림색 바탕과 굵은 줄무늬",
  深橘碎纹:
    "deep-orange-broken-stripes|Deep orange with broken stripes|濃橙色に途切れた縞|짙은 주황과 끊긴 줄무늬",
  淡金棕纹:
    "pale-gold-brown-stripes|Pale gold with brown stripes|淡金色に茶色の縞|연한 금빛과 갈색 줄무늬",
  烟灰棕纹:
    "smoky-gray-brown-stripes|Smoky gray with brown stripes|煙灰色に茶色の縞|연기빛 회색과 갈색 줄무늬",
  斑驳青壳:
    "mottled-green-shell|Mottled green shell|まだらの青緑の甲羅|얼룩진 청록색 등껍질",
  土黄壳纹:
    "ochre-shell-markings|Ochre shell markings|黄土色の甲羅模様|황토색 등껍질 무늬",
  暗棕浅边:
    "dark-brown-pale-rim|Dark brown with pale rim|暗褐色と淡い縁|어두운 갈색과 연한 테두리",
  黑壳橙颈:
    "black-shell-orange-neck|Black shell and orange neck|黒い甲羅と橙色の首|검은 등껍질과 주황 목",
  深棕背纹:
    "deep-brown-back-markings|Deep brown back markings|濃茶色の背模様|짙은 갈색 등 무늬",
  奶白灰背:
    "milk-white-gray-back|Milk white with gray back|乳白色と灰色の背|우윳빛 몸과 회색 등",
  深褐棕熊: "deep-brown-bear|Deep brown bear|濃褐色のクマ|짙은 갈색 곰",
  烟灰棕熊: "smoky-gray-bear|Smoky gray bear|煙灰色のクマ|연기빛 회색 곰",
  蜜棕熊: "honey-brown-bear|Honey brown bear|蜜茶色のクマ|꿀빛 갈색 곰",
  奶白熊: "milk-white-bear|Milk white bear|乳白色のクマ|우윳빛 곰",
  黑熊浅鼻:
    "black-bear-pale-muzzle|Black bear with pale muzzle|淡い口元の黒いクマ|밝은 주둥이의 검은 곰",
  银尖深棕:
    "silver-tipped-brown|Silver-tipped deep brown|銀色の毛先と濃茶色|은빛 털끝과 짙은 갈색",
  灰金背:
    "gray-gold-back|Gray with golden back|灰色と金色の背|회색 몸과 금빛 등",
  红棕浅颈:
    "russet-pale-neck|Russet with pale neck|赤茶色と淡い首|적갈색과 연한 목",
  澄蓝: "clear-blue|Clear blue|澄んだ青|맑은 파랑",
  翡翠: "jade-green|Jade|翡翠の緑|비취 초록",
  朱红: "vermilion|Vermilion|朱色|주홍색",
  琥珀: "amber|Amber|琥珀色|호박색",
  褐翼橙尾:
    "brown-wings-orange-tail|Brown wings and orange tail|茶色の翼と橙色の尾|갈색 날개와 주황 꼬리",
  蓝腹浅节:
    "blue-abdomen-pale-bands|Blue abdomen with pale bands|青い腹に淡い節模様|파란 배와 연한 마디",
  黑身黄带:
    "black-body-yellow-bands|Black body with yellow bands|黒い体と黄色い帯|검은 몸과 노란 띠",
  红腹浅翅:
    "red-abdomen-pale-wings|Red abdomen and pale wings|赤い腹と淡い翼|붉은 배와 연한 날개",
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
  蓝釉彩鸡:
    "blue-porcelain-chicken|Blue Porcelain Chicken|青釉のニワトリ|푸른 유약 닭",
  日落冠鸡: "sunset-comb|Sunset Comb|夕焼けトサカ|노을 볏 닭",
  松石尾鸡: "turquoise-tail|Turquoise Tail|トルコ石の尾|터키석 꼬리 닭",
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
  开心果鼠:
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
  铜铃蝠: "copper-bell-bat|Copper Bell Bat|銅鈴のコウモリ|구리 방울 박쥐",
  酸橙绒兔:
    "lime-fluff-bunny|Lime Fluff Bunny|ライム色のふわふわウサギ|라임빛 솜털 토끼",
  月桂银斑:
    "bay-leaf-silver-dapple|Bay Leaf Silver Dapple|月桂樹の銀斑|월계수빛 은색 얼룩",
  彩陶冠鸡:
    "painted-pottery-comb|Painted Pottery Comb|彩陶のトサカ|채색 도자기 볏 닭",
  金缮鹤: "kintsugi-crane|Kintsugi Crane|金継ぎの鶴|킨츠기 두루미",
  霜铜鸦:
    "frosted-copper-crow|Frosted Copper Crow|霜銅のカラス|서리 낀 구릿빛 까마귀",
  霜花鹿: "frost-flower-deer|Frost Flower Deer|霜花のシカ|서리꽃 사슴",
  朱砂青背:
    "vermilion-teal-back|Vermilion and Teal Back|朱砂と青緑の背|주사빛과 청록색 등",
  紫罗风隼:
    "violet-wind-falcon|Violet Wind Falcon|紫の風のハヤブサ|보랏빛 바람 매",
  萤尾绿狐:
    "firefly-tail-fox|Firefly Tail Fox|蛍尾の緑ギツネ|반딧불 꼬리 초록 여우",
  蓝莓斑蛙:
    "blueberry-spotted-frog|Blueberry Spotted Frog|ブルーベリー斑のカエル|블루베리 점박이 개구리",
  琥珀岩羊: "amber-rock-goat|Amber Rock Goat|琥珀岩のヤギ|호박빛 바위 염소",
  月光珊瑚: "moonlit-coral|Moonlit Coral|月光サンゴ|달빛 산호",
  蓝瓷斑犬:
    "blue-porcelain-spots-dog|Blue Porcelain Spotted Dog|青磁まだらの子犬|푸른 도자기 점박이 강아지",
  桃粉雪狐:
    "peach-pink-snow-fox|Peach Pink Snow Fox|桃色の雪ギツネ|복숭아빛 눈여우",
  松果星灯:
    "pinecone-starlight|Pinecone Starlight|松ぼっくりの星明かり|솔방울 별빛",
  琥珀潮线: "amber-tideline|Amber Tideline|琥珀の潮目|호박빛 물결선",
  紫薯奶猪:
    "purple-yam-piglet|Purple Yam Piglet|紫芋の子ブタ|자색 고구마 아기 돼지",
  铜钟狮: "copper-bell-lion|Copper Bell Lion|銅鐘のライオン|구리 종 사자",
  靛莓鼠:
    "indigo-berry-mouse|Indigo Berry Mouse|藍ベリーのネズミ|남빛 베리 생쥐",
  金箔夜鸮:
    "gold-leaf-night-owl|Gold Leaf Night Owl|金箔の夜フクロウ|금박 밤 올빼미",
  蜜莓瓷熊:
    "honeyberry-porcelain-panda|Honeyberry Porcelain Panda|蜜ベリーの陶磁パンダ|허니베리 도자기 판다",
  西瓜鹦鹉: "watermelon-parrot|Watermelon Parrot|スイカのオウム|수박 앵무새",
  釉蓝花猪:
    "blue-glazed-spotted-pig|Blue Glazed Spotted Pig|青釉まだらのブタ|푸른 유약 점박이 돼지",
  紫铜夜影:
    "copper-night-shadow|Copper Night Shadow|赤銅の夜影|구릿빛 밤 그림자",
  紫晶绒羊: "amethyst-fleece|Amethyst Fleece|紫水晶の羊毛|자수정 솜털 양",
  银杏灯尾:
    "ginkgo-lantern-tail|Ginkgo Lantern Tail|銀杏灯の尾|은행잎 등불 꼬리",
  琥珀夜虎: "amber-night-tiger|Amber Night Tiger|琥珀夜のトラ|호박빛 밤 호랑이",
  玛瑙龟: "agate-turtle|Agate Turtle|瑪瑙のカメ|마노 거북",
  紫砂月狼:
    "purple-clay-moon-wolf|Purple Clay Moon Wolf|紫砂の月オオカミ|자줏빛 점토 달 늑대",
  苔背古熊: "mossback-bear|Ancient Mossback Bear|苔背の古クマ|이끼 등 고대 곰",
  熔岩岩熊: "lava-rock-bear|Lava Rock Bear|溶岩のクマ|용암 바위 곰",
  极夜雪熊:
    "polar-night-snow-bear|Polar Night Snow Bear|極夜の雪グマ|극야의 눈곰",
  蜜蓝釉熊:
    "honey-blue-glazed-bear|Honey Blue Glazed Bear|蜜青釉のクマ|꿀빛 청유약 곰",
  极光薄翼: "aurora-wings|Aurora Wings|オーロラの薄羽|오로라빛 얇은 날개",
  琉璃火蜓:
    "glassfire-dragonfly|Glassfire Dragonfly|瑠璃火のトンボ|유리 불꽃 잠자리",
  电光翡翠: "electric-jade|Electric Jade|電光翡翠|전광 비취",
  日蚀薄翼: "eclipse-wings|Eclipse Wings|日食の薄羽|일식의 얇은 날개",
};

module.exports = { packs, colors, creativeColors };
