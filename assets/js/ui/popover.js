"use strict";
/** Local popover adapter; unsupported selectors never escape feature detection. */
WorkTimeApp.ui.popover = (() => {
  let native = false;
  try {
    document.documentElement.matches(":popover-open");
    native =
      typeof HTMLElement.prototype.showPopover === "function" &&
      typeof HTMLElement.prototype.hidePopover === "function";
  } catch {
    // Older engines reject the pseudo-class even when matches itself exists.
  }
  const instances = new Set();
  const stack = [];
  // Keep arrows outside scrollable menus and attach them to animated hints.
  const pointers = new Map();
  let pointerFrame = 0;
  function clearPointer(element) {
    const entry = pointers.get(element);
    if (!entry) return;
    pointers.delete(element);
    if (!entry.attached) entry.arrow.remove();
    else {
      delete element.dataset.popArrowSide;
      element.style.removeProperty("--pop-arrow-offset");
    }
    if (!pointers.size) {
      pointerObserver.disconnect();
      if (pointerFrame) cancelAnimationFrame(pointerFrame);
      pointerFrame = 0;
    }
  }
  function point(element, anchor, onLost) {
    if (!element || !anchor) return;
    element.setAttribute("data-pop-surface", "");
    let entry = pointers.get(element);
    if (!entry) {
      const attached = element.matches(
        ".site-hint,.analysis-hover,.analysis-date-hint,.timetable-hint,.agenda-drag-hint",
      );
      let arrow = element;
      if (!attached) {
        arrow = document.createElement("div");
        arrow.className = "pop-arrow";
        arrow.setAttribute("aria-hidden", "true");
        const topLayer = typeof arrow.showPopover === "function";
        if (topLayer) arrow.setAttribute("popover", "manual");
        (element.closest("dialog[open]") || document.body).append(arrow);
        if (topLayer) arrow.showPopover();
      }
      entry = { arrow, anchor, attached };
      if (!pointers.size) {
        pointerObserver.observe(document.body, {
          subtree: true,
          childList: true,
          attributes: true,
          attributeFilter: ["hidden", "open", "style", "class"],
        });
      }
      pointers.set(element, entry);
    }
    entry.anchor = anchor;
    if (onLost) entry.onLost = onLost;
    updatePointers();
    return pointers.get(element)?.arrow;
  }
  function updatePointers() {
    for (const [element, entry] of pointers) {
      const { arrow, anchor, attached } = entry;
      const bounds = element.getBoundingClientRect();
      if (
        !element.isConnected ||
        !element.getClientRects().length ||
        getComputedStyle(element).visibility === "hidden" ||
        !bounds.width ||
        !bounds.height ||
        (anchor instanceof Element &&
          (!anchor.isConnected || !anchor.getClientRects().length))
      ) {
        clearPointer(element);
        entry.onLost?.();
        continue;
      }
      const origin =
        anchor instanceof Element ? anchor.getBoundingClientRect() : anchor;
      const x = (origin.left + origin.right) / 2;
      const y = (origin.top + origin.bottom) / 2;
      const side =
        y < bounds.top
          ? "top"
          : y > bounds.bottom
            ? "bottom"
            : x < bounds.left
              ? "left"
              : x > bounds.right
                ? "right"
                : y < bounds.top + bounds.height / 2
                  ? "top"
                  : "bottom";
      const clamp = (value, start, end) =>
        start > end ? (start + end) / 2 : Math.max(start, Math.min(value, end));
      const horizontal = side === "top" || side === "bottom";
      const left = horizontal
        ? clamp(x, bounds.left + 14, bounds.right - 14)
        : side === "left"
          ? bounds.left
          : bounds.right;
      const top = horizontal
        ? side === "top"
          ? bounds.top
          : bounds.bottom
        : clamp(y, bounds.top + 14, bounds.bottom - 14);
      if (attached) {
        const offset = horizontal
          ? left - bounds.left - element.clientLeft
          : top - bounds.top - element.clientTop;
        if (entry.offset !== offset) {
          element.style.setProperty("--pop-arrow-offset", offset + "px");
          entry.offset = offset;
        }
      } else {
        const style = getComputedStyle(element);
        const css = `left:${left - 7}px;top:${top - 7}px;--pop-fill:${style.backgroundColor};--pop-edge:${style.borderTopColor};z-index:${Math.max(20000, Number(style.zIndex) || 0) + 1};`;
        if (entry.css !== css) {
          arrow.style.cssText = css;
          entry.css = css;
        }
      }
      if (arrow.dataset.popArrowSide !== side)
        arrow.dataset.popArrowSide = side;
    }
  }
  function schedulePointers() {
    if (pointers.size && !pointerFrame)
      pointerFrame = requestAnimationFrame(() => {
        pointerFrame = 0;
        updatePointers();
      });
  }
  // A page without an open popover should not observe any DOM mutations.
  const pointerObserver = new MutationObserver((records) => {
    if (!pointers.size) return;
    if (records.some((record) => !record.target.closest?.(".pop-arrow")))
      schedulePointers();
  });
  window.addEventListener("resize", schedulePointers);
  document.addEventListener("worktime:themechange", schedulePointers);
  document.addEventListener("scroll", schedulePointers, {
    capture: true,
    passive: true,
  });
  document.addEventListener(
    "toggle",
    (event) => {
      const details = event.target;
      if (details instanceof HTMLDetailsElement && details.open) {
        const menu = details.querySelector(
          ":scope > :is(.music-menu-panel,.reader-menu,.analysis-date-hint)",
        );
        if (menu) point(menu, details.querySelector("summary"));
      }
      schedulePointers();
    },
    true,
  );
  function create(element, { trigger = () => null } = {}) {
    const scope = new AbortController();
    let opened = false,
      host = null,
      marker = null,
      parent = null,
      previousFocus = null,
      mountScope = null,
      enterFrame = 0;
    const effects = new Set();
    const forms = new Map();
    const attribute = element.getAttribute("popover");
    if (!native) {
      element.removeAttribute("popover");
      element.classList.add("popover-compat");
      element.hidden = true;
    }
    const isOpen = () => (native ? element.matches(":popover-open") : opened);
    function notify() {
      element.dispatchEvent(new Event("toggle"));
    }
    function hide({ restoreFocus = false } = {}) {
      if (enterFrame) cancelAnimationFrame(enterFrame);
      enterFrame = 0;
      for (const effect of effects) effect.cancel();
      effects.clear();
      clearPointer(element);
      if (!isOpen()) return;
      if (native) element.hidePopover();
      else {
        for (const child of [...stack].reverse())
          if (child.parent() === api) child.hide();
        mountScope?.abort();
        mountScope = null;
        opened = false;
        stack.splice(stack.indexOf(api), 1);
        element.hidden = true;
        if (marker?.parentNode) marker.replaceWith(element);
        host?.remove();
        host = marker = parent = null;
        for (const [control, value] of forms) {
          if (value === null) control.removeAttribute("form");
          else control.setAttribute("form", value);
        }
        forms.clear();
        notify();
      }
      if (
        restoreFocus &&
        previousFocus?.isConnected &&
        previousFocus.getClientRects().length
      )
        previousFocus.focus({ preventScroll: true });
    }
    function enter() {
      enterFrame = requestAnimationFrame(() => {
        enterFrame = 0;
        const anchor = trigger();
        if (!isOpen() || !anchor) return;
        const arrow = point(element, anchor, hide);
        const animate = WorkTimeApp.ui.animationCompat?.animate;
        if (!arrow || !animate || document.hidden) return;
        const startTime = document.timeline?.currentTime;
        for (const surface of new Set([element, arrow])) {
          const effect = animate(
            surface,
            [{ opacity: 0 }, { opacity: 1 }],
            {
              duration: 160,
              easing: "ease-out",
            },
            startTime,
          );
          effects.add(effect);
          void effect.finished.then(() => effects.delete(effect));
        }
      });
    }
    function show() {
      if (isOpen()) return;
      WorkTimeApp.ui.popover.dismissHint?.();
      previousFocus = trigger() || document.activeElement;
      if (native) {
        element.showPopover();
        enter();
        return;
      }
      parent = [...stack]
        .reverse()
        .find((item) => item.contains(previousFocus) || item.contains(element));
      const ancestors = new Set();
      for (let item = parent; item; item = item.parent()) ancestors.add(item);
      for (const item of [...stack].reverse())
        if (!ancestors.has(item)) item.hide();
      marker = document.createComment("popover location");
      element.before(marker);
      host = document.createElement("div");
      host.className = "popover-compat-host";
      // Preserve locally inherited theme tokens when escaping a clipped panel.
      const style = getComputedStyle(element);
      for (const name of style)
        if (name.startsWith("--"))
          host.style.setProperty(name, style.getPropertyValue(name));
      host.style.font = style.font;
      host.style.color = style.color;
      for (const control of element.querySelectorAll(
        "input,select,textarea,button",
      )) {
        if (control.form?.id) {
          forms.set(control, control.getAttribute("form"));
          control.setAttribute("form", control.form.id);
        }
      }
      const dialog = element.closest("dialog[open]");
      mountScope = new AbortController();
      dialog?.addEventListener("close", () => hide(), {
        signal: mountScope.signal,
      });
      (dialog || document.body).append(host);
      host.append(element);
      opened = true;
      element.hidden = false;
      stack.push(api);
      host.style.zIndex = String(10000 + stack.length);
      notify();
      enter();
    }
    const api = {
      trigger,
      show,
      hide,
      isOpen,
      parent: () => parent,
      contains: (node) => node instanceof Node && element.contains(node),
      destroy() {
        hide();
        scope.abort();
        instances.delete(api);
        if (!native) {
          element.classList.remove("popover-compat");
          element.hidden = false;
          if (attribute !== null) element.setAttribute("popover", attribute);
        }
      },
    };
    if (!native) {
      document.addEventListener(
        "pointerdown",
        (event) => {
          if (!opened) return;
          const target = event.target;
          let inside = -1;
          stack.forEach((item, index) => {
            if (
              item.contains(target) ||
              item.trigger() === target ||
              item.trigger()?.contains(target)
            )
              inside = index;
          });
          if (stack.indexOf(api) > inside) hide();
        },
        { capture: true, signal: scope.signal },
      );
      document.addEventListener(
        "keydown",
        (event) => {
          if (event.key !== "Escape" || stack[stack.length - 1] !== api) return;
          event.preventDefault();
          event.stopImmediatePropagation();
          hide({ restoreFocus: true });
        },
        { capture: true, signal: scope.signal },
      );
    }
    instances.add(api);
    return api;
  }
  return {
    create,
    point,
    clearPointer,
    anyOpen: () => [...instances].some((item) => item.isOpen()),
  };
})();

