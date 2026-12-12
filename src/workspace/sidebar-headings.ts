const coordinators = new WeakMap<
  HTMLElement,
  ReturnType<typeof createCoordinator>
>();
const syncEvent = "worktime:sync-sidebar-headings";

function createCoordinator(host: HTMLElement) {
  const view = host.ownerDocument.defaultView!;
  const headings = new Map<HTMLElement, HTMLElement>();
  const observed = new Set<HTMLElement>();
  const observer = new view.MutationObserver(sync);

  function watch(marker: HTMLElement) {
    for (let node = marker.parentElement; node; node = node.parentElement) {
      if (observed.has(node)) break;
      observed.add(node);
      observer.observe(node, {
        attributes: true,
        attributeFilter: ["hidden", "class", "style"],
      });
    }
  }

  // Motion controllers need the right title synchronously, before the first
  // frame. Finish every visibility read before changing any portal's layout.
  function sync() {
    observer.takeRecords();
    applyVisibility(headings);
  }
  function applyVisibility(entries: Iterable<[HTMLElement, HTMLElement]>) {
    const cache = new Map<HTMLElement, boolean>();
    function hidden(node: HTMLElement | null): boolean {
      if (!node) return false;
      const known = cache.get(node);
      if (known !== undefined) return known;
      const result =
        node.hidden ||
        view.getComputedStyle(node).display === "none" ||
        hidden(node.parentElement);
      cache.set(node, result);
      return result;
    }
    const changes: [HTMLElement, boolean][] = [];
    for (const [marker, group] of entries) {
      const next = hidden(marker.parentElement);
      if (group.hidden !== next) changes.push([group, next]);
    }
    for (const [group, value] of changes) group.hidden = value;
  }
  host.addEventListener(syncEvent, sync);
  view.addEventListener("resize", sync);
  return (marker: HTMLElement, group: HTMLElement) => {
    headings.set(marker, group);
    watch(marker);
    applyVisibility([[marker, group]]);
    return () => {
      headings.delete(marker);
      const pending = observer.takeRecords().length;
      observer.disconnect();
      observed.clear();
      if (headings.size) {
        // MutationObserver cannot unobserve a single detached branch.
        for (const source of headings.keys()) watch(source);
        if (pending) sync();
      } else {
        host.removeEventListener(syncEvent, sync);
        view.removeEventListener("resize", sync);
        coordinators.delete(host);
      }
    };
  };
}

export function registerSidebarHeading(
  host: HTMLElement,
  marker: HTMLElement,
  group: HTMLElement,
) {
  let register = coordinators.get(host);
  if (!register) {
    register = createCoordinator(host);
    coordinators.set(host, register);
  }
  return register(marker, group);
}
