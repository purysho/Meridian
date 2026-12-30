# Release hardening report — MR-RH-001

Status: **v0.1.0 technical preview, source candidate**. This workspace has not pushed, tagged, released, deployed or signed anything. The public `v0.1.0` release and GitHub Pages site are the historical owner-published preview described below. If executable content changes later and the owner wants to publish it, use a new patch release (for example `0.1.1`) rather than replacing `v0.1.0` binaries in place.

## 1. Public state rechecked 30 December 2026

| Item | Verified state |
| --- | --- |
| Repository | <https://github.com/purysho/Meridian> (`purysho/Meridian`), default branch `main` |
| Live hosted app | <https://purysho.github.io/Meridian/> returned HTTP 200; Pages run `52692348889` succeeded |
| Public release | [`v0.1.0`](https://github.com/purysho/Meridian/releases/tag/v0.1.0), tag at `24e1e3515568` |
| Installer workflow | Run `52692741095` succeeded; built on native runners and published the Release |
| Release assets | `Meridian-Windows-Setup.exe` (112,922,946 bytes), `Meridian-macOS.dmg` (220,581,801 bytes), `Meridian-Linux.AppImage` (123,378,202 bytes), `SHA256SUMS.txt` |
| Repository `release/` downloads | `meridian-0.1.0-static.zip`, `meridian-0.1.0-standalone-sample.html`, `meridian-0.1.0-source.zip`, `RELEASE-MANIFEST.json`, `SHA256SUMS.txt` |
| GitHub Desktop upload ZIP | Not in the public repository or Release. The broken README link was removed. The owner-only bundle is now built locally only with `python3 scripts/make_release.py --github-desktop`, git-ignored and not linked publicly. |
| Repository About description | Still empty at the last API check (`description: null`); copy-ready text is in [GITHUB-REPO-SETTINGS.md](GITHUB-REPO-SETTINGS.md) |

The GitHub Release assets and the committed `release/` files are different sets with different checksum files. Release `SHA256SUMS.txt` covers the three installers. Repository `release/SHA256SUMS.txt` covers only the static ZIP, standalone HTML and source ZIP.

Public installers are **unsigned or ad-hoc signed**. They have not been installed, launched or uninstalled on their target desktops by this workspace. The macOS DMG is configured universal (Intel + Apple silicon), but its architecture slices have not been independently inspected here. CI packaging success is not launch evidence.

## 2. Task register (R01–R10)

| ID | Task | Status in this workspace | Evidence / remaining action |
| --- | --- | --- | --- |
| R01 | Reconcile stale README, handoff and release docs | **Done in source candidate** | `README.md`, `HANDOFF.md`, `CHANGELOG.md`, `docs/RELEASE.md`, `docs/GITHUB-REPO-SETTINGS.md`, `docs/TRACEABILITY.md` and this report now reflect the live release/Pages state, real test counts and honest limits. Needs owner commit/push. |
| R02 | Fix missing GitHub Desktop ZIP link and artifact descriptions | **Done in source candidate** | README no longer links the absent ZIP; GitHub Desktop bundle is local/opt-in (`--github-desktop`), excluded by `.gitignore`, and public `release/` vs Release assets are clearly separated in README and `docs/RELEASE.md`. |
| R03 | Restore documented `test:browser` and make it reproducible | **Chromium PASS; Firefox NOT RUN here** | `playwright` pinned `1.56.1` in `package.json`/lockfile; `npm run test:browser` and `npm run test:browser:firefox` documented. Actual Chromium run: **52/52** against the built `dist/` (see §4). Firefox could not complete in this Linux workspace; see §5. `.github/workflows/verify.yml` adds separate Chromium and Firefox CI jobs (not yet triggered because there is no push authority here). |
| R04 | Re-run release and archive integrity checks | **Done in source candidate** | `npm run verify` and `python3 scripts/make_release.py` run after the final edits; results and current hashes are in §3, `release/SHA256SUMS.txt` and `release/RELEASE-MANIFEST.json`. No canonical fixture or engine rule version changed. |
| R05 | Cross-browser, accessibility, print/export and platform checks | **PARTIAL** | Chromium 52/52 covers hosted PWA, imports, offline, print, A4 PDFs, standalone, persistence, narrow widths and simulated 200% zoom. Firefox, WebKit/Safari, real mobile devices, real browser 200% zoom, Letter/multi-map print inspection and screen-reader/keyboard-only completion are **NOT RUN**; manual steps are in §6. |
| R06 | Reconcile original requirement-level traceability | **BLOCKED (mapping)** | `MR-SRS-001` and the original MR-F01–F38 / MR-N01–N14 / MR-T01–T38 / MR-G01–G48 definitions and fixtures are not in this workspace. `docs/TRACEABILITY.md` maps capabilities to real evidence and records the missing IDs as BLOCKED rather than inventing a mapping. |
| R07 | Enforce complete installer assets and accurate packaging claims | **Gate implemented and self-tested; target-OS launch not run** | `scripts/verify-installer-artifacts.mjs` `--single`/`--finalize`/`--check` gates expected filename, size band and SHA-256 manifest; wired into `.github/workflows/release.yml` before publication. Self-test **8/8**. Packaging claims remain unsigned/ad-hoc and unlaunched. |
| R08 | Independent content/education accessibility review | **HUMAN GATE — not done** | Original review packs and prompts prepared in `docs/B09-EDUCATOR-REVIEW-PACK.md` and `docs/b09-review/`. No educator has reviewed Meridian and no review result is claimed. |
| R09 | Classroom pilot, naming/rights and v1.0 decision | **HUMAN / OWNER GATE — not done** | No pilot, no classroom data, no naming/rights decision, no v1.0 approval. See `docs/B09-EDUCATOR-REVIEW-PACK.md`. |
| R10 | Native installer launch/install/uninstall, signing and notarisation | **OWNER / TARGET-DEVICE GATE — not run** | No Windows/macOS test machines, certificates or notarisation here. Manual checklist in §6. Linux AppImage desktop launch was not rerun in this pass. |

## 3. Automated verification run

These are the final commands run in this pass on the source candidate (Linux compute workspace, Node dependencies installed with the Electron binary download skipped because these checks do not use it):

| Command | Result |
| --- | --- |
| `node scripts/verify-installer-artifacts.mjs --self-test` | **8/8** passed (valid set; rejects unexpected name, missing file, empty/undersized file, mismatched manifest, missing manifest, tampered `SHA256SUMS.txt`; the valid-set case covers finalize + check) |
| `npm run verify` | Final result recorded below after the last edit: typecheck, **54** Vitest tests in **8** files, production build, **54** release checks, **23** independent Python checks, installer self-test **8/8** |
| `npm run test:browser` | **52/52** checks passed in Playwright Chromium **141.0.7390.37** (headless), against the built `dist/`; evidence in [`docs/release-evidence/browser-verification.json`](release-evidence/browser-verification.json) |
| `npm run test:browser:firefox` | **NOT RUN** — Firefox browser download completed in an earlier attempt, but the Linux compute job failed before the suite could start/complete; no Firefox evidence file is claimed |
| `python3 scripts/make_release.py` | Run after all documentation/source edits; writes the three repository archives, `SHA256SUMS.txt` and `RELEASE-MANIFEST.json`; GitHub Desktop bundle intentionally skipped without `--github-desktop` |

**Final `npm run verify` summary:** exit status 0 — Vitest **54/54** tests in **8** files, production build with service worker `meridian-v0.1.0-0bd38ede229f` and 10 precached files, **54/54** release checks, **23/23** independent Python checks and **8/8** installer-artifact gate self-tests, followed by `python3 scripts/make_release.py` exit 0.** The regenerated source ZIP has 120 members and passes `zipfile.testzip()`; the static ZIP has 12 members and passes; neither contains the local GitHub Desktop bundle. Re-run the commands to reproduce; do not treat a stale log as a pass.

### What the 52 Chromium checks cover

- Hosted production app: heading, single CSP meta, no inline `style` attributes, zero external HTTP requests, zero CSP violations, no page or console errors.
- Service worker: active/controlling, versioned content-hashed cache name for `0.1.0`, precached index/script/style/standalone template, real offline reload and offline help-route navigation.
- Preview: five questions, digest, teacher actions present in the DOM, route-change focus moved into the main heading, visible controls have accessible names.
- Board mode: certified answer revealed, register-backed key.
- Practice: wrong grid reference produces targeted feedback; correct reference accepted; summary opens; exactly one independent correct answer; corrected first answer remains non-independent.
- Worksheet/answer key: separate routes and URLs, answer key absent from worksheet, print toolbar hidden in print media, distinct A4 PDFs generated with Chromium `page.pdf()` (sizes recorded in evidence).
- Downloads and standalone: activity JSON filename/digest, self-contained standalone HTML with one payload and no external URLs, `file://` standalone practice copy with no teacher controls, memory-only notice, correct marking, zero network requests and no errors.
- Layout: 390 px phone and 320 px home/preview have no horizontal overflow; half-width 683×450 viewport (simulated 200% zoom) has no horizontal overflow.
- Support disclosure: hint before first answer leaves headline independent count at 0; summary reports 1 Supported correct, 4 Solution shown and 5 questions involving a hint, tool or shown solution.
- Import/recipe/library: saved pack survives reload in IndexedDB; malformed `MR1.` recipe, altered digest JSON and unknown generator version are refused without navigation; unmodified JSON and sample `MR1.` recipe reopen the identical digest; clear-all empties the library; zero regression external requests/errors.

### Golden compatibility fixtures

`tests/fixtures/golden-fixtures.json` pins five cases generated by the current `MR-GEN-1` / `MR-MARK-1` / `MR-CONTENT-1` / `MR-ACT-1` engines. `tests/golden.test.ts` asserts their canonical digests, envelope hashes and answer lines. They are **project-recorded compatibility fixtures**, not the unavailable original MR-G01–G48 fixtures.

| Case | Questions | Maps | Canonical digest |
| --- | --- | --- | --- |
| `sample-mixed-20261230` | 5 | 1 | `b9bb69e3adff830cc49c09edf8733266ead1149d747f743ed73dc9bf86ff3761` |
| `grid-starter-20261230` | 5 | 1 | `81a86d1163415eb3cae1c375b5a4c9845c7823db737105fcdaec6d8ab3a31dcb` |
| `compass-bearings-42` | 10 | 2 | `c26759d0d8ef38140cee5818c338cf3c30677a68295bb2b8f448729220356ff0` |
| `scale-distance-1` | 10 | 2 | `312adf3d8818b8460b26cf76f15226efbc6363ab66f467d9f13f168647589d25` |
| `level3-all-skills-4294967295` | 15 | 3 | `5724948991a6321c680106e7a1d2aa4416d0f6c35fb972840bbdfda8a65b025f` |

The sample digest `b9bb69e3…` matches the published repository sample and standalone sample.

### B09 generated examples

`tests/review-pack.test.ts` deterministically writes three original fictional packs and keys under `docs/b09-review/`:

| Pack | Questions | Skills | Seed | Digest |
| --- | --- | --- | --- | --- |
| Level 1 | 5 | Grid references, compass directions | 20261230 | `81a86d1163415eb3cae1c375b5a4c9845c7823db737105fcdaec6d8ab3a31dcb` |
| Level 2 | 10 | All five | 20261231 | `99a61e90844fcb1d781c5722e5356f04849dda510cb1ef9b83c8df838a1f82b7` |
| Level 3 | 15 | All five | 20261232 | `45790ead7bdda8c60024beb424a2fcb27d784ec75e96a6b221ba66f66f61c0de` |

These were generated and checked in this pass. They are preparation material only; no human review has occurred.

## 4. Changes made in this hardening pass

- **Documentation cleanup:** README, release guide, repository-settings guide, traceability and handoff reconciled with live state; removed the broken GitHub Desktop ZIP link; explained separate Release vs repository checksums; added explicit unsigned/unlaunched limits.
- **Browser verification:** `scripts/browser-verify.mjs` now supports `--browser=chromium|firefox|webkit` / `MERIDIAN_BROWSER`, records the browser version, sets explicit timeouts, closes server connections, and adds preview focus/accessible-name checks, support disclosure, malformed recipe/tampered JSON/unknown-version refusal, valid JSON/recipe round-trip, IndexedDB save/reload/clear-all, 320 px and simulated 200% zoom layouts, and A4 PDF checks on Chromium. PDF generation is skipped on non-Chromium engines while print media and key separation are still checked. Chromium evidence stays at `docs/release-evidence/browser-verification.json`; Firefox evidence goes to `browser-verification-firefox.json`.
- **Browser dependency:** `playwright` declared exactly as `1.56.1`; `npm run test:browser` and `npm run test:browser:firefox` added. `package-lock.json` regenerated.
- **CI visibility:** `.github/workflows/verify.yml` runs `npm run verify` plus separate Chromium and Firefox browser jobs on pushes, pull requests and manual dispatch; it uploads evidence and never publishes.
- **Installer gate:** `scripts/verify-installer-artifacts.mjs` checks expected filename, 20 MiB minimum/400–800 MiB maximum, SHA-256 manifest and exact release set. `.github/workflows/release.yml` runs `--single` on each runner and `--finalize` + `--check` + `sha256sum -c` before publication. Self-test wired into `npm run verify`.
- **Compatibility fixtures:** five golden cases pinned in `tests/fixtures/golden-fixtures.json` with `tests/golden.test.ts`; no engine rule version or semantics changed.
- **Review materials:** `tests/review-pack.test.ts` generates the three B09 packs and keys; review template added to `docs/B09-EDUCATOR-REVIEW-PACK.md`.
- **Release builder:** GitHub Desktop upload ZIP is now opt-in via `--github-desktop`, removed from public README and git-ignored; repository archives rebuilt for this source candidate.

## 5. Browser, platform and accessibility matrix

| Target | Status | Evidence / notes |
| --- | --- | --- |
| Chromium desktop, headless | **PASS 52/52** | Playwright Chromium `141.0.7390.37`, production `dist/`, 30 December 2026; evidence JSON and screenshots under `docs/` |
| Firefox desktop | **NOT RUN** | `test:browser:firefox` implemented; Linux compute jobs for Firefox failed twice on the service, so no result is claimed. Run `npm run test:browser:firefox` locally or via `.github/workflows/verify.yml`. |
| WebKit / Safari | **NOT RUN** | Selector `--browser=webkit` exists, but Playwright WebKit is not Safari and was not run here. Manual Safari/iPad check required for any Safari claim. |
| Windows x64 installer | **NOT RUN** (install/launch/uninstall) | CI build of public `v0.1.0` succeeded; unsigned. Manual target-device check required. |
| macOS universal DMG | **NOT RUN** (install/launch/uninstall) | CI build succeeded; ad-hoc signed; actual `arm64`/`x86_64` slice inspection not done here. Manual check on both architectures required. |
| Linux x64 AppImage | **NOT RUN in this pass** | CI build succeeded; local Linux AppImage packaging was recorded earlier in `docs/release-evidence/installer-build.json`; no desktop launch evidence here. |
| Real mobile / tablet | **NOT RUN** | Only 390 px and 320 px viewport checks in Chromium; no physical-device or touch testing. |
| Real 200% browser zoom | **NOT RUN** | Only a 683×450 half-width viewport simulation was checked. |
| Keyboard-only full completion | **NOT RUN** | Partial checks only: route focus, accessible names, labelled map controls in source. |
| Screen reader (NVDA/JAWS/VoiceOver/TalkBack) | **NOT RUN** | No assistive technology available here. |
| Print on Letter, multi-map packs, greyscale | **NOT RUN** | Only A4 PDFs for the sample pack in Chromium; Firefox print-media not run. |
| Storage-blocked/private-mode and concurrent-write behaviour | **NOT RUN** | Normal IndexedDB save/reload/clear and refusal paths are automated; blocked-storage and stale-write races are manual. |
| Reduced motion / high contrast / forced colours | **NOT RUN** | CSS exists; no automated or manual verification here. |
| Teacher review, pilot, signing, v1.0 | **HUMAN / OWNER GATE** | Not done; do not claim otherwise. |

## 6. Manual target-device checks (MR-R10)

Record each result with OS version, browser/app version, installer SHA-256 and any screenshot or log. Do not mark passed without a real run.

### Windows 10/11 x64 (per-user install)

1. Download `Meridian-Windows-Setup.exe` and `SHA256SUMS.txt` from the Release; run `Get-FileHash .\Meridian-Windows-Setup.exe -Algorithm SHA256` and compare.
2. Confirm the initial SmartScreen warning states the publisher is unknown (the installer is unsigned), then install. Confirm the Desktop and Start menu shortcuts exist.
3. Launch from the Start menu, wait for the map and sample pack, create/preview a pack, enter practice, open the print dialog, then close and relaunch to confirm the window still opens.
4. Uninstall from Settings → Apps; confirm shortcuts are removed and note whether user data under `%APPDATA%` remains.
5. Record any blocked DLL, Electron error, path with spaces or non-ASCII username issue.

### macOS Intel + Apple silicon

1. Download `Meridian-macOS.dmg` and `SHA256SUMS.txt`; run `shasum -a 256 Meridian-macOS.dmg`.
2. Optionally inspect the app binary with `lipo -archs /Applications/Meridian.app/Contents/MacOS/Meridian` (expect `x86_64 arm64`). Record the actual output; do not assume universal from build config alone.
3. Open the DMG, drag the app to Applications, attempt first launch. Because it is ad-hoc signed/not notarised, record the exact Gatekeeper message and whether right-click → Open is needed.
4. Repeat on one Intel Mac and one Apple-silicon Mac if available. Test practice, print dialog (Save as PDF), close/relaunch.
5. Move the app to Trash and confirm no background process remains. Record the OS versions and architecture.

### Linux x64 AppImage

1. Download `Meridian-Linux.AppImage` and `SHA256SUMS.txt`; run `sha256sum -c SHA256SUMS.txt` in a folder with only the AppImage and checksum file (or compare the hash).
2. `chmod +x Meridian-Linux.AppImage` and launch from a terminal with a display available. If FUSE is missing, record the message. Check the window, practice flow, print dialog and close/reopen.
3. Note whether `--smoke-test` works on your build and whether any sandbox flag is needed.
4. Remove the AppImage; check `~/.config` and `~/.local/share` for leftover app data.

### Browser and accessibility checks

1. Run `npm ci && npx playwright install chromium firefox && npm run build && npm run test:browser && npm run test:browser:firefox`; inspect the two evidence JSON files and record versions.
2. In Firefox and Safari (if available), repeat: create/preview sample, practice all five skills, check wrong/correct feedback, hint disclosure, worksheet/answer-key print preview, standalone HTML from `file://`, offline reload after one online visit, and import rejection/round-trip.
3. With NVDA (Windows), JAWS (Windows) or VoiceOver (macOS), complete one question of each skill without a mouse, checking focus order, heading announcement, map/grid control names, live feedback announcement and summary reading order.
4. Set real browser zoom to 200% on a desktop viewport and check all pages and dialogs; switch OS high-contrast/forced-colours and reduced-motion settings and check the app remains usable.
5. Print worksheet and key on Letter and A4, greyscale, including a pack with multiple maps; confirm answer key never appears in the worksheet, page breaks are sane and map symbols remain distinguishable.
6. Test storage failure: open in a private window or block IndexedDB and confirm the app explains the limit and still allows practice/standalone use. Open two tabs, save/edit in both, and record whether a stale write is rejected or overwrites.

## 7. Reproduce from a clean checkout

```bash
npm ci
npm run verify
npx playwright install chromium firefox   # download browsers; on bare Debian also install-deps
npm run build
npm run test:browser
npm run test:browser:firefox
python3 scripts/make_release.py           # owner-only GitHub Desktop bundle: add --github-desktop
```

`npm run verify` includes `test:installers`; `python3 scripts/make_release.py` requires the built `dist/` and writes repository archives only (not GitHub Release installers). GitHub Release installers are built by `.github/workflows/release.yml` on native runners and must never be replaced under an existing tag; bump to a new patch version first.

## 8. Remaining blockers and owner actions

1. **Supply `MR-SRS-001`** (and original MR-G fixtures, if they exist) to replace the BLOCKED mapping in `docs/TRACEABILITY.md`; do not fabricate requirement IDs.
2. **Run Firefox/WebKit and manual accessibility checks** locally or after pushing `.github/workflows/verify.yml`; record real versions/results. Firefox is not a pass yet.
3. **Run R10 target-device install/launch/uninstall checks** on Windows, macOS (both architectures if possible) and Linux; record exact hashes and OS versions. Decide on code signing/notarisation separately; never commit certificates.
4. **Complete B09 human gates:** independent educator review, optional consented anonymous pilot, naming/rights wording, and v1.0 decision. No teacher review, pilot or v1.0 claim may be made before these are real.
5. **Owner publication only:** paste the About description from `docs/GITHUB-REPO-SETTINGS.md`, commit/push the source candidate, confirm Pages and Verify workflows, then watch the installer workflow. If binaries change, bump to a new patch version and publish that instead of overwriting `v0.1.0`.
6. **No push/tag/release/deploy/signing was performed by this workspace.** The public `v0.1.0` release remains the historical published preview; local repository archives must match this source candidate when handed over.
