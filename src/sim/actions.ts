import { clamp01, dist } from './rng';
import { dayView, dreadOf, type Dread } from './beliefs';
import { shape, type Restraint } from './conduct';
import type { DayView } from './terms';
import { isNight, regionAt, timeOfDay } from './context';
import {
  CARRY_MAX,
  FIRE_WOOD,
  HOUSE_WOOD,
  fields,
  findTimber,
  fires,
  isFinished,
  nearest,
  shelterFor,
  warmthAt,
} from './economy';
import { buildSite, forbiddenEscape } from './structures';
import { PATIENCE, fishingSpots, huntingGrounds, knack, mishap, resolveTrip } from './hunting';
import { SPENT } from './species';
import { dayOf, daypartOf, days, moonPhase, perDay, type Daypart, type MoonPhase } from './time';
import type { Effect } from './effects';
import type { ActionKind, ActivityId, Agent, Religion, Structure, Vec } from './types';
import type { Simulation } from './sim';

/**
 * An action, as a value.
 *
 * There used to be three switch statements over `ActionKind` - one to choose,
 * one to pick a destination, one to carry it out - plus a cost table in
 * species.ts keyed by the same union, and nothing that treated "an action" as a
 * thing. Adding one meant editing four places and hoping. Here an action is one
 * value in one table, and the table is a mapped type over the union, so leaving
 * one out is a compile error rather than a silent fall-through.
 *
 * This is a *vocabulary*, and enumerating a vocabulary is fine - the same way
 * activities.ts enumerates acts and terms.ts refuses to enumerate the
 * combinations of them. What is not enumerated anywhere is what an action means,
 * what it will be blamed for, or what happens when two people doing different
 * ones meet.
 */

export interface Situation {
  /** Per-turn scratch for conduct.ts: the beliefs that bear on choosing. */
  lens?: unknown;
  sim: Simulation;
  agent: Agent;
  tick: number;
  /** 0..1 through the day. */
  hour: number;
  night: boolean;
  /** The part of the day and the moon, as a rule about an hour or a moon reads them. */
  part: Daypart;
  moon: MoonPhase;
  /** The day so far: bouts of each act, what came first, what habit is overdue. */
  view: DayView;
  dread: Dread;
  religion: Religion | undefined;
  /**
   * Attention left over for discretionary work. Collapses to zero the moment any
   * bodily need starts to press, which is what keeps the village fed before it
   * builds - and it is a multiplier rather than a comparison, so nobody chops
   * wood while starving without anything having to forbid it.
   */
  spare: number;
  /** The village's standing state, scanned once per turn rather than per score. */
  ripe: Structure[];
  unfinished: Structure[];
  coldFire: boolean;
  hasFields: boolean;
  /** The nearest place of theirs worth tending, if any. */
  tendSite: Structure | null;
  /** Somewhere to step to, if they are standing on ground they will not stand on. */
  escape: Vec | null;
  /** The beat of whatever they are currently doing. */
  beat: number;
}

export interface ActionDef<K extends ActionKind = ActionKind> {
  kind: K;
  /** How the inspector says it. */
  label: string;
  /** Strength spent per tick while this is what they are doing. */
  vigour: number;
  /** Movement speed multiplier while pursuing it. */
  haste: number;
  /** How long they stick with it once chosen, before reconsidering. */
  commit: number;
  /**
   * Ticks between visible repetitions of the characteristic act.
   *
   * This used to be `rng.chance(0.05)` per tick, which produced the right
   * *average* and a completely illegible *rhythm*: glyphs flickered over heads
   * at random and you could not tell an axe stroke from a twitch. A beat is a
   * definite interval, so work has a cadence you can watch and count.
   */
  beat: number;
  /**
   * How much they want it, right now. Zero means not eligible at all.
   *
   * There is one number and one scale. What used to be a separate preemption
   * pass for critical needs, plus three hand-written interrupts, is now just the
   * top of this range: anything scoring above PREEMPT overrides a commitment,
   * because a strong enough pull breaks concentration. Nothing else is special.
   */
  score(s: Situation): number;
  /** Where they have to be. */
  target(s: Situation): Vec | null;
  /** One tick of doing it. Returns what changed; changes nothing itself. */
  effect(s: Situation, arrived: boolean): Effect[];
}

/** Above this, a pull is strong enough to break an existing commitment. */
export const PREEMPT = 8;

/**
 * How much better something else has to be before it is worth abandoning what
 * you were in the middle of.
 *
 * Without this a Vesk with nothing left in the tank oscillates: food and water
 * both at zero score within a point of each other, whichever is fractionally
 * worse wins, walking toward it eases it slightly, the other becomes fractionally
 * worse, and they turn round. They spend their last day pacing between the
 * granary and the river and die of both, touching neither. Switching has to cost
 * something, because in the world it does - it costs the walk.
 */
export const SWITCH_MARGIN = 1.35;

/** Urgency of a need against the threshold at which it starts to kill them. */
const urgency = (value: number, threshold: number) => Math.max(0, (threshold - value) / threshold);

const NO_EFFECT: Effect[] = [];

// ------------------------------------------------------------------ helpers

/** The seeps, nearest first, so somebody avoiding one can try the next. */
function seeps(s: Situation): Vec[] {
  return [...s.sim.world.seeps].sort((a, b) => dist(a, s.agent.pos) - dist(b, s.agent.pos));
}

