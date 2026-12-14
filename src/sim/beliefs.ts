import { clamp, clamp01, dist, nextId, type Rng } from './rng';
import {
  DAYPARTS,
  TICKS_PER_DAY,
  dayOf,
  daypartOf,
  days,
  moonPhase,
  perDay,
  timeOfDay,
  type Daypart,
  type MoonPhase,
} from './time';
import { REGION_COUNT } from './context';
import { credit } from './trust';
import { ACTIVITIES, ACTIVITY_IDS, FACETS, novelty } from './activities';
import {
  MOON_PHRASE,
  PART_PHRASE,
  actTerm,
  activitiesIn,
  compose,
  countTerm,
  countsIn,
  facetTerm,
  facetsIn,
  firstTerm,
  leaves,
  moonTerm,
  moonsIn,
  onOccasion,
  pairTerm,
  partsIn,
  peopleIn,
  phraseOf,
  placeTerm,
  regionsIn,
  sameTerm,
  satisfiedBy,
  simplify,
  skipTerm,
  skippedIn,
  termKey,
  timeTerm,
  valid,
  type DayView,
  type TermContext,
} from './terms';
import {
  EVENTS,
  PERSONAL_EVENTS,
  type ActionRecord,
  type ActivityId,
  type Agent,
  type Belief,
  type Bout,
  type ChronicleKind,
  type DayMemory,
  type EventKind,
  type Evidence,
  type FacetId,
  type Hunch,
  type SimParams,
  type Term,
  type WorldEvent,
} from './types';

/**
 * Everything beliefs.ts needs from the simulation, passed in rather than
 * imported, so this module stays independent and testable.
 */
export interface BeliefContext extends TermContext {
  tick: number;
  rng: Rng;
  params: SimParams;
  agents: Agent[];
  deityNameOf(id: string | null): string | null;
  ensureDeity(agent: Agent, event: WorldEvent, salience: number): string | null;
  note(kind: ChronicleKind, text: string): void;
  regionOf(pos: { x: number; y: number }): number;
  entrenchmentOf(agent: Agent, belief: Belief): number;
  onFormed(agent: Agent, belief: Belief, event: WorldEvent): void;
  /**
   * A failed rite was explained by making it more exact. Optional so isolated
   * tests need not supply it; the simulation chronicles it.
   */
  onRefined?(agent: Agent, belief: Belief, added: Term): void;
  /**
   * A committed believer met a failure and dug in rather than doubting
   * (Festinger). Optional; the simulation sends them out to tell people.
   */
  onDoubleDown?(agent: Agent, belief: Belief): void;
}

/**
 * How many convictions one head holds at once.
 *
 * Was eight, and every Vesk sat pinned at it, which meant a belief was something
 * everybody had several of and nobody acted on. A handful is what a person can
 * actually keep in mind and keep to; past that, holding another is a cost (see
 * `BUDGET` in `crystallise`).
 */
export const MAX_BELIEFS = 5;

/** What you would do *at* somebody you had decided was behind the weather. */
const PERSON_RITES: ActivityId[] = ['kneel', 'offer', 'chant', 'silence', 'ochre'];

const PERSON_WEIGHT = 2.0;

// ---------------------------------------------------------------- phrasing

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** How an outcome is named inside a rule, where the event label would not read. */
const OUTCOME_NOUN: Partial<Record<EventKind, string>> = {
  catch: 'a good catch',
  empty: 'empty hands',
  injury: 'injury',
};
export const outcomeNoun = (kind: EventKind) => OUTCOME_NOUN[kind] ?? EVENTS[kind].label.toLowerCase();

/** Renders a belief the way its holder would say it out loud. */
export function beliefText(belief: Belief, deity: string | null, ctx: TermContext): string {
  const subject = phraseOf(belief.subject, ctx);
  const what = outcomeNoun(belief.outcome);

  switch (belief.mode) {
    case 'avoid':
      return deity
        ? `${cap(subject)} angers ${deity}, who answers with ${what}.`
        : `${cap(subject)} draws ${what}. Nobody does it.`;
    case 'prevent':
      return deity
        ? `${cap(subject)} keeps ${deity} from sending ${what}.`
        : `${cap(subject)} keeps ${what.startsWith('a ') || what === 'injury' || what === 'empty hands' ? '' : 'the '}${what} off.`;
    default:
      return deity
        ? `${deity} sends ${what} to those who keep to ${subject}.`
        : `${cap(subject)} brings ${what}.`;
  }
}

/** The same belief as a clause, for splicing into a longer sentence. */
export function beliefClause(belief: Belief, deity: string | null, ctx: TermContext): string {
  const subject = phraseOf(belief.subject, ctx);
  const what = outcomeNoun(belief.outcome);

  switch (belief.mode) {
    case 'avoid':
      return deity ? `${subject} angers ${deity}, who sends ${what}` : `${subject} draws ${what}`;
    case 'prevent':
      return deity ? `${subject} holds ${deity} back from ${what}` : `${subject} keeps ${what} off`;
    default:
      return deity
        ? `${deity} sends ${what} to those who keep to ${subject}`
        : `${subject} brings ${what}`;
  }
}

// ---------------------------------------------------------------- the day

/**
 * How long a pause still counts as the same stretch of work.
 *
 * Work records a beat every few dozen ticks, so "hunting twice in a day" cannot
 * mean two records - it means two *trips*. A record continues the current bout
 * if this activity was recorded within this many ticks and, for deliberate work,
 * the Vesk has not set out on something else since. Comfortably longer than the
 * slowest beat (sleep, at a fifth of a day).
 */
export const BOUT_GAP = days(0.22);

export function freshDay(day: number): DayMemory {
  return {
    day,
    bouts: [],
    counts: {},
    first: null,
    lastTick: {},
    lastDeliberate: null,
    lastDeliberateTick: -Infinity,
  };
}

/** How far through a Vesk's day it is, 0 at the small-hours boundary `dayOf` uses. */
const hourOfDay = (tick: number) => (timeOfDay(tick) - 0.2 + 1) % 1;

/** At or above this, an act is a habit and leaving it undone is itself a cue. */
const HABIT = 0.6;
/** How slowly a habit forms and fades: the weight of one day in the average. */
const ROUTINE_RATE = 0.2;

/**
 * Close the day if it has ended, and open the next.
 *
 * Lazy - called from anything that needs to know what today is - so nothing in
 * the tick loop has to remember to do it. Habits are updated here, and every
 * habit that went undone today is counted, so that a day without the morning
 * hum becomes ordinary to somebody who often goes without it.
 */
export function rollDay(agent: Agent, tick: number): void {
  const now = dayOf(tick);
  const today = agent.today;
  // Never backwards. A caller holding a stale clock (the belief context's tick
  // is only refreshed when somebody asks for it) used to read as "a new day",
  // file today away as yesterday, and start an empty one - so most days ended
  // with no memory of what had been done in them, and "twice in a day" could
  // almost never be seen.
  if (now <= today.day) return;
  if (today.day >= 0) {
    // A long sleep can span a boundary with nothing recorded; close at most a
    // few empty days, which is all a habit needs to notice.
    const gap = Math.min(3, now - today.day);
    for (let d = 0; d < gap; d++) closeDay(agent, d === 0 ? today : freshDay(today.day + d));
    agent.yesterday = today;
  }
  agent.today = freshDay(now);
}

function closeDay(agent: Agent, day: DayMemory): void {
  const routine = agent.routine;
  const cues = agent.experience.cues;
  for (const id of Object.keys(routine) as ActivityId[]) {
    const r = routine[id] ?? 0;
    if (r >= HABIT && !day.counts[id] && id !== 'rest') {
      cues[`k:${id}`] = (cues[`k:${id}`] ?? 0) + 1;
    }
  }
  const seen = new Set<ActivityId>([
    ...(Object.keys(routine) as ActivityId[]),
    ...(Object.keys(day.counts) as ActivityId[]),
  ]);
  for (const id of seen) {
    const r = (routine[id] ?? 0) * (1 - ROUTINE_RATE) + (day.counts[id] ? ROUTINE_RATE : 0);
    if (r < 0.02) delete routine[id];
    else routine[id] = r;
  }
}

/**
 * Overdue habits, remembered for a few ticks at a time. Asked for by every
 * choice every tick, and it only changes when an hour passes or a bout opens -
 * re-deriving it from the routine each time was a measurable share of the turn.
 */
const OVERDUE = new WeakMap<Agent, { tick: number; day: number; bouts: number; set: Set<ActivityId> }>();
const OVERDUE_REUSE = 12;

/** Habitual acts not done today, now past the hour they are usually done by. */
function overdue(agent: Agent, tick: number): Set<ActivityId> {
  const cached = OVERDUE.get(agent);
  if (
    cached &&
    cached.day === agent.today.day &&
    cached.bouts === agent.today.bouts.length &&
    tick >= cached.tick &&
    tick - cached.tick < OVERDUE_REUSE
  ) {
    return cached.set;
  }
  const out = computeOverdue(agent, tick);
  OVERDUE.set(agent, { tick, day: agent.today.day, bouts: agent.today.bouts.length, set: out });
  return out;
}

function computeOverdue(agent: Agent, tick: number): Set<ActivityId> {
  const out = new Set<ActivityId>();
  const hour = hourOfDay(tick);
  for (const id of Object.keys(agent.routine) as ActivityId[]) {
    if (id === 'rest' || (agent.routine[id] ?? 0) < HABIT) continue;
    if (agent.today.counts[id]) continue;
    if (hour > (agent.routineHour[id] ?? 0.5) + 0.08) out.add(id);
  }
  return out;
}

/** What the day looks like so far, for matching day-grain leaves. */
export function dayView(agent: Agent, tick: number): DayView {
  rollDay(agent, tick);
  return { counts: agent.today.counts, first: agent.today.first, overdue: overdue(agent, tick) };
}

// ------------------------------------------------------------- experience

/**
 * Tally what a record makes ordinary.
 *
 * The old per-record tallies stay per record - acts, places, circumstances and
 * act×circumstance pairs - because the novelty model is calibrated on them. The
 * new atoms are counted per *bout*: a part of the day or a phase of the moon is
 * something you were out in once this morning, not forty times because you
 * swung an axe forty times. `count` and `first` are tallied as bouts open, and
 * `skip` as days close (see `closeDay`).
 */
export function noteExperience(agent: Agent, record: ActionRecord, newBout = true): void {
  const e = agent.experience;
  e.activities[record.activity] = (e.activities[record.activity] ?? 0) + 1;
  e.regions[record.region] = (e.regions[record.region] ?? 0) + 1;
  for (const facet of record.facets) {
    e.facets[facet] = (e.facets[facet] ?? 0) + 1;
    const key = `${record.activity}|${facet}`;
    e.pairs[key] = (e.pairs[key] ?? 0) + 1;
  }
  if (!newBout) return;
  const bump = (key: string) => {
    e.cues[key] = (e.cues[key] ?? 0) + 1;
  };
  if (record.daypart) {
    bump(`t:${record.daypart}`);
    e.pairs[`${record.activity}|t:${record.daypart}`] = (e.pairs[`${record.activity}|t:${record.daypart}`] ?? 0) + 1;
  }
  if (record.moon) {
    bump(`m:${record.moon}`);
    e.pairs[`${record.activity}|m:${record.moon}`] = (e.pairs[`${record.activity}|m:${record.moon}`] ?? 0) + 1;
  }
  const n = record.bout ?? 1;
  if (n >= 2) bump(`n:${record.activity}:2`);
  if (n >= 3) bump(`n:${record.activity}:3`);
  if (record.firstToday) bump(`1:${record.activity}`);
}

