/**
 * Btn usage reference. This module is deliberately absent from site entrypoints.
 *
 * Import Btn from "./Btn"; plain JavaScript modules can import the mount helpers.
 * ConfigProvider and group defaults are inherited; explicit child props win.
 * `variant="bold"` aliases solid; `bold` independently changes font weight.
 * `icon`, `children`, `suffix`, `description`, `badge` are non-interactive slots.
 * Do not put nested buttons or links inside a button's content.
 * `align="remaining"` centers text after deducting both side slots (default).
 * `align="center"` centers the whole icon/text row; `start` aligns the label.
 * Long labels truncate by default; `wrap` permits multiple lines.
 * `layout="content"` removes fixed height/padding for caller-provided rich content.
 * Icon-only controls require aria-label or aria-labelledby.
 *
 * Native onClick may preventDefault to cancel command execution.
 * Put asynchronous business work in onAction; autoLoading manages its Promise.
 * onActionError receives failures; the default logs them without a global toast.
 * loading remains a manual override and supports Ant's delay/icon options.
 * loadingPlacement="overlay" keeps the label footprint and centers the spinner.
 * Ordinary Btn has no outer DOM wrapper. Content layout keeps direct children,
 * allowing external numeric renderers to retain their own slots and animations.
 * Controlled pressed never changes itself; onPressedChange requests the update.
 * A failed/cancelled action does not change the selected state.
 * Link and submit/reset modes retain native behavior and exclude command wrappers.
 * menu/file/href/form-submit are mutually exclusive (checked by TypeScript).
 * confirm wraps commands/files; cancel never executes the action.
 *
 * wave: inherit (default), ant (outer), inset (inner), none. press is independent.
 * Global wave.disabled and reduced motion take precedence; text/link have no wave.
 * Group's gap is spacing between buttons; use child gap for icon/text spacing.
 * Split's left/right refer to logical start/end, mirrored under RTL.
 * Hidden side buttons become inert immediately; focus returns to the main action.
 * Provide width/block for a stretching split; side widths default to control height.
 *
 * Native mounts own an EMPTY host. update shallow-merges and renders synchronously;
 * clear optional fields with undefined. destroy is idempotent; getElement then
 * returns null. Split updates main/left/right as whole configurations.
 */
import Btn from "./Btn";
import { mountBtn, mountBtnGroup, mountBtnSplit } from "./mount-btn";

const icon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
    <path d="M12 4v16M4 12h16" />
  </svg>
);

export function BtnExamples({
  returning,
  busy,
  save,
  importFiles,
  editLink,
  openSite,
}: {
  returning: boolean;
  busy: boolean;
  save: () => Promise<void>;
  importFiles: (files: File[]) => Promise<void>;
  editLink: () => void;
  openSite: () => void;
}) {
  return (
    <>
      <Btn
        icon={icon}
        suffix="↗"
        badge={3}
        description="说明文字"
        block
        radius={8}
        size="large"
      >
        操作
      </Btn>
      <Btn.Group equal block aria-label="模板操作">
        <Btn icon={icon}>填写模板</Btn>
        <Btn.Icon icon={icon} aria-label="编辑模板" tooltip="编辑模板" />
      </Btn.Group>
      <Btn.Split
        block
        aria-label="导入考勤数据"
        rightVisible={!returning}
        main={{
          children: returning ? "返回" : "导入考勤数据",
          variant: "outlined",
          onAction: save,
        }}
        right={{
          icon,
          variant: "filled",
          "aria-label": "考勤系统",
          onAction: openSite,
        }}
      />
      <Btn
        variant="solid"
        icon={icon}
        autoLoading
        onAction={save}
        confirm={{ title: "确认保存？" }}
        onActionError={console.error}
      >
        保存
      </Btn>
      <Btn loading={busy} icon={icon}>
        手动控制加载
      </Btn>
      <Btn wave="ant" press>
        外扩波纹与按压
      </Btn>
      <Btn wave="inset" radius={16}>
        内扩波纹
      </Btn>
      <Btn.Toggle icon={icon} pressedProps={{ children: "已收藏" }}>
        收藏
      </Btn.Toggle>
      <Btn.Menu
        menu={{
          menu: { items: [{ key: "edit", label: "编辑", onClick: editLink }] },
        }}
      >
        更多操作
      </Btn.Menu>
      <Btn.Upload
        file={{ accept: ".xlsx,.csv", onFiles: importFiles }}
        autoLoading
      >
        选择考勤文件
      </Btn.Upload>
      <Btn
        icon={icon}
        onAction={openSite}
        longPress={{ onAction: editLink, cancelShortAfterFeedback: true }}
        tooltip="点击打开，按住两秒编辑链接"
      >
        考勤系统
      </Btn>
      <Btn href="https://example.com" target="_blank" rel="noopener noreferrer">
        外部链接
      </Btn>
      <Btn htmlType="submit" variant="solid">
        提交表单
      </Btn>
      <Btn
        layout="content"
        wrap
        width={180}
        icon={icon}
        description="由内容决定高度"
      >
        带说明的内容按钮
      </Btn>
    </>
  );
}

/** Existing JS modules only supply configuration and business callbacks. */
export function nativeBtnExample(host: HTMLElement, save: () => Promise<void>) {
  const control = mountBtn(
    host,
    { children: "保存", autoLoading: true, onAction: save },
    { scope: "sidebar" },
  );
  control.update({ children: "保存更改", disabled: false });
  control.getElement()?.focus();
  return () => control.destroy();
}
export function nativeGroupExample(host: HTMLElement) {
  return mountBtnGroup(host, {
    items: [{ children: "上一页" }, { children: "下一页" }],
    equal: true,
    block: true,
  });
}
export function nativeSplitExample(host: HTMLElement) {
  return mountBtnSplit(host, {
    main: { children: "导入考勤数据" },
    right: { children: "更多" },
    rightWidth: 60,
    block: true,
  });
}
