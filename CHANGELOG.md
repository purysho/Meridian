# Changelog

## Unreleased — MR-RH-001 hardening (source candidate, still 0.1.0 technical preview)

- Reconciled README, release guide, repository-settings guide, traceability, help and cumulative handoff with the live `v0.1.0` GitHub Release/Pages state, honest installer limits and real test counts.
- Removed the broken public GitHub Desktop upload ZIP link; the owner-only upload bundle is now opt-in via `python3 scripts/make_release.py --github-desktop` and git-ignored.
- Restored and expanded `npm run test:browser`: Playwright declared as exact devDependency `1.56.1`; added `npm run test:browser:firefox`. Chromium production run passes 52/52 checks (version and evidence recorded in `docs/RELEASE_HARDENING.md` and `docs/release-evidence/browser-verification.json`). Firefox is NOT RUN in this workspace.
- Added `.github/workflows/verify.yml` with non-publishing `npm run verify` and separate Chromium/Firefox browser jobs.
- Added strict installer-artifact gate (`scripts/verify-installer-artifacts.mjs`: `--single`, `--finalize`, `--check`, `--self-test`) wired into the native installer workflow and `npm run verify`; 8/8 self-tests pass.
- Added five golden compatibility fixtures (`tests/fixtures/golden-fixtures.json`, `tests/golden.test.ts`) and three deterministic B09 review packs/keys (`docs/b09-review/`).
- Added `docs/RELEASE_HARDENING.md` (R01–R10 status, browser/platform matrix, manual target-device checks, blockers); engine rules and scope unchanged.

## 0.1.0 — technical preview

- One-click desktop installers built by native CI runners and published as `v0.1.0` release assets; README badge buttons target those exact asset names.

- Deterministic fictional-map generator, marker and canonical activity interchange (`MR-GEN-1`, `MR-MARK-1`, `MR-CONTENT-1`, `MR-ACT-1`).
- Hosted offline PWA with generated service worker, installable manifest and icons.
- Standalone single-file student practice export with hashed inline CSP and in-memory progress.
- Teacher create/preview/library/board/print/export flows and student practice/feedback/summary.
- Electron desktop shell and cross-packaging scripts (unsigned, target-OS launch not yet verified).
- One-click installer targets via `electron-builder`: Windows NSIS setup, macOS universal DMG and Linux AppImage, with native GitHub Actions matrix, `v0.1.0` release publishing and README badge download buttons.
- Mosaic-style README description, live-demo header, screenshot grid, repo About copy and social preview.
- Independent Python verification, browser verification, screenshots, docs, workflows and release archive builder.
