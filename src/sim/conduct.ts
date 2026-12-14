import { clamp01 } from './rng';
import { ACTIVITIES, FACETS } from './activities';
import { dayView } from './beliefs';
import { facetsFor, regionAt } from './context';
import {
  activitiesIn,
  countsIn,
  leaves,
  moonsIn,
  onOccasion,
  partsIn,
  satisfiedBy,
  skippedIn,
  PART_PHRASE,
  type DayView,
} from './terms';
import { days } from './time';
import { EVENTS, type ActionKind, type ActionRecord, type ActivityId, type Agent, type Belief, type EventKind, type FacetId, type Term } from './types';
import type { Effect } from './effects';
import type { Situation } from './actions';
import type { Simulation } from './sim';

/**
 * Belief, shown.
 *
 * Everything in beliefs.ts decides what a Vesk *thinks*. Nothing there changes
 * what they *do*, and for most of this project's life that was the gap: a
 * village could hold forty convictions and go about its day exactly as before,
 * so the only way to know anyone believed anything was to read it. This module
 * is the other half. Every belief maps onto something the figure visibly does
 * differently, and nothing here writes a sentence about it.
 *
 *   avoid, naming an act      they set off, stop, turn back (a balk), do something else
 *   avoid, at an hour/moon    they wait it out near home, and go when it passes
 *   avoid, an act + an omission  they do the omitted thing first, then the act
 *   do/prevent, with work     a rite kept at the edge of the work before starting it
 *   do/prevent, first thing   done on waking, before anything else
 *   a habit not kept today    unease; they go back and do it, or watch the sky
 *   the forbidden thing done  a freeze, a protective act, eyes on the sky, home
 *   any rite kept             a moment looking up afterwards
 *   do, about work            that work is done more, in the circumstances named -
 *                             which is the Skinner loop: more doing, more coincidence
 *
 * The rules are read generically. Nothing below enumerates belief shapes: a rule
 * is tested by asking whether *doing this act now* would satisfy its subject, with
 * the same matcher attribution uses, so a rule about hunting twice, hunting at
 * dusk, hunting under the dark moon, or hunting without the morning hum is
 * refused, waited out, or prepared for by the same few lines.
 */

// ------------------------------------------------------------------ vocabulary

/** The acts each piece of work records, as far as a belief is concerned. */
function actsOf(s: Situation, kind: ActionKind): readonly ActivityId[] {
  switch (kind) {
    case 'chop': return ['chop'];
    case 'build': return ['build'];
    case 'tend': return ['tend', 'sow'];
    case 'harvest': return ['harvest'];
    case 'haul': return ['haul'];
    case 'hunt': return ['hunt'];
    case 'fish': return ['fish'];
    case 'firewood': return ['firewood'];
    case 'drink': return ['drink', 'wash'];
    case 'forage': return s.sim.store.grain + s.sim.store.meat > 0.05 ? ['eat'] : ['forage'];
    case 'seek_brack': return ['lick'];
    case 'socialise': return ['talk'];
    default: return NONE;
  }
}
const NONE: readonly ActivityId[] = [];

/**
 * Acts that put you out in the world. A rule about an hour or a moon with no act
 * in it ("being out at dusk draws the storm") keeps them from all of these, and
 * from nothing done at home.
 */
const OUTDOOR = new Set<ActivityId>([
  'hunt', 'fish', 'chop', 'haul', 'tend', 'sow', 'harvest', 'forage', 'build', 'lick', 'drink', 'wash',
]);

/** What a piece of work yields or risks, for linking a rite about the outcome to the work. */
const TASK_OUTCOMES: Partial<Record<EventKind, readonly ActivityId[]>> = {
  catch: ['hunt', 'fish'],
  empty: ['hunt', 'fish'],
  injury: ['hunt', 'fish', 'chop', 'build'],
  bounty: ['tend', 'sow', 'harvest'],
  blight: ['tend', 'sow', 'harvest'],
  rain: ['sow', 'tend'],
};

/** Circumstances that belong to the place, not the person: unknowable until they are there. */
const SITE_FACETS = new Set<FacetId>(['near_home', 'near_water', 'in_woods', 'high_up', 'near_crops', 'near_holy', 'near_closed']);

/** Weather that a protective rite might be kept against before going out in it. */
const THREATS = new Set<EventKind>(['storm', 'lightning', 'hail', 'wind', 'frost']);

