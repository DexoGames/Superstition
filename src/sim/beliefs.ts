import { clamp, clamp01, dist, nextId, type Rng } from './rng';
import { TICKS_PER_DAY, days, perDay } from './time';
import { REGION_COUNT } from './context';
import { ACTIVITIES, ACTIVITY_IDS, FACETS, novelty } from './activities';
import {
  actTerm,
  activitiesIn,
  compose,
  facetTerm,
  pairTerm,
  placeTerm,
  facetsIn,
  peopleIn,
  phraseOf,
  regionsIn,
  sameTerm,
  satisfiedBy,
  simplify,
  termKey,
  valid,
  type TermContext,
} from './terms';
import {
  EVENTS,
  type ActionRecord,
  type ActivityId,
  type Agent,
  type Belief,
  type ChronicleKind,
  type Hunch,
  type EventKind,
  type FacetId,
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
}

export const MAX_BELIEFS = 8;

/** What you would do *at* somebody you had decided was behind the weather. */
const PERSON_RITES: ActivityId[] = ['kneel', 'offer', 'chant', 'silence', 'ochre'];

const PERSON_WEIGHT = 2.0;

// ---------------------------------------------------------------- phrasing

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Renders a belief the way its holder would say it out loud. */
export function beliefText(belief: Belief, deity: string | null, ctx: TermContext): string {
  const subject = phraseOf(belief.subject, ctx);
  const what = EVENTS[belief.outcome].label.toLowerCase();

  switch (belief.mode) {
    case 'avoid':
      return deity
        ? `${cap(subject)} angers ${deity}, who answers with ${what}.`
        : `${cap(subject)} draws ${what}. Nobody does it.`;
    case 'prevent':
      return deity
        ? `${cap(subject)} keeps ${deity} from sending ${what}.`
        : `${cap(subject)} keeps the ${what} off.`;
    default:
      return deity
        ? `${deity} sends ${what} to those who keep to ${subject}.`
        : `${cap(subject)} brings ${what}.`;
  }
}

