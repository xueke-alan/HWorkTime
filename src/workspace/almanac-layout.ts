/** Prefer equal columns, then the smallest change that fits both lists. */
export function chooseAlmanacShare(
  measure: (share: number) => number,
  height: number,
) {
  let best = 0.5;
  let needed = measure(best);
  if (needed <= height + 1) return best;
  for (const share of [
    0.55, 0.45, 0.6, 0.4, 0.65, 0.35, 0.7, 0.3, 0.75, 0.25,
  ]) {
    const candidate = measure(share);
    if (candidate < needed) {
      best = share;
      needed = candidate;
    }
    if (candidate <= height + 1) return share;
  }
  return best;
}

/** Measure actual wrapping only on mount, resize and font readiness. */
export function mountAlmanacLayout(grid: HTMLElement) {
  const lists = Array.from(
    grid.querySelectorAll<HTMLElement>(".almanac-activities"),
  );
  const divider = grid.querySelector<HTMLElement>(".almanac-divider");
  let disposed = false;
  function setShare(share: number) {
    grid.style.gridTemplateColumns = `minmax(0, ${share}fr) minmax(0, ${1 - share}fr)`;
  }
  function update() {
    if (
      disposed ||
      !grid.isConnected ||
      !grid.clientWidth ||
      !grid.clientHeight
    )
      return;
    const height = grid.clientHeight;
    const share = chooseAlmanacShare((value) => {
      setShare(value);
      return Math.max(
        ...lists.map((list) => {
          const style = getComputedStyle(list.parentElement!);
          return (
            list.getBoundingClientRect().height +
            parseFloat(style.paddingTop) +
            parseFloat(style.paddingBottom)
          );
        }),
      );
    }, height);
    setShare(share);
    if (divider && lists[1])
      divider.style.left = `${lists[1].parentElement!.offsetLeft}px`;
  }
  const observer = new ResizeObserver(update);
  observer.observe(grid);
  update();
  void grid.ownerDocument.fonts.ready.then(update);
  return () => {
    disposed = true;
    observer.disconnect();
  };
}
