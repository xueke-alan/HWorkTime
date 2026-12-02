"use strict";
WorkTimeApp.games.register({
  id: "game-paodekuai",
  nameKey: "games.poker.paodekuai.name",
  descriptionKey: "games.poker.paodekuai.description",
  icon: "game-paodekuai",
  create(options) {
    return WorkTimeApp.games.createPokerTable("paodekuai", options);
  },
});
