import { dist } from './rng';
import { siteRadius } from './structures';
import { rainAt } from './weather';
import type { Agent, FacetId, Vec } from './types';
import type { Simulation } from './sim';

/** Ticks in a day. Two hundred is long enough to have a shape and short enough to see. */
export const DAY = 200;

export const REGION_COLS = 3;
export const REGION_ROWS = 3;
export const REGION_COUNT = REGION_COLS * REGION_ROWS;

/** Which ninth of the map a position falls in. */
export function regionAt(sim: Simulation, pos: Vec): number {
  const col = Math.min(REGION_COLS - 1, Math.floor((pos.x / sim.world.width) * REGION_COLS));
  const row = Math.min(REGION_ROWS - 1, Math.floor((pos.y / sim.world.height) * REGION_ROWS));
  return row * REGION_COLS + col;
}

export function regionCentre(sim: Simulation, region: number): Vec {
  const col = region % REGION_COLS;
  const row = Math.floor(region / REGION_COLS);
  return {
    x: ((col + 0.5) / REGION_COLS) * sim.world.width,
    y: ((row + 0.5) / REGION_ROWS) * sim.world.height,
  };
}

const NS = ['north', '', 'south'];
const EW = ['west', '', 'east'];

/**
 * Regions are named from their compass position and whatever terrain dominates
 * them, so "the north woods" means something on the map you are looking at.
 */
export function regionName(sim: Simulation, region: number): string {
  const cached = sim.regionNames[region];
  if (cached) return cached;

  const col = region % REGION_COLS;
  const row = Math.floor(region / REGION_COLS);
  const counts = new Map<string, number>();
  const x0 = Math.floor((col / REGION_COLS) * sim.world.width);
  const x1 = Math.floor(((col + 1) / REGION_COLS) * sim.world.width);
  const y0 = Math.floor((row / REGION_ROWS) * sim.world.height);
  const y1 = Math.floor(((row + 1) / REGION_ROWS) * sim.world.height);

  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const tile = sim.world.at(x, y);
      if (!tile) continue;
      counts.set(tile.terrain, (counts.get(tile.terrain) ?? 0) + 1);
    }
  }

  const dominant = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'grass';
  const feature =
    dominant === 'forest' ? 'woods'
    : dominant === 'rock' ? 'rocks'
    : dominant === 'water' ? 'shallows'
    : dominant === 'sand' ? 'sands'
    : 'fields';

  const dir = [NS[row], EW[col]].filter(Boolean).join('-');
  const name = dir ? `the ${dir} ${feature}` : `the middle ${feature}`;
  sim.regionNames[region] = name;
  return name;
}

/**
 * How far through the day it is, 0 at midnight. The offset starts a new world in
 * the morning rather than in the small hours, so the first thing you see is a
 * village at work.
 */
export function timeOfDay(tick: number): number {
  return ((tick + DAY * 0.32) % DAY) / DAY;
}

export function isNight(tick: number): boolean {
  const t = timeOfDay(tick);
  return t < 0.22 || t > 0.82;
}

/** 0 in the dead of night, 1 at midday. Drives both behaviour and lighting. */
export function daylight(tick: number): number {
  const t = timeOfDay(tick);
  return Math.max(0, Math.min(1, (Math.sin((t - 0.25) * Math.PI * 2) + 1) / 2) ** 0.7);
}

/**
 * Everything true about a person's circumstances right now.
 *
 * This is the raw material the attribution model reads. It is deliberately
 * generous - the more circumstances are recorded, the more ways an event can be
 * misunderstood, which is the entire point.
 */
export function facetsFor(sim: Simulation, agent: Agent): FacetId[] {
  const out: FacetId[] = [];
  const tile = sim.world.atPos(agent.pos);

  // Company
  let near = 0;
  for (const other of sim.agents) {
    if (!other.alive || other.id === agent.id) continue;
    if (dist(other.pos, agent.pos) < 4) near += 1;
    if (near >= 2) break;
  }
  out.push(near >= 2 ? 'in_group' : near === 0 ? 'alone' : 'in_group');

  // Time
  const t = timeOfDay(sim.tick);
  if (isNight(sim.tick)) out.push('at_night');
  else if (t < 0.32) out.push('at_dawn');

  // Weather
  if (rainAt(sim.weather, agent.pos) > 0.3) out.push('in_rain');
  if (sim.weather.temp < -0.3) out.push('in_cold');
  if (sim.weather.temp > 0.45) out.push('in_heat');

  // Ground
  if (tile?.terrain === 'forest') out.push('in_woods');
  if (tile && tile.height > 0.72) out.push('high_up');
  const shore = sim.world.nearestShore(agent.pos);
  if (shore && dist(shore, agent.pos) < 3) out.push('near_water');

  // What has been built
  for (const structure of sim.structures) {
    const d = dist(structure.pos, agent.pos);
    if (structure.kind === 'house' || structure.kind === 'fire') {
      if (d < 5) {
        out.push('near_home');
        break;
      }
    }
  }
  for (const structure of sim.structures) {
    const d = dist(structure.pos, agent.pos);
    if (structure.kind === 'field' && d < 4) {
      out.push('near_crops');
      break;
    }
  }
  for (const structure of sim.structures) {
    const d = dist(structure.pos, agent.pos);
    if (structure.kind === 'cairn' && d < 4) {
      out.push('near_holy');
      break;
    }
    if (structure.kind === 'forbidden' && d < siteRadius(structure) + 4) {
      out.push('near_closed');
      break;
    }
  }

  // The body
  if (agent.needs.food < 0.35) out.push('hungry');

  return out;
}
