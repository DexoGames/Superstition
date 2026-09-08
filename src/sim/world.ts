import { clamp01, lerp, type Rng } from './rng';
import { rainAt } from './weather';
import type { Terrain, Tile, Vec, WeatherState } from './types';

export const WORLD_W = 48;
export const WORLD_H = 30;

export class World {
  readonly width = WORLD_W;
  readonly height = WORLD_H;
  tiles: Tile[];
  /** Cached list of shore tiles, so agents can find drinking spots cheaply. */
  shores: Vec[] = [];
  /** The mineral seeps. Few, scattered, and necessary. */
  seeps: Vec[] = [];

  constructor(rng: Rng) {
    this.tiles = new Array(WORLD_W * WORLD_H);
    this.generate(rng);
  }

  idx(x: number, y: number): number {
    return y * WORLD_W + x;
  }

  at(x: number, y: number): Tile | null {
    if (x < 0 || y < 0 || x >= WORLD_W || y >= WORLD_H) return null;
    return this.tiles[this.idx(x, y)];
  }

  atPos(p: Vec): Tile | null {
    return this.at(Math.floor(p.x), Math.floor(p.y));
  }

  inBounds(p: Vec): boolean {
    return p.x >= 0.5 && p.y >= 0.5 && p.x <= WORLD_W - 1.5 && p.y <= WORLD_H - 1.5;
  }

  isWater(p: Vec): boolean {
    return this.atPos(p)?.terrain === 'water';
  }

  private generate(rng: Rng): void {
    const height = valueNoise(rng, WORLD_W, WORLD_H, 3);
    const moisture = valueNoise(rng, WORLD_W, WORLD_H, 4);

    const heights = new Float32Array(WORLD_W * WORLD_H);
    for (let y = 0; y < WORLD_H; y++) {
      for (let x = 0; x < WORLD_W; x++) {
        const i = this.idx(x, y);
        // Push the edges down a little so the map reads as an island basin.
        const edge = Math.min(x, y, WORLD_W - 1 - x, WORLD_H - 1 - y) / 8;
        heights[i] = clamp01(height[i] * 0.85 + Math.min(1, edge) * 0.3 - 0.08);
      }
    }

    // Take the coastline from quantiles rather than from fixed heights. Absolute
    // cutoffs produce the occasional map with almost no water, where everyone
    // spends their whole life walking to the one pond and starves on the way.
    const sorted = Float32Array.from(heights).sort();
    const at = (q: number) => sorted[Math.floor(q * (sorted.length - 1))];
    const seaLevel = at(0.16);
    const sandLevel = at(0.23);
    const rockLevel = at(0.9);

    for (let y = 0; y < WORLD_H; y++) {
      for (let x = 0; x < WORLD_W; x++) {
        const i = this.idx(x, y);
        const h = heights[i];
        const m = clamp01(moisture[i] * 0.7 + (1 - h) * 0.5);

        let terrain: Terrain;
        if (h < seaLevel) terrain = 'water';
        else if (h < sandLevel) terrain = 'sand';
        else if (h > rockLevel) terrain = 'rock';
        else if (m > 0.62) terrain = 'forest';
        else terrain = 'grass';

        this.tiles[i] = {
          terrain,
          height: h,
          moisture: m,
          food: terrain === 'grass' ? 0.45 + m * 0.4 : terrain === 'forest' ? 0.6 + m * 0.35 : 0,
          scorch: 0,
          timber: terrain === 'forest' ? 0.7 + m * 0.3 : 0,
          brack: 0,
        };
      }
    }

    this.cacheShores();
    this.placeSeeps(rng);
  }