/**
 * Would they go there? Dread of a place is weighed against how badly they need
 * what is there. A mild worry loses to hunger; a deep conviction does not, and
 * somebody who believes hard enough will starve rather than cross the ground.
 * Nothing here decides which of those happens - the numbers do.
 */
function acceptable(s: Situation, where: Vec | null, need: number): boolean {
  if (!where) return false;
  const dread = s.dread.regions.get(regionAt(s.sim, where)) ?? 0;
  if (dread <= 0) return true;
  return dread * (0.5 + s.agent.traits.piety) < need;
}

/** The nearest acceptable option, or the least frightening one if none is. */
function goodTarget(s: Situation, options: (Vec | null)[], need: number): Vec | null {
  for (const option of options) if (acceptable(s, option, need)) return option;
  return options.find(Boolean) ?? null;
}

/** Somewhere close to shelter from the weather, for resting and hiding. */
function shelterNear(s: Situation, from: Vec): Vec {
  let best = { ...from };
  let bestScore = 0;
  for (let dy = -4; dy <= 4; dy++) {
    for (let dx = -4; dx <= 4; dx++) {
      const tile = s.sim.world.at(Math.floor(from.x + dx), Math.floor(from.y + dy));
      if (!tile || tile.terrain !== 'forest') continue;
      const score = 1 / (1 + Math.abs(dx) + Math.abs(dy));
      if (score > bestScore) {
        bestScore = score;
        best = { x: Math.floor(from.x + dx) + 0.5, y: Math.floor(from.y + dy) + 0.5 };
      }
    }
  }
  return best;
}

/** Somewhere to drift to that is not somewhere they are frightened of. */
function wanderTarget(s: Situation): Vec {
  for (let attempt = 0; attempt < 12; attempt++) {
    const p = s.sim.world.randomLand(s.sim.rng);
    if ((s.dread.regions.get(regionAt(s.sim, p)) ?? 0) > 0.35) continue;
    return p;
  }
  return { ...s.sim.village };
}

/** The nearest person who has not heard this yet. */
export function nextListener(sim: Simulation, agent: Agent): Agent | null {
  const news = agent.news;
  if (!news) return null;
  const belief = agent.beliefs.find((b) => b.id === news.beliefId);
  if (!belief) return null;

  let best: Agent | null = null;
  let bestD = Infinity;
  for (const other of sim.agents) {
    if (!other.alive || other.id === agent.id) continue;
    if (news.told.includes(other.id)) continue;
    if (other.beliefs.some((b) => b.lineage === belief.lineage)) continue;
    const d = dist(other.pos, agent.pos);
    if (d < bestD) {
      bestD = d;
      best = other;
    }
  }
  return best;
}

const home = (s: Situation): Structure | null =>
  s.agent.homeId ? s.sim.structures.find((x) => x.id === s.agent.homeId) ?? null : null;

const sated = (agent: Agent, need: 'food' | 'water' | 'brack', at = 0.97): Effect[] =>
  agent.needs[need] > at ? [{ t: 'stop', who: agent.id }] : NO_EFFECT;

/**
 * The characteristic act of this action, on its beat.
 *
 * Deterministic, and measured from when they started, so a Vesk who has been
 * chopping for a while is visibly mid-rhythm rather than randomly twitching.
 */
function onBeat(s: Situation, activity: ActivityId, every = s.beat): Effect[] {
  const since = s.tick - s.agent.actionSince;
  return since > 0 && since % Math.max(1, every) === 0
    ? [{ t: 'do', who: s.agent.id, activity, deliberate: true }]
    : NO_EFFECT;
}

// ------------------------------------------------------------------- actions

