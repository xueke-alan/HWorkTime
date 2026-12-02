# Overtime screenshot OCR

- [PaddleOCR.js 0.4.2](https://www.npmjs.com/package/@paddleocr/paddleocr-js/v/0.4.2) and the PP-OCRv6 Tiny models are distributed under the [Apache 2.0 license](paddleocr.txt). The project patch defers the SDK's main-thread OpenCV import because screenshot recognition runs in its Worker.
- The detection archive [`PP-OCRv6_tiny_det.tar`](https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0/PP-OCRv6_tiny_det_onnx_infer.tar) has SHA-256 `ff6ab415b0a6e0c488550f2fb5d5046f1719848df220b2dc21b56402a65bc05d`.
- The recognition archive [`PP-OCRv6_tiny_rec.tar`](https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0/PP-OCRv6_tiny_rec_onnx_infer.tar) has SHA-256 `1e13b22717b1edd89d4cde4fda272b6c17d5b505c97c2baea99da1a3a2d54b29`.
- The OCR Worker uses [ONNX Runtime Web 1.24.3](https://www.npmjs.com/package/onnxruntime-web/v/1.24.3), distributed under the [MIT license](onnxruntime.txt). The matching WebAssembly binary and loader are copied from that package during the site build.
