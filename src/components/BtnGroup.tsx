import ConfigProvider, {
  ConfigContext,
  type ConfigConsumerProps,
} from "antd/es/config-provider";
import Compact from "antd/es/space/Compact";
import theme from "antd/es/theme";
import {
  useContext,
  Children,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type HTMLAttributes,
  type ReactNode,
  type Ref,
} from "react";
import Btn from "./Btn";
import { BtnContext } from "./BtnContext";
import { splitGeometry } from "./btn-behavior";
import type { BtnDefaults, BtnProps } from "./btn-types";

export interface BtnGroupProps
  extends Omit<HTMLAttributes<HTMLDivElement>, "color">, BtnDefaults {
  children: ReactNode;
  compact?: boolean;
  orientation?: "horizontal" | "vertical";
  equal?: boolean;
  block?: boolean;
  ref?: Ref<HTMLDivElement>;
}
export interface BtnSplitProps
  extends
    Omit<HTMLAttributes<HTMLDivElement>, "color" | "children">,
    BtnDefaults {
  main: BtnProps;
  left?: BtnProps;
  right?: BtnProps;
  leftVisible?: boolean;
  rightVisible?: boolean;
  leftWidth?: CSSProperties["width"];
  rightWidth?: CSSProperties["width"];
  block?: boolean;
  motion?: boolean;
  ref?: Ref<HTMLDivElement>;
}
function groupRadius(
  size: BtnDefaults["size"],
  fallback: number,
  config: ConfigConsumerProps,
) {
  const tokens = config.theme?.components?.Button;
  return `${(size === "small" ? tokens?.borderRadiusSM : size === "large" ? tokens?.borderRadiusLG : tokens?.borderRadius) ?? tokens?.borderRadius ?? fallback}px`;
}
function length(value: CSSProperties["borderRadius"]) {
  return typeof value === "number" ? `${value}px` : value;
}

export function BtnGroup({
  children,
  compact = true,
  orientation = "horizontal",
  equal = false,
  block = false,
  size,
  color,
  disabled,
  variant,
  bold,
  radius,
  width,
  height,
  iconSize,
  gap,
  align,
  layout,
  wrap,
  suffix,
  description,
  badge,
  wave,
  press,
  className,
  style,
  ref,
  ...native
}: BtnGroupProps) {
  const parent = useContext(BtnContext);
  const config = useContext(ConfigContext);
  const { token } = theme.useToken();
  const { componentSize } = ConfigProvider.useConfig();
  const local = {
    size,
    color,
    disabled,
    variant,
    bold,
    radius,
    height,
    iconSize,
    align,
    layout,
    wrap,
    suffix,
    description,
    badge,
    wave,
    press,
  };
  const defaults = {
    ...parent,
    ...Object.fromEntries(
      Object.entries(local).filter(([, v]) => v !== undefined),
    ),
  };
  const slots = Children.map(children, (child) =>
    child == null || typeof child === "boolean" ? null : (
      <span className="hw-btn-group-slot">{child}</span>
    ),
  );
  const content = compact ? (
    <Compact size={size} orientation={orientation} block={block}>
      {slots}
    </Compact>
  ) : (
    slots
  );
  return (
    <BtnContext.Provider value={defaults}>
      <div
        {...native}
        dir={native.dir ?? config.direction}
        ref={ref}
        role={native.role ?? "group"}
        className={["hw-btn-group", className].filter(Boolean).join(" ")}
        data-btn-compact={compact}
        data-btn-equal={equal}
        data-btn-orientation={orientation}
        style={
          {
            "--btn-group-radius":
              length(defaults.radius) ??
              groupRadius(
                defaults.size ?? componentSize,
                token.borderRadius,
                config,
              ),
            "--btn-group-gap":
              typeof gap === "number" ? `${gap}px` : (gap ?? "8px"),
            width: block ? "100%" : width,
            ...style,
          } as CSSProperties
        }
      >
        {content}
      </div>
    </BtnContext.Provider>
  );
}

