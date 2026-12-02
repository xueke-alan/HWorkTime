"use strict";
// Full cards have mirrored indices. Small poker previews show just one corner.
WorkTimeApp.games.renderPlayingCard = function (host, rank, suit, fullFace) {
  function append(parent, tag, className, text) {
    const el = document.createElement(tag);
    el.className = className;
    el.textContent = text;
    parent.append(el);
    return el;
  }
  function corner(surface, className) {
    const index = append(surface, "span", className, "");
    append(index, "b", "", rank);
    append(index, "span", "", suit);
    return index;
  }
  const surface = fullFace ? append(host, "span", "poker-card-face", "") : host;
  corner(surface, "poker-corner");
  if (fullFace) {
    append(surface, "span", "poker-pip", suit).setAttribute(
      "aria-hidden",
      "true",
    );
    corner(surface, "poker-corner poker-opposite").setAttribute(
      "aria-hidden",
      "true",
    );
  }
};
