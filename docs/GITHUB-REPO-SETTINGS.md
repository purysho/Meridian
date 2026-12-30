# GitHub repository settings

Use these values in the repository’s **About** panel (gear icon beside About on the repository home page). The README cannot change the About description itself.

## State checked 30 December 2026

- Homepage is already set to <https://purysho.github.io/Meridian/>.
- The About **description was still empty** (`description: null` from the GitHub API). Paste the text below.
- `v0.1.0` Release is published with `Meridian-Windows-Setup.exe`, `Meridian-macOS.dmg`, `Meridian-Linux.AppImage` and `SHA256SUMS.txt`; installer run 52692741095 and Pages run 52692348889 both succeeded.
- Whether the social preview has been uploaded cannot be checked through the API; upload it if the repository card is still the default.

## Description (paste into About)

> Meridian is a free, offline-capable map skills practice app for classrooms. Build deterministic packs on fictional 6×6 local maps covering grid references, compass directions, bearings, scale and straight-line distance, with board mode, worksheets, answer keys and standalone HTML.

Character count: 291 (GitHub’s limit is 350).

## Website

https://purysho.github.io/Meridian/

## Topics

`geography`, `geography-education`, `map-skills`, `grid-references`, `classroom-tools`, `teaching-tools`, `offline-first`, `pwa`, `electron`, `open-source`, `education`, `edtech`

## Social preview

Upload `docs/assets/social-preview.png` under **Settings → General → Social preview**. It is a 1280 × 640 PNG made for GitHub’s recommended social-card size. The same image sits near the top of `README.md`.

## Release state and future versions

The release buttons in `README.md` use `releases/latest/download/<asset>`. The public `v0.1.0` Release exists, so those buttons are live. The public README no longer links `meridian-0.1.0-github-desktop.zip`; that owner-only bundle is generated locally with `python3 scripts/make_release.py --github-desktop` and is not committed here.

For a later release after an authorised content change:

1. Bump the version consistently (`package.json`, `src/domain/version.ts` `APP_VERSION` and `CACHE_PREFIX`, archive names) to a new patch such as `0.1.1`. Do not replace `v0.1.0` binaries in place.
2. Commit, push `main`, and confirm **Deploy PWA to GitHub Pages** and **Verify (tests and browsers)** pass.
3. Push the matching tag `v0.1.1`, or run **Actions → Build desktop installers → Run workflow** on `main` once the version matches.
4. Confirm all three installer jobs passed, the release job’s artifact gate ran, and the new Release lists `Meridian-Windows-Setup.exe`, `Meridian-macOS.dmg`, `Meridian-Linux.AppImage` and `SHA256SUMS.txt`.
5. Download `SHA256SUMS.txt` from the Release and compare it with the assets you test. The README buttons follow `releases/latest`, so they switch to the new Release automatically.

## Asset names (must stay exact)

- `Meridian-Windows-Setup.exe`
- `Meridian-macOS.dmg`
- `Meridian-Linux.AppImage`

The download buttons in `README.md`, `electron-builder.yml`, `.github/workflows/release.yml` and `scripts/verify-installer-artifacts.mjs` use these exact names. If you rename an installer, update all four in the same commit.

## Signing

Installer jobs set `CSC_IDENTITY_AUTO_DISCOVERY=false`, so builds are unsigned or ad-hoc signed. Add signing certificates through GitHub encrypted secrets and a proper signing step later. Never commit certificates or passwords. Do not describe the current installers as signed, audited, piloted or v1.0.
