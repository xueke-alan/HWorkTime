"use strict";
/** Own keyed calendar DOM reconciliation, preserving focus, weather layers and text profiles. */
WorkTimeApp.ui.createCalendarRenderer = function ({
  element: $,
  document,
  weatherLayer,
  numbers,
}) {
  let calendarMarkup = "",
    calendarAgenda = false,
    scheduleFade = null;
  const calendarNodes = new Map(),
    markup = new WeakMap();
  const bodyContents = new WeakMap();
  const cardBodies = [".daytime", ".dayhours", ".day-footer"];
  const cardBodySelector = cardBodies.join(", ");
  const bodySelectors = [
    ".dayhours",
    ".day-planned-summary",
    ".day-footer",
    ".day-average",
    ".daystatus",
    ".worktime-corner",
  ];
  const plannedAnimations = new WeakMap();
  const scheduleColors = new Map();
  const scheduleHues = [160, 219, 28, 280, 344, 185, 60, 105];
  const artworkAnimations = new Set();
  const dataReveals = new Map();
  const dataExits = new Set();
  const batchFades = new Set();
  const dataSelectors = [".daytime-content", ".dayhours", ".day-average"];
  const sourceSelectors = [
    ".record-source-dot.oa",
    ".record-source-dot.manual",
  ];
  const revealSelectors = [...dataSelectors, ...sourceSelectors, ".daykind"];
  // Batch exits only freeze the calendar's clocks, figures, tags and icons.
  // Keep their visible layout and paint without reading every CSS longhand
  // for each digit and SVG layer across the month.
  const batchPaint = [
    "display",
    "visibility",
    "position",
    "top",
    "right",
    "bottom",
    "left",
    "box-sizing",
    "width",
    "height",
    "min-width",
    "min-height",
    "max-width",
    "max-height",
    "aspect-ratio",
    "margin",
    "padding",
    "overflow-x",
    "overflow-y",
    "vertical-align",
    "flex",
    "flex-flow",
    "order",
    "align-items",
    "align-self",
    "justify-content",
    "justify-self",
    "grid-template",
    "grid-area",
    "gap",
    "color",
    "font-family",
    "font-size",
    "font-weight",
    "font-style",
    "font-stretch",
    "font-variant-numeric",
    "font-feature-settings",
    "line-height",
    "letter-spacing",
    "white-space",
    "text-align",
    "text-overflow",
    "text-decoration",
    "text-shadow",
    "direction",
    "unicode-bidi",
    "background",
    "box-shadow",
    "border-top",
    "border-right",
    "border-bottom",
    "border-left",
    "border-radius",
    "appearance",
    "opacity",
    "z-index",
    "clip-path",
    "transform",
    "transform-origin",
    "translate",
    "rotate",
    "scale",
    "filter",
    "content",
  ];
  const batchIconPaint = [
    "display",
    "visibility",
    "position",
    "top",
    "right",
    "bottom",
    "left",
    "width",
    "height",
    "margin",
    "vertical-align",
    "flex",
    "overflow",
    "opacity",
    "z-index",
    "transform",
    "transform-origin",
    "translate",
    "rotate",
    "scale",
    "clip-path",
    "filter",
    "color",
    "fill",
    "fill-opacity",
    "fill-rule",
    "stroke",
    "stroke-opacity",
    "stroke-width",
    "stroke-linecap",
    "stroke-linejoin",
    "stroke-dasharray",
    "stroke-dashoffset",
    "paint-order",
    "x",
    "y",
    "--calendar-trend-stroke",
    "--date-marker-background",
  ];
  const batchMarkerPaint = [
    "display",
    "visibility",
    "width",
    "height",
    "overflow",
    "border-radius",
    "color",
    "opacity",
    "transform",
    "transform-origin",
    "scale",
  ];
  const hasData = (field) =>
    !!field && (!!field.textContent.trim() || field.children.length > 0);
  function clearTimeTransitions(container) {
    for (const name of ["data-source-transition", "data-next-day-transition"])
      for (const field of container?.querySelectorAll(`[${name}]`) || [])
        field.removeAttribute(name);
  }
  function stopDataExit(active) {
    dataExits.delete(active);
    active.element.remove();
    active.handle.cancel();
  }
  function freezePaint(clone, computed, overrides = "", properties = computed) {
    // Apply the resolved declarations in one write. Repeated CSSOM mutations
    // make whole-month snapshots expensive even while the clones are detached.
    let css = "";
    for (const property of properties) {
      const value = computed.getPropertyValue(property);
      if (value) css += `${property}:${value};`;
    }
    clone.setAttribute("style", css + overrides);
  }
  function dataSnapshot(
    card,
    field,
    {
      style = getComputedStyle(field),
      cardBounds = card.getBoundingClientRect(),
      batch = false,
    } = {},
  ) {
    const bounds = field.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return null;
    const batchMarker =
      batch && field.matches(".batch-date-checkbox, .batch-date-cutoff");
    // Keep the untransformed viewport and its painted transform. Replacing a
    // 16px SVG scaled to 12px with a new 12px SVG changes its internal layout.
    // Anchor that viewport by its transformed corner bounds, including the
    // original transform origin, so taking over the drawing cannot move it.
    const pixels = (property) =>
        parseFloat(style.getPropertyValue(property)) || 0,
      borderBox = style.getPropertyValue("box-sizing") === "border-box",
      extraWidth = borderBox
        ? 0
        : pixels("padding-left") +
          pixels("padding-right") +
          pixels("border-left-width") +
          pixels("border-right-width"),
      extraHeight = borderBox
        ? 0
        : pixels("padding-top") +
          pixels("padding-bottom") +
          pixels("border-top-width") +
          pixels("border-bottom-width"),
      width = parseFloat(style.width) || bounds.width - extraWidth,
      height = parseFloat(style.height) || bounds.height - extraHeight,
      matrix = /^matrix(3d)?\(([^)]+)\)$/.exec(style.transform),
      values = matrix?.[2].split(",").map(Number),
      [a, b, c, d, e, f] = !values
        ? [1, 0, 0, 1, 0, 0]
        : matrix[1]
          ? [values[0], values[1], values[4], values[5], values[12], values[13]]
          : values,
      [originX = 0, originY = 0] = style
        .getPropertyValue("transform-origin")
        .split(/\s+/)
        .map((value) => parseFloat(value) || 0),
      corners = [
        [0, 0],
        [width + extraWidth, 0],
        [0, height + extraHeight],
        [width + extraWidth, height + extraHeight],
      ],
      left = Math.min(
        ...corners.map(
          ([x, y]) => a * (x - originX) + c * (y - originY) + e + originX,
        ),
      ),
      top = Math.min(
        ...corners.map(
          ([x, y]) => b * (x - originX) + d * (y - originY) + f + originY,
        ),
      );
    const ghost = document.createElement("div"),
      copy = field.cloneNode(true),
      originals = [field, ...field.querySelectorAll("*")],
      copies = [copy, ...copy.querySelectorAll("*")];
    originals.forEach((original, index) => {
      const clone = copies[index];
      // Keep frozen paint out of reconciliation, number rolling and tooltips.
      for (const attribute of [...clone.attributes])
        if (
          ["id", "class", "tabindex", "role"].includes(attribute.name) ||
          /^(?:data-|aria-|on)/.test(attribute.name)
        )
          clone.removeAttribute(attribute.name);
      const position =
        index === 0
          ? `position:absolute;inset:auto;left:${-left}px;top:${-top}px;width:${width}px;height:${height}px;min-width:0;max-width:none;margin:0;opacity:1;`
          : "";
      const properties = batchMarker
        ? batchMarkerPaint
        : batch &&
          (clone.namespaceURI?.endsWith("/svg") ? batchIconPaint : batchPaint);
      freezePaint(
        clone,
        index === 0 ? style : getComputedStyle(original),
        "animation:none;transition:none;" + position,
        properties || undefined,
      );
    });
    // The average's separator belongs to its departing drawing as well.
    // Of the batch fields only the average draws a pseudo-element.
    const pseudos = !batch
      ? ["::before", "::after"]
      : field.matches(".day-average")
        ? ["::before"]
        : [];
    for (const pseudo of pseudos) {
      const computed = getComputedStyle(field, pseudo);
      if (["none", "normal", undefined].includes(computed.content)) continue;
      const layer = document.createElement("span");
      freezePaint(layer, computed, "", batch ? batchPaint : undefined);
      copy.append(layer);
    }
    ghost.className = "calendar-day-content-outgoing";
    ghost.setAttribute("aria-hidden", "true");
    ghost.inert = true;
    Object.assign(ghost.style, {
      position: "absolute",
      left: bounds.left - cardBounds.left - card.clientLeft + "px",
      top: bounds.top - cardBounds.top - card.clientTop + "px",
      width: bounds.width + "px",
      height: bounds.height + "px",
      opacity: style.opacity,
      pointerEvents: "none",
    });
    ghost.append(copy);
    return ghost;
  }
  function restoreDataOpacity(field, opacity) {
    if (opacity) field.style.opacity = opacity;
    else field.style.removeProperty("opacity");
  }

  function stopBatchFade(fade) {
    if (!batchFades.delete(fade)) return;
    fade.outgoing?.remove();
    fade.handle.cancel();
  }

  function finishBatchFades() {
    for (const fade of batchFades) stopBatchFade(fade);
  }

  function prepareBatchFades(candidates, { entering, previewChanged = true }) {
    finishBatchFades();
    const selectors = [".date-markers", ".overtime-application-trigger"];
    const oldCards = new Map();
    if (!entering && previewChanged && calendarMarkup) {
      const template = document.createElement("template");
      template.innerHTML = calendarMarkup;
      for (const card of template.content.children)
        oldCards.set(card.dataset.date, card);
      selectors.push(
        ".daytime-content",
        ".dayhours",
        ".day-average",
        ".day-status-tags",
        ".worktime-corner",
      );
    }
    const layers = [];
    for (const candidate of candidates) {
      const date = candidate.dataset.date;
      const card = date && calendarNodes.get("DIV:" + date)?.element;
      if (!card) continue;
      let cardBounds;
      const parentOpacity = new Map();
      for (const selector of selectors) {
        const field = card.querySelector(selector);
        const old = oldCards.has(date)
          ? oldCards.get(date).querySelector(selector)
          : field;
        const next = candidate.querySelector(selector);
        if (old?.innerHTML === next?.innerHTML) continue;
        let outgoing;
        if (hasData(field)) {
          const style = getComputedStyle(field);
          let opacity = Number(style.opacity);
          for (
            let part = field.parentElement;
            part !== card;
            part = part.parentElement
          ) {
            if (!parentOpacity.has(part))
              parentOpacity.set(part, Number(getComputedStyle(part).opacity));
            opacity *= parentOpacity.get(part);
          }
          if (opacity > 0) {
            cardBounds ??= card.getBoundingClientRect();
            outgoing = dataSnapshot(card, field, {
              style,
              cardBounds,
              batch: true,
            });
            if (outgoing) outgoing.style.opacity = String(opacity);
          }
        }
        const incoming =
          hasData(next) && !next.classList.contains("batch-date-checkbox");
        if (outgoing || incoming)
          layers.push({ card, selector, outgoing, incoming });
      }
    }
    return layers;
  }

  function playBatchFades(layers, { duration, easing }) {
    const animate = (element, frames, outgoing) => {
      const handle = WorkTimeApp.ui.animationCompat.animate(element, frames, {
        duration,
        easing,
        fill: "backwards",
      });
      const fade = { handle, outgoing };
      batchFades.add(fade);
      void handle.finished.then(() => stopBatchFade(fade));
    };
    const outgoingCards = new Map();
    for (const { card, outgoing } of layers) {
      if (outgoing) {
        let group = outgoingCards.get(card);
        if (!group) {
          group = document.createElement("div");
          group.className = "calendar-day-content-outgoing";
          group.setAttribute("aria-hidden", "true");
          group.inert = true;
          group.style.inset = "0";
          group.style.opacity = "0";
          outgoingCards.set(card, group);
        }
        outgoing.className = "";
        group.append(outgoing);
      }
    }
    for (const [card, group] of outgoingCards) {
      card.append(group);
      animate(group, [{ opacity: 1 }, { opacity: 0 }], group);
    }
    for (const { card, selector, incoming } of layers) {
      const field = incoming && card.querySelector(selector);
      if (field) animate(field, [{ opacity: 0 }, {}]);
    }
  }
  function stopDataReveal(field) {
    const active = dataReveals.get(field);
    if (!active) return;
    dataReveals.delete(field);
    restoreDataOpacity(field, active.opacity);
    active.handle.cancel();
  }
  function startDataReveal(field, from, duration, opacity) {
    stopDataReveal(field);
    const handle = WorkTimeApp.ui.animationCompat.animate(
      field,
      [{ opacity: from }, { opacity: 1 }],
      { duration, easing: "ease-out", fill: "both" },
    );
    restoreDataOpacity(field, opacity);
    const active = { handle, opacity, duration };
    dataReveals.set(field, active);
    handle.finished.then(() => {
      if (dataReveals.get(field) === active) stopDataReveal(field);
    });
  }
  function stopPlannedAnimation(card) {
    const active = plannedAnimations.get(card);
    if (!active) return;
    active.handle.cancel();
    if (active.outgoing) active.element.remove();
    plannedAnimations.delete(card);
  }
  function plannedSnapshot(card, summary) {
    const bounds = summary.getBoundingClientRect(),
      parent = card.getBoundingClientRect(),
      ghost = document.createElement("div"),
      style = getComputedStyle(summary);
    ghost.className = "calendar-planned-outgoing";
    ghost.setAttribute("aria-hidden", "true");
    ghost.inert = true;
    for (const property of [
      "display",
      "flex-direction",
      "align-items",
      "justify-content",
      "gap",
      "padding",
      "box-sizing",
      "font-family",
      "color",
      "text-align",
    ])
      ghost.style.setProperty(property, style.getPropertyValue(property));
    Object.assign(ghost.style, {
      position: "absolute",
      left: bounds.left - parent.left - card.clientLeft + "px",
      top: bounds.top - parent.top - card.clientTop + "px",
      width: bounds.width + "px",
      height: bounds.height + "px",
    });
    for (const child of summary.children) {
      const field = child.cloneNode(true),
        childBounds = child.getBoundingClientRect();
      // Freeze the painted text and number wrappers before their container
      // disappears. Re-running flex layout here can move a clipped title down.
      const originals = [child, ...child.querySelectorAll("*")],
        copies = [field, ...field.querySelectorAll("*")];
      originals.forEach((original, index) => {
        const computed = getComputedStyle(original),
          copy = copies[index];
        copy.removeAttribute("id");
        for (const property of computed)
          copy.style.setProperty(property, computed.getPropertyValue(property));
        copy.style.animation = "none";
        copy.style.transition = "none";
      });
      Object.assign(field.style, {
        position: "absolute",
        left: childBounds.left - bounds.left + "px",
        top: childBounds.top - bounds.top + "px",
        right: "auto",
        bottom: "auto",
        width: childBounds.width + "px",
        height: childBounds.height + "px",
        minWidth: "0",
        maxWidth: "none",
        margin: "0",
        transform: "none",
        boxSizing: "border-box",
      });
      ghost.append(field);
    }
    return ghost;
  }
  const numberSelectors = [
    ".daynum-text",
    ".day-time-value",
    ".day-total-hours",
    ".day-overtime",
    ".day-average-value",
  ];
  function emphasizeMixedLabelNumbers(label) {
    const text = label.textContent;
    const leaveDuration =
      label.matches(".pill.leave .pill-text") &&
      text.match(/\d+(?:[.,]\d+)*h$/);
    if (leaveDuration) {
      const duration = document.createElement("strong");
      duration.className = "calendar-leave-duration";
      duration.textContent = leaveDuration[0];
      label.replaceChildren(
        document.createTextNode(
          text
            .slice(0, leaveDuration.index)
            .replace(/(\p{Script=Han})\s+$/u, "$1"),
        ),
        duration,
      );
      return;
    }
    if (
      !/\d/.test(text) ||
      (!label.matches(".daykind") && !/\p{Script=Han}/u.test(text))
    )
      return;
    label.replaceChildren(
      ...text.split(/(\d+(?:[.,]\d+)*)/g).map((part, index) => {
        if (index % 2 === 0) return document.createTextNode(part);
        const number = document.createElement("span");
        number.className = "calendar-label-number";
        number.textContent = part;
        return number;
      }),
    );
  }
  const artworkKey = (card) =>
    ["weekend", "full-leave", "rest-overtime"]
      .map((name) => card.classList.contains(name))
      .join(":") +
    ":" +
    card.getAttribute("data-holiday");
  function artworkLayers(card) {
    return ["::before", "::after"].map((pseudo) => {
      const style = getComputedStyle(card, pseudo);
      const paint = Object.fromEntries(
        [
          "position",
          "top",
          "right",
          "bottom",
          "left",
          "width",
          "height",
          "max-width",
          "aspect-ratio",
          "background",
          "filter",
          "opacity",
          "transform",
          "border-radius",
          "z-index",
        ].map((property) => [property, style.getPropertyValue(property)]),
      );
      return {
        pseudo,
        paint,
        visible:
          !["none", "normal"].includes(style.content) &&
          style.backgroundImage !== "none" &&
          Number(style.opacity) > 0,
      };
    });
  }
  function stopArtworkAnimation(active) {
    if (!artworkAnimations.delete(active)) return;
    active.outgoing?.remove();
    active.handle.cancel();
  }
  function animateArtwork(card, frames, options, outgoing = null) {
    const handle = WorkTimeApp.ui.animationCompat.animate(
      outgoing || card,
      frames,
      options,
    );
    const active = { card, outgoing, handle };
    artworkAnimations.add(active);
    handle.finished.then(() => stopArtworkAnimation(active));
  }
  function syncAttributes(element, next) {
    for (const attribute of [...element.attributes])
      if (!next.hasAttribute(attribute.name))
        element.removeAttribute(attribute.name);
    for (const attribute of next.attributes) {
      const value = attribute.value;
      if (element.getAttribute(attribute.name) !== value)
        element.setAttribute(attribute.name, value);
    }
  }

  function rememberBody(element) {
    bodyContents.set(element, {
      source: element.outerHTML,
      content: element.innerHTML,
    });
    for (const child of element.children)
      if (child.matches(bodySelectors.join(","))) rememberBody(child);
  }

  // Keep the elements owning CSS batch opacity transitions connected. Replacing
  // a footer just to change its average used to discard the in-flight fade.
  // Compare requested markup, not the number component's live drawing.
  function updateBody(element, candidate) {
    const source = candidate.outerHTML,
      content = candidate.innerHTML,
      previous = bodyContents.get(element);
    if (previous?.source === source) return;
    syncAttributes(element, candidate);
    if (previous?.content !== content) {
      const children = [...candidate.childNodes].map((child) => {
        if (!(child instanceof Element)) return child;
        const selector = bodySelectors.find((name) => child.matches(name)),
          retained =
            selector &&
            [...element.children].find(
              (current) =>
                current.localName === child.localName &&
                current.matches(selector),
            );
        if (retained) {
          updateBody(retained, child);
          return retained;
        }
        if (selector) rememberBody(child);
        return child;
      });
      for (const child of [...element.childNodes])
        if (!children.includes(child)) child.remove();
      children.forEach((child, index) => {
        if (element.childNodes[index] !== child)
          element.insertBefore(child, element.childNodes[index] || null);
      });
    }
    bodyContents.set(element, { source, content });
  }

  // Keep the source control and next-day marker connected so focus and CSS
  // transitions survive changes to the rest of the time range.
  function updateTimeContent(element, candidate, retained) {
    syncAttributes(element, candidate);
    if (element.matches(".source-toggle, .day-next-day")) return;
    const children = [...candidate.childNodes].map((child) => {
      const current = retained.get(child);
      if (!current) return child;
      updateTimeContent(current, child, retained);
      return current;
    });
    for (const child of [...element.childNodes])
      if (!children.includes(child)) child.remove();
    children.forEach((child, index) => {
      if (element.childNodes[index] !== child)
        element.insertBefore(child, element.childNodes[index] || null);
    });
  }

  function retainTimeContent(element, candidate, animate) {
    const retained = new Map();
    const toggle = element.querySelector(".source-toggle"),
      nextToggle = candidate.querySelector(".source-toggle");
    if (toggle && nextToggle) {
      if (
        animate &&
        toggle.getAttribute("aria-pressed") !==
          nextToggle.getAttribute("aria-pressed")
      )
        for (const dot of toggle.querySelectorAll(".record-source-dot"))
          if (!dot.hasAttribute("data-source-transition"))
            dot.setAttribute("data-source-transition", "");
      retained.set(nextToggle, toggle);
    }
    const marker = element.querySelector(".day-next-day"),
      nextMarker = candidate.querySelector(".day-next-day");
    if (marker && nextMarker) {
      if (
        animate &&
        (marker.hasAttribute("data-next-day-transition") ||
          marker.getAttribute("aria-hidden") !==
            nextMarker.getAttribute("aria-hidden"))
      )
        nextMarker.setAttribute("data-next-day-transition", "");
      retained.set(nextMarker, marker);
      retained.set(nextMarker.parentElement, marker.parentElement);
    }
    if (!retained.size) return false;
    retained.set(
      candidate.querySelector(".daytime-content"),
      element.querySelector(".daytime-content"),
    );
    updateTimeContent(element, candidate, retained);
    return true;
  }

  function updateHTML(element, html) {
    if (markup.get(element) === html) return;
    element.innerHTML = html;
    markup.set(element, html);
  }

  function updateText(element, text) {
    if (element.textContent !== text) element.textContent = text;
  }

  function scheduleContentFields(card, preview) {
    if (preview) return card.querySelectorAll(":scope > .day-schedule-preview");
    // Lunar dates and the schedule-change tag stay visible during the switch.
    const tags = card.querySelector(".day-status-tags")?.children ?? [];
    return [
      ...card.querySelectorAll(
        ".daytime-content, .dayhours, .date-markers, .day-average, .worktime-corner",
      ),
      ...Array.from(tags).filter((tag) => !tag.matches(".schedule-change-tag")),
    ].filter(hasData);
  }
  function stopScheduleFade() {
    const fade = scheduleFade;
    scheduleFade = null;
    for (const handle of fade?.handles ?? []) handle.cancel();
  }
  function paintSchedulePreview(container, readSchedule, motion, switching) {
    const active = !!readSchedule;
    if (!active && !switching) return;
    if (switching) {
      if (!active) scheduleColors.clear();
      for (const field of dataReveals.keys()) stopDataReveal(field);
      for (const motion of dataExits) stopDataExit(motion);
      container.classList.toggle("is-schedule-preview", active);
    }
    for (const card of container.children) {
      const date = card.dataset.date || card.dataset.previewDate;
      if (!date || !card.matches(".day")) continue;
      let body = card.querySelector(":scope > .day-schedule-preview");
      if (active) {
        if (!body) {
          body = document.createElement("div");
          body.className = "day-schedule-preview";
          for (let index = 0; index < 3; index++)
            body.append(document.createElement("span"));
          card.append(body);
        }
        const { times, signature } = readSchedule(date);
        if (!scheduleColors.has(signature)) {
          const index = scheduleColors.size;
          const hue = scheduleHues[index] ?? (160 + index * 137.508) % 360;
          scheduleColors.set(signature, String(hue));
        }
        body.style.setProperty(
          "--schedule-shift-hue",
          scheduleColors.get(signature),
        );
        times.forEach((value, index) => {
          const field = body.children[index];
          if (field.textContent === value) return;
          numbers.set(field, value, {
            animateInitial: false,
            // Keep textContent equal to the current range during the roll.
            preserveText: true,
            motion,
          });
        });
      } else if (body) {
        stopDataReveal(body);
        numbers.settle(body);
        body.remove();
      }
      if (switching && motion)
        for (const field of scheduleContentFields(card, active)) {
          const opacity = field.style.opacity;
          field.style.opacity = "0";
          startDataReveal(field, 0, 180, opacity);
        }
    }
    if (switching) weatherLayer.refresh();
  }
  function updateSchedulePreview(readSchedule, animateContent = true) {
    const container = $("calendar");
    const preview = container.classList.contains("is-schedule-preview");
    const switching = !!readSchedule !== preview;
    const canAnimate = () =>
      animateContent && !document.hidden && !container.dataset.calendarTravel;
    if (!switching || !canAnimate()) {
      stopScheduleFade();
      paintSchedulePreview(container, readSchedule, canAnimate(), switching);
      return;
    }
    if (scheduleFade) {
      scheduleFade.readSchedule = readSchedule;
      return;
    }
    const fields = [...container.children]
      .filter((card) => card.matches(".day"))
      .flatMap((card) => [...scheduleContentFields(card, preview)]);
    if (!fields.length) {
      paintSchedulePreview(container, readSchedule, true, true);
      return;
    }
    const { animateHeld } = WorkTimeApp.ui.animationCompat;
    const fade = {
      readSchedule,
      handles: fields.map((field) =>
        animateHeld(field, [{}, { opacity: 0 }], {
          duration: 120,
          easing: "ease-in",
          fill: "both",
        }),
      ),
    };
    scheduleFade = fade;
    void Promise.all(fade.handles.map(({ finished }) => finished)).then(() => {
      if (scheduleFade !== fade) return;
      stopScheduleFade();
      paintSchedulePreview(container, fade.readSchedule, canAnimate(), true);
    });
  }
  function updateCalendar(html, { animateContent = true, batchMotion } = {}) {
    const container = $("calendar"),
      pageTravel = Boolean(container.dataset.calendarTravel),
      agenda = Boolean(container.closest(".agenda-mode")),
      schedulePreview = container.classList.contains("is-schedule-preview"),
      animateArtworkLayers = animateContent && !pageTravel && !document.hidden,
      animatePlanned = animateArtworkLayers && !agenda && !schedulePreview,
      revealData =
        animatePlanned &&
        !document.documentElement?.classList.contains("app-loading");
    if (!animateArtworkLayers)
      for (const active of artworkAnimations) stopArtworkAnimation(active);
    if (!revealData && (!schedulePreview || !animateContent || pageTravel)) {
      for (const field of dataReveals.keys()) stopDataReveal(field);
      for (const active of dataExits) stopDataExit(active);
      clearTimeTransitions(container);
    }
    if (html === calendarMarkup && agenda === calendarAgenda && !batchMotion)
      return;
    const focused = document.activeElement,
      focusDate = focused?.closest(".day[data-date]")?.dataset.date,
      focusSource = focused?.matches(".source-toggle");
    const next = new Map();
    const template = document.createElement("template");
    template.innerHTML = html;
    for (const label of template.content.querySelectorAll(
      ".day .daykind, .day .daystatus .pill-text, .day .day-lunar, .day .day-date small, .day .day-planned-label",
    )) {
      if (label.matches(".pill-text")) {
        const badge = label.closest(".pill");
        if (!badge.dataset.hintText) badge.dataset.hintText = label.textContent;
      }
      emphasizeMixedLabelNumbers(label);
    }
    for (const card of template.content.querySelectorAll(
      "div.day[data-date]",
    )) {
      const select = WorkTimeApp.ui.native.createElement("button");
      select.type = "button";
      select.className = "day-select";
      if (card.classList.contains("today"))
        select.setAttribute("aria-current", "date");
      for (const name of ["aria-label", "aria-pressed", "aria-disabled"]) {
        if (card.hasAttribute(name))
          select.setAttribute(name, card.getAttribute(name));
        if (name !== "aria-disabled") card.removeAttribute(name);
      }
      card.prepend(select);
    }
    const candidates = [...template.content.children];
    const nodeKey = (candidate, index) =>
      candidate.tagName +
      ":" +
      (candidate.dataset.date ||
        candidate.dataset.previewDate ||
        candidate.dataset.yearMonth ||
        candidate.getAttribute("aria-label") ||
        index);
    // Resolve the departing paint before changing the keyed card attributes.
    if (batchMotion) void container.offsetWidth;
    const batchComponents = batchMotion
      ? prepareBatchFades(candidates, batchMotion)
      : [];
    const surfaces = WorkTimeApp.ui.calendarCells(
      candidates.map((candidate, index) => ({
        key: nodeKey(candidate, index),
        tag: candidate.localName,
      })),
    );
    const artworkMotions = [],
      plannedMotions = [],
      dataMotions = [],
      exitingData = [];
    candidates.forEach((candidate, index) => {
      const key = nodeKey(candidate, index),
        previous = calendarNodes.get(key),
        element = surfaces[index],
        source = candidate.outerHTML;
      const currentCard =
        previous?.element === element && element.parentElement === container
          ? element
          : null;
      // Comparing canonical markup first leaves running effects and number
      // nodes untouched when another date is edited.
      if (
        currentCard &&
        previous.source === source &&
        calendarAgenda === agenda
      ) {
        if (!animatePlanned) stopPlannedAnimation(currentCard);
        next.set(key, previous);
        return;
      }
      const candidateContent = candidate.innerHTML,
        headerMarkup = candidate.querySelector(".daytop")?.outerHTML,
        bodies = [...candidate.children].filter((element) =>
          element.matches(cardBodySelector),
        ),
        bodyMarkup = bodies.map((element) => element.outerHTML);
      const numberFields =
        candidate.matches(".day") && !agenda
          ? numberSelectors.flatMap((selector) =>
              [...candidate.querySelectorAll(selector)].map((field, index) => ({
                selector,
                index,
                value: field.textContent,
                minutes: field.dataset.minutes,
                group: dataSelectors.find((group) => field.closest(group)),
                previous: currentCard?.querySelectorAll(selector)[index],
              })),
            )
          : [];
      const oldSummary = currentCard?.querySelector(".day-planned-summary"),
        nextSummary = candidate.querySelector(".day-planned-summary");
      if (Boolean(oldSummary) !== Boolean(nextSummary)) {
        const active = currentCard && plannedAnimations.get(currentCard),
          opacity = !animatePlanned
            ? 0
            : oldSummary
              ? getComputedStyle(oldSummary).opacity
              : active?.outgoing
                ? getComputedStyle(active.element).opacity
                : 0,
          outgoing =
            oldSummary && animatePlanned
              ? plannedSnapshot(currentCard, oldSummary)
              : null;
        if (currentCard) stopPlannedAnimation(currentCard);
        if (animatePlanned)
          plannedMotions.push({
            candidate,
            outgoing,
            entering: !!nextSummary,
            opacity,
          });
      } else if (currentCard && !animatePlanned)
        stopPlannedAnimation(currentCard);
      const replacesContent = (selector) =>
        (selector === ".daykind" &&
          currentCard?.querySelector(selector)?.textContent !==
            candidate.querySelector(selector)?.textContent) ||
        (selector === ".daytime-content" &&
          Boolean(oldSummary) !== Boolean(nextSummary));
      // New attendance has no previous number to roll. Fade its actual data
      // groups and independently added source icons without hiding the header.
      const appearingData = revealData
        ? revealSelectors.filter(
            (selector) =>
              hasData(candidate.querySelector(selector)) &&
              (!hasData(currentCard?.querySelector(selector)) ||
                replacesContent(selector)) &&
              (!sourceSelectors.includes(selector) ||
                (hasData(currentCard?.querySelector(".daytime-content")) &&
                  !replacesContent(".daytime-content"))) &&
              !(selector === ".dayhours" && nextSummary),
          )
        : [];
      const pendingData = new Map(
        appearingData.map((selector) => [
          selector,
          {
            selector,
            previous: null,
            from: 0,
            duration: 300,
            opacity: candidate.querySelector(selector).style.opacity,
          },
        ]),
      );
      if (revealData) {
        if (currentCard) {
          const removed = [];
          for (const selector of [
            ...dataSelectors,
            ...sourceSelectors,
            ".day-overtime",
            ".worktime-corner",
            ".overtime-application-trigger",
            ".daykind",
          ]) {
            const field = currentCard.querySelector(selector),
              replacement = candidate.querySelector(selector);
            if (
              !hasData(field) ||
              (selector === ".dayhours" && oldSummary) ||
              (hasData(replacement) &&
                !replacesContent(selector) &&
                !(selector === ".dayhours" && nextSummary)) ||
              removed.some((parent) => parent.contains(field))
            )
              continue;
            removed.push(field);
          }
          const nextTags = [
            ...candidate.querySelectorAll(".day-status-tags .pill"),
          ];
          for (const field of currentCard.querySelectorAll(
            ".day-status-tags .pill",
          ))
            if (!nextTags.some((tag) => tag.textContent === field.textContent))
              removed.push(field);
          for (const field of removed) {
            const snapshot = dataSnapshot(currentCard, field);
            if (snapshot) exitingData.push({ card: element, snapshot });
          }
        }
        for (const selector of revealSelectors) {
          const field = currentCard?.querySelector(selector),
            active = field && dataReveals.get(field),
            replacement = candidate.querySelector(selector);
          if (
            !active ||
            !hasData(replacement) ||
            (sourceSelectors.includes(selector) &&
              pendingData.has(".daytime-content")) ||
            (selector === ".dayhours" && nextSummary)
          )
            continue;
          pendingData.set(selector, {
            selector,
            previous: field,
            from: Number(getComputedStyle(field).opacity),
            duration: Math.max(
              1,
              Math.round(
                active.duration * (1 - (active.handle.progress?.() || 0)),
              ),
            ),
            opacity: active.opacity,
          });
        }
      }
      // Prepare detached content before insertion, including the visible pose
      // of any in-flight reveal whose DOM is about to be replaced.
      for (const plan of pendingData.values())
        candidate.querySelector(plan.selector).style.opacity = String(
          plan.from,
        );
      if (currentCard) {
        if (previous.source !== source) {
          if (
            animateArtworkLayers &&
            element.matches(".day") &&
            artworkKey(element) !== artworkKey(candidate)
          )
            artworkMotions.push({
              card: element,
              layers: artworkLayers(element),
            });
          // Preserve the day surface and weather layers across record updates.
          for (const attribute of previous.attributes)
            if (!candidate.hasAttribute(attribute))
              element.removeAttribute(attribute);
          for (const attribute of candidate.attributes) {
            const value = attribute.value;
            if (element.getAttribute(attribute.name) !== value)
              element.setAttribute(attribute.name, value);
          }
          if (previous.content !== candidateContent) {
            const header = element.querySelector(".daytop"),
              nextHeader = candidate.querySelector(".daytop"),
              preserveHeader =
                header && nextHeader && previous.headerMarkup === headerMarkup;
            const markers = element.querySelector(".date-markers"),
              nextMarkers = candidate.querySelector(".date-markers");
            if (
              markers &&
              nextMarkers &&
              !preserveHeader &&
              markers.outerHTML === nextMarkers.outerHTML
            )
              nextMarkers.replaceWith(markers);
            // Keep unchanged date headers and their active number animations.
            const preserved = new Map();
            const select = element.querySelector(":scope > .day-select"),
              nextSelect = candidate.querySelector(":scope > .day-select");
            if (select && nextSelect) {
              syncAttributes(select, nextSelect);
              preserved.set(nextSelect, select);
            }
            const application = element.querySelector(
                ".overtime-application-trigger",
              ),
              nextApplication = candidate.querySelector(
                ".overtime-application-trigger",
              );
            if (application && nextApplication) {
              syncAttributes(application, nextApplication);
              // The date card owns this button, including its translated copy.
              const label = application.lastElementChild;
              const text = nextApplication.lastElementChild.textContent;
              if (label.textContent !== text) label.textContent = text;
              preserved.set(nextApplication, application);
            }
            if (preserveHeader) preserved.set(nextHeader, header);
            const currentBodies = [...element.children].filter((child) =>
              child.matches(cardBodySelector),
            );
            bodies.forEach((body, index) => {
              if (previous.bodyMarkup[index] === bodyMarkup[index])
                preserved.set(body, currentBodies[index]);
              else if (body.matches(".daytime")) {
                const current = currentBodies.find((child) =>
                  child.matches(".daytime"),
                );
                if (current && retainTimeContent(current, body, revealData))
                  preserved.set(body, current);
              } else {
                const selector = cardBodies.find((name) => body.matches(name));
                const current = currentBodies.find((child) =>
                  child.matches(selector),
                );
                if (current) {
                  updateBody(current, body);
                  preserved.set(body, current);
                } else rememberBody(body);
              }
            });
            const children = [...candidate.childNodes].map(
              (child) => preserved.get(child) || child,
            );
            // Weather and agenda own persistent layers. Selecting a different
            // date must not destroy their nodes or restart their animations.
            for (const child of [...element.childNodes])
              if (
                !children.includes(child) &&
                (!(child instanceof Element) ||
                  !child.matches(
                    ".calendar-weather-icon, .calendar-weather-outgoing, .agenda-card-items, .calendar-artwork-outgoing, .calendar-planned-outgoing, .calendar-day-content-outgoing, .day-schedule-preview",
                  ))
              )
                child.remove();
            children.forEach((child, index) => {
              if (element.childNodes[index] !== child)
                element.insertBefore(child, element.childNodes[index] || null);
            });
          }
          if (element.querySelector(".calendar-weather-icon"))
            element.classList.add("has-weather");
        }
      } else {
        for (const attribute of candidate.attributes)
          element.setAttribute(attribute.name, attribute.value);
        element.replaceChildren(...candidate.childNodes);
        for (const child of element.children)
          if (child.matches(".dayhours, .day-footer")) rememberBody(child);
      }
      for (const motion of plannedMotions)
        if (motion.candidate === candidate) motion.card = element;
      next.set(key, {
        element,
        source,
        content: candidateContent,
        headerMarkup,
        bodyMarkup,
        attributes: [...candidate.attributes].map(
          (attribute) => attribute.name,
        ),
      });
      // Roll actual text changes, retaining the number component across style and
      // source changes so selecting an unchanged record cannot restart motion.
      for (const field of numberFields) {
        const numberMotion =
          animateContent &&
          !pageTravel &&
          !schedulePreview &&
          // Only a number's own group fade suppresses its rolling animation.
          // Added totals/source icons must not stop existing clocks rolling.
          !pendingData.has(field.group);
        let current = element.querySelectorAll(field.selector)[field.index];
        if (field.previous && field.previous !== current) {
          for (const attribute of [...field.previous.attributes])
            if (
              attribute.name !== "style" &&
              !current.hasAttribute(attribute.name)
            )
              field.previous.removeAttribute(attribute.name);
          for (const attribute of current.attributes)
            field.previous.setAttribute(attribute.name, attribute.value);
          current.replaceWith(field.previous);
          current = field.previous;
        }
        if (field.selector === ".day-overtime") {
          WorkTimeApp.ui.renderHourMinutes(current, Number(field.minutes), {
            numbers,
            motion: numberMotion,
          });
          continue;
        }
        const duration = field.value.match(/^([+-]?[\d.,]+)( h)$/),
          unit =
            duration &&
            field.selector === ".day-total-hours" &&
            !current.classList.contains("day-planned-hours")
              ? "h"
              : "";
        numbers.set(current, duration ? duration[1] : field.value, {
          suffix: unit ? "" : duration?.[2] || "",
          unit,
          integerDigits: [".day-overtime", ".day-average-value"].includes(
            field.selector,
          )
            ? 2
            : 0,
          reserveSign: [".day-overtime", ".day-average-value"].includes(
            field.selector,
          ),
          animateInitial: false,
          preserveText: true,
          clockParts: field.selector === ".day-time-value",
          motion: numberMotion,
        });
      }
      for (const plan of pendingData.values()) {
        const field = element.querySelector(plan.selector);
        if (field && field !== plan.previous)
          dataMotions.push({ ...plan, field });
        else if (field) {
          // Attribute reconciliation can copy the sampled starting opacity to
          // a retained group. Keep its underlying pose at the resting value:
          // the running effect already owns the visible intermediate frame.
          restoreDataOpacity(field, plan.opacity);
        }
      }
    });
    WorkTimeApp.ui.calendarKeys?.syncMonth(container);
    if (focusDate && document.activeElement !== focused)
      container
        .querySelector(
          '[data-date="' +
            focusDate +
            '"] ' +
            (focusSource ? ".source-toggle" : ".day-select"),
        )
        ?.focus({ preventScroll: true });
    calendarNodes.clear();
    for (const [key, value] of next) calendarNodes.set(key, value);
    calendarMarkup = html;
    calendarAgenda = agenda;
    for (const active of artworkAnimations)
      if (!container.contains(active.card)) stopArtworkAnimation(active);
    for (const field of dataReveals.keys())
      if (!container.contains(field)) stopDataReveal(field);
    for (const active of dataExits)
      if (!container.contains(active.card)) stopDataExit(active);
    for (const { card, snapshot } of exitingData) {
      card.append(snapshot);
      const handle = WorkTimeApp.ui.animationCompat.animate(
        snapshot,
        [{ opacity: Number(snapshot.style.opacity) }, { opacity: 0 }],
        { duration: 220, easing: "ease-out", fill: "both" },
      );
      // Releasing the native fill must expose transparent paint before the
      // snapshot is removed, rather than briefly restoring its starting pose.
      snapshot.style.opacity = "0";
      const active = { card, element: snapshot, handle };
      dataExits.add(active);
      handle.finished.then(() => {
        if (dataExits.has(active)) stopDataExit(active);
      });
    }
    for (const { field, from, duration, opacity } of dataMotions)
      startDataReveal(field, from, duration, opacity);
    if (batchMotion) {
      container.classList.toggle("is-batch-editing", batchMotion.entering);
      playBatchFades(batchComponents, batchMotion);
    }
    weatherLayer.refresh();
    for (const { card, outgoing, entering, opacity } of plannedMotions) {
      const field = entering
        ? card.querySelector(".day-planned-summary")
        : outgoing;
      if (!field) continue;
      if (outgoing) card.append(outgoing);
      const handle = WorkTimeApp.ui.animationCompat.animate(
        field,
        [{ opacity }, { opacity: entering ? 1 : 0 }],
        {
          duration: entering ? 300 : 220,
          easing: entering ? "cubic-bezier(0.22, 1, 0.36, 1)" : "ease-out",
          fill: "backwards",
        },
      );
      const active = { element: field, handle, outgoing: !entering };
      plannedAnimations.set(card, active);
      handle.finished.then(() => {
        if (plannedAnimations.get(card) !== active) return;
        if (active.outgoing) field.remove();
        plannedAnimations.delete(card);
      });
    }
    const artworkPlans = artworkMotions.map(({ card, layers }) => ({
      card,
      layers,
      next: artworkLayers(card),
    }));
    for (const { card, layers, next } of artworkPlans) {
      const timing = {
        duration: WorkTimeApp.ui.motion.calendar.contentDuration,
        easing: WorkTimeApp.ui.motion.calendar.easing,
        fill: "backwards",
      };
      for (const layer of layers) {
        if (!layer.visible) continue;
        const outgoing = document.createElement("span");
        outgoing.className = "calendar-artwork-outgoing";
        outgoing.setAttribute("aria-hidden", "true");
        for (const [property, value] of Object.entries(layer.paint))
          outgoing.style.setProperty(property, value);
        outgoing.style.pointerEvents = "none";
        card.append(outgoing);
        animateArtwork(
          card,
          [{ opacity: layer.paint.opacity }, { opacity: 0 }],
          { ...timing, fill: "both" },
          outgoing,
        );
        // Keep the underlying paint transparent after the native fill ends.
        outgoing.style.opacity = "0";
      }
      for (const layer of next) {
        if (!layer.visible) continue;
        animateArtwork(
          card,
          [{ opacity: 0 }, { opacity: layer.paint.opacity }],
          { ...timing, pseudoElement: layer.pseudo },
        );
      }
    }
  }
  function updateMonthSelection(previous, selected) {
    const container = $("calendar");
    const cell = (date) =>
      date &&
      (calendarNodes.get("DIV:" + date) || calendarNodes.get("BUTTON:" + date));
    const from = cell(previous);
    const to = cell(selected);
    if (
      (previous && from?.element.parentElement !== container) ||
      (selected && to?.element.parentElement !== container)
    )
      return false;
    for (const [entry, pressed] of [
      [from, false],
      [to, true],
    ]) {
      if (!entry) continue;
      entry.element.classList.toggle("selected", pressed);
      entry.element
        .querySelector(":scope > .day-select")
        ?.setAttribute("aria-pressed", String(pressed));
      // A later full render must compare these two cards against their new pose.
      entry.source = null;
    }
    calendarMarkup = null;
    WorkTimeApp.ui.calendarKeys?.syncMonth(
      container,
      to?.element.querySelector(":scope > .day-select"),
    );
    return true;
  }
  return {
    dispose() {
      stopScheduleFade();
      finishBatchFades();
      for (const active of artworkAnimations) stopArtworkAnimation(active);
      for (const field of dataReveals.keys()) stopDataReveal(field);
      for (const active of dataExits) stopDataExit(active);
      clearTimeTransitions($("calendar"));
    },
    updateHTML,
    updateText,
    updateCalendar,
    finishBatchFades,
    updateMonthSelection,
    updateSchedulePreview,
  };
};
