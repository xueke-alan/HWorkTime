"use strict";

class PocketChineseLetter {
  constructor({ sentences, unfinished, labels = {} }, random = Math.random) {
    this.labels = labels;
    this.random = random;
    this.unfinished = new Set(unfinished);
    this.starts = [];
    this.afterWord = new Map();
    this.afterPair = new Map();
    this.endings = new Map();
    this.frequency = new Map();
    this.words = [];
    this.sentence = [];
    this.completed = "";

    const add = (map, key, value) => {
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(value);
    };
    for (const sentence of sentences) {
      const words = sentence.slice(0, -1).split(" ");
      this.starts.push(words[0]);
      this.endings.set(words.slice(-2).join(" "), sentence.at(-1));
      words.forEach((word, index) => {
        this.frequency.set(word, (this.frequency.get(word) ?? 0) + 1);
        if (index) add(this.afterWord, words[index - 1], word);
        if (index > 1) {
          add(this.afterPair, words.slice(index - 2, index).join(" "), word);
        }
      });
    }
  }

  choiceLabel(word) {
    return this.labels[word] ?? word;
  }

  choices() {
    const choices = [];
    const last = this.sentence.at(-1);
    const pair = this.sentence.slice(-2).join(" ");
    const pools = [
      this.afterPair.get(pair) ?? [],
      this.afterWord.get(last) ?? this.starts,
    ];
    for (const pool of pools) {
      let available = pool.filter((word) => !choices.includes(word));
      while (available.length && choices.length < 6) {
        const word = available[Math.floor(this.random() * available.length)];
        choices.push(word);
        available = available.filter((candidate) => candidate !== word);
      }
    }
    return choices;
  }

  append(word) {
    if (this.sentence.length && !this.afterWord.has(this.sentence.at(-1))) {
      this.completed = this.preview();
      this.sentence = [];
    }
    this.words.push(word);
    this.sentence.push(word);
  }

  ending() {
    return this.endings.get(this.sentence.slice(-2).join(" ")) ?? "";
  }

  preview() {
    return (
      this.completed +
      this.sentence.map((word) => this.choiceLabel(word)).join("") +
      this.ending()
    );
  }

  canSend() {
    return this.words.length >= 3;
  }

  score(charismatic) {
    const unique = new Set(this.words);
    let rarity = 0;
    for (const word of unique) {
      const count = this.frequency.get(word);
      if (count <= 2) rarity += 3;
      else if (count <= 5) rarity += 1;
    }
    let score =
      Math.min(this.words.length - 5, 15) +
      Math.min(unique.size / 1.5, 12) +
      Math.min(rarity, 14);
    if (this.ending()) score += 6;
    if (this.unfinished.has(this.words.at(-1))) score -= 30;
    if (charismatic) score += 1;
    return score;
  }

  rating() {
    const score = this.score(App.petDefinition.hasTrait("charismatic"));
    const { awful, bad, medium, good } = App.constants.LETTER_SCORE_RATING;
    const goodThreshold = this.ending() ? 29 : 40;
    if (score >= goodThreshold) return good;
    if (score >= 20) return medium;
    if (score >= 10) return bad;
    return awful;
  }
}

function createPostOfficeLetter() {
  const corpus = PocketHost.words.letterCorpus;
  if (corpus) return new PocketChineseLetter(corpus);

  const generator = new StoryGenerator();
  generator.deserialize(STORIES.a0);
  const scorer = new ChainLetterScorer(generator);
  let text = "";
  return {
    choices: () => generator.getRandomNextWords(text.split(" ").at(-1), 6),
    choiceLabel: (word) => word,
    append(word) {
      text = `${text} ${word}`;
    },
    preview: () => `${text}.`,
    canSend: () => text.split(" ").length > 3,
    rating: () => scorer.rate(scorer.scoreLetter(text)),
  };
}
