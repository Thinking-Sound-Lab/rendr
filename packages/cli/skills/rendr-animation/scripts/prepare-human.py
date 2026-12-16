"""Stage one MakeHuman actor from a local MPFB data directory or official CC0 system pack."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import tempfile
import urllib.request
import zipfile

PAGE = "https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html"
PACK = "https://files.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip"
MARKER = "packs/makehuman_system_assets.json"
# Example adult. Adapt these settings and the part names to the board before building.
MODIFIERS = {"macrodetails/Age": .54, "macrodetails/Gender": 1.0,
             "macrodetails-universal/Muscle": .47, "macrodetails-universal/Weight": .50,
             "macrodetails-height/Height": .51, "macrodetails-proportions/BodyProportions": .58}


def download(cache):
    cache.mkdir(parents=True, exist_ok=True)
    archive = cache / PACK.split("/")[-1]
    if archive.is_file():
        return archive
    with tempfile.TemporaryDirectory(dir=cache) as temp:
        part = Path(temp) / "pack.zip"
        with urllib.request.urlopen(PACK, timeout=90) as response, part.open("wb") as out:
            if not response.url.startswith("https://"):
                raise ValueError("Expected an HTTPS asset pack")
            while chunk := response.read(1024 * 1024):
                if out.tell() + len(chunk) > 512 * 1024**2:
                    raise ValueError("Unexpected system pack size")
                out.write(chunk)
        with zipfile.ZipFile(part) as z:
            pack_root(z)
        part.replace(archive)
    return archive


def pack_root(z):
    matches = [n for n in z.namelist() if n == MARKER or n.endswith("/" + MARKER)]
    if len(matches) != 1:
        raise ValueError("Expected a MakeHuman system pack with one " + MARKER)
    return zipfile.Path(z, at=matches[0][:-len(MARKER)])


def stage(data, dest, actor, parts, skin):
    for name in [actor, skin, *(n for _, n in parts)]:
        if not re.fullmatch(r"[A-Za-z0-9_-]+", name):
            raise ValueError("Use a simple actor or asset name")
    catalog = json.loads((data / MARKER).read_bytes())
    records = {}
    lines = ["version v1.1.1", "camera 0.0 0.0 0.0 0.0 1.0"]
    lines += [f"modifier {key} {value:.6f}" for key, value in MODIFIERS.items()]
    for kind, name in [*parts, ("skins", skin)]:
        entry = catalog.get(name, {})
        if entry.get("license") != "CC0":
            raise ValueError(f"Missing CC0 system pack entry for {name}")
        records[name] = {"license": entry["license"], "author": entry.get("author"), "type": kind}
        if kind != "skins":
            asset = data / kind / name / (name + ".mhclo")
            match = re.search(rb"(?m)^\s*uuid\s+([0-9a-fA-F-]{36})\s*$", asset.read_bytes())
            if not match:
                raise ValueError(f"Missing UUID for {name}")
            lines.append(f"{kind} {name} {match[1].decode()}")
    lines += [f"skinMaterial skins/{skin}/{skin}.mhmat", "subdivide False", "skeleton default.mhskel", f"name {actor}"]
    # Follow the part's own dependencies, including shared eye materials. Never unpack the entire ZIP.
    queue = [f"{kind}/{name}/{name}.mhclo" for kind, name in parts] + [f"skins/{skin}/{skin}.mhmat"]
    files = {}
    while queue:
        rel = queue.pop()
        if rel in files:
            continue
        path = dest / "data" / rel
        if path.suffix.lower() not in {".mhclo", ".mhmat", ".obj", ".mhw", ".png", ".jpg", ".jpeg", ".tga"}:
            raise ValueError(f"Unsupported dependency {rel}")
        payload = (data / rel).read_bytes()
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(payload)
        files[rel] = hashlib.sha256(payload).hexdigest()
        if path.suffix in (".mhclo", ".mhmat"):
            for line in payload.decode("utf-8-sig").splitlines():
                key, _, value = line.strip().partition(" ")
                if key in ("material", "obj_file", "vertexboneweights_file") or key.endswith("Texture"):
                    ref = (path.parent / value.strip()).resolve()
                    queue.append(ref.relative_to((dest / "data").resolve()).as_posix())
    (dest / "actor.mhm").write_text("\n".join(lines) + "\n", encoding="utf8")
    manifest = {"actor": actor, "source": PAGE, "parts": records, "sha256": files}
    (dest / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf8")
    print(f"{actor}: {len(files)} data files. Review manifest.json and upload this folder to cast/{actor}.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--data", type=Path, help="Installed MakeHuman system assets data directory")
    source.add_argument("--zip", type=Path, help="Previously downloaded system pack")
    source.add_argument("--download", type=Path, metavar="CACHE", help="Fetch once and reuse the official system pack")
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--name", required=True)
    parser.add_argument("--hair", default="short01")
    parser.add_argument("--outfit", default="male_casualsuit01")
    parser.add_argument("--shoes", default="shoes03")
    parser.add_argument("--skin", default="young_caucasian_male")
    a = parser.parse_args()
    if a.out.exists():
        parser.error("Choose a new output directory to preserve the previous actor")
    parts = [("eyes", "high-poly"), ("eyebrows", "eyebrow001"), ("eyelashes", "eyelashes02"),
             ("teeth", "teeth_base"), ("tongue", "tongue01"), ("hair", a.hair),
             ("clothes", a.outfit), ("clothes", a.shoes)]
    a.out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=a.out.parent) as tmp:
        dest = Path(tmp) / "actor"
        if a.data:
            stage(a.data, dest, a.name, parts, a.skin)
        else:
            with zipfile.ZipFile(a.zip or download(a.download)) as z:
                stage(pack_root(z), dest, a.name, parts, a.skin)
        dest.rename(a.out)


if __name__ == "__main__":
    main()
