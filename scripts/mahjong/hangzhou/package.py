"""Bundle the pinned simulator and its public feature encoder for the offline worker.
Argument: checkout of MaxwellCCC/hangzhou-mahjong at 7d1d1b0ed2f74ce3727a4b154f55c8db5bc596f4.
"""

import ast
import sys
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED, ZipInfo

here = Path(__file__).resolve().parent
vendor = here.parents[2] / "assets/vendor/mahjong/hangzhou"
src = Path(sys.argv[1])


def selected_module(filename, names, methods=None):
    tree = ast.parse((src / filename).read_text(encoding="utf-8"))
    nodes = []
    for node in tree.body:
        if isinstance(node, (ast.Import, ast.ImportFrom)):
            if not any(n.name == "torch" for n in node.names):
                nodes.append(node)
        elif getattr(node, "name", None) in names or isinstance(node, ast.Assign):
            if methods and isinstance(node, ast.ClassDef):
                node.body = [
                    m for m in node.body if getattr(m, "name", None) in methods
                ]
            nodes.append(node)
    tree.body = nodes
    return ast.unparse(tree)


def add(z, filename, data):
    entry = ZipInfo(filename, (2026, 1, 1, 0, 0, 0))
    z.writestr(entry, data, compress_type=ZIP_DEFLATED)


with ZipFile(vendor / "table.zip", "w") as z:
    for p in sorted((src / "mj").glob("*.py")):
        add(z, "mj/" + p.name, p.read_bytes())
    for name in ("__init__", "tactical_features", "public_memory"):
        add(z, "train/" + name + ".py", (src / "train" / (name + ".py")).read_bytes())
    source = (
        (src / "train/action_inputs.py")
        .read_text(encoding="utf-8")
        .split("class TableDataset:")[0]
    )
    source = source.replace("import torch\n", "")
    start = source.index("    def tensors(d):")
    source = (
        source[:start]
        + """    def tensors(d):
        return {k: np.ascontiguousarray(v, dtype=np.float32 if v.dtype.kind == 'f' else np.bool_ if v.dtype.kind == 'b' else np.int64) for k,v in d.items()}
    return dict(current=tensors(current),history=tensors(history),own=tensors(own_data))
"""
    )
    add(z, "train/action_inputs.py", source)
    add(
        z,
        "train/policy_v4.py",
        selected_module(
            "train/policy_v4.py",
            {"NeuralPolicyV4"},
            {
                "__init__",
                "_append",
                "on_round_start",
                "on_public_event",
                "on_round_end",
                "_table",
            },
        ),
    )
    add(z, "hangzhou.py", (here / "table.py").read_bytes())
