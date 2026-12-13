import Segmented, { type SegmentedProps } from "antd/es/segmented";
import ConfigProvider from "antd/es/config-provider";
import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { createSegmentedSelection } from "./selection-queue";
import "../styles/toolbar-segmented.css";

type ToolbarProps<T extends string | number> = Pick<
  SegmentedProps<T>,
  | "options"
  | "disabled"
  | "name"
  | "id"
  | "aria-label"
  | "aria-controls"
  | "aria-labelledby"
> & {
  controlRef?: RefObject<HTMLDivElement | null>;
  className?: string;
  compactOnNarrow?: boolean;
  instantSelection?: boolean;
  interruptible?: boolean;
  selectBoundaryOnHomeEnd?: boolean;
  size?: "small" | "middle";
  "data-hint-text"?: string;
  value: T;
  /** Optional synchronous snapshot for controllers that publish React updates later. */
  getValue?: () => T;
  /** Return the business/page transition so queued clicks wait for both motions. */
  onChange?: (value: T) => void | Promise<unknown>;
};

export default function ToolbarSegmented<T extends string | number>({
  controlRef,
  value,
  options,
  onChange,
  getValue,
  disabled,
  className = "",
  compactOnNarrow = false,
  instantSelection = false,
  interruptible = false,
  selectBoundaryOnHomeEnd = false,
  size = "middle",
  ...props
}: ToolbarProps<T>) {
  const host = useRef<HTMLDivElement | null>(null);
  const latest = useRef({ value, getValue, options, onChange, disabled });
  const selection = useRef<ReturnType<
    typeof createSegmentedSelection<T>
  > | null>(null);
  const [pending, setPending] = useState<{ value: T } | null>(null);
  useLayoutEffect(() => {
    latest.current = { value, getValue, options, onChange, disabled };
  });
  useLayoutEffect(() => {
    const queue = createSegmentedSelection<T>({
      read: () => latest.current,
      interruptible,
      getHost: () => host.current,
      paint: setPending,
      onError: (error) => console.error(error),
    });
    selection.current = queue;
    return () => {
      queue.dispose();
      if (selection.current === queue) selection.current = null;
    };
  }, [interruptible]);
  const ref = useCallback(
    (node: HTMLDivElement | null) => {
      host.current = node;
      if (controlRef) controlRef.current = node;
    },
    [controlRef],
  );
  const classes = [
    "toolbar-segmented",
    interruptible && "toolbar-segmented--interruptible",
    size === "small" && "toolbar-segmented--small",
    compactOnNarrow && "toolbar-segmented--compact-on-narrow",
    className,
  ];
  const selected =
    pending &&
    options.some((option) =>
      typeof option === "object"
        ? option.value === pending.value
        : option === pending.value,
    )
      ? pending.value
      : (getValue?.() ?? value);
  const isEnabled = (option: ToolbarProps<T>["options"][number] | undefined) =>
    option !== undefined &&
    !disabled &&
    !(typeof option === "object" && option.disabled);
  const requestOption = (
    option: ToolbarProps<T>["options"][number],
    item: Element | null,
  ) => {
    item
      ?.querySelector<HTMLInputElement>('input[type="radio"]')
      ?.focus({ preventScroll: true });
    selection.current?.request(
      typeof option === "object" ? option.value : option,
    );
  };
  const control = (
    <Segmented<T>
      {...props}
      ref={ref}
      value={selected}
      options={options}
      disabled={disabled}
      onClickCapture={(event) => {
        if (!(event.target instanceof Element)) return;
        const item = event.target.closest(".ant-segmented-item");
        const index = Array.from(
          event.currentTarget.querySelectorAll(".ant-segmented-item"),
        ).indexOf(item!);
        const option = options[index];
        if (option === undefined || !isEnabled(option)) return;
        // Include clicks on the checked radio. The native label must not
        // rewrite selection while the shared queue is completing a motion.
        event.preventDefault();
        requestOption(option, item);
      }}
      onKeyDownCapture={(event) => {
        if (
          !selectBoundaryOnHomeEnd ||
          (event.key !== "Home" && event.key !== "End")
        )
          return;
        const enabledIndices = options.flatMap((option, index) =>
          isEnabled(option) ? [index] : [],
        );
        const index =
          event.key === "Home" ? enabledIndices[0] : enabledIndices.at(-1);
        if (index === undefined) return;
        event.preventDefault();
        const item = event.currentTarget.querySelectorAll(
          ".ant-segmented-item",
        )[index];
        requestOption(options[index], item);
      }}
      onChange={(next) => selection.current?.request(next)}
      size={size}
      className={classes.filter(Boolean).join(" ")}
    />
  );
  return instantSelection ? (
    <ConfigProvider theme={{ token: { motion: false } }}>
      {control}
    </ConfigProvider>
  ) : (
    control
  );
}
