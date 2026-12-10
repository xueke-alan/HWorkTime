export default {
  restore(save, games) {
    return games.shikakuRules.restore(save);
  },
  summarize(save, { values, summary }) {
    return summary(
      "completed",
      values(save.completed).filter((done) => done === true).length,
      values(save.drafts).some((draft) => Array.isArray(draft) && draft.length),
    );
  },
};
