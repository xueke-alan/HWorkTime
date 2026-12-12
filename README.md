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

## 交互与性能回归

月历和年历支持方向键移动日期焦点，Home 和 End 移到本周首尾可见日期，Enter 或空格确认，Tab 继续访问其他控件。

| 命令 | 检查内容 |
| --- | --- |
| `pnpm run check:workspace:quality` | 键盘导航、右栏标题同步、异步加载、日期输入、主题对比度和万条日程的周视图计算 |
| `pnpm run prepare:site` | 构建站点，核对启动依赖、样式和体积预算 |
| `pnpm run check:workspace:published` | 复测发布版的启动资源、主题和周视图，验证备份转换结果 |
| `pnpm run check:release` | 顺序执行源码检查、构建与发布产物检查 |

启动预算记录在 [performance-budgets.json](scripts/performance/performance-budgets.json)。`pnpm run check:startup-budget` 统计发布页 HTML、初始样式、启动脚本和静态模块依赖，按文件计算 gzip 后的总大小，并单独检查阻塞解析的脚本体积。它还会核对发布页通过 HTTP 和直接打开文件两种方式加载的 JavaScript，检查本地模块依赖是否缺失或循环引用。图片、字体和按需加载的功能单独管理。上述工作台检查均可在命令行离线运行，结果不代表实际设备上的加载时间或帧率。

[第三方许可](licenses/) · [旧版说明与实现细节](https://github.com/xueke-alan/HWorkTime/blob/1f86e818161a2615dd71ae6bbacb3f2801caa442/README.md)