/** Acts that are kept by repeating them. Anxiety repeats them more. */
const REPEATED = new Set<ActivityId>(['clap', 'spin', 'chant', 'hum', 'kneel', 'whistle', 'stack', 'dance']);

/** Above this a pull is a need, and a need can outweigh a rule the way it outweighs a place. */
const NEED = 8;

const BALK_HOLD = days(0.05);
const FREEZE = days(0.035);
const RITE_BEAT = days(0.025);
const WATCH = days(0.08);
/** Once turned back from something, they do not keep re-enacting it every tick. */
const BALK_COOLDOWN = days(0.5);

// ------------------------------------------------------------------ bookkeeping

/**
 * Counters for the diagnostics and the test suite. Pure output: nothing reads
 * them back, and incrementing them consumes no randomness.
 */
export const conductStats = {
  balks: 0,
  waits: 0,
  taskRites: 0,
  taskRiteChances: 0,
  firstRites: 0,
  owedRites: 0,
  unease: 0,
  violations: 0,
  watches: 0,
  swayed: 0,
  devotions: 0,
  improvised: 0,
  practices: 0,
};

export function resetConductStats(): void {
  for (const k of Object.keys(conductStats) as (keyof typeof conductStats)[]) conductStats[k] = 0;
}

/** Whose current action was chosen because of something they believe. For measurement. */
const SWAYED = new WeakMap<Agent, boolean>();
export const isSwayed = (agent: Agent) => SWAYED.get(agent) === true;

/** Rules already reacted to having been broken, per day, so one violation is one reaction. */
const REACTED = new WeakMap<Agent, { day: number; ids: Set<string> }>();
/** Habits already noticed missing, per day. */
const MISSED = new WeakMap<Agent, { day: number; acts: Set<ActivityId> }>();
/** The last day whose omissions were reckoned up. */
const RECKONED = new WeakMap<Agent, number>();

/** True while transgress() is deliberately breaking a rule: defiance is not an accident. */
let defiant = false;
export function defying<T>(fn: () => T): T {
  defiant = true;
  try {
    return fn();
  } finally {
    defiant = false;
  }
}

// ------------------------------------------------------------- reading a rule

interface Lens {
  avoid: Belief[];
  favour: Belief[];
  needsFacets: boolean;
  facets: FacetId[] | null;
  region: number;
}


/** The beliefs that bear on choosing, gathered once per turn. Null when none do. */
function lensOf(s: Situation): Lens | null {
  const cached = s.lens as Lens | null | undefined;
  if (cached !== undefined) return cached;
  const avoid: Belief[] = [];
  const favour: Belief[] = [];
  let needsFacets = false;
  for (const b of s.agent.beliefs) {
    if (b.mode === 'avoid' && b.confidence >= 0.3) avoid.push(b);
    else if (b.mode === 'do' && b.confidence >= 0.35 && EVENTS[b.outcome].valence > 0) favour.push(b);
    else continue;
    if (leaves(b.subject).some((l) => l.t === 'facet')) needsFacets = true;
  }
  const lens = avoid.length || favour.length
    ? { avoid, favour, needsFacets, facets: null, region: regionAt(s.sim, s.agent.pos) }
    : null;
  s.lens = lens;
  return lens;
}

/**
 * The occasion that starting `activity` now would be: its bout, its hour, its
 * moon, its place in the day. Built so a rule can be asked "would this break
 * you?" with exactly the matcher that formed it.
 */
function hypothetical(s: Situation, lens: Lens, kind: ActionKind, activity: ActivityId): { record: ActionRecord; view: DayView } {
  const agent = s.agent;
  // Where they will be standing is not known until they get there, so only the
  // circumstances they carry with them - company, weather, hunger, the hour -
  // are read now. A rule about doing it by the water is tested on arrival.
  if (lens.needsFacets && !lens.facets) lens.facets = facetsFor(s.sim, agent).filter((f) => !SITE_FACETS.has(f));
  const counts = s.view.counts;
  // Carrying on with a bout already under way is not starting another one.
  const continuing = agent.action === kind && (agent.today.lastTick[activity] ?? -Infinity) >= agent.actionSince;
  const n = (counts[activity] ?? 0) + (continuing ? 0 : 1);
  const bouts = agent.today.bouts;
  const record: ActionRecord = {
    tick: s.tick,
    activity,
    facets: lens.facets ?? [],
    region: lens.region,
    near: [],
    pos: agent.pos,
    deliberate: true,
    bout: Math.max(1, n),
    daypart: s.part,
    day: agent.today.day,
    moon: s.moon,
    firstToday: s.view.first === null || (s.view.first === activity && n <= 1),
    prev: bouts.length ? bouts[bouts.length - 1].activity : null,
  };
  const view: DayView = {
    counts: { ...counts, [activity]: Math.max(1, n) },
    first: s.view.first ?? activity,
    overdue: s.view.overdue,
  };
  return { record, view };
}

