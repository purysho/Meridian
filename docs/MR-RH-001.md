# Meridian — Remaining Tasks and Release Hardening Directive

**Document:** MR-RH-001 · Revision 1.0 · 30 December 2026  
**Repository:** https://github.com/purysho/Meridian  
**Current release:** v0.1.0 technical preview  
**Baseline reviewed:** main at 24e1e351556895f8b34c7518cb6c9569a72c82aa  
**Parent specification:** Meridian Master Technical Specification (MR-SRS-001)  
**Audience:** autonomous coding agent and project owner

## 0. Execution directive

Read the parent specification, repository instructions, shipping playbook (if supplied), README, HANDOFF.md, docs/TRACEABILITY.md, docs/RELEASE.md, package.json, generator/marker version policies, release evidence and workflows. Meridian is substantially complete and publicly available as a v0.1.0 technical preview. Carry out targeted release hardening, not a redevelopment or scope expansion.

Execute MR-B08.1–MR-B08.6 continuously, resolving actual defects before advancing and maintaining a cumulative handoff. B09 human review and owner approval cannot be simulated. Keep the five skills, deterministic original fictional maps, exact geometric rules, teacher preview, standalone student HTML, offline operation, explicit support/first-answer tracking and privacy. Do not change generator, marker, content or interchange semantics casually. No real-world maps, GIS, GPS, paid services, student accounts, telemetry, AI marking or remote results.

First inspect the current repository and git status; preserve unrelated changes, recheck current release and workflow evidence, don't assume the audit commit is latest. Do not publish, push, tag, deploy, alter public release metadata or use signing credentials without owner authorisation. Prepare local source, evidence and release candidate as far as possible; if authorised and artifact content changes, create a new patch release rather than replacing v0.1.0 silently.

## 1. Verified starting point

Audit sources (30 December 2026; confirm current state again before modifying):

