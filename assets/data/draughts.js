"use strict";
// Original one-turn combinations. Negative square numbers denote kings.
WorkTimeApp.data.draughts = [
  { id: "d01", white: [40], black: [44, 16, 24], captures: 1 },
  { id: "d02", white: [12], black: [9, 7, 38], captures: 1, crown: true },
  { id: "d03", white: [-28], black: [38, 12, 33], captures: 1, target: 39 },
  { id: "d04", white: [18], black: [23, 33, 10], captures: 2 },
  { id: "d05", white: [6, 27], black: [20, 21, 2, 11], captures: 2 },
  { id: "d06", white: [-42], black: [28, 38, 3], captures: 2, target: 22 },
  { id: "d07", white: [24], black: [37, 33, 10, 20], captures: 2, crown: true },
  {
    id: "d08",
    white: [-21],
    black: [40, 24, 20, 38, 25],
    captures: 3,
    target: 19,
  },
  { id: "d09", white: [25], black: [22, 33, 30, 19, 29], captures: 3 },
  {
    id: "d10",
    white: [31],
    black: [9, 33, 27, 3, 18],
    captures: 3,
    crown: true,
  },
  {
    id: "d11",
    white: [-13],
    black: [11, 41, 42, 31, 33, 15],
    captures: 4,
    target: 29,
  },
  {
    id: "d12",
    white: [-47],
    black: [17, 14, 25, 27, 7, 13, 29, 20],
    captures: 5,
    target: 10,
  },
];