/** The same belief as a clause, for splicing into a longer sentence. */
export function beliefClause(belief: Belief, deity: string | null, ctx: TermContext): string {
  const subject = phraseOf(belief.subject, ctx);
  const what = EVENTS[belief.outcome].label.toLowerCase();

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

// ------------------------------------------------------------- experience

export function noteExperience(agent: Agent, record: ActionRecord): void {
  const e = agent.experience;
  e.activities[record.activity] = (e.activities[record.activity] ?? 0) + 1;
  e.regions[record.region] = (e.regions[record.region] ?? 0) + 1;
  for (const facet of record.facets) {
    e.facets[facet] = (e.facets[facet] ?? 0) + 1;
    const key = `${record.activity}|${facet}`;
    e.pairs[key] = (e.pairs[key] ?? 0) + 1;
  }
}

const seenActivity = (agent: Agent, id: ActivityId) => agent.experience.activities[id] ?? 0;
const seenFacet = (agent: Agent, id: FacetId) => agent.experience.facets[id] ?? 0;
const seenRegion = (agent: Agent, r: number) => agent.experience.regions[r] ?? 0;
const harmIn = (agent: Agent, r: number) => agent.experience.harm[r] ?? 0;

/**
 * How bad a name this ground has, to this person. 0..1.
 *
 * Deliberately *not* divided by how often they have been here. A place that has
 * hurt you six times has hurt you six times, and the fact that you live there is
 * not a mitigation - it is the complaint.
 */
const reputation = (agent: Agent, r: number) => clamp01(harmIn(agent, r) / 9);
const seenPair = (agent: Agent, a: ActivityId, f: FacetId) =>
  agent.experience.pairs[`${a}|${f}`] ?? 0;

/** How novel a whole idea is, which is the average novelty of what it names. */
export function noveltyOf(agent: Agent, term: Term): number {
  const parts = [
    ...activitiesIn(term).map((a) => novelty(seenActivity(agent, a))),
    ...facetsIn(term).map((f) => novelty(seenFacet(agent, f))),
    ...regionsIn(term).map((r) => novelty(seenRegion(agent, r))),
  ];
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
}

/**
 * Asymmetric updating. A failure never costs what a success gained, because the
 * failure gets explained away first - by piety, by everyone else still believing,
 * by how settled the faith is, and by how much is already invested in the idea.
 */
export function disconfirmBelief(ctx: BeliefContext, agent: Agent, belief: Belief): void {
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
  const rate = 0.2 * (1 - rationalise) * (1 - extinctionResistance(belief) * 0.85);
  belief.confidence = clamp01(belief.confidence - rate * belief.confidence);
  agent.devotion = clamp01(agent.devotion - 0.01);
}

/**
 * Log an act with everything true about it, and start the clock on whatever the
 * person now expects. This is what makes prayers answerable - and what gives the
 * player something to answer.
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
  const record: ActionRecord = {
    tick: ctx.tick,
    activity,
    facets,
    region,
    near,
    pos: { ...agent.pos },
    deliberate,
  };
  agent.log.push(record);
  noteExperience(agent, record);

  const cutoff = ctx.tick - ctx.params.attributionWindow;
  while (agent.log.length && agent.log[0].tick < cutoff) agent.log.shift();

  for (const belief of agent.beliefs) {
    if (!satisfiedBy(belief.subject, agent.log)) continue;
    if (agent.expectations.some((e) => e.beliefId === belief.id)) continue;
    agent.expectations.push({
      beliefId: belief.id,
      outcome: belief.outcome,
      deadline: ctx.tick + ctx.params.expectationWindow,
      witnesses,
    });
  }
  return record;
}

/**
 * Expectations that ran out of time.
 *
 * For a rite, silence is a failure. For a protective rite it is the whole point:
 * the feared thing did not happen, which is exactly what was promised. That
 * asymmetry is why protective beliefs are nearly impossible to shift.
 */
export function resolveExpectations(ctx: BeliefContext, agent: Agent): void {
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

/**
 * All the ways a stretch of memory can be read as a cause.
 *
 * One occasion yields the act, the act in its circumstances, the circumstances
 * alone, and the place. Pairs of occasions yield combinations and sequences - so
 * "chanting, and then kneeling" is available as an explanation without anyone
 * having written down that chanting and kneeling go together.
 */
function readings(agent: Agent, log: ActionRecord[], window: number, tick: number): Reading[] {
  const out: Reading[] = [];
  const recencyOf = (r: ActionRecord) =>
    Math.pow(Math.max(0.02, 1 - (tick - r.tick) / window), 1.6);

  for (const record of log) {
    const recency = recencyOf(record);
    const actNovel = novelty(seenActivity(agent, record.activity));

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
        weight: recency * def.weight * pairNovel * (0.45 + actNovel * 0.55) * 1.5,
      });
      out.push({
        term: facetTerm(facet),
        weight: recency * def.weight * facetNovel * 0.75,
      });
    }

    // Two roads to suspecting a place: not knowing it, or knowing exactly what
    // it has done to you.
    const regionNovel = novelty(seenRegion(agent, record.region));
    const known = reputation(agent, record.region);
    // Sized so a place with a bad history *competes* with an odd act rather
    // than beating it. At 1.9 every belief in the village became a belief about
    // ground, which is its own kind of monotony - the whole point is that a
    // taboo can attach to an act, a circumstance, a place or a person, and which
    // one wins should depend on what actually happened.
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
      const base = recencyOf(b) * pairNovel * closeness * (0.3 + agent.traits.imagination * 0.9);

      const first = actTerm(a.activity);
      const second = actTerm(b.activity);
      out.push({ term: pairTerm('then', first, second), weight: base * 0.55 });
      out.push({ term: pairTerm('with', first, second), weight: base * 0.45 });
    }
  }

  return out;
}

