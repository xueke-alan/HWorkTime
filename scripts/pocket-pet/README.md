# 口袋伙伴

游戏目录和固定标签复用 `game-pocket-pet`。从游戏列表打开小窗，在游戏设置中返回目录或固定快捷标签。素材等待页也提供这两个操作。

## 本地版本

Tamaweb 1.15.3 固定在 `7b4efb3ec7bb83b414c246a083d805949f81ecfa`。从本机已有的上游 Git 仓库运行 `python scripts/pocket-pet/import-source.py <仓库路径>` 可重建代码快照。游戏使用本地角色、活动和任务。导入脚本去掉上游联机大厅、好友码、在线任务和远端请求。手机保留本地好友、模拟社交动态和餐品配送。

`content.json` 记录载入后的内容目录、活动、任务和静态资源引用。小窗常用界面跟随站点的六种语言。简中译文在 `zh-CN-reviewed.json` 中校订，台繁和港繁在构建时生成。日语和韩语词典覆盖常用界面，其余内容使用英文原文。译文在画面显示时应用，存档、词链评分和玩家输入保留原值。

## 素材和运行

素材授权状态见 `licenses/pocket-pet.txt`。获得本机使用许可后，在口袋伙伴小窗里选择运行文件夹，再点「导入素材包」并选择 ZIP。默认站点构建提供导入入口。网页按 `asset-list.json` 校验完整素材，安装到运行文件夹的 `game/pocket-pet/media/1.15.3/`。下次用同一浏览器打开网页时，仍有文件夹访问权限即可继续玩。若浏览器提示重新授权，选回原文件夹即可。

本地素材文件齐备时，运行 `pnpm run pack:pocket-pet` 生成 `.cache/pocket-pet-media-1.15.3.zip`。ZIP 及本机原版图像、音效和字体留在本机。开发时也可设置 `HWORKTIME_POCKET_LOCAL_MEDIA=1` 构建包含本地素材的 HTTP 测试站点，公开部署沿用默认构建。

新版进度使用 `worktime.games.tamaweb.v1`。游戏使用已导入的素材时，会同时将进度写入运行文件夹的 `saves/pocket-pet.json`。打开游戏时会恢复两处存档中较新的进度。旧版记录继续独立保存在 `worktime.games.pocket-pet.v1`。导入仅含旧宠物的整站备份会保留当前新版进度。关闭或切换小窗时保存并销毁子页面，恢复时由原版计算离线成长。

验证运行 `pnpm run check:pocket-pet`、`pnpm run prepare:site` 和 `pnpm run check:pocket-pet:artifacts`。Node 测试在 jsdom 中启动真实脚本，图像使用测试替身，并单独检查发布包的实际素材状态。