/** Does this rule name an act - and if so, is it this one? */
function bearsOn(subject: Term, activity: ActivityId): boolean {
  let namesAny = false;
  for (const l of leaves(subject)) {
    if (l.t === 'act' || l.t === 'count' || l.t === 'first') {
      namesAny = true;
      if (l.activity === activity) return true;
    }
  }
  return !namesAny && OUTDOOR.has(activity);
}

/** A rule about ground or people is walked around, not refused; that is routing's job. */
function onlyGroundOrPeople(subject: Term): boolean {
  let other = false;
  let ground = false;
  for (const l of leaves(subject)) {
    if (l.t === 'place' || l.t === 'person') ground = true;
    else other = true;
  }
  return ground && !other;
}

function satisfies(subject: Term, agent: Agent, record: ActionRecord, view: DayView, nowView: DayView): boolean {
  if (subject.t === 'with' || subject.t === 'then') {
    return satisfiedBy(subject, [...agent.log, record], view) && !satisfiedBy(subject, agent.log, nowView);
  }
  return onOccasion(subject, record, view);
}

export type Reason = 'count' | 'hour' | 'moon' | 'never';

export interface Restraint {
  kind: ActionKind;
  activity: ActivityId;
  reason: Reason;
  belief: Belief;
  /** What it scored before the rule took it away. */
  raw: number;
}

interface Breach {
  belief: Belief;
  reason: Reason | 'owed';
  owed: ActivityId[];
}

/** The strongest rule that starting this act now would break, if any. */
function breach(s: Situation, lens: Lens, kind: ActionKind, activity: ActivityId): Breach | null {
  let found: Breach | null = null;
  let hypo: { record: ActionRecord; view: DayView } | null = null;
  for (const b of lens.avoid) {
    if (onlyGroundOrPeople(b.subject) || !bearsOn(b.subject, activity)) continue;
    // A rule that is nothing but a habit owed is kept by keeping the habit, and
    // the omission pass looks after it - unless it is about going out without it.
    hypo ??= hypothetical(s, lens, kind, activity);
    if (!satisfies(b.subject, s.agent, hypo.record, hypo.view, s.view)) continue;
    if (found && found.belief.confidence >= b.confidence) continue;
    const owed = skippedIn(b.subject);
    const reason: Breach['reason'] = owed.length
      ? 'owed'
      : countsIn(b.subject).length
        ? 'count'
        : partsIn(b.subject).length
          ? 'hour'
          : moonsIn(b.subject).length
            ? 'moon'
            : 'never';
    found = { belief: b, reason, owed };
  }
  return found;
}

/**
 * How a belief bends one action's score, before anything is chosen.
 *
 * A prohibition takes the act away (and leaves a note of what it took, so the
 * chooser can show the refusal). A rite about work makes that work more wanted
 * when the circumstances it names hold - the Skinner loop.
 */
export function shape(s: Situation, kind: ActionKind, score: number, restrained: Restraint[]): number {
  if (score <= 0) return score;
  const lens = lensOf(s);
  if (!lens) return score;
  const acts = actsOf(s, kind);
  if (!acts.length) return score;

  let out = score;
  for (const activity of acts) {
    if (lens.avoid.length) {
      const found = breach(s, lens, kind, activity);
      if (found && found.reason !== 'owed') {
        const strength = found.belief.confidence * (0.5 + s.agent.traits.piety);
        // Need can outweigh a rule, the way it outweighs dread of a place. A
        // mild one loses to thirst; a deep one does not.
        if (score >= NEED && strength < 0.9) continue;
        restrained.push({ kind, activity, reason: found.reason, belief: found.belief, raw: score });
        out = Math.min(out, score * clamp01(1 - strength * 2.5));
        continue;
      }
    }
    for (const b of lens.favour) {
      if (!activitiesIn(b.subject).includes(activity) && !leaves(b.subject).some((l) => l.t === 'first' && l.activity === activity)) continue;
      const { record, view } = hypothetical(s, lens, kind, activity);
      if (!satisfies(b.subject, s.agent, record, view, s.view)) continue;
      out = Math.max(out, score * (1 + 0.7 * b.confidence));
    }
  }
  return out;
}

