import { clamp, clamp01, dist, type Rng } from './rng';
import { activitiesIn, satisfiedBy } from './terms';
import { dayView } from './beliefs';
import { days, perDay } from './time';
import { contradicts } from './conflict';
import { ACTIVITIES } from './activities';
import type { Effect } from './effects';
import { EVENTS, PERSONAL_EVENTS } from './types';
import type {
  ActionRecord,
  ActivityId,
  Agent,
  Belief,
  Exchange,
  Field,
  SimParams,
} from './types';

/**
 * What happens when two of them are standing near each other.
 *
 * There used to be four of these. `converse` spread an idea, `argue` settled a
 * contradiction, `witnessTransgression` handled somebody breaking a rule in the
 * open, `considerViolence` handled a village turning on somebody, and `joinIn`
 * handled a crowd falling in with a rite. Each was reasonable on its own terms
 * and each was reached by its own hand-written eligibility check, which meant
 * the interesting question - *which* of those five things is this? - had already
 * been answered before any of the actual numbers were looked at.
 *
 * There is one function now. It reads a continuous field (what they share, what
 * they cannot both be right about, how sure each is, who is watching, whose side
 * the watchers are on, how badly the village is doing, how much ill feeling is
 * already in the air) and returns a continuous result (how much of the idea
 * passed over, how much conviction gave way, how much ill-will was made, how
 * much of the crowd's weight came down on one of them). Everything the four old
 * paths did is somewhere in that output space:
 *
 *   gossip           contradiction near zero, novelty high     -> transmission
 *   agreement        contradiction near zero, overlap high     -> hardening, affinity
 *   an argument      contradiction high, both sure             -> concession both ways, enmity
 *   a conversion     contradiction high, sureness lopsided     -> concession and transmission, one way
 *   a rule broken    contradiction from what was just done     -> enmity, coercion, nothing passes
 *   a rite joined    contradiction near zero, standing high    -> entrainment
 *   a killing        ill-will everywhere, hard times, a crowd  -> coercion, summed, in the far tail
 *
 * Nothing in `resolve` branches. It is arithmetic. The names above are the
 * *reading* of a result, and they are applied afterwards, in reading.ts, purely
 * so the chronicle has something to say - never to decide anything.
 */

// --------------------------------------------------------------- the context

/** Everything this module needs from the simulation, passed in rather than imported. */
export interface EncounterCtx {
  tick: number;
  rng: Rng;
  params: SimParams;
  /** 0..1, how far life has fallen below what this village is used to. */
  duress: number;
  /** How many are alive. */
  population: number;
  /** Ticks since anybody was killed here. */
  sinceKilling: number;
  isProphet(id: string): boolean;
  sameFaith(a: Agent, b: Agent): boolean;
}

/** How far apart two of them can be and still be having an encounter. */
export const REACH = 4;
/** And how far a bystander can be from the two of them and still count as present. */
export const WITNESS_REACH = 6;
/**
 * How long somebody is done with company after an encounter. The village is
 * evaluated as a proximity field every tick, so this - rather than a sampling
 * rate - is what sets how talkative the place is.
 */
export const COOLDOWN = days(0.05);

/** A memory of blood, decaying. Replaces what used to be a flat cooldown. */
const SATED_SPAN = days(17);

// ----------------------------------------------------------------- the field

/**
 * Everything true about what `self` is bringing to bear on `other`.
 *
 * Directed, and evaluated in both directions for every encounter - which is how
 * the winner of an argument stopped needing to be chosen. Whoever conceded more
 * lost; nothing had to decide that in advance.
 */
