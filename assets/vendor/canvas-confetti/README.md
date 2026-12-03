# canvas-confetti

Vendored ESM distribution of canvas-confetti 1.9.4, by Kiril Vatev.

- Source: https://cdn.jsdelivr.net/npm/canvas-confetti@1.9.4/dist/confetti.module.mjs
- Upstream SHA-256: `d29dc7b2dae5d04baf55666e4f677bbf7f8b0bf587e1ace6098823c4363e7589`
- License: `licenses/canvas-confetti.txt` (ISC).
- Local change: replaced the system animation-preference query with `false`,
  following the project's animation policy. Keep this change when updating.

The gold trophy uses an isolated, transparent canvas and an explicitly supplied
rectangle path matrix. It does not use the library's full-page canvas or worker.