export const ACTIONS: { readonly [K in ActionKind]: ActionDef<K> } = {
  /**
   * Somebody short of salts is not choosing anything any more. This scores above
   * everything by a wide margin - not as a special case in the chooser, but
   * because that is what it is worth to them.
   */
  stray: {
    kind: 'stray',
    label: 'wandering off',
    vigour: 0,
    haste: 1,
    commit: days(2),
    beat: days(0.25),
    score: (s) => (s.agent.strayingSince ? 1000 : 0),
    target: (s) => s.sim.world.randomLand(s.sim.rng),
    effect: (s, arrived) =>
      arrived ? [{ t: 'go', who: s.agent.id, to: s.sim.world.randomLand(s.sim.rng) }] : NO_EFFECT,
  },

  drink: {
    kind: 'drink',
    label: 'at the water',
    vigour: 0,
    haste: 1,
    commit: days(2.5),
    beat: days(0.1),
    score: (s) => urgency(s.agent.needs.water, 0.26) * 40 + (1 - s.agent.needs.water) ** 3 * 2.4,
    target: (s) =>
      goodTarget(
        s,
        [s.sim.world.nearestShore(s.agent.pos), ...s.sim.world.someShores(s.sim.rng, 4)],
        1 - s.agent.needs.water,
      ),
    effect: (s, arrived) => {
      if (!arrived) return NO_EFFECT;
      const shore = s.sim.world.nearestShore(s.agent.pos);
      if (shore && dist(shore, s.agent.pos) > 1.6) return [{ t: 'go', who: s.agent.id, to: shore }];
      return [
        { t: 'need', who: s.agent.id, need: 'water', d: perDay(10) },
        // Some of what happens at the water is drinking and some is washing, and
        // the difference matters only because a belief might attach to one.
        ...onBeat(s, s.sim.rng.chance(0.3) ? 'wash' : 'drink'),
        ...sated(s.agent, 'water'),
      ];
    },
  },

  forage: {
    kind: 'forage',
    label: 'looking for food',
    vigour: 0,
    haste: 1,
    commit: days(2.5),
    beat: days(0.1),
    score: (s) =>
      urgency(s.agent.needs.food, 0.26) * 40 +
      (1 - s.agent.needs.food) ** 2 * (stored(s) > 0.5 ? 3.4 : 2.2),
    target: (s) => {
      /**
       * The granary is worth walking to - unless walking to it means walking
       * into ground they have decided nobody should walk on. Then they go and
       * find their own food, which is worse, and slower, and exactly what
       * somebody who believed that would do.
       *
       * This is the seam through which a village leaves a place. Nothing here
       * knows about leaving; it only knows that this Vesk will not go there.
       */
      const wild = () =>
        goodTarget(
          s,
          [s.sim.world.findFood(s.agent.pos, 18), s.sim.world.findFood(s.agent.pos, 34)],
          1 - s.agent.needs.food,
        );
      if (stored(s) <= 0.5) return wild();
      return acceptable(s, s.sim.village, 1 - s.agent.needs.food)
        ? { ...s.sim.village }
        : wild() ?? { ...s.sim.village };
    },
    effect: (s, arrived) => {
      if (!arrived) return NO_EFFECT;
      // Eat from the village store first - that is what the fields are for. Wild
      // food is the fallback, and a sign the farming has failed. Meat goes first:
      // it will not keep, and it fills you faster.
      if (s.sim.store.meat > 0.05) {
        return [
          { t: 'store', what: 'meat', d: perDay(-6) },
          { t: 'need', who: s.agent.id, need: 'food', d: perDay(22) },
          ...onBeat(s, 'eat'),
          ...sated(s.agent, 'food'),
        ];
      }
      if (s.sim.store.grain > 0.05) {
        return [
          { t: 'store', what: 'grain', d: perDay(-6) },
          { t: 'need', who: s.agent.id, need: 'food', d: perDay(18) },
          ...onBeat(s, 'eat'),
          ...sated(s.agent, 'food'),
        ];
      }
      const here = s.sim.world.atPos(s.agent.pos);
      const taken = here ? Math.min(here.food, perDay(6)) : 0;
      if (taken <= 0.001) {
        const next = s.sim.world.findFood(s.agent.pos, 20);
        return next && dist(next, s.agent.pos) > 0.5
          ? [{ t: 'go', who: s.agent.id, to: next }]
          : [{ t: 'stop', who: s.agent.id }];
      }
      return [
        { t: 'tile', pos: { ...s.agent.pos }, field: 'food', d: -taken },
        { t: 'need', who: s.agent.id, need: 'food', d: taken * 3.2 },
        ...onBeat(s, 'forage'),
        ...sated(s.agent, 'food'),
      ];
    },
  },

  rest: {
    kind: 'rest',
    label: 'resting',
    vigour: 0,
    haste: 1,
    commit: days(2.5),
    beat: days(0.2),
    score: (s) => {
      const n = s.agent.needs;
      // A taboo about the night empties the village after dark all by itself.
      // But hunger gets you out of bed: the pull of sleep fades as the belly
      // empties.
      const rested = clamp01((Math.min(n.food, n.water) - 0.3) / 0.3);
      const nightPull = s.night ? (s.dread.parts.has('night') ? 3.2 : 1.6) * rested : 0;
      return (
        urgency(n.warmth, 0.3) * 40 +
        (1 - n.warmth) ** 2 * 2.2 +
        (1 - s.agent.health) * 0.5 +
        nightPull
      );
    },
    target: (s) => {
      // Their own roof if it is still standing and they will still go near it.
      const own = home(s);
      const need = 1 - s.agent.needs.warmth;
      if (own && own.stock > HOUSE_WOOD * 0.4 && acceptable(s, own.pos, need)) {
        return { ...own.pos };
      }
      const warm = shelterFor(s.sim, s.agent);
      if (warm && acceptable(s, warm, need)) return warm;
      return shelterNear(s, s.agent.pos);
    },
    effect: (s, arrived) => {
      if (!arrived) return NO_EFFECT;
      const done = s.agent.needs.warmth > 0.95 && s.agent.health > 0.9 && !s.night;
      return [
        { t: 'need', who: s.agent.id, need: 'warmth', d: perDay(2.4 + warmthAt(s.sim, s.agent) * 2) },
        { t: 'stat', who: s.agent.id, stat: 'health', d: perDay(0.3) },
        ...onBeat(s, 'rest'),
        ...(done ? ([{ t: 'stop', who: s.agent.id }] as Effect[]) : NO_EFFECT),
      ];
    },
  },

  seek_brack: {
    kind: 'seek_brack',
    label: 'going to the seep',
    vigour: 0,
    haste: 1,
    commit: days(2.5),
    beat: days(0.1),
    score: (s) => urgency(s.agent.needs.brack, 0.34) * 40 + (1 - s.agent.needs.brack) ** 2 * 1.9,
    target: (s) => goodTarget(s, seeps(s), 1 - s.agent.needs.brack),
    effect: (s, arrived) => {
      if (!arrived) return NO_EFFECT;
      const seep = seeps(s)[0];
      if (!seep) return [{ t: 'stop', who: s.agent.id }];
      if (dist(seep, s.agent.pos) > 1.6) return [{ t: 'go', who: s.agent.id, to: seep }];
      return [
        { t: 'need', who: s.agent.id, need: 'brack', d: perDay(10) },
        ...onBeat(s, 'lick'),
        ...sated(s.agent, 'brack', 0.95),
      ];
    },
  },

  /**
   * Getting off ground they believe should not be walked on. High enough to
   * interrupt almost anything, low enough that dying of thirst still wins.
   */
  flee: {
    kind: 'flee',
    label: 'getting away from something',
    vigour: 0,
    haste: 1.5,
    commit: days(0.75),
    beat: days(0.25),
    score: (s) => (s.escape ? 30 : 0) + (1 - s.agent.needs.safety) ** 3 * 1.2,
    target: (s) => s.escape ?? shelterNear(s, s.agent.pos),
    effect: () => NO_EFFECT,
  },

  /**
   * Somebody who has just had something confirmed, hard, and cannot keep it to
   * themselves. The encounter that follows is an ordinary encounter - it is only
   * unusual in that they walked across the village to have it, and are wound up
   * when they get there.
   */
  proselytise: {
    kind: 'proselytise',
    label: 'looking for someone to tell',
    vigour: 0,
    haste: 1.4,
    commit: days(2),
    beat: days(0.1),
    score: (s) => (s.agent.news ? 20 : 0),
    target: (s) => {
      const listener = nextListener(s.sim, s.agent);
      return listener ? { ...listener.pos } : shelterNear(s, s.agent.pos);
    },
    effect: (s) => {
      if (!s.agent.news) return [{ t: 'stop', who: s.agent.id }];
      const listener = nextListener(s.sim, s.agent);
      // Nobody left who has not heard it. Without dropping the news here they
      // score 20 for this every tick, take it, immediately give it up again, and
      // spend the rest of the day flickering between telling people and standing
      // about - which is exactly what the inspector showed them doing.
      if (!listener) return [{ t: 'hush', who: s.agent.id }, { t: 'stop', who: s.agent.id }];
      if (dist(listener.pos, s.agent.pos) > 1.8) {
        return [{ t: 'go', who: s.agent.id, to: { ...listener.pos } }];
      }
      // Being reached is all this does. What passes between them is decided by
      // the same encounter function as any other meeting; carrying news simply
      // raises the arousal that goes into it.
      return [
        { t: 'told', who: s.agent.id, to: listener.id },
        { t: 'meet', a: s.agent.id, b: listener.id },
      ];
    },
  },

  pilgrimage: {
    kind: 'pilgrimage',
    label: 'walking to the high place',
    vigour: 0,
    haste: 1.2,
    commit: days(2),
    beat: days(0.15),
    score: (s) => {
      // Being called to the high place pulls hard enough to drop what you were
      // doing - but it is scaled by whether there is anything left over after
      // the body, so a hungry village does not walk out on its own harvest to
      // go and kneel. Piety does not beat dinner, and that now applies to the
      // gathering as much as to the daily fidgeting.
      if (s.religion?.riteState === 'gathering') {
        return (0.35 + s.spare * 0.65) * (6 + s.agent.devotion * 8);
      }
      return s.agent.devotion > 0.5 && s.tendSite
        ? s.spare * (0.25 + s.agent.devotion * 0.2)
        : 0;
    },
    target: (s) => {
      if (s.tendSite) return { ...s.tendSite.pos };
      return s.religion ? { ...s.religion.holySite } : { ...s.agent.home };
    },
    effect: (s, arrived) => {
      if (!arrived) return NO_EFFECT;
      const site = s.tendSite;
      if (!site || dist(site.pos, s.agent.pos) >= 3) return NO_EFFECT;
      return [
        { t: 'site', id: site.id, sizeTo: Math.min(4, site.size + perDay(10)), tended: true },
        ...onBeat(s, 'kneel'),
      ];
    },
  },

  socialise: {
    kind: 'socialise',
    label: 'looking for company',
    vigour: 0,
    haste: 1,
    commit: days(1.5),
    beat: days(0.12),
    score: (s) => (1 - s.agent.needs.social) * 0.7 + during(s.hour, 0.68, 0.85, 0.4) * 0.5,
    target: (s) => {
      const others = s.sim.agents.filter((a) => a.alive && a.id !== s.agent.id);
      const near = s.sim.rng.weighted(others, (a) => 1 / (1 + dist(a.pos, s.agent.pos)));
      return near ? { ...near.pos } : s.sim.world.randomLand(s.sim.rng);
    },
    effect: (s, arrived) =>
      arrived
        ? [...onBeat(s, 'talk'), { t: 'go', who: s.agent.id, to: ACTIONS.socialise.target(s) }]
        : NO_EFFECT,
  },

  idle: {
    kind: 'idle',
    label: 'at a loose end',
    vigour: 0,
    haste: 1,
    commit: days(0.3),
    beat: days(0.15),
    score: (s) => 0.18 + during(s.hour, 0.68, 0.85, 0.4) * 0.3,
    target: (s) => wanderTarget(s),
    effect: (s, arrived) => (arrived ? [{ t: 'go', who: s.agent.id, to: wanderTarget(s) }] : NO_EFFECT),
  },

  // ---------------------------------------------------------------- the work

  chop: {
    kind: 'chop',
    label: 'cutting wood',
    vigour: perDay(0.22),
    haste: 1,
    commit: days(1.5),
    beat: days(0.08),
    score: (s) => {
      if (s.night || s.agent.wood >= CARRY_MAX) return 0;
      // Wood is what keeps the fires in and the houses going up, so scarcity of
      // it has to actually pull people into the woods.
      //
      // And it keeps a floor below `spare` for the same reason harvesting does:
      // a village with no wood is a village that cannot get warm, everyone's
      // warmth falls under the threshold, `spare` goes to zero, and nobody can
      // ever cut wood again. Cold is not a reason to stop gathering firewood.
      const want = s.sim.store.wood < 6 ? 1 : s.sim.store.wood < 22 ? 0.7 : 0;
      return (0.3 + s.spare * 0.7) * (during(s.hour, 0.24, 0.45, 0.35) > 0 ? 1.25 : 1) * want;
    },
    target: (s) =>
      goodTarget(s, [findTimber(s.sim, s.agent.pos)], 0.5) ?? s.sim.world.randomLand(s.sim.rng),
    effect: (s, arrived) => {
      if (!arrived) return NO_EFFECT;
      const here = s.sim.world.atPos(s.agent.pos);
      if (!here || here.terrain !== 'forest' || here.timber < 0.1) {
        const next = findTimber(s.sim, s.agent.pos);
        return next && dist(next, s.agent.pos) > 0.5
          ? [{ t: 'go', who: s.agent.id, to: next }]
          : [{ t: 'stop', who: s.agent.id }];
      }
      return [
        { t: 'tile', pos: { ...s.agent.pos }, field: 'timber', d: perDay(-4) },
        { t: 'stat', who: s.agent.id, stat: 'wood', d: perDay(10) },
        ...onBeat(s, 'chop'),
        ...(onBeat(s, 'chop').length ? mishap(s.sim, s.agent, 0.0035, 'cutting wood') : NO_EFFECT),
        ...(s.agent.wood + perDay(10) >= CARRY_MAX ? ([{ t: 'stop', who: s.agent.id }] as Effect[]) : NO_EFFECT),
      ];
    },
  },

  haul: {
    kind: 'haul',
    label: 'carrying timber',
    vigour: perDay(0.18),
    haste: 0.85,
    commit: days(1.5),
    beat: days(0.2),
    score: (s) => s.spare * (s.agent.wood >= CARRY_MAX ? 1 : 0),
    target: (s) => ({ ...s.sim.village }),
    effect: (s, arrived) =>
      arrived
        ? [
            { t: 'store', what: 'wood', d: s.agent.wood },
            { t: 'stat', who: s.agent.id, stat: 'wood', d: -s.agent.wood },
            { t: 'do', who: s.agent.id, activity: 'haul', deliberate: true },
            { t: 'stop', who: s.agent.id },
          ]
        : NO_EFFECT,
  },

  build: {
    kind: 'build',
    label: 'working on a house',
    vigour: perDay(0.2),
    haste: 1,
    commit: days(1.5),
    beat: days(0.09),
    score: (s) => {
      if (s.night || !s.unfinished.length) return 0;
      // Raising a roof matters more when people are sleeping without one.
      return s.spare * (s.agent.homeId ? 0.8 : 1.15);
    },
    target: (s) => (s.unfinished[0] ? { ...s.unfinished[0].pos } : { ...s.sim.village }),
    effect: (s, arrived) => {
      if (!arrived) return NO_EFFECT;
      const site = s.sim.structures.find((x) => x.kind === 'house' && !isFinished(x));
      if (!site) return [{ t: 'stop', who: s.agent.id }];
      if (dist(site.pos, s.agent.pos) > 2) return [{ t: 'go', who: s.agent.id, to: { ...site.pos } }];

      const spend = Math.min(perDay(26), s.sim.store.wood);
      const stock = site.stock + spend;
      const out: Effect[] = [
        { t: 'store', what: 'wood', d: -spend },
        { t: 'site', id: site.id, stock: spend, sizeTo: Math.min(1, stock / HOUSE_WOOD) },
        ...onBeat(s, 'build'),
        ...(onBeat(s, 'build').length ? mishap(s.sim, s.agent, 0.0015, 'raising a house') : NO_EFFECT),
      ];
      if (stock >= HOUSE_WOOD) {
        out.push({ t: 'note', kind: 'life', text: `The house at ${s.sim.placeName(site.pos)} is finished.` });
        out.push({ t: 'stop', who: s.agent.id });
      }
      return out;
    },
  },

  tend: {
    kind: 'tend',
    label: 'in the fields',
    vigour: perDay(0.1),
    haste: 1,
    commit: days(1.5),
    beat: days(0.1),
    score: (s) => {
      if (s.night || !s.hasFields) return 0;
      return s.spare * (1 + during(s.hour, 0.45, 0.68, 0.3)) * 0.45;
    },
    target: (s) => nearest(fields(s.sim), s.agent.pos)?.pos ?? { ...s.sim.village },
    effect: (s, arrived) => {
      if (!arrived) return NO_EFFECT;
      const field = nearest(fields(s.sim), s.agent.pos);
      if (!field) return [{ t: 'stop', who: s.agent.id }];
      if (dist(field.pos, s.agent.pos) > 2) return [{ t: 'go', who: s.agent.id, to: { ...field.pos } }];
      // Putting seed in bare ground is a different job from weeding a standing
      // crop, and the village remembers them differently.
      const bare = field.stock < 0.06;
      return [
        { t: 'site', id: field.id, stockTo: Math.min(1, field.stock + perDay(0.8)), tended: true },
        ...onBeat(s, bare ? 'sow' : 'tend'),
      ];
    },
  },

  harvest: {
    kind: 'harvest',
    label: 'bringing the crop in',
    vigour: perDay(0.16),
    haste: 1,
    commit: days(1.5),
    beat: days(0.12),
    score: (s) => {
      if (s.night || !s.ripe.length) return 0;
      /**
       * Bringing the crop in is *not* discretionary work, and treating it as
       * such was a deadlock: `spare` collapses to zero the moment anybody is
       * hungry, so a hungry village could not harvest the food that would feed
       * it. Ten fields would stand ripe at full while the population starved to
       * nothing beside them. Only the small map had been hiding it - wild
       * forage was close enough to climb back out on.
       *
       * So it keeps a floor that hunger cannot take away, and gains urgency as
       * the granary empties.
       */
      /**
       * When the granary is empty and the fields are ripe, harvesting *is*
       * foraging - it is the fastest food on the island and it feeds everybody
       * rather than one mouth. Without this term the individually sensible
       * choice was collectively fatal: a hungry village went grubbing for
       * berries at 0.93 rather than bringing in a standing crop at 0.71,
       * stripped the wild food within a day's walk, and starved beside eleven
       * ripe fields. It is the clearest case in the simulation of a village
       * needing a reason to do the thing that saves it.
       */
      const empty = clamp01(1 - s.sim.store.grain / 4);
      const hungry = 1 - s.agent.needs.food;
      return (0.35 + s.spare * 0.65) * 1.1 + empty * hungry * 2.5;
    },
    target: (s) => nearest(s.ripe, s.agent.pos)?.pos ?? { ...s.sim.village },
    effect: (s, arrived) => {
      if (!arrived) return NO_EFFECT;
      const ripe = nearest(fields(s.sim).filter((f) => f.stock >= 1), s.agent.pos);
      if (!ripe) return [{ t: 'stop', who: s.agent.id }];
      if (dist(ripe.pos, s.agent.pos) > 2) return [{ t: 'go', who: s.agent.id, to: { ...ripe.pos } }];
      return [
        { t: 'store', what: 'grain', d: 4 },
        { t: 'tally', what: 'harvests', d: 1 },
        { t: 'site', id: ripe.id, stockTo: 0 },
        { t: 'do', who: s.agent.id, activity: 'harvest', deliberate: true },
        { t: 'note', kind: 'life', text: `The field at ${s.sim.placeName(ripe.pos)} is taken in.` },
        { t: 'stop', who: s.agent.id },
      ];
    },
  },

  firewood: {
    kind: 'firewood',
    label: 'feeding the fire',
    vigour: perDay(0.12),
    haste: 1,
    commit: days(1.5),
    beat: days(0.1),
    score: (s) => {
      if (!s.coldFire || s.sim.store.wood <= 0.2) return 0;
      // Keeping the fire in survives a bit of hunger: a village without a fire in
      // winter has a worse problem than an empty stomach. Somebody freezing next
      // to a dead fire goes and puts wood on it.
      return 0.5 + (1 - s.agent.needs.warmth) * 1.9 + (s.night ? 0.3 : 0);
    },
    target: (s) => nearest(fires(s.sim), s.agent.pos)?.pos ?? { ...s.sim.village },
    effect: (s, arrived) => {
      if (!arrived) return NO_EFFECT;
      const fire = fires(s.sim).find((f) => f.stock < FIRE_WOOD);
      if (!fire || s.sim.store.wood <= 0) return [{ t: 'stop', who: s.agent.id }];
      if (dist(fire.pos, s.agent.pos) > 2) return [{ t: 'go', who: s.agent.id, to: { ...fire.pos } }];
      const spend = Math.min(perDay(10), s.sim.store.wood);
      return [
        { t: 'store', what: 'wood', d: -spend },
        { t: 'site', id: fire.id, stock: spend },
        ...onBeat(s, 'firewood'),
        ...(fire.stock + spend >= FIRE_WOOD ? ([{ t: 'stop', who: s.agent.id }] as Effect[]) : NO_EFFECT),
      ];
    },
  },

  // ------------------------------------------------------- the uncertain work

  /**
   * Out after game. A trip, not a task: walk to the grounds, wait, and then it
   * comes good or it does not. Most of the village never goes; the ones with a
   * knack for it go often, and go again the same day when the first trip came
   * home empty and there is nothing else to eat. See hunting.ts.
   */
  hunt: {
    kind: 'hunt',
    label: 'out after game',
    vigour: perDay(0.2),
    haste: 1.1,
    commit: days(1.2),
    beat: days(0.06),
    score: (s) => tripScore(s, 'hunt'),
    target: (s) => goodTarget(s, huntingGrounds(s.sim, s.agent.pos), 0.5) ?? s.sim.world.randomLand(s.sim.rng),
    effect: (s, arrived) => tripEffect(s, arrived, 'hunt'),
  },

  /** Fishing from a shore. Slower, safer, and just as much in the lap of luck. */
  fish: {
    kind: 'fish',
    label: 'fishing',
    vigour: perDay(0.1),
    haste: 1,
    commit: days(1.2),
    beat: days(0.07),
    score: (s) => tripScore(s, 'fish'),
    target: (s) => goodTarget(s, fishingSpots(s.sim, s.agent.pos), 0.5) ?? s.sim.world.nearestShore(s.agent.pos),
    effect: (s, arrived) => tripEffect(s, arrived, 'fish'),
  },

  // --------------------------------------------------- set from outside, not chosen

  /** The congregation, doing the thing together. Set by updateRites, never scored. */
  rite: {
    kind: 'rite',
    label: 'keeping the rite',
    vigour: 0,
    haste: 1,
    commit: days(1),
    beat: days(0.15),
    score: () => 0,
    target: (s) => (s.religion ? { ...s.religion.holySite } : null),
    effect: () => NO_EFFECT,
  },

  /** The fallback shape of a turn with nothing in it. */
  wander: {
    kind: 'wander',
    label: 'wandering',
    vigour: 0,
    haste: 1,
    commit: days(0.6),
    beat: days(0.2),
    score: () => 0,
    target: (s) => wanderTarget(s),
    effect: (s, arrived) => (arrived ? [{ t: 'go', who: s.agent.id, to: wanderTarget(s) }] : NO_EFFECT),
  },
};