/** The main event: somebody sees something happen and decides what caused it. */
export function perceiveEvent(ctx: BeliefContext, agent: Agent, event: WorldEvent): boolean {
  const reach = event.radius + 9;
  const d = dist(agent.pos, event.pos);
  if (d > reach) return false;

  const def = EVENTS[event.kind];
  const proximity = 1 - d / reach;
  const salience = clamp01(
    event.magnitude *
      (0.55 + def.ambiguity * 0.45) *
      (0.35 + proximity * 0.65) *
      (1 + Math.abs(def.valence) * 0.35),
  );

  // The ground keeps its own account, whether or not anybody has yet decided
  // what it means.
  if (def.valence < -0.25) {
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
   * in particular*.
   *
   * This is the state the old model had no room for at all. A near miss set a
   * mood flag for a few minutes and changed no behaviour; the protective-belief
   * path fired on an unrelated timer that had nothing to do with being scared.
   * So the most natural superstition there is - do something, anything, and
   * then credit it when the terrible thing does not come back - could not
   * happen. Now it is the main way protective rites are born.
   */
  if (def.valence < -0.5 && salience > 0.45) {
    const span = days(1.5 + agent.traits.anxiety * 3);
    agent.dread = {
      outcome: event.kind,
      until: ctx.tick + span,
      // Refreshed rather than restarted, so a thing that keeps happening never
      // gets to the quiet stretch that would let something take credit for it.
      since: agent.dread?.outcome === event.kind ? agent.dread.since : ctx.tick,
    };
    if (agent.dread.outcome === event.kind) agent.dread.since = ctx.tick;
  }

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
      disconfirmBelief(ctx, agent, belief);
      agent.feel = { kind: 'doubt', until: ctx.tick + days(0.6) };
    } else {
      confirmBelief(ctx, agent, belief, salience, exp.witnesses);
      confirmedSomething = true;
    }
  }
  agent.expectations = pending;

  if (salience < 0.16) return confirmedSomething;

  const alreadyExplained = agent.beliefs.some((b) => b.outcome === event.kind && b.confidence > 0.5);

  /**
   * How ready this person is to read a cause into what just happened. Exactly
   * the factors that used to gate a coin flip - it is now a *gain* on how much
   * evidence the occasion deposits, rather than a chance of inventing a
   * conviction outright.
   */
  /**
   * Want makes people credulous, and this is where that enters the model.
   *
   * A Vesk who is fed, watered and warm weighs a coincidence about as well as
   * anybody can. A hungry one is looking much harder for a reason, and a
   * frightened one harder still - which is why hard times are when doctrine
   * gets made, and why the interesting thing to do to a village is not to kill
   * it but to make it uncomfortable.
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
    (0.3 + agent.traits.imagination * 0.7) *
    (0.45 + def.ambiguity * 0.85) *
    (0.7 + desperation * 0.9) *
    (confirmedSomething ? 0.25 : 1) *
    (alreadyExplained ? 0.4 : 1) *
    (1 - agent.traits.skepticism * 0.55);
  if (def.valence < 0) susceptibility *= 0.7 + agent.traits.anxiety * 0.9;
  if (susceptibility <= 0.001) return confirmedSomething;

  // 2. Every reading of everything they were recently doing, plus everybody who
  // was standing in it. All of them get weight - none of them wins outright.
  const window = ctx.params.attributionWindow;
  const log = agent.log.filter((r) => event.tick - r.tick <= window);
  const all = readings(agent, log, window, event.tick);

  for (const other of ctx.agents) {
    if (!other.alive || other.id === agent.id) continue;
    if (other.traits.charisma <= 0.45) continue;
    const away = dist(other.pos, event.pos);
    if (away > event.radius + 1) continue;
    all.push({
      term: {
        t: 'all',
        terms: [
          { t: 'act', activity: ctx.rng.pick(PERSON_RITES) },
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
  if (!all.length) return confirmedSomething;

  /**
   * 3. Deposit the evidence.
   *
   * Shares are taken against the strongest reading, so an occasion is worth
   * about the same however many ways there are to read it - otherwise a busy
   * morning would convince somebody of something purely by offering more
   * candidates.
   *
   * But the *size* of the whole deposit is scaled by how plausible that best
   * reading actually was, and that second part is load-bearing. Without it the
   * normalisation quietly cancels the novelty model: a veteran and a novice
   * both convince in the same two coincidences, because whatever each one's
   * best candidate is, it gets the same full share. Scaling by the absolute
   * plausibility restores the thing the whole attribution model is built on -
   * a man who has chopped wood every day of his life has *no good candidate*,
   * so it takes far more to convince him of anything at all.
   */
  const strongest = Math.max(...all.map((r) => r.weight));
  if (strongest <= 0) return confirmedSomething;
  const PLAUSIBLE = 2.2;
  const plausibility = 0.12 + 0.88 * clamp01(strongest / PLAUSIBLE);

  const mode: Hunch['mode'] =
    def.valence < -0.15 ? (ctx.rng.chance(0.16) ? 'prevent' : 'avoid') : 'do';

  for (const reading of all) {
    if (!valid(reading.term)) continue;
    const share = reading.weight / strongest;
    // Only the plausible half of the field is worth remembering at all; the
    // long tail would fill the ledger with noise and dilute the decay.
    if (share < 0.28) continue;
    deposit(ctx, agent, reading.term, event.kind, mode, share * susceptibility * plausibility);
  }

  // 4. Has anything been noticed often enough to be worth saying out loud?
  const born = crystallise(ctx, agent, event.kind, salience, event);
  if (!born) return confirmedSomething;

  const belief = born;
  agent.feel = { kind: 'epiphany', until: ctx.tick + days(0.6) };
  prune(agent);
  ctx.onFormed(agent, belief, event);
  return true;
}

