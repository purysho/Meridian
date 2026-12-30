# Handoff — Meridian v0.1.0 technical preview

## Done

- Complete vanilla TypeScript/Vite app, domain engine, storage, standalone build, generated service worker, icons/manifest, Electron shell, docs/README/screenshots.
- `npm run verify` gate: typecheck, Vitest unit + 10,000-case corpus, production build, 54-check release gate, 23-check independent Python verifier.
- Production Chromium pass: 35/35 checks (real SW install/cache, offline reload, preview/board/practice/summary, wrong/correct feedback, worksheet/key isolation, print media, JSON/standalone downloads, `file://` standalone with no network, phone overflow, no console/page/CSP errors).
- `scripts/make_release.py` builds static/source ZIPs, standalone sample, checksums and optional desktop ZIPs.

## Unfinished / owner-gated

- **Desktop one-click buttons:** cross-packaged Electron apps are large and not persisted here; no repository remote or tagged GitHub Release exists, so no real hosted desktop download URL can be linked yet. Run `.github/workflows/release.yml` on a `v0.1.0` tag, verify the uploaded ZIPs/checksums, then add release asset buttons to README. Desktop apps are unsigned and were not launched on Windows/macOS/Linux target desktops; test the Linux package with `npm run test:desktop` on a display-enabled machine.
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
