# Handoff — Meridian v0.1.0 technical preview

## Done

- Complete vanilla TypeScript/Vite app, domain engine, storage, standalone build, generated service worker, icons/manifest, Electron shell, docs/README/screenshots.
- `npm run verify` gate: typecheck, Vitest unit + 10,000-case corpus, production build, 54-check release gate, 23-check independent Python verifier.
- Production Chromium pass: 35/35 checks (real SW install/cache, offline reload, preview/board/practice/summary, wrong/correct feedback, worksheet/key isolation, print media, JSON/standalone downloads, `file://` standalone with no network, phone overflow, no console/page/CSP errors).
- `scripts/make_release.py` builds static/source ZIPs, standalone sample, GitHub Desktop upload ZIP and checksums.
- Mosaic-style README with live demo at `https://purysho.github.io/Meridian/`, one-click installer badge buttons targeting `purysho/Meridian` release assets, and repo About copy in `docs/GITHUB-REPO-SETTINGS.md`.
- `electron-builder.yml` and `.github/workflows/release.yml` produce `Meridian-Windows-Setup.exe`, `Meridian-macOS.dmg`, `Meridian-Linux.AppImage` and `SHA256SUMS.txt` on native runners; a manual run from `main` or a `v0.1.0` tag publishes the Release that activates the README buttons.

## Unfinished / owner-gated

- **Desktop one-click buttons:** README buttons are wired to `https://github.com/purysho/Meridian/releases/latest/download/…`, but no Release exists yet. Push `main`, then run **Actions → Build desktop installers → Run workflow** (or push a `v0.1.0` tag) and verify all four assets and `SHA256SUMS.txt`. Installers are unsigned/ad-hoc signed and were not launched on Windows/macOS target desktops; a local Linux AppImage build is tested in CI/workspace only as packaging evidence. Run the installers on each target OS and sign them before wider public distribution.
- Publish/deploy only when the owner explicitly asks. No push, tag, release, Pages deployment or external communication has been done.
- Browser verification ran in Chromium only; Firefox/Safari and real screen-reader testing remain open.
- Not teacher-reviewed, piloted, signed or v1.0.

## Rebuild

```bash
npm ci && npm run verify
python3 scripts/make_release.py
# optional desktop archives
npm run desktop:package all && python3 scripts/make_release.py --desktop
```

See `docs/RELEASE.md`, `docs/TRACEABILITY.md` and `docs/release-evidence/` for evidence.
