/** Draw the selection in the same inline boxes as the date/time glyphs.
 * Cross-field time ranges can also highlight an unfocused input explicitly. */
export function bindSegmentSelection(
  input: HTMLInputElement,
  parts: HTMLElement[],
  kind: "date" | "time",
  signal: AbortSignal,
  range?: () => [number, number] | null,
) {
  const doc = input.ownerDocument;
  const startProperty = `--${kind}-selection-start`;
  const endProperty = `--${kind}-selection-end`;
  const previous = parts.map(() => ({ start: -1, end: -1 }));
  function paint() {
    const override = range?.();
    const active = doc.activeElement === input && !input.disabled;
    const start = override?.[0] ?? (active ? (input.selectionStart ?? 0) : 0);
    const end = override?.[1] ?? (active ? (input.selectionEnd ?? start) : 0);
    let offset = 0;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const length = part.textContent?.length ?? 0;
      const from = Math.max(0, Math.min(length, start - offset));
      const to = Math.max(0, Math.min(length, end - offset));
      offset += length;
      const selected = to > from;
      if (part.dataset.selected !== String(selected))
        part.dataset.selected = String(selected);
      if (!selected) continue;
      const left = (from * 100) / length;
      const right = (to * 100) / length;
      const last = previous[i];
      if (last.start !== left) {
        part.style.setProperty(startProperty, `${left}%`);
        last.start = left;
      }
      if (last.end !== right) {
        part.style.setProperty(endProperty, `${right}%`);
        last.end = right;
      }
    }
  }

  const detach = () => doc.removeEventListener("selectionchange", paint);
  const attach = () => {
    doc.addEventListener("selectionchange", paint);
    paint();
  };
  input.addEventListener("focus", attach, { signal });
  input.addEventListener(
    "blur",
    () => {
      detach();
      paint();
    },
    { signal },
  );
  for (const name of ["select", "keyup", "pointerup"])
    input.addEventListener(name, paint, { signal });
  signal.addEventListener("abort", detach, { once: true });
  if (doc.activeElement === input) attach();
  return paint;
}