const seenActivity = (agent: Agent, id: ActivityId) => agent.experience.activities[id] ?? 0;
const seenFacet = (agent: Agent, id: FacetId) => agent.experience.facets[id] ?? 0;
const seenRegion = (agent: Agent, r: number) => agent.experience.regions[r] ?? 0;
const seenCue = (agent: Agent, key: string) => agent.experience.cues?.[key] ?? 0;
const harmIn = (agent: Agent, r: number) => agent.experience.harm[r] ?? 0;

/**
 * How bad a name this ground has, to this person. 0..1.
 *
 * Deliberately *not* divided by how often they have been here. A place that has
 * hurt you six times has hurt you six times, and the fact that you live there is
 * not a mitigation - it is the complaint.
 */
const reputation = (agent: Agent, r: number) => clamp01(harmIn(agent, r) / 9);
const seenPair = (agent: Agent, a: ActivityId, f: string) =>
  agent.experience.pairs[`${a}|${f}`] ?? 0;

/**
 * How unusual a circumstance is *for this act*, 0..1.
 *
 * Novelty of the pair says how often they have fished in the rain; this says
 * how often fishing happens in the rain *at all*, for them. Fishing is always by
 * the water, so "fishing by the water" is no different from "fishing" and is
 * never a reason one trip went differently from another - whereas fishing at
 * night, for somebody who nearly always fishes by day, is exactly that.
 */
function unusualFor(agent: Agent, activity: ActivityId, pairKey: string, total: number): number {
  if (total <= 0) return 1;
  const share = (agent.experience.pairs[`${activity}|${pairKey}`] ?? 0) / total;
  return Math.max(0.04, 1 - share);
}

/** Bouts of an act, ever: the sum of its per-bout daypart tallies. */
function boutsOf(agent: Agent, activity: ActivityId): number {
  let n = 0;
  for (const part of DAYPARTS) n += agent.experience.pairs[`${activity}|t:${part}`] ?? 0;
  return n;
}

/** How novel one atomic cue is to this person. Every leaf has a source. */
function leafNovelty(agent: Agent, leaf: Term): number | null {
  switch (leaf.t) {
    case 'act':
      return novelty(seenActivity(agent, leaf.activity));
    case 'facet':
      return novelty(seenFacet(agent, leaf.facet));
    case 'place':
      return novelty(seenRegion(agent, leaf.region));
    case 'time':
    case 'moon':
    case 'count':
    case 'first':
    case 'skip':
      return novelty(seenCue(agent, termKey(leaf)));
    default:
      return null;
  }
}

/** How novel a whole idea is, which is the average novelty of what it names. */
export function noveltyOf(agent: Agent, term: Term): number {
  const parts: number[] = [];
  for (const leaf of leaves(term)) {
    const n = leafNovelty(agent, leaf);
    if (n !== null) parts.push(n);
  }
  if (!parts.length) return 0.6;
  return parts.reduce((a, b) => a + b, 0) / parts.length;
}

// ----------------------------------------------------------- reinforcement

export function extinctionResistance(belief: Belief): number {
  return clamp01(belief.missRate);
}

function pushOutcome(belief: Belief, hit: boolean): void {
  belief.schedule.push(hit);
  if (belief.schedule.length > 12) belief.schedule.shift();
  belief.missRate = clamp01(belief.missRate + ((hit ? 0 : 1) - belief.missRate) * 0.08);
}

export function socialSupport(ctx: BeliefContext, agent: Agent, belief: Belief): number {
  let sharing = 0;
  let total = 0;
  for (const other of ctx.agents) {
    if (!other.alive || other.id === agent.id) continue;
    total += 1;
    if (other.beliefs.some((b) => b.lineage === belief.lineage && b.confidence > 0.25)) sharing += 1;
  }
  return total === 0 ? 0 : sharing / total;
}

export function confirmBelief(
  ctx: BeliefContext,
  agent: Agent,
  belief: Belief,
  strength: number,
  witnesses = 0,
): void {
  const rate = 0.28 * (0.45 + agent.traits.piety * 0.8);
  const company = 1 + Math.min(0.6, witnesses * 0.1);
  belief.confidence = clamp01(
    belief.confidence + rate * clamp01(strength) * company * (1 - belief.confidence),
  );
  belief.hits += 1;
  belief.lastReinforced = ctx.tick;
  pushOutcome(belief, true);
  agent.devotion = clamp01(agent.devotion + 0.06 * strength);
  agent.mood = clamp(agent.mood + 0.12 * strength, -1, 1);
  // Whoever passed this on was right, as far as this person can tell.
  credit(agent, agent.learnedFrom?.[belief.lineage]?.from, true, strength, ctx.agents);
}

/**
 * Asymmetric updating. A failure never costs what a success gained, because the
 * failure gets explained away first - by piety, by everyone else still believing,
 * by how settled the faith is, and by how much is already invested in the idea.
 *
 * And the commonest way of explaining it away is not to doubt the rite but to
 * decide it was done wrong: at the wrong hour, in the wrong place. A rite that
 * fails and survives tends to come out of it *more exact* - see `refine`.
 */
export function disconfirmBelief(
  ctx: BeliefContext,
  agent: Agent,
  belief: Belief,
  /**
   * How badly the world contradicted the expectation, 0..1. A rite that was
   * simply not answered is a small surprise; a protective rite kept and the
   * feared thing arriving anyway is the largest there is.
   */
  error = 0.3,
): void {
  belief.misses += 1;
  pushOutcome(belief, false);

  const support = socialSupport(ctx, agent, belief);
  const settled = ctx.entrenchmentOf(agent, belief);
  const rationalise = clamp01(
    agent.traits.piety * 0.45 +
      support * 0.35 +
      belief.confidence * 0.25 +
      settled * 0.25 +
      (belief.revealed ? 0.12 : 0) -
      agent.traits.skepticism * 0.55,
  );

  /**
   * Shaken, or dug in - the same failure, two opposite responses, and which one
   * happens is decided by one quantity: how much they have staked on the idea.
   *
   * *When Prophecy Fails* (Festinger, Riecken & Schachter 1956): the believers
   * with the most invested, who had company in believing, came out of the
   * disconfirmation surer and preaching harder - the dissonance is resolved by
   * recruiting, since if more people believe it, it must be true. The lightly
   * committed simply lost faith, and looked about for a better explanation.
   *
   * Commitment is conviction, devotion, co-believers and how settled the faith
   * is. Above the line the failure hardens them and costs no confidence; below
   * it, the confidence loss is the ordinary one and what is left over of the
   * surprise becomes uncertainty - which is what opens a person to new ideas.
   * Nothing is double-counted: the confidence change is one or the other.
   */
  const commitment = clamp01(
    belief.confidence * 0.45 + agent.devotion * 0.3 + support * 0.55 + settled * 0.25,
  );
  const DIG_IN = 0.62;
  // Only a failure that cannot be missed forces the choice. A rite that simply
  // went unanswered is worn away the ordinary way, slower the more it matters
  // to them (`rationalise`).
  if (error >= 0.5 && commitment > DIG_IN) {
    const resolve = (commitment - DIG_IN) / (1 - DIG_IN);
    belief.confidence = clamp01(belief.confidence + 0.06 * error * resolve);
    agent.devotion = clamp01(agent.devotion + 0.03 * error * resolve);
    ctx.onDoubleDown?.(agent, belief);
  } else {
    const rate = 0.2 * (1 - rationalise) * (1 - extinctionResistance(belief) * 0.85);
    belief.confidence = clamp01(belief.confidence - rate * belief.confidence);
    agent.devotion = clamp01(agent.devotion - 0.01);
    agent.uncertainty = clamp01(
      (agent.uncertainty ?? 0) + error * (1 - commitment / DIG_IN) * (1 - rationalise * 0.5) * 0.7,
    );
    // Whoever passed this on was wrong, as far as this person can tell.
    credit(agent, agent.learnedFrom?.[belief.lineage]?.from, false, error, ctx.agents);
  }

  if (
    belief.mode !== 'avoid' &&
    rationalise > 0.3 &&
    ctx.rng.chance(REFINE_CHANCE * (0.5 + agent.traits.piety))
  ) {
    refine(ctx, agent, belief);
  }
}

/** Chance per survived failure that the rite is made more exact rather than doubted. */
const REFINE_CHANCE = 0.3;

/**
 * "We must have done it wrong."
 *
 * Look back over the occasions that convinced them in the first place and find
 * what those had in common that the rite does not yet say - the hour, the place,
 * the moon, the company - and make it part of the rite. The lineage is kept: it
 * is the same rite, done more carefully. This is how a single act grows into
 * something elaborate without anybody designing it, and why the elaborate rites
 * are the old ones.
 */
export function refine(ctx: BeliefContext, agent: Agent, belief: Belief): Term | null {
  const evidence = belief.evidence ?? [];
  if (evidence.length < 2) return null;
  const subject = belief.subject;
  // Only shapes that are judged on one occasion can take another qualifier.
  if (!(subject.t === 'act' || subject.t === 'count' || subject.t === 'first' || subject.t === 'all')) {
    return null;
  }
  const have = new Set(leaves(subject).map(termKey));
  const tally = new Map<string, number>();
  for (const e of evidence) {
    for (const key of new Set(e.cues)) {
      if (have.has(key)) continue;
      if (!/^(t|p|f|m):/.test(key)) continue;
      tally.set(key, (tally.get(key) ?? 0) + 1);
    }
  }
  let best: string | null = null;
  let bestCount = 0;
  for (const [key, count] of tally) {
    if (count > bestCount || (count === bestCount && best !== null && key < best)) {
      best = key;
      bestCount = count;
    }
  }
  if (!best || bestCount < 2 || bestCount < evidence.length * 0.6) return null;
  const leaf = leafFromKey(best);
  if (!leaf) return null;
  const refined = compose(subject, leaf, 'all');
  if (!refined || !valid(refined)) return null;
  belief.subject = refined;
  belief.refined = (belief.refined ?? 0) + 1;
  // Finding the reason restores some of what the failure cost.
  belief.confidence = clamp01(belief.confidence + 0.05);
  ctx.onRefined?.(agent, belief, leaf);
  return leaf;
}

function leafFromKey(key: string): Term | null {
  const [kind, value] = [key.slice(0, 1), key.slice(2)];
  switch (kind) {
    case 't':
      return (DAYPARTS as readonly string[]).includes(value) ? timeTerm(value as Daypart) : null;
    case 'm':
      return moonTerm(value as MoonPhase);
    case 'p':
      return placeTerm(Number(value));
    case 'f':
      return value in FACETS ? facetTerm(value as FacetId) : null;
    default:
      return null;
  }
}

/**
 * Log an act with everything true about it, and start the clock on whatever the
 * person now expects. This is what makes prayers answerable - and what gives the
 * player something to answer.
 *
 * It is also where a stretch of activity is cut into bouts, where the day's
 * shape is remembered, and where a half-suspicion starts being watched: the cue
 * just happened, so if the outcome now fails to follow, that will be noticed.
 */
