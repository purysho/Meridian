# Changelog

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