export const ACTION_KINDS = Object.keys(ACTIONS) as ActionKind[];

/** Food in the communal store, of any kind. */
function stored(s: Situation): number {
  return s.sim.store.grain + s.sim.store.meat;
}

/**
 * How much a Vesk wants to go out after game or fish right now.
 *
 * Three parts. Want: an empty meat store pulls hunters out, a full one leaves
 * them home. Spare: like any work it needs a fed, rested body - except that
 * hunger is also a *reason* to go, so a hungry hunter goes anyway, harder when
 * the granary is empty too. And having just come back: a second trip the same
 * day happens, but it takes a reason - the first came home empty and there is
 * still nothing in the store - which is how hunting twice in a day comes about
 * on its own rather than being scheduled.
 */
function tripScore(s: Situation, kind: 'hunt' | 'fish'): number {
  if (s.night) return 0;
  const k = knack(s.agent, kind);
  if (k <= 0) return 0;
  const meat = s.sim.store.meat;
  // Meat is a supplement to the granary, not a replacement for it: a full
  // granary takes most of the urgency out of a hunt.
  const granary = s.sim.store.grain < 6 ? 1.3 : s.sim.store.grain < 25 ? 1 : 0.8;
  const want = (meat < 1.5 ? 1 : meat < 4 ? 0.55 : meat < 8 ? 0.25 : 0.08) * granary;
  const hungry = 1 - s.agent.needs.food;
  const lean = s.sim.store.grain < 3 ? 1.6 : 0.55;
  // Back from a good trip, they rest on it. Back empty-handed, there is no
  // reason to wait - except that it is a long walk and the light will not last.
  const trip = s.agent.trip;
  const since = s.tick - (trip?.last ?? -Infinity);
  const rested = trip && !trip.caught ? 0.6 : clamp01(since / days(0.35));
  const vigour = s.agent.needs.vigour < SPENT ? 0 : 1;
  // Somebody with any knack for it at all actually likes going: the ones who
  // hunt are hunters, not villagers who occasionally wander into the woods.
  const pref = (0.7 + k * 0.7) * (kind === 'fish' ? 0.9 : 1);
  /**
   * Home empty-handed, today, with the light still good and not much put by:
   * go back out. Nobody plans to hunt twice in a day - it is what an empty
   * morning does to somebody who needs the meat - which is exactly why the
   * second trip is the one that gets remembered when something goes wrong.
   */
  const emptyToday =
    trip &&
    !trip.caught &&
    (s.agent.today.counts[kind] ?? 0) >= 1 &&
    dayOf(trip.last) === dayOf(s.tick) &&
    s.hour < 0.62;
  const again = emptyToday ? (0.35 + hungry * 0.9) * clamp01(1 - meat / 5) * (0.5 + k * 0.5) : 0;
  return (
    vigour *
    pref *
    ((0.3 + s.spare * 0.7) * 1.05 * want * (0.3 + rested * 0.7) + hungry * hungry * 1.3 * lean + again)
  );
}

