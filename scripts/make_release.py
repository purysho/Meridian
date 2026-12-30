#!/usr/bin/env python3
"""Build Meridian repository release archives and checksums (Python stdlib only).
Usage: python3 scripts/make_release.py [--github-desktop]
Creates release/meridian-<version>-static.zip, -standalone-sample.html,
-source.zip and (when unpacked desktop builds already exist) per-target ZIPs,
then writes SHA256SUMS.txt and RELEASE-MANIFEST.json.

With --github-desktop it also creates the local owner-only upload bundle
release/meridian-<version>-github-desktop.zip: one extract-and-publish folder
for GitHub Desktop containing the repository files, .github workflows, docs,
screenshots and the downloadable release artifacts (but not node_modules,
dist, release archives or large desktop binaries, and never itself). That
bundle is not linked from the public README and is not a GitHub Release asset.

The one-click desktop installers attached to a GitHub Release
(Meridian-Windows-Setup.exe, Meridian-macOS.dmg, Meridian-Linux.AppImage and
SHA256SUMS.txt) are built separately by .github/workflows/release.yml on
native runners; this script does not create or verify them.
"""
from __future__ import annotations
import base64, hashlib, json, sys, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
RELEASE = ROOT / "release"
VERSION = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]
INCLUDE_DESKTOP = "--desktop" in sys.argv or True  # existing unpacked builds are always archived
DESKTOP_TARGETS = ["win32-x64", "darwin-arm64", "darwin-x64", "linux-x64"]
EXCLUDE_DIRS = {".git", "node_modules", "dist", "release", ".cache", ".vite"}
EXCLUDE_NAMES = {".DS_Store", "Thumbs.db"}

def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()

def add_tree(zf: zipfile.ZipFile, directory: Path, arc_prefix: str, exclude=(), exclude_dirs=EXCLUDE_DIRS) -> None:
    for path in sorted(directory.rglob("*")):
        rel = path.relative_to(directory)
        if any(part in exclude_dirs for part in rel.parts) or path.name in EXCLUDE_NAMES:
            continue
        if any(rel == e or e in rel.parents for e in exclude):
            continue
        arc = f"{arc_prefix}/{rel.as_posix()}"
        if path.is_dir():
            continue
        info = zipfile.ZipInfo(arc, date_time=(2026, 1, 1, 0, 0, 0))
        info.compress_type = zipfile.ZIP_DEFLATED
        info.external_attr = 0o644 << 16
        zf.writestr(info, path.read_bytes(), compresslevel=9)