// ------------------------------------------------------------------- choosing

const refusal = (r: Restraint, s: Situation): string => {
  switch (r.reason) {
    case 'count': {
      const n = countsIn(r.belief.subject).find((c) => c.activity === r.activity)?.n ?? 2;
      return n <= 2 ? 'Not twice.' : 'Not a third time.';
    }
    case 'hour':
      return `Not ${PART_PHRASE[s.part]}.`;
    case 'moon':
      return 'Not under this moon.';
    default: {
      const facet = leaves(r.belief.subject).find((l) => l.t === 'facet');
      return facet && facet.t === 'facet'
        ? `No ${ACTIVITIES[r.activity].gerund} ${FACETS[facet.facet].phrase}.`
        : `No ${ACTIVITIES[r.activity].gerund}.`;
    }
  }
};

function nearHome(sim: Simulation, agent: Agent): { x: number; y: number } {
  const house = agent.homeId ? sim.structures.find((x) => x.id === agent.homeId) : null;
  const at = house ?? { pos: agent.home };
  return {
    x: at.pos.x + (sim.rng.next() - 0.5) * 2.4,
    y: at.pos.y + (sim.rng.next() - 0.5) * 2.4,
  };
}

/** Standing where they are: mid-balk, frozen after a violation, mid-rite in place, or waiting at home. */
export function rooted(sim: Simulation, agent: Agent): boolean {
  if ((agent.stillUntil ?? 0) > sim.tick) return true;
  if (agent.rite?.here && agent.rite.then === agent.action) return true;
  return false;
}

/**
 * Before the ordinary chooser runs: is something they believe holding them
 * where they are? Returns true if the turn's choice is already made.
 */
export function holding(sim: Simulation, agent: Agent, decision: { score: number; restrained: Restraint[] }): boolean {
  const urgent = decision.score >= NEED;
  if (urgent) {
    agent.stillUntil = 0;
    agent.waiting = null;
    return false;
  }
  if ((agent.stillUntil ?? 0) > sim.tick) return true;
  if (agent.rite && agent.rite.then === agent.action && sim.tick <= agent.rite.until) return true;

  const waiting = agent.waiting;
  if (waiting) {
    const still = decision.restrained.find((r) => r.activity === waiting.activity && (r.reason === 'hour' || r.reason === 'moon'));
    const tired = sim.tick - waiting.since > (waiting.reason === 'moon' ? days(0.5) : days(0.7));
    // Something else they want more than the thing they are waiting to do.
    const outbid = still && decision.score > still.raw * 0.9;
    if (!still || tired || outbid) {
      agent.waiting = null;
      return false;
    }
    if (agent.action !== 'idle') {
      agent.action = 'idle';
      agent.target = nearHome(sim, agent);
      agent.actionSince = sim.tick;
    }
    agent.commitUntil = sim.tick + days(0.1);
    return true;
  }
  return false;
}

/**
 * After the chooser has ranked everything: did a rule take away what they would
 * otherwise have done, or what they were already on their way to do? Then show
 * it - a refusal, or waiting it out - and return true.
 */
export function refuse(sim: Simulation, agent: Agent, s: Situation, decision: { kind: ActionKind; score: number; restrained: Restraint[] }): boolean {
  // A rule too weak to take the act away is not a refusal: they do it anyway,
  // and the reaction to having done it comes afterwards (see afterPerform).
  const restrained = decision.restrained.filter((r) => r.kind !== decision.kind);
  if (!restrained.length) return false;
  const heading = restrained.find((r) => r.kind === agent.action) ?? null;
  let winner: Restraint | null = null;
  for (const r of restrained) if (!winner || r.raw > winner.raw) winner = r;
  const wouldWin = winner && winner.raw > decision.score ? winner : null;
  const r = heading ?? wouldWin;
  if (!r) return false;

  // One refusal per rule per stretch, not one per act it happens to cover: a
  // rule about the hour turns them back from the woods once, and then they
  // simply do not go - they do not stage a fresh refusal for every errand.
  const recent =
    agent.balked &&
    (agent.balked.activity === r.activity || agent.balked.rule === r.belief.id) &&
    sim.tick - agent.balked.tick < BALK_COOLDOWN;
  const waitable = (r.reason === 'hour' || r.reason === 'moon') && (wouldWin === r || heading === r);

  if (!recent || heading) {
    agent.balked = { activity: r.activity, tick: sim.tick, rule: r.belief.id };
    agent.feel = { kind: 'balk', until: sim.tick + days(0.12) };
    agent.says = { text: refusal(r, s), until: sim.tick + days(0.12) };
    agent.stillUntil = sim.tick + BALK_HOLD;
    conductStats.balks += 1;
  }
  agent.action = 'idle';
  agent.target = null;
  agent.actionSince = sim.tick;
  agent.commitUntil = sim.tick + BALK_HOLD;
  agent.rite = null;
  SWAYED.set(agent, true);

  if (waitable && !agent.waiting) {
    agent.waiting = { activity: r.activity, reason: r.reason as 'hour' | 'moon', since: sim.tick };
    conductStats.waits += 1;
  }
  return true;
}

