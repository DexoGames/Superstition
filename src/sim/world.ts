import { clamp01, lerp, type Rng } from './rng';
import { perDay } from './time';
import { rainAt } from './weather';
import type { Terrain, Tile, Vec, WeatherState } from './types';

/** One tile in twenty is touched per tick, so a tile's turn comes round every SWEEP ticks. */
const SWEEP = 20;
/**
 * A per-day rate, as the amount to apply on one visit of the sparse sweep.
 *
 * The subtlety that costs an afternoon: these rates are charged per *visit*, and
 * a tile is visited once every SWEEP ticks, not every tick. Converting them as
 * though they were per-tick makes them twenty times too strong - the ground
 * dried out in hours, the food cap went to nothing, and every village starved in
 * the middle of a green island.
 */
const visit = (perDayRate: number) => perDay(perDayRate) * SWEEP;

/**
 * The island, in tiles.
 *
 * Four times the area it was. Not for spectacle: at 48x30 a Vesk crossed a third
 * of the world between meals, every seep was a short walk, and there was nowhere
 * that was meaningfully *elsewhere* - so a village drifting away from ground it
 * had come to fear had nowhere to drift to. At this size the far woods are far.
 */
export const WORLD_W = 96;
export const WORLD_H = 60;

export class World {
  readonly width = WORLD_W;
  readonly height = WORLD_H;
  tiles: Tile[];
  /** Cached list of shore tiles, so agents can find drinking spots cheaply. */
  shores: Vec[] = [];
  /** The mineral seeps. Few, scattered, and necessary. */
  seeps: Vec[] = [];
  /** Water tiles close enough to land to hold fish. */
  shallow: Uint8Array = new Uint8Array(0);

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
    // Octave counts scale with the map, so a bigger island gets more coastline
    // and more local variation rather than the same shape stretched out.
    const height = valueNoise(rng, WORLD_W, WORLD_H, 5);
    const moisture = valueNoise(rng, WORLD_W, WORLD_H, 7);