export function BtnSplit({
  main,
  left,
  right,
  leftVisible = true,
  rightVisible = true,
  leftWidth,
  rightWidth,
  block = false,
  motion = true,
  size,
  color,
  disabled,
  variant,
  bold,
  radius,
  width,
  height,
  iconSize,
  gap,
  align,
  layout,
  wrap,
  suffix,
  description,
  badge,
  wave,
  press,
  className,
  style,
  ref,
  ...native
}: BtnSplitProps) {
  const parent = useContext(BtnContext);
  const config = useContext(ConfigContext);
  const { componentSize } = ConfigProvider.useConfig();
  const { token } = theme.useToken();
  const group = useRef<HTMLDivElement>(null);
  const mainHost = useRef<HTMLDivElement>(null);
  const leftHost = useRef<HTMLDivElement>(null);
  const rightHost = useRef<HTMLDivElement>(null);
  const focusedSide = useRef<"left" | "right" | null>(null);
  const visibility = useRef({
    left: !!left && leftVisible,
    right: !!right && rightVisible,
  });
  visibility.current = {
    left: !!left && leftVisible,
    right: !!right && rightVisible,
  };
  const [widths, setWidths] = useState<[number, number] | null>(null);
  const local = {
    size,
    color,
    disabled,
    variant,
    bold,
    radius,
    height,
    iconSize,
    gap,
    align,
    layout,
    wrap,
    suffix,
    description,
    badge,
    wave,
    press,
  };
  const defaults = {
    ...parent,
    ...Object.fromEntries(
      Object.entries(local).filter(([, v]) => v !== undefined),
    ),
  };
  const actualSize = main.size ?? defaults.size ?? componentSize;
  const controlHeight =
    main.height ??
    defaults.height ??
    (actualSize === "small"
      ? token.controlHeightSM
      : actualSize === "large"
        ? token.controlHeightLG
        : token.controlHeight);
  const sideSize =
    typeof controlHeight === "number" ? `${controlHeight}px` : controlHeight;
  useLayoutEffect(() => {
    const measure = () => {
      // A hidden ancestor removes the layout box but keeps the side widths.
      if (!group.current?.getClientRects().length) return;
      const next: [number, number] = [
        leftHost.current?.getBoundingClientRect().width ?? 0,
        rightHost.current?.getBoundingClientRect().width ?? 0,
      ];
      setWidths((before) =>
        before?.[0] === next[0] && before[1] === next[1] ? before : next,
      );
    };
    measure();
    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(measure)
        : undefined;
    for (const node of [leftHost.current, rightHost.current])
      if (node) observer?.observe(node);
    return () => observer?.disconnect();
  }, [!!left, !!right, leftWidth, rightWidth, sideSize]);
  const measured = widths !== null;
  useLayoutEffect(() => {
    // Enable transitions after the first visible widths have rendered.
    if (!measured) return;
    const frame = requestAnimationFrame(() =>
      group.current?.setAttribute("data-btn-ready", "true"),
    );
    return () => cancelAnimationFrame(frame);
  }, [measured]);
  useLayoutEffect(() => {
    for (const [side, host, visible] of [
      ["left", leftHost.current, !!left && leftVisible],
      ["right", rightHost.current, !!right && rightVisible],
    ] as const) {
      // Setting inert may already have blurred the old element during commit.
      if (
        !visible &&
        (focusedSide.current === side || host?.contains(document.activeElement))
      ) {
        const target = mainHost.current?.querySelector<HTMLElement>(
          "button:not(:disabled), a[href]:not([aria-disabled='true'])",
        );
        if (target) target.focus();
        else group.current?.focus();
        focusedSide.current = null;
      }
    }
  }, [leftVisible, rightVisible, !!left, !!right]);
  const leftSpace = left && leftVisible ? (widths?.[0] ?? 0) : 0;
  const rightSpace = right && rightVisible ? (widths?.[1] ?? 0) : 0;
  const geometry = splitGeometry(
    leftSpace,
    rightSpace,
    config.direction === "rtl",
  );
  return (
    <BtnContext.Provider value={defaults}>
      <div
        {...native}
        dir={native.dir ?? config.direction}
        ref={(node) => {
          group.current = node;
          if (typeof ref === "function") return ref(node);
          if (ref) ref.current = node;
        }}
        role={native.role ?? "group"}
        tabIndex={native.tabIndex ?? -1}
        className={["hw-btn-split", className].filter(Boolean).join(" ")}
        data-btn-motion={motion && token.motion !== false}
        style={
          {
            width: block ? "100%" : width,
            "--btn-group-radius":
              length(defaults.radius) ??
              groupRadius(actualSize, token.borderRadius, config),
            "--btn-side-size": sideSize,
            "--btn-available": geometry.available,
            "--btn-offset": geometry.offset,
            "--btn-sides": `${leftSpace + rightSpace}px`,
            ...style,
          } as CSSProperties
        }
      >
        <div className="hw-btn-split-main" ref={mainHost}>
          <Btn {...main} block />
        </div>
        {left && (
          <div
            ref={leftHost}
            className="hw-btn-split-side"
            data-btn-side="left"
            data-btn-visible={leftVisible}
            onFocusCapture={() => {
              focusedSide.current = "left";
            }}
            onBlurCapture={(event) => {
              if (
                visibility.current.left &&
                !event.currentTarget.contains(event.relatedTarget)
              )
                focusedSide.current = null;
            }}
            inert={!leftVisible || !!left.inert}
            aria-hidden={!leftVisible || undefined}
            style={{ width: leftWidth ?? sideSize }}
          >
            <Btn {...left} inert={!leftVisible || !!left.inert} block />
          </div>
        )}
        {right && (
          <div
            ref={rightHost}
            className="hw-btn-split-side"
            data-btn-side="right"
            data-btn-visible={rightVisible}
            onFocusCapture={() => {
              focusedSide.current = "right";
            }}
            onBlurCapture={(event) => {
              if (
                visibility.current.right &&
                !event.currentTarget.contains(event.relatedTarget)
              )
                focusedSide.current = null;
            }}
            inert={!rightVisible || !!right.inert}
            aria-hidden={!rightVisible || undefined}
            style={{ width: rightWidth ?? sideSize }}
          >
            <Btn {...right} inert={!rightVisible || !!right.inert} block />
          </div>
        )}
      </div>
    </BtnContext.Provider>
  );
}
