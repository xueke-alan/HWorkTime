"""Import a curated ZIP once. Ordinary builds use the prepared local resources."""
import argparse
import base64
import csv
import hashlib
import io
import json
import struct
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[2]
GROUP = 160


def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def main(archive):
    with ZipFile(archive) as package:
        manifest = package.read("精选清单.csv")
        revision = hashlib.sha256(manifest).hexdigest()[:16]
        rows = list(csv.DictReader(io.StringIO(manifest.decode("utf-8-sig"))))
        assert len(rows) == 10000
        folder = ROOT / "assets" / "emoji-kitchen" / revision
        folder.mkdir(parents=True, exist_ok=True)
        words = {key: {} for key in ("categories", "families", "emoji")}
        table = bytearray()
        seed, families, shapes = [], set(), set()
        volumes = []
        for start in range(0, len(rows), GROUP):
            group = folder / str(start // GROUP)
            group.mkdir(exist_ok=True)
            pictures = []
            for offset, row in enumerate(rows[start:start + GROUP], start + 1):
                ident = f"EK-{offset:05d}"
                assert row["编号"] == ident
                body = package.read(row["本地路径"])
                assert hashlib.sha256(body).hexdigest() == row["SHA-256"]
                (group / (ident + ".webp")).write_bytes(body)
                pictures.append(body)
                family = row["主体家族"]
                shape = int(row["轮廓组"][2:])
                if len(seed) < 24 and family not in families and shape not in shapes:
                    seed.append(offset)
                    families.add(family)
                    shapes.add(shape)
                def token(key, word):
                    return words[key].setdefault(word, len(words[key]))
                table.extend(struct.pack("<5H", token("categories", row["主体类别"]),
                    token("families", family), shape, token("emoji", row["左Emoji"]),
                    token("emoji", row["右Emoji"])))
            sizes = [(len(pictures) + 1) * 4]
            for body in pictures:
                sizes.append(sizes[-1] + len(body))
            chunk = struct.pack(f"<{len(sizes)}I", *sizes) + b"".join(pictures)
            volumes.append({"size": len(chunk), "hash": hashlib.sha256(chunk).hexdigest()})
        assert len(seed) == 24
        index = {key: list(dictionary) for key, dictionary in words.items()}
        index["rows"] = base64.b64encode(table).decode("ascii")
        (folder / "index.js").write_text("WorkTimeApp.data.emojiKitchenIndex=" + compact(index) + ";\n", encoding="utf-8", newline="\n")
        (folder / "volumes.json").write_text(compact(volumes), encoding="ascii")
        info = {"revision": revision, "count": len(rows), "perVolume": GROUP, "starter": seed}
        (folder.parent / "edition.json").write_text(compact(info), encoding="ascii")
        print(revision, len(rows), len(volumes), sum(v["size"] for v in volumes))


def verify_site(archive, site):
    with ZipFile(archive) as package:
        manifest = package.read("精选清单.csv")
    rows = list(csv.DictReader(io.StringIO(manifest.decode("utf-8-sig"))))
    root = site / "assets" / "emoji-kitchen"
    edition = json.loads((root / "edition.json").read_bytes())
    assert hashlib.sha256(manifest).hexdigest()[:16] == edition["revision"]
    base = root / edition["revision"]
    index = base / "index.js"
    labels = json.loads(index.read_text(encoding="utf-8").partition("=")[2].rstrip(";\r\n"))
    table = base64.b64decode(labels["rows"], validate=True)
    assert len(rows) == len(table) // 10 == edition["count"] == 10000
    volumes = base / "volumes.json"
    specs = json.loads(volumes.read_bytes())
    group_size = edition["perVolume"]
    assert len(specs) == (len(rows) + group_size - 1) // group_size
    total = 0
    for group, spec in enumerate(specs):
        chunk = (base / "pack" / f"{group}.bin").read_bytes()
        assert len(chunk) == spec["size"] and hashlib.sha256(chunk).hexdigest() == spec["hash"]
        start = group * group_size
        for i, row in enumerate(rows[start:start + group_size]):
            ident = f"EK-{start + i + 1:05d}"
            picture = (base / str(group) / (ident + ".webp")).read_bytes()
            a, b = struct.unpack_from("<2I", chunk, i * 4)
            assert ident == row["编号"] and picture == chunk[a:b], ident
            assert hashlib.sha256(picture).hexdigest() == row["SHA-256"], ident
            cat, family, shape, left, right = struct.unpack_from("<5H", table, (start + i) * 10)
            assert [labels["categories"][cat], labels["families"][family], f"S-{shape:04d}",
                    labels["emoji"][left], labels["emoji"][right]] == [
                row[key] for key in ("主体类别", "主体家族", "轮廓组", "左Emoji", "右Emoji")
            ], ident
            total += len(picture)
    size = sum(v["size"] for v in specs) + volumes.stat().st_size + index.stat().st_size
    print(f"Verified {len(rows)} pictures, metadata and {len(specs)} volumes. "
          f"Images: {total} bytes. Index: {index.stat().st_size} bytes. Offline pack: {size} bytes.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--verify-site", type=Path)
    args = parser.parse_args()
    if args.verify_site:
        verify_site(args.archive, args.verify_site)
    else:
        main(args.archive)