export function fieldOf(
  ctx: EncounterCtx,
  self: Agent,
  other: Agent,
  near: readonly Agent[],
): { field: Field; offer: Belief | null; against: Belief | null } {
  const apart = dist(self.pos, other.pos);

  // --- what they cannot both be right about.
  //
  // Two sources, and the whole point is that they are the same quantity. A
  // doctrinal contradiction is a rule of theirs that cannot stand beside a rule
  // of mine. A rule broken in plain sight is a rule of mine that what they are
  // doing right now cannot stand beside. The old code had two functions for
  // this because it had two names for it.
  let contradiction = 0;
  let mine: Belief | null = null;
  let theirs: Belief | null = null;

  for (const a of self.beliefs) {
    if (a.confidence < 0.2) continue;
    for (const b of other.beliefs) {
      if (b.confidence < 0.2) continue;
      if (!contradicts(a, b)) continue;
      const strength = Math.min(a.confidence, b.confidence);
      if (strength > contradiction) {
        contradiction = strength;
        mine = a;
        theirs = b;
      }
    }
  }

  const witnessed = witnessedViolation(ctx, self, other);
  const offence = witnessed ? witnessed.confidence * stake(witnessed) : 0;
  if (witnessed && offence > contradiction) {
    contradiction = offence;
    mine = witnessed;
    // Nothing of theirs to knock down: they have not made a claim, they have
    // done a thing. That asymmetry is data, not a separate code path.
    theirs = null;
  }

  // --- what they share
  const lineages = new Set(other.beliefs.filter((b) => b.confidence > 0.2).map((b) => b.lineage));
  const held = self.beliefs.filter((b) => b.confidence > 0.2);
  const shared = held.filter((b) => lineages.has(b.lineage)).length;
  const overlap = held.length && lineages.size ? shared / Math.min(held.length, lineages.size) : 0;

  // --- what self would press, if pressing anything.
  //
  // A contradiction settles it: you say the thing being contradicted. Carrying
  // news settles it: you say the news. Otherwise it is whatever is loudest -
  // sure, felt, and slightly strange, which is the same weighting that used to
  // live inside converse.
  const news = self.news ? self.beliefs.find((b) => b.id === self.news!.beliefId) ?? null : null;
  const offer =
    mine ??
    news ??
    ctx.rng.weighted(held, (b) => b.confidence * (0.4 + b.emotion * 0.8) * (0.7 + b.mci * 0.7));

  const already = offer ? other.beliefs.find((b) => b.lineage === offer.lineage) : undefined;
  const novelty = offer ? (already ? clamp01(0.3 - already.confidence * 0.3) : 1) : 0;

  // --- ill feeling, theirs and the crowd's
  const grudge = self.grudges[other.id] ?? 0;
  let ambient = 0;
  for (const witness of near) ambient += witness.grudges[other.id] ?? 0;
  ambient = near.length ? ambient / near.length : 0;

  // --- who is watching, and whose side they are on
  const audience = 1 - 1 / (1 + near.length / 2.5);
  let backing = 0.5;
  if (near.length && offer) {
    let with_ = 0;
    for (const witness of near) {
      if (witness.beliefs.some((b) => b.lineage === offer.lineage && b.confidence > 0.25)) with_ += 1;
      else if (ctx.sameFaith(witness, self)) with_ += 0.5;
    }
    backing = with_ / near.length;
  }

  const kin =
    self.parentIds.includes(other.id) ||
    other.parentIds.includes(self.id) ||
    self.parentIds.some((p) => other.parentIds.includes(p));

  const regard = clamp(
    (ctx.sameFaith(self, other) ? 0.35 : 0) +
      (kin ? 0.3 : 0) +
      overlap * 0.45 -
      grudge * 1.3,
    -1,
    1,
  );

  const field: Field = {
    overlap,
    contradiction,
    novelty,
    regard,
    grudge,
    ambient,

    conviction: offer?.confidence ?? 0,
    charisma: self.traits.charisma,
    standing: clamp01(self.veneration + (ctx.isProphet(self.id) ? 0.35 : 0)),
    arousal: clamp01(
      Math.abs(self.mood) * 0.4 +
        (1 - Math.min(self.needs.food, self.needs.water)) * 0.3 +
        self.devotion * 0.25 +
        self.pressure * 0.5 +
        (self.news ? 0.3 : 0),
    ),

    /**
     * How ready the other one is to take on what they are told.
     *
     * Want counts here as much as temperament does. Somebody hungry, frightened
     * and worn down does not weigh an argument the way they would after dinner,
     * and a village in a bad season is a village that will agree to almost
     * anything - which is how a doctrine gets fixed in the weeks when it is
     * least deserved.
     */
    yielding: clamp01(
      other.traits.conformity * 0.5 +
        (1 - other.traits.skepticism) * 0.3 +
        (1 - other.needs.social) * 0.2 +
        (1 - Math.min(other.needs.food, other.needs.safety)) * 0.35,
    ),

    closeness: clamp01(1 - apart / REACH),
    audience,
    backing,
    duress: ctx.duress,
    // A village of six cannot spare anybody; one of twenty can, and knows it.
    expendable: clamp01((ctx.population - 6) / 14),
    sated: clamp01(1 - ctx.sinceKilling / SATED_SPAN),
  };

  return { field, offer, against: theirs };
}