export function recordAction(
  ctx: BeliefContext,
  agent: Agent,
  activity: ActivityId,
  facets: FacetId[],
  region: number,
  near: string[],
  deliberate: boolean,
  witnesses = 0,
): ActionRecord {
  const tick = ctx.tick;
  rollDay(agent, tick);
  const today = agent.today;

  const last = today.lastTick[activity];
  const newBout =
    last === undefined ||
    tick - last > BOUT_GAP ||
    // Set out on something else since: walking home with one load and going
    // back for another is two trips, however quickly it was done.
    (deliberate && last < agent.actionSince);

  const daypart = daypartOf(tick);
  let n = today.counts[activity] ?? 0;
  if (newBout) {
    n += 1;
    today.counts[activity] = n;
    today.bouts.push({ activity, n, tick, daypart, region, deliberate });
    if (today.bouts.length > 24) today.bouts.shift();
    if (today.first === null && activity !== 'rest') today.first = activity;
    if (n === 1 && activity !== 'rest') {
      const prior = agent.routineHour[activity];
      const hour = hourOfDay(tick);
      agent.routineHour[activity] = prior === undefined ? hour : prior * 0.7 + hour * 0.3;
    }
  } else if (n === 0) {
    n = 1;
  }
  const at = lastBoutIndex(today, activity);
  const prev = at > 0 ? today.bouts[at - 1].activity : null;

  const record: ActionRecord = {
    tick,
    activity,
    facets,
    region,
    near,
    pos: { ...agent.pos },
    deliberate,
    bout: n,
    daypart,
    day: today.day,
    moon: moonPhase(tick),
    firstToday: today.first === activity && n === 1,
    prev,
  };
  today.lastTick[activity] = tick;
  if (deliberate) {
    today.lastDeliberate = activity;
    today.lastDeliberateTick = tick;
  }

  agent.log.push(record);
  noteExperience(agent, record, newBout);

  const cutoff = tick - ctx.params.attributionWindow;
  while (agent.log.length && agent.log[0].tick < cutoff) agent.log.shift();

  let view: DayView | null = null;
  const getView = () => (view ??= dayView(agent, tick));

  /**
   * A rule is put to the test once per occasion, not once per beat of it: the
   * fortieth swing of the axe is the same trip as the first, and a day that has
   * gone without the morning hum is one day without it however many things are
   * done in it. Without this a belief about an hour or a habit was refuted a
   * dozen times a day and nothing about time could ever be held for long.
   */
  if (!newBout) return finish();
  for (const belief of agent.beliefs) {
    if (agent.expectations.some((e) => e.beliefId === belief.id)) continue;
    const daily = belief.subject.t === 'skip' || leaves(belief.subject).some((l) => l.t === 'skip');
    if (daily && today.tested?.includes(belief.id)) continue;
    if (!satisfiedBy(belief.subject, agent.log, getView())) continue;
    if (daily) (today.tested ??= []).push(belief.id);
    agent.expectations.push({
      beliefId: belief.id,
      outcome: belief.outcome,
      deadline: tick + ctx.params.expectationWindow,
      witnesses,
    });
  }

  return finish();

  function finish(): ActionRecord {
    if (newBout) watchFor(ctx, agent, record, getView);
    return record;
  }
}

function lastBoutIndex(today: DayMemory, activity: ActivityId): number {
  for (let i = today.bouts.length - 1; i >= 0; i--) if (today.bouts[i].activity === activity) return i;
  return -1;
}

/**
 * Start watching any half-suspicion whose cue this occasion satisfies.
 *
 * This is the only way a miss (cell B) is ever recorded, and it is deliberately
 * partial: people watch for the outcome only after things they *already*
 * half-suspect, which is what keeps misses under-counted relative to hits - the
 * illusory correlation every superstition stands on.
 */
function watchFor(ctx: BeliefContext, agent: Agent, record: ActionRecord, view: () => DayView): void {
  if (!agent.hunches.length) return;
  for (const h of agent.hunches) {
    if (h.weight < WATCH_FLOOR || h.mode === 'prevent') continue;
    if (agent.watching.some((w) => w.key === h.key)) continue;
    if (!onOccasion(h.subject, record, view()) && !satisfiedBy(h.subject, [record], view())) continue;
    agent.watching.push({
      key: h.key,
      outcome: h.outcome,
      mode: h.mode,
      until: ctx.tick + ctx.params.expectationWindow,
    });
    if (agent.watching.length > MAX_WATCHES) agent.watching.shift();
  }
}

/** A hunch has to weigh this much before anybody watches to see if it holds. */
const WATCH_FLOOR = 0.3;
const MAX_WATCHES = 10;

/**
 * Expectations that ran out of time.
 *
 * For a rite, silence is a failure. For a protective rite it is the whole point:
 * the feared thing did not happen, which is exactly what was promised. That
 * asymmetry is why protective beliefs are nearly impossible to shift.
 *
 * Watched suspicions that ran out unanswered become misses here, too.
 */
export function resolveExpectations(ctx: BeliefContext, agent: Agent): void {
  rollDay(agent, ctx.tick);

  if (agent.watching.length) {
    let kept = 0;
    for (const w of agent.watching) {
      if (w.until > ctx.tick) {
        agent.watching[kept++] = w;
        continue;
      }
      const h = agent.hunches.find((x) => x.key === w.key);
      if (h) h.misses += 1;
    }
    agent.watching.length = kept;
  }

  if (!agent.expectations.length) return;
  const survivors: typeof agent.expectations = [];
  for (const exp of agent.expectations) {
    if (exp.deadline > ctx.tick) {
      survivors.push(exp);
      continue;
    }
    const belief = agent.beliefs.find((b) => b.id === exp.beliefId);
    if (!belief) continue;
    if (belief.mode === 'prevent') {
      // Nothing happening is weak evidence, and has to be, or protective rites
      // sweep the board: they are confirmed by the ordinary course of events.
      confirmBelief(ctx, agent, belief, 0.12, exp.witnesses);
    }
    else disconfirmBelief(ctx, agent, belief);
  }
  agent.expectations = survivors;
}

// -------------------------------------------------------------- attribution

interface Reading {
  term: Term;
  weight: number;
}

/** How suspicious a part of the day is, before novelty. The dark is worse. */
const PART_WEIGHT: Record<Daypart, number> = {
  dawn: 1.15,
  morning: 0.8,
  midday: 0.85,
  afternoon: 0.8,
  dusk: 1.15,
  night: 1.35,
};

/** Day-grain cue weights, before novelty and recency. */
const COUNT_WEIGHT = 2.1;
const FIRST_WEIGHT = 0.8;
const SKIP_WEIGHT = 1.25;
const MOON_WEIGHT = 0.55;

/**
 * All the ways a stretch of memory can be read as a cause.
 *
 * One occasion yields the act, the act in its circumstances, the circumstances
 * alone, the hour, the moon, and the place. Pairs of occasions yield combinations
 * and sequences - so "chanting, and then kneeling" is available as an explanation
 * without anyone having written down that chanting and kneeling go together.
 *
 * And the day yields its own readings, which outlive the occasion log: how many
 * times something was done, what was done first, and what was left undone. Their
 * recency is measured against the day rather than the last few hours, so "I
 * hunted twice this morning" is still a live explanation for a storm at dusk.
 */
function readings(
  agent: Agent,
  log: ActionRecord[],
  window: number,
  tick: number,
  view: DayView,
  valence = -1,
  /** Whose day the counts and firsts are read from: the agent's own, or the person watched. */
  day: DayMemory = agent.today,
): Reading[] {
  const out: Reading[] = [];
  const recencyOf = (t: number) => Math.pow(Math.max(0.02, 1 - (tick - t) / window), 1.6);
  /** Gentler, over a whole day: never fully gone before the day is out. */
  const dayRecency = (t: number) =>
    Math.max(recencyOf(t), Math.pow(Math.max(0.15, 1 - (tick - t) / TICKS_PER_DAY), 0.7) * 0.8);

  for (const record of log) {
    const recency = recencyOf(record.tick);
    const actNovel = novelty(seenActivity(agent, record.activity));
    const records = seenActivity(agent, record.activity);
    const bouts = boutsOf(agent, record.activity);

    const act = actTerm(record.activity);
    out.push({
      term: act,
      weight: recency * actNovel * (ACTIVITIES[record.activity].work ? 0.7 : 1.1),
    });

    for (const facet of record.facets) {
      const def = FACETS[facet];
      const facetNovel = novelty(seenFacet(agent, facet));
      // The suspicious thing is the *combination*, not the circumstance. Living
      // through a thousand nights does not make the night ordinary company for
      // an act you have never performed in it.
      const pairNovel = novelty(seenPair(agent, record.activity, facet));
      out.push({
        term: pairTerm('all', act, facetTerm(facet)),
        weight:
          recency * def.weight * pairNovel * unusualFor(agent, record.activity, facet, records) *
          (0.45 + actNovel * 0.55) * 1.5,
      });
      out.push({
        term: facetTerm(facet),
        weight: recency * def.weight * facetNovel * 0.75,
      });
    }

    // Asleep is not out. Sleeping at night is the default state of a night, and
    // a night spent asleep under a roof is not an occasion of being abroad in it.
    const abroad = record.activity !== 'rest';

    // The hour. Paired with the act it is the classic qualified rite ("hunting
    // at dusk"); alone it is the hour itself being blamed.
    if (record.daypart && abroad) {
      const part = record.daypart;
      const pairNovel = novelty(seenPair(agent, record.activity, `t:${part}`));
      const partNovel = novelty(seenCue(agent, `t:${part}`));
      const time = timeTerm(part);
      out.push({
        term: pairTerm('all', act, time),
        weight:
          recency * PART_WEIGHT[part] * pairNovel * unusualFor(agent, record.activity, `t:${part}`, bouts) *
          (0.45 + actNovel * 0.55) * 1.5,
      });
      out.push({ term: time, weight: recency * PART_WEIGHT[part] * partNovel * 0.75 });
    }

    // The moon is only really noticed after dark.
    if (record.moon && abroad) {
      const dark = record.daypart === 'night' || record.daypart === 'dusk' ? 1 : 0.45;
      const pairNovel = novelty(seenPair(agent, record.activity, `m:${record.moon}`));
      const moonNovel = novelty(seenCue(agent, `m:${record.moon}`));
      const moon = moonTerm(record.moon);
      out.push({
        term: pairTerm('all', act, moon),
        weight: recency * MOON_WEIGHT * dark * pairNovel * (0.45 + actNovel * 0.55) * 1.3,
      });
      out.push({ term: moon, weight: recency * MOON_WEIGHT * dark * moonNovel * 0.5 });
    }

    // Two roads to suspecting a place: not knowing it, or knowing exactly what
    // it has done to you.
    const regionNovel = novelty(seenRegion(agent, record.region));
    // A bad name is a reason to blame a place for bad things only: ground that
    // has killed people is not, for that, where children come from.
    const known = valence < 0 ? reputation(agent, record.region) : 0;
    // Sized so a place with a bad history *competes* with an odd act rather
    // than beating it. At 1.9 every belief in the village became a belief about
    // ground, which is its own kind of monotony.
    const placeWeight = regionNovel * 0.55 + known * 0.95;
    const place = placeTerm(record.region);
    out.push({ term: place, weight: recency * placeWeight * 0.9 });
    out.push({
      term: pairTerm('all', act, place),
      weight: recency * placeWeight * actNovel * 0.7,
    });
  }

  // Pairs: two different things done close together are read as one rite, either
  // as a combination or as a sequence. This is where compound rituals come from.
  for (let i = 0; i < log.length; i++) {
    for (let j = i + 1; j < log.length; j++) {
      const a = log[i];
      const b = log[j];
      if (a.activity === b.activity) continue;
      if (b.tick - a.tick > window * 0.5) continue;

      const pairNovel =
        (novelty(seenActivity(agent, a.activity)) + novelty(seenActivity(agent, b.activity))) / 2;
      const closeness = 1 - (b.tick - a.tick) / (window * 0.5);
      const base = recencyOf(b.tick) * pairNovel * closeness * (0.3 + agent.traits.imagination * 0.9);

      const first = actTerm(a.activity);
      const second = actTerm(b.activity);
      out.push({ term: pairTerm('then', first, second), weight: base * 0.55 });
      out.push({ term: pairTerm('with', first, second), weight: base * 0.45 });
    }
  }

  // ---- the day

  const bouts = day.bouts;
  const latest = new Map<ActivityId, Bout>();
  for (const b of bouts) latest.set(b.activity, b);

  // Counting. Doing a thing again, the same day, is distinctive in a way that
  // doing it at all is not - which is how a man who has hunted all his life can
  // still come to believe you must not hunt twice.
  for (const [activity, count] of Object.entries(view.counts) as [ActivityId, number][]) {
    if (count < 2 || activity === 'rest' || activity === 'eat' || activity === 'drink') continue;
    const bout = latest.get(activity);
    if (!bout) continue;
    const recency = dayRecency(bout.tick);
    const actNovel = novelty(seenActivity(agent, activity));
    const lean = ACTIVITIES[activity].work ? 1 : 0.6;
    out.push({
      term: countTerm(activity, 2),
      weight:
        recency * COUNT_WEIGHT * lean * novelty(seenCue(agent, `n:${activity}:2`)) * (0.55 + actNovel * 0.45),
    });
    if (count >= 3) {
      out.push({
        term: countTerm(activity, 3),
        weight:
          recency * COUNT_WEIGHT * lean * 1.05 * novelty(seenCue(agent, `n:${activity}:3`)) * (0.55 + actNovel * 0.45),
      });
    }
  }

  // Order: what the day began with.
  if (view.first) {
    const firstBout = bouts.find((b) => b.activity === view.first);
    if (firstBout) {
      out.push({
        term: firstTerm(view.first),
        weight: dayRecency(firstBout.tick) * FIRST_WEIGHT * novelty(seenCue(agent, `1:${view.first}`)),
      });
    }
  }

  // Omission: the habit not kept. Ongoing rather than recent, so no decay - the
  // day it was skipped is the whole of today. Only misfortune is explained this
  // way: "if only I had…" is what people say after something goes wrong, not
  // after the sun comes out (the counterfactual asymmetry).
  for (const activity of valence < -0.25 ? view.overdue : []) {
    out.push({
      term: skipTerm(activity),
      weight:
        SKIP_WEIGHT * (agent.routine[activity] ?? 0) * novelty(seenCue(agent, `k:${activity}`)) * 0.85,
    });
  }

  return out;
}

