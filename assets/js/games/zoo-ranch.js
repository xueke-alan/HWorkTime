"use strict";
WorkTimeApp.games.register({
  id: "game-zoo-ranch",
  create({ container, onReturn }) {
    return WorkTimeApp.ui.mountZooRanch(container, onReturn);
  },
});
