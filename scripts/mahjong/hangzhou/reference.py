"""Generate deterministic regression fixtures with the pinned upstream Python policy and checkpoint."""

import hashlib
import json
import sys
from pathlib import Path

import numpy as np
import torch

checkout, checkpoint = map(Path, sys.argv[1:])
sys.path.insert(0, str(checkout))
from mj.env import Game
from mj.hu import ALL_TILES
from mj.router_action_capture import request_options
from train.model_v4 import ModelConfig, ModelV4, load_v4_weights
from train.policy_v4 import LocalPolicyV4

torch.set_num_threads(2)
state = torch.load(checkpoint, map_location="cpu", weights_only=True)
model = ModelV4(ModelConfig(**state["config"])).eval()
load_v4_weights(model, state["model"])
seats = [None] + [LocalPolicyV4(model) for _ in range(3)]
fields = [
    "x",
    "context",
    "candidate_ids",
    "after_features",
    "profile_features",
    "summary_features",
]
opening = {}


def capture(infer):
    def run(batch):
        if not opening:
            for key in fields:
                array = batch["current"][key][0].contiguous().numpy()
                opening[key] = hashlib.sha256(array.tobytes()).hexdigest()
        return infer(batch)

    return run


for policy in seats[1:]:
    policy.infer = capture(policy.infer)
dealer = 0
scores = [0] * 4
expected = []
for rnd in range(4):
    game = Game(
        seats, seed=((42 << 32) | 3) * 100003 + rnd, dealer=dealer, oracle=False
    )
    game.round_no, game.rounds_total, game.scores = rnd + 1, 4, scores.copy()
    moves = []
    while req := game.next_decision():
        seat, method, args = req["seat"], req["method"], req["args"]
        if seat:
            policy = seats[seat]
            count = len(policy.rows)
            game.execute_decision()
            if len(policy.rows) != count:
                moves.append([seat, int(policy.rows[-1]["action"])])
            continue
        view = game._view(0)
        last = (
            None
            if game.cur_turn == seat
            or method not in ("want_gang", "want_peng", "choose_chi")
            else (game._cursor["discarder"], game._cursor["tile"], game.seq)
        )
        kind, tile, source, pairs, legal = request_options(method, view, args, last)
        code = int(np.flatnonzero(legal)[0])
        answer = (
            ALL_TILES[code]
            if method == "choose_discard"
            else args[0][code - 137]
            if method == "choose_chi"
            else code != 141
        )
        moves.append([seat, code])
        game.apply_decision(answer)
    result = game.result
    scores = [s + d for s, d in zip(scores, result["scores"])]
    if not result["is_draw"]:
        dealer = result["winner"]
    expected.append(moves)
    print("native reference hand", rnd + 1, len(moves), scores, flush=True)

destination = (
    Path(__file__).resolve().parents[2] / "verify/games/hangzhou-reference.json"
)
destination.write_text(
    json.dumps(dict(opening=opening, moves=expected), separators=(",", ":")) + "\n",
    encoding="utf-8",
)
