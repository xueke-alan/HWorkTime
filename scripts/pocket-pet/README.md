# 口袋伙伴

从游戏列表或页脚伙伴信息卡片的箭头打开 `game-pocket-pet` 小窗。游戏设置和素材导入页都提供返回游戏列表的入口。

## 本地版本

Tamaweb 1.15.3 固定在 `7b4efb3ec7bb83b414c246a083d805949f81ecfa`。从本机已有的上游 Git 仓库运行 `python scripts/pocket-pet/import-source.py <仓库路径>` 可重建代码快照。游戏使用本地角色、活动和任务。导入脚本去掉上游联机大厅、好友码、在线任务和远端请求。手机保留本地好友、模拟社交动态和餐品配送。

`content.json` 记录载入后的内容目录、活动、任务和静态资源引用。小窗常用界面跟随站点的六种语言。简中译文在 `zh-CN-reviewed.json` 中校订，台繁和港繁在构建时生成。日语和韩语词典覆盖常用界面，其余内容使用英文原文。译文在画面显示时应用，存档和玩家输入保留原值。

随机人名的简中音译在 `assets/vendor/pocket-companion/zh-CN-names.json` 中维护，词根、后缀和固定角色各有一张表。译名随中文词包离线提供，台繁与港繁沿用构建时转字。初稿以英语发音词典和字母转音模型补齐罕见名字，常见名及复合名另行校订。[CMU 发音词典](https://github.com/cmusphinx/cmudict) · [G2P 发音模型](https://github.com/Kyubyong/g2p)

存档保留原名。随机生成的名字也记录词根和后缀，用于区分拼接后同形的名字。玩家改名后显示输入的值。旧存档中符合随机生成规则的非家族好友继续按原规则拆分。好友资料会在译名下显示原名。原始快照中的姓名接入改动由 `name-display.patch` 重建。

中文写信使用 `zh-CN-letters.json` 的独立语料，每行是手工用空格分好的词和一个全角句末标点。三种中文共用词条标识和评分，繁中显示词由构建时转换及地区词覆写生成。英语、日语和韩语的写信区使用原版英文词链和评分。

手机自动回复用 `story.word.`、`story.sentence.` 和 `story.phrase.` 词条，在原文旁显示词义或在下方显示意译。句型按完整句子匹配，短语可匹配随机回复中的片段。手机回复保留换行和表情。

## 素材和运行

站点随版本发布获准分发的 `pocket-pet-media-1.15.3.zip`。网页闲时预下载或打开游戏时会解包并缓存素材，运行文件夹已授权时也会写入展开文件。重开游戏从浏览器缓存或运行文件夹读取素材。之后授权运行文件夹时，已有浏览器缓存可补齐本地文件。替换发布包时使用新的文件名，并同步下载服务和发布检查中的路径，以更新缓存。

发布构建按 `scripts.json` 的原始顺序生成一个启动脚本。刷新网页后打开游戏，控制台的 `[口袋伙伴] 启动计时 (ms)` 会记录首帧、加载遮罩消失及各阶段的耗时。最近一次数据也可从 `WorkTimeApp.games.pocketPetStartupTiming` 读取。`firstInPage` 标记当前网页的首次成功打开。各阶段可以重叠，阶段耗时不直接相加。

`mediaDetails.serviceWorker` 记录确认和回包等待。页面缓存完整时直接读取，状态为 `skippedCacheHit`。需要询问 Service Worker 时，`ackTimeout` 表示在 3 秒内未收到确认，随后会尝试页面读取。`mediaDetails.read` 记录浏览器缓存、运行文件夹、ZIP 获取与解包，以及各来源读到的文件数量。`zipDownloadMs` 包含在 `zipLookupMs` 里，页面备用请求也可能由当前 Service Worker 提供。`urlCreateMs` 单独记录素材 URL 创建耗时。复用当前页面内存时，`path` 为 `pageMemory`。

发布素材和此前导入的素材均不可用时，在小窗选择运行文件夹，再点「导入素材包」并选择兼容的 ZIP。网页校验手动导入的素材，并安装到 `game/pocket-pet/media/1.15.3/`。若浏览器提示重新授权，选回原文件夹即可。素材授权见 `licenses/pocket-pet.txt`。

本地素材文件齐备时，可运行 `pnpm run pack:pocket-pet` 生成 `.cache/pocket-pet-media-1.15.3.zip` 供手动导入，或设置 `HWORKTIME_POCKET_LOCAL_MEDIA=1` 构建包含散装素材的 HTTP 测试站点。

新版进度使用 `worktime.games.tamaweb.v1`。运行文件夹已授权时，游戏也将进度写入其中的 `saves/pocket-pet.json`。打开游戏时会恢复两处存档中较新的进度。旧版记录继续独立保存在 `worktime.games.pocket-pet.v1`。导入仅含旧宠物的整站备份会保留当前新版进度。关闭或切换小窗时保存并销毁子页面，恢复时由原版计算离线成长。

验证运行 `pnpm run check:pocket-pet`、`pnpm run prepare:site` 和 `pnpm run check:pocket-pet:artifacts`。Node 测试在 jsdom 中启动真实脚本，图像使用测试替身，并单独检查发布包的实际素材状态。
