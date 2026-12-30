# Meridian

**Map skills practice that works offline.**  
A free, local-first geography practice studio by [Oliver Mclennan / Purysho](https://github.com/purysho).

### ▶ [Open Meridian — live demo](https://purysho.github.io/Meridian/)

## Download

[![Download for Windows x64](https://img.shields.io/badge/Download-Windows%20x64-0078D4?style=for-the-badge&logo=windows&logoColor=white)](https://github.com/purysho/Meridian/releases/latest/download/Meridian-Windows-Setup.exe)
[![Download for macOS universal](https://img.shields.io/badge/Download-macOS%20Universal-333333?style=for-the-badge&logo=apple&logoColor=white)](https://github.com/purysho/Meridian/releases/latest/download/Meridian-macOS.dmg)
[![Download for Linux AppImage](https://img.shields.io/badge/Download-Linux%20AppImage-FCC624?style=for-the-badge&logo=linux&logoColor=black)](https://github.com/purysho/Meridian/releases/latest/download/Meridian-Linux.AppImage)

The Windows installer is one-click: it installs for the current user and creates Desktop and Start menu shortcuts. macOS and Linux builds are not code-signed yet, so the first launch shows a warning — see [Desktop installers](#desktop-installers-windows-macos-linux). Every version will be on the [Releases page](https://github.com/purysho/Meridian/releases).

> **Release status:** [`v0.1.0`](https://github.com/purysho/Meridian/releases/tag/v0.1.0) is published as a technical preview. The three buttons above download from the latest GitHub Release: the Windows x64 setup, the macOS DMG (configured universal Intel + Apple silicon) and the Linux x64 AppImage, with `SHA256SUMS.txt` attached on the Releases page. They are unsigned or ad-hoc signed and have not been installed or launched on Windows or macOS by this workspace. The [live demo](https://purysho.github.io/Meridian/) and the [browser/standalone downloads](#other-downloads) work without installing anything.

Meridian builds short, self-marking geography practice from fictional six-by-six local maps. Teachers choose a preset or set skills, level, question count and seed; Meridian generates reproducible maps and questions for grid references, compass directions, three-figure bearings, scale and straight-line distance. It runs entirely on the device: no account, no cloud database, no telemetry and no remote runtime assets.

![Meridian — map skills practice that works offline](docs/assets/social-preview.png)

## Screenshots

Genuine captures from the Chromium suite against the production build, using the fictional sample pack.

| Home | Pack preview |
| --- | --- |
| ![Home page](docs/screenshots/home-desktop.png) | ![Pack preview with action bar](docs/screenshots/preview-desktop.png) |
| **Practice** | **Attempt summary** |
| ![Practice question with feedback tools](docs/screenshots/practice-desktop.png) | ![Attempt summary](docs/screenshots/summary-desktop.png) |
| **Classroom board** | **Worksheet print view** |
| ![Board mode showing an answer](docs/screenshots/board-desktop.png) | ![Worksheet print preview](docs/screenshots/worksheet-print.png) |
| **Standalone practice file** | **Phone layout** |
| ![Standalone file opened from file://](docs/screenshots/standalone-desktop.png) | ![Home page at 390 px](docs/screenshots/home-phone.png) |

More: [answer key](docs/screenshots/answer-key-desktop.png) · [help and conventions](docs/screenshots/help-desktop.png).

## Status

- Version: **0.1.0 technical preview** — not v1.0, not teacher-reviewed, not classroom-piloted.
- Repository: <https://github.com/purysho/Meridian>
- Public demo: **live** at <https://purysho.github.io/Meridian/>, deployed by `.github/workflows/pages.yml`. If the page looks stale after an update, hard-refresh once (Ctrl/Cmd+Shift+R).
- `npm run verify` passes: typecheck, 54 automated tests (including five pinned golden digests and generated B09 review packs), the 10,000-case geometry corpus with its independent oracle, production build, 54 release checks, 23 independent Python checks and 8 installer-artifact gate self-tests.
- Production Chromium suite passes against the built PWA: real service-worker install, offline reload, preview/board/practice/summary, support disclosure, print isolation and A4 PDFs, downloads, `file://` standalone, import/recipe rejection and round-trip, library persistence, 320 px / simulated 200% zoom layouts, phone overflow and screenshots. See [docs/release-evidence/](docs/release-evidence/) for the current results and browser versions; Firefox and WebKit results are recorded in [docs/RELEASE_HARDENING.md](docs/RELEASE_HARDENING.md).
- Desktop installers are built natively by `.github/workflows/release.yml`; run `52692741095` published `v0.1.0` with Windows, macOS and Linux assets plus `SHA256SUMS.txt`. Its GitHub Release assets are separate from the committed files under `release/`.

## What Meridian does

- Draw fictional 6 × 6 local maps with six landmarks, clear border labels, an unmistakable north arrow and a grid-square scale legend.
- Build deterministic packs from a preset or custom settings, a seed and a question count of 5, 10 or 15.
- Practise **grid references** (4- and 6-figure, read and locate), **compass directions** (4- and 8-point), **three-figure bearings** with a clockwise ±2° tolerance, **scale** bars and ratio scales, and **straight-line distance**.
- Give targeted feedback after a wrong answer instead of only a score; hints, tools and shown solutions are recorded separately from first answers.
- Use board mode for whole-class questioning, print a student worksheet, and print the answer key as a separate document that never rides along with the worksheet.
- Share a pack as a compact `MR1.` recipe or `#activity=` link, a canonical JSON file, or a single standalone HTML file that keeps answers in memory only.
- Save up to 20 packs and practice attempts in this browser’s IndexedDB; nothing is uploaded or synced.
- Install as a PWA or run the same app in the Electron desktop shell with native printing.

## Install as an app

Meridian is an installable Progressive Web App. Open the [live demo](https://purysho.github.io/Meridian/) or a local `npm run preview`, then use the browser’s **Install app** / **Add to Home Screen** option. The service worker precaches the app shell and reloads offline. The standalone HTML export works without any install: double-click it from a USB stick or shared drive.

### Desktop installers (Windows, macOS, Linux)

The three download buttons at the top point to the latest GitHub Release (`releases/latest/download/…`). `v0.1.0` was published by a manual run of `.github/workflows/release.yml` on native runners; a later tag push such as `v0.1.1` does the same, and the tag must match `package.json`’s version. Each build job now refuses a missing, empty or undersized installer and the release job re-verifies every manifest hash and `SHA256SUMS.txt` before publication.

- **Windows** — `Meridian-Windows-Setup.exe` (one-click NSIS installer, per-user, desktop and Start menu shortcuts). It is not code-signed yet, so SmartScreen may show “Windows protected your PC”; check the SHA-256 against `SHA256SUMS.txt` before deciding whether to run it. Installation, restart and uninstall on Windows have not been verified here.
- **macOS** — `Meridian-macOS.dmg` (configured universal Intel + Apple silicon; ad-hoc signed when no Apple certificate is configured). The actual architecture slices have not been independently inspected in this workspace, and launch on either architecture is unverified. Apple’s Gatekeeper will warn until signed and notarised.
- **Linux** — `Meridian-Linux.AppImage` (x64). Mark it executable once: `chmod +x Meridian-Linux.AppImage`, then double-click or run it. A local `electron-builder --linux AppImage` run on Linux produced the same filename (see [installer-build.json](docs/release-evidence/installer-build.json)); the published binary’s desktop launch is still an owner-device check.

The desktop shell loads the same offline app from a private `meridian://app/` protocol. It uses a sandboxed renderer, context isolation, no Node integration, denied popups/external navigation, only clipboard-write permission, and no network port. Service worker and release metadata are excluded from the package.

Build locally on the matching operating system with `npm run desktop:build`; the output lands in the git-ignored `release/installers/` folder and is never meant to be committed. `npm run desktop:run` launches the shell from a local build. The cross-platform ZIP packager remains available separately through `npm run desktop:package all`.

> **Honest limits:** The published Windows, macOS and Linux installers have not been installed, launched or uninstalled on their target desktops by this workspace, and packaging success on a CI runner is not launch evidence. macOS distribution needs signing/notarisation on a Mac; Windows SmartScreen may warn until signed. Manual target-device steps are in [docs/RELEASE_HARDENING.md](docs/RELEASE_HARDENING.md#manual-target-device-checks-mr-r10).

## Other downloads

These are files committed in the repository’s [`release/`](release/) folder, **not** GitHub Release assets (the GitHub Release carries the three desktop installers and `SHA256SUMS.txt`):

- [Static site ZIP](release/meridian-0.1.0-static.zip) — upload the extracted `dist/` folder to any HTTPS static host.
- [Standalone sample lesson](release/meridian-0.1.0-standalone-sample.html) — one self-contained file for `file://`.
- [Source ZIP](release/meridian-0.1.0-source.zip) — source, tests, scripts, docs, workflows and review samples without `node_modules`, `dist` or release archives.
- [SHA-256 checksums](release/SHA256SUMS.txt) · [release manifest](release/RELEASE-MANIFEST.json).

Worksheets and answer keys are printed from the app; browsers’ **Print → Save as PDF** produces PDFs (Meridian does not generate PDF files directly). The owner-only GitHub Desktop upload bundle is not published or linked here; build it locally with `python3 scripts/make_release.py --github-desktop` as described in the [release guide](docs/RELEASE.md#local-github-desktop-upload-bundle).

## Data and privacy

Everything runs locally in the browser or desktop package. There are no analytics, accounts, pupil logins, cookies or network calls after load. Library packs and attempts stay in this browser’s IndexedDB; standalone files use memory only and reloading clears the attempt. Browser storage is not necessarily encrypted, so use a private device profile where that matters.

## Quick start

Requires Node 22+ and Python 3.10+.

```bash
npm ci
npm run dev                # Vite development server
npm run verify             # typecheck + tests + production build + release/independent checks
npm run preview            # serve the production build (if available)
npm run desktop:run        # build and launch the Electron shell
npm run desktop:build      # native installer for the current OS (output: release/installers/)
npm run test:browser       # Playwright Chromium suite (needs browser install)
npm run test:browser:firefox  # same suite in Firefox (needs Firefox install)
```

Playwright is a declared dev dependency; browser binaries are downloaded separately and kept out of the repository:

```bash
npm ci
npx playwright install chromium firefox
npm run build
npm run test:browser
npm run test:browser:firefox
```

On a bare Debian container run `npx playwright install-deps chromium firefox` first. The verifier writes Chromium evidence to `docs/release-evidence/browser-verification.json` and Firefox evidence to `docs/release-evidence/browser-verification-firefox.json`; it exits non-zero if the browser is missing or any check fails. `.github/workflows/verify.yml` runs the same Chromium and Firefox suites in CI. WebKit/Safari, real mobile devices, screen readers and native target-OS installer launches remain manual/owner checks and are not claimed as passed.

Release archives are rebuilt with `npm run build && python3 scripts/make_release.py`. The standalone template is generated by the build and must never be edited by hand.

## Conventions worth knowing

- Leading zeros are kept; eastings come before northings; north is up.
- Scale and ratio questions state their own paper-map premise. No question asks a pupil to measure a centimetre on an unknown screen.
- Bearings use a certified reduced-slope catalogue and whole degrees; answers are accepted within ±2° clockwise, including across 000°/360°.
- Distance uses exact integer squared-tick geometry with half-up rounding.
- Generator and marker versions are pinned: `MR-GEN-1`, `MR-MARK-1`, `MR-CONTENT-1`, `MR-ACT-1`.
- Imports must be canonical one-line JSON, match the canonical-core SHA-256 digest, and regenerate to the exact same maps and questions.

## Documentation

- [Help and conventions](docs/HELP.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Release guide](docs/RELEASE.md)
- [Release hardening and evidence](docs/RELEASE_HARDENING.md)
- [B09 educator review pack](docs/B09-EDUCATOR-REVIEW-PACK.md)
- [GitHub repository settings and description](docs/GITHUB-REPO-SETTINGS.md)
- [Traceability](docs/TRACEABILITY.md)
- [Changelog](CHANGELOG.md)
- [Handoff and publication state](HANDOFF.md)

## Licence

[MIT](LICENSE) © 2026 Oliver Mclennan (Purysho). Maps are fictional; do not use Meridian for real navigation or survey work.

<!-- purysho-education-collection -->
## Purysho education collection

This project is part of the Purysho educational software portfolio, built around teacher control and practical classroom needs. Explore the [classroom tool catalogue](https://purysho.github.io/#tools) or the [developer portfolio](https://github.com/purysho). Consult this repository’s own licence, release notes and limitations before deployment.
