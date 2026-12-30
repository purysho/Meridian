# Release guide — v0.1.0 technical preview

## Desktop installers (one-click downloads)

`electron-builder.yml` defines three native installer targets, and `.github/workflows/release.yml` builds each one on its matching runner:

| Platform | Runner | Output in `release/installers/` | README download name |
| --- | --- | --- | --- |
| Windows x64 | `windows-latest` | one-click per-user NSIS installer | `Meridian-Windows-Setup.exe` |
| macOS universal | `macos-15-intel` | DMG with Intel + Apple silicon slices | `Meridian-macOS.dmg` |
| Linux x64 | `ubuntu-22.04` | AppImage | `Meridian-Linux.AppImage` |

Installer jobs run `npm ci`, `npm run build`, then `npx electron-builder <platform> --publish never` with `CSC_IDENTITY_AUTO_DISCOVERY=false`, and upload the named artifact. When all three succeed, the release job downloads them, writes `SHA256SUMS.txt`, and publishes a GitHub Release:

- tag push `v0.1.0` (must match `package.json`), or
- manual **Actions → Build desktop installers → Run workflow** on `main`, which publishes `v<package.json version>`.

The README buttons use `https://github.com/purysho/Meridian/releases/latest/download/<asset>`, so they work as soon as that Release exists. Before then they lead to GitHub’s “Not Found” page; the README says so explicitly.

Local installer build on the matching OS:

```bash
npm ci
npm run desktop:build          # runs build, then electron-builder --publish never
```

Output goes to the git-ignored `release/installers/` directory. Never commit installers.

## Static, standalone and source archives

`python3 scripts/make_release.py` (after `npm run build`) writes:

- `meridian-0.1.0-static.zip`: complete `dist/` PWA and static site.
- `meridian-0.1.0-standalone-sample.html`: sample lesson embedded into the standalone template, ready for `file://`.
- `meridian-0.1.0-source.zip`: source, tests, scripts, `.github` workflows, docs, screenshots and samples without `node_modules`, `dist` or release archives.
- `meridian-0.1.0-github-desktop.zip`: one repository folder to extract and publish from GitHub Desktop, including `.github` and the `release/` downloads linked from README.
- `SHA256SUMS.txt`, `RELEASE-MANIFEST.json` and `meridian-0.1.0-github-desktop.zip.sha256`.

The older cross-platform ZIP packager (`npm run desktop:package all`) remains available for unpacked folders under `release/desktop-unpacked/`. It is not the one-click installer path used by the README buttons.

## Signing and target-OS testing

All current installers are unsigned cross-builds or ad-hoc signed. Windows SmartScreen may warn; macOS needs signing/notarisation on a Mac for a clean first launch; Linux AppImages need `chmod +x` and a display-enabled launch test. Packaging success on a runner is not evidence that the app launches on that OS. Never describe these builds as signed, audited, classroom-tested or v1.0.

Run `npm run test:desktop` on a machine with a display to smoke-test the staged Linux package. Use GitHub encrypted secrets or host signing settings for certificates; never commit them.

## Publication (owner action only)

`.github/workflows/pages.yml` deploys `dist/` to GitHub Pages on pushes to `main`, tags, or manual dispatch. `.github/workflows/release.yml` handles installers and the GitHub Release. No push, tag, release or deployment is performed by the assistant.

## Rollback

Service workers are content-hashed (`meridian-v0.1.0-<12hex>`); activating a new build deletes older `meridian-` caches. Redeploying a previous static ZIP rolls clients back on their next visit. For a bad installer release, delete or mark the GitHub Release as a draft and publish a corrected tag/version.