  /**
   * A handful of mineral seeps, spread out so that reaching one is a journey.
   * These are the only places the Vesk can get their salts, which makes them the
   * most visited ground on the map and the likeliest to acquire a meaning.
   */
  private placeSeeps(rng: Rng): void {
    this.seeps = [];
    const wanted = 5;
    for (let attempt = 0; attempt < 800 && this.seeps.length < wanted; attempt++) {
      const x = rng.int(WORLD_W);
      const y = rng.int(WORLD_H);
      const tile = this.tiles[this.idx(x, y)];
      if (tile.terrain !== 'rock' && tile.terrain !== 'sand') continue;
      const p = { x: x + 0.5, y: y + 0.5 };
      if (this.seeps.some((s) => Math.hypot(s.x - p.x, s.y - p.y) < 9)) continue;
      tile.brack = 1;
      this.seeps.push(p);
    }
    // Some maps have little bare rock; put the rest wherever there is dry ground.
    for (let attempt = 0; attempt < 800 && this.seeps.length < wanted; attempt++) {
      const p = this.randomLand(rng);
      if (this.seeps.some((s) => Math.hypot(s.x - p.x, s.y - p.y) < 10)) continue;
      const tile = this.atPos(p);
      if (!tile) continue;
      tile.brack = 1;
      this.seeps.push(p);
    }
  }

  private cacheShores(): void {
    this.shores = [];
    for (let y = 1; y < WORLD_H - 1; y++) {
      for (let x = 1; x < WORLD_W - 1; x++) {
        const tile = this.tiles[this.idx(x, y)];
        if (tile.terrain === 'water') continue;
        const wet =
          this.at(x + 1, y)?.terrain === 'water' ||
          this.at(x - 1, y)?.terrain === 'water' ||
          this.at(x, y + 1)?.terrain === 'water' ||
          this.at(x, y - 1)?.terrain === 'water';
        if (wet) this.shores.push({ x: x + 0.5, y: y + 0.5 });
      }
    }
  }

  /** Somewhere an agent can stand. */
  randomLand(rng: Rng): Vec {
    for (let attempt = 0; attempt < 500; attempt++) {
      const x = rng.int(WORLD_W);
      const y = rng.int(WORLD_H);
      const tile = this.tiles[this.idx(x, y)];
      if (tile.terrain !== 'water') return { x: x + 0.5, y: y + 0.5 };
    }
    return { x: WORLD_W / 2, y: WORLD_H / 2 };
  }

  /** A sheltered, fertile spot to seed the village around. */
  findSettlement(rng: Rng): Vec {
    let best: Vec | null = null;
    let bestScore = -Infinity;
    for (let attempt = 0; attempt < 400; attempt++) {
      const p = this.randomLand(rng);
      const tile = this.atPos(p);
      if (!tile) continue;
      const nearWater = this.shores.length
        ? -Math.min(...this.shores.map((s) => Math.abs(s.x - p.x) + Math.abs(s.y - p.y)))
        : 0;
      const score = tile.food * 6 + nearWater * 0.5 - Math.abs(tile.height - 0.5) * 4;
      if (score > bestScore) {
        bestScore = score;
        best = p;
      }
    }
    return best ?? { x: WORLD_W / 2, y: WORLD_H / 2 };
  }

  /** Regrowth, drying and burn recovery. Called once per tick. */
  update(weather: WeatherState, temp: number, rng: Rng): void {
    // A sparse sweep: a twentieth of the map per tick is plenty and keeps the
    // per-tick cost flat regardless of world size.
    const sweep = Math.floor(this.tiles.length / 20);
    const start = rng.int(this.tiles.length);
    for (let n = 0; n < sweep; n++) {
      const tile = this.tiles[(start + n) % this.tiles.length];
      if (tile.terrain === 'water') continue;

      // Watered by whatever is in the sky directly overhead.
      const x = ((start + n) % this.tiles.length) % WORLD_W;
      const y = Math.floor((((start + n) % this.tiles.length)) / WORLD_W);
      const rain = rainAt(weather, { x: x + 0.5, y: y + 0.5 });
      // Rain adds water; the sun takes back a share of what is there. Making
      // evaporation proportional gives the ground a stable damp level instead of
      // a slow one-way slide into desert over a long run.
      const dry = 0.008 + Math.max(0, temp) * 0.012;
      tile.moisture = clamp01(tile.moisture + rain * 0.05 - tile.moisture * dry);
      tile.scorch = Math.max(0, tile.scorch - 0.004);

      if (tile.terrain === 'grass' || tile.terrain === 'forest') {
        const cap = clamp01(tile.moisture * 1.2 - tile.scorch);
        const rate = 0.032 * tile.moisture * (1 - Math.abs(temp) * 0.4);
        tile.food = clamp01(tile.food + (cap - tile.food) * Math.max(0, rate));
      }
    }
  }