/**
 * Is `other` doing, right now, something `self` holds must not be done?
 *
 * This is the whole of what `witnessTransgression` used to be. It is not an
 * event that fires; it is a reading of the field, available to anybody standing
 * close enough, weighted by how sure they are of the rule.
 */
const SEEN_RECENTLY = days(0.2);

export function witnessedViolation(ctx: EncounterCtx, self: Agent, other: Agent): Belief | null {
  // Only rules they hold firmly enough to object to, and only rules about acts:
  // nobody can be caught "being out at dusk" the way they can be caught doing
  // something at dusk.
  let candidates: Belief[] | null = null;
  for (const b of self.beliefs) {
    if (b.mode !== 'avoid' || b.confidence < 0.25) continue;
    if (!activitiesIn(b.subject).length) continue;
    (candidates ??= []).push(b);
  }
  if (!candidates) return null;

  // What they were seen doing lately. The window matters: a rule broken in the
  // open is a thing people are still talking about a while afterwards, not a
  // single frame in which somebody had to be looking.
  const recent: ActionRecord[] = [];
  const done = new Set<ActivityId>();
  for (let i = other.log.length - 1; i >= 0; i--) {
    const record = other.log[i];
    if (ctx.tick - record.tick > SEEN_RECENTLY) break;
    if (!record.deliberate && record.activity !== other.activity) continue;
    recent.unshift(record);
    done.add(record.activity);
  }
  if (!recent.length) return null;

  // And the rule has to be what they actually did - all of it. "Fishing in the
  // afternoon" is not broken by fishing at dusk, and a rule against hunting
  // twice in a day is not broken by somebody's first hunt. Matching on the act
  // alone had every holder of a qualified rule glaring at every fisherman.
  let view: ReturnType<typeof dayView> | null = null;
  let worst: Belief | null = null;
  for (const b of candidates) {
    if (!activitiesIn(b.subject).some((a) => done.has(a))) continue;
    view ??= dayView(other, ctx.tick);
    if (!satisfiedBy(b.subject, recent, view)) continue;
    if (!worst || b.confidence * stake(b) > worst.confidence * stake(worst)) worst = b;
  }
  return worst;
}

/**
 * How much somebody else breaking this rule is the holder's business.
 *
 * A taboo against something that brings the storm, the blight or a death puts
 * everybody under it, and a person who breaks it is endangering the village -
 * that is what norm enforcement is about, everywhere. A rule about your own luck
 * at the shore is your own affair: worth a word to family, worth a frown to a
 * neighbour, not worth a scene.
 */
export function stake(belief: Belief): number {
  return PERSONAL_EVENTS.has(belief.outcome) ? 0.35 : 1;
}

// --------------------------------------------------------------- the outcome

/**
 * The one function. Pure, total, and without a single branch - which is the
 * property that matters, because a branch here would be a decision about what
 * kind of thing this is, made before the numbers were looked at.
 *
 * Read it as four quantities and what they do to each other:
 *
 *   push     how hard self is pressing            conviction x charisma x arousal
 *   give     how much other is prepared to take   yielding x backing x nearness
 *   accord   how much they are already of a mind  agreement, shared belief, regard
 *   friction how much they are not                contradiction x conviction
 */
