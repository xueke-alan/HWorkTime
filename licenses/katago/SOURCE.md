# KataGo b6c96

HWorkTime ships the final six-block network from David J. Wu's g170 training run. The network has 1,027,911 parameters. The official registry identifies this imported network as CC0. [Model registry](https://katagotraining.org/networks/) · [Official network license](https://katagotraining.org/network_license/)

The input is [kata1-b6c96-s175395328-d26788732.txt.gz](https://media.katagotraining.org/uploaded/networks/models/kata1/kata1-b6c96-s175395328-d26788732.txt.gz), SHA-256 `48d6754de3c4754f95bf6a5ca40957a49e5e915aaaeede133a17b9ccf8fa5fcb`.

Use the ONNX build of [KataGo v1.18.1](https://github.com/lightvector/KataGo/releases/tag/v1.18.1) to reproduce the shipped FP32 graph. The mask permits all three board sizes. ONNX Runtime is shared with the mahjong game.

```sh
katago dumponnx -model kata1-b6c96-s175395328-d26788732.txt.gz -out b6c96.onnx -skip-scale8
```

Output SHA-256 is `dda0811c6a1a54c1b44040e37a4bc0e3402bd44faf03322d77068ffce3a76b62`. The site build also packages the same bytes for direct local-file play.
