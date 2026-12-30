# Meridian help and conventions

## For teachers

1. **Build a pack** from the Create page: choose a preset, level, skills, question count and seed. The same seed and settings always reproduce exactly the same maps and questions.
2. **Review the pack overview.** It shows the activity digest, map, all questions and the actions: start practice, save to library, board mode, print worksheet, print answer key, download activity JSON, export standalone HTML, copy recipe or share link.
3. **Share without a server.** An `MR1.` recipe stores only settings, seed and expected digest; Meridian regenerates the pack. Imported JSON must be canonical, match its digest and regenerate identically, otherwise it is refused.
4. **Print separately.** Print worksheet and Print answer key are different routes. The key never rides along with the student worksheet. Use A4 portrait; each map and its questions fit on one page.
5. **Standalone copies** contain the student practice view only. They run from `file://`, keep answers in memory, expose no teacher screens, key or exports, and make no network requests.
6. **Offline use.** On HTTPS/localhost the service worker precaches the app; reload and navigate with the network off. In development no service worker is registered.

## For students

- Read border labels carefully: eastings are along the bottom, northings up the side, north is up.
- Type grids with leading zeros, easting first. A single space between halves is allowed.
- Choose compass points by their full name or abbreviation. For map squares, select on the map or with the grid controls, then confirm.
- Bearings are clockwise from north; 360 is treated as 000; answers within 2° are accepted.
- Join anchor dots with a straight line for distance; do not follow grid lines.
- A hint, tool or shown solution is allowed and recorded separately. Your headline summary uses the first answer you checked before any support.

## Conventions

| Topic | Convention |
| --- | --- |
| Grid | 6 × 6 cells, 100 ticks per cell, origin from map border labels; 4-figure = whole cell, 6-figure = tenth cell via floor |
| Compass 4 | Cardinal from axis-aligned vectors only |
| Compass 8 | Certified bearing mapped to 45° sectors, rejecting vectors within 3.5° of boundaries |
| Bearing | Certified reduced-slope catalogue, exact whole degrees, ±2° circular tolerance |
| Scale bar | cells × metresPerCell, converted to m/km, exact half-up rounding to the stated places |
| Ratio ground | mapMm × ratio gives ground mm; convert to m (÷1000) or km (÷1,000,000) |
| Ratio map | groundMetres × 100 ÷ ratio gives paper cm, half-up to 1 place |
| Distance | sqrt(de² + dn²) ticks × metresPerCell ÷ 100 gives metres (÷100,000 km), exact half-up |
| Units | No screen-centimetre measurement is ever required |

## Offline, privacy, accessibility

- No accounts, pupil logins, telemetry, analytics, remote fonts, remote images or paid APIs.
- Library packs and practice attempts stay in this browser's IndexedDB; clearing site data removes them.
- Keyboard focus is moved to the page heading; the map supports keyboard grid selection; progress dots and compass buttons have accessible names.
- The app honours reduced-motion preferences and has print styles. Standalone files contain CSP hashes for their one inline style and one inline script, with `default-src 'none'` and `connect-src 'none'`.

## Troubleshooting

- **Offline ready does not appear:** use the HTTPS hosted site or localhost; development mode intentionally has no service worker.
- **Import refused:** re-export the JSON from Meridian. Reformatting, editing the digest or changing generated maps/questions fails strict validation.
- **Library unavailable:** storage may be blocked in private windows. Everything else, including standalone files, still works.
- **Desktop:** builds are unsigned technical previews; see the README status before installing.

## Status and verification

- This is **v0.1.0 technical preview**. Fictional maps only — not for real navigation, survey work or high-stakes assessment.
- Automated tests, release checks and the Chromium production browser suite are run with `npm run verify` and `npm run test:browser`. Current counts and evidence are in [docs/RELEASE_HARDENING.md](RELEASE_HARDENING.md) and [docs/release-evidence/](release-evidence/); do not assume results for browsers or systems that were not run.
- Firefox, Safari/WebKit, physical mobile devices, keyboard-only completion, screen readers and native Windows/macOS/Linux installer launches remain manual checks. Manual steps are in [RELEASE_HARDENING.md](RELEASE_HARDENING.md#manual-target-device-checks-mr-r10).
- Installers are unsigned or ad-hoc signed and may trigger SmartScreen/Gatekeeper warnings. Meridian has not been teacher-reviewed, classroom-piloted, signed or approved as v1.0.

Version 0.1.0 technical preview. Fictional maps only — not for real navigation.
