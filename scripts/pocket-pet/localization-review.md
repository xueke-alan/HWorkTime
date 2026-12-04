# 口袋伙伴翻译核对清单

本轮复核的是上一轮静态清单中的 91 段。核对时以游戏的实际入口、渲染顺序和完整词条为准。

## 本轮需要决定的译法

这 91 段中没有需要你决定译法或是否翻译的项目。署名和原始技术诊断按现有用途保留。

## 写信与手机自动回复

写信的选词卡保留英文和审校过的词义。信件预览和手机自动回复在原文下方显示按上下文推断的意译，手机保留原有断行和表情。生成器、选词顺序、评分以及好友关系的计算仍使用原始文本。寄信过于频繁的提示按包含收信人头像的完整句子翻译。

### 已确认的意译规则

根据确认，优先按最可能的意思译整句。例如 `read a book` 译作「读一本书」，`book a room` 译作「订房间」。句型无法覆盖整句时，翻译能判断的短语，夹杂的随机词仍以英文显示。这套规则随离线词包提供，涵盖简中、台繁、港繁、日语和韩语。

## 手机社交动态

逐条核对了 33 条随机抽取的动态和 5 条按宠物状态替换的动态。修正了关于捉迷藏、游戏、跳水坑、观星等文案或标签，并补上好友申请接受、拒绝和已是好友的整句译文。作者和好友姓名按原样显示。动态页提供点赞，当前版本没有独立的评论入口或评论生成器。

## 手机好友来电

补译全部 4 种来电邀请，分别约去公园、商场、游戏中心，以及询问能否到玩家家里玩。原有来电触发概率、邀请分支、地点抽取和接听后的活动均沿用既有逻辑。手机的好友菜单可主动约见或邀请来玩，这些入口已有译文，活动中的聊天用随机图标表现。当前版本没有独立的拨号对话入口。

## 好友见面、一起玩与约会

核对了公园见面、好友来家玩、一起玩地点选择和约会的四种结果。普通见面及一起玩用图标和动作表现互动。找好友引导、好感度不足和约会邀请按完整提示翻译，好友资料显示原名。补上日语和韩语的约会失利结果，并修正中文的「没看对眼」。约会成功、求婚及婚礼确认的现有译文与内容一致。随机抽取、约会资格和结果计算均沿用既有规则。

## 结婚、获得宠物蛋与孵化

核对了婚礼确认、迎接新蛋、替换宠物前的告别、取名、领取替代蛋和等待孵化提示。婚礼和孵化动画通过动作、图标和音效呈现。新蛋按原有规则生成名称和外观，孵化时长仍在 15 到 30 秒之间抽取。告别文案按相处天数和照顾情况选用，共五种，已补齐日语和韩语并保留分段。取名确认按原样显示输入的名字。

## 全游戏复扫

复扫提取到 907 个界面文案候选，并核对食物、道具、植物、房间、家具、饰品、成就、特质、增益和外出活动的显示名称。补齐日语、韩语中遗漏的 16 件饰品、「生命精华」及「拼贴」房间主题。地下城无门票时的日语和韩语提示明确显示本地化的货币名称，并保留两个图标。打工说明改为按现实时间计时，与各工作原有的时长一致。

复查候选中的后院取名和收养提示按含图标的整句匹配，种子和喂食数量在渲染时替换为实际数字，商场和市场标签与徽章分开翻译。内部职业编号、动画状态、装饰文件路径、隐藏占位及署名按原用途处理。词链无法形成可辨认语义的片段仍按已确认的意译规则显示。

## 核对结果

| 结论 | 段数 |
| --- | ---: |
| 已修订译文或所显示的数量 | 11 |
| 确认现有译文适用 | 52 |
| 隐藏、占位、署名或技术文本 | 28 |

已用命令行重建本地 `_site`，并用六种语言验证兑换、任务奖励、属性要求、旧存档外观说明、故乡之旅及猜性格提示。未在 91 段中的程序生成文本、第三方素材和未遍历的存档状态不计入这轮复核。

<details>
<summary>查看 91 段逐条核对记录</summary>

