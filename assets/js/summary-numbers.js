/* Numeric views pass values and formatting directly to this component. */
(() => {
  "use strict";
  let previous = new WeakMap();
  const history = new Map(),
    active = new Map(),
    cleanup = new Set();
  let disposed = true;
  let cleanupTimer = null,
    cleanupIdle = null;
  function cancelCleanup() {
    clearTimeout(cleanupTimer);
    cleanupTimer = null;
    if (cleanupIdle !== null) globalThis.cancelIdleCallback(cleanupIdle);
    cleanupIdle = null;
  }
  function scheduleCleanup() {
    if (!cleanup.size || cleanupTimer !== null || cleanupIdle !== null) return;
    // Let the terminal animation frame paint before touching any digit DOM.
    cleanupTimer = setTimeout(() => {
      cleanupTimer = null;
      if (typeof globalThis.requestIdleCallback === "function")
        cleanupIdle = globalThis.requestIdleCallback(flushCleanup, {
          timeout: 250,
        });
      else flushCleanup();
    }, 32);
  }
  function flushCleanup(deadline) {
    cleanupIdle = null;
    let count = 0;
    for (const track of cleanup) {
      if (count && (count >= 16 || (deadline && deadline.timeRemaining() < 2)))
        break;
      finish(track);
      count++;
    }
    scheduleCleanup();
  }
  function complete(track) {
    const entry = active.get(track);
    if (!entry || entry.finished) return;
    entry.finished = true;
    track.removeEventListener("animationend", entry.end);
    track.removeEventListener("animationcancel", entry.end);
    clearTimeout(entry.timer);
    // Small persistent clocks can keep their clipped outgoing row until the
    // next update/settle, avoiding a second DOM/style change after the roll.
    if (entry.retainCompleted) return;
    // CSS already exposes the resting state. Cleanup must not share its frame.
    cleanup.add(track);
    scheduleCleanup();
  }
  function finish(track) {
    const entry = active.get(track);
    if (!entry) return;
    track.removeEventListener("animationend", entry.end);
    track.removeEventListener("animationcancel", entry.end);
    clearTimeout(entry.timer);
    track.style.removeProperty("animation-play-state");
    track.style.removeProperty("--number-start");
    // The final digit always occupies its resting line. Only the absolutely
    // positioned outgoing digit is removed; layout and paint origin stay fixed.
    entry.outgoing?.remove();
    track.classList.remove(
      "number-roll-up",
      "number-roll-down",
      "number-sign-in",
      "number-sign-out",
    );
    active.delete(track);
    cleanup.delete(track);
    if (!cleanup.size) cancelCleanup();
  }
  function start(track) {
    const entry = active.get(track);
    if (!entry || entry.finished || entry.timer !== null) return;
    track.style.animationPlayState = "running";
    entry.timer = setTimeout(() => complete(track), entry.duration + 100);
  }
  function paintedDigits(tracks) {
    const digits = new Map();
    for (const track of tracks) {
      const entry = active.get(track);
      if (
        !entry ||
        entry.slot === undefined ||
        entry.finished ||
        entry.timer === null ||
        typeof track.getBoundingClientRect !== "function"
      )
        continue;
      const row = track.firstElementChild;
      const slot = track.parentElement?.getBoundingClientRect();
      if (!row || !slot?.height) continue;
      const incoming = row.getBoundingClientRect().top - slot.top;
      const outgoing = entry.outgoing
        ? entry.outgoing.getBoundingClientRect().top - slot.top
        : Infinity;
      const useIncoming = Math.abs(incoming) <= Math.abs(outgoing);
      digits.set(entry.slot, {
        text: useIncoming ? entry.text : entry.before,
        offset: (100 * (useIncoming ? incoming : outgoing)) / slot.height,
      });
    }
    return digits;
  }
  function set(
    element,
    value,
    {
      decimals = null,
      suffix = "",
      unit = "",
      placeholder = "—",
      key,
      animateInitial = true,
      animateWhole = false,
      animateWholeOnLengthChange = false,
      preserveText = false,
      clockParts = false,
      retainCompleted = false,
      integerDigits = 0,
      retainIntegerWidth = false,
      digitAlign = "right",
      reserveSign = false,
      motion = true,
      deferAnimation = false,
    } = {},
  ) {
    if (disposed) return;
    element.classList.toggle("summary-number-value", Boolean(unit));
    const number =
      value === null
        ? null
        : decimals === null
          ? typeof value === "number"
            ? WorkTimeApp.i18n.number(value, {
                useGrouping: false,
                maximumFractionDigits: 20,
              })
            : String(value)
          : WorkTimeApp.i18n.number(value, {
              useGrouping: false,
              minimumFractionDigits: decimals,
              maximumFractionDigits: decimals,
            });
    const raw = number === null ? placeholder : number + suffix;
    const old = previous.get(element);
    const signature = JSON.stringify([
      raw,
      unit,
      animateWhole,
      animateWholeOnLengthChange,
      preserveText,
      clockParts,
      retainCompleted,
      integerDigits,
      retainIntegerWidth,
      digitAlign,
      reserveSign,
    ]);
    if (old?.signature === signature) return;
    const tracks = element.querySelectorAll(
      ".summary-number-track, .summary-number-sign",
    );
    const painted =
      motion && !document.hidden ? paintedDigits(tracks) : new Map();
    for (const track of tracks) finish(track);
    const oldValue =
      old?.number ?? (key === undefined ? undefined : history.get(key)) ?? "0";
    const integerWidth = retainIntegerWidth
      ? Math.max(
          integerDigits,
          old?.integerWidth || 0,
          number?.match(/^[+-]?(\d+)/)?.[1].length || 0,
        )
      : integerDigits;
    previous.set(element, { signature, number, integerWidth });
    if (key !== undefined) history.set(key, number);
    if (number === null) element.textContent = placeholder;
    else {
      const wrapper = document.createElement("span");
      wrapper.className = "summary-number";
      const accessible = document.createElement("span");
      accessible.className = "summary-number-accessible";
      accessible.textContent = raw;
      const visual = document.createElement("span");
      visual.className = "summary-number-visual";
      if (!preserveText) visual.setAttribute("aria-hidden", "true");
      const decimal = WorkTimeApp.i18n.decimalSeparator;
      const oldDot = oldValue.includes(decimal)
        ? oldValue.indexOf(decimal)
        : oldValue.length;
      const newDot = number.includes(decimal)
        ? number.indexOf(decimal)
        : number.length;
      // ISO dates sort chronologically as strings; ordinary values sort numerically.
      const decreasing =
        Number.isNaN(Number(number.replace(decimal, "."))) ||
        Number.isNaN(Number(oldValue.replace(decimal, ".")))
          ? number < oldValue
          : Number(number.replace(decimal, ".")) <
            Number(oldValue.replace(decimal, "."));
      const animate =
        motion &&
        !WorkTimeApp.i18n.changing &&
        !document.hidden &&
        (animateInitial || old?.number != null) &&
        oldValue !== number;
      const rollWhole =
        animateWhole ||
        (animate &&
          animateWholeOnLengthChange &&
          old?.number != null &&
          oldValue.length !== number.length);
      const pending = [];
      const leadingNumber = number.match(/^([+-]?)(\d+)/);
      const oldLeadingNumber = oldValue.match(/^([+-]?)(\d+)/);
      const padding =
        !rollWhole && retainIntegerWidth && leadingNumber
          ? Math.max(0, integerWidth - leadingNumber[2].length)
          : 0;
      if (!rollWhole && leadingNumber) {
        for (
          let count = leadingNumber[2].length;
          !retainIntegerWidth && count < integerDigits;
          count++
        ) {
          const spacer = document.createElement("span");
          spacer.className = "summary-number-spacer";
          spacer.setAttribute("aria-hidden", "true");
          visual.append(spacer);
        }
        if (reserveSign) {
          const sign = document.createElement("span");
          sign.className = "summary-number-sign";
          const before = oldLeadingNumber?.[1] || "";
          const after = leadingNumber[1];
          sign.textContent = after || before || "-";
          sign.dataset.numberSignHidden = String(!after);
          if (animate && Boolean(before) !== Boolean(after)) {
            sign.classList.add(after ? "number-sign-in" : "number-sign-out");
            const end = (event) => {
              if (event.target === sign) complete(sign);
            };
            sign.addEventListener("animationend", end);
            sign.addEventListener("animationcancel", end);
            sign.style.animationPlayState = "paused";
            active.set(sign, {
              end,
              timer: null,
              duration: 240,
              retainCompleted,
            });
            pending.push(sign);
          }
          visual.append(sign);
        }
      }
      // Hours and minutes share two fixed-width slots. A single placeholder
      // letter stays centered as it rolls into or out of its two-digit value.
      const clock =
        clockParts && !rollWhole && /^(?:\d{2}:\d{2}|H:M)$/.test(number);
      const digits = rollWhole
        ? [number]
        : clock
          ? number.split(/(:)/)
          : [...number];
      const oldClock = clock ? oldValue.split(/(:)/) : [];
      const rollingDigits = clock ? /[\dHM]/ : /[\d_]/;
      // Keep missing columns on the side required by the view's alignment.
      // Accessible text still contains only the formatted number.
      if (padding) {
        const blanks = Array(padding).fill("");
        if (digitAlign === "left") digits.push(...blanks);
        else digits.splice(leadingNumber[1].length, 0, ...blanks);
      }
      for (const [index, digit] of digits.entries()) {
        if (reserveSign && index === 0 && leadingNumber?.[1]) continue;
        // Clock placeholders occupy digit columns and roll into filled times.
        if (!rollWhole && digit !== "" && !rollingDigits.test(digit)) {
          const punctuation = document.createElement("span");
          if (clock && digit === ":")
            punctuation.className = "summary-number-clock-separator";
          punctuation.textContent = digit === " " ? "\u00a0" : digit;
          visual.append(punctuation);
          continue;
        }
        const numberIndex = index - (digitAlign === "left" ? 0 : padding);
        const oldIndex =
          digitAlign === "left"
            ? numberIndex -
              (leadingNumber?.[1].length || 0) +
              (oldLeadingNumber?.[1].length || 0)
            : numberIndex < newDot
              ? oldDot - (newDot - numberIndex)
              : oldDot + (numberIndex - newDot);
        const slot = rollWhole
          ? "whole"
          : clock
            ? `clock:${index}`
            : numberIndex;
        const sample = painted.get(rollWhole || clock ? slot : oldIndex);
        const before =
          sample?.text ??
          (rollWhole
            ? oldValue
            : clock
              ? oldClock[index] || ""
              : /[\d_]/.test(oldValue[oldIndex] || "")
                ? oldValue[oldIndex]
                : retainIntegerWidth
                  ? ""
                  : "0");
        const column = document.createElement("span");
        column.className = "summary-number-column";
        if (clock) column.classList.add("summary-number-clock-part");
        if (rollWhole) column.classList.add("summary-number-word");
        const track = document.createElement("span");
        track.className = "summary-number-track";
        const row = (text) => {
          const item = document.createElement("span");
          item.className = "summary-number-digit";
          if (text === "H" || text === "M")
            item.classList.add("summary-number-placeholder");
          // Empty blocks use their bottom edge as a baseline. Keep a text line
          // even for blank slots so adjacent digits never jump vertically.
          item.textContent = text || "\u00a0";
          return item;
        };
        const finalRow = row(digit);
        const changesDigit = before !== digit;
        if (
          animate &&
          (changesDigit || (sample && Math.abs(sample.offset) > 1))
        ) {
          track.classList.add(
            decreasing ? "number-roll-down" : "number-roll-up",
          );
          const delay = Math.min(pending.length * 12, 48);
          track.style.setProperty("--number-delay", delay + "ms");
          if (sample)
            track.style.setProperty(
              "--number-start",
              `${(changesDigit ? (decreasing ? -100 : 100) : 0) + sample.offset}%`,
            );
          track.append(finalRow);
          let outgoing;
          if (changesDigit) {
            outgoing = row(before);
            if (preserveText) {
              outgoing.textContent = "";
              outgoing.dataset.numberBefore = before;
              outgoing.setAttribute("aria-hidden", "true");
            }
            outgoing.classList.add("summary-number-outgoing");
            track.append(outgoing);
          }
          const end = (event) => {
            if (event.target === track) complete(track);
          };
          track.addEventListener("animationend", end);
          track.addEventListener("animationcancel", end);
          track.style.animationPlayState = "paused";
          active.set(track, {
            end,
            outgoing,
            slot,
            text: digit,
            before,
            timer: null,
            duration: 400 + delay,
            retainCompleted,
          });
          pending.push(track);
        } else track.append(finalRow);
        column.append(track);
        visual.append(column);
      }
      if (suffix) {
        const label = document.createElement("span");
        label.textContent = suffix;
        label.style.whiteSpace = "pre";
        visual.append(label);
      }
      if (!preserveText) wrapper.append(accessible);
      wrapper.append(visual);
      element.replaceChildren(wrapper);
      // The final row owns layout; the outgoing row never contributes geometry.
      if (
        !deferAnimation &&
        !document.documentElement.classList.contains("app-loading")
      )
        pending.forEach(start);
    }
    if (unit) {
      const label = document.createElement("small");
      label.textContent = unit;
      element.append(label);
    }
  }
  function reveal(root) {
    if (document.hidden) return settle();
    for (const track of active.keys())
      if (!(root instanceof Element) || root.contains(track)) start(track);
  }
  function settle(root) {
    for (const track of [...active.keys()])
      if (!(root instanceof Element) || root.contains(track)) finish(track);
  }
  function visibilityChanged() {
    if (document.hidden) settle();
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    settle();
    history.clear();
    previous = new WeakMap();
    document.removeEventListener("visibilitychange", visibilityChanged);
  }
  function mount() {
    if (!disposed) return;
    disposed = false;
    document.addEventListener("visibilitychange", visibilityChanged);
  }
  WorkTimeApp.ui.numbers = { set, reveal, settle, mount, dispose };
  mount();
})();
