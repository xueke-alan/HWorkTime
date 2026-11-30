import { useLayoutEffect, type RefObject } from "react";
import {
  setTimeValue,
  setTimeRangeSelection,
  type TimeInputHandle,
  type TimeInputProps,
} from "./TimeInput";
import { deleteTimeDraft, editTimeDraft } from "./time-input-model";

/** Keep the existing native fields, validation and form IDs, but share selection. */
export function bindTimeRange(
  group: HTMLElement,
  first: HTMLInputElement,
  second: HTMLInputElement,
) {
  const fields = [first, second];
  const abort = new AbortController();
  let selection: { anchor: number; focus: number; signature: string } | null =
    null;
  let editing = false;
  let drag: {
    anchor: number;
    x: number;
    field: number;
    active: boolean;
  } | null = null;
  let suppressClick = false;
  const signature = () => JSON.stringify(fields.map((field) => field.value));
  const enabled = () =>
    fields.every((field) => !field.disabled && !field.readOnly);
  const offset = (index: number) => (index ? first.value.length : 0);
  const total = () => first.value.length + second.value.length;
  const clamp = (value: number, length: number) =>
    Math.max(0, Math.min(length, value));
  const clear = () => {
    selection = null;
    fields.forEach((field) => setTimeRangeSelection(field, null));
  };
  function fresh() {
    if (selection?.signature !== signature()) clear();
    return selection;
  }
  function choose(anchor: number, focus: number, preferred?: number) {
    anchor = clamp(anchor, total());
    focus = clamp(focus, total());
    const index = preferred ?? (focus < first.value.length ? 0 : 1);
    fields[index].focus();
    const lo = Math.min(anchor, focus),
      hi = Math.max(anchor, focus);
    selection = { anchor, focus, signature: signature() };
    fields.forEach((field, i) => {
      const start = clamp(lo - offset(i), field.value.length);
      const end = clamp(hi - offset(i), field.value.length);
      field.setSelectionRange(
        start,
        end,
        focus < anchor ? "backward" : "forward",
      );
      setTimeRangeSelection(field, start < end ? [start, end] : null);
    });
  }
  function localSelection(index: number) {
    const field = fields[index],
      start = field.selectionStart ?? 0,
      end = field.selectionEnd ?? start;
    return field.selectionDirection === "backward"
      ? { anchor: offset(index) + end, focus: offset(index) + start }
      : { anchor: offset(index) + start, focus: offset(index) + end };
  }
  function apply(values: string[], index: number, start: number, end = start) {
    editing = true;
    clear();
    const changed = fields.map((field, i) => field.value !== values[i]);
    // Update both values before notifying either controller. Suppress the
    // start field's auto-advance until the coordinated edit is complete.
    fields.forEach((field, i) => {
      if (changed[i]) setTimeValue(field, values[i]);
      field.setSelectionRange(0, 0);
    });
    fields.forEach((field, i) => {
      if (changed[i])
        field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    fields[index].focus();
    fields[index].setSelectionRange(start, end);
    fields[index].dispatchEvent(new Event("select"));
    editing = false;
  }
  function replaceSelected(data: string | null, backwards: boolean) {
    if (!selection || selection.anchor === selection.focus) return false;
    const lo = Math.min(selection.anchor, selection.focus),
      hi = Math.max(selection.anchor, selection.focus);
    const index = lo < first.value.length ? 0 : 1;
    const values = fields.map((field, i) => {
      const start = clamp(lo - offset(i), field.value.length),
        end = clamp(hi - offset(i), field.value.length);
      return start < end
        ? deleteTimeDraft(field.value, start, end, backwards).text
        : field.value;
    });
    let start = clamp(lo - offset(index), values[index].length),
      end = start;
    if (data !== null) {
      const edit = editTimeDraft(values[index], start, start, data);
      if (!edit) return true;
      values[index] = edit.text;
      start = edit.start;
      end = edit.end;
    }
    apply(values, index, start, end);
    return true;
  }
  function onKey(event: KeyboardEvent) {
    const index = fields.indexOf(event.target as HTMLInputElement);
    if (index < 0 || !enabled() || event.isComposing || event.altKey) return;
    fresh();
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "a") {
      event.preventDefault();
      choose(0, total(), index);
      return;
    }
    if (
      !event.ctrlKey &&
      !event.metaKey &&
      ["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)
    ) {
      event.preventDefault();
      const current = selection ?? localSelection(index);
      let target: number;
      if (event.key === "Home") target = 0;
      else if (event.key === "End") target = total();
      else if (!event.shiftKey && current.anchor !== current.focus)
        target =
          event.key === "ArrowLeft"
            ? Math.min(current.anchor, current.focus)
            : Math.max(current.anchor, current.focus);
      else target = current.focus + (event.key === "ArrowLeft" ? -1 : 1);
      choose(event.shiftKey ? current.anchor : target, target);
    } else if (event.key === "Escape") clear();
  }
  function onBeforeInput(event: InputEvent) {
    const index = fields.indexOf(event.target as HTMLInputElement);
    if (index < 0 || !enabled() || event.isComposing || !event.cancelable)
      return;
    fresh();
    const backwards = event.inputType === "deleteContentBackward";
    const deleting = [
      "deleteContentBackward",
      "deleteContentForward",
      "deleteByCut",
    ].includes(event.inputType);
    if (deleting || (event.inputType === "insertText" && event.data)) {
      if (selection && selection.anchor !== selection.focus) {
        event.preventDefault();
        replaceSelected(deleting ? null : event.data, backwards);
        return;
      }
      const field = fields[index],
        start = field.selectionStart ?? 0,
        end = field.selectionEnd ?? start;
      const crossing =
        deleting &&
        start === end &&
        ((backwards && index === 1 && start === 0 && first.value.length > 0) ||
          (event.inputType === "deleteContentForward" &&
            index === 0 &&
            end === first.value.length &&
            second.value.length > 0));
      if (crossing) {
        event.preventDefault();
        const other = 1 - index,
          position = backwards ? fields[other].value.length : 0;
        const edit = deleteTimeDraft(
          fields[other].value,
          position,
          position,
          backwards,
        );
        const values = fields.map((item) => item.value);
        values[other] = edit.text;
        apply(values, other, edit.start, edit.end);
        return;
      }
    }
    clear();
  }
  function onClipboard(event: ClipboardEvent) {
    if (!enabled() || !fresh() || selection!.anchor === selection!.focus)
      return;
    const lo = Math.min(selection!.anchor, selection!.focus),
      hi = Math.max(selection!.anchor, selection!.focus);
    event.preventDefault();
    event.clipboardData?.setData(
      "text/plain",
      fields
        .map((field, i) =>
          field.value.slice(
            clamp(lo - offset(i), field.value.length),
            clamp(hi - offset(i), field.value.length),
          ),
        )
        .filter(Boolean)
        .join(" – "),
    );
    if (event.type === "cut") replaceSelected(null, false);
  }
  function positionAt(index: number, x: number) {
    const input = fields[index];
    const root = input.closest(".time-input")!;
    const parts = Array.from(
      root.querySelectorAll<HTMLElement>(
        "[data-time-hour], [data-time-separator], [data-time-minute]",
      ),
    );
    const positions: { x: number; offset: number }[] = [];
    let count = 0;
    for (const part of parts) {
      const rect = part.getBoundingClientRect(),
        length = part.textContent?.length || 0;
      for (let i = 0; i <= length; i++)
        positions.push({
          x: rect.left + rect.width * (length ? i / length : 0),
          offset: count + i,
        });
      count += length;
    }
    const nearest = positions.reduce(
      (best, item) =>
        Math.abs(item.x - x) < Math.abs(best.x - x) ? item : best,
      positions[0] || { x, offset: 0 },
    );
    return offset(index) + nearest.offset;
  }
  function onPointerDown(event: PointerEvent) {
    if (event.button !== 0) return;
    suppressClick = false;
    clear();
    const index = fields.indexOf(event.target as HTMLInputElement);
    drag =
      index >= 0 && enabled() && event.button === 0
        ? {
            anchor: positionAt(index, event.clientX),
            x: event.clientX,
            field: index,
            active: false,
          }
        : null;
  }
  function onPointerMove(event: PointerEvent) {
    if (!drag || !enabled()) return;
    const a = first.getBoundingClientRect(),
      b = second.getBoundingClientRect();
    const index = event.clientX < (a.right + b.left) / 2 ? 0 : 1;
    if (!drag.active && index === drag.field) return;
    if (Math.abs(event.clientX - drag.x) < 3) return;
    drag.active = true;
    event.preventDefault();
    choose(drag.anchor, positionAt(index, event.clientX), index);
  }
  const listen = (
    target: EventTarget,
    type: string,
    handler: EventListener,
    capture = false,
  ) =>
    target.addEventListener(type, handler, { signal: abort.signal, capture });
  listen(group, "keydown", onKey as EventListener, true);
  listen(group, "beforeinput", onBeforeInput as EventListener, true);
  listen(group, "copy", onClipboard as EventListener, true);
  listen(group, "cut", onClipboard as EventListener, true);
  listen(
    group,
    "input",
    (() => {
      if (!editing) clear();
    }) as EventListener,
    true,
  );
  listen(
    group,
    "click",
    ((event) => {
      if (suppressClick) {
        event.preventDefault();
        event.stopPropagation();
        suppressClick = false;
      }
    }) as EventListener,
    true,
  );
  listen(group, "focusout", ((event: FocusEvent) => {
    if (!fields.includes(event.relatedTarget as HTMLInputElement)) clear();
  }) as EventListener);
  listen(
    group.ownerDocument,
    "pointerdown",
    onPointerDown as EventListener,
    true,
  );
  listen(
    group.ownerDocument,
    "pointermove",
    onPointerMove as EventListener,
    true,
  );
  listen(
    group.ownerDocument,
    "pointerup",
    (() => {
      suppressClick = !!drag?.active;
      drag = null;
    }) as EventListener,
    true,
  );
  return () => {
    clear();
    abort.abort();
  };
}

export function useTimeRange(
  first: RefObject<TimeInputHandle | null>,
  second: RefObject<TimeInputHandle | null>,
) {
  useLayoutEffect(() => {
    const start = first.current?.getInput(),
      end = second.current?.getInput();
    const group = start?.closest<HTMLElement>(".day-time-range");
    if (group && start && end) return bindTimeRange(group, start, end);
  }, [first, second]);

  const advanceToEnd: NonNullable<TimeInputProps["onChange"]> = (
    text,
    meta,
  ) => {
    const input = first.current?.getInput();
    const end = second.current;
    const next = end?.getInput();
    if (
      meta.status === "valid" &&
      input &&
      input.ownerDocument.activeElement === input &&
      input.selectionStart === text.length &&
      input.selectionEnd === text.length &&
      next &&
      !next.disabled &&
      !next.readOnly
    )
      end?.selectHour();
  };
  return advanceToEnd;
}
