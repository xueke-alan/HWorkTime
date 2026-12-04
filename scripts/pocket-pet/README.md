# 口袋伙伴

从游戏列表或页脚伙伴信息卡片的箭头打开 `game-pocket-pet` 小窗。游戏设置和素材导入页都提供返回游戏列表的入口。

## 本地版本

Tamaweb 1.15.3 固定在 `7b4efb3ec7bb83b414c246a083d805949f81ecfa`。从本机已有的上游 Git 仓库运行 `python scripts/pocket-pet/import-source.py <仓库路径>` 可重建代码快照。游戏使用本地角色、活动和任务。导入脚本去掉上游联机大厅、好友码、在线任务和远端请求。手机保留本地好友、模拟社交动态和餐品配送。

`content.json` 记录载入后的内容目录、活动、任务和静态资源引用。小窗常用界面跟随站点的六种语言。简中译文在 `zh-CN-reviewed.json` 中校订，台繁和港繁在构建时生成。日语和韩语词典覆盖常用界面，其余内容使用英文原文。译文在画面显示时应用，存档、词链评分和玩家输入保留原值。

写信用 `story.word.` 词条显示选项释义。信件预览和手机自动回复用 `story.sentence.` 句型和 `story.phrase.` 短语，在原文下方显示意译。句型按完整句子匹配，短语可用于仍有英文片段的随机句子。选词、评分和回复生成都使用原始文本，手机回复保留换行和表情。

## 素材和运行

站点随版本发布获准分发的 `pocket-pet-media-1.15.3.zip`，并在网页闲时缓存。打开游戏时优先使用该 ZIP。替换发布包时使用新的文件名，并同步下载服务和发布检查中的路径，以更新缓存。

发布素材和此前导入的素材均不可用时，在小窗选择运行文件夹，再点「导入素材包」并选择兼容的 ZIP。网页校验手动导入的素材，并安装到 `game/pocket-pet/media/1.15.3/`。若浏览器提示重新授权，选回原文件夹即可。素材授权见 `licenses/pocket-pet.txt`。

本地素材文件齐备时，可运行 `pnpm run pack:pocket-pet` 生成 `.cache/pocket-pet-media-1.15.3.zip` 供手动导入，或设置 `HWORKTIME_POCKET_LOCAL_MEDIA=1` 构建包含散装素材的 HTTP 测试站点。

新版进度使用 `worktime.games.tamaweb.v1`。运行文件夹已授权时，游戏也将进度写入其中的 `saves/pocket-pet.json`。打开游戏时会恢复两处存档中较新的进度。旧版记录继续独立保存在 `worktime.games.pocket-pet.v1`。导入仅含旧宠物的整站备份会保留当前新版进度。关闭或切换小窗时保存并销毁子页面，恢复时由原版计算离线成长。

验证运行 `pnpm run check:pocket-pet`、`pnpm run prepare:site` 和 `pnpm run check:pocket-pet:artifacts`。Node 测试在 jsdom 中启动真实脚本，图像使用测试替身，并单独检查发布包的实际素材状态。
