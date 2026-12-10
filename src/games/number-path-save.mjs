export default {
  restore(save, games) {
    return games.numberPathRules.restore(save);
  },
  summarize(save, { values, summary, integer }) {
    return summary(
      "completed",
      values(save.completed).filter((time) => integer(time)).length,
      values(save.drafts).some(
        (draft) => Array.isArray(draft?.path) && draft.path.length,
      ),
    );
  },
};
