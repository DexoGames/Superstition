import { clamp, clamp01, dist, lerp, nextId, type Rng } from './rng';
import { TICKS_PER_YEAR, days, perDay } from './time';
import type { EventKind, Vec, WeatherCell, WeatherState } from './types';
import type { World } from './world';

/** Ticks in a full year. Seasons drive the baseline the weather wanders around. */
export const YEAR = TICKS_PER_YEAR;

export function initialWeather(): WeatherState {
  return {
    temp: 0.1,
    rain: 0.2,
    wind: 0.2,
    cloud: 0.3,
    season: 0,
    windDir: 0.6,
    cells: [],
    forced: { moisture: 0, temp: 0, ticks: 0 },
  };
}

export function seasonName(season: number): string {
  if (season < 0.25) return 'Spring';
  if (season < 0.5) return 'Summer';
  if (season < 0.75) return 'Autumn';
  return 'Winter';
}

/**
 * Weather as a handful of things moving across the map, rather than one number
 * for the whole world.
 *
 * Cells blow in off the edge on the prevailing wind, swell, and thin out, and
 * they drag their rain and their shadow along with them. It matters because it
 * makes the sky *local*: it can be raining on the fields and dry at the seep, and
 * the Vesk notice things like that.
 */
export function stepWeather(w: WeatherState, world: World, rng: Rng): void {
  w.season = (w.season + 1 / YEAR) % 1;

  if (w.forced.ticks > 0) w.forced.ticks -= 1;
  else w.forced = { moisture: 0, temp: 0, ticks: 0 };

  const seasonalTemp = Math.sin(w.season * Math.PI * 2 - Math.PI / 2) * 0.55;
  const seasonalWet = 0.32 + Math.sin(w.season * Math.PI * 2 + 0.8) * 0.18;

  const targetTemp = clamp(seasonalTemp + w.forced.temp * 0.55, -1, 1);
  w.temp = clamp(lerp(w.temp, targetTemp, perDay(1)) + rng.gauss() * perDay(1), -1, 1);

  // The prevailing wind turns slowly, and everything in the sky follows it.
  w.windDir += rng.gauss() * perDay(4);
  w.wind = clamp01(lerp(w.wind, 0.25 + Math.abs(rng.gauss()) * 0.5, perDay(1.2)));

  const wetness = clamp01(seasonalWet + w.forced.moisture * 0.4);
  if (rng.chance(perDay(2.8 + wetness * 5.2)) && w.cells.length < 7) {
    w.cells.push(spawnCell(w, world, rng, wetness));
  }

  const speed = perDay(2.4 + w.wind * 9);
  for (const cell of w.cells) {
    cell.age += 1;
    cell.pos.x += Math.cos(w.windDir) * speed * cell.drift;
    cell.pos.y += Math.sin(w.windDir) * speed * cell.drift;
    // Swell, hold, thin out.
    cell.strength = Math.sin(Math.min(1, cell.age / cell.life) * Math.PI) ** 0.6;
  }

  w.cells = w.cells.filter(
    (cell) =>
      cell.age < cell.life &&
      cell.pos.x > -cell.radius - 6 &&
      cell.pos.x < world.width + cell.radius + 6 &&
      cell.pos.y > -cell.radius - 6 &&
      cell.pos.y < world.height + cell.radius + 6,
  );

  // The old scalar readings survive as the view from the middle of the map, so
  // everything that only wants to know "is it raining" still works.
  const centre = { x: world.width / 2, y: world.height / 2 };
  w.cloud = clamp01(cloudAt(w, centre) * 0.85 + wetness * 0.25);
  w.rain = clamp01(rainAt(w, centre));
}

