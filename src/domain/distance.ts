export function isqrtBigInt(n: bigint): bigint {
  if (n < 0n) throw new Error("isqrt of negative integer");
  if (n < 2n) return n;
  let x = 1n << BigInt((n.toString(2).length + 1) >> 1);
  while (true) {
    const y = (x + n / x) >> 1n;
    if (y >= x) break;
    x = y;
  }
  while (x * x > n) x--;
  while ((x + 1n) * (x + 1n) <= n) x++;
  return x;
}

/**
 * Exact round-half-up of sqrt(S) * scale / unitDenominator, returned as a
 * scaled integer (multiply the decimal answer by 10^places).
 */
export function roundedDistanceScaled(
  squaredTicks: number,
  metresPerCell: number,
  unit: "m" | "km",
  places: 0 | 1 | 2
): number {
  if (!Number.isSafeInteger(squaredTicks) || squaredTicks < 0) throw new Error("Invalid squared distance");
  const t = 10 ** places;
  const unitDenominator = unit === "m" ? 100n : 100000n;
  const scale = BigInt(metresPerCell) * BigInt(t);
  const A = BigInt(squaredTicks) * scale * scale;
  const B = unitDenominator;
  let k = isqrtBigInt(A) / B;
  if (4n * A >= B * B * (2n * k + 1n) * (2n * k + 1n)) k += 1n;
  if (k > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Distance answer outside safe integer range");
  return Number(k);
}

export function formatScaled(value: number, places: 0 | 1 | 2): string {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error("Invalid scaled value");
  if (places === 0) return String(value);
  const t = 10 ** places;
  const whole = Math.floor(value / t);
  const frac = String(value % t).padStart(places, "0");
  return `${whole}.${frac}`;
}

export function squaredTickDistance(de: number, dn: number): number {
  return de * de + dn * dn;
}

export function isPerfectSquare(n: number): boolean {
  if (!Number.isSafeInteger(n) || n < 0) return false;
  const r = Math.floor(Math.sqrt(n));
  return r * r === n || (r + 1) * (r + 1) === n;
}

export function exactTickRoot(squared: number): number | null {
  const r = Math.floor(Math.sqrt(squared));
  if (r * r === squared) return r;
  if ((r + 1) * (r + 1) === squared) return r + 1;
  return null;
}
