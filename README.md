![Meridian — map skills practice that works offline](docs/assets/meridian-hero.svg)

# Meridian

**Free, offline-capable geography practice on fictional 6 × 6 local maps.** Meridian builds deterministic packs for grid references, compass directions, three-figure bearings, scale and straight-line distance. No accounts, pupil logins, telemetry, remote assets or paid APIs.

> **Status: v0.1.0 technical preview.** This is not a v1.0 release, has not been through a classroom pilot or teacher review, and the desktop builds are unsigned cross-builds.

## Try it now

[**Open the hosted app**](https://read-meridian-master-technical-beacon.freecode.build/) · [**Download the static site ZIP**](release/meridian-0.1.0-static.zip) · [**Download the standalone sample lesson**](release/meridian-0.1.0-standalone-sample.html) · [**Download the source ZIP**](release/meridian-0.1.0-source.zip) · [**Checksums**](release/SHA256SUMS.txt)

- **Hosted PWA:** install it from a Chromium or Firefox address bar, or add it to the home screen. After the first load the service worker precaches the whole app and it reloads with the network off.
- **Static ZIP:** upload the extracted `dist/` folder to any HTTPS static host. It has no server-side requirements.
- **Standalone HTML:** one self-contained file that opens by double-click from a USB stick or shared drive. It runs the pure map engine in memory, exposes no teacher controls or answer key, and clears progress on reload.
- **Source ZIP:** the complete project except `node_modules`, `dist` and generated release archives.
- **GitHub Desktop upload ZIP:** [meridian-0.1.0-github-desktop.zip](release/meridian-0.1.0-github-desktop.zip) extracts to one repository folder containing the source, workflows, docs, screenshots and the downloads above. Add that folder as a local repository in GitHub Desktop, commit, and publish. The `START-HERE-GITHUB-DESKTOP.txt` file inside has the exact steps.

### Desktop apps

The Electron shell wraps the same offline app and adds a native window, menus and **File → Print** (`Ctrl+P` / `Cmd+P`). It uses a private `meridian://app/` scheme, sandboxed renderer, no Node integration, refused popups/external navigation, and no network port.

Desktop builds are **not committed to this repository** (each is roughly 100 MB and the workspace rejects that payload). The release workflow in `.github/workflows/release.yml` builds `win32-x64`, `darwin-arm64`, `darwin-x64` and `linux-x64`; pushing a `v*` tag publishes them as GitHub Release assets with `SHA256SUMS.txt`. Cross-built apps are **unsigned and have not been launched on any target desktop OS**; macOS builds need signing/notarisation on a Mac before public distribution, and Windows SmartScreen may warn until signed. Until the repository owner publishes a tagged release, there is no hosted desktop download button to point at — the static ZIP and standalone file above are the real, working downloads today.

## Screenshots

| Home | Pack preview |
| --- | --- |
| ![Home page](docs/screenshots/home-desktop.png) | ![Pack preview with action bar](docs/screenshots/preview-desktop.png) |
| **Practice** | **Attempt summary** |
| ![Practice question with feedback tools](docs/screenshots/practice-desktop.png) | ![Attempt summary](docs/screenshots/summary-desktop.png) |
| **Classroom board** | **Worksheet print view** |
| ![Board mode showing an answer](docs/screenshots/board-desktop.png) | ![Worksheet print preview](docs/screenshots/worksheet-print.png) |
| **Standalone practice file** | **Phone layout** |
| ![Standalone file opened from file://](docs/screenshots/standalone-desktop.png) | ![Home page at 390 px](docs/screenshots/home-phone.png) |

Actual Chromium screenshots from the production build, captured by `scripts/browser-verify.mjs`.

## What is in a pack

- Fictional maps only: six landmarks on a six-by-six grid, one unambiguous north arrow, border labels and a grid-square scale legend.
- Five skills: four/six-figure grid references (read and locate), four/eight-point compass directions, certified three-figure bearings with a clockwise circular ±2° tolerance, scale bars and ratio scales (exact half-up rounding), and straight-line distance (works without screen-centimetre claims).
- Deterministic generator and marker versions: `MR-GEN-1`, `MR-MARK-1`, `MR-CONTENT-1`, `MR-ACT-1`.
- Canonical one-line JSON, SHA-256 digest of the canonical core, strict import that regenerates and compares the entire core, and compact `MR1.` recipes / `#activity=` share links.
- Teacher tools: save up to 20 packs in browser IndexedDB, board mode, separate worksheet and answer-key print views, JSON and standalone export.
- Student practice: one question at a time, targeted feedback after mistakes, hints/tools/solution shown recorded separately, honest first-answer summary.

## Conventions worth knowing

- Leading zeros are kept; eastings come before northings; north is up.
- Scale and ratio questions state their own paper-map premise. No question asks a pupil to measure a centimetre on an unknown screen.
- Bearings use a certified reduced-slope catalogue and whole degrees; answers are accepted within ±2° clockwise, including across 000°/360°.
- Distance uses exact integer squared-tick geometry with half-up rounding.

See [Help and conventions](docs/HELP.md), [Architecture](docs/ARCHITECTURE.md), [Release guide](docs/RELEASE.md), [Traceability](docs/TRACEABILITY.md) and [Handoff](HANDOFF.md).

## Develop and verify

Requires Node 22+ and Python 3.10+.

```bash
npm install
npm run dev             # Vite dev server
npm run typecheck       # tsc --noEmit
npm test                # Vitest unit, generator, marking, standalone and 10,000-case corpus tests
npm run build           # standalone IIFE -> inline template -> hosted Vite build -> sw.js + release-info.json
npm run test:release    # 54-check static/PWA/standalone release gate
npm run test:independent # stdlib Python cross-check of the sample pack (23 checks)
npm run verify          # typecheck + tests + build + release gate + independent check
```

Browser verification uses Playwright Chromium and is kept separate because it needs a downloaded browser:

```bash
npm install --no-save playwright@1.56.1
npx playwright install chromium
npm run build
npm run test:browser    # 35 checks: SW, offline reload, board/practice/summary, print isolation, downloads, file:// standalone, phone overflow, screenshots
```

On a bare Debian container: `npx playwright install-deps chromium`. If a browser cannot be installed, rely on `npm run verify` and report the browser checks as unverified.

Build release archives locally with `npm run build && python3 scripts/make_release.py`. Add `--desktop` after running `npm run desktop:package all` to include Electron ZIPs; run `npm run test:desktop` on a machine with a display to smoke-test the Linux package.

## Privacy, accessibility and licence

Everything runs locally in the browser or desktop package. There are no analytics, accounts, cookies or network calls after load. Library data stays in this browser's IndexedDB; standalone files use memory only. The UI has skip links, labelled controls, visible focus, logical headings, keyboard-operable map questions, reduced-motion support and print styles.

MIT licence. Maps are fictional; do not use Meridian for real navigation or real survey work.