/**
 * One tick of a trip. Walking out is just walking; on arrival the wait begins,
 * the act is performed on its beat so the trip leaves a record in memory like
 * any other work, and when patience runs out it resolves.
 */
function tripEffect(s: Situation, arrived: boolean, kind: 'hunt' | 'fish'): Effect[] {
  if (!arrived) return NO_EFFECT;
  const trip = s.agent.trip;
  // A trip left half-done - they were called away - does not resume where it
  // stopped. Waiting starts again from now.
  if (!trip || trip.kind !== kind || trip.arrived === null || trip.arrived < s.agent.actionSince) {
    const [lo, hi] = PATIENCE[kind];
    return [
      { t: 'trip', who: s.agent.id, kind, patience: s.sim.rng.int(hi - lo) + lo },
      { t: 'do', who: s.agent.id, activity: kind, deliberate: true },
    ];
  }
  if (s.tick - trip.arrived >= trip.patience) return resolveTrip(s.sim, s.agent, kind);
  return onBeat(s, kind);
}

/**
 * A rough shape to the day, which only shows through when nothing is urgent.
 * A gentle thumb on the scale rather than a timetable - a hungry Vesk still eats
 * at midnight.
 */
function during(hour: number, from: number, to: number, weight: number): number {
  return hour >= from && hour < to ? weight : 0;
}

