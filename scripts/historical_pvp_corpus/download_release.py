#!/usr/bin/env python3
"""Fetch and checksum-verify a public VEYRA historical dataset GitHub Release."""
from __future__ import annotations
import argparse
import hashlib
import json
import shutil
import tempfile
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path, PurePosixPath

REPOSITORY = "AEG-1/veyra-model"
USER_AGENT = "veyra-historical-pvp-dataset-fetcher/1.0"


def request(url: str):
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    return urllib.request.urlopen(req, timeout=60)


def download(url: str, destination: Path) -> tuple[int, str]:
    destination.parent.mkdir(parents=True, exist_ok=True)
    digest, size = hashlib.sha256(), 0
    with request(url) as response, destination.open("wb") as output:
        while True:
            chunk = response.read(8 * 1024 * 1024)
            if not chunk:
                break
            output.write(chunk)
            digest.update(chunk)
            size += len(chunk)
    return size, digest.hexdigest()


def safe_destination(root: Path, relative: str) -> Path:
    pure = PurePosixPath(relative)
    if pure.is_absolute() or ".." in pure.parts or not pure.parts:
        raise ValueError(f"Unsafe release path: {relative!r}")
    target = root.joinpath(*pure.parts)
    if root.resolve() not in target.resolve().parents:
        raise ValueError(f"Release path escapes output directory: {relative!r}")
    return target


def fetch_release(tag: str, output: Path) -> None:
    output = Path(output)
    if output.exists():
        raise FileExistsError(f"Output directory already exists: {output}")
    encoded_tag = urllib.parse.quote(tag, safe="")
    api_url = f"https://api.github.com/repos/{REPOSITORY}/releases/tags/{encoded_tag}"
    with request(api_url) as response:
        release = json.loads(response.read().decode("utf-8"))
    if release.get("tag_name") != tag:
        raise ValueError("GitHub returned a release for a different tag")
    assets = {item["name"]: item for item in release.get("assets", [])}
    required = {"distribution_manifest.json", "SHA256SUMS", "README.md"}
    missing = sorted(required - set(assets))
    if missing:
        raise ValueError("Release is missing required metadata assets: " + ", ".join(missing))

    output.parent.mkdir(parents=True, exist_ok=True)
    staging = Path(tempfile.mkdtemp(prefix=f".{output.name}.partial-", dir=output.parent))
    try:
        sums_path = staging / "SHA256SUMS"
        download(assets["SHA256SUMS"]["browser_download_url"], sums_path)
        sums: dict[str, str] = {}
        for line in sums_path.read_text(encoding="utf-8").splitlines():
            parts = line.split(maxsplit=1)
            if len(parts) != 2 or len(parts[0]) != 64:
                raise ValueError("Malformed SHA256SUMS file")
            sums[parts[1].lstrip("* ")] = parts[0].lower()

        dist_path = staging / "distribution_manifest.json"
        size, digest = download(assets["distribution_manifest.json"]["browser_download_url"], dist_path)
        if digest != sums.get("distribution_manifest.json"):
            raise ValueError("Distribution manifest SHA-256 mismatch")
        distribution = json.loads(dist_path.read_text(encoding="utf-8"))
        if distribution.get("schema") != "veyra.historical_pvp_distribution_manifest.v1":
            raise ValueError("Unsupported distribution manifest schema")
        if distribution.get("release_tag") != tag or distribution.get("repository") != REPOSITORY:
            raise ValueError("Distribution manifest release identity mismatch")

        for filename in ("README.md",):
            target = staging / filename
            size, digest = download(assets[filename]["browser_download_url"], target)
            if digest != sums.get(filename):
                raise ValueError(f"{filename} SHA-256 mismatch")

        for item in distribution.get("assets", []):
            name = item.get("name")
            if name not in assets:
                raise ValueError(f"Release asset is missing: {name}")
            if assets[name].get("size") != item.get("bytes"):
                raise ValueError(f"GitHub asset size mismatch: {name}")
            target = safe_destination(staging, item["path"])
            size, digest = download(assets[name]["browser_download_url"], target)
            if size != item.get("bytes") or digest != item.get("sha256"):
                raise ValueError(f"Downloaded asset failed size/SHA-256 verification: {name}")
            expected_sums = sums.get(item["path"])
            if expected_sums and expected_sums != digest:
                raise ValueError(f"SHA256SUMS disagrees for {name}")

        # Distribution manifest and readme were separately downloaded above.
        if sums.get("distribution_manifest.json") != sha256_file(dist_path):
            raise ValueError("Distribution manifest checksum receipt mismatch")
        shutil.copyfile(sums_path, staging / "metadata" / "SHA256SUMS")
        staging.rename(output)
    except Exception:
        shutil.rmtree(staging, ignore_errors=True)
        raise


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with Path(path).open("rb") as stream:
        for chunk in iter(lambda: stream.read(8 * 1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--tag", required=True, help="Exact immutable GitHub Release tag")
    parser.add_argument("--output", type=Path, default=Path("veyra-historical-pvp"))
    args = parser.parse_args()
    fetch_release(args.tag, args.output)
    print(f"Downloaded and verified {args.tag} into {args.output}")
    print("Parquet families are under parquet/<family>/ and can be read as PyArrow datasets.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