/**
 * Collapse readings that name the same idea. One occasion read the same way twice
 * - two spins in the window - is one occasion, not two; counting it twice let a
 * single coincidence satisfy "noticed at least twice", which is exactly the
 * one-event-one-belief behaviour the ledger exists to stop.
 */
/**
 * A personal outcome is about the task it came out of, so every suspicion it
 * raises is a suspicion *about that task*.
 *
 * Left bare, an empty hunt taught "being with others draws empty hands" - a rule
 * about company in general, which then had the Vesk refusing to stand near
 * anybody at all, all day, for a thing that only ever happened on a hunt. That
 * is not how hunters' magic works (Malinowski's whole point is that it is
 * *attached to the activity*): what a hunter suspects is hunting in company,
 * hunting at midday, touching a tree before going out after game.
 *
 * So: the bare task is dropped (it is present every time, and explains nothing);
 * a circumstance, an hour, a moon, a place or an omission is joined to the task
 * on the one occasion ("hunting with others", "hunting without the hum"); and
 * another act becomes the thing done *before* it ("touching a tree, and then
 * hunting"). Anything that will not fit is dropped rather than left general.
 */
function scopeToTask(all: Reading[], focus: ActivityId): void {
  const task = actTerm(focus);
  const bare = termKey(task);
  // Only the plausible part of the field survives deposit anyway (share < 0.3 of
  // the strongest is dropped there); trimming it here saves composing terms
  // nobody will keep.
  let top = 0;
  for (const r of all) if (r.weight > top && termKey(r.term) !== bare) top = r.weight;
  const floor = top * 0.25;
  for (let i = all.length - 1; i >= 0; i--) {
    const term = all[i].term;
    if (all[i].weight < floor || termKey(term) === bare) {
      all.splice(i, 1);
      continue;
    }
    const ls = leaves(term);
    if (ls.some((l) => (l.t === 'act' || l.t === 'count' || l.t === 'first') && l.activity === focus)) continue;
    const otherActs = ls.some((l) => l.t === 'act' || l.t === 'count' || l.t === 'first');
    const scoped = otherActs
      ? term.t === 'then' || term.t === 'with' || term.t === 'any'
        ? null
        : pairTerm('then', term, task)
      : compose(task, term, 'all');
    if (scoped && valid(scoped)) all[i] = { term: scoped, weight: all[i].weight };
    else all.splice(i, 1);
  }
}

function merge(all: Reading[]): Reading[] {
  const byKey = new Map<string, { term: Term; max: number; sum: number }>();
  for (const r of all) {
    const key = termKey(r.term);
    const found = byKey.get(key);
    if (found) {
      found.max = Math.max(found.max, r.weight);
      found.sum += r.weight;
    } else byKey.set(key, { term: r.term, max: r.weight, sum: r.weight });
  }
  const out: Reading[] = [];
  for (const v of byKey.values()) out.push({ term: v.term, weight: v.max + 0.3 * (v.sum - v.max) });
  return out;
}

/**
 * How much an occasion is worth at all, from how good its best explanation is.
 *
 * Steeper than it was. With a flat floor every unremarkable afternoon deposited
 * something on whatever was least unremarkable about it, and ordinary life
 * slowly convinced everybody of ordinary things - "hunting near the houses
 * brings an empty trip", because nearly every trip is near the houses. A day
 * with nothing odd in it should teach almost nothing.
 */
const PLAUSIBLE = 2.2;
const plausibilityOf = (strongest: number) =>
  0.08 + 0.92 * clamp01(strongest / PLAUSIBLE);

/** The other way a personal outcome could have gone. */
const COMPLEMENT: Partial<Record<EventKind, EventKind>> = { catch: 'empty', empty: 'catch' };

/** Is this the kind of thing that happens *to* somebody rather than over a place? */
export function isPersonal(event: WorldEvent): boolean {
  // Anything aimed at one person is about that person - the catch, the empty
  // trip, the injury, and lightning that strikes someone in particular.
  return PERSONAL_EVENTS.has(event.kind) || (Boolean(event.subjectId) && !isLifeEvent(event.kind));
}

const isLifeEvent = (kind: EventKind) => kind === 'birth' || kind === 'death';

function kinOf(ctx: BeliefContext, agent: Agent, otherId: string): boolean {
  const other = ctx.agents.find((a) => a.id === otherId);
  return other ? kin(agent, other) : false;
}

function personRite(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h % PERSON_RITES.length;
}

/** The circumstance an event brings with it, which can never be its cause. */
const OWN_FACET: Partial<Record<EventKind, FacetId>> = {
  rain: 'in_rain',
  storm: 'in_rain',
  hail: 'in_rain',
  frost: 'in_cold',
  heat: 'in_heat',
  drought: 'in_heat',
};

/** Parent, child, or sharing a parent. */
function kin(a: Agent, b: Agent): boolean {
  if (a.parentIds.includes(b.id) || b.parentIds.includes(a.id)) return true;
  return a.parentIds.some((p) => b.parentIds.includes(p));
}

/**
 * Who notices what.
 *
 * Weather is somewhere: anyone under it or within sight. A personal outcome
 * happens to one person, who feels it in full wherever they are; anyone else only
 * sees it if they are standing close. And a birth or a death is felt by the
 * people who were there and by family - not, as it used to be, by everyone within
 * nine tiles, which sent half the village into the same epiphany at once.
 *
 * Returns how close they were (0..1), or null if they did not perceive it.
 */
function proximityTo(ctx: BeliefContext, agent: Agent, event: WorldEvent): number | null {
  const d = dist(agent.pos, event.pos);
  if (event.subjectId && isPersonal(event)) {
    if (event.subjectId === agent.id) return 1;
    return d <= 5 ? 1 - d / 5 : null;
  }
  if (isLifeEvent(event.kind) && event.subjectId) {
    const subject = ctx.agents.find((a) => a.id === event.subjectId);
    const family = subject ? kin(agent, subject) : false;
    const present = d <= event.radius;
    // Everybody else hears of it by nightfall - the village is forty people. The
    // news can answer what they were already waiting for; it does not set them
    // looking for a cause (see `perceiveEvent`).
    if (!family && !present) return 0.1;
    return Math.max(present ? 1 - d / (event.radius + 1) : 0, family ? 0.8 : 0);
  }
  const reach = event.radius + 9;
  if (d > reach) return null;
  return 1 - d / reach;
}

