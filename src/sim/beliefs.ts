import { clamp, clamp01, dist, nextId, type Rng } from './rng';
import { PRACTICES, PRACTICE_IDS } from './practices';
import {
  EVENTS,
  type Agent,
  type Belief,
  type ChronicleKind,
  type EventKind,
  type PracticeId,
  type SimParams,
  type WorldEvent,
} from './types';

/**
 * Everything beliefs.ts needs from the simulation, passed in rather than
 * imported, so this module stays independent and testable.
 */
export interface BeliefContext {
  tick: number;
  rng: Rng;
  params: SimParams;
  agents: Agent[];
  deityNameOf(id: string | null): string | null;
  /** Hyperactive agency detection fired: find or invent a god for this event. */
  ensureDeity(agent: Agent, event: WorldEvent, salience: number): string | null;
  note(kind: ChronicleKind, text: string): void;
  /** 0..1: how settled the faith is that holds this belief as doctrine. */
  entrenchmentOf(agent: Agent, belief: Belief): number;
  onFormed(agent: Agent, belief: Belief, event: WorldEvent): void;
}

export const MAX_BELIEFS = 7;

/** What you would do *at* somebody you had decided was behind the weather. */
const PERSON_RITES: PracticeId[] = ['kneel', 'offer', 'chant', 'silence', 'ochre'];

/**
 * How strongly a person competes with an act to be the explanation. Kept low:
 * most of the time the answer is still "because I spun three times", and a
 * living sign should be rare enough to matter when it happens.
 */
const PERSON_WEIGHT = 2.2;

/** Renders a belief the way its holder would say it out loud. */
export function beliefText(belief: Belief, deity: string | null, person?: string | null): string {
  const practice = PRACTICES[belief.practice];
  const what = EVENTS[belief.outcome].label.toLowerCase();

  // A belief about a person: the rite is performed toward them, not at the sky.
  if (person) {
    return belief.mode === 'avoid'
      ? `Never ${practice.label} near ${person} — it draws ${what}.`
      : `${capitalise(practice.gerund)} before ${person} brings ${what}.`;
  }

  if (belief.mode === 'avoid') {
    return deity
      ? `${capitalise(practice.gerund)} angers ${deity}, who answers with ${what}.`
      : `Never ${practice.label} — it draws ${what}.`;
  }
  return deity
    ? `${deity} sends ${what} to those who keep to ${practice.gerund}.`
    : `${capitalise(practice.gerund)} brings ${what}.`;
}

/**
 * The same belief as a subordinate clause, for splicing into a sentence:
 * "X decided that <clause>". The headline form starts with "Never ...", which
 * reads as nonsense in the middle of a sentence.
 */
