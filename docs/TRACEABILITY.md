# Traceability

| Requirement | Implementation | Evidence |
| --- | --- | --- |
| Fictional 6×6 maps, five skills | `src/domain/generator.ts`, `question.ts`, `src/app/map-svg.ts` | unit tests, corpus, sample answers |
| Deterministic canonical core and digest | `canonical.ts`, `interchange.ts`, `MR-GEN-1` | Vitest, independent Python SHA-256 check |
| Strict regenerated-core import | `verifyEnvelope` in `interchange.ts` | generator/marking tests, sample round-trip |
| Leading zeros, easting first, certified bearings, ±2° circular, exact half-up | `grid.ts`, `bearing-catalogue.ts`, `scale.ts`, `distance.ts` | geometry/marking tests, corpus oracle, independent verifier |
| Hosted CSP `script-src 'self'; style-src 'self'` | `vite.config.ts` | release gate, browser CSP-violation check |
| Standalone CSP hashes, payload slot, no teacher/storage/network | `inline-standalone.mjs`, `standalone.ts` | standalone unit test, release gate, Chromium `file://` run |
| Production service worker, offline reload, no remote precache | `postbuild.mjs`, `offline/register.ts` | release gate, Chromium SW/cache/offline checks |
| Worksheet/key separation and print media | `src/app/print.ts`, `styles.css` | Chromium print-media and PDF checks |
| Honest summary with support separated | `src/domain/marking.ts`, `src/app/student.ts` | marking tests, Chromium practice/summary flow |
| Desktop wrapper without network server | `desktop/main.cjs`, `package-desktop.mjs` | packaging evidence only; target-OS launch unverified |
| Icons and manifest | `scripts/make-icons.py`, `public/` | release gate dimension checks, browser load |
| No external publishing without permission | workflows only, no push/tag/release performed | handoff |

Known limits: no teacher review or classroom pilot; no signing; desktop binaries not persisted in this workspace; browser verification is Chromium-only (Firefox/Safari not run here).
