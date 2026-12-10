"use strict";
WorkTimeApp.games.register({
  id: "game-paodekuai",
  create(options) {
    return WorkTimeApp.games.createPokerTable("paodekuai", options);
  },
});
