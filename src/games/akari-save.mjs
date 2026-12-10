export default {
  restore(save, games) {
    return games.akariRules.restore(save);
  },
  summarize(save, { values, summary }) {
    return summary(
      "completed",
      values(save.completed).filter((done) => done === true).length,
      values(save.drafts).some(
        (draft) =>
          Array.isArray(draft) &&
          draft.some((cell) => cell === 1 || cell === 2),
      ),
    );
  },
};