/** The main event: somebody sees something happen and decides what caused it. */
export function perceiveEvent(ctx: BeliefContext, agent: Agent, event: WorldEvent): boolean {
  const proximity = proximityTo(ctx, agent, event);
  if (proximity === null) return false;
  rollDay(agent, ctx.tick);

  const def = EVENTS[event.kind];
  const personal = isPersonal(event);
  const self = personal && event.subjectId === agent.id;
  /**
   * A birth or a death in somebody else's family. You see it, it moves you -
   * but a neighbour's child is not something you go looking for a reason for.
   * Family does: "what did we do" is asked by the parents, not by everybody who
   * was standing near the house. A death witnessed is different again: shocking
   * enough to look for a cause, but less than a death of one's own.
   */
  const lifeEvent = isLifeEvent(event.kind) && Boolean(event.subjectId);
  const family = lifeEvent && kinOf(ctx, agent, event.subjectId!);
  const heard = lifeEvent && !family && dist(agent.pos, event.pos) > event.radius;
  const lifeGain = !lifeEvent || family ? 1 : event.kind === 'death' && !heard ? 0.55 : 0;
  // Somebody else's catch, seen from a few paces: it moves you, but it is not
  // about anything *you* did. What a watcher learns from it is a separate,
  // vicarious matter and does not run through their own memory.
  const bystander = personal && !self;
  // Moved, and able to read it as an answer to a prayer already made - but not
  // set looking for a new cause.
  const unexplained = lifeGain === 0;

  const salience = clamp01(
    event.magnitude *
      (0.55 + def.ambiguity * 0.45) *
      (0.35 + proximity * 0.65) *
      (1 + Math.abs(def.valence) * 0.35) *
      (self ? 1.15 : bystander || unexplained ? 0.5 : 1),
  );

  // The ground keeps its own account, whether or not anybody has yet decided
  // what it means.
  if (def.valence < -0.25 && !personal && !heard) {
    const here = agent.experience.harm;
    const r = ctx.regionOf(agent.pos);
    here[r] = (here[r] ?? 0) + salience * Math.abs(def.valence);
  }

  agent.mood = clamp(agent.mood + def.valence * salience * 0.5, -1, 1);
  agent.needs.safety = clamp01(
    agent.needs.safety + (def.valence < 0 ? def.valence * salience * 0.4 : salience * 0.06),
  );
  if (def.valence < -0.3 && salience > 0.3) agent.feel = { kind: 'fear', until: ctx.tick + days(0.45) };

  /**
   * Something bad happened, close, and they are now frightened of *that thing
   * in particular*. While dreading they reach for unusual acts, and if the feared
   * thing does not come back, whatever they did takes the credit (`wardOff`).
   */
  if (def.valence < -0.5 && salience > 0.45 && !bystander && !unexplained) {
    const span = days(1.5 + agent.traits.anxiety * 3);
    agent.dread = {
      outcome: event.kind,
      until: ctx.tick + span,
      since: agent.dread?.outcome === event.kind ? agent.dread.since : ctx.tick,
    };
    if (agent.dread.outcome === event.kind) agent.dread.since = ctx.tick;
  }

  if (bystander) return false;

  // 1. Does this answer anything anyone was waiting for? A protective rite is
  // refuted by the very thing it was supposed to hold off.
  let confirmedSomething = false;
  const pending: typeof agent.expectations = [];
  for (const exp of agent.expectations) {
    if (exp.outcome !== event.kind) {
      pending.push(exp);
      continue;
    }
    const belief = agent.beliefs.find((b) => b.id === exp.beliefId);
    if (!belief) continue;
    if (belief.mode === 'prevent') {
      disconfirmBelief(ctx, agent, belief, clamp01(0.55 + salience * 0.45));
      agent.feel = { kind: 'doubt', until: ctx.tick + days(0.6) };
    } else {
      confirmBelief(ctx, agent, belief, salience, exp.witnesses);
      confirmedSomething = true;
    }
  }
  agent.expectations = pending;
  // Whatever was being watched for has arrived; it is a hit, not a miss. And a
  // trip that came good is, at that moment, plainly a trip that did not come
  // home empty - the other half of a personal outcome is a miss, not a wait.
  if (agent.watching.length) {
    const other = self ? COMPLEMENT[event.kind] : undefined;
    let kept = 0;
    for (const w of agent.watching) {
      if (w.outcome === event.kind) continue;
      if (other && w.outcome === other) {
        const h = agent.hunches.find((x) => x.key === w.key);
        if (h) h.misses += 1;
        continue;
      }
      agent.watching[kept++] = w;
    }
    agent.watching.length = kept;
  }

  // Habituation: the hundredth sunbeam explains itself. Counted whether or not
  // it was worth thinking about. Personal outcomes habituate more slowly - an
  // uncertain thing that matters keeps mattering, which is Malinowski's point.
  const cues = agent.experience.cues;
  const seenOutcome = cues[`o:${event.kind}`] ?? 0;
  cues[`o:${event.kind}`] = seenOutcome + 1;
  const fresh = novelty(seenOutcome * 1.5);
  const habituation = self ? 0.6 + fresh * 0.4 : 0.3 + fresh * 0.7;

  if (salience < 0.16) return confirmedSomething;

  const alreadyExplained = agent.beliefs.some((b) => b.outcome === event.kind && b.confidence > 0.5);

  /**
   * Want makes people credulous, and this is where that enters the model.
   * Hunger, thirst, fear and injury all raise how much a coincidence is worth.
   */
  const desperation = clamp01(
    (1 - Math.min(agent.needs.food, agent.needs.water)) * 0.7 +
      (1 - agent.needs.safety) * 0.5 +
      (1 - agent.health) * 0.4,
  );

  let susceptibility =
    ctx.params.superstitionRate *
    40 *
    salience *
    habituation *
    lifeGain *
    (self ? 1.5 : 1) *
    (0.3 + agent.traits.imagination * 0.7) *
    (0.45 + def.ambiguity * 0.85) *
    (0.7 + desperation * 0.9) *
    (confirmedSomething ? 0.25 : 1) *
    (alreadyExplained ? 0.4 : 1) *
    // Somebody whose explanations just failed them looks harder for new ones
    // (prediction error; and lost control breeds pattern-seeing, Whitson &
    // Galinsky 2008).
    (1 + (agent.uncertainty ?? 0) * 0.8) *
    (1 - agent.traits.skepticism * 0.55);
  if (def.valence < 0) susceptibility *= 0.7 + agent.traits.anxiety * 0.9;
  if (susceptibility <= 0.001) return confirmedSomething;

  // 2. Every reading of everything they were recently doing - and of the day so
  // far - plus everybody who was standing in it. All of them get weight; none
  // of them wins outright.
  const window = ctx.params.attributionWindow;
  const log = agent.log.filter((r) => event.tick - r.tick <= window);
  const view = dayView(agent, ctx.tick);
  // The weather that *is* the event is not a circumstance of it: nobody blames
  // having been in the rain for the rain.
  const own = OWN_FACET[event.kind];
  const all = readings(agent, log, window, event.tick, view, def.valence).filter(
    (r) => !own || !facetsIn(r.term).includes(own),
  );

  /**
   * A personal outcome is the outcome *of* something - the hunt came good, the
   * fishing came home empty. That act is the setting, not a suspect: blaming
   * "hunting" for an empty hunt explains nothing, and since it is present every
   * single time it would swamp every real candidate. What a hunter wonders about
   * is what was different *this* time - the hour, the place, the second trip,
   * what was done before setting out.
   */
  if (self) {
    const focus = agent.today.lastDeliberate;
    if (focus) scopeToTask(all, focus);
  }

  if (!personal) {
    for (const other of ctx.agents) {
      if (!other.alive || other.id === agent.id) continue;
      if (other.traits.charisma <= 0.45) continue;
      const away = dist(other.pos, event.pos);
      if (away > event.radius + 1) continue;
      all.push({
        term: {
          t: 'all',
          terms: [
            // The same person is credited with the same gesture every time - it
            // is *them* being noticed, so the suspicion has to accumulate on one
            // key rather than be scattered over a fresh guess per occasion.
            { t: 'act', activity: PERSON_RITES[personRite(other.id)] },
            { t: 'person', agentId: other.id },
          ],
        },
        weight:
          PERSON_WEIGHT *
          other.traits.charisma *
          (0.3 + other.veneration * 2) *
          (1 - away / (event.radius + 1)) *
          (0.4 + agent.traits.imagination * 0.8),
      });
    }
  }
  const merged = merge(all);

  // Cell C: the outcome came, and a suspected cue was not there. And a
  // protective suspicion whose cue *was* there has just been contradicted.
  for (const h of agent.hunches) {
    if (h.outcome !== event.kind || h.weight < WATCH_FLOOR) continue;
    const present = satisfiedBy(h.subject, log, view);
    if (h.mode === 'prevent') {
      if (present) h.misses += 1;
    } else if (!present) h.stray += 1;
  }

  if (!merged.length) return confirmedSomething;

  /**
   * 3. Deposit the evidence.
   *
   * Shares are taken against the strongest reading, so an occasion is worth
   * about the same however many ways there are to read it. But the *size* of the
   * deposit is scaled by how plausible that best reading actually was - without
   * that, the normalisation quietly cancels the novelty model, and a veteran and
   * a novice convince in the same two coincidences.
   */
  let strongest = 0;
  for (const r of merged) if (r.weight > strongest) strongest = r.weight;
  if (strongest <= 0) return confirmedSomething;
  const plausibility = plausibilityOf(strongest);

  // A bad thing following an act is a reason not to do it. It is never a reason
  // to think the act holds that thing off - that comes only from relief, when the
  // feared thing conspicuously fails to come (see `wardOff`).
  const mode: Hunch['mode'] = def.valence < -0.15 ? 'avoid' : 'do';
  const episode = makeEpisode(ctx, agent, event.kind, log, view, self);

  // Only the plausible few are worth remembering at all; the long tail would
  // fill the ledger with noise and dilute the decay.
  for (const reading of attended(merged, strongest, 0.3, agent)) {
    const share = reading.weight / strongest;
    deposit(ctx, agent, reading.term, event.kind, mode, share * susceptibility * plausibility, episode);
  }

  // 4. Has anything been noticed often enough to be worth saying out loud?
  const oneTrial = self && def.valence <= -0.6 && salience >= 0.75;
  const born = crystallise(ctx, agent, event.kind, salience, event, oneTrial);
  if (!born) return confirmedSomething;

  agent.feel = { kind: 'epiphany', until: ctx.tick + days(0.6) };
  prune(agent);
  ctx.onFormed(agent, born, event);
  return true;
}

// ---------------------------------------------------------------- watching

/**
 * Learning from somebody else's luck.
 *
 * `observer` saw `model` do what they did and then saw what came of it - the
 * hunter coming home laden, the man who snapped a stick just before the
 * lightning. They read the *model's* recent acts as a possible cause, through
 * their own eyes: novelty is the observer's (an act they never do looks odd to
 * them), the evidence is the model's. The suspicion lands on the same ledger as
 * the observer's own experience, keyed the same way, so watching and doing add
 * up - which is how a hunting rite spreads through the people who hunt without
 * anybody having to explain it.
 *
 * `gain` carries everything about the watching itself: how close, how much the
 * model is worth copying, whether they are family. What cannot be seen is not
 * read: another person's skipped habit or "first thing" is known only to their
 * own household.
 *
 * Returns a belief if one crystallised. Deliberately does not call `onFormed`:
 * the caller knows who it was learned from, and says so.
 */
export function vicarious(
  ctx: BeliefContext,
  observer: Agent,
  model: Agent,
  event: WorldEvent,
  gain: number,
  household = false,
  /**
   * What the model was doing, worked out once for everybody watching the same
   * moment. Optional: computed here if not given.
   */
  seen?: { log: ActionRecord[]; view: DayView },
): Belief | null {
  if (gain <= 0.01) return null;
  const def = EVENTS[event.kind];
  const window = ctx.params.attributionWindow;
  const log = seen?.log ?? model.log.filter((r) => event.tick - r.tick <= window);
  if (!log.length) return null;
  rollDay(observer, ctx.tick);
  const view = seen?.view ?? dayView(model, ctx.tick);

  // A watched rite that came good is a rite that works - for them as well.
  let confirmed = false;
  for (const b of observer.beliefs) {
    if (b.outcome !== event.kind || b.mode === 'prevent') continue;
    if (!satisfiedBy(b.subject, log, view)) continue;
    confirmBelief(ctx, observer, b, clamp01(gain) * 0.5);
    confirmed = true;
  }

  const salience = clamp01(
    event.magnitude * (0.55 + def.ambiguity * 0.45) * (1 + Math.abs(def.valence) * 0.35),
  );
  const desperation = clamp01(
    (1 - Math.min(observer.needs.food, observer.needs.water)) * 0.7 +
      (1 - observer.needs.safety) * 0.5,
  );
  const susceptibility =
    ctx.params.superstitionRate *
    40 *
    salience *
    gain *
    (0.3 + observer.traits.imagination * 0.7) *
    (0.45 + def.ambiguity * 0.85) *
    (0.7 + desperation * 0.9) *
    (confirmed ? 0.3 : 1) *
    (1 - observer.traits.skepticism * 0.55);
  if (susceptibility <= 0.001) return null;

  const own = OWN_FACET[event.kind];
  const all = readings(observer, log, window, event.tick, view, def.valence, model.today).filter((r) => {
    if (own && facetsIn(r.term).includes(own)) return false;
    if (household) return true;
    // Nobody outside the house knows what somebody else does first thing, or
    // which of their habits they let slip today.
    return !leaves(r.term).some((l) => l.t === 'skip' || l.t === 'first');
  });
  if (isPersonal(event)) {
    // As for the hunter themselves: the hunt is the setting, not the suspect.
    const focus = model.today.lastDeliberate;
    if (focus) scopeToTask(all, focus);
  }
  const merged = merge(all);
  if (!merged.length) return null;

  let strongest = 0;
  for (const r of merged) if (r.weight > strongest) strongest = r.weight;
  if (strongest <= 0) return null;
  const plausibility = plausibilityOf(strongest);
  const mode: Hunch['mode'] = def.valence < -0.15 ? 'avoid' : 'do';
  const episode = makeEpisode(ctx, model, event.kind, log, view, isPersonal(event));
  episode.who = model.name;

  for (const reading of attended(merged, strongest, 0.35, observer)) {
    const share = reading.weight / strongest;
    deposit(ctx, observer, reading.term, event.kind, mode, share * susceptibility * plausibility, episode);
  }

  const born = crystallise(ctx, observer, event.kind, salience * 0.7, event);
  if (!born) return null;
  observer.feel = { kind: 'epiphany', until: ctx.tick + days(0.5) };
  prune(observer);
  return born;
}

// ---------------------------------------------------------------- evidence

/** Every atomic cue true of the stretch of memory an occasion was read from. */
function cuesOf(log: ActionRecord[], view: DayView): string[] {
  const keys = new Set<string>();
  for (const r of log) {
    keys.add(`a:${r.activity}`);
    for (const f of r.facets) keys.add(`f:${f}`);
    keys.add(`p:${r.region}`);
    if (r.daypart) keys.add(`t:${r.daypart}`);
    if (r.moon) keys.add(`m:${r.moon}`);
    for (const w of r.near) keys.add(`w:${w}`);
  }
  for (const [activity, count] of Object.entries(view.counts) as [ActivityId, number][]) {
    if (count >= 2) keys.add(`n:${activity}:2`);
    if (count >= 3) keys.add(`n:${activity}:3`);
  }
  if (view.first) keys.add(`1:${view.first}`);
  for (const a of view.overdue) keys.add(`k:${a}`);
  return [...keys];
}