    const heights = new Float32Array(WORLD_W * WORLD_H);
    for (let y = 0; y < WORLD_H; y++) {
      for (let x = 0; x < WORLD_W; x++) {
        const i = this.idx(x, y);
        // Push the edges down a little so the map reads as an island basin.
        const edge = Math.min(x, y, WORLD_W - 1 - x, WORLD_H - 1 - y) / 16;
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
          game: gameCap(terrain, 0) * (0.75 + speckle(x, y) * 0.25),
          fish: 0,
        };
      }
    }

    this.cacheShores();
    this.stockShallows();
    this.placeSeeps(rng);
  }

  /**
   * Fish live in the shallows - water within a couple of tiles of land - and
   * nowhere else, so fishing is something done from a shore and the good
   * stretches of shore are places.
   */
  private stockShallows(): void {
    this.shallow = new Uint8Array(WORLD_W * WORLD_H);
    for (let y = 0; y < WORLD_H; y++) {
      for (let x = 0; x < WORLD_W; x++) {
        const tile = this.tiles[this.idx(x, y)];
        if (tile.terrain !== 'water') continue;
        let land = false;
        for (let dy = -2; dy <= 2 && !land; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const t = this.at(x + dx, y + dy);
            if (t && t.terrain !== 'water') {
              land = true;
              break;
            }
          }
        }
        if (!land) continue;
        this.shallow[this.idx(x, y)] = 1;
        tile.fish = FISH_CAP * (0.6 + speckle(y, x) * 0.4);
      }
    }
  }

  /**
   * A handful of mineral seeps, spread out so that reaching one is a journey.
   * These are the only places the Vesk can get their salts, which makes them the
   * most visited ground on the map and the likeliest to acquire a meaning.
   */
  private placeSeeps(rng: Rng): void {
    this.seeps = [];
    const wanted = 8;
    for (let attempt = 0; attempt < 800 && this.seeps.length < wanted; attempt++) {
      const x = rng.int(WORLD_W);
      const y = rng.int(WORLD_H);
      const tile = this.tiles[this.idx(x, y)];
      if (tile.terrain !== 'rock' && tile.terrain !== 'sand') continue;
      const p = { x: x + 0.5, y: y + 0.5 };
      if (this.seeps.some((s) => Math.hypot(s.x - p.x, s.y - p.y) < 16)) continue;
      tile.brack = 1;
      this.seeps.push(p);
    }
    // Some maps have little bare rock; put the rest wherever there is dry ground.
    for (let attempt = 0; attempt < 800 && this.seeps.length < wanted; attempt++) {
      const p = this.randomLand(rng);
      if (this.seeps.some((s) => Math.hypot(s.x - p.x, s.y - p.y) < 17)) continue;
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

  /**
   * Somewhere a village could actually live.
   *
   * Three things, in order of how fatal getting them wrong is: water within a
   * short walk, open ground to sow, trees within reach. Water is a *gate* rather
   * than a term in the sum, because a scoring function that trades it off will
   * happily put a village forty tiles from a river to get more grass, and that
   * village dies of thirst in a fortnight standing in an excellent field.
   *
   * The gates relax in steps rather than falling through to anywhere at all. An
   * earlier version dropped to "the first random land tile" when nothing passed,
   * which on a wooded island meant the village was founded on a whim and died.
   */
  findSettlement(_rng: Rng): Vec {
    const STANDARDS = [
      { water: 4, grass: 20, wood: 8 },
      { water: 6, grass: 16, wood: 6 },
      { water: 8, grass: 14, wood: 4 },
      { water: 11, grass: 8, wood: 2 },
      { water: 16, grass: 4, wood: 0 },
      { water: Infinity, grass: 0, wood: 0 },
    ];

    for (const need of STANDARDS) {
      let best: Vec | null = null;
      let bestScore = -Infinity;

      // A deterministic stride over the whole island rather than random darts:
      // it cannot miss a good site by luck, and it draws no randomness, so
      // rejecting candidates does not shift every later roll in the run.
      for (let y = 2; y < WORLD_H - 2; y += 2) {
        for (let x = 2; x < WORLD_W - 2; x += 2) {
          const tile = this.at(x, y);
          if (!tile || tile.terrain === 'water' || tile.terrain === 'rock') continue;
          const p = { x: x + 0.5, y: y + 0.5 };

          const shore = this.nearestShore(p);
          const toWater = shore ? Math.hypot(shore.x - p.x, shore.y - p.y) : Infinity;
          if (toWater > need.water) continue;

          let grass = 0;
          let wood = 0;
          for (let dy = -10; dy <= 10; dy += 2) {
            for (let dx = -10; dx <= 10; dx += 2) {
              const t = this.at(x + dx, y + dy);
              if (!t) continue;
              if (t.terrain === 'grass') grass += 1;
              else if (t.terrain === 'forest') wood += 1;
            }
          }
          if (grass < need.grass || wood < need.wood) continue;

          const score =
            Math.min(grass, 70) * 0.5 +
            Math.min(wood, 20) * 0.7 +
            tile.food * 5 -
            toWater * 1.5 -
            Math.abs(tile.height - 0.5) * 4;
          if (score > bestScore) {
            bestScore = score;
            best = p;
          }
        }
      }
      if (best) return best;
    }
    return { x: WORLD_W / 2, y: WORLD_H / 2 };
  }

  /** Regrowth, drying and burn recovery. Called once per tick. */
  update(weather: WeatherState, temp: number, rng: Rng): void {
    // A sparse sweep: a twentieth of the map per tick is plenty and keeps the
    // per-tick cost flat regardless of world size. Every tile is therefore
    // touched once every SWEEP ticks, which is what the rates below are charged
    // against - they are per *visit*, not per tick, and getting that wrong makes
    // the ground dry out at a rate that has nothing to do with the weather.
    const sweep = Math.floor(this.tiles.length / SWEEP);
    const start = rng.int(this.tiles.length);
    for (let n = 0; n < sweep; n++) {
      const i = (start + n) % this.tiles.length;
      const tile = this.tiles[i];
      if (tile.terrain === 'water') {
        // Fish come back to fished-out shallows over a few days.
        if (this.shallow[i]) tile.fish = clamp01(tile.fish + (FISH_CAP - tile.fish) * visit(FISH_REGROW));
        continue;
      }

      // Watered by whatever is in the sky directly overhead.
      const x = ((start + n) % this.tiles.length) % WORLD_W;
      const y = Math.floor((((start + n) % this.tiles.length)) / WORLD_W);
      const rain = rainAt(weather, { x: x + 0.5, y: y + 0.5 });
      // Rain adds water; the sun takes back a share of what is there. Making
      // evaporation proportional gives the ground a stable damp level instead of
      // a slow one-way slide into desert over a long run.
      const dry = visit(0.08 + Math.max(0, temp) * 0.12);
      tile.moisture = clamp01(tile.moisture + rain * visit(0.5) - tile.moisture * dry);
      tile.scorch = Math.max(0, tile.scorch - visit(0.04));

      if (tile.terrain === 'grass' || tile.terrain === 'forest') {
        const cap = clamp01(tile.moisture * 1.2 - tile.scorch);
        const rate = visit(0.45) * tile.moisture * (1 - Math.abs(temp) * 0.4);
        tile.food = clamp01(tile.food + (cap - tile.food) * Math.max(0, rate));
        // Game drifts back into ground that has been hunted out, but slowly: the
        // ground hunted this morning is still thin this afternoon.
        const gcap = gameCap(tile.terrain, tile.scorch);
        tile.game = clamp01(tile.game + (gcap - tile.game) * visit(GAME_REGROW));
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

/**
 * A fixed per-tile scatter in 0..1. Hashed from the coordinates rather than
 * drawn from the rng, so stocking the island with game and fish does not shift
 * a single later roll - the same seed still makes the same island.
 */
function speckle(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/** How much game a stretch of ground carries when nobody has hunted it. */
export function gameCap(terrain: Terrain, scorch: number): number {
  const base = terrain === 'forest' ? 0.9 : terrain === 'grass' ? 0.6 : terrain === 'sand' ? 0.12 : 0;
  return Math.max(0, base * (1 - scorch));
}

/** What a stretch of shallows holds when nobody has fished it. */
export const FISH_CAP = 0.85;
/**
 * Regrowth per day, as a fraction of what is missing. About three days to come
 * most of the way back - long enough that hunting the same ground twice in a
 * day finds it thinner, short enough that a hunting ground stays a hunting
 * ground.
 */
const GAME_REGROW = 0.35;
const FISH_REGROW = 0.45;
