"use strict";
/** Own analysis DOM reconciliation and animation state; the view supplies data and interaction. */
WorkTimeApp.ui.createAnalysisRenderer = function ({
  element: $,
  window,
  onFrame,
}) {
  const phases = {
    exitEnd: 220,
    backgroundStart: 140,
    backgroundSwap: 300,
    backgroundEnd: 500,
    revealStart: 400,
    end: 1100,
    stagger: 300,
  };
  const smooth = (p) => p * p * (3 - 2 * p);
  const easeOut = (p) => 1 - Math.pow(1 - p, 3);
  const feedbackAnimations = new Map();
  function feedback(element, entering = true) {
    feedbackAnimations.get(element)?.cancel();
    feedbackAnimations.delete(element);
    if (!entering || !canAnimate()) return;
    const animation = WorkTimeApp.ui.animationCompat.animate(
      element,
      [
        { opacity: 0, transform: "translateY(3px)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 140, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    );
    feedbackAnimations.set(element, animation);
    animation.finished.then(() => {
      if (feedbackAnimations.get(element) === animation)
        feedbackAnimations.delete(element);
    });
  }
  function stopFeedback() {
    for (const animation of feedbackAnimations.values()) animation.cancel();
    feedbackAnimations.clear();
  }
  let frame = 0,
    revision = 0,
    jobs = [],
    cleanups = [],
    metricCleanups = [],
    textAnimations = [],
    motionStart = 0,
    animateUpdate = false,
    styleSnapshots = new WeakMap(),
    gridRanges = new WeakMap(),
    dateRanges = new WeakMap(),
    enteringRanges = new WeakSet(),
    enteringStreaks = new WeakSet(),
    revealColumns = new Map();
  const canAnimate = () =>
    !window.document.hidden &&
    typeof window.Element.prototype.animate === "function";
  function stopMotion(finish = true, settleMetrics = true) {
    revision++;
    window.cancelAnimationFrame(frame);
    frame = 0;
    if (finish)
      jobs.forEach((job) => {
        if (job.progress < 1) job.paint(1);
      });
    // Natural chart completion must not truncate staggered digits or change
    // their final DOM. Explicit stops/updates release the bounded metric rows.
    if (settleMetrics) {
      WorkTimeApp.ui.numbers.settle($("analysisMetrics"));
      metricCleanups.splice(0).forEach((cleanup) => cleanup());
    }
    jobs = [];
    cleanups.splice(0).forEach((cleanup) => cleanup(finish));
    textAnimations.splice(0).forEach((animation) => animation.cancel());
    delete $("analysisPage").dataset.animating;
  }
  function queue(paint, delay = 100, duration = 400, easing = easeOut) {
    if (!animateUpdate) {
      paint(1);
      return;
    }
    jobs.push({ paint, delay, duration, progress: 0, easing });
    paint(0);
  }
  function runMotion() {
    if (!jobs.length || frame) return;
    const request = ++revision;
    motionStart = window.performance.now();
    let numbersStarted = false;
    $("analysisPage").dataset.animating = "true";
    const tick = (now) => {
      if (request !== revision) return;
      if (!canAnimate() || $("analysisPage").hidden) {
        stopMotion();
        return;
      }
      if (!numbersStarted) {
        WorkTimeApp.ui.numbers.reveal($("analysisMetrics"));
        numbersStarted = true;
      }
      let complete = true;
      for (const job of jobs) {
        const elapsed = Math.max(
          0,
          Math.min(1, (now - motionStart - job.delay) / job.duration),
        );
        if (elapsed !== job.progress) {
          job.paint(job.easing(elapsed));
          job.progress = elapsed;
        }
        if (elapsed < 1) complete = false;
      }
      onFrame();
      if (request !== revision) return;
      if (complete) stopMotion(true, false);
      else frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
  }
  function fadeText(element, text) {
    if (element.textContent === text) return;
    const before = element.cloneNode(true);
    element.textContent = text;
    if (
      !animateUpdate ||
      !before.textContent ||
      element.namespaceURI === "http://www.w3.org/2000/svg"
    )
      return;
    // Outgoing text is decorative and never changes the containing line box.
    before.removeAttribute("id");
    before.setAttribute("aria-hidden", "true");
    before.inert = true;
    before.classList.add("analysis-text-outgoing");
    element.classList.add("analysis-text-changing");
    const incoming = window.document.createElement("span");
    incoming.className = "analysis-text-incoming";
    incoming.textContent = text;
    element.replaceChildren(incoming, before);
    queue(
      (p) => {
        before.style.opacity = String(1 - p);
        incoming.style.opacity = String(p);
      },
      0,
      180,
    );
    cleanups.push(() => {
      element.textContent = text;
      element.classList.remove("analysis-text-changing");
    });
  }
  const keyFor = (element, index) =>
    element.tagName +
    ":" +
    (element.dataset.key ||
      element.dataset.minute ||
      element.dataset.lane ||
      (element.dataset.date ? element.dataset.date.slice(8) : index));
  const isPlaceholder = (value) => value === "-" || value === "—";
  const isCarryLane = (element) =>
    element.matches(".analysis-lane") && element.dataset.lane === "carry";
  function ancestor(element, selector) {
    for (let node = element; node; node = node.parentElement)
      if (node.matches?.(selector)) return node;
    return null;
  }
  const isAxis = (element) =>
    !!ancestor(
      element,
      ".analysis-lane, .analysis-date, .analysis-day, .analysis-longest-band, .analysis-longest-underline",
    );
  const phase = (paint, start, end) => queue(paint, start, end - start, smooth);
  function revealStart(element) {
    const range = ancestor(element, ".analysis-range"),
      ordinal =
        revealColumns.get(range?.dataset.segmentDate || range?.dataset.date) ||
        0;
    return (
      phases.revealStart +
      Math.round(
        phases.stagger *
          Math.max(
            0,
            Math.min(1, ordinal / Math.max(1, revealColumns.size - 1)),
          ),
      )
    );
  }
  function slideCarryLane(element, entering) {
    const from = element.hasAttribute("transform")
      ? Number(
          element
            .getAttribute("transform")
            ?.match(/translate\(0\s+(-?[\d.]+)\)/)?.[1] || 0,
        )
      : entering
        ? -16
        : 0;
    const opacity =
      entering && !element.style.opacity
        ? 0
        : Number(window.getComputedStyle(element).opacity);
    if (!entering) {
      element.dataset.exiting = "true";
      element.setAttribute("aria-hidden", "true");
      element.style.pointerEvents = "none";
    }
    phase(
      (p) => {
        element.setAttribute(
          "transform",
          `translate(0 ${from + ((entering ? 0 : -16) - from) * p})`,
        );
        element.style.opacity = String(
          entering ? opacity + (1 - opacity) * p : opacity * (1 - p),
        );
      },
      phases.backgroundStart,
      phases.backgroundEnd,
    );
    cleanups.push((finish) => {
      if (!entering && finish) element.remove();
      else if (finish) {
        element.removeAttribute("transform");
        element.style.removeProperty("opacity");
      }
    });
  }
  function gridPosition(lane, minute) {
    const cached = gridRanges.get(lane);
    if (cached) {
      const y =
        cached.y0 +
        ((minute - cached.first) / (cached.last - cached.first)) *
          (cached.y1 - cached.y0);
      // New ranges enter beside the closest boundary. Extrapolating an entire
      // day through a narrow morning scale would start ticks far offscreen.
      return Math.max(cached.y0 - 24, Math.min(cached.y1 + 24, y));
    }
    const grids = [
      ...lane.querySelectorAll(":scope > .analysis-grid:not([data-exiting])"),
    ];
    if (grids.length < 2) return null;
    const first = grids[0],
      last = grids.at(-1),
      y0 = Number(first.querySelector("line").getAttribute("y1")),
      y1 = Number(last.querySelector("line").getAttribute("y1"));
    gridRanges.set(lane, {
      first: Number(first.dataset.minute),
      last: Number(last.dataset.minute),
      y0,
      y1,
    });
    return gridPosition(lane, minute);
  }
  function datePosition(container, index) {
    let range = dateRanges.get(container);
    if (!range) {
      const labels = [...container.children].filter((child) =>
        child.matches(".analysis-date:not([data-exiting])"),
      );
      if (labels.length < 2) return null;
      // Only dates after the first column share a width. Keep exact geometry
      // for retained dates and extrapolate entering/exiting month-end dates
      // using the final two columns, never the fixed first column.
      const first = labels.at(-2),
        last = labels.at(-1),
        ordinal = (label) => Number(label.dataset.key.slice(5)),
        position = (label) => Number(label.getAttribute("x")),
        step =
          (position(last) - position(first)) / (ordinal(last) - ordinal(first));
      range = {
        first: ordinal(first),
        start: position(first),
        step,
        width: step,
        dates: new Map(
          labels.map((label) => [ordinal(label), position(label)]),
        ),
        widths: new Map(
          [...container.children]
            .filter((child) =>
              child.matches(".analysis-day:not([data-exiting])"),
            )
            .map((day) => [
              Number(day.dataset.date.slice(8)) - 1,
              Number(day.getAttribute("width")),
            ]),
        ),
      };
      dateRanges.set(container, range);
    }
    return {
      position:
        range.dates.get(index) ??
        range.start + (index - range.first) * range.step,
      width: range.widths.get(index) ?? range.width,
    };
  }
  function moveDateLabel(element, layout, delay, entering) {
    if (!layout) return;
    const index = element.matches(".analysis-day")
        ? Number(element.dataset.date.slice(8)) - 1
        : Number(element.dataset.key.slice(5)),
      position = datePosition(layout, index);
    if (!position) return;
    if (element.matches(".analysis-date")) {
      const x = element.getAttribute("x");
      interpolateAttribute(
        element,
        "x",
        entering ? String(position.position) : x,
        entering ? x : String(position.position),
        delay,
      );
    } else {
      for (const [attribute, value] of [
        ["x", position.position - position.width / 2],
        ["width", position.width],
      ]) {
        const current = element.getAttribute(attribute);
        interpolateAttribute(
          element,
          attribute,
          entering ? String(value) : current,
          entering ? current : String(value),
          delay,
        );
      }
    }
  }

  function interpolateAttribute(element, name, before, after, delay) {
    const pattern = /-?\d*\.?\d+(?:e[-+]?\d+)?/gi;
    const from = String(before).match(pattern)?.map(Number),
      to = String(after).match(pattern)?.map(Number);
    if (
      !from ||
      !to ||
      from.length !== to.length ||
      String(before).replace(pattern, "#") !==
        String(after).replace(pattern, "#")
    ) {
      element.setAttribute(name, after);
      return;
    }
    const paint = (p) => {
      let index = 0;
      element.setAttribute(
        name,
        String(after).replace(pattern, () => {
          const n = index++;
          return String(from[n] + (to[n] - from[n]) * p);
        }),
      );
    };
    if (isAxis(element))
      phase(paint, phases.backgroundStart, phases.backgroundEnd);
    else queue(paint, delay);
  }
  function styleTransition(element, property, before, after, delay) {
    const legend = element.matches(".analysis-legend-conditional"),
      duration = legend ? 220 : 400;
    if (legend) delay = 0;
    if (before === after) {
      element.style.removeProperty(property);
      return;
    }
    if (
      window.CSS.supports("color", before) &&
      window.CSS.supports("color", after)
    ) {
      const paint = (p) =>
        element.style.setProperty(
          property,
          "color-mix(in oklab, " +
            before +
            " " +
            (1 - p) * 100 +
            "%, " +
            after +
            ")",
        );
      if (isAxis(element))
        phase(paint, phases.backgroundStart, phases.backgroundEnd);
      else queue(paint, delay, duration);
    } else if (
      /^-?[\d.]+(?:px)?$/.test(before) &&
      /^-?[\d.]+(?:px)?$/.test(after)
    ) {
      const a = parseFloat(before),
        b = parseFloat(after),
        unit = after.endsWith("px") ? "px" : "";
      const paint = (p) =>
        element.style.setProperty(property, a + (b - a) * p + unit);
      if (isAxis(element))
        phase(paint, phases.backgroundStart, phases.backgroundEnd);
      else queue(paint, delay, duration);
    } else return;
    cleanups.push((finish) => {
      if (finish) element.style.removeProperty(property);
    });
  }
  function isConditionalLegend(container, item) {
    return (
      container.id === "analysisTimelineLegend" &&
      item.dataset.state === "future"
    );
  }
  const legendStyles = ["width", "margin-inline-start", "transform", "opacity"];
  function clearLegendStyles(element) {
    legendStyles.forEach((name) => element.style.removeProperty(name));
  }
  function revealLegend(element, entering) {
    const currentWidth = element.getBoundingClientRect().width,
      savedWidth = element.style.width,
      gap =
        parseFloat(window.getComputedStyle(element.parentElement).columnGap) ||
        0,
      fromWidth = entering ? 0 : currentWidth,
      fromMargin = entering
        ? -gap
        : parseFloat(element.style.marginInlineStart) || 0,
      fromOpacity = entering
        ? 0
        : Number(window.getComputedStyle(element).opacity),
      fromX = entering
        ? 18
        : new window.DOMMatrix(window.getComputedStyle(element).transform).m41;
    element.style.removeProperty("width");
    const width = element.getBoundingClientRect().width;
    element.style.width = savedWidth;
    // Grow the occupied space as well as the mark so adjacent legends move with it.
    queue(
      (p) => {
        element.style.width = fromWidth + (width - fromWidth) * p + "px";
        element.style.marginInlineStart = fromMargin * (1 - p) + "px";
        element.style.transform = `translateX(${fromX * (1 - p)}px)`;
        element.style.opacity = String(fromOpacity + (1 - fromOpacity) * p);
      },
      0,
      220,
    );
    cleanups.push((finish) => {
      if (finish) clearLegendStyles(element);
    });
  }
  function syncNode(
    element,
    target,
    delay = 100,
    inheritedStyleChange = false,
  ) {
    if (
      element.matches?.(".analysis-longest-band, .analysis-longest-underline")
    ) {
      const line = element.matches(".analysis-longest-underline"),
        start = Number(element.getAttribute(line ? "x1" : "x")),
        end = line
          ? Number(element.getAttribute("x2"))
          : start + Number(element.getAttribute("width")),
        targetWidth = line
          ? Number(target.getAttribute("x2")) -
            Number(target.getAttribute("x1"))
          : Number(target.getAttribute("width")),
        offset = Number(
          element
            .getAttribute("transform")
            ?.match(/translate\(([-\d.e+]+)[ ,]/)?.[1] || 0,
        );
      if (
        animateUpdate &&
        targetWidth > 0 &&
        (end === start || enteringStreaks.has(element))
      ) {
        const plot = ancestor(element, ".analysis-plot"),
          left =
            Number(
              plot?.querySelector(".analysis-grid line")?.getAttribute("x1"),
            ) || 0,
          targetStart = Number(target.getAttribute(line ? "x1" : "x")),
          from =
            end > start
              ? start + offset - targetStart
              : left - targetStart - targetWidth;
        // Set the final width before entering the clipped date area. Repeated
        // updates resume the same slide from its current visible position.
        for (const attribute of target.attributes)
          element.setAttribute(attribute.name, attribute.value);
        element.style.removeProperty("opacity");
        enteringStreaks.add(element);
        phase(
          (p) => {
            element.setAttribute("transform", `translate(${from * (1 - p)} 0)`);
          },
          phases.backgroundStart,
          phases.backgroundEnd,
        );
        cleanups.push((finish) => {
          if (!finish) return;
          enteringStreaks.delete(element);
          element.removeAttribute("transform");
        });
        return;
      }
      enteringStreaks.delete(element);
      if (animateUpdate && targetWidth === 0 && end > start) {
        const plot = ancestor(element, ".analysis-plot"),
          left =
            Number(
              plot?.querySelector(".analysis-grid line")?.getAttribute("x1"),
            ) || 0,
          destination = left - end,
          distance = destination - offset,
          fadeDistance = Math.min(24, end - start, Math.abs(distance)),
          opacity = Number(window.getComputedStyle(element).opacity);
        // Preserve the band's geometry until it is invisible. Its underline
        // takes the same path, including when an exit is interrupted.
        phase(
          (p) => {
            const remaining = Math.abs(distance) * (1 - p),
              fade = fadeDistance
                ? Math.max(0, 1 - remaining / fadeDistance)
                : p;
            element.setAttribute(
              "transform",
              `translate(${offset + distance * p} 0)`,
            );
            // Hold opacity until the trailing edge is within 24px of leaving.
            element.style.opacity = String(opacity * (1 - smooth(fade)));
          },
          phases.backgroundStart,
          phases.backgroundEnd,
        );
        cleanups.push((finish) => {
          if (!finish) return;
          for (const attribute of target.attributes)
            element.setAttribute(attribute.name, attribute.value);
          element.removeAttribute("transform");
          element.style.removeProperty("opacity");
        });
        return;
      }
      // Resume a returning band from its currently visible position.
      if (offset) {
        element.setAttribute(line ? "x1" : "x", String(start + offset));
        if (line) element.setAttribute("x2", String(end + offset));
        element.removeAttribute("transform");
      }
    }
    if (element.matches?.(".analysis-rest-bands")) {
      if (!animateUpdate) {
        element.replaceChildren(
          ...[...target.children].map((band) => band.cloneNode(true)),
        );
        return;
      }
      if (!inheritedStyleChange && element.isEqualNode(target)) return;
      // Keep old and new month backgrounds in separate layers: overlaps between
      // their different column widths must never look like a growing band.
      const outgoing = element.cloneNode(false);
      outgoing.setAttribute("class", "analysis-rest-bands-outgoing");
      outgoing.removeAttribute("data-key");
      outgoing.append(...element.childNodes);
      const incoming = [...target.children].map((child) =>
        child.cloneNode(true),
      );
      element.replaceChildren(...incoming, outgoing);
      phase(
        (p) => {
          outgoing.style.opacity = String(1 - p);
        },
        phases.backgroundStart,
        phases.backgroundSwap,
      );
      incoming.forEach((band) => {
        const opacity = Number(window.getComputedStyle(band).opacity);
        // All geometry is final before the first visible frame. Only opacity
        // changes, and every old band is hidden before any new band appears.
        phase(
          (p) => {
            band.style.opacity = String(opacity * p);
          },
          phases.backgroundSwap,
          phases.backgroundEnd,
        );
      });
      cleanups.push((finish) => {
        if (finish) {
          outgoing.remove();
          incoming.forEach((band) => band.style.removeProperty("opacity"));
        }
      });
      return;
    }
    if (element.matches?.(".analysis-plot")) datePosition(element, 0);
    // Freeze the outgoing scale before inserted ticks or attribute animations
    // change its first/last positions during reconciliation.
    if (element.matches?.(".analysis-lane")) gridPosition(element, 0);
    const rangeChanged = element.matches?.(".analysis-range");
    if (animateUpdate && rangeChanged && element.style.opacity) {
      // A date revived during its exit has opacity on the group. Transfer that
      // visible alpha to its marks before removing the old exit layer's style.
      const opacity = Number(window.getComputedStyle(element).opacity);
      for (const mark of element.querySelectorAll(
        ".analysis-connector, .analysis-point, .analysis-point-alternate, .analysis-halo",
      )) {
        const snapshot = styleSnapshots.get(mark),
          value =
            Number(snapshot?.opacity ?? window.getComputedStyle(mark).opacity) *
            opacity;
        mark.style.opacity = String(value);
        styleSnapshots.set(mark, { ...snapshot, opacity: String(value) });
      }
      element.style.removeProperty("opacity");
    }
    if (
      animateUpdate &&
      element.matches?.(
        ".analysis-connector, .analysis-point, .analysis-point-alternate, .analysis-halo",
      ) &&
      (inheritedStyleChange || !element.isEqualNode(target))
    ) {
      const snapshot = styleSnapshots.get(element),
        style = window.getComputedStyle(element),
        properties = ["opacity", "stroke", "fill"],
        beforeStyle = properties.map(
          (name) => snapshot?.[name] ?? style.getPropertyValue(name),
        ),
        before = element.cloneNode(false);
      // Geometry and paint change only at the handoff. Keep this state local
      // to the job so interrupted updates start from the current drawing.
      let appliedSource;
      const applyAttributes = (source) => {
        if (appliedSource === source) return false;
        appliedSource = source;
        for (const attribute of [...element.attributes])
          if (
            attribute.name !== "style" &&
            !source.hasAttribute(attribute.name)
          )
            element.removeAttribute(attribute.name);
        for (const attribute of source.attributes)
          if (
            attribute.name !== "style" &&
            element.getAttribute(attribute.name) !== attribute.value
          )
            element.setAttribute(attribute.name, attribute.value);
        return true;
      };
      const transition = element.style.transition;
      element.style.transition = "none";
      properties.forEach((name) => element.style.removeProperty(name));
      applyAttributes(target);
      const targetStyle = window.getComputedStyle(element),
        afterStyle = properties.map((name) =>
          targetStyle.getPropertyValue(name),
        );
      const entering = enteringRanges.has(ancestor(element, ".analysis-range"));
      const start = revealStart(element);
      // All old dates leave together. New marks use final geometry and a bounded
      // date stagger, with every date completing on the same 1100ms frame.
      queue(
        (p) => {
          const elapsed = p * phases.end,
            incoming = elapsed >= phases.exitEnd,
            visibility = incoming
              ? Math.max(0, (elapsed - start) / (phases.end - start))
              : entering
                ? 0
                : Math.max(0, 1 - elapsed / phases.exitEnd),
            easedVisibility = smooth(visibility),
            values = incoming ? afterStyle : beforeStyle;
          if (applyAttributes(incoming ? target : before)) {
            element.style.setProperty("stroke", values[1]);
            element.style.setProperty("fill", values[2]);
          }
          element.style.setProperty(
            "opacity",
            String(Number(values[0]) * easedVisibility),
          );
        },
        0,
        phases.end,
        (p) => p,
      );
      cleanups.push((finish) => {
        if (transition) element.style.transition = transition;
        else element.style.removeProperty("transition");
        if (finish)
          properties.forEach((name) => element.style.removeProperty(name));
      });
      return;
    }
    if (element.matches?.(".analysis-metric-ratio")) {
      const before = element.getAttribute("aria-label"),
        after = target.getAttribute("aria-label");
      if (
        animateUpdate &&
        before !== after &&
        (isPlaceholder(before) || isPlaceholder(after))
      ) {
        WorkTimeApp.ui.numbers.settle(element);
        const incoming = window.document.createElement("span"),
          outgoing = window.document.createElement("span");
        incoming.className = "analysis-ratio-row";
        outgoing.className = "analysis-ratio-row analysis-ratio-outgoing";
        incoming.setAttribute("aria-hidden", "true");
        outgoing.setAttribute("aria-hidden", "true");
        incoming.append(
          ...[...target.children].map((child) => child.cloneNode(true)),
        );
        for (const numeric of incoming.querySelectorAll(
          ".analysis-metric-value",
        )) {
          const value = numeric.textContent;
          WorkTimeApp.ui.numbers.set(numeric, value, {
            animateInitial: false,
            motion: false,
          });
          numeric.dataset.value = value;
        }
        outgoing.append(...element.childNodes);
        element.setAttribute("aria-label", after);
        element.append(incoming, outgoing);
        // One row carries numerator, SVG divider and denominator. Only the
        // incoming row owns layout; the old placeholder cannot widen it.
        // Match numeric metrics: values enter from above when replacing a dash,
        // and the dash enters from below when the values are cleared.
        const direction = isPlaceholder(before) ? -1 : 1;
        queue((p) => {
          incoming.style.transform = `translateY(${direction * (1 - p) * 100}%)`;
          outgoing.style.transform = `translateY(${-direction * p * 100}%)`;
        }, 0);
        metricCleanups.push(() =>
          element.replaceChildren(...incoming.childNodes),
        );
        return;
      }
    }
    if (element.matches?.(".analysis-metric-value")) {
      element.hidden = target.hidden;
      const value = target.textContent,
        previous = element.dataset.value;
      const rolling =
        animateUpdate && previous !== undefined && previous !== value;
      if (rolling && (isPlaceholder(previous) || isPlaceholder(value))) {
        WorkTimeApp.ui.numbers.settle(element);
        const incoming = window.document.createElement("span"),
          outgoing = window.document.createElement("span");
        incoming.className = "analysis-value-row";
        outgoing.className = "analysis-value-row analysis-value-outgoing";
        outgoing.setAttribute("aria-hidden", "true");
        outgoing.append(...element.childNodes);
        WorkTimeApp.ui.numbers.set(element, value, {
          animateInitial: false,
          motion: false,
        });
        incoming.append(...element.childNodes);
        element.append(incoming, outgoing);
        element.classList.add("analysis-value-rolling");
        element.dataset.value = value;
        const direction = isPlaceholder(previous) ? -1 : 1;
        // Both complete rows use their final alignment from the first frame.
        // Removing the outgoing row cannot resize or reposition the dash.
        queue((p) => {
          incoming.style.transform = `translateY(${direction * (1 - p) * 100}%)`;
          outgoing.style.transform = `translateY(${-direction * p * 100}%)`;
        }, 0);
        metricCleanups.push(() => {
          element.replaceChildren(...incoming.childNodes);
          element.classList.remove("analysis-value-rolling");
        });
        return;
      }
      WorkTimeApp.ui.numbers.set(element, value, {
        animateInitial: false,
        motion: Boolean(rolling),
        deferAnimation: Boolean(rolling),
        retainCompleted: true,
      });
      element.dataset.value = value;
      if (rolling && previous !== value) queue(() => {}, 0);
      return;
    }
    if (!animateUpdate)
      for (const property of [
        "fill",
        "stroke",
        "opacity",
        "--analysis-marker-scale",
        "background-color",
      ])
        element.style.removeProperty(property);
    const styleChanged =
      inheritedStyleChange ||
      ["class", "data-state", "data-active", "data-workday"].some(
        (name) => element.getAttribute(name) !== target.getAttribute(name),
      );
    if (
      element.hasAttribute("data-exiting") &&
      !target.hasAttribute("data-exiting")
    )
      element.style.removeProperty("pointer-events");
    const needsStyle =
      animateUpdate &&
      (styleChanged ||
        element.style.opacity ||
        element.style.fill ||
        element.style.stroke ||
        element.style.getPropertyValue("--analysis-marker-scale"));
    const properties = !needsStyle
      ? []
      : element.matches?.(
            ".analysis-point, .analysis-point-alternate, .analysis-halo, .analysis-connector",
          )
        ? ["fill", "stroke"]
        : element.matches?.(".analysis-date")
          ? ["fill"]
          : element.matches?.(".analysis-marker-shape")
            ? ["opacity"]
            : element.matches?.(".analysis-day, .analysis-legend-conditional")
              ? ["opacity"]
              : element.matches?.(".analysis-grid line")
                ? ["opacity"]
                : [];
    if (element.style.opacity && !properties.includes("opacity"))
      properties.push("opacity");
    const snapshot = styleSnapshots.get(element),
      beforeStyle = properties.some(
        (property) => snapshot?.[property] === undefined,
      )
        ? window.getComputedStyle(element)
        : null,
      oldStyles = properties.map(
        (property) =>
          snapshot?.[property] ?? beforeStyle.getPropertyValue(property),
      );
    for (const attribute of [...element.attributes])
      if (
        !target.hasAttribute(attribute.name) &&
        attribute.name !== "style" &&
        attribute.name !== "open"
      ) {
        if (
          animateUpdate &&
          attribute.name === "transform" &&
          isCarryLane(element)
        ) {
          interpolateAttribute(
            element,
            "transform",
            attribute.value,
            "translate(0 0)",
            delay,
          );
          cleanups.push((finish) => {
            if (finish) element.removeAttribute("transform");
          });
        } else element.removeAttribute(attribute.name);
      }
    for (const attribute of target.attributes) {
      const before = element.getAttribute(attribute.name);
      if (before === attribute.value) continue;
      if (
        [
          "x",
          "y",
          "x1",
          "x2",
          "y1",
          "y2",
          "cx",
          "cy",
          "width",
          "height",
          "d",
          "opacity",
        ].includes(attribute.name) &&
        before !== null
      )
        interpolateAttribute(
          element,
          attribute.name,
          before,
          attribute.value,
          delay,
        );
      else element.setAttribute(attribute.name, attribute.value);
    }
    const saved = properties.map((property) =>
      element.style.getPropertyValue(property),
    );
    properties.forEach((property) => element.style.removeProperty(property));
    const targetStyle = properties.length
        ? window.getComputedStyle(element)
        : null,
      newStyles = properties.map((property) =>
        targetStyle.getPropertyValue(property),
      );
    properties.forEach((property, index) => {
      if (saved[index]) element.style.setProperty(property, saved[index]);
      styleTransition(
        element,
        property,
        oldStyles[index],
        newStyles[index],
        delay,
      );
    });
    if (!target.children.length) {
      fadeText(element, target.textContent);
      return;
    }
    const old = new Map(
      [...element.children]
        .filter(
          (child) =>
            !child.hasAttribute("data-exiting") ||
            isAxis(child) ||
            child.matches(".analysis-range"),
        )
        .map((child, index) => [keyFor(child, index), child]),
    );
    [...target.children].forEach((child, index) => {
      const key = keyFor(child, index),
        existing = old.get(key);
      if (existing) {
        old.delete(key);
        if (element.children[index] !== existing)
          element.insertBefore(existing, element.children[index] || null);
        if (isConditionalLegend(element, child) && existing.style.width) {
          if (animateUpdate) {
            revealLegend(existing, false);
            return;
          }
          clearLegendStyles(existing);
        }
        syncNode(existing, child, delay, styleChanged || rangeChanged);
      } else {
        const added = child.cloneNode(true);
        const startY = added.matches(".analysis-grid")
          ? gridPosition(element, Number(added.dataset.minute))
          : null;
        element.insertBefore(added, element.children[index] || null);
        if (animateUpdate && added.matches(".analysis-rest-bands")) {
          added.replaceChildren();
          syncNode(added, child, delay);
          return;
        }
        if (animateUpdate && added.matches(".analysis-range")) {
          enteringRanges.add(added);
          syncNode(added, child, delay, true);
          return;
        }
        if (animateUpdate && isCarryLane(added)) {
          slideCarryLane(added, true);
          return;
        }
        if (
          animateUpdate &&
          added.matches(".analysis-date, .analysis-day, .analysis-grid")
        ) {
          added.dataset.entering = "true";
          cleanups.push(() => delete added.dataset.entering);
          if (added.matches(".analysis-date, .analysis-day"))
            moveDateLabel(added, element, delay, true);
        }
        if (animateUpdate && startY !== null)
          for (const part of added.children)
            for (const name of part.tagName === "line" ? ["y1", "y2"] : ["y"])
              interpolateAttribute(
                part,
                name,
                String(startY + (name === "y" ? 4 : 0)),
                part.getAttribute(name),
                delay,
              );
        if (
          animateUpdate &&
          added.tagName === "text" &&
          element.matches(".analysis-grid")
        )
          interpolateAttribute(
            added,
            "y",
            String(
              Number(element.querySelector("line").getAttribute("y1")) + 4,
            ),
            child.getAttribute("y"),
            delay,
          );
        // Initialize numeric layers without an initial count-up.
        for (const numeric of [
          added,
          ...added.querySelectorAll(".analysis-metric-value"),
        ])
          if (numeric.matches(".analysis-metric-value"))
            syncNode(numeric, numeric.cloneNode(true), delay);
        if (animateUpdate) {
          if (isConditionalLegend(element, child)) {
            revealLegend(added, true);
            return;
          }
          const opacity = child.hasAttribute("opacity")
            ? Number(child.getAttribute("opacity"))
            : child.matches(".analysis-rest-band, .analysis-legend-conditional")
              ? Number(window.getComputedStyle(added).opacity)
              : child.matches('.analysis-marker-shape[data-active="false"]')
                ? 0
                : child.matches('.analysis-marker-shape[data-state="future"]')
                  ? 0.4
                  : 1;
          const paint = (p) => {
            added.style.opacity = String(p * opacity);
          };
          if (isAxis(added))
            phase(paint, phases.backgroundStart, phases.backgroundEnd);
          else queue(paint, delay);
          cleanups.push((finish) => {
            if (finish) added.style.removeProperty("opacity");
          });
        }
      }
    });
    for (const removed of old.values()) {
      if (animateUpdate && isCarryLane(removed)) {
        slideCarryLane(removed, false);
        continue;
      }
      if (animateUpdate && isConditionalLegend(element, removed)) {
        const width = removed.getBoundingClientRect().width,
          opacity = Number(window.getComputedStyle(removed).opacity),
          gap = parseFloat(window.getComputedStyle(element).columnGap) || 0;
        removed.dataset.exiting = "true";
        removed.setAttribute("aria-hidden", "true");
        queue(
          (p) => {
            removed.style.opacity = String(opacity * (1 - p));
            removed.style.transform = `translateX(${p * 18}px)`;
            removed.style.width = width * (1 - p) + "px";
            removed.style.marginInlineStart = -gap * p + "px";
          },
          0,
          220,
        );
        cleanups.push(() => removed.remove());
        continue;
      }
      if (
        !animateUpdate ||
        (element.namespaceURI !== "http://www.w3.org/2000/svg" &&
          !removed.matches(".analysis-day"))
      ) {
        removed.remove();
        continue;
      }
      removed.dataset.exiting = "true";
      if (removed.matches(".analysis-date, .analysis-day"))
        moveDateLabel(removed, target, delay, false);
      if (removed.matches(".analysis-grid")) {
        const endY = gridPosition(target, Number(removed.dataset.minute));
        if (endY !== null)
          for (const part of removed.children)
            for (const name of part.tagName === "line" ? ["y1", "y2"] : ["y"])
              interpolateAttribute(
                part,
                name,
                part.getAttribute(name),
                String(endY + (name === "y" ? 4 : 0)),
                delay,
              );
      }
      if (removed.tagName === "text" && element.matches(".analysis-grid"))
        interpolateAttribute(
          removed,
          "y",
          removed.getAttribute("y"),
          String(Number(target.querySelector("line").getAttribute("y1")) + 4),
          delay,
        );
      removed.setAttribute("aria-hidden", "true");
      removed.removeAttribute("tabindex");
      removed.style.pointerEvents = "none";
      const opacity = Number(window.getComputedStyle(removed).opacity);
      const paint = (p) => {
        removed.style.opacity = String(opacity * (1 - p));
      };
      if (removed.matches(".analysis-range")) phase(paint, 0, phases.exitEnd);
      else if (isAxis(removed))
        phase(paint, phases.backgroundStart, phases.backgroundEnd);
      else queue(paint, delay);
      cleanups.push((finish) => {
        if (finish) removed.remove();
      });
    }
  }
  function syncMarkup(container, markup, delay = 100) {
    styleSnapshots = new WeakMap();
    gridRanges = new WeakMap();
    dateRanges = new WeakMap();
    if (animateUpdate)
      for (const element of container.querySelectorAll(
        ".analysis-point, .analysis-point-alternate, .analysis-halo, .analysis-connector, .analysis-date, .analysis-day, .analysis-marker-shape, .analysis-rest-band, .analysis-longest-band, .analysis-grid line, .analysis-legend-conditional, [style*='opacity']",
      )) {
        const style = window.getComputedStyle(element);
        styleSnapshots.set(
          element,
          Object.fromEntries(
            [
              "fill",
              "stroke",
              "--analysis-marker-scale",
              "background-color",
              "opacity",
            ].map((property) => [property, style.getPropertyValue(property)]),
          ),
        );
      }
    const target = container.cloneNode(false);
    target.innerHTML = markup;
    // Rank the occupied columns so sparse records start revealing promptly.
    // Midnight continuations share the delay of their visible calendar column.
    revealColumns = new Map(
      [
        ...new Set(
          [...target.querySelectorAll(".analysis-range")].map(
            (range) => range.dataset.segmentDate || range.dataset.date,
          ),
        ),
      ]
        .sort()
        .map((date, index) => [date, index]),
    );
    enteringRanges = new WeakSet();
    syncNode(container, target, delay);
  }

  return {
    feedback,
    stopFeedback,
    stopMotion,
    runMotion,
    syncMarkup,
    canAnimate,
    set animated(value) {
      animateUpdate = value;
    },
  };
};