/**
 * The occasion as it was lived: what had been done that day, in what order, and
 * what then happened. Built once per perceived event and shared by every hunch
 * it feeds; specialised into a sentence only when one of them becomes a belief.
 */
function makeEpisode(
  ctx: BeliefContext,
  agent: Agent,
  outcome: EventKind,
  log: ActionRecord[],
  view: DayView,
  personal: boolean,
): Evidence {
  // The latest bout of every activity done today, in order - so a second hunt
  // in the morning is still on the record however much fidgeting followed it.
  const latest = new Map<ActivityId, Bout>();
  for (const b of agent.today.bouts) latest.set(b.activity, b);
  const recent = [...latest.values()].sort((a, b) => a.tick - b.tick).map((b) => ({ ...b }));
  // The occasion log can hold an act whose bout opened yesterday; make sure the
  // freshest record is represented.
  const tail = log[log.length - 1];
  if (tail && !recent.some((b) => b.activity === tail.activity)) {
    recent.push({
      activity: tail.activity,
      n: tail.bout ?? 1,
      tick: tail.tick,
      daypart: tail.daypart ?? daypartOf(tail.tick),
      region: tail.region,
      deliberate: tail.deliberate,
    });
  }
  return {
    tick: ctx.tick,
    day: dayOf(ctx.tick),
    outcome,
    cues: cuesOf(log, view),
    text: '',
    act: null,
    bout: 0,
    part: tail?.daypart ?? daypartOf(ctx.tick),
    outcomePart: daypartOf(ctx.tick),
    region: tail?.region ?? ctx.regionOf(agent.pos),
    personal,
    recent,
  };
}

const ORDINAL = ['', 'first', 'second', 'third', 'fourth', 'fifth'];
const ordinal = (n: number) => ORDINAL[n] ?? `${n}th`;

/** "that evening": when the outcome came, relative to the act. */
const WHEN: Record<Daypart, string> = {
  dawn: 'at first light',
  morning: 'later that morning',
  midday: 'at midday',
  afternoon: 'that afternoon',
  dusk: 'that evening',
  night: 'that night',
};

/** What happened, told plainly. Personal outcomes are told about the person. */
function outcomeTold(kind: EventKind, name: string): string {
  switch (kind) {
    case 'catch':
      return `${name} came home laden`;
    case 'empty':
      return `${name} came home with nothing`;
    case 'injury':
      return `${name} was hurt`;
    default:
      return EVENTS[kind].phrase;
  }
}

/**
 * Turn a shared episode into this belief's piece of evidence: which act it
 * points at, which bout of it, and the sentence that tells it. Told from what
 * actually happened, never from what the Vesk happens to be doing when they make
 * up their mind - "Pe snapped a stick, and then a child was born. Stacking
 * stones brings birth" was the old way, and it said nothing true.
 */
/** Two rules about the same thing that cannot both be kept: one says do it, the other shun it. */
function opposed(a: Belief, b: Belief): boolean {
  // Whatever the outcome named, "avoid" says do not, and "do"/"prevent" say do.
  return (a.mode === 'avoid') !== (b.mode === 'avoid');
}

