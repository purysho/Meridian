# GitHub repository settings

Use these values in the repository’s **About** panel (gear icon beside About on the repository home page). The README cannot change the About description itself.

## Description (paste into About)

> Meridian is a free, offline-capable map skills practice app for classrooms. Build deterministic packs on fictional 6×6 local maps covering grid references, compass directions, bearings, scale and straight-line distance, with board mode, worksheets, answer keys and standalone HTML.

Character count: 291 (GitHub’s limit is 350).

## Website

https://purysho.github.io/Meridian/

## Topics

`geography`, `geography-education`, `map-skills`, `grid-references`, `classroom-tools`, `teaching-tools`, `offline-first`, `pwa`, `electron`, `open-source`, `education`, `edtech`

## Social preview

Upload `docs/assets/social-preview.png` under **Settings → General → Social preview**. It is a 1280 × 640 PNG made for GitHub’s recommended social-card size. The same image sits near the top of `README.md`.

## Release setup, in order

1. Push `main` with GitHub Desktop. The **Deploy PWA to GitHub Pages** workflow publishes the hosted app.
2. Open **Settings → Pages** and confirm **Source** is **GitHub Actions** if the live demo is not already responding.
3. Open **Actions → Build desktop installers → Run workflow**, keeping the branch on `main`, and click **Run workflow**. On a manual run from `main`, the workflow publishes the `v<package.json version>` Release (`v0.1.0`) and attaches `Meridian-Windows-Setup.exe`, `Meridian-macOS.dmg`, `Meridian-Linux.AppImage` and `SHA256SUMS.txt`.
4. Wait for all three installer jobs and the release job to finish. Check the **Releases** page and confirm all four assets are present.
5. The README download buttons use `releases/latest/download/...` and become live at that point. Before a Release exists they return GitHub’s “Not Found” page.

A tag push such as `v0.1.0` also triggers the installer workflow; the tag must match `package.json`’s version or the workflow stops early.

## Asset names (must stay exact)

- `Meridian-Windows-Setup.exe`
- `Meridian-macOS.dmg`
- `Meridian-Linux.AppImage`

The download buttons in `README.md` use these exact names. If you rename an installer in `electron-builder.yml`, update both the release workflow and README buttons in the same commit.

## Signing

Installer jobs set `CSC_IDENTITY_AUTO_DISCOVERY=false`, so builds are unsigned or ad-hoc signed. Add signing certificates through GitHub encrypted secrets and a proper signing step later. Never commit certificates or passwords. Do not describe the current installers as signed, audited, piloted or v1.0.
