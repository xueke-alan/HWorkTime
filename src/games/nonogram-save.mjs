const trophyRevision = 2;

export default {
  restore(save, games) {
    return games.nonogramRules.restore(save);
  },
  summarize(save, { definition, summary, integer }) {
    const ids = Object.values(definition?.levelIdsBySize ?? {}).flat();
    return summary(
      "completed",
      ids.filter((id) => integer(save.completed?.[id])).length,
      ids.some((id) =>
        save.drafts?.[id]?.cells?.some?.((cell) => cell === 1 || cell === 2),
      ),
    );
  },
  trophyState(save, { definition, trophies, plain, integer }) {
    const groups = definition?.levelIdsBySize;
    const completed =
      save?.version === 1 && plain(save.completed) ? save.completed : {};
    const achievements = trophies
      .filter(({ target }) => {
        const ids = groups?.[target];
        return ids?.length && ids.every((id) => integer(completed[id]));
      })
      .map(({ tier }) => tier);
    // Date records from the old catalog follow their puzzle group.
    const savedDates = save?.achievementDates;
    const dates =
      save?.trophyRevision === trophyRevision
        ? savedDates
        : { silver: savedDates?.bronze, gold: savedDates?.gold };
    const achievementDates = Object.fromEntries(
      achievements.map((tier) => [tier, dates?.[tier]]),
    );
    return { trophyRevision, achievements, achievementDates };
  },
};
