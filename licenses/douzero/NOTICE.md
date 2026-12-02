# DouZero-WP

The landlord, landlord_up and landlord_down ONNX files implement the winning-percentage policy published by the DouZero authors (Kwai and collaborators, ICML 2021). The game uses the three role models only during card play. The bidding policy is implemented locally.

- [DouZero project, reference environment and pretrained baselines](https://github.com/kwai/DouZero)
- [Model and checkpoint mirror, pinned revision](https://huggingface.co/palemoky/douzero-baselines/tree/57b3914046c2a0877016b8b8830fd07cf5b0ba08)
- Source directories in the mirror are `models_onnx/douzero_WP` and `checkpoints/douzero_WP`. Both the upstream project and the mirror declare Apache-2.0. The license is included in LICENSE.txt. The ONNX files are distributed unmodified.
- The inference runtime is shared with the site's mahjong package.

| Role | ONNX SHA-256 | Reference checkpoint SHA-256 |
| --- | --- | --- |
| landlord | 5ba2f1bb414483a3ecdf0d000159c1322b02e2d096e6d83be8a18765b56d6d32 | 132e26479fcb69f457ddbf1ad32a7bdc3aa73cde80a28cc91f29a62c6075955a |
| landlord_up | 244ec62a549a0141c6532dffd02bee7675621d095cb194362b47c8a923c95883 | b849ea518e66f088d635d3a29956da880f7b5ca89fabc5f70fc356c106ca6a15 |
| landlord_down | 9b816457615f8007dd3a657dde1f78dac4fec7c3b0041f6f89321a1c6335cbd1 | 964720faf583f4905662c94aaf73b1a97352b76ae3686fcc949beabbacdd95d1 |
