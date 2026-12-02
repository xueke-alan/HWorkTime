"""Reproduce reference.json with NumPy, the pinned checkpoints and upstream env.py.

Place env.py and the three original .ckpt files in the directory passed as argv[1].
Run from the repository root. No PyTorch installation or model conversion is required.
"""
import collections
import hashlib
import io
import json
from pathlib import Path
import pickle
import subprocess
import sys
from types import SimpleNamespace
import zipfile

import numpy as np

reference = Path(sys.argv[1])
digest = lambda data: hashlib.sha256(data).hexdigest()
checkpoints = {
    "landlord": "132e26479fcb69f457ddbf1ad32a7bdc3aa73cde80a28cc91f29a62c6075955a",
    "landlord_down": "964720faf583f4905662c94aaf73b1a97352b76ae3686fcc949beabbacdd95d1",
    "landlord_up": "b849ea518e66f088d635d3a29956da880f7b5ca89fabc5f70fc356c106ca6a15",
}

def rebuild_tensor(storage, offset, shape, strides, *_):
    return np.ndarray(shape, dtype="<f4", buffer=storage, offset=offset*4,
                      strides=tuple(s*4 for s in strides))

def weights(role):
    raw = (reference / (role + ".ckpt")).read_bytes()
    assert digest(raw) == checkpoints[role]
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        class Reader(pickle.Unpickler):
            def find_class(self, module, name):
                return {("collections", "OrderedDict"): collections.OrderedDict,
                        ("torch._utils", "_rebuild_tensor_v2"): rebuild_tensor,
                        ("torch", "FloatStorage"): bytes}[(module, name)]
            def persistent_load(self, key):
                return archive.read("archive/data/" + key[2])
        return Reader(io.BytesIO(archive.read("archive/data.pkl"))).load()

def values(w, z, x):
    # PyTorch LSTM gate order is input, forget, candidate, output.
    h = np.zeros((len(z),128), dtype=np.float32)
    c = np.zeros_like(h)
    sigmoid = lambda a: 1/(1+np.exp(-a))
    for t in range(5):
        gates = (z[:,t] @ w["lstm.weight_ih_l0"].T + w["lstm.bias_ih_l0"] +
                 h @ w["lstm.weight_hh_l0"].T + w["lstm.bias_hh_l0"])
        i,f,g,o = np.split(gates, 4, axis=1)
        c = sigmoid(f)*c + sigmoid(i)*np.tanh(g)
        h = sigmoid(o)*np.tanh(c)
    y = np.concatenate([h,x], axis=1)
    for i in range(1,7):
        y = y @ w[f"dense{i}.weight"].T + w[f"dense{i}.bias"]
        if i<6:
            y = np.maximum(y,0)
    return y.flatten()

env = (reference/"env.py").read_bytes()
assert digest(env) == "43012a3b7672e054b81212dc5b2456b7648ad1d46ebb1217363d897f74233330"
upstream = {}
exec(env.decode().replace("from douzero.env.game import GameEnv", ""), upstream)
inputs = json.loads(subprocess.check_output(["node", "scripts/verify/games/verify-poker.cjs", "--reference-input"]))
output = {}
for row in inputs:
    o, moves = row["o"], row["moves"]
    roles = ["landlord", "landlord_down", "landlord_up"]
    role = lambda seat: roles[(seat-o["landlord"])%3]
    rank = lambda c: list(range(3,15))[c//4] if c<48 else (17 if c<52 else (20 if c==52 else 30))
    cards = lambda hand: list(map(rank, hand))
    hidden = set(range(54)).difference(o["hand"])
    played = {r:[] for r in roles}
    last = {r:[] for r in roles}
    for p in o["plays"]:
        hidden.difference_update(p["cards"])
        r = role(p["seat"])
        last[r] = cards(p["cards"])
        played[r].extend(last[r])
    r = role(o["seat"])
    info = SimpleNamespace(player_position=r, legal_actions=[cards(m["cards"]) for m in moves],
        player_hand_cards=cards(o["hand"]), other_hand_cards=cards(hidden),
        last_move=cards(o["top"]["cards"]) if o["top"] else [], played_cards=played,
        num_cards_left_dict={role(i):c for i,c in enumerate(o["counts"])},
        last_move_dict=last, bomb_num=o["bombs"], card_play_action_seq=[cards(p["cards"]) for p in o["plays"]])
    obs = upstream["get_obs"](info)
    x, z = obs["x_batch"], obs["z_batch"]
    score = values(weights(r), z, x)
    model = Path("assets/vendor/douzero")/(r+".onnx")
    output[r] = dict(x=digest(x.tobytes()), z=digest(z.tobytes()), scores=score.tolist(),
                     best=int(np.argmax(score)), model=digest(model.read_bytes()))
Path("scripts/poker/reference.json").write_text(json.dumps(output,indent=2)+"\n",encoding="utf8")
