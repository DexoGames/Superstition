import { clamp, clamp01, lerp, type Rng } from './rng';
import type { EventKind, Vec, WeatherState } from './types';
import type { World } from './world';

/** Ticks in a full year. Seasons drive the baseline the random walk wanders around. */
export const YEAR = 2400;

export function initialWeather(): WeatherState {
  return {
    temp: 0.1,
    rain: 0.2,
    wind: 0.2,
    cloud: 0.3,
    season: 0,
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
 * A slow random walk pulled toward a seasonal baseline. The point is that the
 * weather is genuinely arbitrary - if you never touch a single control, the
 * villagers will still build a theology out of this noise.
 */
export function stepWeather(w: WeatherState, rng: Rng): void {
  w.season = (w.season + 1 / YEAR) % 1;

  if (w.forced.ticks > 0) w.forced.ticks -= 1;
  else w.forced = { moisture: 0, temp: 0, ticks: 0 };

  const seasonalTemp = Math.sin(w.season * Math.PI * 2 - Math.PI / 2) * 0.55;
  const seasonalRain = 0.32 + Math.sin(w.season * Math.PI * 2 + 0.8) * 0.18;

  // A forced spell shifts the target the walk relaxes toward. It must never be
  // added to the current value, or a drought would keep deepening its own cause.
  const targetTemp = clamp(seasonalTemp + w.forced.temp * 0.55, -1, 1);
  const targetCloud = clamp01(seasonalRain + w.forced.moisture * 0.3 + rng.gauss() * 0.28);

  w.temp = clamp(lerp(w.temp, targetTemp, 0.005) + rng.gauss() * 0.005, -1, 1);
  w.cloud = clamp01(lerp(w.cloud, targetCloud, 0.012));
  w.rain = clamp01(lerp(w.rain, Math.max(0, w.cloud - 0.42) * 1.8, 0.02));
  w.wind = clamp01(lerp(w.wind, rng.next() * 0.6 + w.cloud * 0.3, 0.008));
}

/**
 * Weather rolls its own events. `rate` scales how chatty the sky is; the natural
 * stream is deliberately generous, because an untouched world should still
 * produce enough salient moments to seed religion.
 */
export function rollNaturalEvent(
  w: WeatherState,
  world: World,
  rng: Rng,
  rate: number,
): { kind: EventKind; pos: Vec; radius: number; magnitude: number } | null {
  if (!rng.chance(rate)) return null;

  const candidates: { kind: EventKind; weight: number }[] = [
    { kind: 'rain', weight: w.cloud * 4.5 },
    { kind: 'storm', weight: w.cloud * w.wind * 1.7 },
    { kind: 'lightning', weight: w.cloud * w.wind * 0.8 },
    { kind: 'sunbeam', weight: (1 - w.cloud) * 2.6 },
    { kind: 'drought', weight: Math.max(0, w.temp) * (1 - w.cloud) * 1.6 },
    { kind: 'fog', weight: (1 - w.wind) * w.cloud * 1.2 },
    { kind: 'hail', weight: w.cloud * Math.max(0, -w.temp + 0.2) * 1.0 },
    { kind: 'rainbow', weight: w.rain * (1 - w.cloud) * 3.0 + 0.08 },
    { kind: 'frost', weight: Math.max(0, -w.temp) * 1.5 },
    { kind: 'heat', weight: Math.max(0, w.temp) * 1.2 },
    { kind: 'wind', weight: w.wind * 1.4 },
    { kind: 'quake', weight: 0.05 },
    { kind: 'bounty', weight: 0.4 },
    { kind: 'blight', weight: 0.1 },
  ];

  const chosen = rng.weighted(candidates, (c) => c.weight);
  if (!chosen) return null;

  return {
    kind: chosen.kind,
    pos: world.randomLand(rng),
    radius: rng.range(4, 11),
    magnitude: clamp01(rng.range(0.35, 0.95)),
  };
}
