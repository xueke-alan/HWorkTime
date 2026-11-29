import Button from "antd/es/button";
import ConfigProvider, { ConfigContext } from "antd/es/config-provider";
import Dropdown from "antd/es/dropdown";
import Popconfirm from "antd/es/popconfirm";
import Tooltip, { type TooltipProps } from "antd/es/tooltip";
import theme from "antd/es/theme";
import {
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";
import { playInsetWave } from "../inset-wave";
import { BtnContext } from "./BtnContext";
import { createBtnActionRunner, createBtnHold } from "./btn-behavior";
import { BtnGroup, BtnSplit } from "./BtnGroup";
import type {
  BtnActionEvent,
  BtnElement,
  BtnMenu,
  BtnProps,
} from "./btn-types";
import "./btn.css";

export type * from "./btn-types";
export type { BtnGroupProps, BtnSplitProps } from "./BtnGroup";

const mediaQuery = "(prefers-reduced-motion: reduce)";
function observeMotion(listener: () => void) {
  const media = window.matchMedia?.(mediaQuery);
  media?.addEventListener("change", listener);
  return () => media?.removeEventListener("change", listener);
}
function readMotion() {
  return window.matchMedia?.(mediaQuery).matches ?? false;
}
function Spinner() {
  return (
    <svg
      className="hw-btn-spinner"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <circle
        cx="12"
        cy="12"
        r="9"
        stroke="currentColor"
        strokeWidth="2"
        opacity=".25"
      />
      <path d="M12 3a9 9 0 0 1 9 9" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}
function tooltipConfig(value: BtnProps["tooltip"]): TooltipProps {
  return value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    !("$$typeof" in value) &&
    !("then" in value) &&
    !(Symbol.iterator in value)
    ? (value as TooltipProps)
    : { title: value as ReactNode };
}
function actionSnapshot(event: BtnActionEvent): BtnActionEvent {
  // React clears currentTarget after dispatch, but confirmations/files run later.
  return Object.assign(Object.create(Object.getPrototypeOf(event)), event, {
    currentTarget: event.currentTarget,
  });
}

function BtnRoot(original: BtnProps) {
  const defaults = useContext(BtnContext);
  // Undefined props continue to inherit group defaults.
  const props = {
    ...defaults,
    ...Object.fromEntries(
      Object.entries(original).filter(([, v]) => v !== undefined),
    ),
  } as BtnProps;
  const {
    variant,
    bold,
    radius,
    width,
    height,
    iconSize,
    gap,
    align = "remaining",
    layout = "standard",
    wrap = false,
    icon,
    suffix,
    description,
    badge,
    children,
    wave = "inherit",
    press = false,
    tooltip,
    pressed: controlledPressed,
    defaultPressed = false,
    onPressedChange,
    pressedProps,
    longPress,
    autoLoading = false,
    loadingPlacement = "icon",
    onAction,
    onActionError,
    confirm,
    menu,
    file,
    ref,
    loading,
    disabled: ownDisabled,
    size,
    onClick,
    onPointerDown,
    onPointerUp,
    onPointerMove,
    onPointerCancel,
    onLostPointerCapture,
    onKeyDown,
    onKeyUp,
    onBlur,
    className,
    classNames,
    styles,
    style,
    autoInsertSpace,
    iconPlacement,
    iconPosition,
    ...native
  } = props;
  const config = useContext(ConfigContext);
  const { componentDisabled, componentSize } = ConfigProvider.useConfig();
  const { token } = theme.useToken();
  const reduced = useSyncExternalStore(observeMotion, readMotion, () => false);
  const motion = token.motion !== false && !reduced;
  const disabled = ownDisabled ?? componentDisabled;
  const [pending, setPending] = useState(false);
  const [localPressed, setLocalPressed] = useState(defaultPressed);
  const [holding, setHolding] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [delayedLoading, setDelayedLoading] = useState(false);
  const pressed = controlledPressed ?? localPressed;
  const toggle =
    controlledPressed !== undefined ||
    props.defaultPressed !== undefined ||
    !!onPressedChange;
  const selected = toggle && pressed ? pressedProps : undefined;
  const actualIcon = selected?.icon ?? icon;
  const actualChildren = selected?.children ?? children;
  const manualLoading = !!loading;
  const loadingDelay = typeof loading === "object" ? (loading.delay ?? 0) : 0;
  const busy = pending || manualLoading;
  const showLoading =
    pending || (manualLoading && (loadingDelay <= 0 || delayedLoading));
  const element = useRef<BtnElement | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const current = useRef({ props, disabled, busy });
  current.current = { props, disabled, busy };
  const actionEvent = useRef<BtnActionEvent | null>(null);
  const picker = useRef<{
    event: BtnActionEvent;
    resolve: (result: unknown) => void;
    reject: (error: unknown) => void;
    onFiles: NonNullable<BtnProps["file"]>["onFiles"];
  } | null>(null);
  const runner = useRef<ReturnType<typeof createBtnActionRunner> | null>(null);
  const hold = useRef<ReturnType<typeof createBtnHold> | null>(null);
  const insetCleanup = useRef<(() => void) | undefined>(undefined);
  useLayoutEffect(() => () => insetCleanup.current?.(), []);
  useLayoutEffect(() => {
    if (disabled || busy || !motion || wave === "none")
      insetCleanup.current?.();
  }, [disabled, busy, motion, wave]);
  useLayoutEffect(() => {
    const actionRunner = createBtnActionRunner({
      pending: setPending,
      error: (error) => {
        const handler = current.current.props.onActionError;
        if (handler) handler(error);
        else console.error("Btn action failed", error);
      },
    });
    runner.current = actionRunner;
    return () => {
      actionRunner.destroy();
      picker.current?.resolve(false);
      picker.current = null;
    };
  }, []);
  useLayoutEffect(() => {
    setDelayedLoading(false);
    if (!manualLoading || loadingDelay <= 0) return;
    const timer = setTimeout(() => setDelayedLoading(true), loadingDelay);
    return () => clearTimeout(timer);
  }, [manualLoading, loadingDelay]);
  useLayoutEffect(() => {
    const field = input.current;
    const cancel = () => {
      picker.current?.resolve(false);
      picker.current = null;
    };
    field?.addEventListener("cancel", cancel);
    return () => field?.removeEventListener("cancel", cancel);
  }, [!!file]);

  function reportPressed(next: boolean) {
    if (controlledPressed === undefined) setLocalPressed(next);
    onPressedChange?.(next);
  }
  async function execute(event: BtnActionEvent, confirmed = false) {
    if (
      current.current.disabled ||
      current.current.busy ||
      runner.current?.pending ||
      picker.current
    )
      return false;
    const success = await runner.current?.run(() => {
      if (file) {
        return new Promise((resolve, reject) => {
          if (!input.current) return resolve(false);
          picker.current = {
            resolve,
            reject,
            event: actionSnapshot(event),
            onFiles: file.onFiles,
          };
          input.current.value = "";
          input.current.click();
        });
      }
      return onAction?.(event);
    }, autoLoading || confirmed);
    if (success && toggle) reportPressed(!pressed);
    return !!success;
  }
  const latestExecute = useRef(execute);
  latestExecute.current = execute;
  useLayoutEffect(() => {
    if (!longPress) return;
    const controller = createBtnHold({
      duration: Math.max(1, longPress.duration ?? 2000),
      feedbackDelay: Math.max(0, longPress.feedbackDelay ?? 200),
      cancelShortAfterFeedback: longPress.cancelShortAfterFeedback ?? false,
      feedback: setHolding,
      complete: () => {
        const latest = current.current;
        if (latest.disabled || latest.busy) return;
        void runner.current?.run(
          () => latest.props.longPress?.onAction(),
          latest.props.autoLoading ?? false,
        );
      },
    });
    hold.current = controller;
    const cancel = () => controller.cancel();
    const button = element.current;
    button?.addEventListener("btn-cancel-hold", cancel);
    const visibility = () => {
      if (document.hidden) cancel();
    };
    window.addEventListener("blur", cancel);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      controller.destroy();
      hold.current = null;
      window.removeEventListener("blur", cancel);
      document.removeEventListener("visibilitychange", visibility);
      button?.removeEventListener("btn-cancel-hold", cancel);
    };
  }, [
    !!longPress,
    longPress?.duration,
    longPress?.feedbackDelay,
    longPress?.cancelShortAfterFeedback,
  ]);
  useLayoutEffect(() => {
    if (disabled || busy || props.inert || props.hidden) {
      hold.current?.cancel();
      if (disabled || props.inert || props.hidden) {
        setConfirmOpen(false);
        setMenuOpen(false);
      }
    }
  }, [disabled, busy, props.inert, props.hidden]);

  const blocked = disabled || busy || props.inert || props.hidden;
  const localSemantic = {
    props: {
      ...props,
      variant: variant === "bold" ? ("solid" as const) : variant,
    },
  };
  const localClasses =
    typeof classNames === "function" ? classNames(localSemantic) : classNames;
  const globalClasses =
    typeof config.button?.classNames === "function"
      ? config.button.classNames(localSemantic)
      : config.button?.classNames;
  const localStyles =
    typeof styles === "function" ? styles(localSemantic) : styles;
  const globalStyles =
    typeof config.button?.styles === "function"
      ? config.button.styles(localSemantic)
      : config.button?.styles;
  const placement = iconPlacement ?? iconPosition ?? "start";
  const reserveIcon =
    !!actualIcon ||
    (loadingPlacement === "icon" && (loading !== undefined || autoLoading));
  const onlyIcon =
    actualChildren == null &&
    description == null &&
    suffix == null &&
    badge == null;
  const effectiveVariant =
    selected?.variant ?? (variant === "bold" ? "solid" : variant);
  const autoSpace = autoInsertSpace ?? config.button?.autoInsertSpace ?? true;
  const label =
    typeof actualChildren === "string" &&
    /^[\u4e00-\u9fa5]{2}$/.test(actualChildren) &&
    autoSpace &&
    !actualIcon &&
    !["text", "link"].includes(effectiveVariant ?? native.type ?? "default")
      ? actualChildren.split("").join(" ")
      : actualChildren;
  const variables = {
    ...(radius !== undefined && { borderRadius: radius }),
    ...(width !== undefined && { width }),
    ...(height !== undefined && { height }),
    "--btn-min-height": `${(size ?? componentSize) === "small" ? token.controlHeightSM : (size ?? componentSize) === "large" ? token.controlHeightLG : token.controlHeight}px`,
    ...(bold !== undefined && {
      fontWeight: bold ? 700 : token.fontWeightStrong - 100,
    }),
    ...(iconSize !== undefined && {
      "--btn-icon-size":
        typeof iconSize === "number" ? `${iconSize}px` : iconSize,
    }),
    ...(gap !== undefined && {
      "--btn-gap": typeof gap === "number" ? `${gap}px` : gap,
    }),
    "--btn-hold-duration": `${Math.max(1, (longPress?.duration ?? 2000) - (longPress?.feedbackDelay ?? 200))}ms`,
    ...style,
  } as CSSProperties;
  const holdIndicator = holding && longPress?.progress !== false && (
    <svg className="hw-btn-hold" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="10" pathLength="100" />
    </svg>
  );
  const iconNode = reserveIcon && (
    <span
      className={["hw-btn-leading", globalClasses?.icon, localClasses?.icon]
        .filter(Boolean)
        .join(" ")}
      style={{ ...globalStyles?.icon, ...localStyles?.icon }}
      aria-hidden="true"
    >
      {showLoading && loadingPlacement === "icon"
        ? (typeof loading === "object" && loading.icon) ||
          config.button?.loadingIcon || <Spinner />
        : actualIcon}
      {holdIndicator}
    </span>
  );
  let button = (
    <Button
      {...native}
      ref={(node) => {
        element.current = node;
        if (typeof ref === "function") return ref(node);
        if (ref) ref.current = node;
      }}
      size={size ?? componentSize}
      disabled={disabled}
      loading={showLoading ? { icon: <span /> } : false}
      autoInsertSpace={false}
      color={selected?.color ?? (toggle && pressed ? "primary" : native.color)}
      variant={effectiveVariant ?? (toggle && pressed ? "solid" : undefined)}
      danger={selected?.danger ?? native.danger}
      className={["hw-btn", className].filter(Boolean).join(" ")}
      classNames={{ ...localClasses, icon: "hw-btn-native-loading" }}
      styles={localStyles}
      style={variables}
      data-btn-align={align}
      data-btn-component=""
      data-btn-layout={layout}
      data-btn-wrap={wrap || undefined}
      data-btn-icon-only={onlyIcon || undefined}
      data-btn-icon-end={placement === "end" || undefined}
      data-btn-press={(press && motion) || undefined}
      data-btn-holding={holding || undefined}
      data-btn-motion={motion}
      data-btn-loading-overlay={
        (showLoading && loadingPlacement === "overlay") || undefined
      }
      aria-busy={busy || native["aria-busy"]}
      aria-pressed={toggle ? pressed : native["aria-pressed"]}
      aria-haspopup={menu ? "menu" : native["aria-haspopup"]}
      aria-expanded={
        menu ? !blocked && (menu.open ?? menuOpen) : native["aria-expanded"]
      }
      onClick={(event) => {
        const held = hold.current?.consumeClick();
        if (blocked || runner.current?.pending || held) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        onClick?.(event);
        if (event.defaultPrevented) return;
        if (confirm) {
          actionEvent.current = actionSnapshot(event);
          setConfirmOpen(true);
          confirm.onOpenChange?.(true);
        } else if (
          !menu &&
          !native.href &&
          (!native.htmlType || native.htmlType === "button")
        ) {
          void latestExecute.current(event);
        }
      }}
      onPointerDown={(event) => {
        onPointerDown?.(event);
        if (
          !event.defaultPrevented &&
          !blocked &&
          event.button === 0 &&
          longPress &&
          longPress.enabled?.() !== false
        ) {
          event.currentTarget.setPointerCapture?.(event.pointerId);
          hold.current?.start();
        }
      }}
      onPointerMove={(event) => {
        onPointerMove?.(event);
        if (!longPress) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (
          event.clientX < rect.left ||
          event.clientX > rect.right ||
          event.clientY < rect.top ||
          event.clientY > rect.bottom
        )
          hold.current?.cancel();
      }}
      onPointerUp={(event) => {
        onPointerUp?.(event);
        hold.current?.release();
      }}
      onPointerCancel={(event) => {
        onPointerCancel?.(event);
        hold.current?.cancel();
      }}
      onLostPointerCapture={(event) => {
        onLostPointerCapture?.(event);
        hold.current?.release();
      }}
      onBlur={(event) => {
        onBlur?.(event);
        hold.current?.cancel();
      }}
      onKeyDown={(event) => {
        onKeyDown?.(event);
        if (event.key === "Escape") hold.current?.cancel();
        if (!longPress || event.defaultPrevented || blocked) return;
        if (event.key === " " || event.key === "Enter") {
          event.preventDefault();
          if (!event.repeat && longPress.enabled?.() !== false)
            hold.current?.start();
        }
      }}
      onKeyUp={(event) => {
        onKeyUp?.(event);
        if (
          longPress &&
          !event.defaultPrevented &&
          !blocked &&
          (event.key === " " || event.key === "Enter")
        ) {
          event.preventDefault();
          hold.current?.release();
          event.currentTarget.click();
        }
      }}
    >
      {layout === "content" && iconNode}
      {layout === "content" ? (
        actualChildren
      ) : (
        <span className="hw-btn-content">
          {placement === "start" && iconNode}
          <span className="hw-btn-copy">
            <span className="hw-btn-label">{label}</span>
            {description != null && (
              <span className="hw-btn-description">{description}</span>
            )}
          </span>
          {(suffix != null || badge != null || menu) && (
            <span className="hw-btn-trailing">
              {suffix}
              {badge != null && <span className="hw-btn-badge">{badge}</span>}
              {menu && suffix == null && <span aria-hidden="true">⌄</span>}
            </span>
          )}
          {placement === "end" && iconNode}
        </span>
      )}
      {showLoading && loadingPlacement === "overlay" && (
        <span className="hw-btn-loading-overlay" aria-hidden="true">
          {(typeof loading === "object" && loading.icon) ||
            config.button?.loadingIcon || <Spinner />}
        </span>
      )}
      {!reserveIcon && holdIndicator}
    </Button>
  );
  const waveDisabled =
    config.wave?.disabled || wave === "none" || !motion || blocked;
  // Passing an explicit undefined showEffect restores Ant's own implementation.
  if (menu) {
    const menuProps: BtnMenu = menu;
    button = (
      <Dropdown
        {...menuProps}
        trigger={menuProps.trigger ?? ["click"]}
        disabled={!!blocked}
        open={blocked ? false : (menuProps.open ?? menuOpen)}
        onOpenChange={(open, info) => {
          setMenuOpen(open);
          menuProps.onOpenChange?.(open, info);
        }}
      >
        {button}
      </Dropdown>
    );
  }
  if (confirm) {
    button = (
      <Popconfirm
        {...confirm}
        trigger={[]}
        open={confirmOpen && !disabled}
        onOpenChange={(open) => {
          if (!runner.current?.pending) {
            setConfirmOpen(open);
            confirm.onOpenChange?.(open);
          }
        }}
        okButtonProps={{
          ...confirm.okButtonProps,
          loading: pending,
          disabled: pending || confirm.okButtonProps?.disabled,
        }}
        cancelButtonProps={{
          ...confirm.cancelButtonProps,
          disabled: pending || confirm.cancelButtonProps?.disabled,
        }}
        onConfirm={() => {
          const event = actionEvent.current;
          if (event) {
            // Own the open state. Ant's automatic close is ignored while pending.
            void latestExecute.current(event, true).then((success) => {
              if (success) {
                setConfirmOpen(false);
                confirm.onOpenChange?.(false);
              }
            });
          }
        }}
        onCancel={() => {
          if (!runner.current?.pending) {
            setConfirmOpen(false);
            confirm.onCancel?.();
          }
        }}
      >
        {button}
      </Popconfirm>
    );
  }
  // The outer span also gives disabled controls a real tooltip trigger.
  const tooltipProps = tooltipConfig(tooltip);
  const host =
    file || tooltip ? (
      <span
        className="hw-btn-host"
        style={{
          width: native.block ? "100%" : width,
          ...(native.block && { display: "flex" }),
        }}
        hidden={native.hidden}
        inert={native.inert}
      >
        {button}
        {file && (
          <input
            hidden
            type="file"
            ref={input}
            accept={file.accept}
            multiple={file.multiple}
            {...(file.directory && { webkitdirectory: "" })}
            onChange={(event) => {
              const selection = picker.current;
              picker.current = null;
              if (!selection) return;
              const files = Array.from(event.currentTarget.files ?? []);
              event.currentTarget.value = "";
              if (!files.length) return selection.resolve(false);
              try {
                Promise.resolve(selection.onFiles(files, selection.event)).then(
                  selection.resolve,
                  selection.reject,
                );
              } catch (error) {
                selection.reject(error);
              }
            }}
          />
        )}
      </span>
    ) : (
      button
    );
  return (
    <ConfigProvider
      wave={{
        ...config.wave,
        disabled: waveDisabled,
        ...(wave === "ant" && { showEffect: undefined }),
        ...(wave === "inset" && {
          showEffect: (target, info) => {
            insetCleanup.current?.();
            playInsetWave(target, info.event);
            const holder = target.querySelector(":scope > .site-inset-wave");
            const animations =
              holder
                ?.querySelector(".site-inset-wave-dot")
                ?.getAnimations?.() ?? [];
            insetCleanup.current = () => {
              for (const animation of animations) animation.cancel();
              holder?.remove();
              insetCleanup.current = undefined;
            };
          },
        }),
      }}
    >
      {tooltip ? (
        <Tooltip
          {...tooltipProps}
          open={native.inert || native.hidden ? false : tooltipProps.open}
        >
          {host}
        </Tooltip>
      ) : (
        host
      )}
    </ConfigProvider>
  );
}

function Icon(
  props: BtnProps & ({ "aria-label": string } | { "aria-labelledby": string }),
) {
  return <BtnRoot {...props} />;
}
function Toggle(props: BtnProps) {
  return <BtnRoot defaultPressed={false} {...props} />;
}
function Menu(props: Extract<BtnProps, { menu: BtnMenu }>) {
  return <BtnRoot {...props} />;
}
function Upload(props: Extract<BtnProps, { file: object }>) {
  return <BtnRoot {...props} />;
}

const Btn = Object.assign(BtnRoot, {
  Icon,
  Toggle,
  Menu,
  Upload,
  Group: BtnGroup,
  Split: BtnSplit,
});
export default Btn;
