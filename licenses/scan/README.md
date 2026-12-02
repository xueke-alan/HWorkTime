# Scan 3.1

Fabien Letouzey's Scan evaluates 10×10 international draughts positions using learned pattern weights. The normal-variant data package includes the evaluation, configuration, opening book and small endgame tables distributed by lidraughts.

- [WASM distribution, fixed revision](https://github.com/RoepStoep/lidraughts/tree/c7feaf1810c34f44f9b5f2b719a4aa795f9c7618/public/vendor/scan)
- [WASM port source, fixed revision](https://github.com/RoepStoep/scan-wasm/tree/cbb251eff7051252ad0617fc03089bb51ce1be10)
- [Original Scan distribution](https://hjetten.home.xs4all.nl/scan/scan.html)

The port source is included in `source.zip` and the GPL v3 license in `LICENSE`. HWorkTime changes the JavaScript loader's `locateFile` to accept local Blob URLs or relative package paths. The WASM and data package are unmodified. The site build generates a classic-script copy of these resources for direct file access.