/** Everything the scores read, gathered once so no score has to go and look. */
interface VillageState {
  tick: number;
  ripe: Structure[];
  unfinished: Structure[];
  hasFields: boolean;
  coldFire: boolean;
}
const VILLAGE = new WeakMap<Simulation, VillageState>();

/**
 * One pass over the structures per tick, shared by every Vesk. Each score used
 * to go and look for itself, then each Vesk did the pass for itself; it is the
 * same village for all of them, and a field harvested earlier in the tick is
 * re-checked by the harvest itself, so nothing needs it fresher than this.
 */
function villageState(sim: Simulation): VillageState {
  const cached = VILLAGE.get(sim);
  if (cached && cached.tick === sim.tick) return cached;
  const ripe: Structure[] = [];
  const unfinished: Structure[] = [];
  let hasFields = false;
  let coldFire = false;
  for (const structure of sim.structures) {
    if (structure.kind === 'field') {
      hasFields = true;
      if (structure.stock >= 1) ripe.push(structure);
    } else if (structure.kind === 'house') {
      if (!isFinished(structure)) unfinished.push(structure);
    } else if (structure.kind === 'fire' && structure.stock < FIRE_WOOD * 0.5) {
      coldFire = true;
    }
  }
  const state = { tick: sim.tick, ripe, unfinished, hasFields, coldFire };
  VILLAGE.set(sim, state);
  return state;
}

