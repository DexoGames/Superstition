import { clamp, clamp01, dist, nextId, type Rng } from './rng';
import { ACTIVITIES, ACTIVITY_IDS, FACETS, novelty } from './activities';
import {
  activitiesIn,
  compose,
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

    out.push({
      term: { t: 'act', activity: record.activity },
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
        term: { t: 'all', terms: [{ t: 'act', activity: record.activity }, { t: 'facet', facet }] },
        weight: recency * def.weight * pairNovel * (0.45 + actNovel * 0.55) * 1.5,
      });
      out.push({
        term: { t: 'facet', facet },
        weight: recency * def.weight * facetNovel * 0.75,
      });
    }

    const regionNovel = novelty(seenRegion(agent, record.region));
    out.push({ term: { t: 'place', region: record.region }, weight: recency * regionNovel * 0.9 });
    out.push({
      term: { t: 'all', terms: [{ t: 'act', activity: record.activity }, { t: 'place', region: record.region }] },
      weight: recency * regionNovel * actNovel * 0.7,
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

      out.push({
        term: { t: 'then', terms: [{ t: 'act', activity: a.activity }, { t: 'act', activity: b.activity }] },
        weight: base * 0.55,
      });
      out.push({
        term: { t: 'with', terms: [{ t: 'act', activity: a.activity }, { t: 'act', activity: b.activity }] },
        weight: base * 0.45,
      });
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

  agent.mood = clamp(agent.mood + def.valence * salience * 0.5, -1, 1);
  agent.needs.safety = clamp01(
    agent.needs.safety + (def.valence < 0 ? def.valence * salience * 0.4 : salience * 0.06),
  );
  if (def.valence < -0.3 && salience > 0.3) agent.feel = { kind: 'fear', until: ctx.tick + 90 };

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
      agent.feel = { kind: 'doubt', until: ctx.tick + 120 };
    } else {
      confirmBelief(ctx, agent, belief, salience, exp.witnesses);
      confirmedSomething = true;
    }
  }
  agent.expectations = pending;

  if (salience < 0.16) return confirmedSomething;

  const alreadyExplained = agent.beliefs.some((b) => b.outcome === event.kind && b.confidence > 0.5);

  let p =
    ctx.params.superstitionRate *
    salience *
    (0.3 + agent.traits.imagination * 0.7) *
    (0.45 + def.ambiguity * 0.85) *
    (confirmedSomething ? 0.2 : 1) *
    (alreadyExplained ? 0.35 : 1) *
    (1 - agent.traits.skepticism * 0.55);

  if (def.valence < 0) p *= 0.7 + agent.traits.anxiety * 0.9;
  if (!ctx.rng.chance(clamp01(p))) return confirmedSomething;

  // 2. Every reading of everything they were recently doing, plus everybody who
  // was standing in it, all competing in one draw.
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

  const chosen = ctx.rng.weighted(all, (r) => r.weight);
  if (!chosen || !valid(chosen.term)) return confirmedSomething;

  const duplicate = agent.beliefs.find(
    (b) => b.outcome === event.kind && sameTerm(b.subject, chosen.term),
  );
  if (duplicate) {
    confirmBelief(ctx, agent, duplicate, salience * 0.7);
    return true;
  }

  const agency = clamp01(
    def.ambiguity *
      (0.35 + agent.traits.anxiety * 0.55) *
      (0.4 + salience * 0.8) *
      (0.5 + agent.traits.piety * 0.9),
  );
  const aboutPerson = peopleIn(chosen.term).length > 0;
  const deityId =
    !aboutPerson && ctx.rng.chance(agency) ? ctx.ensureDeity(agent, event, salience) : null;

  const belief = makeBelief(ctx, agent, chosen.term, event.kind, deityId, salience, def.valence);
  agent.beliefs.push(belief);
  agent.feel = { kind: 'epiphany', until: ctx.tick + 120 };
  prune(agent);
  ctx.onFormed(agent, belief, event);
  return true;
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

export function converse(
  ctx: BeliefContext,
  speaker: Agent,
  listener: Agent,
  urgency = 1,
  only?: string,
): Belief | null {
  speaker.needs.social = clamp01(speaker.needs.social + 0.3);
  listener.needs.social = clamp01(listener.needs.social + 0.3);
  speaker.lastConverse = ctx.tick;
  listener.lastConverse = ctx.tick;

  if (!speaker.beliefs.length) return null;

  const belief = only
    ? speaker.beliefs.find((b) => b.id === only) ?? null
    : ctx.rng.weighted(
        speaker.beliefs,
        (b) => b.confidence * (0.4 + b.emotion * 0.8) * (0.7 + b.mci * 0.7),
      );
  if (!belief) return null;

  const held = listener.beliefs.find((b) => b.lineage === belief.lineage);
  if (held) {
    const boost = 0.035 * (0.4 + speaker.traits.charisma);
    held.confidence = clamp01(held.confidence + boost * (1 - held.confidence));
    belief.confidence = clamp01(belief.confidence + boost * 0.6 * (1 - belief.confidence));
    return null;
  }

  const p = clamp01(
    belief.confidence *
      (0.25 + speaker.traits.charisma * 0.9) *
      (1 - listener.traits.skepticism * 0.75) *
      (0.35 + listener.traits.conformity * 0.9) *
      (0.8 + belief.mci * 0.5) *
      urgency *
      ctx.params.transmissionRate,
  );
  if (!ctx.rng.chance(p)) return null;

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
          ? { t: 'place', region: ctx.rng.int(9) }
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
    belief.confidence = clamp01(belief.confidence - 0.00008);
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
