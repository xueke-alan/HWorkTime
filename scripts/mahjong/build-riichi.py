"""Prepare a browser build of the pinned Mortal engine, omitting Python bindings."""
import pathlib
import re
import shutil
import subprocess
import sys

root = pathlib.Path(__file__).resolve().parents[2]
upstream = pathlib.Path(sys.argv[1]).resolve()
revision = "0cff2b52982be5b1163aa9a62fb01f03ce91e0d2"
if subprocess.check_output(["git", "-C", upstream, "rev-parse", "HEAD"], text=True).strip() != revision:
    raise ValueError("Unexpected Mortal revision")
crate = root / ".cache/mahjong-riichi"
src = crate / "src"
src.mkdir(parents=True, exist_ok=True)
base = upstream / "libriichi/src"
for name in ["algo", "state"]:
    shutil.copytree(base / name, src / name, dirs_exist_ok=True)
for name in ["array", "chi_type", "consts", "hand", "macros", "rankings", "tile", "vec_ops",
             "mjai/event", "arena/board", "arena/result"]:
    target = src / (name + ".rs")
    target.parent.mkdir(exist_ok=True)
    shutil.copyfile(base / (name + ".rs"), target)
(src / "mjai/mod.rs").write_text("mod event; pub use event::*;\n")
(src / "arena/mod.rs").write_text("pub mod board; pub mod result;\n")
for path in src.rglob("*.rs"):
    code = path.read_text(encoding="utf-8")
    if path.name == "obs_repr.rs":
        code = re.sub(r"#\[pymethods\]\nimpl PlayerState \{.*?\n\}\n", "", code, flags=re.S)
    code = code.split("pub(crate) fn register_module(")[0]
    code = re.sub(r"^use (?:pyo3|numpy|crate::py_helper).*?;\n", "", code, flags=re.M)
    code = re.sub(r"^\s*#\[(?:getter|new|pyclass|pyfunction|pymethods|pyo3\([^\n]*\))\]\n", "\n", code, flags=re.M)
    path.write_text(code, encoding="utf-8")
# Preserve the reference mapping for red tiles, each chow, and both kan decisions.
agent = (base / "agent/mortal.rs").read_text(encoding="utf-8")
mapping = agent.split("let event = match action {")[1].split("let mut meta")[0]
mapping = mapping.replace("self.actions[kan_idx]", "kan_idx")
wrapper = (root / "scripts/mahjong/riichi.rs").read_text(encoding="utf-8")
(src / "lib.rs").write_text(wrapper.replace("/* UPSTREAM_ACTIONS */", "let event = match action {" + mapping), encoding="utf-8")
deps = (upstream / "libriichi/Cargo.toml").read_text().split("[dependencies]")[1].split("[build-dependencies]")[0]
needed = {"anyhow","log","serde_json","boomphf","byteorder","ndarray","serde_with","rand","rand_chacha","flate2","sha3","derivative","ahash","tinyvec","serde","derive_more"}
deps = "\n".join(line for line in deps.splitlines() if line.split(" = ")[0] in needed)
(crate / "Cargo.toml").write_text('[package]\nname="mahjong-table"\nversion="1.0.0"\nedition="2024"\nlicense="AGPL-3.0-or-later"\n[lib]\ncrate-type=["cdylib"]\n[profile.release]\nopt-level=3\nlto=true\nstrip=true\n[dependencies]\n' + deps)
shutil.copyfile(upstream / "Cargo.lock", crate / "Cargo.lock")
shutil.copyfile(upstream / "LICENSE", crate / "LICENSE")
