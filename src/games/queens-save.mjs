export default {
  restore(save, games) {
    return games.queensRules.restore(save);
  },
  summarize(save, { values, summary, integer }) {
    return summary(
      "completed",
      values(save.completed).filter((best) => integer(best?.elapsed)).length,
      values(save.drafts).some((draft) =>
        draft?.cells?.some?.((cell) => cell === 1 || cell === 2),
      ),
    );
  },
};
