export default {
  restore(save, games) {
    return games.nonogramRules.restore(save);
  },
  summarize(save, { values, summary, integer }) {
    return summary(
      "completed",
      values(save.completed).filter((time) => integer(time)).length,
      values(save.drafts).some((draft) =>
        draft?.cells?.some?.((cell) => cell === 1 || cell === 2),
      ),
    );
  },
  achievements(save, { definition, trophies, plain, integer }) {
    const groups = definition?.levelIdsBySize;
    if (save?.version !== 1 || !plain(save.completed) || !groups) return [];
    return trophies
      .filter(({ target }) => {
        const levels = groups[target];
        return (
          levels?.length &&
          levels.every(
            (level) =>
              Object.hasOwn(save.completed, level) &&
              integer(save.completed[level]),
          )
        );
      })
      .map(({ tier }) => tier);
  },
};