/**
 * They have just set out on something. If they keep a rite for it, or owe a
 * habit before it, the rite goes first.
 */
export function onStart(sim: Simulation, agent: Agent, kind: ActionKind, s: Situation, swayed: boolean): void {
  SWAYED.set(agent, swayed);
  if (swayed) conductStats.swayed += 1;
  agent.rite = null;
  const acts = actsOf(s, kind);
  if (!acts.length || !agent.beliefs.length) return;
  const activity = acts[0];

  // Owed: "going out without the hum draws the empty net" - so, the hum first.
  const lens = lensOf(s);
  if (lens?.avoid.length) {
    const found = breach(s, lens, kind, activity);
    if (found?.reason === 'owed') {
      const owed = found.owed.filter((a) => !ACTIVITIES[a].work && !agent.today.counts[a]);
      if (owed.length) {
        begin(sim, agent, found.belief, owed, kind, false, 'owed');
        conductStats.owedRites += 1;
        return;
      }
    }
  }

  if (!ACTIVITIES[activity].work) return;
  const rite = taskRite(sim, agent, activity);
  if (!rite) {
    improvise(sim, agent, activity, kind);
    return;
  }
  conductStats.taskRiteChances += 1;
  // Kept most of the time by somebody who is sure of it, not every time by anyone.
  if (!sim.rng.chance(clamp01(0.4 + rite.belief.confidence * 0.8))) return;
  begin(sim, agent, rite.belief, rite.acts, kind, false, 'task');
  conductStats.taskRites += 1;
}

/**
 * Nerves before uncertain work.
 *
 * Somebody who has been hurt, or come home empty, or is simply frightened, does
 * not walk straight back out to the same work. They do something first - a
 * gesture, usually one they hardly ever make, because what they usually do has
 * plainly not been keeping them safe. Nothing is believed yet. But the gesture
 * now sits immediately before the work in their memory, and if the trip comes
 * good, that is exactly the shape a pre-task rite is learned from. This is the
 * stress-to-ritual effect (Keinan; Lang et al.) doing the work of genesis: most
 * rites are improvised under nerves before anybody holds a reason for them.
 */
function improvise(sim: Simulation, agent: Agent, activity: ActivityId, kind: ActionKind): void {
  const risky = activity === 'hunt' || activity === 'fish' || activity === 'chop' || activity === 'build';
  if (!risky) return;
  const feared = agent.dread && (TASK_OUTCOMES[agent.dread.outcome]?.includes(activity) || THREATS.has(agent.dread.outcome));
  const stung = (activity === 'hunt' || activity === 'fish') && agent.trip && !agent.trip.caught && sim.tick - agent.trip.last < days(1.5);
  if (!feared && !stung) return;
  const nerves = clamp01(agent.traits.anxiety * 0.7 + (feared ? 0.35 : 0) + (1 - agent.needs.safety) * 0.4);
  if (!sim.rng.chance(nerves * 0.75)) return;
  const options = agent.habits.filter((h) => !ACTIVITIES[h].work);
  if (!options.length) return;
  const act = sim.rng.weighted(options, (h) => 1 / (1 + (agent.experience.activities[h] ?? 0) * 0.3)) ?? options[0];
  begin(sim, agent, null, [act], kind, false, 'task');
  conductStats.improvised += 1;
}