export function situationOf(sim: Simulation, agent: Agent): Situation {
  const n = agent.needs;
  // Work needs a body that is fed, warm and rested.
  const spare =
    clamp01((Math.min(n.food, n.water, n.warmth) - 0.35) / 0.3) *
    (n.vigour < SPENT ? 0 : clamp01((n.vigour - SPENT) / 0.25));

  const { ripe, unfinished, hasFields, coldFire } = villageState(sim);

  return {
    sim,
    agent,
    tick: sim.tick,
    hour: timeOfDay(sim.tick),
    night: isNight(sim.tick),
    part: daypartOf(sim.tick),
    moon: moonPhase(sim.tick),
    view: dayView(agent, sim.tick),
    dread: dreadOf(agent),
    religion: agent.religionId ? sim.religions.get(agent.religionId) : undefined,
    spare,
    ripe,
    unfinished,
    coldFire,
    hasFields,
    tendSite: buildSite(sim, agent),
    escape: forbiddenEscape(sim, agent),
    beat: ACTIONS[agent.action].beat,
  };
}

export interface Decision {
  kind: ActionKind;
  score: number;
  /** Everything that was in the running, best first. Kept for the inspector. */
  ranked: { kind: ActionKind; score: number }[];
  /** What a rule they hold took away, and what it would have scored. See conduct.ts. */
  restrained: Restraint[];
  /** True when something they believe changed what came out on top. */
  swayed: boolean;
}

