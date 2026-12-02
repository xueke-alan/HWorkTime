"""Export the three released kdens3 students; retain fp16 storage and fp32 compute."""
import hashlib
import pathlib
import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper

root = pathlib.Path(__file__).resolve().parents[2]
digests = [
    "b2d8bc289b0822e1d3e9d04eba3b6b3c435cd37a941875fc3af638cf84ef6e82",
    "132e110197f31c05b9d5b39120aa3fe73ac491a55b480314d98abc9fa68319e9",
    "73483924cedc86fe6bba2fe7d299127899299bddf429f4d0373364daf5565460",
]

def export(index, digest):
    source = root / f".cache/mahjong-kdens{index}.npz"
    if hashlib.sha256(source.read_bytes()).hexdigest() != digest:
        raise ValueError(f"Incorrect weights: {source}")
    nodes, weights = [], []
    def node(op, inputs, output, **args):
        nodes.append(helper.make_node(op, inputs, [output], **args))
        return output
    with np.load(source, allow_pickle=False) as raw:
        def layer(op, x, prefix, **args):
            params = []
            for key in ["weight", "bias"]:
                name = prefix + "." + key
                weights.append(numpy_helper.from_array(raw[name], name + "_fp16"))
                params.append(node("Cast", [name + "_fp16"], name, to=TensorProto.FLOAT))
            return node(op, [x, *params], prefix, **args)
        def conv(x, name):
            return layer("Conv", x, name, pads=[1,1,1,1], kernel_shape=[3,3])
        def relu(x):
            return node("Relu", [x], x + "_relu")
        x = relu(conv("obs", "stem"))
        for i in range(int(raw["meta_blocks"][0])):
            y = conv(relu(conv(x, f"body.{i}.c1")), f"body.{i}.c2")
            x = relu(node("Add", [x,y], f"sum{i}"))
        x = node("Flatten", [x], "flat", axis=1)
        x = relu(layer("Gemm", x, "foot.1", transB=1))
        logits = layer("Gemm", x, "foot.3", transB=1)
    graph = helper.make_graph(nodes, "kdens3_student", [
        helper.make_tensor_value_info("obs", TensorProto.FLOAT, [1,38,4,9])],
        [helper.make_tensor_value_info(logits, TensorProto.FLOAT, [1,235])], weights)
    model = helper.make_model(graph, opset_imports=[helper.make_opsetid("", 17)])
    model.ir_version = 9
    onnx.checker.check_model(model)
    onnx.save(model, root / f"assets/vendor/mahjong/kdens{index}.onnx")

for index, digest in enumerate(digests):
    export(index, digest)