| 原清单编号 | 原文或提取段 | 结论 | 核对依据 | 来源 |
| ---: | --- | --- | --- | --- |
| 1 | Post Bottom Text | 不显示原文 | 隐藏模板的占位文字，社交动态渲染会填入正文和作者。 | [screen.html:70](../../assets/vendor/pocket-companion/screen.html#L70) |
| 2 | Post Header | 不显示原文 | 隐藏模板的占位文字，社交动态渲染会填入正文和作者。 | [screen.html:71](../../assets/vendor/pocket-companion/screen.html#L71) |
| 3 | Send ◆ | 现有译文正确 | 图标和进度条会与文字拆开，独立文字节点命中发送、返回、挖宝、开心值、群体喂食或加载错误的译文。 | [src/Activities.js:220](../../assets/vendor/pocket-companion/src/Activities.js#L220) |
| 4 | Try to use the words that best describe the ◆ | 现有译文正确 | 怪兽和天使各有一条完整的图文词条，保留各自图标。 | [src/Activities.js:991](../../assets/vendor/pocket-companion/src/Activities.js#L991) |
| 5 | is... | 已修 | 补齐猜性格提示，并让对方的名字保留原样。 | [src/Activities.js:999](../../assets/vendor/pocket-companion/src/Activities.js#L999) |
| 6 | ◆ was impressed! | 现有译文正确 | 成功、失败和加好友提示在含头像及姓名的完整词条中翻译。 | [src/Activities.js:1034](../../assets/vendor/pocket-companion/src/Activities.js#L1034) |
| 7 | ◆ was not impressed! | 现有译文正确 | 成功、失败和加好友提示在含头像及姓名的完整词条中翻译。 | [src/Activities.js:1034](../../assets/vendor/pocket-companion/src/Activities.js#L1034) |
| 8 | Do you want to add ◆ to your friends list? | 现有译文正确 | 成功、失败和加好友提示在含头像及姓名的完整词条中翻译。 | [src/Activities.js:1038](../../assets/vendor/pocket-companion/src/Activities.js#L1038) |
| 9 | ◆ has been added to the friends list! | 现有译文正确 | 成功、失败和加好友提示在含头像及姓名的完整词条中翻译。 | [src/Activities.js:1043](../../assets/vendor/pocket-companion/src/Activities.js#L1043) |
| 10 | ◆ Return | 现有译文正确 | 图标和进度条会与文字拆开，独立文字节点命中发送、返回、挖宝、开心值、群体喂食或加载错误的译文。 | [src/Activities.js:1518](../../assets/vendor/pocket-companion/src/Activities.js#L1518) |
| 11 | ◆ Dig up treasure | 现有译文正确 | 图标和进度条会与文字拆开，独立文字节点命中发送、返回、挖宝、开心值、群体喂食或加载错误的译文。 | [src/Activities.js:3169](../../assets/vendor/pocket-companion/src/Activities.js#L3169) |
| 12 | Happiness: ◆ | 现有译文正确 | 图标和进度条会与文字拆开，独立文字节点命中发送、返回、挖宝、开心值、群体喂食或加载错误的译文。 | [src/Activities.js:3199](../../assets/vendor/pocket-companion/src/Activities.js#L3199) |
| 13 | ◆ feed all | 现有译文正确 | 图标和进度条会与文字拆开，独立文字节点命中发送、返回、挖宝、开心值、群体喂食或加载错误的译文。 | [src/Activities.js:3284](../../assets/vendor/pocket-companion/src/Activities.js#L3284) |
| 14 | Nazotchi | 不显示原文 | Nazotchi 是送报角色的内部名字，这个送报流程只显示角色图像。 | [src/Activities.js:3363](../../assets/vendor/pocket-companion/src/Activities.js#L3363) |
| 15 | ◆ is ◆ | 不显示原文 | 旧的上门诊疗函数没有入口，实际医院进入新诊所流程。 | [src/Activities.js:4832](../../assets/vendor/pocket-companion/src/Activities.js#L4832)、[src/Activities.js:4836](../../assets/vendor/pocket-companion/src/Activities.js#L4836) |
| 16 | Exec undefinedFunction | 技术文本保留 | 分别属于故意触发异常、测试开关、未调用的画布示例和事件历史诊断。 | [src/App.js:1535](../../assets/vendor/pocket-companion/src/App.js#L1535) |
| 17 | All you had to do ... | 已修 | 为兑换码成功时的彩蛋对白补上简中、日语和韩语译文。 | [src/App.js:1564](../../assets/vendor/pocket-companion/src/App.js#L1564) |
| 18 | You've redeemed | 已修 | 兑换结果按整句翻译，保留金币和任务积分的数字及强调标签。 | [src/App.js:1612](../../assets/vendor/pocket-companion/src/App.js#L1612)、[src/App.js:1625](../../assets/vendor/pocket-companion/src/App.js#L1625) |
| 19 | ◆ Mission pts | 已修 | 兑换结果按整句翻译，保留金币和任务积分的数字及强调标签。 | [src/App.js:1612](../../assets/vendor/pocket-companion/src/App.js#L1612)、[src/App.js:1625](../../assets/vendor/pocket-companion/src/App.js#L1625) |
| 20 | Set tester: ◆ | 技术文本保留 | 分别属于故意触发异常、测试开关、未调用的画布示例和事件历史诊断。 | [src/App.js:1806](../../assets/vendor/pocket-companion/src/App.js#L1806) |
| 21 | HEY | 技术文本保留 | 分别属于故意触发异常、测试开关、未调用的画布示例和事件历史诊断。 | [src/App.js:3260](../../assets/vendor/pocket-companion/src/App.js#L3260) |
| 22 | ◆ Something went wrong when trying to initialize the load system. | 现有译文正确 | 图标和进度条会与文字拆开，独立文字节点命中发送、返回、挖宝、开心值、群体喂食或加载错误的译文。 | [src/App.js:3768](../../assets/vendor/pocket-companion/src/App.js#L3768) |
| 23 | ◆ will work as | 现有译文正确 | 打工确认按完整句子翻译，三个提取段不会独立出现。 | [src/app/handlers.js:73](../../assets/vendor/pocket-companion/src/app/handlers.js#L73) |
| 24 | for | 现有译文正确 | 打工确认按完整句子翻译，三个提取段不会独立出现。 | [src/app/handlers.js:73](../../assets/vendor/pocket-companion/src/app/handlers.js#L73) |
| 25 | and gets paid | 现有译文正确 | 打工确认按完整句子翻译，三个提取段不会独立出现。 | [src/app/handlers.js:73](../../assets/vendor/pocket-companion/src/app/handlers.js#L73) |
| 26 | Working takes real-time minutes ◆, you can close the game while your pet is at work and come back later. | 现有译文正确 | 时钟图标将注意事项分成两部分，游戏分别显示已审校的译文。 | [src/app/handlers.js:100](../../assets/vendor/pocket-companion/src/app/handlers.js#L100) |
| 27 | Missions ◆ | 现有译文正确 | 文字与徽章、状态、图标或进度元素分开显示。对应任务、睡觉、外观、存档、成就、技能、刮刮卡和节庆标签均有译文。 | [src/app/handlers.js:483](../../assets/vendor/pocket-companion/src/app/handlers.js#L483) |
| 28 | sleep ◆ | 现有译文正确 | 文字与徽章、状态、图标或进度元素分开显示。对应任务、睡觉、外观、存档、成就、技能、刮刮卡和节庆标签均有译文。 | [src/app/handlers.js:492](../../assets/vendor/pocket-companion/src/app/handlers.js#L492) |
| 29 | pet | 现有译文正确 | 内嵌的照顾菜单将动词 pet 显示为抚摸按钮。 | [src/app/handlers.js:510](../../assets/vendor/pocket-companion/src/app/handlers.js#L510) |
| 30 | change character ◆ | 现有译文正确 | 文字与徽章、状态、图标或进度元素分开显示。对应任务、睡觉、外观、存档、成就、技能、刮刮卡和节庆标签均有译文。 | [src/app/handlers.js:628](../../assets/vendor/pocket-companion/src/app/handlers.js#L628) |
| 31 | change back any time | 已修 | 旧存档可能进入更换外观界面。提醒按整段翻译，保留红色提示和备份强调样式。 | [src/app/handlers.js:690](../../assets/vendor/pocket-companion/src/app/handlers.js#L690) |
| 32 | ◆ Change back ◆ | 现有译文正确 | 文字与徽章、状态、图标或进度元素分开显示。对应任务、睡觉、外观、存档、成就、技能、刮刮卡和节庆标签均有译文。 | [src/app/handlers.js:695](../../assets/vendor/pocket-companion/src/app/handlers.js#L695) |
| 33 | SamanDev | 署名和品牌保留 | 制作人员和链接品牌沿用原拼写，内嵌设置已隐藏制作人员入口。 | [src/app/handlers.js:756](../../assets/vendor/pocket-companion/src/app/handlers.js#L756)、[src/app/handlers.js:766](../../assets/vendor/pocket-companion/src/app/handlers.js#L766) |
| 34 | itch | 署名和品牌保留 | 制作人员和链接品牌沿用原拼写，内嵌设置已隐藏制作人员入口。 | [src/app/handlers.js:756](../../assets/vendor/pocket-companion/src/app/handlers.js#L756) |
| 35 | Curlour | 署名和品牌保留 | 制作人员和链接品牌沿用原拼写，内嵌设置已隐藏制作人员入口。 | [src/app/handlers.js:766](../../assets/vendor/pocket-companion/src/app/handlers.js#L766) |
| 36 | (eternitchi) | 署名和品牌保留 | 制作人员和链接品牌沿用原拼写，内嵌设置已隐藏制作人员入口。 | [src/app/handlers.js:766](../../assets/vendor/pocket-companion/src/app/handlers.js#L766) |
| 37 | Prion Sigma | 署名和品牌保留 | 制作人员和链接品牌沿用原拼写，内嵌设置已隐藏制作人员入口。 | [src/app/handlers.js:766](../../assets/vendor/pocket-companion/src/app/handlers.js#L766) |
| 38 | abysmDelirium | 署名和品牌保留 | 制作人员和链接品牌沿用原拼写，内嵌设置已隐藏制作人员入口。 | [src/app/handlers.js:766](../../assets/vendor/pocket-companion/src/app/handlers.js#L766) |
| 39 | gawkyToaster | 署名和品牌保留 | 制作人员和链接品牌沿用原拼写，内嵌设置已隐藏制作人员入口。 | [src/app/handlers.js:766](../../assets/vendor/pocket-companion/src/app/handlers.js#L766) |
| 40 | Teddie | 署名和品牌保留 | 制作人员和链接品牌沿用原拼写，内嵌设置已隐藏制作人员入口。 | [src/app/handlers.js:766](../../assets/vendor/pocket-companion/src/app/handlers.js#L766) |
| 41 | Thunderputz | 署名和品牌保留 | 制作人员和链接品牌沿用原拼写，内嵌设置已隐藏制作人员入口。 | [src/app/handlers.js:766](../../assets/vendor/pocket-companion/src/app/handlers.js#L766) |
| 42 | Vaira Smythe | 署名和品牌保留 | 制作人员和链接品牌沿用原拼写，内嵌设置已隐藏制作人员入口。 | [src/app/handlers.js:766](../../assets/vendor/pocket-companion/src/app/handlers.js#L766) |
| 43 | Eth-D'Nautiluss | 署名和品牌保留 | 制作人员和链接品牌沿用原拼写，内嵌设置已隐藏制作人员入口。 | [src/app/handlers.js:814](../../assets/vendor/pocket-companion/src/app/handlers.js#L814) |
| 44 | ◆ Backup | 现有译文正确 | 文字与徽章、状态、图标或进度元素分开显示。对应任务、睡觉、外观、存档、成就、技能、刮刮卡和节庆标签均有译文。 | [src/app/handlers.js:839](../../assets/vendor/pocket-companion/src/app/handlers.js#L839)、[src/app/handlers.js:977](../../assets/vendor/pocket-companion/src/app/handlers.js#L977) |
| 45 | ◆ Exported! | 现有译文正确 | 文字与徽章、状态、图标或进度元素分开显示。对应任务、睡觉、外观、存档、成就、技能、刮刮卡和节庆标签均有译文。 | [src/app/handlers.js:854](../../assets/vendor/pocket-companion/src/app/handlers.js#L854)、[src/app/handlers.js:991](../../assets/vendor/pocket-companion/src/app/handlers.js#L991) |
| 46 | array? ◆ | 技术文本保留 | 分别属于故意触发异常、测试开关、未调用的画布示例和事件历史诊断。 | [src/app/handlers.js:875](../../assets/vendor/pocket-companion/src/app/handlers.js#L875) |
| 47 | Import | 现有译文正确 | 存档按钮中的 Import / Export 显示为各语言的导入和导出。 | [src/app/handlers.js:945](../../assets/vendor/pocket-companion/src/app/handlers.js#L945) |
| 48 | Export | 现有译文正确 | 存档按钮中的 Import / Export 显示为各语言的导入和导出。 | [src/app/handlers.js:964](../../assets/vendor/pocket-companion/src/app/handlers.js#L964) |
| 49 | uninstall | 入口隐藏 | 内嵌版过滤模组、玩法设置、背景图案和外壳设置入口，对应的卸载、睡眠时间和季节等控件不会显示。 | [src/app/handlers.js:1030](../../assets/vendor/pocket-companion/src/app/handlers.js#L1030) |
| 50 | from | 入口隐藏 | 内嵌版过滤模组、玩法设置、背景图案和外壳设置入口，对应的卸载、睡眠时间和季节等控件不会显示。 | [src/app/handlers.js:1188](../../assets/vendor/pocket-companion/src/app/handlers.js#L1188) |
| 51 | to | 入口隐藏 | 内嵌版过滤模组、玩法设置、背景图案和外壳设置入口，对应的卸载、睡眠时间和季节等控件不会显示。 | [src/app/handlers.js:1188](../../assets/vendor/pocket-companion/src/app/handlers.js#L1188) |
| 52 | ◆ Auto aging: | 入口隐藏 | 内嵌版过滤模组、玩法设置、背景图案和外壳设置入口，对应的卸载、睡眠时间和季节等控件不会显示。 | [src/app/handlers.js:1225](../../assets/vendor/pocket-companion/src/app/handlers.js#L1225) |
| 53 | ◆ Season: | 入口隐藏 | 内嵌版过滤模组、玩法设置、背景图案和外壳设置入口，对应的卸载、睡眠时间和季节等控件不会显示。 | [src/app/handlers.js:1262](../../assets/vendor/pocket-companion/src/app/handlers.js#L1262) |
| 54 | ◆ show want name: | 入口隐藏 | 内嵌版过滤模组、玩法设置、背景图案和外壳设置入口，对应的卸载、睡眠时间和季节等控件不会显示。 | [src/app/handlers.js:1287](../../assets/vendor/pocket-companion/src/app/handlers.js#L1287) |
| 55 | ◆ gendered pets: | 入口隐藏 | 内嵌版过滤模组、玩法设置、背景图案和外壳设置入口，对应的卸载、睡眠时间和季节等控件不会显示。 | [src/app/handlers.js:1298](../../assets/vendor/pocket-companion/src/app/handlers.js#L1298) |
| 56 | back pattern ◆ | 入口隐藏 | 内嵌版过滤模组、玩法设置、背景图案和外壳设置入口，对应的卸载、睡眠时间和季节等控件不会显示。 | [src/app/handlers.js:1439](../../assets/vendor/pocket-companion/src/app/handlers.js#L1439) |
| 57 | change shell ◆ | 入口隐藏 | 内嵌版过滤模组、玩法设置、背景图案和外壳设置入口，对应的卸载、睡眠时间和季节等控件不会显示。 | [src/app/handlers.js:1612](../../assets/vendor/pocket-companion/src/app/handlers.js#L1612) |
| 58 | Expression◆ | 现有译文正确 | 状态页的技能名称与进化标记元素分开，技能名和标记的无障碍文本都有译文。 | [src/app/handlers.js:1883](../../assets/vendor/pocket-companion/src/app/handlers.js#L1883) |
| 59 | Logic◆ | 现有译文正确 | 状态页的技能名称与进化标记元素分开，技能名和标记的无障碍文本都有译文。 | [src/app/handlers.js:1883](../../assets/vendor/pocket-companion/src/app/handlers.js#L1883) |
| 60 | Endurance◆ | 现有译文正确 | 状态页的技能名称与进化标记元素分开，技能名和标记的无障碍文本都有译文。 | [src/app/handlers.js:1883](../../assets/vendor/pocket-companion/src/app/handlers.js#L1883) |
| 61 | start | 现有译文正确 | 按对应的烹饪、属性、家具、商店、外出、好友、外壳、成就和任务场景核对。 | [src/app/handlers.js:2502](../../assets/vendor/pocket-companion/src/app/handlers.js#L2502) |
| 62 | effects | 现有译文正确 | 按对应的烹饪、属性、家具、商店、外出、好友、外壳、成就和任务场景核对。 | [src/app/handlers.js:2701](../../assets/vendor/pocket-companion/src/app/handlers.js#L2701) |
| 63 | achievements ◆ | 现有译文正确 | 文字与徽章、状态、图标或进度元素分开显示。对应任务、睡觉、外观、存档、成就、技能、刮刮卡和节庆标签均有译文。 | [src/app/handlers.js:2854](../../assets/vendor/pocket-companion/src/app/handlers.js#L2854) |
| 64 | Add furniture | 现有译文正确 | 按对应的烹饪、属性、家具、商店、外出、好友、外壳、成就和任务场景核对。 | [src/app/handlers.js:3905](../../assets/vendor/pocket-companion/src/app/handlers.js#L3905) |
| 65 | Gathering | 已修 | 聚会地点用场所名称，同行按钮统一用好友称谓，日语和韩语的地下城入口沿用各自地下城界面的术语。 | [src/app/handlers.js:3972](../../assets/vendor/pocket-companion/src/app/handlers.js#L3972) |
| 66 | You don't have a ◆ purchase some from the shop using | 现有译文正确 | 地下城的无票提示和入场确认都按完整图文翻译。 | [src/app/handlers.js:4132](../../assets/vendor/pocket-companion/src/app/handlers.js#L4132) |
| 67 | open shop | 现有译文正确 | 按对应的烹饪、属性、家具、商店、外出、好友、外壳、成就和任务场景核对。 | [src/app/handlers.js:4140](../../assets/vendor/pocket-companion/src/app/handlers.js#L4140) |
| 68 | Do you want to enter the Underworld? This will cost you x1 ◆ | 现有译文正确 | 地下城的无票提示和入场确认都按完整图文翻译。 | [src/app/handlers.js:4155](../../assets/vendor/pocket-companion/src/app/handlers.js#L4155) |
| 69 | Trick or Treat ◆ | 现有译文正确 | 文字与徽章、状态、图标或进度元素分开显示。对应任务、睡觉、外观、存档、成就、技能、刮刮卡和节庆标签均有译文。 | [src/app/handlers.js:4180](../../assets/vendor/pocket-companion/src/app/handlers.js#L4180) |
| 70 | Are you sure you want to | 现有译文正确 | 故乡之旅确认按完整模板翻译，处理携伴和独自出游两种情况。 | [src/app/handlers.js:4220](../../assets/vendor/pocket-companion/src/app/handlers.js#L4220) |
| 71 | ◆ will go out for | 现有译文正确 | 故乡之旅确认按完整模板翻译，处理携伴和独自出游两种情况。 | [src/app/handlers.js:4220](../../assets/vendor/pocket-companion/src/app/handlers.js#L4220) |
| 72 | Alone | 现有译文正确 | 按对应的烹饪、属性、家具、商店、外出、好友、外壳、成就和任务场景核对。 | [src/app/handlers.js:4264](../../assets/vendor/pocket-companion/src/app/handlers.js#L4264) |
| 73 | With a friend | 已修 | 聚会地点用场所名称，同行按钮统一用好友称谓，日语和韩语的地下城入口沿用各自地下城界面的术语。 | [src/app/handlers.js:4271](../../assets/vendor/pocket-companion/src/app/handlers.js#L4271) |
| 74 | ◆ will visit their home planet to do one of | 已修 | 故乡之旅说明按整句翻译，保留宠物名字和活动名称的强调样式。 | [src/app/handlers.js:4292](../../assets/vendor/pocket-companion/src/app/handlers.js#L4292) |
| 75 | Bless | 现有译文正确 | 按对应的烹饪、属性、家具、商店、外出、好友、外壳、成就和任务场景核对。 | [src/app/handlers.js:4384](../../assets/vendor/pocket-companion/src/app/handlers.js#L4384) |
| 76 | go on date | 现有译文正确 | 按对应的烹饪、属性、家具、商店、外出、好友、外壳、成就和任务场景核对。 | [src/app/handlers.js:4540](../../assets/vendor/pocket-companion/src/app/handlers.js#L4540) |
| 77 | send | 现有译文正确 | 按对应的烹饪、属性、家具、商店、外出、好友、外壳、成就和任务场景核对。 | [src/app/handlers.js:5490](../../assets/vendor/pocket-companion/src/app/handlers.js#L5490) |
| 78 | ◆ Expression | 现有译文正确 | 文字与徽章、状态、图标或进度元素分开显示。对应任务、睡觉、外观、存档、成就、技能、刮刮卡和节庆标签均有译文。 | [src/app/handlers.js:5593](../../assets/vendor/pocket-companion/src/app/handlers.js#L5593) |
| 79 | ◆ Logic | 现有译文正确 | 文字与徽章、状态、图标或进度元素分开显示。对应任务、睡觉、外观、存档、成就、技能、刮刮卡和节庆标签均有译文。 | [src/app/handlers.js:5656](../../assets/vendor/pocket-companion/src/app/handlers.js#L5656) |
| 80 | ◆ Endurance | 现有译文正确 | 文字与徽章、状态、图标或进度元素分开显示。对应任务、睡觉、外观、存档、成就、技能、刮刮卡和节庆标签均有译文。 | [src/app/handlers.js:5723](../../assets/vendor/pocket-companion/src/app/handlers.js#L5723) |
| 81 | ◆ Lucky Ticket | 现有译文正确 | 文字与徽章、状态、图标或进度元素分开显示。对应任务、睡觉、外观、存档、成就、技能、刮刮卡和节庆标签均有译文。 | [src/app/handlers.js:5947](../../assets/vendor/pocket-companion/src/app/handlers.js#L5947)、[src/app/handlers.js:5952](../../assets/vendor/pocket-companion/src/app/handlers.js#L5952) |
| 82 | Tap when both flags are facing down! ◆ | 现有译文正确 | 旗帜和模仿游戏的说明按完整图文翻译，保留示意图片。 | [src/app/handlers.js:6148](../../assets/vendor/pocket-companion/src/app/handlers.js#L6148) |
| 83 | Try to predict your opponents next stance ◆ and mimic them! | 现有译文正确 | 旗帜和模仿游戏的说明按完整图文翻译，保留示意图片。 | [src/app/handlers.js:6192](../../assets/vendor/pocket-companion/src/app/handlers.js#L6192) |
| 84 | Underworld Entrance | 已修 | 聚会地点用场所名称，同行按钮统一用好友称谓，日语和韩语的地下城入口沿用各自地下城界面的术语。 | [src/Definitions.js:186](../../assets/vendor/pocket-companion/src/Definitions.js#L186) |
| 85 | Shells | 现有译文正确 | 按对应的烹饪、属性、家具、商店、外出、好友、外壳、成就和任务场景核对。 | [src/Definitions.js:2224](../../assets/vendor/pocket-companion/src/Definitions.js#L2224) |
| 86 | Happy Birthday! | 现有译文正确 | 按对应的烹饪、属性、家具、商店、外出、好友、外壳、成就和任务场景核对。 | [src/Definitions.js:2784](../../assets/vendor/pocket-companion/src/Definitions.js#L2784) |
| 87 | You've received $200 and | 已修 | 完整翻译奖励提示。收成烹饪成就发放并显示 10 份食物，相机烹饪成就发放并显示 5 份。 | [src/Definitions.js:2853](../../assets/vendor/pocket-companion/src/Definitions.js#L2853)、[src/Definitions.js:2866](../../assets/vendor/pocket-companion/src/Definitions.js#L2866) |
| 88 | Thinker | 现有译文正确 | 按对应的烹饪、属性、家具、商店、外出、好友、外壳、成就和任务场景核对。 | [src/Definitions.js:2885](../../assets/vendor/pocket-companion/src/Definitions.js#L2885) |
| 89 | skill | 已修 | 将高逻辑和高耐力的工作要求按整句翻译，保留技能名的粗体。 | [src/Definitions.js:3392](../../assets/vendor/pocket-companion/src/Definitions.js#L3392)、[src/Definitions.js:3408](../../assets/vendor/pocket-companion/src/Definitions.js#L3408) |
| 90 | Double rewards during the xmas event! ◆ | 现有译文正确 | 文字与徽章、状态、图标或进度元素分开显示。对应任务、睡觉、外观、存档、成就、技能、刮刮卡和节庆标签均有译文。 | [src/Missions.js:262](../../assets/vendor/pocket-companion/src/Missions.js#L262) |
| 91 | Rewards | 现有译文正确 | 按对应的烹饪、属性、家具、商店、外出、好友、外壳、成就和任务场景核对。 | [src/Missions.js:307](../../assets/vendor/pocket-companion/src/Missions.js#L307) |

</details>
