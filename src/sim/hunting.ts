import { clamp, clamp01, dist } from './rng';
import { rainAt } from './weather';
import { days, timeOfDay } from './time';
import type { Effect } from './effects';
import type { Agent, Vec } from './types';
import type { Simulation } from './sim';
import type { World } from './world';

/**
 * Hunting and fishing: the uncertain work.
 *
 * Everything else a Vesk does for a living is reliable. Water is where water is,
 * a field that is tended ripens, wood comes off a tree at a steady rate. That
 * reliability is exactly why none of it grows magic. Malinowski's Trobrianders
 * used no magic at all for lagoon fishing, which is safe and sure, and an
 * elaborate magic for the open sea, which is neither - and this file is the open
 * sea. A trip out after game or fish is a *bout*: walk to the grounds, wait, and
 * then it comes good, or it comes home with nothing, or somebody gets hurt. The
 * hunter cannot see what decided which.
 *
 * Something did decide, though, and it is deliberately not all noise. There is
 * real causal structure underneath:
 *
 *  - game is thicker in deep woods than in open grass, and thins wherever it is
 *    hunted, coming back over days - so ground hunted twice in one day is truly
 *    poorer the second time;
 *  - game moves at dawn and dusk and lies up at midday;
 *  - fish bite better in rain and towards dusk;
 *  - practice helps, a little.
 *
 * Superstition is the false-positive side of a learning system that also learns
 * true things. A village that comes to hold "hunt at first light" is right, and
 * being right about that is what makes "never hunt twice in a day" sound like the
 * same kind of knowledge.
 */

// -------------------------------------------------------------- inclination

/** A fixed per-person scatter in 0..1, hashed from the id, so it draws no rng. */
function hash01(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  // A full avalanche finish: ids are short and sequential ("a12", "a13"), and
  // without it neighbouring ids land close together.
  h ^= h >>> 16;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  h = Math.imul(h, 3266489909);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

/**
 * How much this Vesk takes to hunting, or to fishing. 0..1, and zero for about
 * two thirds of the village: these are things a *subset* of people do, which is what
 * makes a hunter's luck a hunter's own business and a hunting rite something
 * the others watch rather than share.
 *
 * Bolder temperaments take to the hunt; patient ones to the shore.
 */
export function knack(agent: Agent, kind: 'hunt' | 'fish'): number {
  const cached = KNACK.get(agent);
  if (cached) return cached[kind];
  const raw = (k: 'hunt' | 'fish') =>
    // The name as well as the id: ids restart at a1 in every world, names do not.
    hash01(`${agent.name}:${agent.id}:${k}`) +
    (k === 'hunt' ? (0.5 - agent.traits.anxiety) * 0.12 : (agent.traits.conformity - 0.5) * 0.12);
  const found = {
    hunt: clamp01((raw('hunt') - 0.7) / 0.3),
    fish: clamp01((raw('fish') - 0.7) / 0.28),
  };
  KNACK.set(agent, found);
  return found[kind];
}

/** Temperament does not change, so neither does a knack; worked out once. */
const KNACK = new WeakMap<Agent, { hunt: number; fish: number }>();

// ------------------------------------------------------------- the grounds

/** Mean game within `r` tiles. */
export function localGame(world: World, pos: Vec, r = 2.5): number {
  let sum = 0;
  let n = 0;
  const x0 = Math.floor(pos.x - r);
  const x1 = Math.floor(pos.x + r);
  const y0 = Math.floor(pos.y - r);
  const y1 = Math.floor(pos.y + r);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const tile = world.at(x, y);
      if (!tile) continue;
      if ((x + 0.5 - pos.x) ** 2 + (y + 0.5 - pos.y) ** 2 > r * r) continue;
      sum += tile.game;
      n += 1;
    }
  }
  return n ? sum / n : 0;
}

/** Mean fish in the shallows within reach of a line cast from `pos`. */
export function localFish(world: World, pos: Vec, r = 2.5): number {
  let sum = 0;
  let n = 0;
  const x0 = Math.floor(pos.x - r);
  const x1 = Math.floor(pos.x + r);
  const y0 = Math.floor(pos.y - r);
  const y1 = Math.floor(pos.y + r);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const tile = world.at(x, y);
      if (!tile || tile.terrain !== 'water') continue;
      if ((x + 0.5 - pos.x) ** 2 + (y + 0.5 - pos.y) ** 2 > r * r) continue;
      sum += tile.fish;
      n += 1;
    }
  }
  return n ? sum / n : 0;
}