/** Hints for detailed or clipped content and explicitly marked actions. */
(() => {
  const hint = document.createElement("div");
  hint.id = "siteHint";
  hint.className = "site-hint";
  hint.setAttribute("role", "tooltip");
  hint.hidden = true;
  const native = typeof hint.showPopover === "function";
  if (native) hint.setAttribute("popover", "manual");
  document.body.append(hint);
  let target = null,
    text = "",
    description = null,
    openedByClick = false,
    timer = null,
    motion = null,
    wordMotion = null,
    scrollMotion = null,
    portrait = null,
    revision = 0;
  const anchorObserver = new MutationObserver(() => {
    if (!target?.isConnected || !target.getClientRects().length) close();
  });
  const detailObserver = new MutationObserver(() => {
    if (!target || !target.isConnected) return close();
    if (target.hidden) {
      // Loading can briefly become ready before the queued synthesis starts.
      const hiddenTarget = target;
      requestAnimationFrame(() => {
        if (target === hiddenTarget && hiddenTarget.hidden) close();
      });
      return;
    }
    const label = hintLabel(target);
    if (!label) return close();
    if (
      label === text &&
      !target.dataset.hintPetName &&
      !hint.classList.contains("site-pet-hint")
    )
      return;
    text = label;
    if (!hint.hidden) show(false);
  });
  function clearPortrait() {
    if (portrait?.objectURL) URL.revokeObjectURL(portrait.objectURL);
    portrait = null;
  }
  function hasSleepFrame(image, size) {
    if (image.naturalWidth < 4 * size || image.naturalHeight < 4 * size)
      return false;
    // The last cell is the sleeping pose. Some character sheets leave it empty.
    try {
      const sample = document.createElement("canvas");
      sample.width = sample.height = size;
      const context = sample.getContext("2d");
      if (!context) return false;
      context.drawImage(
        image,
        3 * size,
        3 * size,
        size,
        size,
        0,
        0,
        size,
        size,
      );
      const { data } = context.getImageData(0, 0, size, size);
      return data.some((value, index) => index % 4 === 3 && value > 0);
    } catch {
      return false;
    }
  }
  async function loadPortrait(frame, request) {
    try {
      const resource = await WorkTimeApp.games?.pocketPetMedia?.readPortrait(
        request.sprite,
      );
      if (!resource || portrait !== request) return;
      const image = document.createElement("img");
      image.alt = "";
      image.onload = () => {
        if (portrait !== request || !target?.isConnected || hint.hidden) return;
        const { naturalWidth, naturalHeight } = image;
        const { frameSize } = request;
        if (naturalWidth < frameSize || naturalHeight < frameSize) return;
        image.style.width = `${(100 * naturalWidth) / frameSize}%`;
        frame.classList.toggle(
          "has-second-frame",
          naturalWidth >= 2 * frameSize,
        );
        frame.classList.toggle(
          "has-sleep-frame",
          hasSleepFrame(image, frameSize),
        );
        frame.hidden = false;
      };
      if (typeof resource !== "string")
        request.objectURL = URL.createObjectURL(resource);
      image.src = request.objectURL || resource;
      frame.append(image);
    } catch {
      // The name and status remain available without the image.
    }
  }
  function showPetHint(name) {
    if (!hint.classList.contains("site-pet-hint")) {
      const header = document.createElement("div");
      header.className = "site-pet-hint-header";
      const identity = document.createElement("div");
      identity.className = "site-pet-hint-identity";
      const title = document.createElement("strong");
      const meta = document.createElement("div");
      meta.className = "site-pet-hint-meta";
      const growth = document.createElement("span");
      growth.className = "site-pet-hint-growth";
      const tile = document.createElement("span");
      tile.className = "site-pet-hint-portrait";
      const frame = document.createElement("span");
      frame.className = "site-pet-hint-frame";
      tile.append(frame);
      const action = document.createElement("button");
      action.type = "button";
      action.className = "site-pet-hint-open";
      action.innerHTML = WorkTimeApp.ui
        .createElements(document)
        .icon("arrow-up-right");
      action.onclick = () => {
        const anchor = target;
        close();
        anchor.focus({ preventScroll: true });
        WorkTimeApp.services.appBridge.dispatch("game-pocket-pet", "open");
      };
      meta.append(growth, action);
      identity.append(title, meta);
      header.append(identity, tile);
      const details = document.createElement("div");
      details.className = "site-pet-hint-details";
      hint.replaceChildren(header, details);
    }
    const [header, details] = hint.children;
    const [identity, tile] = header.children;
    const [title, meta] = identity.children;
    const [growth, action] = meta.children;
    const frame = tile.firstElementChild;
    title.textContent = name;
    title.title = name;
    const openLabel = target.dataset.hintPetOpenLabel || "";
    action.hidden = !openLabel;
    action.setAttribute("aria-label", openLabel);
    growth.textContent = target.dataset.hintPetGrowth || "";
    growth.hidden = !growth.textContent;
    frame.dataset.pose = target.dataset.hintPetPose || "awake";
    if (text.includes("\t")) {
      const stats = document.createElement("dl");
      for (const line of text.split("\n")) {
        const [label, value] = line.split("\t");
        const term = document.createElement("dt");
        const definition = document.createElement("dd");
        term.textContent = label;
        definition.textContent = value;
        stats.append(term, definition);
      }
      details.replaceChildren(stats);
    } else details.textContent = text;
    const sprite = target.dataset.hintPetSprite;
    const frameSize = Number(target.dataset.hintPetFrameSize);
    if (portrait?.sprite === sprite && portrait?.frameSize === frameSize)
      return;
    clearPortrait();
    frame.hidden = true;
    frame.replaceChildren();
    if (!sprite || ![16, 24, 32].includes(frameSize)) return;
    portrait = { sprite, frameSize, objectURL: null };
    void loadPortrait(frame, portrait);
  }
  function close() {
    revision++;
    anchorObserver.disconnect();
    detailObserver.disconnect();
    clearTimeout(timer);
    timer = null;
    motion?.cancel();
    motion = null;
    wordMotion?.cancel();
    wordMotion = null;
    scrollMotion?.cancel();
    scrollMotion = null;
    clearPortrait();
    if (hint.classList.contains("site-pet-hint")) {
      hint.replaceChildren();
      hint.classList.remove("site-pet-hint");
    }
    if (native && !hint.hidden) hint.hidePopover();
    hint.hidden = true;
    WorkTimeApp.ui.popover.clearPointer(hint);
    if (target) {
      if (openedByClick) target.setAttribute("aria-expanded", "false");
      else if (description === null) target.removeAttribute("aria-describedby");
      else target.setAttribute("aria-describedby", description);
    }
    if (openedByClick) {
      if (hint.parentElement !== document.body) document.body.append(hint);
      hint.classList.remove("site-hint-click");
      hint.setAttribute("role", "tooltip");
      hint.removeAttribute("aria-label");
      openedByClick = false;
    }
    target = null;
  }
  function show(animate = true) {
    timer = null;
    if (
      !target?.isConnected ||
      !target.getClientRects().length ||
      document.hidden
    )
      return close();
    const audioHint = target.matches(".site-audio-activity");
    const petName = target.dataset.hintPetName;
    let wordChanged = false;
    if (audioHint) {
      if (!hint.classList.contains("site-audio-hint")) {
        hint.replaceChildren(
          ...Array.from({ length: 3 }, () => document.createElement("span")),
        );
        hint.children[0].append(document.createElement("span"));
      }
      const lines = text.split("\n"),
        word = hint.children[0],
        changed = word.textContent !== lines[0];
      wordChanged = changed;
      if (changed) word.firstElementChild.textContent = lines[0] || "";
      for (const index of [1, 2])
        if (hint.children[index].textContent !== lines[index])
          hint.children[index].textContent = lines[index] || "";
      if (changed) {
        wordMotion?.cancel();
        wordMotion = null;
        if (!animate)
          wordMotion = WorkTimeApp.ui.animationCompat.animate(
            word,
            [
              { opacity: 0.8, transform: "translateY(1px)" },
              { opacity: 1, transform: "none" },
            ],
            { duration: 180, easing: "ease-out" },
          );
      }
    } else if (petName) showPetHint(petName);
    else {
      clearPortrait();
      hint.textContent = text;
    }
    hint.classList.toggle("site-audio-hint", audioHint);
    hint.classList.toggle("site-pet-hint", !!petName);
    if (!native || openedByClick) {
      const selector = openedByClick
        ? 'dialog[open],[aria-modal="true"]'
        : "dialog[open]";
      const host = target.closest(selector) || document.body;
      if (hint.parentElement !== host) host.append(hint);
    }
    hint.hidden = false;
    if (native) hint.showPopover();
    if (audioHint && (wordChanged || animate)) {
      scrollMotion?.cancel();
      scrollMotion = null;
      const row = hint.children[0],
        content = row.firstElementChild,
        overflow = content.scrollWidth - row.clientWidth;
      if (overflow > 1)
        scrollMotion = WorkTimeApp.ui.animationCompat.animate(
          content,
          [
            { transform: "translateX(0)", offset: 0 },
            { transform: "translateX(0)", offset: 0.15 },
            { transform: `translateX(${-overflow}px)`, offset: 0.5 },
            { transform: `translateX(${-overflow}px)`, offset: 0.65 },
            { transform: "translateX(0)", offset: 1 },
          ],
          {
            duration: Math.max(6000, (overflow / 30 / 0.35) * 1000),
            iterations: Infinity,
            easing: "linear",
          },
        );
    }
    positionHint();
    if (animate)
      motion = WorkTimeApp.ui.animationCompat.animate(
        hint,
        [
          { opacity: 0, transform: "translateY(3px)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: 160, easing: "ease-out" },
      );
  }
  function positionHint() {
    const anchor = target.matches(".day-break-countdown")
        ? target.closest(".day[data-date]") || target
        : target,
      rect = anchor.getBoundingClientRect(),
      box = hint.getBoundingClientRect();
    const inset = 10,
      gap = 8,
      anchorX = rect.left + rect.width / 2,
      left = Math.max(
        inset,
        Math.min(
          anchorX - box.width / 2,
          window.innerWidth - box.width - inset,
        ),
      ),
      above = rect.top >= box.height + gap + inset;
    hint.style.left = left + "px";
    hint.style.top =
      Math.max(
        inset,
        above
          ? rect.top - box.height - gap
          : Math.min(
              rect.bottom + gap,
              window.innerHeight - box.height - inset,
            ),
      ) + "px";
    WorkTimeApp.ui.popover.point(hint, anchor);
  }
  function hintLabel(
    element,
    action = element.getAttribute("data-action-hint"),
  ) {
    return action
      ? WorkTimeApp.i18n.t(action)
      : action === ""
        ? element.getAttribute("aria-label")?.trim()
        : (element.dataset.dateMarkerHint || element.dataset.hintText)?.trim();
  }
  const clickTrigger = '[data-hint-trigger="click"]';
  function open(element, { immediate = false, click = false } = {}) {
    if (!click && (openedByClick || element?.matches(clickTrigger))) return;
    if (element === target) {
      if (immediate && timer !== null) {
        clearTimeout(timer);
        revision++;
        show();
      }
      return;
    }
    close();
    if (
      !element ||
      element.matches(".source-toggle,.record-source-dot,.date-markers") ||
      element.closest(".agenda-content-outgoing,.calendar-navigation-copy")
    )
      return;
    const action = element.getAttribute("data-action-hint");
    const label = hintLabel(element, action);
    if (!label) return;
    target = element;
    text = label;
    description = target.getAttribute("aria-describedby");
    // Bottom navigation never opens hints, including clipped or status labels.
    if (element.closest(".editor .notification-tabs")) return;
    if (
      (click || action !== null) &&
      element.matches(':disabled,[aria-disabled="true"]')
    )
      return;
    // Labels and routine action descriptions should never float over the layout,
    // even when their wording differs from the visible or accessible name.
    // Date markers contain details that otherwise have no visible text.
    if (
      action === null &&
      element.dataset.hint !== "detail" &&
      !element.matches(".date-markers") &&
      ![
        element,
        ...element.querySelectorAll(".button-label,.game-menu-name"),
      ].some(
        (node) =>
          node.clientWidth > 0 && node.scrollWidth > node.clientWidth + 1,
      )
    )
      return;
    if (click) {
      openedByClick = true;
      target.setAttribute("aria-expanded", "true");
      hint.setAttribute("role", "region");
      const accessibleName = target.getAttribute("aria-label");
      if (accessibleName) hint.setAttribute("aria-label", accessibleName);
      hint.classList.add("site-hint-click");
    } else
      target.setAttribute(
        "aria-describedby",
        [description, hint.id].filter(Boolean).join(" "),
      );
    if (
      element.dataset.hint === "detail" ||
      element.matches(".site-audio-activity")
    )
      detailObserver.observe(element, {
        attributes: true,
        attributeFilter: [
          "data-hint-text",
          "data-date-marker-hint",
          "data-hint-pet-name",
          "data-hint-pet-open-label",
          "data-hint-pet-growth",
          "data-hint-pet-sprite",
          "data-hint-pet-frame-size",
          "data-hint-pet-pose",
          "hidden",
        ],
      });
    anchorObserver.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["hidden", "class"],
    });
    if (click) return show();
    const request = revision;
    timer = setTimeout(
      () => {
        if (request === revision) show();
      },
      immediate ? 0 : 240,
    );
  }
  WorkTimeApp.ui.popover.dismissHint = close;
  const hintTrigger =
    "[data-hint-text],[data-action-hint],[data-date-marker-hint]";
  document.addEventListener("pointerover", (event) => {
    if (event.pointerType !== "touch")
      open(event.target.closest?.(hintTrigger));
  });
  document.addEventListener("pointerout", (event) => {
    if (target && !openedByClick && !target.contains(event.relatedTarget))
      close();
  });
  document.addEventListener("focusin", (event) => {
    if (
      openedByClick &&
      !target.contains(event.target) &&
      !hint.contains(event.target)
    )
      close();
    open(event.target.closest?.(hintTrigger), { immediate: true });
  });
  document.addEventListener("focusout", () => {
    if (!openedByClick) close();
  });
  document.addEventListener(
    "pointerdown",
    (event) => {
      if (
        !openedByClick ||
        (!target.contains(event.target) && !hint.contains(event.target))
      )
        close();
    },
    true,
  );
  document.addEventListener(
    "click",
    (event) => {
      const button = event.target.closest?.(clickTrigger);
      if (button) {
        if (button === target && openedByClick) close();
        else open(button, { click: true });
      } else if (openedByClick) {
        if (!hint.contains(event.target)) close();
      } else if (
        target?.hasAttribute("data-action-hint") &&
        target.contains(event.target)
      )
        close();
    },
    true,
  );
  document.addEventListener("pointerup", (event) => {
    if (
      event.target.closest?.(".site-audio-activity") ||
      (event.pointerType === "touch" && event.target.closest?.(".date-markers"))
    )
      open(event.target.closest(".date-markers,.site-audio-activity"), {
        immediate: true,
      });
  });
  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape") {
        const anchor =
          openedByClick && hint.contains(event.target) ? target : null;
        close();
        anchor?.focus({ preventScroll: true });
      } else if (event.key === "Tab" && openedByClick) {
        const action = hint.querySelector(".site-pet-hint-open");
        if (!action || action.hidden) return;
        if (event.target === target && !event.shiftKey) {
          event.preventDefault();
          action.focus({ preventScroll: true });
        } else if (event.target === action && event.shiftKey) {
          event.preventDefault();
          target.focus({ preventScroll: true });
        }
      }
    },
    true,
  );
  document.addEventListener("scroll", close, { capture: true, passive: true });
  window.addEventListener("resize", close);
  document.addEventListener("visibilitychange", close);
  document.addEventListener("worktime:languagechange", close);
})();
