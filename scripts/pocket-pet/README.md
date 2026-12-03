# 口袋伙伴

游戏目录和固定标签复用 `game-pocket-pet`。从游戏列表打开小窗，在游戏设置中返回目录或固定快捷标签。素材等待页也提供这两个操作。

## 本地版本

Tamaweb 1.15.3 固定在 `7b4efb3ec7bb83b414c246a083d805949f81ecfa`。从本机已有的上游 Git 仓库运行 `python scripts/pocket-pet/import-source.py <仓库路径>` 可重建代码快照。游戏使用本地角色、活动和任务。导入脚本去掉上游联机大厅、好友码、在线任务和远端请求。手机保留本地好友、模拟社交动态和餐品配送。

`content.json` 记录载入后的内容目录、活动、任务和静态资源引用。小窗常用界面跟随站点的六种语言。简中译文在 `zh-CN-reviewed.json` 中校订，台繁和港繁在构建时生成。日语和韩语词典覆盖常用界面，其余内容使用英文原文。译文在画面显示时应用，存档、词链评分和玩家输入保留原值。

## 素材和运行

素材授权状态见 `licenses/pocket-pet.txt`。默认构建发布代码版，口袋伙伴显示素材等待页。供本机使用的原版资源按 `assets/vendor/pocket-companion/asset-list.json` 安装，Git 会忽略本机的原版图片、音效、游戏字体和菜单图集。获得本机使用许可后，可设置环境变量 `HWORKTIME_POCKET_LOCAL_MEDIA=1` 再构建。此时会核对 Git blob 哈希，完整素材集启用游戏，部分或不匹配的素材会使构建失败。公开部署沿用默认构建。

新版进度使用 `worktime.games.tamaweb.v1`。旧版记录继续独立保存在 `worktime.games.pocket-pet.v1`。导入仅含旧宠物的整站备份会保留当前新版进度。关闭或切换小窗时保存并销毁子页面，恢复时由原版计算离线成长。

验证运行 `pnpm run check:pocket-pet`、`pnpm run prepare:site` 和 `pnpm run check:pocket-pet:artifacts`。Node 测试在 jsdom 中启动真实脚本，图像使用测试替身，并单独检查发布包的实际素材状态。