export function resolve(f: Field): Exchange {
  const push = f.conviction * (0.35 + f.charisma * 1.1 + f.standing * 0.6) * (0.6 + f.arousal * 0.7);
  const give = f.yielding * (0.45 + f.backing * 0.9) * (0.5 + f.closeness * 0.6);
  const accord = (1 - f.contradiction) * (0.35 + f.overlap * 0.6 + Math.max(0, f.regard) * 0.5);
  // Deliberately *not* a function of the grudge already held. An earlier draft
  // let ill feeling feed friction, friction feed enmity, and enmity feed the
  // grudge - which ran away inside two thousand ticks and left every Vesk
  // loathing a dozen others. Ill feeling belongs on the output side.
  const friction = f.contradiction * (0.35 + f.conviction * 0.9);

  // An idea passes when somebody presses one the other has not got, and the two
  // of them are not busy contradicting each other.
  const transmission = push * give * f.novelty * (0.45 + accord * 0.85);

  // Conviction gives way under pressure, and gives way faster in front of an
  // audience. Evaluated in both directions, this is the whole of an argument:
  // whoever conceded more lost it, and nothing had to pick a winner.
  const concession = friction * push * (0.25 + give * 0.9) * (0.35 + f.audience * 0.65);

  // Saying it out loud *in front of people who agree* makes you surer of it -
  // which is why an argument before a partisan crowd entrenches both sides.
  //
  // The audience term is a multiplier and not an offset, deliberately. An
  // earlier draft gave a flat bonus for merely having said the thing, and every
  // belief in the village drifted up to about 0.76 confidence on its own; the
  // map filled with prohibitions nobody had evidence for and the Vesk starved
  // walking around ground they had closed off. Social proof needs a society
  // present.
  const hardening =
    push * f.backing * f.audience * accord * (0.3 + f.contradiction * 0.85);

  // Squared in the contradiction, so a faint incompatibility is not an insult;
  // and saturating in the grudge already held, because there is only so angry
  // anyone gets about the same thing.
  const enmity =
    friction *
    f.contradiction *
    (0.45 + f.arousal * 0.85) *
    (1 - Math.max(0, f.regard) * 0.55) *
    (1 - f.grudge * 0.7);
  const affinity = accord * (0.3 + f.closeness * 0.7) * (0.35 + give * 0.85);

  // Falling in with what somebody else is doing. High standing and low friction;
  // this is a rite acquiring a congregation, one person at a time.
  //
  // The coefficient is load-bearing and was found by measurement rather than by
  // taste. At 1.2 the village formed crowds constantly, which sounds harmless
  // and is not: every joiner gets an ActionRecord, more shared occasions means
  // more shared beliefs, more prohibitions reach three holders, more ground gets
  // closed, and two villages in eight starved walking around their own map.
  // Mean harvests over eight seeds: 108 at 1.0, 77 at 1.2.
  const entrainment = 1.0 * give * accord * (0.25 + f.charisma * 1.15 + f.standing * 0.55);

  /**
   * The weight of one person's hostility. On its own it is almost nothing - the
   * scaling below sees to that. It is only the sum across a crowd, held up over
   * time, that ever amounts to anything, and the response to that sum (see
   * `reckoning`) is steep enough that the far tail is the only place anyone
   * actually dies. Violence is rare here because of the shape of these curves
   * rather than because a condition forbids it.
   */
  const menace = f.grudge * (0.25 + f.ambient * 1.35);
  const coercion =
    0.25 *
    menace *
    f.duress *
    f.expendable *
    (0.1 + f.audience * 0.95) *
    (1 - f.sated) *
    (0.25 + f.arousal * 0.95) *
    (0.3 + f.contradiction * 0.85);

  const heat = clamp01(friction * 0.85 + transmission * 0.6 + coercion * 2.4 + entrainment * 0.25);

  return {
    transmission: clamp01(transmission),
    concession: clamp01(concession),
    hardening: clamp01(hardening),
    enmity: clamp01(enmity),
    affinity: clamp01(affinity),
    entrainment: clamp01(entrainment),
    coercion: clamp01(coercion),
    heat,
  };
}

// --------------------------------------------------------------- consequence

/**
 * One direction of one encounter, as effects. The only randomness in the path
 * lives here, so `resolve` stays something you can test by inspection.
 */
