"""UI/replay adapter around the r2600 simulator. Only the seat's public view enters policy code."""

import json
import numpy as np
from mj.fan import _seven_pairs_info
from mj.env import Game
from mj.hu import ALL_TILES, TILE_KEY, GOD
from mj.router_action_capture import request_options
from mj.router_features import board_and_context_v2_rounds
from train.action_inputs import assemble_tables
from train.policy_v4 import NeuralPolicyV4
from train.tactical_features import candidate_features, encode_successors, S

# Browser Python has no Numba. Bind the two numerical hot loops to the
# equivalent worker kernels while keeping upstream public feature assembly.
try:
    import hzfast
except ImportError:
    pass
else:
    from functools import lru_cache
    import train.tactical_features as tactical

    def shape_key(c):
        return "".join(chr(48 + n) for n in c)

    @lru_cache(maxsize=65536)
    def shape(c, melds):
        raw, ordinary, seven, *lists = json.loads(hzfast.shape(shape_key(c), melds))
        return (raw, ordinary, seven, *(tuple(v) for v in lists))

    @lru_cache(maxsize=32768)
    def near(c, melds, frozen):
        return tuple(
            tuple(v) for v in json.loads(hzfast.near(shape_key(c), melds, frozen))
        )

    tactical.shape = shape
    tactical._near_shape = near

FACES = [str(n) + s for s in "mps" for n in range(1, 10)] + list("ESWNCFP")


def face(tile):
    return FACES[TILE_KEY[tile]]


class Seat(NeuralPolicyV4):
    def __init__(self):
        super().__init__(None, tactical=True)

    def row(self, view, spec):
        kind, tile, source, pairs, legal = spec
        x, u, known = board_and_context_v2_rounds(view)
        x[79:83] = 0
        for i, n in enumerate(self.start_counts):
            if n:
                x[78 + int(n), i] = 255
        return dict(
            x=x,
            u=np.asarray(u, np.float16),
            u_known=np.asarray(known, np.float16),
            request_kind=kind,
            request_tile=tile,
            request_source=source,
            observer_seat=self.seat,
            chi_pairs=pairs,
            legal=legal,
            round_index=self.round_no - 1,
            history_cut=len(self.tokens),
            action=-1,
            valid=True,
            tactical=None,
        )

    def batch(self, view, method, row):
        successors, descriptions = candidate_features(
            view, row["legal"], row["chi_pairs"], method
        )
        tactical = encode_successors(successors, descriptions)
        tactical["summary_features"], tactical["profile_features"] = (
            self.memory.snapshot()
        )
        row["tactical"] = tactical
        raw = self._table(self.rows + [row])
        batch = assemble_tables(
            [raw],
            target="router",
            include_labels=False,
            current_rows=[np.array([len(self.rows)])],
        )
        row["tactical"] = None
        return batch

    def remember(self, row, code):
        if self.pending is not None:
            self.rows[self.pending]["valid"] = False
        row["action"] = code
        self.rows.append(row)
        self.pending = len(self.rows) - 1 if code != 141 else None