/**
 * Take game or fish out of the ground around `pos`, with a falloff. A kill
 * takes more than a miss; a miss still scatters what was there.
 */
export function thin(world: World, pos: Vec, field: 'game' | 'fish', amount: number, r = 3): void {
  const x0 = Math.floor(pos.x - r);
  const x1 = Math.floor(pos.x + r);
  const y0 = Math.floor(pos.y - r);
  const y1 = Math.floor(pos.y + r);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const tile = world.at(x, y);
      if (!tile) continue;
      const d = Math.hypot(x + 0.5 - pos.x, y + 0.5 - pos.y);
      if (d > r) continue;
      tile[field] = clamp01(tile[field] - amount * (1 - d / (r + 0.5)));
    }
  }
}

/** Where to go after game: the thickest ground worth the walk. */
export function huntingGrounds(sim: Simulation, from: Vec, count = 3): Vec[] {
  const found: { p: Vec; score: number }[] = [];
  const R = 26;
  for (let y = Math.max(1, Math.floor(from.y - R)); y < Math.min(sim.world.height - 1, from.y + R); y += 2) {
    for (let x = Math.max(1, Math.floor(from.x - R)); x < Math.min(sim.world.width - 1, from.x + R); x += 2) {
      const tile = sim.world.at(x, y);
      if (!tile || tile.terrain === 'water' || tile.game < 0.15) continue;
      const p = { x: x + 0.5, y: y + 0.5 };
      // Walking is slow - a day's walk is twenty-six tiles - so near, thin ground
      // often beats far, rich ground. Which is also why a second trip the same
      // day is usually to the same place, and finds it poorer.
      const score = localGame(sim.world, p, 2) / (1 + dist(p, from) * 0.16);
      found.push({ p, score });
    }
  }
  found.sort((a, b) => b.score - a.score);
  // Spread the picks out, so somebody who will not go to the best ground has a
  // genuinely different second choice rather than the tile next door.
  const out: Vec[] = [];
  for (const f of found) {
    if (out.some((o) => dist(o, f.p) < 6)) continue;
    out.push(f.p);
    if (out.length >= count) break;
  }
  return out;
}

/** Where to fish from: a stretch of shore with fish in front of it. */
export function fishingSpots(sim: Simulation, from: Vec, count = 3): Vec[] {
  const found: { p: Vec; score: number }[] = [];
  const shores = sim.world.shores;
  // Every third shore tile is plenty to find a good stretch and keeps this cheap.
  for (let i = 0; i < shores.length; i += 3) {
    const p = shores[i];
    const d = dist(p, from);
    if (d > 30) continue;
    const score = localFish(sim.world, p, 2) / (1 + d * 0.16);
    if (score > 0.02) found.push({ p, score });
  }
  found.sort((a, b) => b.score - a.score);
  const out: Vec[] = [];
  for (const f of found) {
    if (out.some((o) => dist(o, f.p) < 6)) continue;
    out.push(f.p);
    if (out.length >= count) break;
  }
  return out;
}

// ------------------------------------------------------------------- luck

/**
 * How much the game is moving at this hour, as a multiplier. Up at dawn and
 * dusk, lying up through the middle of the day. A real effect, and a learnable
 * one - and exactly the kind of truth that lends weight to the false beliefs
 * formed alongside it.
 */
export function gameStirring(tick: number): number {
  const t = timeOfDay(tick);
  const peak = (centre: number, width: number) => Math.exp(-(((t - centre) / width) ** 2));
  return 0.55 + 0.9 * Math.max(peak(0.27, 0.06), peak(0.78, 0.06));
}

/** How well the fish are biting here, now: better towards dusk, and in rain. */
export function fishBiting(sim: Simulation, pos: Vec): number {
  const t = timeOfDay(sim.tick);
  const peak = (centre: number, width: number) => Math.exp(-(((t - centre) / width) ** 2));
  const hour = 0.72 + 0.55 * peak(0.78, 0.07) + 0.3 * peak(0.27, 0.06);
  const wet = rainAt(sim.weather, pos) > 0.3 ? 1.4 : 1;
  return hour * wet;
}

/** Practice helps, but only a little, and it stops helping. */
function skill(agent: Agent, kind: 'hunt' | 'fish'): number {
  const done = agent.experience.activities[kind] ?? 0;
  return 0.8 + knack(agent, kind) * 0.25 + Math.min(0.15, done / 300);
}