/** The rite they keep before this work, if any. */
function taskRite(sim: Simulation, agent: Agent, activity: ActivityId): { belief: Belief; acts: ActivityId[] } | null {
  let best: { belief: Belief; acts: ActivityId[] } | null = null;
  let bestScore = 0;
  for (const b of agent.beliefs) {
    if (b.mode === 'avoid' || b.confidence < 0.35) continue;
    const all = activitiesIn(b.subject);
    const ritual = all.filter((a) => !ACTIVITIES[a].work);
    if (!ritual.length) continue;
    let relevance = 0;
    if (all.includes(activity)) relevance = 1;
    else if (TASK_OUTCOMES[b.outcome]?.includes(activity)) relevance = 0.9;
    else if (b.evidence?.some((e) => e.act === activity || e.recent?.some((x) => x.activity === activity))) relevance = 0.7;
    else if (b.mode === 'prevent' && THREATS.has(b.outcome) && OUTDOOR.has(activity) && (agent.dread || agent.traits.anxiety > 0.6)) relevance = 0.4;
    if (!relevance) continue;
    // Already done it lately: the rite is fresh, no need to keep it again.
    if (ritual.every((a) => (agent.today.lastTick[a] ?? -Infinity) >= sim.tick - days(0.1))) continue;
    const score = relevance * b.confidence;
    if (score > bestScore) {
      bestScore = score;
      best = { belief: b, acts: ritual };
    }
  }
  return best;
}

/**
 * Anxiety makes a rite more exact and longer: three claps become five. Measured
 * in people and in the lab - ritual rigidity rises with stress and lost control.
 */
function rigid(agent: Agent, acts: ActivityId[]): ActivityId[] {
  const strain = clamp01(agent.traits.anxiety * 0.6 + (agent.dread ? 0.4 : 0) + (1 - agent.needs.safety) * 0.5);
  const reps = 3 + Math.round(strain * 2);
  const out: ActivityId[] = [];
  for (const act of acts) {
    const n = REPEATED.has(act) ? reps : strain > 0.7 ? 2 : 1;
    for (let i = 0; i < n && out.length < 8; i++) out.push(act);
  }
  return out;
}

/**
 * A copied way of setting out (observe.ts), kept as a rite: at the edge of the
 * grounds, in order, the same way a believed pre-task rite is kept - so what
 * was picked up by watching is itself something the next person can watch.
 * Returns false if they are already in the middle of a rite.
 */
export function keepPractice(sim: Simulation, agent: Agent, acts: ActivityId[], kind: ActionKind): boolean {
  if (agent.rite || !acts.length) return false;
  begin(sim, agent, null, acts, kind, false, 'task');
  conductStats.practices += 1;
  return true;
}

function begin(
  sim: Simulation,
  agent: Agent,
  belief: Belief | null,
  acts: ActivityId[],
  then: ActionKind,
  here: boolean,
  why: NonNullable<Agent['rite']>['why'],
): void {
  agent.rite = {
    beliefId: belief?.id ?? '',
    acts: rigid(agent, acts),
    step: 0,
    then,
    until: sim.tick + days(here ? 0.25 : 0.6),
    here,
    at: -Infinity,
    why,
  };
}

// --------------------------------------------------------------------- doing

/**
 * One tick of conduct, in place of the action's own effect. Null means carry on
 * with the action as normal; an array (usually empty) means this tick belongs to
 * something they believe - a rite being kept, a refusal, a wait.
 */
export function conductEffect(sim: Simulation, agent: Agent, arrived: boolean): Effect[] | null {
  if ((agent.stillUntil ?? 0) > sim.tick) return [];

  const rite = agent.rite;
  if (rite) {
    if (rite.then !== agent.action || sim.tick > rite.until) {
      agent.rite = null;
      return null;
    }
    if (!rite.here && !arrived) return null;
    if (sim.tick - (rite.at ?? -Infinity) < RITE_BEAT) return [];
    if (rite.step >= rite.acts.length) {
      agent.rite = null;
      lookUp(sim, agent, rite.why === 'undo' ? days(0.3) : WATCH, rite.why === 'undo' || rite.why === 'task');
      return [];
    }
    const act = rite.acts[rite.step];
    rite.step += 1;
    rite.at = sim.tick;
    return [{ t: 'do', who: agent.id, activity: act, deliberate: true }];
  }

  // Waiting near home, and there: stand, and look at the light now and then.
  if (agent.waiting && arrived) {
    if (sim.rng.chance(0.004)) lookUp(sim, agent, days(0.05));
    return [];
  }
  return null;
}

