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
      getHost: () => host.current,
      paint: setPending,
      onError: (error) => console.error(error),
    });
    selection.current = queue;
    return () => {
      queue.dispose();
      if (selection.current === queue) selection.current = null;
    };
  }, []);
  const ref = useCallback(
    (node: HTMLDivElement | null) => {
      host.current = node;
      if (controlRef) controlRef.current = node;
    },
    [controlRef],
  );
  const classes = [
    "toolbar-segmented",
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
        if (
          option === undefined ||
          disabled ||
          (typeof option === "object" && option.disabled)
        )
          return;
        // Include clicks on the checked radio. The native label must not
        // rewrite selection while the shared queue is completing a motion.
        event.preventDefault();
        item
          ?.querySelector<HTMLInputElement>('input[type="radio"]')
          ?.focus({ preventScroll: true });
        selection.current?.request(
          typeof option === "object" ? option.value : option,
        );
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
