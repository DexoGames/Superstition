import { clamp01, dist, nextId } from './rng';
import { rainAt } from './weather';
import type { Agent, Structure, Vec } from './types';
import type { Simulation } from './sim';

/**
 * A crude but working village.
 *
 * Wood comes out of the forest, becomes houses and fires. Grass becomes fields,
 * fields become grain, grain becomes dinner. None of it is deep - the point is
 * that it puts people in specific places doing specific things at specific times,
 * which is the raw material every superstition in this simulation is made of.
 */

export const HOUSE_WOOD = 6;
export const FIRE_WOOD = 3;
export const CARRY_MAX = 3;
/** How ripe a field has to be before it is worth taking in. */
export const RIPE = 1;

export function makeStructure(
  sim: Simulation,
  kind: Structure['kind'],
  pos: Vec,
  stock = 0,
): Structure {
  const structure: Structure = {
    id: nextId('st'),
    kind,
    pos: { ...pos },
    size: kind === 'field' ? 1 : 0.4,
    religionId: null,
    lineage: null,
    outcome: null,
    builtTick: sim.tick,
    lastTended: sim.tick,
    name: null,
    stock,
    origin: null,
  };
  sim.structures.push(structure);
  return structure;
}

export const houses = (sim: Simulation) => sim.structures.filter((s) => s.kind === 'house');
export const fields = (sim: Simulation) => sim.structures.filter((s) => s.kind === 'field');
export const fires = (sim: Simulation) => sim.structures.filter((s) => s.kind === 'fire');

export function isFinished(structure: Structure): boolean {
  if (structure.kind === 'house') return structure.stock >= HOUSE_WOOD;
  return true;
}

/**
 * Somewhere to put a new building.
 *
 * Sited near somebody who is actually standing there, rather than conjured at
 * the centre of the map - buildings should appear where people are, because
 * somebody has to have decided to start one.
 */
export function sitePlot(sim: Simulation, kind: 'house' | 'field' | 'fire'): Vec | null {
  const idle = sim.living.filter((a) => a.needs.food > 0.35 && a.needs.warmth > 0.3);
  if (!idle.length) return null;
  const founder = sim.rng.pick(idle);
  // Near the village, but anchored on a person, so nothing is built in an empty
  // corner of the map while everyone is somewhere else.
  const centre = {
    x: (sim.village.x + founder.pos.x * 2) / 3,
    y: (sim.village.y + founder.pos.y * 2) / 3,
  };
  // The village spreads as it fills up. Without this it runs out of room, stops
  // building houses, and then freezes to death in a winter with wood to spare.
  const built = sim.structures.filter((s) => s.kind !== 'forbidden').length;
  const spread = (kind === 'field' ? 11 : 7) + built * 0.45;

  for (let attempt = 0; attempt < 90; attempt++) {
    const angle = sim.rng.next() * Math.PI * 2;
    const r = sim.rng.range(2, spread);
    const p = { x: centre.x + Math.cos(angle) * r, y: centre.y + Math.sin(angle) * r };
    if (!sim.world.inBounds(p) || sim.world.isWater(p)) continue;

    const tile = sim.world.atPos(p);
    if (!tile) continue;
    if (kind === 'field' && tile.terrain !== 'grass') continue;
    if (kind !== 'field' && tile.terrain === 'forest') continue;

    const crowded = sim.structures.some(
      (s) => dist(s.pos, p) < (s.kind === 'field' || kind === 'field' ? 1.8 : 3),
    );
    if (crowded) continue;
    return p;
  }
  return null;
}

/** The nearest tree worth walking to. */
export function findTimber(sim: Simulation, from: Vec): Vec | null {
  let best: Vec | null = null;
  let bestScore = 0;
  for (let y = 0; y < sim.world.height; y++) {
    for (let x = 0; x < sim.world.width; x++) {
      const tile = sim.world.at(x, y);
      if (!tile || tile.terrain !== 'forest' || tile.timber < 0.2) continue;
      const p = { x: x + 0.5, y: y + 0.5 };
      const score = tile.timber / (1 + dist(p, from));
      if (score > bestScore) {
        bestScore = score;
        best = p;
      }
    }
  }
  return best;
}

