import { formatScaled } from "./distance";
import type { MetresPerCell, Unit } from "./types";

export function divRoundHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n || numerator < 0n) throw new Error("Invalid rational rounding input");
  return (2n * numerator + denominator) / (2n * denominator);
}

/** Graphic grid-scale task: c grid squares at metresPerCell, requested unit. */
export function scaleBarScaled(cells: number, metresPerCell: MetresPerCell, unit: Unit, places: 0 | 2): number {
  const t = 10 ** places;
  const metres = BigInt(cells) * BigInt(metresPerCell);
  const numerator = unit === "m" ? metres : metres;
  const denominator = unit === "m" ? 1n : 1000n;
  return Number(divRoundHalfUp(numerator * BigInt(t), denominator));
}

/** Explicit ratio scenario: mapMm on paper multiplied by ratio gives ground metres or kilometres. */
export function ratioGroundScaled(
  ratio: number,
  mapMm: number,
  unit: Unit,
  places: 0 | 2
): number {
  const t = 10 ** places;
  const groundMm = BigInt(mapMm) * BigInt(ratio);
  if (unit === "m") return Number(divRoundHalfUp(groundMm * BigInt(t), 1000n));
  return Number(divRoundHalfUp(groundMm * BigInt(t), 1000000n));
}

/** Inverse ratio scenario: ground metres to paper centimetres. */
export function ratioMapScaled(ratio: number, groundMetres: number, places: 1): number {
  const t = 10n ** BigInt(places);
  return Number(divRoundHalfUp(BigInt(groundMetres) * 100n * t, BigInt(ratio)));
}

export function quantityDisplay(scaled: number, places: 0 | 1 | 2, unit: string): string {
  return `${formatScaled(scaled, places)} ${unit}`;
}

export const RATIO_CHOICES = [10000, 25000, 50000] as const;
export const MAP_MM_CHOICES = [10, 20, 30, 40, 50] as const;
export const GROUND_METRES_CHOICES = [250, 500, 750, 1000, 1500, 2000] as const;
