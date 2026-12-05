"use strict";
WorkTimeApp.games.register({
  id: "game-zoo-ranch",
  nameKey: "games.zooRanch.name",
  descriptionKey: "games.zooRanch.description",
  icon: "game-zoo-ranch",
  presentation: "mini",
  feature: "zoo-ranch",
  development: true,
  create({ container, onReturn }) {
    return WorkTimeApp.ui.mountZooRanch(container, onReturn);
  },
});