export function exchangeEffects(
  ctx: EncounterCtx,
  self: Agent,
  other: Agent,
  offer: Belief | null,
  against: Belief | null,
  x: Exchange,
): Effect[] {
  const out: Effect[] = [];

  // Company, which is most of what an encounter is for.
  out.push({ t: 'need', who: self.id, need: 'social', d: 0.18 + x.affinity * 0.25 });

  // Threat travels. A warning is worth repeating and worth listening to in a way
  // a promise is not, which is why villages accumulate prohibitions faster than
  // rites (negativity bias in transmission).
  const threat = offer
    ? offer.mode !== 'do' || EVENTS[offer.outcome].valence < 0 ? 1.35 : 0.65
    : 1;
  if (offer && x.transmission > 0 && ctx.rng.chance(x.transmission * ctx.params.transmissionRate * threat)) {
    out.push({ t: 'adopt', from: self.id, to: other.id, belief: offer.id, heat: x.heat });
  }

  if (offer && x.hardening > 0.004) {
    out.push({ t: 'sure', who: self.id, belief: offer.id, d: x.hardening * 0.06 });
  }

  // Something of theirs gives way - if they made a claim at all. Somebody who
  // has merely done the forbidden thing has nothing here to lose.
  if (against && x.concession > 0.02) {
    out.push({ t: 'sure', who: other.id, belief: against.id, d: -x.concession * 0.35 });
  }

  if (x.enmity > 0.02) {
    out.push({ t: 'grudge', who: self.id, at: other.id, d: x.enmity * 0.5 });
    out.push({ t: 'stat', who: self.id, stat: 'mood', d: -x.enmity * 0.16 });
    if (x.enmity > 0.25) out.push({ t: 'feel', who: self.id, kind: 'anger', ticks: days(0.6) });
  }

  if (x.affinity > 0.05) {
    out.push({ t: 'grudge', who: self.id, at: other.id, d: -x.affinity * 0.06 });
    out.push({ t: 'stat', who: self.id, stat: 'mood', d: x.affinity * 0.05 });
  }

  // The crowd's weight, accumulating on whoever it is bearing down on.
  if (x.coercion > 0.001) {
    out.push({ t: 'stat', who: other.id, stat: 'pressure', d: x.coercion });
  }

  return out;
}

/** What one encounter came to, kept for the inspector. */
export interface Meeting {
  a: Agent;
  b: Agent;
  forward: { field: Field; exchange: Exchange; offer: Belief | null; against: Belief | null };
  reverse: { field: Field; exchange: Exchange; offer: Belief | null; against: Belief | null };
  /** Positive when a had the better of it. */
  advantage: number;
  heat: number;
}

/**
 * Two of them meet. Both directions, one function, no branch on what kind of
 * meeting it is - because there is no such thing as a kind of meeting.
 */
export function meet(
  ctx: EncounterCtx,
  a: Agent,
  b: Agent,
  near: readonly Agent[],
): { effects: Effect[]; meeting: Meeting } {
  const fwd = fieldOf(ctx, a, b, near);
  const rev = fieldOf(ctx, b, a, near);
  const xf = resolve(fwd.field);
  const xr = resolve(rev.field);

  const effects = [
    ...exchangeEffects(ctx, a, b, fwd.offer, fwd.against, xf),
    ...exchangeEffects(ctx, b, a, rev.offer, rev.against, xr),
  ];

  return {
    effects,
    meeting: {
      a,
      b,
      forward: { field: fwd.field, exchange: xf, offer: fwd.offer, against: fwd.against },
      reverse: { field: rev.field, exchange: xr, offer: rev.offer, against: rev.against },
      advantage: xf.concession - xr.concession,
      heat: Math.max(xf.heat, xr.heat),
    },
  };
}

// --------------------------------------------------------------- entrainment

/**
 * Who falls in with what somebody has just started doing.
 *
 * This was `joinIn`, and it is the same function as everything above - the only
 * difference is which output is being read. Somebody with a taboo about the act
 * has a contradiction and will not; somebody holding a grudge has ill regard and
 * mostly will not; somebody conformist standing next to a person of standing
 * doing something they already half believe in nearly always will.
 */
