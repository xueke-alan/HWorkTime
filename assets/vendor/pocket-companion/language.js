"use strict";
const PocketLanguage = (() => {
  const normalize = (text) => text.trim().replace(/\s+/g, " ").toLowerCase();
  function translator(
    { dictionary = {}, reviewed = {} },
    names = () => [],
    locale = "zh-CN",
  ) {
    const entries = new Map();
    const chinese = locale.startsWith("zh-");
    for (const source of [dictionary, reviewed]) {
      const preserveValues = source === reviewed;
      for (const [label, entry] of Object.entries(source)) {
        const translation = entry?.replace(/▁/g, "");
        if (
          !translation ||
          (!preserveValues && !/[\u3400-\u9fff]/u.test(translation))
        )
          continue;
        entries.set(normalize(label), { translation, preserveValues });
      }
    }
    const words = new Map();
    const patterns = [];
    for (const [key, { translation, preserveValues }] of entries) {
      if (!key.includes("◆")) {
        words.set(key, translation);
        continue;
      }
      const parts = key.split("◆");
      if (
        parts.length !== translation.split("◆").length ||
        !parts.some((p) => /\b[a-z]{2,}\b/.test(p))
      )
        continue;
      const escape = (s) => s.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g, "\\$&");
      patterns.push({
        parts,
        re: new RegExp("^" + parts.map(escape).join("(.+?)") + "$", "i"),
        translation,
        preserveValues,
      });
    }
    patterns.sort((a, b) => b.parts.join("").length - a.parts.join("").length);
    const units = {
      "zh-CN": { d: "天", h: "小时", m: "分钟", s: "秒" },
      "zh-TW": { d: "天", h: "小時", m: "分鐘", s: "秒" },
      "zh-HK": { d: "天", h: "小時", m: "分鐘", s: "秒" },
      ja: { d: "日", h: "時間", m: "分", s: "秒" },
      ko: { d: "일", h: "시간", m: "분", s: "초" },
    }[locale];
    return (value, { letter = false } = {}) => {
      const text = value.trim().replace(/\s+/g, " ");
      if (!/[a-z]/i.test(text) || names().includes(text)) return value;
      let result = words.get(normalize(text));
      const mission = /^(.*?) (\d+) times?\.$/i.exec(text);
      if (!result && mission && words.has(normalize(mission[1]))) {
        const count = {
          ja: "回",
          ko: "회",
          "zh-CN": "次",
          "zh-TW": "次",
          "zh-HK": "次",
        }[locale];
        if (count)
          result =
            words.get(normalize(mission[1])) + " " + mission[2] + " " + count;
      }
      const quantity = /^(★\s*)?(.+?)\s*\(x(\d+|∞)\)$/i.exec(text);
      if (!result && quantity && !names().includes(quantity[2])) {
        const [, marker = "", item, count] = quantity;
        let label = words.get(normalize(item));
        const seed = /^(.+) seeds$/i.exec(item);
        if (!label && seed) {
          const crop = words.get(normalize(seed[1]));
          if (crop && words.has("seeds"))
            label = `${crop}${words.get("seeds")}`;
        }
        if (label) result = `${marker}${label} (×${count})`;
      }
      if (!result && units && /^\d+[dhms](?: \d+[dhms])*$/u.test(text)) {
        result = text.replace(
          /(\d+)([dhms])/g,
          (_, number, unit) => `${number} ${units[unit]}`,
        );
      }
      const clock = /^(\d{1,2}:\d{2})\s*([AP]M)$/i.exec(text);
      if (!result && clock && units) {
        const periods = { ja: ["午前", "午後"], ko: ["오전", "오후"] }[
          locale
        ] ?? ["上午", "下午"];
        result = `${periods[clock[2].toUpperCase() === "AM" ? 0 : 1]} ${clock[1]}`;
      }
      if (!result) {
        for (const { parts, re, translation, preserveValues } of patterns) {
          if (
            !text.toLowerCase().startsWith(parts[0]) ||
            !text.toLowerCase().endsWith(parts.at(-1))
          )
            continue;
          const captures = re.exec(text);
          if (!captures) continue;
          let i = 0;
          result = translation.replace(/◆/g, () => {
            const s = captures[++i];
            return preserveValues || names().includes(s)
              ? s
              : words.get(normalize(s)) || s;
          });
          break;
        }
      }
      // StoryGen composes letters from a Markov word chain. Leave the chain
      // and scoring in English and render its vocabulary only at display time.
      if (letter && chinese && !result && /^[a-z][a-z ’',.!?-]+$/i.test(text)) {
        const tokens = text.match(/[a-z]+(?:[’'][a-z]+)*/gi) || [];
        if (
          tokens.length > 1 &&
          tokens.every((t) => words.has(normalize(t)) || names().includes(t))
        )
          result = text
            .replace(/[a-z]+(?:[’'][a-z]+)*/gi, (t) =>
              names().includes(t) ? t : words.get(normalize(t)),
            )
            .replace(/ +/g, "");
      }
      return result ? value.replace(value.trim(), () => result) : value;
    };
  }
  function install(translate) {
    const attributes = ["title", "aria-label", "placeholder"];
    const updateAttribute = (node, attribute) => {
      const original = node.getAttribute(attribute);
      if (original === null) return;
      const translated = translate(original);
      if (translated !== original) node.setAttribute(attribute, translated);
    };
    const update = (node) => {
      if (node.nodeType === 3) {
        const value = translate(node.nodeValue);
        if (value !== node.nodeValue) node.nodeValue = value;
      } else if (
        node.nodeType === 1 &&
        !["SCRIPT", "STYLE"].includes(node.tagName)
      ) {
        for (const attribute of attributes) updateAttribute(node, attribute);
        if (!["INPUT", "TEXTAREA"].includes(node.tagName))
          for (const child of node.childNodes) update(child);
      }
    };
    update(document.body);
    new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === "characterData") update(record.target);
        else if (record.type === "attributes")
          updateAttribute(record.target, record.attributeName);
        else for (const child of record.addedNodes) update(child);
      }
    }).observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributeFilter: attributes,
    });
  }
  return { translator, install };
})();
