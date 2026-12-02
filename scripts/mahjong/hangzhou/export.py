"""Convert the pinned MIT r2600 policy to 32 MiB chunks. Usage: python export.py CHECKOUT CHECKPOINT TEMP_DIR."""

import hashlib
import json
import sys
from pathlib import Path
import numpy as np
import onnxruntime as ort
import torch

src, checkpoint, temp = map(Path, sys.argv[1:])
sys.path.insert(0, str(src))
from train.model_v4 import ModelV4, ModelConfig, load_v4_weights
from train.policy_v4 import policy_output

if (
    hashlib.sha256(checkpoint.read_bytes()).hexdigest()
    != "6a5b4c29f830479b72b19b6e8ad4de33628b5331eb109a0fd99b026b67e9f0c2"
):
    raise ValueError("Unexpected r2600 checkpoint")
state = torch.load(checkpoint, map_location="cpu", weights_only=True)
model = ModelV4(ModelConfig(**state["config"])).eval()
load_v4_weights(model, state["model"])
torch.set_num_threads(2)
torch.manual_seed(42)
current = {
    "x": (1, 34, 101),
    "context": (1, 202),
    "kind": (1,),
    "tile": (1,),
    "source": (1,),
    "round": (1,),
    "rounds_total": (1,),
    "horizon": (1, 2),
    "group": (1,),
    "cut": (1,),
    "recent_start": (1,),
    "candidate_ids": (1, 3),
    "candidate_type": (1, 3),
    "candidate_tile": (1, 3),
    "candidate_support": (1, 3, 2),
    "after_features": (1, 5, 720),
    "after_owner": (1, 5),
    "after_valid": (1, 5),
    "summary_features": (1, 2, 304),
    "summary_valid": (1, 2),
    "profile_features": (1, 3, 193),
    "legal": (1, 142),
}
history = {
    "token": (1, 7),
    "side": (1, 7, 26),
    "pairs": (1, 7, 2),
    "initial": (1, 7, 34),
    "horizon": (1, 7, 2),
}
own = {
    "features": (2, 3704),
    "context": (2, 202),
    "kind": (2,),
    "tile": (2,),
    "source": (2,),
    "round": (2,),
    "rounds_total": (2,),
    "horizon": (2, 2),
    "action": (2,),
    "positions": (2, 2),
}
floating = {
    "x",
    "context",
    "features",
    "horizon",
    "after_features",
    "summary_features",
    "profile_features",
    "side",
    "initial",
}


def example(h, n, a):
    keys = []
    values = []
    axes = {}
    for group, fields in (("current", current), ("history", history), ("own", own)):
        for k, shape in fields.items():
            key = group + "__" + k
            shape = list(shape)
            axis = None
            if group == "own":
                shape[0] = n
                axis = {0: "decisions"}
            elif group == "history":
                shape[1] = h
                axis = {1: "events"}
            elif k.startswith("candidate_"):
                shape[1] = a
                axis = {1: "candidates"}
            elif k.startswith("after_"):
                axis = {1: "successors"}
            elif k.startswith("summary_"):
                axis = {1: "summaries"}
            if k in floating:
                v = torch.rand(shape)
            elif k in ("after_valid", "summary_valid", "legal"):
                v = torch.ones(shape, dtype=torch.bool)
            else:
                v = torch.zeros(shape, dtype=torch.int64)
            if k == "candidate_ids":
                v[0] = torch.arange(a)
            if k == "after_owner":
                v[0] = torch.arange(5) % a
            if k == "rounds_total":
                v.fill_(4)
            if k == "cut":
                v.fill_(h - 1)
            if k == "positions":
                v[:, 1] = torch.arange(n)
            if axis:
                axes[key] = axis
            keys.append(key)
            values.append(v)
    return keys, values, axes


keys, sample, dynamic = example(7, 2, 3)


def grouped(values):
    b = {"history": {}, "own": {}, "current": {}}
    for name, v in zip(keys, values):
        g, k = name.split("__")
        b[g][k] = v
    return b


class Policy(torch.nn.Module):
    def __init__(self):
        super().__init__()
        self.net = model

    def forward(self, *values):
        return self.net(grouped(values))["policy"]


file = temp / "r2600.onnx"
with torch.inference_mode():
    torch.onnx.export(
        Policy().eval(),
        tuple(sample),
        str(file),
        opset_version=18,
        dynamo=False,
        input_names=keys,
        output_names=["logits"],
        dynamic_axes=dynamic,
    )
session = ort.InferenceSession(str(file), providers=["CPUExecutionProvider"])
for h, n, a in [(7, 2, 3), (22, 6, 8), (3, 1, 2)]:
    _, values, _ = example(h, n, a)
    expected = policy_output(model, grouped(values))["policy"].detach().numpy()
    out = session.run(None, {k: v.numpy() for k, v in zip(keys, values)})[0]
    np.testing.assert_allclose(out, expected, atol=0.0007, rtol=0.0003)
    assert np.argmax(out) == np.argmax(expected)
vendor = Path(__file__).resolve().parents[3] / "assets/vendor/mahjong/hangzhou"
with file.open("rb") as stream:
    i = 0
    while data := stream.read(32 * 1024 * 1024):
        (vendor / f"r2600.onnx.{i:02d}").write_bytes(data)
        i += 1
print("PyTorch/ONNX parity passed.", i, "chunks;", file.stat().st_size, "bytes")
