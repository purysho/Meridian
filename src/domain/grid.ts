import type { Point } from "./types";

export const MAP_SIZE = 600;
export const CELL = 100;
export const TENTH = 10;

export type GridRegion = { e: number; n: number; size: 100 | 10 };

export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function pad3(n: number): string {
  return String(n).padStart(3, "0");
}

export function isPointInDomain(point: Point): boolean {
  return (
    Number.isInteger(point.e) &&
    Number.isInteger(point.n) &&
    point.e >= 0 &&
    point.e < MAP_SIZE &&
    point.n >= 0 &&
    point.n < MAP_SIZE
  );
}

export function coarseCell(point: Point): { e: number; n: number } {
  return { e: Math.floor(point.e / CELL), n: Math.floor(point.n / CELL) };
}

export function tenthCell(point: Point): { e: number; n: number } {
  return { e: Math.floor(point.e / TENTH), n: Math.floor(point.n / TENTH) };
}

/** Four-figure reference: two-digit easting then two-digit northing. */
export function ref4(point: Point, originE: number, originN: number): string {
  const c = coarseCell(point);
  return pad2(originE + c.e) + pad2(originN + c.n);
}

/** Six-figure reference: three-digit easting then three-digit northing. */
export function ref6(point: Point, originE: number, originN: number): string {
  const t = tenthCell(point);
  return pad3(10 * originE + t.e) + pad3(10 * originN + t.n);
}

/** Build reference from already selected cell indices (columns from west, rows from south). */
export function refFromCells(
  format: 4 | 6,
  cellE: number,
  cellN: number,
  originE: number,
  originN: number
): string | null {
  if (format === 4) {
    if (!Number.isInteger(cellE) || !Number.isInteger(cellN) || cellE < 0 || cellE >= 6 || cellN < 0 || cellN >= 6) {
      return null;
    }
    return pad2(originE + cellE) + pad2(originN + cellN);
  }
  if (!Number.isInteger(cellE) || !Number.isInteger(cellN) || cellE < 0 || cellE >= 60 || cellN < 0 || cellN >= 60) {
    return null;
  }
  return pad3(10 * originE + cellE) + pad3(10 * originN + cellN);
}

/** Normalize an already syntax-checked grid string (trim + remove one component space). */
export function normalizeGridText(text: string): string | null {
  const trimmed = text.replace(/^[\x09-\x0d\x20]+|[\x09-\x0d\x20]+$/g, "");
  let m = /^([0-9]{2}) ?([0-9]{2})$/.exec(trimmed);
  if (m) return `${m[1]}${m[2]}`;
  m = /^([0-9]{3}) ?([0-9]{3})$/.exec(trimmed);
  if (m) return `${m[1]}${m[2]}`;
  return null;
}

/** Inverse reference for a normalized reference string. Returns null when outside the 6x6 map. */
export function inverseRef(ref: string, originE: number, originN: number, format: 4 | 6): GridRegion | null {
  if (format === 4) {
    if (!/^[0-9]{4}$/.test(ref)) return null;
    const cellE = Number(ref.slice(0, 2)) - originE;
    const cellN = Number(ref.slice(2, 4)) - originN;
    if (cellE < 0 || cellE >= 6 || cellN < 0 || cellN >= 6) return null;
    return { e: cellE * CELL, n: cellN * CELL, size: CELL };
  }
  if (!/^[0-9]{6}$/.test(ref)) return null;
  const subE = Number(ref.slice(0, 3)) - 10 * originE;
  const subN = Number(ref.slice(3, 6)) - 10 * originN;
  if (subE < 0 || subE >= 60 || subN < 0 || subN >= 60) return null;
  return { e: subE * TENTH, n: subN * TENTH, size: TENTH };
}

/** Model-plane to SVG plot coordinates (north up). Single shared render transform. */
export function modelToSvg(point: Point): { x: number; y: number } {
  return { x: point.e, y: MAP_SIZE - point.n };
}

/** SVG plot coordinates to model-plane, without clamping. */
export function svgToModel(x: number, y: number): Point {
  return { e: x, n: MAP_SIZE - y };
}

/** Half-open map selection: point on an interior line selects east/north; outer edge rejects. */
export function selectCoarseAt(point: Point): { e: number; n: number } | null {
  if (!isPointInDomain(point)) return null;
  return coarseCell(point);
}

export function selectTenthAt(point: Point): { e: number; n: number } | null {
  if (!isPointInDomain(point)) return null;
  return tenthCell(point);
}
