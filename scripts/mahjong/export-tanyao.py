"""Export bc_v2_g186.pkl to a browser policy; compare to upstream LeanACNet.
Usage: python export-tanyao.py <directory containing model.pkl and net_lean.py> <output.onnx>
Dependencies: numpy, onnx, onnxruntime, jax, flax. See licenses/mahjong/NOTICE.txt.
"""
import hashlib
import io
import pickle
import sys
from pathlib import Path

import numpy as np
import onnx
import onnxruntime as ort
from onnx import TensorProto, helper, numpy_helper

reference, output = map(Path, sys.argv[1:])
data = (reference / "model.pkl").read_bytes()
if hashlib.sha256(data).hexdigest() != "b94b6768f6dbcc0b92a23faa1173b70936fc5db1413312c0488e293c5d86d512":
    raise ValueError("Unexpected checkpoint digest")


class ArraysOnly(pickle.Unpickler):
    def find_class(self, module, name):
        return {("numpy._core.multiarray", "_reconstruct"): np._core.multiarray._reconstruct,
                ("numpy", "dtype"): np.dtype, ("numpy", "ndarray"): np.ndarray}[module, name]


weights = ArraysOnly(io.BytesIO(data)).load()
p = weights["params"]
nodes, constants = [], []


def const(label, a):
    constants.append(numpy_helper.from_array(np.ascontiguousarray(a), name=label))
    return label


def op(kind, *args, **attrs):
    out = f"{kind}_{len(nodes)}"
    nodes.append(helper.make_node(kind, args, [out], **attrs))
    return out


def dense(x, key):
    return op("Gemm", x, const(key + "_w", p[key]["kernel"]), const(key + "_b", p[key]["bias"]))


def conv(x, params, key):
    # Flax NWC/WIO to ONNX NCW/OIW.
    w = const(key + "_w", params["kernel"].transpose(2, 1, 0))
    b = const(key + "_b", params["bias"])
    return op("Transpose", op("Conv", op("Transpose", x, perm=[0, 2, 1]), w, b, pads=[1, 1]), perm=[0, 2, 1])


def norm(x, params, key):
    return op("LayerNormalization", x, const(key + "_s", params["scale"]),
              const(key + "_b", params["bias"]), axis=-1, epsilon=1e-6)


s = op("Relu", dense("scalars", "Dense_0"))
s = op("Expand", op("Unsqueeze", s, const("axis", np.array([1], np.int64))),
       const("shape", np.array([1, 34, 32], np.int64)))
x = conv(op("Concat", "planes", s, axis=2), p["Conv_0"], "stem")
blocks = len([k for k in p if k.startswith("ResBlock")])
for i in range(blocks):
    block = p[f"ResBlock1D_{i}"]
    y = x
    for j in range(2):
        y = op("Relu", norm(y, block[f"LayerNorm_{j}"], f"norm_{i}_{j}"))
        y = conv(y, block[f"Conv_{j}"], f"conv_{i}_{j}")
    x = op("Add", x, y)
x = op("Flatten", op("Relu", norm(x, p["LayerNorm_0"], "post")), axis=1)
x = dense(op("Relu", dense(x, "Dense_1")), "Dense_2")
nodes.append(helper.make_node("Identity", [x], ["logits"]))


def tensor(name, dims):
    return helper.make_tensor_value_info(name, TensorProto.FLOAT, dims)


graph = helper.make_graph(nodes, "TanyaoDojo-bc-v2-g186", [tensor("planes", [1, 34, 36]),
                          tensor("scalars", [1, 32])], [tensor("logits", [1, 87])], constants)
model = helper.make_model(graph, opset_imports=[helper.make_opsetid("", 17)], ir_version=9)
onnx.checker.check_model(model)
blob = model.SerializeToString()
session = ort.InferenceSession(blob, providers=["CPUExecutionProvider"])
sys.path.insert(0, str(reference.resolve()))
from net_lean import LeanACNet

net = LeanACNet(channels=p["Conv_0"]["bias"].size, blocks=blocks, head_dim=p["Dense_1"]["bias"].size)
rng = np.random.default_rng(318)
worst = 0
for i in range(12):
    obs = {k: rng.random(shape, dtype=np.float32) for k, shape in
           [("planes", (1, 34, 36)), ("scalars", (1, 32))]}
    expected = np.asarray(net.apply(weights, obs)[0])
    actual = session.run(None, obs)[0]
    np.testing.assert_allclose(actual, expected, rtol=2e-4, atol=1e-4)
    legal = rng.choice(87, size=12, replace=False)
    assert np.argmax(expected[0, legal]) == np.argmax(actual[0, legal])
    worst = max(worst, np.max(np.abs(expected - actual)))
output.write_bytes(blob)
print(f"12/12 legal decisions match; maximum logit difference {worst:.8f}; {len(blob)} bytes")
