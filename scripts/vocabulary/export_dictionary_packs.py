import argparse
import json
import re
from pathlib import Path
from uuid import uuid4
from zipfile import ZIP_DEFLATED, ZipFile


ROOT = Path(__file__).resolve().parents[2]
PACK = "HWorkTime-LocalDictionary"


def write_pack(destination, source, files, manifest=None):
    destination.parent.mkdir(parents=True, exist_ok=True)
    staging = destination.with_name(f".{destination.name}-{uuid4().hex}.tmp")
    try:
        with ZipFile(staging, "x", ZIP_DEFLATED, compresslevel=6) as archive:
            if manifest is not None:
                archive.writestr(f"{PACK}/manifest.json", manifest)
            for file in files:
                archive.write(file, (Path(PACK) / file.relative_to(source)).as_posix())
        staging.replace(destination)
    finally:
        staging.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description="Export the active dictionary generation")
    parser.add_argument("--dictionary", type=Path, default=ROOT / "OutResource" / PACK)
    parser.add_argument(
        "--data", type=Path,
        default=Path(__file__).with_name("HWorkTime-Vocabulary-Data.zip"),
    )
    parser.add_argument("--audio", type=Path, help="Optional local pronunciation ZIP")
    args = parser.parse_args()
    source = args.dictionary
    manifest_bytes = (source / "manifest.json").read_bytes()
    manifest = json.loads(manifest_bytes)
    generation = manifest["generation"]
    if manifest["format"] != 2 or not re.fullmatch(r"[0-9a-f]{64}", generation):
        raise ValueError("Expected a format 2 dictionary pack")
    edition = source / generation
    audio = edition / "audio.bin"
    if audio.stat().st_size != manifest["audioBytes"]:
        raise ValueError("Invalid audio file size")
    if args.audio is not None:
        if args.audio.resolve() == args.data.resolve():
            raise ValueError("Data and pronunciation ZIPs need different paths")
        write_pack(args.audio, source, [audio])
    text = sorted(file for file in edition.iterdir() if file.is_file() and file != audio)
    write_pack(args.data, source, text, manifest_bytes)


if __name__ == "__main__":
    main()
