import { describe, expect, it } from "vitest";
import {
  ACUTE_BEARING_TABLE,
  bearingDisplay,
  bearingOfVector,
  circularDegreeError,
  compass4FromVector,
  compass8FromCertifiedBearing,
  normalizeCompassAlias,
  reverseBearing
} from "../../src/domain/bearing-catalogue";
import { canonicalStringify } from "../../src/domain/canonical";
import { formatScaled, isqrtBigInt, roundedDistanceScaled } from "../../src/domain/distance";
import {
  inverseRef,
  modelToSvg,
  normalizeGridText,
  ref4,
  ref6,
  selectCoarseAt,
  selectTenthAt,
  svgToModel
} from "../../src/domain/grid";
import { validateMapModel, validatePoints } from "../../src/domain/map-validator";
import { ratioGroundScaled, ratioMapScaled, scaleBarScaled } from "../../src/domain/scale";
import type { MapModel } from "../../src/domain/types";
import { LANDMARK_IDS } from "../../src/domain/types";

function independentBearing(de: number, dn: number): number {
  const deg = (Math.atan2(de, dn) * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

function sampleMap(): MapModel {
  return {
    id: "M01",
    kind: "fictional-local",
    widthCells: 6,
    heightCells: 6,
    ticksPerCell: 100,
    originE: 2,
    originN: 7,
    metresPerCell: 500,
    themeId: "field",
    landmarks: [
      { id: "A", nameKey: "field-school", symbol: "school", point: { e: 55, n: 155 } },
      { id: "B", nameKey: "field-library", symbol: "library", point: { e: 155, n: 155 } },
      { id: "C", nameKey: "field-park", symbol: "park", point: { e: 355, n: 155 } },
      { id: "D", nameKey: "field-hall", symbol: "hall", point: { e: 455, n: 155 } },
      { id: "E", nameKey: "field-garden", symbol: "garden", point: { e: 255, n: 355 } },
      { id: "F", nameKey: "field-tower", symbol: "tower", point: { e: 455, n: 455 } }
    ]
  };
}

describe("MR-G golden geometry fixtures", () => {
  it("G01/G02: four- and six-figure references retain leading zeros", () => {
    expect(ref4({ e: 135, n: 285 }, 2, 7)).toBe("0309");
    expect(ref6({ e: 135, n: 285 }, 2, 7)).toBe("033098");
  });

  it("G03/G04: edge origins and anchors pad correctly", () => {
    expect(ref4({ e: 15, n: 25 }, 0, 0)).toBe("0000");
    expect(ref6({ e: 15, n: 25 }, 0, 0)).toBe("001002");
    expect(ref4({ e: 585, n: 585 }, 93, 93)).toBe("9898");
    expect(ref6({ e: 585, n: 585 }, 93, 93)).toBe("988988");
  });

  it("G05: interior boundary is half-open to east and north", () => {
    expect(ref4({ e: 100, n: 200 }, 2, 7)).toBe("0309");
    expect(ref6({ e: 100, n: 200 }, 2, 7)).toBe("030090");
  });

  it("G06/G07: inverse references return regions and southwest corners", () => {
    expect(inverseRef("0309", 2, 7, 4)).toEqual({ e: 100, n: 200, size: 100 });
    expect(inverseRef("033098", 2, 7, 6)).toEqual({ e: 130, n: 280, size: 10 });
  });

  it("G08-G10: grid syntax is exact and retains leading zeros", () => {
    expect(normalizeGridText("03 09")).toBe("0309");
    expect(normalizeGridText("0309")).toBe("0309");
    expect(normalizeGridText("309")).toBeNull();
    expect(normalizeGridText("-309")).toBeNull();
    expect(normalizeGridText("03,09")).toBeNull();
    expect(normalizeGridText("030900")).toBe("030900");
    expect(inverseRef("0309", 2, 7, 4)).not.toBeNull();
  });

  it("G11/G12: outside-map coordinates never clamp", () => {
    expect(selectCoarseAt({ e: -1, n: 50 })).toBeNull();
    expect(selectCoarseAt({ e: 600, n: 10 })).toBeNull();
    expect(selectCoarseAt({ e: 10, n: 600 })).toBeNull();
    expect(selectTenthAt({ e: 600, n: 600 })).toBeNull();
    expect(inverseRef("9999", 93, 93, 4)).toBeNull();
  });

  it("G13: render transform is north-up and invertible", () => {
    expect(modelToSvg({ e: 135, n: 285 })).toEqual({ x: 135, y: 315 });
    expect(svgToModel(135, 315)).toEqual({ e: 135, n: 285 });
  });

  it("G14-G19: axis and 45-degree compass vectors", () => {
    expect(compass4FromVector(0, 300)).toBe("N");
    expect(bearingOfVector(0, 300)).toBe(0);
    expect(compass4FromVector(300, 0)).toBe("E");
    expect(bearingOfVector(300, 0)).toBe(90);
    expect(compass4FromVector(-300, 0)).toBe("W");
    expect(bearingOfVector(-300, 0)).toBe(270);
    expect(compass4FromVector(0, -200)).toBe("S");
    expect(bearingOfVector(0, -200)).toBe(180);
    expect(bearingOfVector(200, 200)).toBe(45);
    expect(compass8FromCertifiedBearing(45)).toBe("NE");
    expect(compass4FromVector(200, 200)).toBeNull();
    expect(bearingOfVector(-200, -200)).toBe(225);
    expect(compass8FromCertifiedBearing(225)).toBe("SW");
  });

  it("G20-G23: non-cardinal catalogue slopes and zero-vector rejection", () => {
    expect(bearingOfVector(100, 200)).toBe(27);
    expect(compass8FromCertifiedBearing(27)).toBe("NE");
    expect(bearingOfVector(-100, 200)).toBe(333);
    expect(compass8FromCertifiedBearing(333)).toBe("NW");
    expect(bearingOfVector(400, 300)).toBe(53);
    expect(bearingOfVector(0, 0)).toBeNull();
  });

  it("G43: reverse vector changes bearing by 180 degrees and compass by opposite", () => {
    expect(bearingOfVector(100, 200)).toBe(27);
    expect(bearingOfVector(-100, -200)).toBe(207);
    expect(reverseBearing(27)).toBe(207);
    expect(compass8FromCertifiedBearing(27)).toBe("NE");
    expect(compass8FromCertifiedBearing(207)).toBe("SW");
  });

  it("G24/G25: bearing tolerance is circular", () => {
    for (const entered of [358, 359, 360, 0, 2]) {
      expect(circularDegreeError(entered % 360, 0) <= 2).toBe(true);
    }
    expect(circularDegreeError(3, 0) <= 2).toBe(false);
    for (const entered of [25, 26, 29]) expect(circularDegreeError(entered, 27) <= 2).toBe(true);
    expect(circularDegreeError(30, 27) <= 2).toBe(false);
    expect(bearingDisplay(0)).toBe("000°");
    expect(bearingDisplay(27)).toBe("027°");
  });

  it("G27: off-catalogue slope rejects despite a mathematically defined angle", () => {
    expect(bearingOfVector(1, 4)).toBeNull();
  });

  it("G45/G46: eight-sector guard accepts safe bearings and rejects near boundaries", () => {
    expect(compass8FromCertifiedBearing(18)).toBe("N");
    expect(compass8FromCertifiedBearing(27)).toBe("NE");
    expect(compass8FromCertifiedBearing(22)).toBeNull();
    expect(compass8FromCertifiedBearing(23)).toBeNull();
  });

  it("compass typed aliases are closed, not fuzzy", () => {
    expect(normalizeCompassAlias("north-east")).toBe("NE");
    expect(normalizeCompassAlias("North East")).toBe("NE");
    expect(normalizeCompassAlias("N")).toBe("N");
    expect(normalizeCompassAlias("northeastish")).toBeNull();
  });
});

describe("bearing catalogue independent trigonometric verification", () => {
  it("each table entry is nearest degree with safe margin from half-degree ties", () => {
    for (const [key, canonical] of Object.entries(ACUTE_BEARING_TABLE)) {
      const [e, n] = key.split(",").map(Number) as [number, number];
      const deg = independentBearing(e, n);
      const rounded = Math.floor(deg + 0.5);
      expect(canonical).toBe(rounded);
      const distToHalf = Math.abs(deg - Math.floor(deg) - 0.5);
      if (canonical !== deg) expect(distToHalf).toBeGreaterThan(0.06);
    }
  });

  it("all eight quadrant transforms agree with atan2 after canonical rounding", () => {
    for (const key of Object.keys(ACUTE_BEARING_TABLE)) {
      const [ae, an] = key.split(",").map(Number) as [number, number];
      const cases: [number, number][] = [
        [ae, an],
        [ae, -an],
        [-ae, -an],
        [-ae, an],
        [an, ae],
        [an, -ae],
        [-an, -ae],
        [-an, ae]
      ];
      for (const [de, dn] of cases) {
        const actual = bearingOfVector(de, dn);
        const oracle = independentBearing(de, dn);
        expect(actual).not.toBeNull();
        const err = circularDegreeError(actual!, Math.round(oracle));
        expect(err).toBeLessThanOrEqual(1);
        expect(Math.abs(oracle - Math.round(oracle))).not.toBeCloseTo(0.5, 6);
      }
    }
  });
});

describe("MR-G28-G38 exact distance, scale and rational conversions", () => {
  it("G28: 3-4-5 triangle gives exact 2500 m or 2.5 km", () => {
    const S = 400 * 400 + 300 * 300;
    expect(roundedDistanceScaled(S, 500, "m", 0)).toBe(2500);
    expect(roundedDistanceScaled(S, 500, "km", 2)).toBe(250);
    expect(formatScaled(250, 2)).toBe("2.50");
  });

  it("G29: diagonal 100/100 at 1000 m per cell rounds correctly", () => {
    const S = 100 * 100 + 100 * 100;
    expect(roundedDistanceScaled(S, 1000, "m", 0)).toBe(1414);
    expect(roundedDistanceScaled(S, 1000, "km", 1)).toBe(14);
    expect(formatScaled(14, 1)).toBe("1.4");
  });

  it("G30: half-up boundary 0.005 km rounds upward to 0.01", () => {
    expect(roundedDistanceScaled(1, 500, "km", 2)).toBe(1);
    expect(formatScaled(1, 2)).toBe("0.01");
  });

  it("G32: grid scale 3 cells at 200 m gives 600 m or 0.60 km", () => {
    expect(scaleBarScaled(3, 200, "m", 0)).toBe(600);
    expect(scaleBarScaled(3, 200, "km", 2)).toBe(60);
    expect(formatScaled(60, 2)).toBe("0.60");
  });

  it("G33-G36: ratio-ground and inverse-ratio fixtures", () => {
    expect(formatScaled(ratioGroundScaled(25000, 40, "km", 2), 2)).toBe("1.00");
    expect(formatScaled(ratioGroundScaled(50000, 30, "m", 0), 0)).toBe("1500");
    expect(formatScaled(ratioMapScaled(25000, 750, 1), 1)).toBe("3.0");
    expect(formatScaled(ratioMapScaled(50000, 250, 1), 1)).toBe("0.5");
  });

  it("integer square root is exact for bounded values", () => {
    expect(isqrtBigInt(0n)).toBe(0n);
    expect(isqrtBigInt(1n)).toBe(1n);
    expect(isqrtBigInt(15n)).toBe(3n);
    expect(isqrtBigInt(16n)).toBe(4n);
    expect(isqrtBigInt(17n)).toBe(4n);
    expect(isqrtBigInt(250000n)).toBe(500n);
    expect(isqrtBigInt(999999999999n) ** 2n <= 999999999999n).toBe(true);
  });
});

describe("MR-G39/G44/G47/G48 validation and canonical invariants", () => {
  it("accepts a valid map and rejects bad origins, shared cells and unsafe anchors", () => {
    const map = sampleMap();
    expect(validateMapModel(map).ok).toBe(true);
    expect(validateMapModel({ ...map, originE: 94 }).ok).toBe(false);
    expect(validateMapModel({ ...map, originN: -1 }).ok).toBe(false);
    const duplicate = map.landmarks.map((l) => ({ ...l, point: { ...l.point } }));
    duplicate[1]!.point = { e: 65, n: 165 };
    expect(validateMapModel({ ...map, landmarks: duplicate }).ok).toBe(false);
    const unsafe = map.landmarks.map((l) => ({ ...l, point: { ...l.point } }));
    unsafe[0]!.point = { e: 100, n: 100 };
    expect(validateMapModel({ ...map, landmarks: unsafe }).ok).toBe(false);
    expect(
      validatePoints([
        { e: 15, n: 15 },
        { e: 125, n: 15 },
        { e: 235, n: 15 },
        { e: 345, n: 15 },
        { e: 455, n: 15 },
        { e: 565, n: 15 }
      ]).ok
    ).toBe(true);
  });

  it("degenerate matrix/inverse boundary convention produces no mutation", () => {
    expect(selectCoarseAt({ e: 600, n: 599.999 })).toBeNull();
    expect(selectTenthAt({ e: 599.999, n: 600 })).toBeNull();
    expect(selectTenthAt({ e: 580, n: 580 })).toEqual({ e: 58, n: 58 });
  });

  it("G47: common translation preserves vector and shifts reference with origin", () => {
    const p = { e: 135, n: 285 };
    const q = { e: 335, n: 485 };
    const shift = { e: 20, n: -10 };
    const before = { de: q.e - p.e, dn: q.n - p.n };
    const pp = { e: p.e + shift.e, n: p.n + shift.n };
    const qq = { e: q.e + shift.e, n: q.n + shift.n };
    expect({ de: qq.e - pp.e, dn: qq.n - pp.n }).toEqual(before);
    expect(bearingOfVector(qq.e - pp.e, qq.n - pp.n)).toBe(bearingOfVector(before.de, before.dn));
    expect(ref4(pp, 2, 7)).toBe(ref4(p, 2, 7));
  });

  it("G48: canonical JSON sorts keys recursively independent of insertion order", () => {
    const a = { z: 1, a: { y: 2, b: [3, { d: 4, c: 5 }] } };
    const b = { a: { b: [3, { c: 5, d: 4 }], y: 2 }, z: 1 };
    expect(canonicalStringify(a)).toBe(canonicalStringify(b));
    expect(canonicalStringify(a)).toBe('{"a":{"b":[3,{"c":5,"d":4}],"y":2},"z":1}');
    expect(() => canonicalStringify({ x: 1.5 })).toThrow();
    expect(() => canonicalStringify({ x: Number.NaN })).toThrow();
  });
});

describe("landmark constants", () => {
  it("has exactly six IDs", () => {
    expect(LANDMARK_IDS).toEqual(["A", "B", "C", "D", "E", "F"]);
  });
});
