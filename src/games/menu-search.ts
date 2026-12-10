import type { MenuEntry } from "./menu";

function normalize(text: string) {
  return text.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
}

// Only start matches at syllable boundaries, including ones inside a title.
function terms(names: string[], ...readings: string[]) {
  const syllableRuns = new Set<string>();
  const suffixes: string[] = [];
  const initials: string[] = [];
  for (const reading of readings) {
    const syllables = reading.split(" ");
    initials.push(syllables.map((syllable) => syllable[0]).join(""));
    for (let start = 0; start < syllables.length; start++) {
      let run = "";
      for (let end = start; end < syllables.length; end++) {
        run += syllables[end];
        syllableRuns.add(run);
      }
      suffixes.push(run);
    }
  }
  return { names: names.map(normalize), syllableRuns, suffixes, initials };
}

const chess = terms(["棋类", "棋類"], "qi lei");
const cards = terms(["纸牌", "紙牌", "卡牌"], "zhi pai", "ka pai");
const puzzle = terms(["益智"], "yi zhi");
const matching = terms(["消除"], "xiao chu");
const arcade = terms(["街机", "街機"], "jie ji");
const billiards = terms(["台球", "桌球"], "tai qiu", "zhuo qiu");
const categories = { chess, cards, puzzle, matching, arcade, billiards };

export interface MenuSearchTerms {
  names: string[];
  readings: string[];
  categories: (keyof typeof categories)[];
}

const declaredTerms = new WeakMap<
  MenuSearchTerms,
  ReturnType<typeof terms>[]
>();
function matchRank(entry: MenuEntry, displayName: string, query: string) {
  const search = entry.search;
  let groups = search && declaredTerms.get(search);
  if (search && !groups) {
    groups = search.categories.map((name) => categories[name]);
    if (search.names.length || search.readings.length)
      groups.unshift(terms(search.names, ...search.readings));
    declaredTerms.set(search, groups);
  }
  groups ??= [];
  if (displayName === query || groups[0]?.names.includes(query)) return 0;
  if (displayName.includes(query)) return 1;
  for (const group of groups) {
    if (
      group.names.some((name) => name.includes(query)) ||
      group.syllableRuns.has(query) ||
      group.initials.some((initials) => initials.includes(query))
    )
      return 1;
  }
  if (
    groups.some((group) =>
      group.suffixes.some((suffix) => suffix.startsWith(query)),
    )
  )
    return 2;
  return -1;
}

export function searchGames(
  entries: MenuEntry[],
  text: string,
  title: (key: string) => string,
) {
  const query = normalize(text);
  if (!query) return entries;
  const ranked: MenuEntry[][] = [[], [], []];
  for (const entry of entries) {
    const rank = matchRank(entry, normalize(title(entry.nameKey)), query);
    if (rank >= 0) ranked[rank].push(entry);
  }
  return ranked.flat();
}