/** The same occasion told twice is one occasion. */
export function dedupeEvidence(list: Evidence[]): Evidence[] {
  const seen = new Set<string>();
  const out: Evidence[] = [];
  for (const e of list) {
    // Same moment, same person: one occasion, however many people passed it on.
    // (The text alone is not enough: two empty midday hunts on different days
    // read word for word the same, and are two pieces of evidence.)
    const key = `${e.tick}|${e.who ?? ''}|${e.outcome}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(e);
  }
  return out;
}

export function tellEvidence(
  episode: Evidence,
  subject: Term,
  name: string,
  ctx: TermContext,
): Evidence {
  // A watched occasion is told about the person watched.
  name = episode.who ?? name;
  const acts = activitiesIn(subject);
  const counted = countsIn(subject);
  const skipped = skippedIn(subject);
  const parts = partsIn(subject);
  const places = regionsIn(subject);
  const moons = moonsIn(subject);
  const facets = facetsIn(subject);
  const people = peopleIn(subject);
  const firstLeaf = leaves(subject).some((l) => l.t === 'first');

  const recent = episode.recent ?? [];
  let bout: Bout | null = null;
  for (let i = recent.length - 1; i >= 0; i--) {
    const b = recent[i];
    if (!acts.includes(b.activity)) continue;
    const need = counted.find((c) => c.activity === b.activity)?.n ?? 1;
    if (b.n >= need) {
      bout = b;
      break;
    }
    bout ??= b;
  }

  let what: string;
  if (bout) {
    const verb = ACTIVITIES[bout.activity].verb;
    const nth = counted.some((c) => c.activity === bout!.activity) && bout.n >= 2
      ? ` for the ${ordinal(bout.n)} time that day`
      : firstLeaf ? ' first thing that day' : '';
    // When the rule names the hour or the place, it is the hour or the place the
    // occasion matched - a trip that set out in the afternoon and was still
    // going at dusk is told as a trip at dusk if dusk is what was blamed.
    const when = parts.length ? ` ${PART_PHRASE[parts[0]]}` : '';
    const where = places.length ? ` in ${ctx.regionName(places[0])}` : '';
    const moon = moons.length ? ` ${MOON_PHRASE[moons[0]]}` : '';
    const facet = facets.length ? ` ${FACETS[facets[0]].phrase}` : '';
    const who = people.length && ctx.personName(people[0]) ? ` before ${ctx.personName(people[0])}` : '';
    what = `${name} ${verb}${nth}${when}${where}${moon}${facet}${who}`;
  } else if (skipped.length) {
    what = `${name} had let the day go by without ${ACTIVITIES[skipped[0]].gerund}`;
  } else if (places.length) {
    what = `${name} was in ${ctx.regionName(places[0])}`;
  } else if (parts.length) {
    what = `${name} was out ${PART_PHRASE[parts[0]]}`;
  } else if (moons.length) {
    what = `${name} was abroad ${MOON_PHRASE[moons[0]]}`;
  } else if (facets.length) {
    what = `${name} was ${FACETS[facets[0]].phrase}`;
  } else if (people.length && ctx.personName(people[0])) {
    what = `${name} was standing near ${ctx.personName(people[0])}`;
  } else {
    what = `${name} was going about the day`;
  }

  const outcomePart = episode.outcomePart;
  const soon = bout ? episode.tick - bout.tick < TICKS_PER_DAY * 0.12 : true;
  const joint = soon ? '; soon after, ' : `; ${WHEN[outcomePart]}, `;
  const told = `${what}${joint}${outcomeTold(episode.outcome, name)}.`;
  const text = episode.toldBy ? `As ${episode.toldBy} tells it: ${told}` : told;

  return {
    ...episode,
    act: bout?.activity ?? null,
    bout: bout?.n ?? 0,
    part: parts[0] ?? bout?.daypart ?? episode.part,
    region: places[0] ?? bout?.region ?? episode.region,
    text,
  };
}

// ------------------------------------------------------------------ hunches

/**
 * Half-life of an unrepeated coincidence, in days. Long, because the readings
 * that carry the most weight are the novel ones, and by construction those recur
 * rarely; a short memory for suspicion selects against exactly the associations
 * the model exists to produce.
 */
const HUNCH_HALFLIFE = 45;
/**
 * How much accumulated, contingency-weighted evidence it takes before somebody
 * will say it out loud. `STANDOUT` is a multiple of what this Vesk's other
 * suspicions typically weigh; `FLOOR` is the least a conviction can rest on
 * however quiet their life has been. See `crystallise`.
 */
const STANDOUT = 3.8;
const FLOOR = 0.8;
/** Every conviction already held raises the bar for the next by this share. */
const BUDGET = 0.45;
/** The least a single overwhelming personal harm needs, to be avoided after once. */
const ONE_TRIAL_FLOOR = 1.4;
/** A guard against unbounded memory, not a model of how much anyone can notice. */
const MAX_HUNCHES = 80;

/**
 * How little people weigh misses and unexplained outcomes against hits.
 *
 * Cell-A bias: "I did it and it happened" looms; "I did it and nothing happened"
 * and "it happened anyway" barely register. The sceptic is the person for whom
 * they register more - which is all scepticism is, here.
 */
const missBias = (agent: Agent) => 0.2 + agent.traits.skepticism * 0.5;
const strayBias = (agent: Agent) => 0.06 + agent.traits.skepticism * 0.22;

/**
 * What a suspicion is worth once the contingency is taken into account: the
 * accumulated hits, scaled by how often the cue came without the outcome and the
 * outcome without the cue - each discounted by how little anybody notices those.
 */
export function hunchStrength(agent: Agent, h: Hunch): number {
  const hits = Math.max(1, h.noticed);
  const contingency = hits / (hits + missBias(agent) * h.misses + strayBias(agent) * h.stray);
  return h.weight * contingency;
}

/**
 * The few explanations a person actually entertains for one occasion.
 *
 * Every reading of the morning is available, but nobody weighs thirty of them
 * against a shower of rain. Attention takes the handful that stand out - the
 * odd act, the odd hour, the second trip - and the imaginative entertain a few
 * more. Without this, every event filled the suspicion ledger with dozens of
 * passing thoughts at once, and the ledger sat at its cap with coincidences
 * nobody would remember a day later.
 */
function attended<R extends { term: Term; weight: number }>(
  readings: R[],
  strongest: number,
  floor: number,
  agent: Agent,
): R[] {
  const room = 3 + Math.round(agent.traits.imagination * 3);
  const out: R[] = [];
  for (const r of readings) {
    if (r.weight < strongest * floor || !valid(r.term)) continue;
    // Insertion into a short sorted list: cheaper than sorting the field.
    let i = out.length;
    while (i > 0 && out[i - 1].weight < r.weight) i--;
    if (i >= room) continue;
    out.splice(i, 0, r);
    if (out.length > room) out.pop();
  }
  return out;
}

/** Put evidence on the pile for one reading of one occasion. */
export function deposit(
  ctx: BeliefContext,
  agent: Agent,
  subject: Term,
  outcome: EventKind,
  mode: Hunch['mode'],
  amount: number,
  episode?: Evidence,
): void {
  if (amount <= 0) return;
  const key = `${termKey(subject)}|${outcome}|${mode}`;
  const found = agent.hunches.find((h) => h.key === key);
  if (found) {
    found.weight += amount;
    // One occasion is one notice, however many ways it fed this suspicion.
    if (found.lastTick !== ctx.tick) found.noticed += 1;
    found.lastTick = ctx.tick;
    if (episode && found.episodes[found.episodes.length - 1] !== episode) {
      found.episodes.push(episode);
      if (found.episodes.length > 5) found.episodes.shift();
    }
    return;
  }
  agent.hunches.push({
    key,
    subject,
    outcome,
    mode,
    weight: amount,
    noticed: 1,
    misses: 0,
    stray: 0,
    firstTick: ctx.tick,
    lastTick: ctx.tick,
    episodes: episode ? [episode] : [],
  });
}

/**
 * Whichever suspicion has got heavy enough to be a conviction.
 *
 * A belief needs enough contingency-weighted evidence *and* to have been noticed
 * on more than one occasion, so a single overwhelming coincidence is a fright
 * rather than a doctrine. The one exception is the oldest kind of learning
 * there is: something bad, severe, that happened *to you* (Garcia's rats needed
 * one poisoning). That forms a tentative avoidance from a single pairing - and an
 * avoidance is self-sealing, since the act is then never done to be disproved.
 *
 * The bar is relative to their other suspicions - an absolute one sits in the
 * middle of the between-world variance and turns a range of outcomes into two -
 * floored, scaled by temperament, and raised by every conviction already held.
 */
export function crystallise(
  ctx: BeliefContext,
  agent: Agent,
  outcome: EventKind,
  salience: number,
  event: WorldEvent | null,
  oneTrial = false,
  onlyMode?: Hunch['mode'],
): Belief | null {
  // The candidate: the strongest suspicion about this outcome, noticed twice.
  let best: Hunch | null = null;
  let bestStrength = 0;
  let sum = 0;
  for (const h of agent.hunches) {
    const s = hunchStrength(agent, h);
    sum += s;
    if (h.outcome !== outcome || (onlyMode && h.mode !== onlyMode) || h.noticed < 2) continue;
    if (!best || s > bestStrength) {
      best = h;
      bestStrength = s;
    }
  }
  // What a suspicion of theirs typically weighs - *the rest* of the ledger, not
  // counting the candidate. Measured against itself and its few heavy siblings,
  // the bar rose exactly as fast as the evidence did, and the thing that kept
  // happening was the one thing that could never be believed.
  const others = agent.hunches.length - (best ? 1 : 0);
  const standard = others > 0 ? (sum - bestStrength) / others : 0;
  const temperament = 0.8 + agent.traits.skepticism * 0.5;
  const load = 1 + agent.beliefs.length * BUDGET;
  const needed = Math.max(FLOOR, standard * STANDOUT) * temperament * load;
  if (best && bestStrength < needed) best = null;

  /**
   * Crossing the bar makes a conviction likely, not certain. The moment it
   * clicks is idiosyncratic - which matters, because people who lived through
   * the same things carry nearly the same ledger, and a bar crossed by all of
   * them on one occasion is a village having the same epiphany on the same
   * tick. The further over, and the more imaginative, the likelier it lands now.
   */
  if (best) {
    const over = bestStrength / needed - 1;
    const click = clamp01(0.3 + over * 0.6 + agent.traits.imagination * 0.25);
    if (!ctx.rng.chance(click)) best = null;
  }

  // One hurt is enough for some and not for others: the anxious flinch from
  // whatever came before it, the hard-headed put it down to bad luck.
  let tentative = false;
  const flinch = clamp01(0.35 + agent.traits.anxiety * 0.4 - agent.traits.skepticism * 0.3);
  if (!best && oneTrial && ctx.rng.chance(flinch)) {
    for (const h of agent.hunches) {
      if (h.outcome !== outcome || h.mode !== 'avoid' || h.lastTick !== ctx.tick) continue;
      const s = hunchStrength(agent, h);
      if (s < ONE_TRIAL_FLOOR * temperament) continue;
      if (!best || s > bestStrength) {
        best = h;
        bestStrength = s;
      }
    }
    tentative = best !== null;
  }
  if (!best) return null;
  const chosen = best;

  agent.hunches = agent.hunches.filter((h) => h !== chosen);
  agent.watching = agent.watching.filter((w) => w.key !== chosen.key);

  // Already hold it? Then this was confirmation, not discovery.
  const duplicate = agent.beliefs.find(
    (b) => b.outcome === chosen.outcome && sameTerm(b.subject, chosen.subject),
  );
  if (duplicate) {
    confirmBelief(ctx, agent, duplicate, salience * 0.7);
    return null;
  }
  // Held the opposite? Then that is what this overturns: the hunter who swore
  // the midday hunt was lucky, now sure it is the unlucky one.
  const opposite = COMPLEMENT[chosen.outcome];
  if (opposite) {
    agent.beliefs = agent.beliefs.filter(
      (b) => !(b.outcome === opposite && sameTerm(b.subject, chosen.subject)),
    );
  }

  const def = EVENTS[outcome];
  const agency = clamp01(
    def.ambiguity *
      (0.35 + agent.traits.anxiety * 0.55) *
      (0.4 + salience * 0.8) *
      (0.5 + agent.traits.piety * 0.9),
  );
  const aboutPerson = peopleIn(chosen.subject).length > 0;
  const deityId =
    event && !aboutPerson && !isPersonal(event) && ctx.rng.chance(agency)
      ? ctx.ensureDeity(agent, event, salience)
      : null;

  const belief = makeBelief(ctx, agent, chosen.subject, chosen.outcome, deityId, salience, def.valence);
  belief.mode = chosen.mode;
  // Something noticed over and over is held harder from the start than
  // something noticed twice; something noticed once is barely held at all.
  belief.confidence = tentative
    ? 0.3
    : clamp01(belief.confidence + Math.min(0.2, chosen.noticed * 0.03));
  // The same story heard from two mouths is still one occasion.
  belief.evidence = dedupeEvidence(chosen.episodes.map((e) => tellEvidence(e, chosen.subject, agent.name, ctx)));
  // A suspicion somebody else planted, borne out: their idea, now held.
  if (chosen.lineage && !agent.beliefs.some((b) => b.lineage === chosen.lineage)) {
    belief.lineage = chosen.lineage;
    if (chosen.from) {
      belief.originId = chosen.from;
      // Told, and then borne out by their own luck: theirs, primed by talk. The
      // teller was right, as far as they can see.
      (agent.learnedFrom ??= {})[belief.lineage] = { from: chosen.from, how: 'told', borne: true };
      credit(agent, chosen.from, true, 0.8, ctx.agents);
    }
  }
  agent.beliefs.push(belief);
  return belief;
}

/**
 * The feared thing did not come back, and something gets the credit.
 *
 * Called when a stretch of dread runs out quietly. What they did lately - and
 * what the day was like - is read as a possible reason nothing happened. This is
 * how a protective rite is born, and the *only* way one is born: a protective
 * rite is an explanation of relief, so it can only come from relief.
 */
export function wardOff(ctx: BeliefContext, agent: Agent): Belief | null {
  const dread = agent.dread;
  if (!dread) return null;
  rollDay(agent, ctx.tick);

  // What they were doing *lately*, not everything across a frightened week. The
  // whole span drowns the ledger and every belief in the village turns into a ward.
  const window = ctx.params.attributionWindow * 3;
  const log = agent.log.filter((r) => ctx.tick - r.tick <= window);
  if (!log.length) return null;

  const view = dayView(agent, ctx.tick);
  const all = merge(readings(agent, log, window, ctx.tick, view, -1));
  if (!all.length) return null;
  let strongest = 0;
  for (const r of all) if (r.weight > strongest) strongest = r.weight;
  if (strongest <= 0) return null;

  /**
   * Relief teaches, and an anxious person learns it hardest - but one quiet
   * week is not a doctrine. Sized so that surviving a single scare rarely
   * convinces anybody on its own; it takes a few before the same thing is
   * credited twice and crosses.
   */
  const relief = 0.55 * (0.5 + agent.traits.anxiety * 0.9) * (1 - agent.traits.skepticism * 0.5);
  const episode = makeEpisode(ctx, agent, dread.outcome, log, view, false);
  for (const reading of attended(all, strongest, 0.45, agent)) {
    const share = reading.weight / strongest;
    deposit(ctx, agent, reading.term, dread.outcome, 'prevent', share * relief, episode);
  }
  const born = crystallise(ctx, agent, dread.outcome, 0.5, null, false, 'prevent');
  if (born?.evidence) {
    const what = EVENTS[dread.outcome].label.toLowerCase();
    born.evidence = born.evidence.map((e) => ({
      ...e,
      text: e.text.replace(/[;] [^;]*$/, `, waiting for the ${what}; it never came.`),
    }));
  }
  return born;
}

/**
 * How often the ledger is aired out. Suspicions fade over weeks, so there is no
 * reason to touch every hunch of every Vesk every tick.
 */
export const HUNCH_SWEEP = Math.round(TICKS_PER_DAY / 8);
/**
 * How long a suspicion lasts, by how many separate occasions have fed it. A
 * passing thought is gone inside a week; a standing suspicion is still there
 * seasons later. Weighting permanence by repetition is what keeps the ledger
 * from filling with stale heavy hunches that crowd out anything new.
 */
/**
 * How long a suspicion survives with nothing feeding it, by how many occasions
 * have: a passing thought about five days, a twice-noticed one a fortnight, a
 * standing suspicion most of a season.
 */
const STALE: number[] = [];
for (let noticed = 0; noticed <= 8; noticed++) {
  STALE.push(Math.round(TICKS_PER_DAY * 5 * Math.pow(Math.max(1, noticed), 1.35)));
}
const HUNCH_KEEP: number[] = [];
for (let noticed = 0; noticed <= 8; noticed++) {
  const life = HUNCH_HALFLIFE * (0.07 + (Math.min(8, Math.max(1, noticed)) - 1) / 7 * 0.93);
  HUNCH_KEEP.push(Math.pow(0.5, HUNCH_SWEEP / (life * TICKS_PER_DAY)));
}

/**
 * Suspicions fade if nothing keeps feeding them. This is what kills coincidence.
 * Misses fade faster than hits: the times it did not work are the first thing
 * forgotten, which is the other half of how an illusory correlation survives.
 */
export function decayHunches(agent: Agent, tick?: number): void {
  const pile = agent.hunches;
  if (!pile.length) return;

  let kept = 0;
  for (let i = 0; i < pile.length; i++) {
    const h = pile[i];
    const keep = HUNCH_KEEP[Math.min(8, h.noticed)];
    h.weight *= keep;
    const forget = keep * keep;
    h.misses *= forget;
    h.stray *= forget;
    // A thought nothing has brought back to mind is gone, however vivid it was
    // the once - the forgetting curve runs on rehearsal, not on how heavy the
    // first impression was. Weight alone never did this: one sharp occasion
    // deposits enough to linger above any small floor for weeks, and the ledger
    // filled with single coincidences nobody would remember.
    if (tick !== undefined && tick - h.lastTick > STALE[Math.min(8, h.noticed)]) continue;
    if (h.weight > 0.05) pile[kept++] = h;
  }
  if (kept !== pile.length) pile.length = kept;

  if (pile.length > MAX_HUNCHES) {
    pile.sort((a, b) => b.weight - a.weight);
    pile.length = MAX_HUNCHES;
  }
}

export function makeBelief(
  ctx: BeliefContext,
  agent: Agent,
  subject: Term,
  outcome: EventKind,
  deityId: string | null,
  salience: number,
  valence: number,
): Belief {
  const def = EVENTS[outcome];
  const oddness = 0.35 + (1 - noveltyOf(agent, subject)) * 0.2 + (activitiesIn(subject).length > 1 ? 0.3 : 0);

  return {
    id: nextId('b'),
    lineage: nextId('L'),
    subject,
    outcome,
    // A bad outcome does not become a rite. It becomes a rule about what not to
    // do; a rule about what holds it off comes only from relief.
    mode: valence < -0.15 ? 'avoid' : 'do',
    deityId,
    confidence: clamp01(0.3 + salience * 0.35),
    hits: 0,
    misses: 0,
    emotion: clamp01(salience * (0.5 + Math.abs(valence) * 0.6)),
    mci: clamp01(oddness * (0.45 + def.ambiguity * 0.55) + ctx.rng.gauss() * 0.15),
    originId: agent.id,
    bornTick: ctx.tick,
    lastReinforced: ctx.tick,
    schedule: [],
    missRate: 0.15,
    evidence: [],
  };
}

// ------------------------------------------------------------ transmission

/**
 * An idea passes from one head to another.
 *
 * Whether it should is decided elsewhere (interaction.ts). This is the copying,
 * the drift, and the bookkeeping. A belief that is heard rather than lived is
 * marked as such, and carries the teller's evidence - which is what the hearer
 * was told, not anything they saw.
 */
export function adopt(
  ctx: BeliefContext,
  speaker: Agent,
  listener: Agent,
  belief: Belief,
  how: 'told' | 'kin' | 'scolded' = 'told',
): Belief | null {
  speaker.lastConverse = ctx.tick;
  listener.lastConverse = ctx.tick;
  if (listener.beliefs.some((b) => b.lineage === belief.lineage)) return null;
  // Already think something about that very thing? Then this is agreement or
  // argument, not news - it does not become a second, separate conviction.
  if (listener.beliefs.some((b) => b.outcome === belief.outcome && sameTerm(b.subject, belief.subject))) {
    return null;
  }
  // And somebody sure that hunting in company brings luck does not *also* take
  // on, from the next mouth, that it brings empty hands. They argue it (the
  // encounter field does that), and keep the one they had.
  if (listener.beliefs.some((b) => b.confidence > 0.25 && sameTerm(b.subject, belief.subject) && opposed(b, belief))) {
    return null;
  }

  const copy: Belief = {
    ...belief,
    id: nextId('b'),
    subject: belief.subject,
    // Taken on someone's word: well short of how sure they are, by how readily
    // the hearer goes along and how sure the teller sounds. Hearsay is the
    // weakest evidence there is - a neighbour's story is a reason to watch for
    // it, not a conviction. Taught at home is different: a child takes what a
    // parent does as simply how things are done. Being told off in public lands
    // somewhere between - weakly held, but held.
    confidence: clamp01(
      belief.confidence *
        (how === 'kin'
          ? 0.7 + listener.traits.conformity * 0.2
          : how === 'scolded'
            ? 0.3 + listener.traits.conformity * 0.25
            : 0.42 + listener.traits.conformity * 0.26 + speaker.traits.charisma * 0.1),
    ),
    hits: 0,
    misses: 0,
    schedule: [],
    missRate: 0.15,
    bornTick: ctx.tick,
    lastReinforced: ctx.tick,
    originId: speaker.id,
    // What they were told is the teller's story, and is remembered as such.
    evidence: dedupeEvidence(
      (belief.evidence ?? []).map((e) =>
        e.text.startsWith('As ') ? e : { ...e, text: `As ${speaker.name} tells it: ${e.text}` },
      ),
    ).slice(-2),
    heard: true,
  };

  // Retellings drift, and the drift is structural: a detail is lost, a detail is
  // added, the rule flips, or the rite acquires a second half. A child copying a
  // parent, or somebody stopped mid-act and told why, does not drift: what is
  // copied is the act itself, not an account of it.
  if (how === 'told' && ctx.rng.chance(ctx.params.mutationRate)) {
    const mutated = mutate(ctx, listener, copy.subject);
    if (mutated) {
      copy.subject = mutated;
      copy.lineage = nextId('L');
    } else {
      // The rule flips: what was done is now shunned, or the reverse. It does
      // not flip into a protective rite - "keeps it away" is learned from relief
      // (`wardOff`), and a taboo misheard as a ward is confirmed by every quiet
      // day after, which let one retelling sweep a whole village.
      copy.mode = copy.mode === 'do' ? 'avoid' : 'do';
      copy.lineage = nextId('L');
    }
    if (listener.beliefs.some((b) => b.outcome === copy.outcome && sameTerm(b.subject, copy.subject))) {
      return null;
    }
    // What they now believe is not what the story was about, and the story they
    // remember should say so rather than pretend to support the new rule.
    copy.evidence = (copy.evidence ?? []).slice(-1).map((e) => ({
      ...e,
      text: `Half-heard from ${speaker.name}, who told it differently: ${e.text.replace(/^As [^:]+ tells it: /, '')}`,
    }));
  }

  if (copy.deityId && !listener.deityIds.includes(copy.deityId)) {
    listener.deityIds.push(copy.deityId);
  }
  listener.beliefs.push(copy);
  prune(listener);
  return copy;
}

/** One structural change to an idea, drawn from what the hearer knows. */
function mutate(ctx: BeliefContext, listener: Agent, subject: Term): Term | null {
  const roll = ctx.rng.next();

  if (roll < 0.3) {
    // Something gets added: a circumstance, an hour, a place, or another act.
    const r = ctx.rng.next();
    const extra: Term =
      r < 0.3
        ? facetTerm(ctx.rng.pick(knownFacets(listener)))
        : r < 0.55
          ? timeTerm(ctx.rng.pick(DAYPARTS))
          : r < 0.75
            ? placeTerm(ctx.rng.int(REGION_COUNT))
            : actTerm(ctx.rng.pick(ACTIVITY_IDS));
    return compose(subject, extra, ctx.rng.chance(0.5) ? 'all' : 'with');
  }

  if (roll < 0.55 && 'terms' in subject) {
    return simplify(subject, ctx.rng.int(subject.terms.length));
  }

  if (roll < 0.8) {
    const swapped: Term = { t: 'act', activity: ctx.rng.pick(ACTIVITY_IDS) };
    return valid(swapped) ? swapped : null;
  }

  return null;
}

function knownFacets(listener: Agent): FacetId[] {
  const known = Object.keys(listener.experience.facets) as FacetId[];
  return known.length ? known : ['alone'];
}

/**
 * Two convictions about the same outcome fusing into one.
 *
 * Nobody decides that two rites belong together; it happens because holding both
 * separately is harder than holding one longer one.
 */
export function maybeFuse(ctx: BeliefContext, agent: Agent): Belief | null {
  if (agent.beliefs.length < 2) return null;
  const strong = agent.beliefs.filter((b) => b.confidence > 0.45);
  if (strong.length < 2) return null;

  const a = ctx.rng.pick(strong);
  const b = ctx.rng.pick(strong.filter((x) => x.id !== a.id && x.outcome === a.outcome && x.mode === a.mode));
  if (!b) return null;

  const kind = ctx.rng.chance(0.45) ? 'with' : ctx.rng.chance(0.5) ? 'then' : 'any';
  const fused = compose(a.subject, b.subject, kind);
  if (!fused) return null;
  if (agent.beliefs.some((x) => sameTerm(x.subject, fused) && x.outcome === a.outcome)) return null;

  const belief: Belief = {
    ...a,
    id: nextId('b'),
    lineage: nextId('L'),
    subject: fused,
    confidence: Math.min(0.75, (a.confidence + b.confidence) / 2),
    hits: 0,
    misses: 0,
    schedule: [],
    missRate: 0.15,
    bornTick: ctx.tick,
    lastReinforced: ctx.tick,
    evidence: [...(a.evidence ?? []), ...(b.evidence ?? [])].slice(-5),
  };
  agent.beliefs.push(belief);
  a.confidence *= 0.8;
  b.confidence *= 0.8;
  prune(agent);
  return belief;
}

// ------------------------------------------------------------------ upkeep

export function decayBeliefs(agent: Agent): Belief[] {
  for (const belief of agent.beliefs) {
    belief.confidence = clamp01(belief.confidence - perDay(0.016));
  }
  return prune(agent);
}

function prune(agent: Agent): Belief[] {
  const dropped = agent.beliefs.filter((b) => b.confidence <= 0.05);
  agent.beliefs = agent.beliefs.filter((b) => b.confidence > 0.05);
  if (agent.beliefs.length > MAX_BELIEFS) {
    agent.beliefs.sort((a, b) => b.confidence - a.confidence);
    dropped.push(...agent.beliefs.splice(MAX_BELIEFS));
  }
  if (dropped.length) {
    const gone = new Set(dropped.map((b) => b.id));
    agent.expectations = agent.expectations.filter((e) => !gone.has(e.beliefId));
  }
  return dropped;
}

/**
 * What a person's prohibitions forbid, read off the shape of each one.
 *
 * Prohibitions generalise exactly as beliefs do, and how they constrain depends
 * on what they are about. An unqualified act is not done at all. A counted act is
 * done at most so many times a day. An act at an hour waits for the hour to pass.
 * An hour alone keeps them in. A place empties out. A habit whose omission is
 * feared becomes something owed every day.
 */
export interface Dread {
  /** Acts they will not perform at all. */
  activities: Set<ActivityId>;
  /** Circumstances they will not put themselves in. */
  facets: Set<FacetId>;
  /** Places, with how badly they fear each. */
  regions: Map<number, number>;
  /** The most bouts of an act they will do in one day. */
  limits: Map<ActivityId, number>;
  /** Parts of the day they will not be out in at all. */
  parts: Set<Daypart>;
  /** Acts they will not do at particular parts of the day. */
  timed: Map<ActivityId, Set<Daypart>>;
  /** Moon phases under which they keep in. */
  moons: Set<MoonPhase>;
  /** Acts they must not let a day pass without. */
  owed: Set<ActivityId>;
}

/**
 * The dread of somebody who holds no prohibition at all - most of the village,
 * most of the time. Shared and never written to: this is asked for every Vesk
 * every turn, and building fresh empty sets for each was pure garbage.
 */
const NO_DREAD: Dread = {
  activities: new Set(),
  facets: new Set(),
  regions: new Map(),
  limits: new Map(),
  parts: new Set(),
  timed: new Map(),
  moons: new Set(),
  owed: new Set(),
};

/**
 * The rules a Vesk carries, derived once per set of rules. `dreadOf` is asked by
 * the chooser, the fidget and the urge to transgress every tick; the answer only
 * changes when a prohibition is gained, lost, crosses the bar, or its conviction
 * moves by a noticeable step (which is what the bucketed confidence in the key
 * is for - it sizes how much a place is feared).
 */
const DREAD = new WeakMap<Agent, { sig: string; piety: number; dread: Dread }>();

export function dreadOf(agent: Agent): Dread {
  let sig = '';
  for (const b of agent.beliefs) if (b.mode === 'avoid' && b.confidence >= 0.3) sig += b.id + termKey(b.subject) + ':' + ((b.confidence * 40) | 0) + ',';
  if (!sig) return NO_DREAD;
  const cached = DREAD.get(agent);
  if (cached && cached.sig === sig && cached.piety === agent.traits.piety) {
    return cached.dread;
  }
  const dread = computeDread(agent);
  DREAD.set(agent, { sig, piety: agent.traits.piety, dread });
  return dread;
}

function computeDread(agent: Agent): Dread {
  const dread: Dread = {
    activities: new Set(),
    facets: new Set(),
    regions: new Map(),
    limits: new Map(),
    parts: new Set(),
    timed: new Map(),
    moons: new Set(),
    owed: new Set(),
  };

  for (const b of agent.beliefs) {
    if (b.mode !== 'avoid' || b.confidence < 0.3) continue;
    const subject = b.subject;
    const all = leaves(subject);
    const bareActs = all.flatMap((l) => (l.t === 'act' ? [l.activity] : []));
    const counted = countsIn(subject);
    const fs = facetsIn(subject);
    const rs = regionsIn(subject);
    const ps = partsIn(subject);
    const ms = moonsIn(subject);
    const ks = skippedIn(subject);
    const people = peopleIn(subject).length;
    const occasion = subject.t !== 'with' && subject.t !== 'then' && subject.t !== 'any';

    for (const k of ks) dread.owed.add(k);
    for (const c of counted) {
      dread.limits.set(c.activity, Math.min(dread.limits.get(c.activity) ?? Infinity, c.n - 1));
    }
    if (occasion && !counted.length && !ks.length) {
      const plainAct = bareActs.length === 1 && !fs.length && !rs.length && !ms.length;
      if (plainAct && !ps.length) dread.activities.add(bareActs[0]);
      else if (plainAct && ps.length) {
        const set = dread.timed.get(bareActs[0]) ?? new Set<Daypart>();
        for (const p of ps) set.add(p);
        dread.timed.set(bareActs[0], set);
      }
      if (!bareActs.length && !people) {
        if (fs.length) for (const f of fs) dread.facets.add(f);
        if (!fs.length && !rs.length) {
          for (const p of ps) dread.parts.add(p);
          for (const m of ms) dread.moons.add(m);
        }
      }
    }
    for (const r of rs) {
      const weight = b.confidence * (0.5 + agent.traits.piety * 0.9);
      dread.regions.set(r, Math.max(dread.regions.get(r) ?? 0, weight));
    }
  }
  return dread;
}

export { termKey };
