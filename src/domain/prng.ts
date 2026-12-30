/** FNV-1a 32-bit over ASCII domain strings; zero is mapped to a fixed nonzero state. */
export function fnv1a32(ascii: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < ascii.length; i++) {
    const c = ascii.charCodeAt(i);
    if (c > 127) throw new Error("Non-ASCII PRNG domain label");
    h = Math.imul(h ^ c, 16777619) >>> 0;
  }
  return h === 0 ? 0x9e3779b9 : h;
}

export function deriveSeed(domain: string): number {
  return fnv1a32(domain);
}

/**
 * Versioned xorshift32 generator. Reproducible only: not cryptographic and not
 * suitable for fairness claims.
 */
export class Rng {
  private state: number;

  constructor(seed: number) {
    if (!Number.isSafeInteger(seed) || seed <= 0 || seed > 0xffffffff) {
      throw new Error("Rng seed must be a nonzero unsigned 32-bit integer");
    }
    this.state = seed >>> 0;
  }

  nextU32(): number {
    let x = this.state;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.state = x >>> 0;
    return this.state;
  }

  pickIndex(n: number): number {
    if (!Number.isSafeInteger(n) || n < 1 || n > 4294967295) throw new Error("Invalid pickIndex range");
    const domain = 4294967295; // xorshift32 outputs are nonzero; subtract one for 0..2^32-2
    const limit = Math.floor(domain / n) * n;
    for (let i = 0; i < 128; i++) {
      const u = this.nextU32() - 1;
      if (u < limit) return u % n;
    }
    throw new Error("Seed sampling exhausted");
  }
}

export function shuffleInPlace<T>(items: T[], rng: Rng): T[] {
  for (let i = items.length - 1; i >= 1; i--) {
    const j = rng.pickIndex(i + 1);
    const tmp = items[i]!;
    items[i] = items[j]!;
    items[j] = tmp;
  }
  return items;
}
