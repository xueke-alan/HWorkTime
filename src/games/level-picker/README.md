# 游戏选关组件接入

游戏会话加载后，通过 `WorkTimeApp.games.createLevelPicker` 创建选关页。页面、按钮、分类、关卡状态和响应布局由组件维护；游戏负责规则、存档、解锁条件及进入游戏后的焦点。

```js
const picker = WorkTimeApp.games.createLevelPicker({
  container: root,
  id: "example-levels",
  signal,
  visible: false,
  onCategoryChange(id) {
    selectedCategory = id;
    save();
    renderPicker();
  },
  onSelectLevel(id) {
    openLevelById(id);
  },
});

function renderPicker() {
  picker.update({
    selectedCategoryId: selectedCategory,
    currentLevelId: current?.id,
    categories: [{ id: "first", order: 0, label: t("firstChapter") }],
    levels: bank.map((level, index) => ({
      id: level.id,
      categoryId: "first",
      number: index + 1,
      completed: !!completed[level.id],
      hasDraft: !!drafts[level.id],
    })),
    onReturn: current ? resumeCurrentGame : null,
  });
  picker.setVisible(choosing);
}
```

分类和关卡 ID 必须稳定且唯一，`number` 只决定展示编号。分类切换由游戏保存后回传 `selectedCategoryId`；同分类更新保持滚动，不重播转场。`WorkTimeApp.games.levelRanges(count, size)` 可以生成编号区间，游戏按区间映射 `categoryId`。

分类分组可通过 `categoryGroups: [{ id: "classic", separatorAfter: true }, { id: "variants" }]` 在指定组末尾增加横向分隔线，分类用 `groupId` 关联分组。默认不显示分隔线；线条跨整组宽度，颜色及上下间距由公共组件统一控制，单列和双列均可使用。数独在 `classic` 和 `variants` 组后开启，分别对应“困难／专家”和“回文数独／四和数独”下方。

`picker.show({ focusLevelId })` 显示并聚焦指定关卡；原有游戏通过 `setVisible` 配合 `focus(id)`、`focusCategory(id)` 保留自己的焦点顺序。`hide()` 不改变业务状态。实例绑定 `signal` 自动释放，游戏直接卸载时也应调用 `dispose()`。

设置与关卡共存时使用 `sections`。默认关卡分节 ID 为 `levels`；自定义关卡分节使用相同的 `level.sectionId`。设置分节的 `kind` 为 `settings`，使用受控 `fields` 和 `actions`。顶部操作通过 `actions` 提供，不在关卡卡片内放嵌套按钮。完整类型定义见 [types.ts](types.ts)。

预览分节设置 `cardKind: "preview"`，关卡提供 `previewKey`，页面提供 `mountPreview(canvas, key, valid)`。画布尺寸及外观由组件控制，回调仅绘制内容，可返回清理函数。异步绘制前检查 `valid()`，切换或卸载后不能继续写入宿主。

分类默认双列。分类按钮默认最小高度为 56px，含说明或进度时按内容增高。右侧使用固定边长正方形卡片，默认 88px，间距 8px，常规宽度每行最多 5 个。网格按自身可用宽度自动减少列数。标题行对齐真实网格的右边缘，“返回游戏”位于“选择关卡”右侧。窄容器将分类放到关卡上方，分隔线转为横向。

通过 `appearance` 或 `picker.update({ appearance })` 选择尺寸和列数。`compact`、`standard`、`comfortable`、`large` 的关卡卡片边长分别为 80px、88px、96px、120px。`large` 也将分类按钮的基础宽度增至 144px，最小高度增至 80px。《字里找字》使用 `appearance: { size: "large", levelColumns: 3 }`。

左侧分类直接从顶部排列，不显示“章节分类／选择一个分类”提示。右侧由标题行和可滚动关卡区组成；“返回游戏”按钮位于标题行右侧，并且只在有当前游戏可返回时显示。其他顶部操作占下一行，避免挤走返回按钮。分类切换只对关卡区内的分类标题和正文播放动画，主标题、返回按钮及分隔线保持静止。关卡卡保留顶部状态、中部编号及一行小标题、底部“游玩中”三个区域。无小标题时去除空槽，数字位于正方形中心。小标题优先显示 `title`，无标题时使用 `description`；完整名称与说明仍在按钮的可访问名称及悬停提示中。预览卡也使用相同边长，在中间显示缩略图，下方并排显示编号和标题。游戏只传业务数据，不生成状态徽标或调整内部排版。

已有回放模块可挂到专用的 `historyHost`；重开确认挂到 `overlayHost`。这两个宿主由组件创建并随页面显示，游戏不读写选关内部 DOM。游戏 CSS 不得选择 `game-level-picker` 内部类名或覆盖 `--level-picker-*`。

命令行检查分别使用 `pnpm run check:level-picker:unit`、`pnpm run check:level-picker:integration`、`pnpm run check:level-picker:styles`。执行 `pnpm run prepare:site` 后运行 `pnpm run check:level-picker:published` 检查产物。整个流程不调用浏览器。

右侧切换按分节捕获当前画面，标题使用公共标题位移并与首个正文组同时开始；正文组沿用公共时长、缓动和错峰，延迟期间保持入场起始姿态。旧视图背景透明，不遮挡新内容。快速折返复用各组当前姿态并取消延迟，滚动容器和分隔线保持静止。

切换轨道必须使用 `animationCompat.animateHeld`。退出（240ms）早于入场（360ms 加错峰）完成，普通 `animate` 会自动取消已完成轨道，令旧内容在总清理前重新露出。每个退出层保持终态直到自身正文组全部退出，再先移除 DOM、后释放轨道；当前入场轨道独立清理。A→B→C 时保留仍可见的 A 层，直到其自然退场；回到已有退出层时复用其当前姿态。回归测试执行真实兼容层，覆盖三分类连切、跨多层折返以及两段完成时间之间的可见性。

`check:level-picker:integration` 自动发现所有接入游戏，执行其真实工厂与分类回调，并用真实公共 JSX／Btn 做初始及恢复游戏后的全部分类结构检查；同时用真实兼容层对每款游戏的实际分类和分节数据执行顺序、逆序、折返、同帧连切及退出清理回归。检查不包含浏览器像素渲染。

1920×1080 桌面适配按实际内容区和窗口高度处理：桌面窗口高度不超过 1080px 时，页面内边距改为 16px，分类按钮最小高度改为 52px，分类与分隔线的分组间距改为 8px。标准模式使用 80px 正方形卡片，列间距 8px、行间距 6px；收紧分类区与两栏间距，使常规并排布局保留五列。30 关排为 5×6，网格占 432×510px，返回按钮与主标题同排，加上分类说明约需 622px 高度。标题行右边缘继续与实际网格右边缘对齐；更窄或更矮的窗口保留换行与纵向滚动，避免裁切。显式指定的 compact／comfortable 规格仍有效。

分类列和关卡区按实际内容宽度整体水平居中，并从顶部对齐。关卡较少时，标题和首行仍从相同位置开始。内容超出可用高度时可纵向滚动。
