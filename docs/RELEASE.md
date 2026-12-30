# Release guide — v0.1.0 technical preview

## What a release contains

- `meridian-0.1.0-static.zip`: complete `dist/` PWA and static site (hosted entry `index.html`).
- `meridian-0.1.0-standalone-sample.html`: sample lesson embedded into the standalone template, ready for `file://`.
- `meridian-0.1.0-source.zip`: source, tests, scripts, docs, screenshots and sample files without `node_modules`, `dist` or release archives.
- Optional desktop archives from `python3 scripts/make_release.py --desktop` after `npm run desktop:package all`: `Meridian-0.1.0-win32-x64.zip`, `Meridian-0.1.0-darwin-arm64.zip`, `Meridian-0.1.0-darwin-x64.zip`, `Meridian-0.1.0-linux-x64.zip`.
- `SHA256SUMS.txt` and `RELEASE-MANIFEST.json`.

## Commands

```bash
npm ci
npm run verify
npm run build
python3 scripts/make_release.py                  # static, standalone, source, checksums
npm run desktop:package all                      # Electron cross-builds (large)
python3 scripts/make_release.py --desktop        # also zips desktop folders
```

`npm run test:browser` needs Playwright Chromium and is documented in the README.

## Signing and target-OS testing

Electron packages produced on Linux with `@electron/packager` are unsigned. Windows SmartScreen may warn; macOS requires signing/notarisation on a Mac; Linux packages need a display-enabled smoke test (`npm run test:desktop`). Packaging success on Linux is not evidence that the binary launches on Windows or macOS. Never describe these builds as signed, audited or classroom-tested.

## Publication (owner action only)

`.github/workflows/pages.yml` deploys `dist/` to GitHub Pages on pushes to `main` or manual dispatch. `.github/workflows/release.yml` builds and uploads artifacts on manual dispatch and attaches archives/checksums to a GitHub Release on `v*` tags. No tag, release, push or deployment is performed by the assistant. Use GitHub encrypted secrets/host settings for any signing credentials; never commit them.

## Rollback

Service workers are content-hashed (`meridian-v0.1.0-<12hex>`); activating a new build deletes older `meridian-` caches. To roll back a static host, redeploy the previous static ZIP; clients receive the previous worker on next visit/reload.