class Table:
    def __init__(self, seed, salt):
        self.seed = (int(seed) << 32) | int(salt)
        self.seats = [None, Seat(), Seat(), Seat()]
        self.round = -1
        self.dealer = 0
        self.scores = [0] * 4
        self.begin()

    def begin(self):
        if self.round >= 0 and (not self.game.result or self.round >= 3):
            raise ValueError("Invalid next hand")
        self.round += 1
        self.game = Game(
            self.seats,
            seed=self.seed * 100003 + self.round,
            dealer=self.dealer,
            oracle=False,
        )
        self.game.round_no = self.round + 1
        self.game.rounds_total = 4
        self.game.scores = self.scores.copy()
        self.rivers = [[] for _ in range(4)]
        self.event_index = 0
        self.advance()

    def advance(self):
        game = self.game
        self.req = game.next_decision()
        self.row = None
        self.spec = None
        self.batch_data = None
        self.actions = []
        for event in game.events[self.event_index :]:
            if event.type == "tile_discarded":
                self.rivers[event.seat].append(face(event.tile))
            elif (
                event.type in ("chi", "peng")
                or event.type == "gang"
                and event.data["kind"] == "ming"
            ):
                source = game.players[event.seat].melds[-1]["from_seat"]
                self.rivers[source].pop()
        self.event_index = len(game.events)
        if game.result:
            self.scores = [x + y for x, y in zip(self.scores, game.result["scores"])]
            if not game.result["is_draw"]:
                self.dealer = game.result["winner"]
            return
        s, method, args = self.req["seat"], self.req["method"], self.req["args"]
        view = game._view(s)
        last = (
            None
            if not method in ("want_gang", "want_peng", "choose_chi")
            or s == game.cur_turn
            else (game._cursor["discarder"], game._cursor["tile"], game.seq)
        )
        self.spec = request_options(method, view, args, last)
        kind, tile, _, pairs, legal = self.spec
        if kind == 4:
            legal[136] = True
        for code in np.flatnonzero(legal).tolist():
            typ = (
                "dahai"
                if code < 34
                else "ankan"
                if code < 68
                else "kakan"
                if code < 102
                else "daiminkan"
                if code < 136
                else "pon"
                if code == 136
                else "chi"
                if code < 140
                else "hora"
                if code == 140
                else "none"
            )
            event = {"type": typ}
            if code < 136:
                event["pai"] = FACES[code % 34]
            elif code < 140:
                event["pai"] = FACES[tile]
            if typ == "chi":
                event["consumed"] = [FACES[v] for v in pairs[code - 137]]
            self.actions.append(dict(code=code, event=event))
        if s:
            self.row = self.seats[s].row(view, self.spec)

    def inputs(self):
        seat = self.req["seat"]
        self.batch_data = self.seats[seat].batch(
            self.game._view(seat), self.req["method"], self.row
        )
        self.raw = self.batch_data["current"]["action_to_raw"][0]
        return int(self.spec[0])

    def feeds(self, keys, variant=0):
        b = self.batch_data
        c = dict(b["current"])
        if variant:
            # Same two conditional distributions as upstream policy_output.
            action = 102 + int(c["tile"][0]) if variant == 4 else 136
            c["kind"] = np.array([variant], np.int64)
            c["legal"] = np.zeros((1, 142), bool)
            c["legal"][0, [action, 141]] = True
            c["context"] = c["context"].copy()
            c["context"][:, -142:] = c["legal"]
            c["candidate_ids"] = np.array([[action, 141]], np.int64)
            c["candidate_tile"] = np.repeat(c["tile"][:, None], 2, axis=1)
            c["candidate_type"] = np.array([[3 if variant == 4 else 4, 7]], np.int64)
            c["candidate_support"] = np.full((1, 2, 2), 34, np.int64)
            c["after_features"] = c["after_features"].copy()
            passed = c["after_owner"] == 141
            c["after_features"][:, :, S["stage"]][passed] = (
                5 if variant == 4 else 6
            ) / 8
            c["after_features"][:, :, S["pending_peng"]] = passed * (variant == 4)
        groups = dict(current=c, history=b["history"], own=b["own"])
        chunks = []
        meta = []
        offset = 0
        for key in json.loads(keys):
            group, field = key.split("__")
            a = np.ascontiguousarray(groups[group][field])
            padding = (-offset) % 8
            chunks.extend([bytes(padding), a.tobytes()])
            offset += padding
            meta.append([key, list(a.shape), a.dtype.name, offset, a.size])
            offset += a.nbytes
        self.metadata = json.dumps(meta)
        return memoryview(b"".join(chunks))

    def raw_code(self, model_code):
        return int(self.raw[model_code])

    def apply(self, seat, code):
        if (
            not self.req
            or seat != self.req["seat"]
            or not any(a["code"] == code for a in self.actions)
        ):
            raise ValueError("Illegal Hangzhou decision")
        if seat:
            self.seats[seat].remember(self.row, code)
        method = self.req["method"]
        if method == "choose_discard":
            answer = ALL_TILES[code]
        elif method == "choose_chi":
            answer = None if code == 141 else self.req["args"][0][code - 137]
        elif self.spec[0] == 4:
            self.game.apply_decision(code != 141 and code != 136)
            if code in (136, 141):
                req = self.game.next_decision()
                assert req["method"] == "want_peng" and req["seat"] == seat
                self.game.apply_decision(code == 136)
            self.advance()
            return
        else:
            answer = code != 141
        self.game.apply_decision(answer)
        self.advance()

    def packet(self):
        g = self.game
        seat = self.req["seat"] if self.req else -1
        players = []
        for s, p in enumerate(g.players):
            players.append(
                dict(
                    hand=[face(t) for t in p.hand] if s == 0 else [],
                    count=len(p.hand),
                    melds=[[face(t) for t in m["tiles"]] for m in p.melds],
                    river=self.rivers[s],
                    score=self.scores[s],
                    piao=p.piao_count,
                )
            )
        result = None
        if g.result:
            r = g.result
            factors = []
            if not r["is_draw"]:
                winner = g.players[r["winner"]]
                seven, quads = (
                    _seven_pairs_info(winner.hand) if not winner.melds else (False, 0)
                )
                factors.append(
                    ("sevenPairs" if seven else "plainHand", 2 if seven else 1)
                )
                if quads:
                    factors.append(("luxuryPairs", 2**quads))
                if winner.chain > winner.piao_count:
                    factors.append(
                        ("kongScore", 2 ** (winner.chain - winner.piao_count))
                    )
                if winner.piao_count:
                    factors.append(("piao", 2**winner.piao_count))
                if winner.hand.count(GOD) + winner.piao_count == 4:
                    factors.append(("fourWhite", 2))
                if winner.god_baotou:
                    factors.append(("baotou", 2))
            result = dict(
                factors=factors,
                type="draw" if r["is_draw"] else "hora",
                seat=r["winner"],
                fan=r["multiplier"],
                detail=r.get("detail", []),
                delta=r["scores"],
            )
        offered = None
        if self.req and self.spec[2] >= 0:
            offered = dict(seat=self.spec[2], tile=FACES[self.spec[1]])
        v = dict(
            round=self.round,
            dealer=g.dealer,
            remaining=g.wall_remaining(),
            turnSeat=seat,
            players=players,
            result=result,
            ended=bool(result and self.round == 3),
            catchSeat=g.catch_play_circle,
            offered=offered,
            drawn=face(g.cur_drawn)
            if g.cur_turn == 0
            and g.cur_drawn
            and not offered
            and not result
            and g.cur_drawn in g.players[0].hand
            else None,
        )
        return json.dumps(
            dict(view=v, actions=self.actions if seat == 0 else [], legal=self.actions)
        )