// ------------------------------------------------------------------ hunches

/**
 * Half-life of an unrepeated coincidence, in days.
 *
 * Very long, and it has to be, for two reasons.
 *
 * The readings that carry the most weight are the novel ones - an act they
 * hardly ever perform, in a circumstance they are hardly ever in - and *by
 * construction* those recur rarely. A short memory for suspicion selects against
 * exactly the associations the model exists to produce.
 *
 * And the level a suspicion plateaus at is set by this against the deposit rate.
 * That plateau has to sit above the conviction threshold or nothing is ever
 * believed; the threshold has to sit high enough that how much each occasion is
 * *worth* still decides how many are needed. Those two constraints together are
 * what fixes this number, and shortening it quietly re-flattens every difference
 * between one Vesk and another.
 */
const HUNCH_HALFLIFE = 45;
/**
 * How much accumulated evidence it takes before somebody will say it out loud.
 *
 * `STANDOUT` is a multiple of what this Vesk's *other* suspicions typically
 * weigh, and `FLOOR` is the least a conviction can rest on however quiet their
 * life has been. See `crystallise` for why the bar has to be relative: an
 * absolute one sits in the middle of the between-world variance and turns a
 * range of outcomes into two.
 *
 * Too low and the "noticed at least twice" floor decides everything, flattening
 * novelty, scepticism and plausibility into the same two coincidences for
 * everybody. Too high and nothing ever clears it. In between, how many occasions
 * somebody needs depends on how much each one is worth to *them*, which is the
 * entire point.
 */
const STANDOUT = 4.2;
const FLOOR = 2.1;
/**
 * How many half-noticed things a Vesk can be carrying at once.
 *
 * Generous, and it has to be. At forty-eight the ledger sat permanently full in
 * every village, which meant hunches were being evicted faster than repetition
 * could mature them: the heaviest suspicion in the place plateaued at about a
 * third of what it takes to become a conviction, and most villages never came to
 * believe anything at all. The cap is a guard against unbounded memory, not a
 * model of how much anybody can notice.
 */
const MAX_HUNCHES = 80;

/** Put evidence on the pile for one reading of one occasion. */
export function deposit(
  ctx: BeliefContext,
  agent: Agent,
  subject: Term,
  outcome: EventKind,
  mode: Hunch['mode'],
  amount: number,
): void {
  if (amount <= 0) return;
  const key = `${termKey(subject)}|${outcome}|${mode}`;
  const found = agent.hunches.find((h) => h.key === key);
  if (found) {
    found.weight += amount;
    found.noticed += 1;
    found.lastTick = ctx.tick;
    return;
  }
  agent.hunches.push({
    key,
    subject,
    outcome,
    mode,
    weight: amount,
    noticed: 1,
    firstTick: ctx.tick,
    lastTick: ctx.tick,
  });
}

/**
 * Whichever suspicion has got heavy enough to be a conviction.
 *
 * A belief needs *both* enough accumulated weight and to have been noticed on
 * more than one occasion, so a single overwhelming coincidence is a fright
 * rather than a doctrine. That second condition is what stops the old
 * one-event-one-belief behaviour creeping back in through a large salience.
 */
