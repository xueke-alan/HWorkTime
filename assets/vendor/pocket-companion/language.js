"use strict";
const PocketLanguage = globalThis.PocketLanguage = (() => {
  const normalize = (text) => text.trim().replace(/\s+/g, " ").toLowerCase();
  const storyWordPrefix = "story.word.";
  const storyPhrasePrefix = "story.phrase.";
  const storySentencePrefix = "story.sentence.";
  const petSpeechPrefix = "speech.";
  const escape = (s) => s.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g, "\\$&");
  function petNameResolver({ roots = {}, suffixes = {}, fixed = {} } = {}) {
    const endings = Object.keys(suffixes).sort((a, b) => b.length - a.length);
    const find = (table, name) => Object.hasOwn(table, name) ? table[name] : undefined;
    return (pet, legacyFriend = false) => {
      const name = String(pet?.name ?? "");
      if (pet?.nameOrigin === "fixed") return find(fixed, name) ?? name;
      if (pet?.nameOrigin === "animal") return find(roots, name) ?? name;
      if (pet?.nameOrigin !== "companion" && (pet?.nameOrigin || !legacyFriend))
        return name;
      if (pet?.nameOrigin === "companion") {
        const parts = getGeneratedNameParts(pet);
        if (parts && Object.hasOwn(roots, parts.root) && Object.hasOwn(suffixes, parts.suffix))
          return roots[parts.root] + suffixes[parts.suffix];
      }
      for (const suffix of endings) {
        if (!name.endsWith(suffix)) continue;
        const root = find(roots, name.slice(0, -suffix.length));
        if (root) return root + suffixes[suffix];
      }
      return name;
    };
  }
  function translator(
    { dictionary = {}, reviewed = {} },
    names = () => [],
    locale = "zh-CN",
  ) {
    const entries = new Map();
    for (const source of [dictionary, reviewed]) {
      const preserveValues = source === reviewed;
      for (const [label, entry] of Object.entries(source)) {
        if (
          label.startsWith("story.") ||
          label.startsWith(petSpeechPrefix) ||
          label.startsWith("befriending.")
        )
          continue;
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
      patterns.push({
        parts,
        re: new RegExp(
          "^" +
            parts.map((part) => escape(part).replaceAll(" ", "\\s+")).join("(.+?)") +
            "$",
          "is",
        ),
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
    return (value, { protectExactName = true, context } = {}) => {
      const original = value.trim();
      const text = original.replace(/\s+/g, " ");
      if (
        !/[a-z]/i.test(text) ||
        (protectExactName &&
          names().some((name) => name === original || name === text))
      )
        return value;
      const key = normalize(text);
      let result =
        (context && words.get(`${context}.${key}`)) || words.get(key);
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
      if (!result && quantity && (!protectExactName || !names().includes(quantity[2]))) {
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
          // Match flexible spacing in the template while keeping each inserted value intact.
          const captures = re.exec(original);
          if (!captures || captures.slice(1).some((capture) => !capture.trim()))
            continue;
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
      return result ? value.replace(original, () => result) : value;
    };
  }

  function petSpeechRenderer(reviewed = {}) {
    const entry = (group, key) => reviewed[`${petSpeechPrefix}${group}.${key}`];
    const actionFrame = entry("frame", "action");
    const roleFrame = entry("frame", "role");
    // Templates can select a Korean particle based on the final syllable.
    const render = (template, parts) =>
      template.replace(
        /\{(subject|action|role|topic)(?::([^/{}]+)\/([^{}]+))?\}/g,
        (_, slot, withFinal, withoutFinal) => {
          const text = parts[slot];
          if (!withFinal) return text;
          const last = text.charCodeAt(text.length - 1);
          const hasFinal =
            last >= 0xac00 && last <= 0xd7a3 && (last - 0xac00) % 28 !== 0;
          return text + (hasFinal ? withFinal : withoutFinal);
        },
      );
    return (words) => {
      const topic = entry("topic", words.at(-1));
      if (topic && words.length === 2) {
        const question = entry("question", words[0]);
        if (question) return render(question, { topic });
      } else if (topic) {
        const subject = entry("subject", words[0]);
        const action = entry("action", words[1]);
        const role = entry("role", words[1]);
        if (subject && action && actionFrame)
          return render(actionFrame, {
            subject,
            action: render(action, { topic }),
          });
        if (subject && role && roleFrame)
          return render(roleFrame, { subject, role, topic });
      }
      return words.join(" ");
    };
  }

  function storyInterpreter(phrases, frames, glossary, locale) {
    const slot = /\{(who|thing|place|clause)\}/g;
    const rules = [...frames]
      .map(([pattern, translation]) => ({
        pattern: new RegExp(
          "^" +
            pattern
              .split(slot)
              .map((part, i) => (i % 2 ? `(?<${part}>.+?)` : escape(part)))
              .join("") +
            "$",
          "di",
        ),
        translation,
        specificity: pattern.replace(slot, "").length,
      }))
      .sort((a, b) => b.specificity - a.specificity);
    const phrasePattern = new RegExp(
      `(?<![\\p{L}\\p{N}_’'-])(?:${[...phrases.keys()]
        .sort((a, b) => b.length - a.length)
        .map(escape)
        .join("|")})(?![\\p{L}\\p{N}_’'-])`,
      "giu",
    );
    const pronouns = new Set(["i", "you", "he", "she", "we", "they", "it"]);
    const ending =
      locale.startsWith("zh-") || locale === "ja"
        ? { ".": "。", "?": "？", "!": "！" }
        : {};

    return (line, names) => {
      const original = line.trim();
      const tokens = original.replace(/[’]/g, "'").replace(/\s+/g, " ");
      const [, body, mark] = /^(.*?)([.?!]?)$/u.exec(tokens);
      const protectedPhrase = (value) =>
        names.some(({ contains }) => contains.test(value));
      const resolvePhrase = (value) => {
        const key = normalize(value);
        return protectedPhrase(value) ? value : phrases.get(key);
      };
      const translate = (value, depth = 0) => {
        for (const rule of rules) {
          const match = rule.pattern.exec(value);
          if (!match) continue;
          // Leave the literal part of the template alone if it matches a name.
          const fixed = [
            ...Object.values(match.indices.groups ?? {}),
          ].reduceRight(
            (rest, [start, end]) =>
              rest.slice(0, start) + " " + rest.slice(end),
            value,
          );
          if (protectedPhrase(fixed)) continue;
          const values = {};
          for (const [role, capture] of Object.entries(match.groups ?? {})) {
            const key = normalize(capture);
            const phrase = resolvePhrase(capture);
            if (role === "who") {
              values[role] = names.some(({ whole }) => whole.test(capture))
                ? capture
                : pronouns.has(key)
                  ? glossary.get(key)?.split("／")[0]
                  : undefined;
            } else if (role === "clause") {
              values[role] = depth === 0 ? translate(capture, 1) : phrase;
            } else {
              values[role] =
                phrase ?? glossary.get(key.replace(/^(?:an? |the )/, ""));
            }
          }
          if (Object.values(values).some((part) => !part)) continue;
          return rule.translation.replace(
            /\{(\w+)(?::([^/}]+)\/([^}]+))?\}/g,
            (_, role, closed, open) => {
              const part = values[role];
              if (!closed) return part;
              const code = part.charCodeAt(part.length - 1) - 0xac00;
              return (
                part + (code >= 0 && code < 11172 && code % 28 ? closed : open)
              );
            },
          );
        }
        return resolvePhrase(value);
      };
      const full = translate(body);
      if (full && full !== body) return full + (ending[mark] ?? mark);
      const protectedRanges = names.flatMap(({ contains }) =>
        Array.from(tokens.matchAll(new RegExp(contains, "giu")), (match) => [
          match.index,
          match.index + match[0].length,
        ]),
      );
      const partial = tokens.replace(phrasePattern, (phrase, index) =>
        protectedRanges.some(
          ([start, end]) => index < end && index + phrase.length > start,
        )
          ? phrase
          : phrases.get(normalize(phrase)),
      );
      return partial === tokens ? original : partial;
    };
  }

  function storyRenderer(reviewed = {}, names = () => [], locale = "en") {
    const entries = Object.entries(reviewed);
    const select = (prefix) =>
      new Map(
        entries
          .filter(([key]) => key.startsWith(prefix))
          .map(([key, meaning]) => [key.slice(prefix.length), meaning]),
      );
    const glossary = select(storyWordPrefix);
    const phrases = select(storyPhrasePrefix);
    const frames = select(storySentencePrefix);
    const interpret =
      frames.size || phrases.size
        ? storyInterpreter(phrases, frames, glossary, locale)
        : null;
    const storyWord = /([\p{L}\p{M}\p{N}_]+(?:[’'\-][\p{L}\p{M}\p{N}_]+)*)/gu;
    return (
      element,
      value,
      { sentence = false, protectedText = [], speakers = [] } = {},
    ) => {
      const text = String(value);
      const characters = [...names(), ...speakers].filter(Boolean).map(String);
      element.setAttribute("translate", "no");
      element.classList.add("pocket-story-text");
      element.replaceChildren();
      if (sentence && interpret) {
        const protectedNames = characters.map((name) => {
          const pattern = escape(name.replaceAll("’", "'"));
          return {
            contains: new RegExp(
              `(?<![\\p{L}\\p{N}_])${pattern}(?![\\p{L}\\p{N}_])`,
              "iu",
            ),
            whole: new RegExp(`^${pattern}$`, "iu"),
          };
        });
        const lines = text.split(/\r?\n/u);
        const translated = lines.map((line) => interpret(line, protectedNames));
        if (translated.some((line, index) => line !== lines[index].trim())) {
          element.append(text);
          const meaning = element.ownerDocument.createElement("small");
          meaning.className = "pocket-story-sentence";
          meaning.lang = locale;
          meaning.textContent = translated.join("\n");
          element.append(meaning);
          return;
        }
      }
      const protectedWords = new Set(
        [...characters, ...protectedText]
          .filter(Boolean)
          .flatMap((entry) => String(entry).match(storyWord) ?? [])
          .map(normalize),
      );
      for (const [index, part] of text.split(storyWord).entries()) {
        element.append(part);
        if (index % 2 === 0) continue;
        const key = normalize(part);
        const meaning = glossary.get(key);
        if (!meaning || protectedWords.has(key)) continue;
        const hint = element.ownerDocument.createElement("small");
        hint.className = "pocket-story-word-meaning";
        hint.textContent = ` (${meaning})`;
        element.append(hint);
      }
    };
  }

  function dialogPages(text, translate) {
    const paragraph = document.createElement("template");
    return text.split(/<br\s*\/?>/i).flatMap((line) => {
      paragraph.innerHTML = translate(line);
      const label = paragraph.content.textContent.trim().replace(/\s+/g, " ");
      // Unspaced East Asian text needs a character limit to fit the dialog.
      if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(label))
        return label.match(/.{1,28}/gu) ?? [];
      return label.match(/\S+(?: \S+){0,7}/g) ?? [];
    });
  }

  function install(translate) {
    const attributes = ["title", "aria-label", "placeholder"];
    const updateAttribute = (node, attribute) => {
      if (node.closest('[translate="no"]')) return;
      const original = node.getAttribute(attribute);
      if (original === null) return;
      const translated = translate(original);
      if (translated !== original) node.setAttribute(attribute, translated);
    };
    const update = (node) => {
      const element = node.nodeType === 1 ? node : node.parentElement;
      if (element?.closest('[translate="no"]')) return;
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
  return {
    petNameResolver,
    translator,
    petSpeechRenderer,
    storyRenderer,
    dialogPages,
    install,
  };
})();
