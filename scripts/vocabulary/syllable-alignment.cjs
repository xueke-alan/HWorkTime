"use strict";

const spellingRules = Object.entries({
  b: "b bb",
  p: "p pp",
  t: "t tt ed",
  d: "d dd ed",
  k: "c k ck ch cc q qu",
  ɡ: "g gg gh",
  f: "f ff ph gh",
  v: "v ve f",
  θ: "th",
  ð: "th",
  s: "s ss c ce",
  z: "z zz s se",
  ʃ: "sh ch sch ti ci si",
  ʒ: "s ge si",
  tʃ: "ch tch",
  dʒ: "j g dg dge ge",
  m: "m mm mb",
  n: "n nn kn pn gn",
  ŋ: "ng n",
  l: "l ll le",
  ɹ: "r rr wr rh",
  w: "w wh u",
  j: "y i",
  h: "h wh",
  ks: "x",
  kw: "qu",
  ɡz: "x",
  ŋɡ: "ng",
  ju: "u ew eu",
  jʊ: "u",
  æ: "a",
  ɑ: "o a ar al ah",
  ɒ: "o a ou",
  ɔ: "o aw au al or oor",
  ʌ: "u o ou",
  ə: "a e i o u ou ar er ir or ur",
  ɚ: "er ar or re ur",
  ɝ: "er ir ur ear wor",
  ɜ: "er ir ur ear wor",
  ɪ: "i y e ui",
  i: "e ee ea ie ei i y ey",
  ɛ: "e ea ai a",
  ʊ: "u oo ou",
  u: "u oo ou ew ue o",
  ɐ: "u o",
  aɪ: "i y ie igh uy",
  eɪ: "a ai ay ei ey eigh ea",
  ɔɪ: "oi oy",
  oʊ: "o oa oe ow",
  əʊ: "o oa oe ow",
  aʊ: "ou ow",
  ɔɹ: "or ore oor",
  ɑɹ: "ar",
  ɛɹ: "ar air are ear er",
  ɪɹ: "ear eer ire er",
  ʊɹ: "our ure",
  ɪə: "ear eer ere",
  eə: "air are ear ere",
  ɛə: "air are ear ere",
  ʊə: "ure our",
  əl: "le al el ol ul",
  ən: "en an on in un",
  əɹ: "ar er or ur re",
}).map(([phones, spellings]) => [phones, spellings.split(" ")]);

// Ends of spelling slices that can express the whole spoken syllable.
function alignedEnds(word, start, phones, final) {
  const seen = new Set();
  const ends = new Set();
  const visit = (letter, sound) => {
    const key = `${letter}:${sound}`;
    if (seen.has(key)) return;
    seen.add(key);
    if (sound === phones.length) {
      if (letter > start) ends.add(letter);
      if (final && letter === word.length - 1 && word[letter] === "e")
        ends.add(word.length);
      if (
        !final &&
        /[bcdfghjklmnpqrstvwxyz]/u.test(word[letter] ?? "") &&
        word[letter] === word[letter + 1]
      )
        ends.add(letter + 1);
      return;
    }
    // Preserve a written hyphen with the part to its left when it is a boundary.
    if (word[letter] === "-") visit(letter + 1, sound);
    for (const [sequence, spellings] of spellingRules) {
      if (!phones.startsWith(sequence, sound)) continue;
      for (const spelling of spellings) {
        if (word.startsWith(spelling, letter))
          visit(letter + spelling.length, sound + sequence.length);
      }
    }
  };
  visit(start, 0);
  return [...ends].map((end) => (word[end] === "-" ? end + 1 : end));
}

function spellingBreaks(word, syllables, limit = 8) {
  const memo = new Map();
  const walk = (index, start) => {
    if (index === syllables.length) return start === word.length ? [[]] : [];
    const key = `${index}:${start}`;
    if (memo.has(key)) return memo.get(key);
    const last = index === syllables.length - 1;
    const results = [];
    for (const end of new Set(
      alignedEnds(word, start, syllables[index], last),
    )) {
      if (last !== (end === word.length)) continue;
      for (const breaks of walk(index + 1, end)) {
        results.push(last ? breaks : [end, ...breaks]);
        if (results.length >= limit) break;
      }
      if (results.length >= limit) break;
    }
    memo.set(key, results);
    return results;
  };
  return walk(0, 0);
}

module.exports = { spellingBreaks };