function spawnCell(w: WeatherState, world: World, rng: Rng, wetness: number): WeatherCell {
  // Weather enters from the side the wind is coming from, which is the opposite
  // side to the one it is blowing towards. Getting this backwards spawns every
  // cell downwind, where it promptly blows off the map and it never rains.
  const blow = { x: Math.cos(w.windDir), y: Math.sin(w.windDir) };
  const along = rng.next();
  const inset = 8;
  const pos: Vec =
    Math.abs(blow.x) > Math.abs(blow.y)
      ? { x: blow.x > 0 ? -inset : world.width + inset, y: along * world.height }
      : { x: along * world.width, y: blow.y > 0 ? -inset : world.height + inset };

  const heavy = rng.chance(0.25 + wetness * 0.4);
  return {
    id: nextId('wc'),
    pos,
    radius: rng.range(6, 16),
    strength: 0,
    wet: heavy ? rng.range(0.55, 1) : rng.range(0.05, 0.4),
    drift: rng.range(0.7, 1.4),
    age: 0,
    life: rng.range(days(4.5), days(13)),
  };
}

/** How much cloud is over this spot, 0..1. */
export function cloudAt(w: WeatherState, pos: Vec): number {
  let total = 0;
  for (const cell of w.cells) {
    const d = dist(cell.pos, pos);
    if (d > cell.radius) continue;
    total += (1 - d / cell.radius) * cell.strength;
  }
  return clamp01(total);
}

/** How hard it is raining on this spot, 0..1. */
export function rainAt(w: WeatherState, pos: Vec): number {
  let total = 0;
  for (const cell of w.cells) {
    if (cell.wet < 0.45) continue;
    const d = dist(cell.pos, pos);
    const reach = cell.radius * 0.85;
    if (d > reach) continue;
    total += (1 - d / reach) * cell.strength * cell.wet;
  }
  return clamp01(total);
}

/**
 * Weather rolls its own events, and rolls them where the weather actually is. A
 * storm breaks under a cloud, not in clear sky on the far side of the island.
 */
export function rollNaturalEvent(
  w: WeatherState,
  world: World,
  rng: Rng,
  rate: number,
): { kind: EventKind; pos: Vec; radius: number; magnitude: number } | null {
  if (!rng.chance(rate)) return null;

  const cell = w.cells.length ? rng.weighted(w.cells, (c) => c.strength * c.radius) : null;
  const underCloud = Boolean(cell) && rng.chance(0.75);
  const pos =
    underCloud && cell
      ? {
          x: clamp(cell.pos.x + rng.gauss() * cell.radius * 0.7, 1, world.width - 2),
          y: clamp(cell.pos.y + rng.gauss() * cell.radius * 0.7, 1, world.height - 2),
        }
      : world.randomLand(rng);

  const wet = underCloud && cell ? cell.wet * cell.strength : 0;
  const cover = cloudAt(w, pos);

  const candidates: { kind: EventKind; weight: number }[] = [
    { kind: 'rain', weight: wet * 5.5 },
    { kind: 'storm', weight: wet * w.wind * 2.4 },
    { kind: 'lightning', weight: wet * w.wind * 1.2 },
    { kind: 'sunbeam', weight: (1 - cover) * 2.6 },
    { kind: 'drought', weight: Math.max(0, w.temp) * (1 - cover) * 1.6 },
    { kind: 'fog', weight: (1 - w.wind) * cover * 1.2 },
    { kind: 'hail', weight: wet * Math.max(0, -w.temp + 0.2) * 1.2 },
    { kind: 'rainbow', weight: wet * (1 - cover) * 3 + 0.08 },
    { kind: 'frost', weight: Math.max(0, -w.temp) * 1.5 },
    { kind: 'heat', weight: Math.max(0, w.temp) * (1 - cover) * 1.2 },
    { kind: 'wind', weight: w.wind * 1.4 },
    { kind: 'quake', weight: 0.05 },
    { kind: 'bounty', weight: 0.4 },
    { kind: 'blight', weight: 0.1 },
  ];

  const chosen = rng.weighted(candidates, (c) => c.weight);
  if (!chosen) return null;

  return {
    kind: chosen.kind,
    pos,
    radius: rng.range(4, 11),
    magnitude: clamp01(rng.range(0.35, 0.95)),
  };
}