export function crystallise(
  ctx: BeliefContext,
  agent: Agent,
  outcome: EventKind,
  salience: number,
  event: WorldEvent | null,
): Belief | null {
  /**
   * What it takes to be convinced is a judgement against your own other
   * suspicions, not against a number.
   *
   * An absolute threshold sounds right and is not. How heavy a suspicion gets
   * depends on how eventful a life this particular village has had, and that
   * varies enormously between worlds: measured across six seeds, the heaviest
   * suspicion anyone held plateaued anywhere from 2.2 to 6.0. A fixed bar
   * sitting in the middle of that spread does not produce a range of outcomes,
   * it produces two - villages that clear it constantly and end up with two
   * hundred ideas, and villages that never clear it and go their whole existence
   * believing nothing at all. That is the "random, and yet samey" failure in its
   * purest form, and no amount of tuning the number fixes it, because the number
   * is being asked to be absolute about a quantity that is not.
   *
   * So: an explanation convinces when it stands out from the other explanations
   * you are carrying. `standard` is what a suspicion of yours typically weighs;
   * the bar is a multiple of that, floored so that somebody who suspects almost
   * nothing cannot be convinced by almost nothing.
   */
  let sum = 0;
  let count = 0;
  for (const h of agent.hunches) {
    if (h.noticed < 2) continue;
    sum += h.weight;
    count += 1;
  }
  const standard = count ? sum / count : 0;
  // Sceptics need more before they will commit; the credulous need less. The
  // range is deliberately narrow: temperament should shade how much evidence
  // somebody wants, not swamp how much the evidence is actually worth.
  const needed = Math.max(FLOOR, standard * STANDOUT) * (0.8 + agent.traits.skepticism * 0.5);

  let best: Hunch | null = null;
  for (const h of agent.hunches) {
    if (h.outcome !== outcome) continue;
    if (h.noticed < 2 || h.weight < needed) continue;
    if (!best || h.weight > best.weight) best = h;
  }
  if (!best) return null;

  agent.hunches = agent.hunches.filter((h) => h !== best);

  // Already hold it? Then this was confirmation, not discovery.
  const duplicate = agent.beliefs.find(
    (b) => b.outcome === best!.outcome && sameTerm(b.subject, best!.subject),
  );
  if (duplicate) {
    confirmBelief(ctx, agent, duplicate, salience * 0.7);
    return null;
  }

  const def = EVENTS[outcome];
  const agency = clamp01(
    def.ambiguity *
      (0.35 + agent.traits.anxiety * 0.55) *
      (0.4 + salience * 0.8) *
      (0.5 + agent.traits.piety * 0.9),
  );
  const aboutPerson = peopleIn(best.subject).length > 0;
  const deityId =
    event && !aboutPerson && ctx.rng.chance(agency)
      ? ctx.ensureDeity(agent, event, salience)
      : null;

  const belief = makeBelief(ctx, agent, best.subject, best.outcome, deityId, salience, def.valence);
  belief.mode = best.mode;
  // Something noticed over and over is held harder from the start than
  // something noticed twice.
  belief.confidence = clamp01(belief.confidence + Math.min(0.2, best.noticed * 0.03));
  agent.beliefs.push(belief);
  return belief;
}

/**
 * The feared thing did not come back, and something gets the credit.
 *
 * Called when a stretch of dread runs out quietly. Everything they did while
 * frightened is read as a possible reason nothing happened - which is exactly
 * how a protective rite is born, and why they are the hardest beliefs in the
 * world to shift: they are confirmed by ordinary life continuing.
 */
export function wardOff(ctx: BeliefContext, agent: Agent): Belief | null {
  const dread = agent.dread;
  if (!dread) return null;

  // What they were doing *lately*, not everything across a frightened week. The
  // whole span drowns the ledger: a scare lasting days deposits protective
  // weight on scores of readings at once, and every belief in the village turns
  // into a ward.
  const window = ctx.params.attributionWindow * 3;
  const log = agent.log.filter((r) => ctx.tick - r.tick <= window);
  if (!log.length) return null;

  const all = readings(agent, log, window, ctx.tick);
  if (!all.length) return null;
  const strongest = Math.max(...all.map((r) => r.weight));
  if (strongest <= 0) return null;

  /**
   * Relief teaches, and an anxious person learns it hardest - but one quiet
   * week is not a doctrine. This is sized so that surviving a single scare
   * rarely convinces anybody on its own; it takes a few before the same thing
   * is credited twice and crosses.
   */
  const relief = 0.55 * (0.5 + agent.traits.anxiety * 0.9) * (1 - agent.traits.skepticism * 0.5);
  for (const reading of all) {
    if (!valid(reading.term)) continue;
    const share = reading.weight / strongest;
    if (share < 0.45) continue;
    deposit(ctx, agent, reading.term, dread.outcome, 'prevent', share * relief);
  }
  return crystallise(ctx, agent, dread.outcome, 0.5, null);
}