- [Repository](https://github.com/purysho/Meridian)
- [Published v0.1.0 release](https://github.com/purysho/Meridian/releases/tag/v0.1.0)
- [Successful native installer workflow](https://github.com/purysho/Meridian/actions/runs/52692741095)
- [Successful Pages workflow](https://github.com/purysho/Meridian/actions/runs/52692348889)
- [Live app](https://purysho.github.io/Meridian/)
- [Handoff](https://github.com/purysho/Meridian/blob/main/HANDOFF.md)
- [Traceability](https://github.com/purysho/Meridian/blob/main/docs/TRACEABILITY.md)
- [Browser verification evidence](https://github.com/purysho/Meridian/blob/main/docs/release-evidence/browser-verification.json)

Observed GitHub evidence: all Windows, macOS and Linux installer jobs succeeded, installers and SHA256SUMS.txt attached to public v0.1.0; Pages workflow passed npm run verify and deployment. Browser smoke on the live app opened the sample five-skill pack and submitted an incorrect reference; targeted outside-map feedback appeared and the independent first attempt was retained.

Repo-recorded evidence: 51 automated tests, 10,000-case geometry corpus, 54 release checks, 23 independent Python checks and 35/35 Chromium checks. The latter includes actual service worker, offline reload, print/worksheet separation, downloads and standalone file:// operation. The audit did not independently rerun the entire suite or install published binaries on their target OS.

Published assets observed:

| Asset | State |
|---|---|
| Meridian-Windows-Setup.exe | Uploaded |
| Meridian-macOS.dmg | Uploaded (configured universal; actual architecture/install not independently verified in audit) |
| Meridian-Linux.AppImage | Uploaded |
| SHA256SUMS.txt | Uploaded |

Committed release/ includes static ZIP, source ZIP, standalone sample HTML, release manifest and checksums. README's separately linked meridian-0.1.0-github-desktop.zip was absent. Browser verification script scripts/browser-verify.mjs exists, but package.json did not expose the advertised npm run test:browser command.

## 2. Remaining-task register

| ID | Priority | Task | Evidence required |
|---|---|---|---|
| MR-R01 | P0 | Reconcile stale README, handoff and release documentation | Current successful release/Pages links and accurate states |
| MR-R02 | P0 | Fix absent GitHub Desktop upload ZIP link and release artifact descriptions | Link verified or removed; no nonexistent downloads |
| MR-R03 | P0 | Restore documented test:browser command and make it reproducible | Pinned/declared test dependency; actual 35-check suite plus regressions executed |
| MR-R04 | P0 | Re-run current release and archive integrity checks | Correct commands, canonical fixtures, hashes, real evidence |
| MR-R05 | P0 | Verify cross-browser, accessibility, print/export and platform compatibility | Evidence by browser/OS, explicit unrun checks |
| MR-R06 | P0 | Reconcile original requirement-level traceability | MR-F01–F38/MR-N01–N14/MR-T01–T38 mapped to real evidence |
| MR-R07 | P0 | Enforce complete installer assets and accurate packaging claims | Actual expected-file/checksum tests, no implied installed or signed status |
| MR-R08 | Human gate | Independent content/education accessibility review | Reviewer and real examples/results |
| MR-R09 | Human gate | Classroom pilot, naming/rights and v1.0 decision | Actual owner and educator approval |
| MR-R10 | P1/owner gate | Native installer launch/install/uninstall, signing and notarisation where not available during automation | Real target-device test and owner certificates, no unsupported claims |

Priority P0 means required for targeted closure within the accessible environment. Blocked platform/human checks remain open and accurately labelled; do not hold all useful technical preview distribution hostage to unavailable devices, nor label blocked requirements PASS.

## 3. MR-B08.1 — Documentation and download cleanup (R01, R02)

1. Confirm latest release/tag commit, Actions runs, Pages URL and exact uploaded assets. Inspect current README/HANDOFF/docs/RELEASE.md/docs/TRACEABILITY.md/GITHUB-REPO-SETTINGS.md and help pages. Replace "no Release" or "no deployment" assertions with successful deployment and release evidence where current. Preserve historical pre-publication state in chronological handoff. The coding workspace not publishing is distinct from the owner's existing GitHub release.
2. Keep prominent live demo and correctly mapped one-click desktop download links. Windows x64; macOS universal only if configuration and actual binary verification substantiate dual architecture, otherwise state accurately; Linux x64. Keep unsigned/ad-hoc caveat, no clean install promise. Verify that tag-specific links exist. Preview status must remain explicit (do not label stable v1.0); release prerelease metadata change only with permission, and consider effect on latest-download aliases.
3. Fix missing meridian-0.1.0-github-desktop.zip reference. Preferred: remove obsolete owner-only distribution link from public README if source/static download and GitHub clone suffice; document reproducible local upload ZIP generation command in release guide. If owner actually needs the ZIP public, generate it deterministically, verify archive membership and upload/commit only with authority; ensure it does not recursively include itself or unnecessary dependencies. No broken links to invented output.
4. Clarify that static/source ZIP, standalone HTML and manifest are committed release-directory downloads, not necessarily GitHub Release attachments. If future release workflow should attach them, owner must authorise; verify matching artifacts and checksum coverage. Use actual paths. Do not mislabel browser-print Save as PDF as directly generated PDF.

**Exit:** docs and download entries reflect actual state, retain correct limitations and actionable setup steps. No historical facts erased.

## 4. MR-B08.2 — Test command and reproducibility (R03, R04)

Check scripts/browser-verify.mjs imports and actual runner prerequisites. Add package.json test:browser script invoking the real existing browser verifier (e.g. node scripts/browser-verify.mjs; inspect any server/startup arguments rather than guess). Declare the minimal compatible Playwright dev dependency and pin via lockfile; preserve normal npm ci, TypeScript/Vite versions and runtime asset size. If test runner needs local build or browser setup, document it and enforce helpful preflight diagnostics. Do not replace real checks with stubs or count existing JSON as a fresh test.

Reference sequence (adapt to verified scripts and available tools):

~~~sh
npm ci
npm run typecheck
npm test
npm run test:corpus
npm run build
npm run test:release
npm run test:independent
npm run test:browser
python3 scripts/make_release.py
~~~

The existing npm run verify wraps typecheck/tests/build/release/independent checks; avoid unnecessary duplicate execution unless evidence requires it. Install Chromium and appropriate system dependencies in approved environment. Add separate browser job or extend existing CI if this can be performed reproducibly without changing publication behavior; make browser test failure visible. Record scripts, exact test counts and exit status; retain evidence JSON only from actual runs. Test the final built production app, not just dev preview route.

Acceptance:
- MR-G01–G48 original normative fixtures and independent geometry reference are mapped and tested (spec-level calculation checks alone do not establish code correctness). Confirm 600 template-transform enumeration, 10,000 valid seed/config corpus with no hidden skipped failures, all supported skills/levels/counts.
- For known pack seed 20261230 (and other golden fixtures), compare pre/post canonical envelope hashes and answer keys with prior compatible version. Retain MR-GEN-1/MR-MARK-1/MR-ACT-1/MR-CONTENT-1 unless a legitimately incompatible defect fix requires versioning under parent specification. Never silently reinterpret old packs.
- Verify four/six refs (leading zeros, easting first, half-open regions), compass/bearing wrap and tolerance, exact distance and ratio rounding, map transform/scale bar and question uniqueness. Check explanations and feedback correspond to same model. Verify first valid answer remains immutable and assistance disclosed.
- Rebuild standalone runtime before hosted build; validate CSP, no remote resources, standalone file starts fresh without storage, no teacher key in student view, pack import/recipe regeneration exact. Reopen real exported HTML with network denied.
- Rebuild committed release artifacts after final source/docs changes according to project convention. Verify checksums and archives after extraction, no unrelated dependencies, secrets, private learner records or recursive archives. Preserve old public v0.1.0 checksums. Record hash, byte size, source commit and exact artifact type.

## 5. MR-B08.3 — Cross-browser and educational usability hardening (R05)

Automate new coverage using original fictional fixtures (no real learner data). Avoid generic accessibility claims.

| Check | Evidence required |
|---|---|
| Firefox (P0 target) | Real hosted production generation, canonical hashes, all five question types, import/export, offline cache/reload, standalone file://; identify exact version |
| Chromium | Fresh 35-check suite and added negative/regression tests; no missing network/CSP errors |
| WebKit/Safari and mobile | Where available, map transforms, small-screen touch controls, file open, storage and offline behavior; simulated vs actual explicitly separated |
| Keyboard and assistive technology | Complete all kinds without pointer, focus and announcements, grid selection alternative, no incorrect assistance marking from non-disclosing navigation. Real screen-reader task where available |
| Fine-grid/zoom | 320 CSS px, 200% zoom, board and tablet layout, equivalent selection under resize/letterbox and null transform; no clipping or ambiguous anchors |
| Print and exports | Actual student worksheet and separate key in A4/Letter/PDF, multi-map questions and scale bar proportional, legible grey-scale, no answer key leakage, same digest/order |
| Dataset integrity | Storage failure, refresh restore, concurrent stale writes, reset/delete, malformed import and recipe, unknown version or altered canonical content; retain prior pack on failure |
| Offline/standalone | Cached hosted app opens offline, downloaded standalone opens file:// without network or teacher controls, clear limitations on managed devices |
| Privacy | No location/identity requests, remote assets, trackers or submission; report actual network trace and no claim of certified legal compliance |

Where available test all supported configs including five/ten/fifteen questions, one-to-three maps, precision/units and level incompatibility. Verify the accessibility policy: a non-disclosing map zoom or keyboard choice alone is not an aid; hint, precise coordinate disclosure and solution are tracked according to the original contract. No claim of equivalent assessment construct for precise alternative modes. If browser/hardware/assistive technology is not available, record NOT RUN/BLOCKED and exact manual steps instead of manufacturing a pass.

## 6. MR-B08.4 — Native packaging and release checks (R07, R10)

Inspect electron-builder.yml, desktop/main.cjs and .github/workflows/release.yml. All three build jobs succeeded, but packaging success is not installed-app launch evidence. Implement strict expected-file and nonzero-size assertions before artifacts upload, and full manifest/hash verification before publication. Confirm separate source/static artifacts and installer manifests are described accurately, no repeated name overwriting.

- Windows Setup x64: verify correct packaging and shortcuts, install/start/restart/uninstall on suitable authorised test machine when possible.
- macOS universal DMG: confirm actual arm64 and x86_64 slices using platform tools, verify launch on each architecture when available. Do not infer universal status solely from workflow config. Signing/notarisation requires owner permission and appropriate certificates; explicitly note unsigned/ad-hoc status when applicable.
- Linux x64 AppImage: validate actual packaged app smoke, offline launch and restart, preserve sandboxed renderer and restricted private protocol. Use a display-enabled test environment; CI build only is not installed-app validation.
- Test desktop persistence and native print without remote loads. No Node integration, external navigation or device permissions changes. Don't disable security permanently to make smoke test pass.
- If physical installation can't be performed, record as remaining hardware task. Provide exact safe manual steps and checksum verification, not instructions to bypass warnings blindly.

For approved publication after content changes, prepare next patch version consistently across package, Electron, help, archives, release manifest and app version. Keep generator/marker version policy separate from app version. Never overwrite previously published binary files under v0.1.0 without explicit owner decision; new patch is preferred. No release tag or push without authority.

## 7. MR-B08.5 — Requirement mapping and cumulative handoff (R06)

Existing docs/TRACEABILITY.md summarises broad capabilities. Create detailed mapping of MR-F01–F38, MR-N01–N14, MR-T01–T38 and golden fixtures to implementation path, test ID/log or manual evidence and status. P1 F37–F38 remain deferred unless owner explicitly approves scope expansion. Do not reinterpret a partial trace as full compliance. Record missing tests and repair actual defects; if a gap cannot be closed in present environment note BLOCKED.

Update HANDOFF.md cumulatively and write docs/RELEASE_HARDENING.md:
- baseline/current commit/version, actual workflows and release assets;
- task IDs R01–R10 with evidence and status;
- actual browser and OS test matrix, unsupported or not tested conditions;
- canonical pack hashes, independent calculations, tool commands, test counts and failures repaired;
- artifact sizes/sha256, extraction verification, network/print/accessibility evidence;
- naming, content and classroom gates, publication approval and next steps.

Keep prior evidence and unresolved problems visible. Do not treat successful CI as evidence of a pupil gaining knowledge.

## 8. MR-B08.6 — Disposition

Finish with a reproducible source candidate, current README/help, actual browser command, verified artifacts, checksum/manifest and clear limitations. If only docs/script corrections, do not needlessly rebuild a public binary release; local generated artifacts must match the current source when distributed. If release candidate changes executable content, use owner-authorised new patch version and verify live deployment/downloads after publication. Retain v0.1.0 as historical technical preview. No v1.0 until B09 human gates are passed.

## 9. B09 — Educator, classroom and owner gates

Prepare an independent educator review pack, not an invented validation report:
1. Sample original generated maps (all three levels and five skills) and matching keys. Check four/six-figure convention, orientation, compass sector, clockwise bearings/tolerance, map scale vs paper ratio, straight distance, unit/rounding clarity. Check readability, precision, colour, accessibility, appropriateness and language. Record reviewer/date, findings and actual disposition.
2. Compare Meridian with an established free resource or a teacher's prepared worksheet at matched difficulty. Measure time from launch to shareable pack, preparation/verification effort, access steps, ambiguous questions and actual use of hints/solutions. Repeat teacher preparation test. Parent specification <=60 seconds repeat preparation is a proposed target, not an achieved claim.
3. With school permission and appropriate consent, use anonymous low-stakes practice to compare first independent reasoning on an unseen map before/after practice. Distinguish aids/reveal from independent first answer and investigate transfer to unfamiliar paper/real maps. Do not collect identifying learner records, use high-stakes grades or claim learning impact from a small pilot.
4. Review name collision (another geography app named Meridian), original assets/rights, MIT licence and public wording with owner. Document real decision before wider launch; name change only if owner approves. Signing/notarisation optional owner gate.
5. Decide v1.0 only if technical release gates and independent educator review/pilot are satisfied and material issues fixed. Until then, published technical preview with stated limitations.

## 10. One-shot instruction

Execute MR-B08.1–MR-B08.6 as one continuous targeted hardening programme. Correct stale public-release claims, remove or deliver the missing ZIP link, implement and run the documented browser command, strengthen verification and preserve deterministic geometry/marking/pack compatibility. Do not expand product scope. Provide actual code, tests, artifacts and cumulative handoff with truthful remaining platform/human blockers. Prepare B09 review materials without fabricating educator review. Do not publish, tag or deploy without owner authority.

*End of MR-RH-001.*