export function beliefClause(belief: Belief, deity: string | null, person?: string | null): string {
  const practice = PRACTICES[belief.practice];
  const what = EVENTS[belief.outcome].label.toLowerCase();

  if (person) {
    return belief.mode === 'avoid'
      ? `${practice.gerund} near ${person} draws ${what}`
      : `${practice.gerund} before ${person} brings ${what}`;
  }

  if (belief.mode === 'avoid') {
    return deity
      ? `${practice.gerund} angers ${deity}, who sends ${what}`
      : `${practice.gerund} draws ${what}`;
  }
  return deity
    ? `${deity} sends ${what} to those who keep to ${practice.gerund}`
    : `${practice.gerund} brings ${what}`;
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * How resistant a belief is to disconfirmation, from its own reinforcement
 * history. A prayer answered every single time collapses the moment it stops
 * being answered. A prayer answered half the time has already taught its holder
 * that silence is normal, so silence proves nothing.
 *
 * This is the partial reinforcement extinction effect, and it is the most
 * important lever the player has, whether or not they ever notice it.
 */
export function extinctionResistance(belief: Belief): number {
  return clamp01(belief.missRate);
}

function pushOutcome(belief: Belief, hit: boolean): void {
  belief.schedule.push(hit);
  if (belief.schedule.length > 12) belief.schedule.shift();
  // Slow EMA of the miss rate: this is the "how often does nothing happen?"
  // expectation the holder builds up during acquisition.
  belief.missRate = clamp01(belief.missRate + ((hit ? 0 : 1) - belief.missRate) * 0.08);
}

/** Fraction of the population that shares this idea. Doubt is harder in a crowd. */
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
  // Something that works while everyone is watching convinces harder than the
  // same thing working when you were alone.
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
 * and by how much has already been invested in the idea.
 */
export function disconfirmBelief(ctx: BeliefContext, agent: Agent, belief: Belief): void {
  belief.misses += 1;
  pushOutcome(belief, false);

  const support = socialSupport(ctx, agent, belief);
  // An old faith explains its own failures better than a new one. That is most
  // of what being an old faith consists of.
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
 * Log an act and, if the agent holds a belief about it, start the clock on the
 * outcome they now expect. This is what makes prayers answerable - and what
 * gives the player something to answer.
 */
export function recordAction(
  ctx: BeliefContext,
  agent: Agent,
  practice: PracticeId,
  deliberate: boolean,
  witnesses = 0,
): void {
  agent.log.push({ tick: ctx.tick, practice, pos: { ...agent.pos }, deliberate });
  const cutoff = ctx.tick - ctx.params.attributionWindow;
  while (agent.log.length && agent.log[0].tick < cutoff) agent.log.shift();

  for (const belief of agent.beliefs) {
    if (belief.practice !== practice) continue;
    if (agent.expectations.some((e) => e.beliefId === belief.id)) continue;
    agent.expectations.push({
      beliefId: belief.id,
      outcome: belief.outcome,
      deadline: ctx.tick + ctx.params.expectationWindow,
      witnesses,
    });
  }
}

/** Expectations that ran out of time are failures - unless they can be argued away. */
export function resolveExpectations(ctx: BeliefContext, agent: Agent): void {
  if (!agent.expectations.length) return;
  const survivors: typeof agent.expectations = [];
  for (const exp of agent.expectations) {
    if (exp.deadline > ctx.tick) {
      survivors.push(exp);
      continue;
    }
    const belief = agent.beliefs.find((b) => b.id === exp.beliefId);
    if (belief) disconfirmBelief(ctx, agent, belief);
  }
  agent.expectations = survivors;
}

/**
 * The main event: an agent sees something happen and decides what caused it.
 */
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

  // 1. Does this answer anything anyone was waiting for?
  let confirmedSomething = false;
  const pending: typeof agent.expectations = [];
  for (const exp of agent.expectations) {
    if (exp.outcome !== event.kind) {
      pending.push(exp);
      continue;
    }
    const belief = agent.beliefs.find((b) => b.id === exp.beliefId);
    if (belief) {
      confirmBelief(ctx, agent, belief, salience, exp.witnesses);
      confirmedSomething = true;
    }
  }
  agent.expectations = pending;

  if (salience < 0.16) return confirmedSomething;

  // 2. Failing that, does it need explaining at all?
  const alreadyExplained = agent.beliefs.some(
    (b) => b.outcome === event.kind && b.confidence > 0.5,
  );

  let p =
    ctx.params.superstitionRate *
    salience *
    (0.3 + agent.traits.imagination * 0.7) *
    (0.45 + def.ambiguity * 0.85) *
    (confirmedSomething ? 0.2 : 1) *
    (alreadyExplained ? 0.35 : 1) *
    (1 - agent.traits.skepticism * 0.55);

  // Threat drives explanation-seeking harder than good fortune does.
  if (def.valence < 0) p *= 0.7 + agent.traits.anxiety * 0.9;

  if (!ctx.rng.chance(clamp01(p))) return confirmedSomething;

  // 3. Pick the culprit: either something they were doing, or somebody who was
  // standing in it. Both compete in one weighted draw.
  const window = ctx.params.attributionWindow;
  const acts = agent.log.filter((r) => event.tick - r.tick <= window);

  // Only people who were actually inside the event are candidates. You cannot
  // credit somebody for surviving lightning if they were not there for it.
  const people = ctx.agents.filter(
    (other) =>
      other.alive &&
      other.id !== agent.id &&
      dist(other.pos, event.pos) < event.radius + 1 &&
      other.traits.charisma > 0.45,
  );

  type Candidate =
    | { sort: 'act'; practice: PracticeId; weight: number }
    | { sort: 'person'; who: Agent; weight: number };

  const candidates: Candidate[] = acts.map((r) => {
    const recency = Math.max(0.02, 1 - (event.tick - r.tick) / window);
    return {
      sort: 'act' as const,
      practice: r.practice,
      weight: Math.pow(recency, 1.6) * (0.4 + PRACTICES[r.practice].unusualness),
    };
  });

  for (const who of people) {
    candidates.push({
      sort: 'person',
      who,
      weight:
        PERSON_WEIGHT *
        who.traits.charisma *
        (0.3 + who.veneration * 2) *
        (1 - dist(who.pos, event.pos) / (event.radius + 1)) *
        (0.4 + agent.traits.imagination * 0.8),
    });
  }

  const antecedent = ctx.rng.weighted(candidates, (c) => c.weight);
  if (!antecedent) return confirmedSomething;

  const practice =
    antecedent.sort === 'act' ? antecedent.practice : ctx.rng.pick(PERSON_RITES);
  const aboutAgentId = antecedent.sort === 'person' ? antecedent.who.id : undefined;

  // Already had this exact idea? Then this is evidence, not a new revelation.
  const duplicate = agent.beliefs.find(
    (b) =>
      b.practice === practice &&
      b.outcome === event.kind &&
      b.aboutAgentId === aboutAgentId,
  );
  if (duplicate) {
    confirmBelief(ctx, agent, duplicate, salience * 0.7);
    return true;
  }

  // 4. Was it a something, or a someone?
  // A person is already a someone, so agency detection does not apply to them.
  const agency = clamp01(
    def.ambiguity *
      (0.35 + agent.traits.anxiety * 0.55) *
      (0.4 + salience * 0.8) *
      (0.5 + agent.traits.piety * 0.9),
  );
  const deityId =
    aboutAgentId === undefined && ctx.rng.chance(agency)
      ? ctx.ensureDeity(agent, event, salience)
      : null;

  const belief = makeBelief(
    ctx,
    agent,
    practice,
    event.kind,
    deityId,
    salience,
    def.valence,
    aboutAgentId,
  );
  agent.beliefs.push(belief);
  prune(agent);
  ctx.onFormed(agent, belief, event);
  return true;
}

export function makeBelief(
  ctx: BeliefContext,
  agent: Agent,
  practice: PracticeId,
  outcome: EventKind,
  deityId: string | null,
  salience: number,
  valence: number,
  aboutAgentId?: string,
): Belief {
  const def = EVENTS[outcome];
  return {
    id: nextId('b'),
    lineage: nextId('L'),
    practice,
    outcome,
    // A bad outcome does not become a rite. It becomes a rule about what not to do.
    mode: valence < -0.15 ? 'avoid' : 'do',
    deityId,
    aboutAgentId,
    confidence: clamp01(0.3 + salience * 0.35),
    hits: 0,
    misses: 0,
    emotion: clamp01(salience * (0.5 + Math.abs(valence) * 0.6)),
    mci: clamp01(
      PRACTICES[practice].unusualness * (0.45 + def.ambiguity * 0.55) + ctx.rng.gauss() * 0.15,
    ),
    originId: agent.id,
    bornTick: ctx.tick,
    lastReinforced: ctx.tick,
    schedule: [],
    missRate: 0.15,
  };
}

/**
 * Gossip. Ideas spread on charisma and memorability rather than on truth, and
 * they mutate a little in the retelling.
 */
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

  // Someone carrying news tells that specific thing; otherwise whatever is
  // loudest in their head.
  const belief = only
    ? speaker.beliefs.find((b) => b.id === only) ?? null
    : ctx.rng.weighted(
        speaker.beliefs,
        (b) => b.confidence * (0.4 + b.emotion * 0.8) * (0.7 + b.mci * 0.7),
      );
  if (!belief) return null;

  const held = listener.beliefs.find((b) => b.lineage === belief.lineage);
  if (held) {
    // Hearing your own belief in someone else's mouth is evidence for it.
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
    confidence: belief.confidence * 0.5,
    hits: 0,
    misses: 0,
    schedule: [],
    missRate: 0.15,
    bornTick: ctx.tick,
    lastReinforced: ctx.tick,
    originId: speaker.id,
  };

  // Retellings drift. This is what turns one idea into a family of them.
  if (ctx.rng.chance(ctx.params.mutationRate)) {
    copy.lineage = nextId('L');
    if (ctx.rng.chance(0.6)) {
      copy.practice = ctx.rng.pick(PRACTICE_IDS);
    } else {
      copy.mode = copy.mode === 'do' ? 'avoid' : 'do';
    }
  }

  if (copy.deityId && !listener.deityIds.includes(copy.deityId)) {
    listener.deityIds.push(copy.deityId);
  }
  listener.beliefs.push(copy);
  prune(listener);
  return copy;
}

/**
 * Ideas nobody feeds eventually starve. Taboos starve very slowly, by design.
 * Returns whatever was given up, so the story sifter can notice an apostasy.
 */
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

/** Practices this agent will not perform, because they think it invites disaster. */
export function taboosOf(agent: Agent): Set<PracticeId> {
  const out = new Set<PracticeId>();
  for (const b of agent.beliefs) {
    if (b.mode === 'avoid' && b.confidence > 0.3) out.add(b.practice);
  }
  return out;
}
