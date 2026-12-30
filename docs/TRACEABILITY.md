# Traceability

Checked 30 December 2026 against source candidate after MR-RH-001 hardening. Evidence files are under [`docs/release-evidence/`](release-evidence/); browser suites are real Playwright runs against the built `dist/`, not the dev server.

## Important limitation: parent specification text

MR-RH-001 refers to the **Meridian Master Technical Specification (MR-SRS-001)** and to requirement IDs MR-F01–F38, MR-N01–N14, MR-T01–T38 and normative fixtures MR-G01–G48. That specification is **not present in this workspace or in the repository**, so the normative text of each numbered requirement is unknown here. This file therefore does **not** claim a requirement-by-requirement pass for those IDs; doing so would invent their definitions. The capability/evidence table below maps what can be verified from the code and tests. Supply MR-SRS-001 to complete the ID ledger.

| ID range | Status | Reason |
| --- | --- | --- |
| MR-F01–F38 | **BLOCKED (mapping)** | Normative text of MR-SRS-001 not supplied; no ID-to-requirement mapping claimed. Functional evidence listed below. |
| MR-N01–N14 | **BLOCKED (mapping)** | Same; no numbered pass status claimed. Non-functional evidence listed below. |
| MR-T01–T38 | **BLOCKED (mapping)** | Same; test coverage below is evidence, but not asserted as T01–T38 closure. |
| MR-G01–G48 | **BLOCKED (mapping)** | Original normative fixtures not supplied; golden fixtures here are project-recorded, not asserted to be the original MR-G fixtures. |

## Capability and evidence map

