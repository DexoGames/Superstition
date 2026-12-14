import { clamp01, dist, nextId } from './rng';
import { rainAt } from './weather';
import { days, perDay } from './time';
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
  // How far the village sprawls. Kept tighter than it was: every extra tile of
  // sprawl is paid for in walking, several times a day, by everybody.
  const built = sim.structures.filter((s) => s.kind !== 'forbidden').length;
  const spread = (kind === 'field' ? 9 : 6) + built * 0.28;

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
/**
 * Where the village is, this week.
 *
 * Nothing in the simulation decides to move a village and there is no migration
 * routine. This is the whole of it: the centre is a weighted mean of the roofs
 * and the people, eased slowly. Everything else follows from conditions that
 * already exist.
 *
 * A stretch of ground that keeps producing disasters gets `place` terms attached
 * to it by ordinary attribution, those become `avoid` beliefs, `dreadOf` turns
 * them into regions people will not walk through, and target selection quietly
 * routes everybody somewhere else. Being somewhere else is what moves this
 * point; this point is where the next roof gets sited; and a season later the
 * village is half a mile from where it was and nobody ever proposed it.
 *
 * Faith pulls the other way, and that tension is the interesting part. The cairn
 * does not move, the devout keep walking back to it for rites, and their bodies
 * are in this average too - so a pious village drags its heels and a faithless
 * one is gone.
 */
function recentre(sim: Simulation): void {
  const people = sim.living;
  if (!people.length) return;

  let cx = 0;
  let cy = 0;
  let weight = 0;
  for (const structure of sim.structures) {
    if (structure.kind !== 'house') continue;
    // A finished roof is a real anchor; a frame is barely one.
    const k = isFinished(structure) ? 3 : 1;
    cx += structure.pos.x * k;
    cy += structure.pos.y * k;
    weight += k;
  }
  for (const agent of people) {
    cx += agent.pos.x;
    cy += agent.pos.y;
    weight += 1;
  }
  if (weight <= 0) return;

  // Eased, so the village drifts over seasons instead of following the crowd
  // about. This is the only inertia in the system and it is doing a lot of work.
  const next = {
    x: sim.village.x + (cx / weight - sim.village.x) * 0.02,
    y: sim.village.y + (cy / weight - sim.village.y) * 0.02,
  };

  /**
   * The centre has to be somewhere a Vesk can stand.
   *
   * A mean of positions is under no obligation to land on dry ground, and a
   * village whose centre drifts into the shallows is a village that can never
   * reach its own granary: `forage` walks them to this point, `move` refuses to
   * enter water, and they starve within sight of a full store. Which is exactly
   * what they were doing.
   */
  if (!sim.world.inBounds(next) || sim.world.isWater(next)) return;
  sim.village.x = next.x;
  sim.village.y = next.y;
}

export function updateEconomy(sim: Simulation): void {
  const season = 1 - Math.abs(sim.weather.temp) * 0.4;
  recentre(sim);

  for (const structure of sim.structures) {
    if (structure.kind === 'field') {
      // A crop grows on the water that falls on *it*, not on an average taken
      // over the whole island.
      const tile = sim.world.atPos(structure.pos);
      const local = rainAt(sim.weather, structure.pos);
      const growth =
        perDay(0.62) * season * (0.35 + local * 1.5 + (tile ? tile.moisture : 0.3) * 0.9);
      structure.stock = clamp01(structure.stock + Math.max(0, growth));
      structure.size = 0.5 + structure.stock * 0.5;
    } else if (structure.kind === 'fire') {
      structure.stock = Math.max(0, structure.stock - perDay(0.5));
      structure.size = 0.3 + Math.min(1, structure.stock / FIRE_WOOD) * 0.7;
    } else if (structure.kind === 'house' && structure.stock >= HOUSE_WOOD) {
      // Weather gets into everything. A finished house is a house that somebody
      // is still working on, which is what keeps the village busy.
      //
      // And a house nobody sleeps in goes far faster. That is what lets a
      // village leave a place without anything having to decide to: the roofs
      // people have stopped walking back to simply come down, and with them the
      // weight that was holding the centre where it was.
      const lived = sim.living.some((a) => a.homeId === structure.id);
      structure.stock -= perDay(lived ? 0.06 : 0.45) * (1 + sim.weather.rain);
      structure.size = Math.min(1, structure.stock / HOUSE_WOOD);
    }
  }

  /**
   * What is put by goes off.
   *
   * Proportional to the pile, so it is a ceiling rather than a cost: a few days'
   * grain keeps almost perfectly, and a granary with a year in it loses a
   * useful fraction of it every day to damp, mice and the fact that these people
   * have no idea how to store anything. Without it a good site accumulates
   * without limit, the population pins to its cap and stays there, and every run
   * turns into the same fat, stable village. Scarcity has to be able to come
   * back.
   */
  // Superlinear, so it is a ceiling and not a tax: a few days' grain keeps
  // almost perfectly and a year of it rots faster than they can bring it in.
  // Without a ceiling a good site fattens without limit, the population pins to
  // its cap, and every run settles into the same comfortable village.
  sim.store.grain = Math.max(
    0,
    sim.store.grain - perDay(0.045) * sim.store.grain * (1 + sim.store.grain / 35),
  );
  sim.store.wood = Math.max(
    0,
    sim.store.wood - perDay(0.02) * sim.store.wood * (1 + sim.store.wood / 60),
  );
  // Meat will not keep. A third of it is gone in a day, so a catch is a feast
  // and then it is over, and the hunters have to go out again - which is what
  // keeps the uncertain work in front of everybody instead of once a season.
  sim.store.meat = Math.max(0, sim.store.meat - perDay(0.4) * sim.store.meat);

  // Forest regrows slowly, on a sparse sweep like the food does. One tile in
  // forty per tick, so the rate below is charged per visit rather than per tick.
  const TIMBER_SWEEP = 40;
  const sweep = Math.floor(sim.world.tiles.length / TIMBER_SWEEP);
  const start = sim.rng.int(sim.world.tiles.length);
  for (let n = 0; n < sweep; n++) {
    const tile = sim.world.tiles[(start + n) % sim.world.tiles.length];
    if (tile.terrain !== 'forest') continue;
    tile.timber = Math.min(1, tile.timber + perDay(0.02) * TIMBER_SWEEP * tile.moisture);
  }

  // Somebody has to decide the village needs another field or another house, and
  // "somebody" is whoever gets there first - so it is decided collectively here
  // and acted on individually.
  if (sim.tick % days(1.2) === 0) {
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
  if (sim.tick % days(1.5) === 0) {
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
