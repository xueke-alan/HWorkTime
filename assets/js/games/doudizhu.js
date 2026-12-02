"use strict";
WorkTimeApp.games.register({
  id: "game-doudizhu",
  nameKey: "games.poker.doudizhu.name",
  descriptionKey: "games.poker.doudizhu.description",
  icon: "game-doudizhu",
  create(options) {
    return WorkTimeApp.games.createPokerTable("doudizhu", options);
  },
});