/** When each Vesk last stood and watched the sky, so it stays an occasion. */
const LOOKED = new WeakMap<Agent, number>();
/** A glance at the sky is a thing done after something, not a tic: about twice a day at most. */
const LOOK_GAP = days(0.4);

function lookUp(sim: Simulation, agent: Agent, ticks: number, force = false): void {
  if (agent.feel && agent.feel.kind !== 'watch' && agent.feel.until > sim.tick) return;
  const last = LOOKED.get(agent);
  if (!force && last !== undefined && sim.tick - last < LOOK_GAP) return;
  LOOKED.set(agent, sim.tick);
  agent.feel = { kind: 'watch', until: sim.tick + ticks };
  conductStats.watches += 1;
}

/** When each Vesk last made a whole rite of it at a loose end. */
const DEVOTED = new WeakMap<Agent, number>();
/**
 * A rite kept properly - the whole thing, in order, repeated - is an occasion,
 * a few times a day at most. Without a gap an anxious believer at a loose end
 * ran their rite back to back from morning to night, which read as a machine
 * stuck on one gesture rather than as somebody who believes something.
 */
const DEVOTION_GAP = days(0.3);

/** Called from gesture() after a rite act is kept in passing, outside any task. */
export function keptRite(sim: Simulation, agent: Agent, belief: Belief): boolean {
  conductStats.devotions += 1;
  // At a loose end, they make a proper thing of it: the whole rite, in order,
  // repeated as their nerves require, and then a look at the sky.
  const last = DEVOTED.get(agent);
  const due = last === undefined || sim.tick - last >= DEVOTION_GAP;
  if (due && !agent.rite && (agent.action === 'idle' || agent.action === 'wander' || agent.action === 'socialise')) {
    const acts = activitiesIn(belief.subject).filter((a) => !ACTIVITIES[a].work);
    if (acts.length) {
      DEVOTED.set(agent, sim.tick);
      begin(sim, agent, belief, acts, agent.action, true, 'devotion');
      return true;
    }
  }
  lookUp(sim, agent, WATCH);
  return false;
}

// -------------------------------------------------------- the shape of a day

/**
 * Called every turn, before choosing. First-thing rites, habits gone unkept,
 * and the reckoning for yesterday's omissions.
 */
export function daily(sim: Simulation, agent: Agent, s: Situation): void {
  if (!agent.beliefs.length && !Object.keys(agent.routine).length) return;
  reckon(sim, agent);
  if (agent.rite || s.night || agent.action === 'stray' || agent.action === 'flee') return;
  if (agent.action === 'rest' && agent.target === null) return;

  // First thing: a rite they keep on waking goes before anything else.
  if (s.view.first === null) {
    for (const b of agent.beliefs) {
      if (b.mode === 'avoid' || b.confidence < 0.35) continue;
      const first = leaves(b.subject).find((l) => l.t === 'first');
      if (!first || first.t !== 'first' || ACTIVITIES[first.activity].work) continue;
      begin(sim, agent, b, [first.activity], agent.action, true, 'first');
      conductStats.firstRites += 1;
      return;
    }
  }

  // A habit not kept by the usual hour. Checked a few times an hour, not every tick.
  if ((sim.tick + hashOf(agent.id)) % 24 !== 0) return;
  const owed = owedActs(agent);
  if (!owed.size) return;
  const today = agent.today.day;
  let missed = MISSED.get(agent);
  if (!missed || missed.day !== today) {
    missed = { day: today, acts: new Set() };
    MISSED.set(agent, missed);
  }
  for (const act of owed) {
    if (!s.view.overdue.has(act) || missed.acts.has(act)) continue;
    missed.acts.add(act);
    agent.feel = { kind: 'unease', until: sim.tick + days(0.2) };
    conductStats.unease += 1;
    // Go back and do it, unless what they are doing will not wait.
    if (!ACTIVITIES[act].work && agent.action !== 'rite' && agent.action !== 'proselytise') {
      begin(sim, agent, owingBelief(agent, act), [act], agent.action, true, 'owed');
      conductStats.owedRites += 1;
    }
    return;
  }
}