export function nearest(list: Structure[], from: Vec): Structure | null {
  let best: Structure | null = null;
  let bestD = Infinity;
  for (const s of list) {
    const d = dist(s.pos, from);
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return best;
}

/**
 * The village's own upkeep, ticked centrally: crops grow, fires burn down,
 * timber grows back. Everything an individual does about it is in agent.ts.
 */
export function updateEconomy(sim: Simulation): void {
  const season = 1 - Math.abs(sim.weather.temp) * 0.4;

  for (const structure of sim.structures) {
    if (structure.kind === 'field') {
      // A crop grows on the water that falls on *it*, not on an average taken
      // over the whole island.
      const tile = sim.world.atPos(structure.pos);
      const local = rainAt(sim.weather, structure.pos);
      const growth =
        0.0022 * season * (0.35 + local * 1.5 + (tile ? tile.moisture : 0.3) * 0.9);
      structure.stock = clamp01(structure.stock + Math.max(0, growth));
      structure.size = 0.5 + structure.stock * 0.5;
    } else if (structure.kind === 'fire') {
      structure.stock = Math.max(0, structure.stock - 0.0025);
      structure.size = 0.3 + Math.min(1, structure.stock / FIRE_WOOD) * 0.7;
    } else if (structure.kind === 'house' && structure.stock >= HOUSE_WOOD) {
      // Weather gets into everything. A finished house is a house that somebody
      // is still working on, which is what keeps the village busy.
      structure.stock -= 0.0003 * (1 + sim.weather.rain);
    }
  }

  // Forest regrows slowly, on a sparse sweep like the food does.
  const sweep = Math.floor(sim.world.tiles.length / 40);
  const start = sim.rng.int(sim.world.tiles.length);
  for (let n = 0; n < sweep; n++) {
    const tile = sim.world.tiles[(start + n) % sim.world.tiles.length];
    if (tile.terrain !== 'forest') continue;
    tile.timber = Math.min(1, tile.timber + 0.004 * tile.moisture);
  }

  // Somebody has to decide the village needs another field or another house, and
  // "somebody" is whoever gets there first - so it is decided collectively here
  // and acted on individually.
  if (sim.tick % 240 === 0) {
    const population = sim.living.length;
    const wantHouses = Math.max(2, Math.ceil(population / 3));
    // A floor on the fields, or a village that has had a bad year plants less,
    // eats less, and shrinks itself into the ground.
    const wantFields = Math.max(4, Math.ceil(population / 3));

    // A house is begun, not finished: it stands as a frame until somebody spends
    // days on it, which is what the build activity is for.
    if (houses(sim).length < wantHouses && sim.store.wood >= HOUSE_WOOD) {
      const plot = sitePlot(sim, 'house');
      if (plot) {
        const house = makeStructure(sim, 'house', plot, 0);
        house.size = 0;
        sim.note('life', `Somebody marks out ground for a house at ${sim.placeName(plot)}.`);
      }
    }
    if (fields(sim).length < wantFields) {
      const plot = sitePlot(sim, 'field');
      if (plot) makeStructure(sim, 'field', plot, 0);
    }
    if (fires(sim).length < 2 + Math.floor(population / 14) && sim.store.wood >= FIRE_WOOD) {
      const plot = sitePlot(sim, 'fire');
      if (plot) {
        sim.store.wood -= FIRE_WOOD;
        makeStructure(sim, 'fire', plot, FIRE_WOOD);
      }
    }
  }

  // A house needs somebody living in it.
  if (sim.tick % 300 === 0) {
    const spare = houses(sim).filter(
      (h) => isFinished(h) && sim.living.filter((a) => a.homeId === h.id).length < 3,
    );
    for (const agent of sim.living) {
      if (agent.homeId && sim.structures.some((s) => s.id === agent.homeId)) continue;
      const house = nearest(spare, agent.pos);
      if (!house) break;
      agent.homeId = house.id;
      agent.home = { ...house.pos };
    }
  }
}

/**
 * Fires and roofs keep the cold off. Shelter scales with how much of the house
 * is standing rather than switching off the moment it needs repair - a half-kept
 * roof is still a roof, and a village whose houses silently stopped counting
 * froze to death with the timber stacked outside.
 */
export function warmthAt(sim: Simulation, agent: Agent): number {
  let best = 0;
  for (const structure of sim.structures) {
    if (structure.kind !== 'fire' && structure.kind !== 'house') continue;
    if (structure.kind === 'fire' && structure.stock <= 0) continue;
    const d = dist(structure.pos, agent.pos);
    const reach = structure.kind === 'fire' ? 4 : 3;
    if (d > reach) continue;
    const quality =
      structure.kind === 'fire' ? 1 : 0.75 * Math.min(1, structure.stock / HOUSE_WOOD);
    best = Math.max(best, (1 - d / reach) * quality);
  }
  return best;
}

/** Somewhere that is actually warm right now, for somebody who is cold. */
export function shelterFor(sim: Simulation, agent: Agent): Vec | null {
  let best: Vec | null = null;
  let bestScore = 0;
  for (const structure of sim.structures) {
    if (structure.kind === 'fire' && structure.stock <= 0) continue;
    if (structure.kind !== 'fire' && structure.kind !== 'house') continue;
    const quality =
      structure.kind === 'fire' ? 1 : 0.75 * Math.min(1, structure.stock / HOUSE_WOOD);
    if (quality < 0.2) continue;
    const score = quality / (1 + dist(structure.pos, agent.pos) * 0.25);
    if (score > bestScore) {
      bestScore = score;
      best = structure.pos;
    }
  }
  return best;
}