/**
 * Score every action and take the best.
 *
 * The whole of what used to be `chooseAction` - the urgency pass, the option
 * list, the three interrupts, the commitment check - is these fifteen lines,
 * because an action now knows how to want itself.
 */
export function decide(s: Situation): Decision {
  const ranked: { kind: ActionKind; score: number }[] = [];
  const restrained: Restraint[] = [];
  // What would have won had they believed nothing, so belief's hand in the
  // choice can be seen rather than assumed.
  let plain: ActionKind = 'idle';
  let plainScore = 0;
  for (const kind of ACTION_KINDS) {
    const raw = ACTIONS[kind].score(s);
    if (raw <= 0) continue;
    if (raw > plainScore) {
      plainScore = raw;
      plain = kind;
    }
    // Belief bends the score: a rule takes an act away, a rite about work makes
    // it more wanted in the circumstances it names.
    const score = shape(s, kind, raw, restrained);
    if (score > 0) ranked.push({ kind, score });
  }
  // A dozen entries, every Vesk, every turn: an insertion sort with no closure
  // is measurably cheaper than Array.sort here.
  for (let i = 1; i < ranked.length; i++) {
    const item = ranked[i];
    let j = i - 1;
    while (j >= 0 && ranked[j].score < item.score) {
      ranked[j + 1] = ranked[j];
      j--;
    }
    ranked[j + 1] = item;
  }
  const best = ranked[0] ?? { kind: 'idle' as ActionKind, score: 0.18 };
  if (ranked.length > 6) ranked.length = 6;
  return {
    kind: best.kind,
    score: best.score,
    ranked,
    restrained,
    swayed: plainScore > 0 && best.kind !== plain,
  };
}