/**
 * How often the ledger is aired out. Suspicions fade over weeks, so there is no
 * reason to touch every hunch of every Vesk every tick - which was costing more
 * than the attribution it supports.
 */
export const HUNCH_SWEEP = Math.round(TICKS_PER_DAY / 8);
/**
 * How long a suspicion lasts, by how many separate occasions have fed it.
 *
 * A passing thought and a standing suspicion do not fade at the same rate. Noticed
 * once, something is gone inside a week; noticed eight times it is still there
 * seasons later, which is `HUNCH_HALFLIFE` proper.
 *
 * This is also the thing that keeps the ledger under its cap, and the cap is not
 * fit to do that job itself. With one half-life for everything, every Vesk in
 * every village sat permanently at `MAX_HUNCHES`, full of old suspicions that
 * were no longer recurring - and since eviction goes by weight and decay is
 * uniform, an old heavy hunch outranks a new one forever. A new suspicion was
 * therefore thrown away before it could ever be noticed a second time, so the
 * village stopped being able to learn anything at all: measured over six seeds,
 * the heaviest suspicion in the place fell monotonically from 2.9 to 1.4 across
 * sixty days and three of the six ended holding no beliefs whatsoever. Weighting
 * permanence by repetition is what makes room, and it makes it in the right
 * place, because a thing noticed once is exactly what should be forgotten first.
 */
const HUNCH_KEEP: number[] = [];
for (let noticed = 0; noticed <= 8; noticed++) {
  const life = HUNCH_HALFLIFE * (0.07 + (Math.min(8, Math.max(1, noticed)) - 1) / 7 * 0.93);
  HUNCH_KEEP.push(Math.pow(0.5, HUNCH_SWEEP / (life * TICKS_PER_DAY)));
}

/** Suspicions fade if nothing keeps feeding them. This is what kills coincidence. */
export function decayHunches(agent: Agent): void {
  const pile = agent.hunches;
  if (!pile.length) return;

  // In place, and only compacting when something has actually gone: a filter per
  // agent per sweep is a lot of garbage for a list that usually loses nothing.
  let kept = 0;
  for (let i = 0; i < pile.length; i++) {
    const h = pile[i];
    h.weight *= HUNCH_KEEP[Math.min(8, h.noticed)];
    if (h.weight > 0.05) pile[kept++] = h;
  }
  if (kept !== pile.length) pile.length = kept;

  if (pile.length > MAX_HUNCHES) {
    pile.sort((a, b) => b.weight - a.weight);
    pile.length = MAX_HUNCHES;
  }
}

/**
 * The other way a belief is born: a feared thing did *not* happen.
 *
 * Somebody who has been dreading a disaster, and who has been doing something
 * unusual, may decide the one is holding off the other. Nothing needs to occur
 * for this - which is precisely why protective rites are so easy to acquire and
 * so hard to lose.
 */
export function maybeProtective(ctx: BeliefContext, agent: Agent, feared: EventKind): Belief | null {
  const window = ctx.params.attributionWindow;
  const log = agent.log.filter((r) => ctx.tick - r.tick <= window);
  if (!log.length) return null;

  const chosen = ctx.rng.weighted(readings(agent, log, window, ctx.tick), (r) => r.weight);
  if (!chosen || !valid(chosen.term)) return null;
  if (agent.beliefs.some((b) => b.outcome === feared && sameTerm(b.subject, chosen.term))) {
    return null;
  }

  const belief = makeBelief(ctx, agent, chosen.term, feared, null, 0.5, -0.5);
  belief.mode = 'prevent';
  agent.beliefs.push(belief);
  prune(agent);
  return belief;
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
    // do - unless it becomes a rule about what to do to keep it away.
    mode: valence < -0.15 ? (ctx.rng.chance(0.16) ? 'prevent' : 'avoid') : 'do',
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
  };
}