export function drawnIn(
  ctx: EncounterCtx,
  initiator: Agent,
  activity: ActivityId,
  nearby: readonly Agent[],
): { joiners: Agent[]; effects: Effect[] } {
  const joiners: Agent[] = [];
  const effects: Effect[] = [];
  if (!ACTIVITIES[activity].social) return { joiners, effects };

  // How many are already at it - counted once, not once per bystander.
  let doing = 0;
  for (const n of nearby) if (n.activity === activity) doing++;

  for (const other of nearby) {
    if (joiners.length >= 6) break;
    const { field } = fieldOf(ctx, initiator, other, nearby.filter((n) => n.id !== other.id));

    // What is being offered here is not a belief but an act, so the field is
    // read with the act in place of the claim: a taboo about it is the
    // contradiction, a belief about it is the overlap.
    const taboo = other.beliefs.some(
      (b) => b.mode === 'avoid' && b.confidence > 0.3 && activitiesIn(b.subject).includes(activity),
    );
    const shares = other.beliefs.some(
      (b) => b.confidence > 0.3 && activitiesIn(b.subject).includes(activity),
    );
    // Social proof, for an act rather than for a claim. The `backing` the
    // general field carries is about whether the crowd agrees with what is being
    // *said*; when what is on offer is a thing being *done*, the equivalent
    // question is how many of them are already doing it - which is also what
    // makes a gathering snowball once it has started.
    const others = nearby.length - 1;
    const along = doing - (other.activity === activity ? 1 : 0);
    const local: Field = {
      ...field,
      contradiction: taboo ? Math.max(field.contradiction, 0.9) : field.contradiction,
      overlap: shares ? Math.max(field.overlap, 0.9) : Math.min(field.overlap, 0.15),
      backing: others > 0 ? clamp01(0.35 + along / others) : 0.45,
    };

    if (!ctx.rng.chance(clamp01(resolve(local).entrainment))) continue;
    joiners.push(other);
  }

  for (const joiner of joiners) {
    effects.push({ t: 'need', who: joiner.id, need: 'social', d: 0.25 });
    effects.push({ t: 'stat', who: joiner.id, stat: 'devotion', d: 0.01 });
  }
  if (joiners.length) effects.push({ t: 'need', who: initiator.id, need: 'social', d: 0.25 });

  return { joiners, effects };
}

// ---------------------------------------------------------------- the tail

/**
 * What accumulated pressure eventually does.
 *
 * There is no gate here and no list of conditions. `pressure` is the sum of
 * every nearby Vesk's `coercion` against this one, decayed each tick, and the
 * response to it is a ninth power - so an ordinary quarrel, an unpopular person,
 * even a genuinely hated one in good times, comes to nothing at all, and it
 * takes a village that is hungry, large enough to spare somebody, sustainedly
 * hostile, and has not done this lately, to reach the part of the curve where
 * anybody dies.
 *
 * This is the one place where a hard threshold was deliberately traded for a
 * steep curve. The rarity is now a property of the shape rather than of a rule,
 * which means it can be tuned but also that it must be watched: see the killing
 * frequency check in test/mechanisms.ts.
 */
const LETHAL_STEEPNESS = 9;
const LETHAL_SCALE = perDay(6);

export function reckoning(
  ctx: EncounterCtx,
  target: Agent,
  crowd: readonly Agent[],
): Effect[] {
  const p = clamp01(target.pressure);
  if (p < 0.25) return [];
  if (!ctx.rng.chance(Math.pow(p, LETHAL_STEEPNESS) * LETHAL_SCALE)) return [];

  const hands = crowd.filter((a) => (a.grudges[target.id] ?? 0) > 0.4);
  const effects: Effect[] = [];

  // Everything the victim denied is now beyond question. This is the grim part,
  // and it is the accurate part: killing somebody over a belief entrenches it.
  for (const believer of hands) {
    for (const belief of believer.beliefs) {
      const denied = target.beliefs.some((b) => contradicts(b, belief));
      if (!denied && belief.mode !== 'avoid') continue;
      effects.push({ t: 'sure', who: believer.id, belief: belief.id, d: 0.3 });
    }
    effects.push({ t: 'grudge', who: believer.id, at: target.id, d: -1 });
    effects.push({ t: 'stat', who: believer.id, stat: 'mood', d: -0.2 });
  }

  effects.push({ t: 'end', who: target.id, cause: 'mob' });
  return effects;
}
