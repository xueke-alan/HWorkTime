# HWorkTime · 工时记录

HWorkTime 是用于记录工时、安排日程和查看作息统计的个人工作台，支持电脑和手机。

**[在线使用](https://xueke-alan.github.io/HWorkTime/)**

## 主要功能

- **工时**｜记录上下班、请假与加班，支持跨日打卡、批量填写、自定义作息和 OA 考勤导入。
- **日程**｜管理全天、定时及跨天事项，在月、周和多周视图间切换。周视图支持拖动和调整时长。
- **统计**｜查看月度工时、加班分布和目标进度，在年度热力图中回看每日记录。
- **附加工具**｜下班倒计时、天气与农历、单词复习、本地音乐，以及数独、推箱子、象棋等游戏。

记录保存在当前浏览器。可在设置中绑定运行文件夹保存自动与手动备份，换设备时用备份恢复。单词释义和发音可通过[本地词典](scripts/vocabulary/README.md)导入。

## 本地开发

使用 Node.js 22.13 或更高版本及 pnpm 9.15.4。

```sh
pnpm install --frozen-lockfile
pnpm run prepare:site
pnpm run preview:site
```

构建产物在 `_site/`，本地预览地址为 `http://127.0.0.1:4173/HWorkTime/`。

[第三方许可](licenses/) · [旧版说明与实现细节](https://github.com/xueke-alan/HWorkTime/blob/1f86e818161a2615dd71ae6bbacb3f2801caa442/README.md)