// ------------------------------------------------------------ transmission

/**
 * An idea passes from one head to another.
 *
 * This used to be `converse`, and it used to answer two quite different
 * questions at once: whether an idea should spread at all, and what happens to
 * it structurally when it does. The first is a judgement about two people
 * meeting, and it has gone to interaction.ts, where it is one region of one
 * general function rather than a path of its own. The second is this - the
 * copying, the drift, the lineage bookkeeping - and it stays exactly as it was,
 * because it is the part that was already emergent.
 *
 * Nothing here decides. By the time it is called, the decision has been made.
 */
export function adopt(
  ctx: BeliefContext,
  speaker: Agent,
  listener: Agent,
  belief: Belief,
): Belief | null {
  speaker.lastConverse = ctx.tick;
  listener.lastConverse = ctx.tick;
  if (listener.beliefs.some((b) => b.lineage === belief.lineage)) return null;

  const copy: Belief = {
    ...belief,
    id: nextId('b'),
    subject: belief.subject,
    confidence: belief.confidence * 0.5,
    hits: 0,
    misses: 0,
    schedule: [],
    missRate: 0.15,
    bornTick: ctx.tick,
    lastReinforced: ctx.tick,
    originId: speaker.id,
  };

  // Retellings drift, and the drift is structural: a detail is lost, a detail is
  // added, the rule flips, or the rite acquires a second half.
  if (ctx.rng.chance(ctx.params.mutationRate)) {
    const mutated = mutate(ctx, listener, copy.subject);
    if (mutated) {
      copy.subject = mutated;
      copy.lineage = nextId('L');
    } else {
      copy.mode = copy.mode === 'do' ? 'avoid' : copy.mode === 'avoid' ? 'prevent' : 'do';
      copy.lineage = nextId('L');
    }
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
    // Something gets added: a circumstance, a place, or another act entirely.
    const extra: Term =
      ctx.rng.chance(0.4)
        ? { t: 'facet', facet: ctx.rng.pick(knownFacets(listener)) }
        : ctx.rng.chance(0.5)
          ? { t: 'place', region: ctx.rng.int(REGION_COUNT) }
          : { t: 'act', activity: ctx.rng.pick(ACTIVITY_IDS) };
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
  return known.length ? known : ['at_night'];
}

/**
 * Two convictions about the same outcome fusing into one.
 *
 * Nobody decides that two rites belong together; it happens because holding both
 * separately is harder than holding one longer one. Which combinator wins is left
 * to chance, so a village can end up needing both rites, or accepting either.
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
  };
  agent.beliefs.push(belief);
  // The parents lose ground to the child; that is what makes this a fusion
  // rather than simply a third belief.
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

export interface Dread {
  /** Acts they will not perform at all. */
  activities: Set<ActivityId>;
  /** Circumstances they will not put themselves in. */
  facets: Set<FacetId>;
  /** Places, with how badly they fear each. */
  regions: Map<number, number>;
}

/**
 * What this person will not do, will not do in certain circumstances, and will
 * not go near - and, for places, how strongly. Prohibitions generalise exactly
 * as beliefs do, so a taboo about a region quietly empties that region out.
 */
export function dreadOf(agent: Agent): Dread {
  const activities = new Set<ActivityId>();
  const facets = new Set<FacetId>();
  const regions = new Map<number, number>();

  for (const b of agent.beliefs) {
    if (b.mode !== 'avoid' || b.confidence < 0.3) continue;
    const acts = activitiesIn(b.subject);
    const fs = facetsIn(b.subject);
    const rs = regionsIn(b.subject);

    // An unqualified prohibition stops the act outright; a qualified one stops
    // the circumstance instead, which is far more interesting to watch.
    if (acts.length === 1 && !fs.length && !rs.length) activities.add(acts[0]);
    if (fs.length && !acts.length) for (const f of fs) facets.add(f);
    for (const r of rs) {
      const weight = b.confidence * (0.5 + agent.traits.piety * 0.9);
      regions.set(r, Math.max(regions.get(r) ?? 0, weight));
    }
  }
  return { activities, facets, regions };
}

export { termKey };
