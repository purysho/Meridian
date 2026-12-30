import type { Compass4, Compass8 } from "./types";

/**
 * Certified reduced-slope acute-bearing catalogue. Keys are
 * "abs(de)/gcd,abs(dn)/gcd". Values are canonical whole degrees.
 */
export const ACUTE_BEARING_TABLE: Readonly<Record<string, number>> = {
  "0,1": 0,
  "1,0": 90,
  "1,1": 45,
  "1,2": 27,
  "1,3": 18,
  "2,1": 63,
  "2,3": 34,
  "3,1": 72,
  "3,2": 56,
  "3,4": 37,
  "4,3": 53
};

export const COMPASS8_LABELS: readonly Compass8[] = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
export const COMPASS4_LABELS: readonly Compass4[] = ["N", "E", "S", "W"];

export const COMPASS_NAMES: Readonly<Record<Compass8, string>> = {
  N: "North",
  NE: "North-east",
  E: "East",
  SE: "South-east",
  S: "South",
  SW: "South-west",
  W: "West",
  NW: "North-west"
};

export function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

/** Canonical nearest-degree bearing from a certified vector, or null if off catalogue. */
export function bearingOfVector(de: number, dn: number): number | null {
  if (!Number.isInteger(de) || !Number.isInteger(dn) || (de === 0 && dn === 0)) return null;
  const g = gcd(de, dn);
  const ae = Math.abs(de) / g;
  const an = Math.abs(dn) / g;
  const acute = ACUTE_BEARING_TABLE[`${ae},${an}`];
  if (acute === undefined) return null;
  let b: number;
  if (de >= 0 && dn >= 0) b = acute;
  else if (de >= 0 && dn < 0) b = 180 - acute;
  else if (de < 0 && dn < 0) b = 180 + acute;
  else b = 360 - acute;
  return b === 360 ? 0 : b;
}

export function reverseBearing(b: number): number {
  return (b + 180) % 360;
}

export function isAxisVector(de: number, dn: number): boolean {
  return de === 0 || dn === 0;
}

export function isDiagonalVector(de: number, dn: number): boolean {
  return Math.abs(de) === Math.abs(dn);
}

/** Certified eight-sector lookup. Rejects candidates within 3.5 degrees of a sector boundary. */
export function compass8FromCertifiedBearing(b: number): Compass8 | null {
  if (!Number.isInteger(b) || b < 0 || b > 359) return null;
  const doubled = 2 * b;
  let min = Infinity;
  for (let k = 0; k < 8; k++) {
    let d = Math.abs(doubled - (45 + 90 * k));
    if (d > 360) d = 720 - d;
    if (d < min) min = d;
  }
  if (min < 7) return null;
  const index = Math.floor((doubled + 45) / 90) % 8;
  return COMPASS8_LABELS[index] ?? null;
}

export function compass4FromVector(de: number, dn: number): Compass4 | null {
  if (de === 0 && dn > 0) return "N";
  if (de > 0 && dn === 0) return "E";
  if (de === 0 && dn < 0) return "S";
  if (de < 0 && dn === 0) return "W";
  return null;
}

export function oppositeCompass(value: Compass8): Compass8 | null {
  const i = COMPASS8_LABELS.indexOf(value);
  if (i < 0) return null;
  return COMPASS8_LABELS[(i + 4) % 8] ?? null;
}

/** Closed alias normalisation for compass choice typing. */
export function normalizeCompassAlias(input: string): Compass8 | null {
  const s = input.trim().toLowerCase().replace(/\s+/g, " ");
  const table: Record<string, Compass8> = {
    n: "N",
    north: "N",
    e: "E",
    east: "E",
    s: "S",
    south: "S",
    w: "W",
    west: "W",
    ne: "NE",
    "north east": "NE",
    northeast: "NE",
    "north-east": "NE",
    se: "SE",
    "south east": "SE",
    southeast: "SE",
    "south-east": "SE",
    sw: "SW",
    "south west": "SW",
    southwest: "SW",
    "south-west": "SW",
    nw: "NW",
    "north west": "NW",
    northwest: "NW",
    "north-west": "NW"
  };
  return table[s] ?? null;
}

export function bearingDisplay(b: number): string {
  return `${String(((b % 360) + 360) % 360).padStart(3, "0")}°`;
}

/** Circular absolute difference in whole degrees. */
export function circularDegreeError(input: number, target: number): number {
  const d = Math.abs(input - target) % 360;
  return Math.min(d, 360 - d);
}
