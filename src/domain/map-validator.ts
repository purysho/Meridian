import { KEY_TO_LANDMARK, THEMES, THEME_IDS } from "../content/content";
import { bearingOfVector } from "./bearing-catalogue";
import { isPointInDomain } from "./grid";
import type { Landmark, LandmarkId, MapModel, MetresPerCell, Point, Result, ThemeId } from "./types";
import { LANDMARK_IDS } from "./types";

export type LayoutId = "T1" | "T2" | "T3";

/** Original template coordinates in A–F order, before transforms. */
export const TEMPLATE_LAYOUTS: Readonly<Record<LayoutId, readonly Point[]>> = {
  T1: [
    { e: 55, n: 155 },
    { e: 155, n: 155 },
    { e: 355, n: 155 },
    { e: 455, n: 155 },
    { e: 255, n: 355 },
    { e: 455, n: 455 }
  ],
  T2: [
    { e: 145, n: 55 },
    { e: 145, n: 155 },
    { e: 145, n: 355 },
    { e: 145, n: 555 },
    { e: 345, n: 255 },
    { e: 445, n: 455 }
  ],
  T3: [
    { e: 45, n: 245 },
    { e: 245, n: 245 },
    { e: 345, n: 245 },
    { e: 545, n: 245 },
    { e: 245, n: 445 },
    { e: 445, n: 45 }
  ]
};

export const LAYOUT_IDS: readonly LayoutId[] = ["T1", "T2", "T3"];
export const OFFSETS: readonly number[] = [-20, -10, 0, 10, 20];
export const METRES_LISTS: Readonly<Record<1 | 2 | 3, readonly MetresPerCell[]>> = {
  1: [100, 200, 500, 1000],
  2: [200, 500, 1000, 2000],
  3: [100, 200, 500, 1000, 2000]
};

export function applyTemplateTransform(
  layout: LayoutId,
  reflect: 0 | 1,
  rotation: 0 | 1 | 2 | 3,
  dE: number,
  dN: number
): Point[] {
  return TEMPLATE_LAYOUTS[layout].map((source) => {
    let e = reflect ? 600 - source.e : source.e;
    let n = source.n;
    for (let r = 0; r < rotation; r++) {
      const nextE = n;
      const nextN = 600 - e;
      e = nextE;
      n = nextN;
    }
    return { e: e + dE, n: n + dN };
  });
}

export function allPairVectorsCertified(points: readonly Point[]): boolean {
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const a = points[i]!;
      const b = points[j]!;
      const de = b.e - a.e;
      const dn = b.n - a.n;
      if (bearingOfVector(de, dn) === null) return false;
      if (bearingOfVector(-de, -dn) === null) return false;
    }
  }
  return true;
}

export function validatePoints(points: readonly Point[]): Result<true> {
  if (points.length !== 6) return { ok: false, error: { code: "map-landmarks", message: "A map needs six landmarks." } };
  const cells = new Set<string>();
  for (const p of points) {
    if (
      !Number.isInteger(p.e) ||
      !Number.isInteger(p.n) ||
      p.e < 15 ||
      p.e > 585 ||
      p.n < 15 ||
      p.n > 585 ||
      ((p.e % 10) + 10) % 10 !== 5 ||
      ((p.n % 10) + 10) % 10 !== 5
    ) {
      return { ok: false, error: { code: "map-anchor", message: "Landmark anchor is outside the safe bin-centred lattice." } };
    }
    const cell = `${Math.floor(p.e / 100)},${Math.floor(p.n / 100)}`;
    if (cells.has(cell)) {
      return { ok: false, error: { code: "map-shared-cell", message: "Landmarks may not share a coarse grid cell." } };
    }
    cells.add(cell);
  }
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const de = points[i]!.e - points[j]!.e;
      const dn = points[i]!.n - points[j]!.n;
      if (de * de + dn * dn < 3600) {
        return { ok: false, error: { code: "map-spacing", message: "Landmarks are closer than 60 ticks." } };
      }
    }
  }
  if (!allPairVectorsCertified(points)) {
    return { ok: false, error: { code: "map-slope", message: "A landmark pair has an uncertified vector slope." } };
  }
  return { ok: true, value: true };
}

const METRES_SET = new Set<number>([100, 200, 500, 1000, 2000]);

export function validateMapModel(map: MapModel): Result<true> {
  if (!/^M0[1-3]$/.test(map.id)) return { ok: false, error: { code: "map-id", message: "Invalid map ID." } };
  if (map.kind !== "fictional-local" || map.widthCells !== 6 || map.heightCells !== 6 || map.ticksPerCell !== 100) {
    return { ok: false, error: { code: "map-shape", message: "Map must be a 6 x 6 fictional local grid." } };
  }
  if (!Number.isInteger(map.originE) || map.originE < 0 || map.originE > 93) {
    return { ok: false, error: { code: "map-origin", message: "Origin easting must be 0 to 93." } };
  }
  if (!Number.isInteger(map.originN) || map.originN < 0 || map.originN > 93) {
    return { ok: false, error: { code: "map-origin", message: "Origin northing must be 0 to 93." } };
  }
  if (!METRES_SET.has(map.metresPerCell)) {
    return { ok: false, error: { code: "map-scale", message: "Unsupported metres-per-cell value." } };
  }
  if (!THEME_IDS.includes(map.themeId)) {
    return { ok: false, error: { code: "map-theme", message: "Unknown map theme." } };
  }
  if (!Array.isArray(map.landmarks) || map.landmarks.length !== 6) {
    return { ok: false, error: { code: "map-landmarks", message: "A map needs six landmarks." } };
  }
  const theme = THEMES[map.themeId as ThemeId];
  const seenKeys = new Set<string>();
  for (let i = 0; i < 6; i++) {
    const lm = map.landmarks[i] as Landmark | undefined;
    const expectedId = LANDMARK_IDS[i] as LandmarkId;
    if (!lm || lm.id !== expectedId) {
      return { ok: false, error: { code: "map-landmark-order", message: "Landmarks must be ordered A to F." } };
    }
    if (seenKeys.has(lm.nameKey)) {
      return { ok: false, error: { code: "map-landmark-duplicate", message: "Duplicate landmark name." } };
    }
    seenKeys.add(lm.nameKey);
    const registry = KEY_TO_LANDMARK[lm.nameKey];
    const themeHas = theme.landmarks.some((l) => l.nameKey === lm.nameKey);
    if (!registry || !themeHas || registry.symbol !== lm.symbol) {
      return { ok: false, error: { code: "map-landmark-registry", message: "Landmark does not match the theme registry." } };
    }
    if (!isPointInDomain(lm.point)) {
      return { ok: false, error: { code: "map-anchor-domain", message: "Landmark anchor is outside the map." } };
    }
  }
  return validatePoints(map.landmarks.map((l) => l.point));
}

export function presentationFingerprint(map: MapModel): string {
  return JSON.stringify({
    originE: map.originE,
    originN: map.originN,
    metresPerCell: map.metresPerCell,
    themeId: map.themeId,
    landmarks: map.landmarks.map((l) => ({ nameKey: l.nameKey, symbol: l.symbol, point: l.point }))
  });
}
