# Architecture

- **Domain (`src/domain`)**: dependency-free deterministic engine. `canonical.ts` provides canonical JSON, SHA-256 and base64url; `generator.ts` implements `MR-GEN-1`; `question.ts` and `bearing-catalogue.ts` derive prompts and expected answers; `scale.ts`/`distance.ts` use exact BigInt half-up rounding; `marking.ts` evaluates answers with targeted misconception hypotheses; `interchange.ts` handles strict JSON import, MR1 recipes and share links.
- **Content (`src/content`)**: versioned landmarks, themes, presets and labels (`MR-CONTENT-1`).
- **Storage (`src/storage/db.ts`)**: IndexedDB library and attempt persistence with memory fallback.
- **App (`src/app`)**: vanilla TypeScript DOM views and hash router (`#/`, `#/create`, `#/preview`, `#/practice`, `#/library`, `#/help`, `#/board`, `#/print/worksheet`, `#/print/key`). Native SVG maps; no UI framework and no remote fonts.
- **Offline (`src/offline/register.ts`, `scripts/postbuild.mjs`)**: production-only service worker registration; postbuild writes explicit precache, content-hashed cache name, old-cache cleanup, `SKIP_WAITING` and navigation fallback.
- **Standalone (`src/standalone.ts`, `scripts/inline-standalone.mjs`)**: the same engine/student view bundled as an IIFE, inlined with one CSS hash and one script hash in CSP, payload in `script#meridian-payload`; no storage library, teacher routes, service-worker registration or network permissions.
- **Desktop (`desktop/main.cjs`, `scripts/package-desktop.mjs`)**: Electron shell serving staged `app/` from `meridian://app/` with path traversal guard, sandbox, context isolation, no Node integration, denied popups/navigation/webviews and print menu. Service worker and release metadata are excluded from packages.
- **Gates**: `verify-release.mjs` checks built static/PWA/standalone invariants; `independent_verify.py` reimplements canonical hashing, recipe decoding and answer geometry with Python stdlib; `browser-verify.mjs` checks the real production build in Chromium.

Build order: `vite build --config vite.standalone.config.ts` → `inline-standalone.mjs` → hosted `vite build` → `postbuild.mjs` (hashes, `sw.js`, `release-info.json`).
