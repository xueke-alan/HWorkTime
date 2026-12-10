"use strict";
WorkTimeApp.games.register({
  id: "game-doudizhu",
  create(options) {
    return WorkTimeApp.games.createPokerTable("doudizhu", options);
  },
});
