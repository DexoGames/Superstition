/**
 * Seeded RNG. Everything stochastic in the simulation goes through one instance
 * so that a given seed replays exactly (see test/mechanisms.ts).
 */
export class Rng {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  /** mulberry32 */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(lo: number, hi: number): number {
    return lo + this.next() * (hi - lo);
  }

  int(n: number): number {
    return Math.floor(this.next() * n);
  }

  chance(p: number): boolean {
    return this.next() < p;
  }

  pick<T>(items: readonly T[]): T {
    return items[this.int(items.length)];
  }

  /** Roughly normal, mean 0, sd ~0.29. */
  gauss(): number {
    return (this.next() + this.next() + this.next() - 1.5) / 1.5;
  }

  /** Clamped 0..1 trait roll, centred on `mid`. */
  trait(mid = 0.5, spread = 0.5): number {
    return clamp01(mid + this.gauss() * spread);
  }

  /** Weighted sample. Returns null when every weight is zero or the list is empty. */
  weighted<T>(items: readonly T[], weight: (item: T) => number): T | null {
    let total = 0;
    const weights: number[] = [];
    for (const item of items) {
      const w = Math.max(0, weight(item));
      weights.push(w);
      total += w;
    }
    if (total <= 0) return null;
    let roll = this.next() * total;
    for (let i = 0; i < items.length; i++) {
      roll -= weights[i];
      if (roll <= 0) return items[i];
    }
    return items[items.length - 1];
  }

  shuffled<T>(items: readonly T[]): T[] {
    const out = items.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = this.int(i + 1);
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }
}

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const clamp01 = (v: number) => clamp(v, 0, 1);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function dist(a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

export function dist2(a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

let idCounter = 0;
export function nextId(prefix: string): string {
  idCounter += 1;
  return `${prefix}${idCounter.toString(36)}`;
}

/** Reset ids so seeded replays produce identical id strings. */
export function resetIds(): void {
  idCounter = 0;
}
