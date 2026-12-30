# Release guide — v0.1.0 technical preview

## Current public state (checked 30 December 2026)

| Item | State |
| --- | --- |
| Repository | <https://github.com/purysho/Meridian>, `main` |
| Latest release | [`v0.1.0`](https://github.com/purysho/Meridian/releases/tag/v0.1.0), technical preview, tag at `24e1e3515568` |
| Installer workflow | [run 52692741095](https://github.com/purysho/Meridian/actions/runs/52692741095), `workflow_dispatch`, success |
| Pages workflow | [run 52692348889](https://github.com/purysho/Meridian/actions/runs/52692348889), success; live app <https://purysho.github.io/Meridian/> |
| GitHub Release assets | `Meridian-Windows-Setup.exe`, `Meridian-macOS.dmg`, `Meridian-Linux.AppImage`, `SHA256SUMS.txt` |
| Repository `release/` files | `meridian-0.1.0-static.zip`, `meridian-0.1.0-source.zip`, `meridian-0.1.0-standalone-sample.html`, `RELEASE-MANIFEST.json`, `SHA256SUMS.txt` |
| Public GitHub Desktop ZIP | **Not published**; removed from the README link list and generated locally only on request |

The GitHub Release assets and the committed `release/` files are different artifact sets with different checksum files. Do not mix them up: `release/SHA256SUMS.txt` in the repository covers the static, standalone and source archives only. The Release asset `SHA256SUMS.txt` covers the three native installers only.

## Desktop installers (one-click downloads)

`electron-builder.yml` defines three native installer targets, and `.github/workflows/release.yml` builds each one on its matching runner:

| Platform | Runner | Output in `release/installers/` | Download name |
| --- | --- | --- | --- |
| Windows x64 | `windows-latest` | one-click per-user NSIS installer | `Meridian-Windows-Setup.exe` |
| macOS universal | `macos-15-intel` | DMG configured with Intel + Apple silicon slices | `Meridian-macOS.dmg` |
| Linux x64 | `ubuntu-22.04` | AppImage | `Meridian-Linux.AppImage` |

Installer jobs run `npm ci`, `npm run build`, then `npx electron-builder <platform> --publish never` with `CSC_IDENTITY_AUTO_DISCOVERY=false`. Before upload, `scripts/verify-installer-artifacts.mjs --single` refuses a missing, empty, misnamed or undersized output and writes a JSON manifest with its byte size and SHA-256. When all three jobs succeed, the release job downloads the artifacts, runs `--finalize` (exactly the three expected installers plus matching manifests, re-hashed, no unexpected files, writes `SHA256SUMS.txt`) and `--check`, then publishes a GitHub Release:

- tag push matching `package.json` such as `v0.1.1` (the workflow stops if the tag and version differ), or
- manual **Actions → Build desktop installers → Run workflow** on `main`, which targets `v<package.json version>`.

`v0.1.0` already exists. **Never overwrite its binaries silently.** If executable content changes and the owner authorises publication, bump the version to `0.1.1` consistently in `package.json`, `src/domain/version.ts` (`APP_VERSION`, `CACHE_PREFIX`), `electron-builder` metadata and archive names first, then publish as `v0.1.1`. Engine rule versions (`MR-GEN-1`, `MR-MARK-1`, `MR-CONTENT-1`, `MR-ACT-1`) are separate and change only for intentional, reviewed compatibility changes.

Local installer build on the matching OS:

```bash
npm ci
npm run desktop:build          # runs build, then electron-builder --publish never
node scripts/verify-installer-artifacts.mjs --single release/installers Meridian-Linux.AppImage
```

(replace the filename with the installer built on that OS). Output goes to the git-ignored `release/installers/` directory. Never commit installers.

## Static, standalone and source archives

`python3 scripts/make_release.py` (after `npm run build`) writes:

- `meridian-0.1.0-static.zip`: complete `dist/` PWA and static site.
- `meridian-0.1.0-standalone-sample.html`: sample lesson embedded into the standalone template, ready for `file://`.
- `meridian-0.1.0-source.zip`: source, tests, scripts, `.github` workflows, docs, screenshots, golden fixtures and review samples without `node_modules`, `dist` or release archives.
- `SHA256SUMS.txt` and `RELEASE-MANIFEST.json` for those artifacts (plus per-target ZIPs only if unpacked desktop folders already exist under `release/desktop-unpacked/`).

The source ZIP excludes `release/` so archives never nest inside each other.

The older cross-platform ZIP packager (`npm run desktop:package all`) remains available for unpacked folders under `release/desktop-unpacked/`. It is not the one-click installer path used by the README buttons.

## Local GitHub Desktop upload bundle

The owner-only upload bundle is not committed, not linked from the public README and not a GitHub Release asset. When a single folder for GitHub Desktop is actually wanted, generate it locally:

```bash
npm run build
python3 scripts/make_release.py --github-desktop
```

This writes `release/meridian-0.1.0-github-desktop.zip` and its sibling `.sha256`. It contains one `meridian-0.1.0/` folder with source, workflows, docs, screenshots and the repository `release/` downloads, excluding `node_modules`, `dist`, desktop staging folders, `release/desktop-unpacked`, `release/tmp` and the bundle itself (so it is never recursive). Verify membership before using it:

```bash
unzip -t release/meridian-0.1.0-github-desktop.zip
unzip -l release/meridian-0.1.0-github-desktop.zip | grep -E 'github-desktop.zip$'   # must not match inside the archive
```

The archive is deterministic (fixed timestamps), so it is reproducible from a clean checkout with the same files. It also contains `START-HERE-GITHUB-DESKTOP.txt`. The public GitHub Desktop instructions are only needed if the owner chooses to use this bundle; the ordinary GitHub pull/push route works without it.

## Signing and target-OS testing

All current installers are unsigned or ad-hoc signed. Windows SmartScreen may warn; macOS needs signing/notarisation on a Mac for a clean first launch; Linux AppImages need `chmod +x` and a display-enabled launch test. Packaging success on a runner is not evidence that the app launches on that OS. Never describe these builds as signed, audited, classroom-tested or v1.0. Manual checks are listed in [RELEASE_HARDENING.md](RELEASE_HARDENING.md#manual-target-device-checks-mr-r10).

The local Linux packaging evidence is in `docs/release-evidence/installer-build.json`. `npm run test:desktop` smoke-tests the staged Linux package on a machine with a display. Use GitHub encrypted secrets or host signing settings for certificates; never commit them.

## Verification workflows

- `.github/workflows/pages.yml` runs `npm run verify` and deploys `dist/` to GitHub Pages on pushes to `main` or manual dispatch.
- `.github/workflows/verify.yml` runs `npm run verify` and separate Chromium and Firefox production browser suites on pushes to `main`, pull requests and manual dispatch. It uploads browser evidence and never publishes.
- `.github/workflows/release.yml` builds, verifies and publishes the native desktop installers and installer `SHA256SUMS.txt`.

No push, tag, release or deployment is performed by the hardening workspace.

## Rollback

Service workers are content-hashed (`meridian-v<version>-<12hex>`); activating a new build deletes older `meridian-` caches. Redeploying a previous static ZIP rolls clients back on their next visit. For a bad installer release, mark the GitHub Release as a draft or publish a corrected patch tag/version rather than replacing historical binaries in place.