def add_desktop_tree(zf: zipfile.ZipFile, directory: Path, arc_prefix: str) -> None:
    for path in sorted(directory.rglob("*")):
        arc = f"{arc_prefix}/{path.relative_to(directory).as_posix()}"
        if path.is_symlink():
            info = zipfile.ZipInfo(arc, date_time=(2026, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = (0o120777 << 16)
            zf.writestr(info, path.readlink().as_posix().encode("utf-8"))
        elif path.is_file():
            mode = path.stat().st_mode & 0o777
            info = zipfile.ZipInfo(arc, date_time=(2026, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.create_system = 3
            info.external_attr = (0o100000 | mode) << 16
            zf.writestr(info, path.read_bytes(), compresslevel=6)

def main() -> int:
    if not (DIST / "index.html").is_file():
        print("dist/index.html missing; run npm run build first", file=sys.stderr)
        return 2
    RELEASE.mkdir(exist_ok=True)
    built: list[dict] = []

    def finish(path: Path, kind: str, extra: dict | None = None) -> None:
        built.append({"file": path.name, "kind": kind, "bytes": path.stat().st_size, "sha256": sha256(path), **(extra or {})})
        print(f"built {path.name} ({path.stat().st_size / 1024:.1f} KiB)")

    static_zip = RELEASE / f"meridian-{VERSION}-static.zip"
    with zipfile.ZipFile(static_zip, "w", zipfile.ZIP_DEFLATED) as zf:
        add_tree(zf, DIST, "dist")
    finish(static_zip, "static-pwa")

    template = (DIST / "standalone-template.html").read_text(encoding="utf-8")
    activity = json.loads((ROOT / "docs/samples/sample-activity.json").read_text(encoding="utf-8"))
    canonical = json.dumps(activity, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    payload = base64.urlsafe_b64encode(canonical.encode("utf-8")).decode("ascii").rstrip("=")
    if template.count("__MERIDIAN_PAYLOAD__") != 1:
        raise SystemExit("standalone template must contain exactly one payload slot")
    standalone = RELEASE / f"meridian-{VERSION}-standalone-sample.html"
    standalone.write_text(template.replace("__MERIDIAN_PAYLOAD__", payload), encoding="utf-8")
    finish(standalone, "standalone-sample", {"activityDigest": activity["digest"]})

    source_zip = RELEASE / f"meridian-{VERSION}-source.zip"
    with zipfile.ZipFile(source_zip, "w", zipfile.ZIP_DEFLATED) as zf:
        add_tree(zf, ROOT, f"meridian-{VERSION}", exclude=(Path("desktop/stage"), Path("desktop/unpacked")))
    finish(source_zip, "source")

    desktop_built = []
    for target in DESKTOP_TARGETS:
        directory = RELEASE / "desktop-unpacked" / f"Meridian-{target}"
        if not directory.is_dir():
            continue
        archive = RELEASE / f"Meridian-{VERSION}-{target}.zip"
        with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as zf:
            add_desktop_tree(zf, directory, directory.name)
        finish(archive, "desktop-unsigned-unverified", {"target": target, "signed": False, "verifiedOnTarget": False})
        desktop_built.append(target)

    (RELEASE / "SHA256SUMS.txt").write_text("".join(f"{item['sha256']}  {item['file']}\n" for item in built), encoding="utf-8")
    manifest = {
        "name": "Meridian", "version": VERSION, "technicalPreview": True,
        "note": "Repository artifacts built by scripts/make_release.py. The one-click desktop installers attached to a GitHub Release are built separately by .github/workflows/release.yml on native runners; they are unsigned (or ad-hoc signed) and are not launched on target operating systems by this script.",
        "desktopTargetsBuilt": desktop_built,
        "desktopTargetsMissing": [t for t in DESKTOP_TARGETS if t not in desktop_built],
        "artifacts": built,
    }
    (RELEASE / "RELEASE-MANIFEST.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"wrote SHA256SUMS.txt and RELEASE-MANIFEST.json ({len(built)} artifacts; desktop: {desktop_built or 'none'})")

    if "--github-desktop" not in sys.argv:
        print("skipped meridian-*-github-desktop.zip (owner-only local bundle; pass --github-desktop to build it)")
        return 0

    # One folder to extract and publish from GitHub Desktop. It includes the
    # repository itself plus release/ so the repository's download links
    # resolve as soon as the folder is published. It is not listed inside its
    # own SHA256SUMS.txt (that would be recursive); a sibling .sha256 is
    # written. This bundle is not a GitHub Release asset and is not linked
    # from the public README.
    github_zip = RELEASE / f"meridian-{VERSION}-github-desktop.zip"
    github_sha = RELEASE / f"{github_zip.name}.sha256"
    for stale in (github_zip, github_sha):
        stale.unlink(missing_ok=True)
    upload_dirs = {"node_modules", "dist", "dist-standalone", ".git", ".cache", ".vite", "coverage"}
    upload_exclude = (
        Path("desktop/stage"),
        Path("desktop/unpacked"),
        Path("release/desktop-unpacked"),
        Path("release/tmp"),
        Path(f"release/{github_zip.name}"),
        Path(f"release/{github_sha.name}"),
    )
    with zipfile.ZipFile(github_zip, "w", zipfile.ZIP_DEFLATED) as zf:
        add_tree(zf, ROOT, f"meridian-{VERSION}", exclude=upload_exclude, exclude_dirs=upload_dirs)
        start = zipfile.ZipInfo(f"meridian-{VERSION}/START-HERE-GITHUB-DESKTOP.txt", date_time=(2026, 1, 1, 0, 0, 0))
        start.compress_type = zipfile.ZIP_DEFLATED
        start.external_attr = 0o644 << 16
        zf.writestr(start, GITHUB_START_TEXT.replace("{version}", VERSION), compresslevel=9)
    digest = sha256(github_zip)
    github_sha.write_text(f"{digest}  {github_zip.name}\n", encoding="utf-8")
    print(f"built {github_zip.name} ({github_zip.stat().st_size / 1024:.1f} KiB; sha256 {digest})")
    return 0

GITHUB_START_TEXT = """Meridian {version} — publish with GitHub Desktop
====================================================

This archive is a complete repository folder. It contains the source, tests,
GitHub workflows, docs, screenshots, sample files and the release/ downloads
linked from README.md. It deliberately does not contain node_modules, dist or
the large unsigned desktop binaries.

1. Extract this archive somewhere permanent (for example Documents/GitHub).
   You should have one folder named meridian-{version} containing README.md.
2. Open GitHub Desktop and choose File > Add Local Repository.
3. Select the extracted meridian-{version} folder. If GitHub Desktop says it
   is not a Git repository yet, choose the option to create a repository here.
4. Review the files in Changes, write a commit message such as
   "Meridian {version} technical preview", and click Commit to main.
5. Click Publish repository. Choose public visibility if you want the README
   links, screenshots and GitHub Pages workflow to be available to everyone.
6. On GitHub, open Settings > Pages and set Source to GitHub Actions. The
   included pages.yml workflow then publishes the hosted app from main.
7. For a first release, open the Actions tab and run "Build desktop installers"
   on main. It builds Meridian-Windows-Setup.exe, Meridian-macOS.dmg and
   Meridian-Linux.AppImage on native runners, then publishes the v{version}
   GitHub Release with those assets and SHA256SUMS.txt. The README download
   buttons use releases/latest/download and become live as soon as that Release
   exists. If a Release for v{version} already exists, do not replace its
   binaries: bump the version to a new patch release first, then tag it.

The installers are unsigned or ad-hoc signed until certificates are configured.
Run them on each target operating system and sign them before wider public
distribution. Also paste the repository description from
docs/GITHUB-REPO-SETTINGS.md into the GitHub About panel. Nothing is pushed or
published until you click Publish repository in GitHub Desktop.
"""


if __name__ == "__main__":
    raise SystemExit(main())