| Area | Implementation | Evidence | Status |
| --- | --- | --- | --- |
| Fictional 6×6 local maps, six landmarks, five skills, three levels | `src/domain/generator.ts`, `map-validator.ts`, `src/app/map-svg.ts` | 10,000-case corpus (`docs/release-evidence/corpus-summary.json`), golden fixtures, review packs, browser map/preview | Automated PASS |
| Deterministic canonical JSON + SHA-256 | `src/domain/canonical.ts`, `interchange.ts`, `version.ts` | `tests/golden.test.ts` (5 pinned digests incl. seed 20261230 `b9bb69e3…`), `tests/unit/generator.test.ts`, independent Python verifier | Automated PASS; versions pinned MR-GEN-1 / MR-MARK-1 / MR-CONTENT-1 / MR-ACT-1 |
| Strict regenerated-core import; MR1 recipe/share link | `interchange.ts`, `activity-validator.ts`, `src/app/app.ts` | Vitest interchange tests; browser verifier rejects malformed recipe, altered digest and unknown generator version; valid JSON and recipe reopen identical digest | Automated PASS |
| Grid refs: leading zeros, easting first, half-open cells, locate/read 4/6 | `grid.ts`, `answer-parser.ts` | `tests/unit/geometry.test.ts`, `marking.test.ts`, corpus oracle, independent Python; Chromium wrong/correct flow | Automated PASS |
| Compass 4/8, certified bearing catalogue, 8-point boundary exclusion | `bearing-catalogue.ts`, `question.ts` | geometry/marking tests, corpus oracle, review packs | Automated PASS |
| Three-figure bearings, whole degrees, clockwise ±2° including wrap | `answer-parser.ts`, `evaluate.ts`, `bearing-catalogue.ts` | marking tests (wrap/boundaries), independent Python, corpus oracle | Automated PASS |
| Scale bar / ratio / straight-line distance, exact half-up rounding | `scale.ts`, `distance.ts` | geometry tests, independent Python `Fraction`/`isqrt` cross-check, corpus oracle | Automated PASS |
| Question uniqueness, explanations and feedback tied to the same model | `question.ts`, `diagnosis.ts`, `deriveQuestion` | corpus uniqueness check (`questionSignature`), `tests/golden.test.ts` answer lines, review keys, browser targeted feedback | Automated PASS |
| First valid answer immutable; assistance disclosed separately | `src/domain/practice.ts`, `marking.ts`, `src/app/student.ts` | marking unit tests; browser suite: corrected first answer remains non-independent; hint-before-first-answer yields `0` independent and `1 Supported, correct` | Automated PASS |
| Generator/marker compatibility with published baseline | pinned `version.ts`, fixtures | Sample digest `b9bb69e3…` matches published repository sample; 5 golden digests/envelope hashes/answer lines in `tests/fixtures/golden-fixtures.json` | Automated PASS; no version change |
| 600 template-transform enumeration | `map-validator.ts` | `tests/corpus.test.ts` records `transformsTotal: 600`, accepted/rejected counts in `corpus-summary.json` | Automated PASS |
| 10,000 valid seed/config corpus, no silent skips | `tests/corpus.test.ts` | Asserts `exhausted === 0`, `invalid === 0`, `replayFailures === 0`; summary JSON | Automated PASS |
| Hosted CSP `script-src 'self'; style-src 'self'`; no remote assets | `vite.config.ts`, `postbuild.mjs` | 54 release checks; browser CSP violation and external HTTP request checks | Automated PASS |
| Standalone template: one hashed inline script/style, `default-src 'none'`, no teacher/storage/network | `scripts/inline-standalone.mjs`, `src/standalone.ts`, `public/standalone-template.html` | `tests/unit/standalone.test.ts`, release checks, released sample HTML, browser `file://` run in Chromium (52/52); Firefox NOT RUN in this workspace | Automated PASS (Chromium); Firefox NOT RUN |
| Standalone file starts fresh with no storage and no teacher key | `src/standalone.ts` | Release checks no `indexedDB`/teacher routes; browser standalone checks | Automated PASS |
| PWA service worker, content-hashed cache, offline reload | `postbuild.mjs`, `src/offline/register.ts` | Release checks; browser SW active, cache entries, offline reload and help route in Chromium; Firefox NOT RUN | Automated PASS (Chromium); Firefox NOT RUN |
| Worksheet/key separation, print media, A4 PDFs | `src/app/print.ts`, `styles.css` | Chromium suite: distinct routes, key absent from worksheet, toolbar hidden in print, A4 PDFs generated separately | Automated PASS (Chromium); Firefox print-media/key separation NOT RUN; PDF generation Chromium-only |
| Board mode | `src/app/board.ts` | Chromium suite reveals certified answer; register-backed answer key; Firefox NOT RUN | Automated PASS (Chromium) |
| Storage/library: save, reload restore, clear all, refusal preserves state | `src/storage/db.ts`, `src/app/app.ts` | Browser suite: save survives reload; bad imports show error without navigating; clear-all empties library. Storage-blocked/private-mode and concurrent stale-write paths not simulated | Partial: normal and failure-refusal paths automated; storage-blocked/concurrent cases NOT RUN |
| Keyboard/assistive technology | focus handling in `app.ts`, `student.ts` | Browser checks: route focus moves to main heading; visible preview controls have accessible names; map grid controls have labels in source. Full keyboard-only completion of all five kinds and real screen-reader testing NOT RUN | Partial; manual checks open |
| Responsive/fine-grid/zoom | `styles.css`, `map-svg.ts` | Browser: 390 px, 320 px and half-width 683×450 (simulated 200% zoom) no horizontal overflow; phone screenshot. Actual 200% browser zoom, tablet and board layouts NOT RUN | Partial (simulated widths PASS) |
| Print/export beyond Chromium | print CSS | Chromium A4 PDFs + screenshots; Firefox print media, Letter paper and multi-map grey-scale print visual inspection NOT RUN | Partial |
| Privacy: no accounts/telemetry/remote requests | entire app | Browser external request check (0); no remote URLs in built assets; storage local only; no legal-compliance certification claimed | Automated PASS (network trace); legal compliance not assessed |
| Icons and manifest | `scripts/make-icons.py`, `public/` | Release checks for dimensions/display/theme; browser loads | Automated PASS |
| Installer build config and native CI | `electron-builder.yml`, `.github/workflows/release.yml`, `scripts/verify-installer-artifacts.mjs` | Public `v0.1.0` workflow run 52692741095 succeeded with 4 assets; local Linux AppImage packaging evidence (`installer-build.json`); gate self-tests 8/8 | Build PASS; unsigned; macOS universal slices not independently inspected; target-OS install/launch/uninstall NOT RUN |
| CI browser visibility | `.github/workflows/verify.yml` | Workflow added; remote run not yet triggered because no push authority | Pending owner push |
| Publication workflow | `.github/workflows/pages.yml` | Public Pages run 52692348889 success; live app HTTP 200 | Owner-published PASS |
| Documentation state | README, HANDOFF, docs/RELEASE.md, GITHUB-REPO-SETTINGS | Reconciled 30 Dec 2026 with live release/Pages; missing ZIP link removed | PASS (source candidate; needs owner push) |
| Human gates (B09) | `docs/B09-EDUCATOR-REVIEW-PACK.md`, `docs/b09-review/` | Review materials prepared only | HUMAN GATE — not reviewed, not piloted, not owner-approved |

## Known limits and open items

- MR-F/N/T/G ID definitions are unavailable (MR-SRS-001 not supplied); mapping is **BLOCKED**, not passed.
- Chromium result and exact version: Playwright Chromium `141.0.7390.37`, 52/52 checks, see `docs/RELEASE_HARDENING.md` and `docs/release-evidence/browser-verification.json`. Firefox is implemented but **NOT RUN** here (Linux compute jobs failed twice before completion; no Firefox evidence file exists). WebKit/Safari, real mobile devices, real 200% zoom, keyboard-only completion and real screen readers are **NOT RUN**, with manual steps in `RELEASE_HARDENING.md`.
- Windows/macOS/Linux installers have not been installed or launched on target desktops by the workspace; macOS universal architecture slices have not been independently inspected. Signing/notarisation not done.
- No teacher review, classroom pilot, naming/rights decision, or v1.0 approval exists.
- The source candidate in this workspace has not been pushed, tagged or released; public `v0.1.0` remains the published historical technical preview.