/** The odds of a hunt coming good from here, now. Clamped well inside 0..1. */
export function huntOdds(sim: Simulation, agent: Agent, pos: Vec, since = sim.tick): number {
  const game = localGame(sim.world, pos, 2.5) / 0.75;
  // What the game was doing across the wait, not only at the moment it ended.
  const stirring = (gameStirring(since) + gameStirring(sim.tick)) / 2;
  return clamp(0.68 * game * stirring * skill(agent, 'hunt'), 0.04, 0.88);
}

/** The odds of a fishing trip coming good from here, now. */
export function fishOdds(sim: Simulation, agent: Agent, pos: Vec): number {
  const fish = localFish(sim.world, pos, 2.5) / 0.7;
  return clamp(0.46 * fish * fishBiting(sim, pos) * skill(agent, 'fish'), 0.04, 0.88);
}

// ---------------------------------------------------------------- the trip

/** How long somebody waits at the grounds before it resolves one way or the other. */
export const PATIENCE = {
  hunt: [days(0.1), days(0.17)] as const,
  fish: [days(0.13), days(0.22)] as const,
};

/** Hurt at the work, per trip. Tiredness makes it likelier. */
const INJURY = { hunt: 0.025, fish: 0.008 };

/**
 * The trip comes to its end, and it comes good or it does not.
 *
 * Returns effects, like everything else that decides. The outcome itself goes
 * out as a personal event through `sim.emit` with `subjectId` set, which is the
 * one road every outcome takes into anybody's head.
 */
export function resolveTrip(sim: Simulation, agent: Agent, kind: 'hunt' | 'fish'): Effect[] {
  const rng = sim.rng;
  const pos = { ...agent.pos };
  const hungry = 1 - agent.needs.food;
  const out: Effect[] = [];

  const hurt = INJURY[kind] * (1 + (1 - agent.needs.vigour) * 1.6);
  if (rng.chance(hurt)) {
    const magnitude = rng.range(0.6, 0.9);
    out.push({ t: 'outcome', who: agent.id, kind: 'injury', magnitude });
    out.push({
      t: 'note',
      kind: 'life',
      text: `${agent.name} was hurt ${kind === 'hunt' ? 'hunting' : 'fishing'} at ${sim.placeName(pos)}.`,
    });
    out.push({ t: 'trip', who: agent.id, kind: null, caught: false });
    out.push({ t: 'stop', who: agent.id });
    return out;
  }

  const since = agent.trip?.arrived ?? sim.tick;
  const odds = kind === 'hunt' ? huntOdds(sim, agent, pos, since) : fishOdds(sim, agent, pos);
  const field = kind === 'hunt' ? 'game' : 'fish';
  const stock = kind === 'hunt' ? localGame(sim.world, pos) : localFish(sim.world, pos);

  const caught = rng.chance(odds);
  out.push({ t: 'trip', who: agent.id, kind: null, caught });
  if (caught) {
    // What comes home is bigger where the ground is richer.
    const amount = (kind === 'hunt' ? 0.8 + rng.next() * 1.4 : 0.45 + rng.next() * 0.8) * (0.6 + stock * 0.6);
    out.push({ t: 'store', what: 'meat', d: amount });
    out.push({ t: 'need', who: agent.id, need: 'food', d: 0.18 });
    out.push({ t: 'thinning', pos, field, d: kind === 'hunt' ? 0.24 : 0.18 });
    out.push({
      t: 'outcome',
      who: agent.id,
      kind: 'catch',
      magnitude: clamp01(0.45 + amount * 0.2),
    });
  } else {
    // A miss still scatters what was there.
    out.push({ t: 'thinning', pos, field, d: kind === 'hunt' ? 0.1 : 0.05 });
    // An empty trip matters more to somebody who needed it to come good.
    out.push({ t: 'outcome', who: agent.id, kind: 'empty', magnitude: clamp01(0.45 + hungry * 0.4) });
  }
  out.push({ t: 'stop', who: agent.id });
  return out;
}

/**
 * Hurt at ordinary work. Much rarer than on a hunt, but not never: an axe
 * glances, timber slips. Rolled only on the beat of the work, so it is a per-
 * stroke risk rather than a per-tick one.
 */
export function mishap(sim: Simulation, agent: Agent, chance: number, what: string): Effect[] {
  if (!sim.rng.chance(chance)) return [];
  return [
    { t: 'outcome', who: agent.id, kind: 'injury', magnitude: sim.rng.range(0.5, 0.8) },
    { t: 'note', kind: 'life', text: `${agent.name} was hurt ${what} at ${sim.placeName(agent.pos)}.` },
  ];
}