/** The acts they would be uneasy to let a day pass without. */
function owedActs(agent: Agent): Set<ActivityId> {
  const out = new Set<ActivityId>();
  for (const b of agent.beliefs) {
    if (b.confidence < 0.3) continue;
    if (b.mode === 'avoid') for (const a of skippedIn(b.subject)) out.add(a);
    else {
      // A rite they keep, kept so often it has become a habit.
      for (const a of activitiesIn(b.subject)) {
        if (!ACTIVITIES[a].work && (agent.routine[a] ?? 0) >= 0.6) out.add(a);
      }
    }
  }
  return out;
}

function owingBelief(agent: Agent, act: ActivityId): Belief | null {
  return (
    agent.beliefs.find((b) => skippedIn(b.subject).includes(act)) ??
    agent.beliefs.find((b) => activitiesIn(b.subject).includes(act)) ??
    null
  );
}

/**
 * A day ended with something owed left undone. They wake frightened of what the
 * rule said would come - which changes how they behave all day, and, if it does
 * not come, gives whatever they did in the meantime the credit.
 */
function reckon(sim: Simulation, agent: Agent): void {
  const yesterday = agent.yesterday;
  if (!yesterday || RECKONED.get(agent) === yesterday.day) return;
  RECKONED.set(agent, yesterday.day);
  for (const b of agent.beliefs) {
    if (b.mode !== 'avoid' || b.confidence < 0.35) continue;
    const owed = skippedIn(b.subject);
    if (!owed.length || owed.some((a) => yesterday.counts[a])) continue;
    if (!agent.dread) {
      agent.dread = { outcome: b.outcome, until: sim.tick + days(0.8 + agent.traits.anxiety), since: sim.tick };
    }
    lookUp(sim, agent, days(0.15));
    return;
  }
}

// --------------------------------------------------------------- violations

/**
 * They have just done something, and it is something their own rule forbids:
 * swept into it by others, or driven to it by need. A freeze, a protective act
 * if they have one, eyes on the sky, and home.
 */
export function afterPerform(sim: Simulation, agent: Agent, activity: ActivityId): void {
  if (defiant || !agent.beliefs.length || activity === 'rest') return;
  const view = dayView(agent, sim.tick);
  const record = agent.log[agent.log.length - 1];
  if (!record || record.activity !== activity) return;

  for (const b of agent.beliefs) {
    if (b.mode !== 'avoid' || b.confidence * (0.5 + agent.traits.piety) < 0.3) continue;
    if (onlyGroundOrPeople(b.subject) || !bearsOn(b.subject, activity)) continue;
    const s = b.subject;
    const broken = s.t === 'with' || s.t === 'then' ? satisfiedBy(s, agent.log, view) : onOccasion(s, record, view);
    if (!broken) continue;

    let reacted = REACTED.get(agent);
    if (!reacted || reacted.day !== agent.today.day) {
      reacted = { day: agent.today.day, ids: new Set() };
      REACTED.set(agent, reacted);
    }
    if (reacted.ids.has(b.id)) continue;
    reacted.ids.add(b.id);
    react(sim, agent, b);
    return;
  }
}

function react(sim: Simulation, agent: Agent, broken: Belief): void {
  conductStats.violations += 1;
  agent.stillUntil = sim.tick + FREEZE;
  agent.feel = { kind: 'watch', until: sim.tick + days(0.3) };

  // What might undo it: the thing they went without, a rite against the same
  // disaster, any protective rite at all, or the oldest gesture they have.
  const owed = skippedIn(broken.subject).filter((a) => !ACTIVITIES[a].work);
  const ward =
    agent.beliefs.find((b) => b.mode === 'prevent' && b.outcome === broken.outcome) ??
    agent.beliefs.find((b) => b.mode === 'prevent');
  const wardActs = ward ? activitiesIn(ward.subject).filter((a) => !ACTIVITIES[a].work) : [];
  const fallback = agent.habits.find((h) => h === 'kneel' || h === 'ash' || h === 'offer' || h === 'touchtree') ?? 'kneel';
  const acts = owed.length ? owed : wardActs.length ? wardActs : [fallback];

  // Then home, quickly, and the rite first where they stand.
  agent.action = 'flee';
  agent.target = nearHome(sim, agent);
  agent.actionSince = sim.tick;
  agent.commitUntil = sim.tick + days(0.25);
  begin(sim, agent, ward ?? broken, acts, 'flee', true, 'undo');
  if (!agent.dread) {
    agent.dread = { outcome: broken.outcome, until: sim.tick + days(0.6 + agent.traits.anxiety), since: sim.tick };
  }
}

function hashOf(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return Math.abs(h);
}