  /** Apply a circular effect to food/moisture/scorch. Used by weather events. */
  splash(centre: Vec, radius: number, fn: (tile: Tile, falloff: number) => void): void {
    const x0 = Math.max(0, Math.floor(centre.x - radius));
    const x1 = Math.min(WORLD_W - 1, Math.ceil(centre.x + radius));
    const y0 = Math.max(0, Math.floor(centre.y - radius));
    const y1 = Math.min(WORLD_H - 1, Math.ceil(centre.y + radius));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - centre.x;
        const dy = y + 0.5 - centre.y;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d > radius) continue;
        fn(this.tiles[this.idx(x, y)], 1 - d / radius);
      }
    }
  }

  /** Best food within `radius` of `from`, or null. */
  findFood(from: Vec, radius: number): Vec | null {
    let best: Vec | null = null;
    let bestScore = 0.08;
    const x0 = Math.max(0, Math.floor(from.x - radius));
    const x1 = Math.min(WORLD_W - 1, Math.ceil(from.x + radius));
    const y0 = Math.max(0, Math.floor(from.y - radius));
    const y1 = Math.min(WORLD_H - 1, Math.ceil(from.y + radius));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const tile = this.tiles[this.idx(x, y)];
        if (tile.food <= 0) continue;
        const dx = x + 0.5 - from.x;
        const dy = y + 0.5 - from.y;
        const d = Math.sqrt(dx * dx + dy * dy) + 1;
        const score = tile.food / d;
        if (score > bestScore) {
          bestScore = score;
          best = { x: x + 0.5, y: y + 0.5 };
        }
      }
    }
    return best;
  }

  /** A scattering of other places to drink, for somebody avoiding one. */
  someShores(rng: Rng, count: number): Vec[] {
    if (!this.shores.length) return [];
    const out: Vec[] = [];
    for (let i = 0; i < count; i++) out.push(this.shores[rng.int(this.shores.length)]);
    return out;
  }

  nearestShore(from: Vec): Vec | null {
    let best: Vec | null = null;
    let bestD = Infinity;
    for (const s of this.shores) {
      const d = (s.x - from.x) ** 2 + (s.y - from.y) ** 2;
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    return best;
  }
}

/** Sum of bilinearly interpolated random grids. Enough shape for a small map. */
function valueNoise(rng: Rng, w: number, h: number, octaves: number): Float32Array {
  const out = new Float32Array(w * h);
  let amplitude = 1;
  let total = 0;

  for (let o = 0; o < octaves; o++) {
    const cell = Math.max(2, Math.round(16 / (o + 1)));
    const gw = Math.ceil(w / cell) + 2;
    const gh = Math.ceil(h / cell) + 2;
    const grid = new Float32Array(gw * gh);
    for (let i = 0; i < grid.length; i++) grid[i] = rng.next();

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const gx = x / cell;
        const gy = y / cell;
        const x0 = Math.floor(gx);
        const y0 = Math.floor(gy);
        const tx = smooth(gx - x0);
        const ty = smooth(gy - y0);
        const a = grid[y0 * gw + x0];
        const b = grid[y0 * gw + x0 + 1];
        const c = grid[(y0 + 1) * gw + x0];
        const d = grid[(y0 + 1) * gw + x0 + 1];
        out[y * w + x] += lerp(lerp(a, b, tx), lerp(c, d, tx), ty) * amplitude;
      }
    }
    total += amplitude;
    amplitude *= 0.5;
  }

  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

const smooth = (t: number) => t * t * (3 - 2 * t);
