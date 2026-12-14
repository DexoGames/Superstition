import { clamp, clamp01, dist, nextId, type Rng } from './rng';
import { personName } from './names';
import { ACTIVITIES, IDLE_ACTIVITIES } from './activities';
import { dreadOf, freshDay, recordAction, type Dread } from './beliefs';
import { activitiesIn } from './terms';
import { isForbidden } from './structures';
import { facetsFor, isNight, regionAt } from './context';
import { ACTIONS, PREEMPT, SWITCH_MARGIN, decide, situationOf, type Situation } from './actions';
import { applyEffects, type Effect } from './effects';
import { afterPerform, conductEffect, daily, defying, holding, keptRite, onStart, refuse, rooted } from './conduct';
import { BRACK_BREAKING, BRACK_LOW, DRAIN, VIGOUR_RECOVERY } from './species';
import { daypartOf, days, perDay } from './time';
import type { ActionKind, ActivityId, Agent, Vec } from './types';
import type { Simulation } from './sim';
import type { World } from './world';

/**
 * Tiles a Vesk covers in a day.
 *
 * Twenty-six, on a map that is now ninety-six across. It used to be seventeen
 * on a map forty-eight across, so relative to the world they are about a third
 * less mobile than they were: the far woods are somewhere you decide to go, and
 * leaving is a real undertaking rather than a stroll.
 *
 * Not further than that, though. At eighteen a round trip for water cost half a
 * day against a drain that empties them in two, so half the village was walking
 * to the river at any moment and the rest starved doing everyone's work. Being
 * able to fetch water is not a difficulty setting.
 *
 * Note this is *slower on screen* than the old value despite being a larger
 * number: at 480 ticks to the day it is 0.054 tiles a tick against the old
 * 0.085, so movement reads as more deliberate, which was the point.
 */
const TILES_PER_DAY = 26;
/** Mood and collective pressure both ease; these are what is left after a day. */
const DECAY_MOOD = Math.pow(0.67, 1 / days(1));
const DECAY_PRESSURE = Math.pow(0.37, 1 / days(1));
/** Uncertainty halves in about two days. */
const DECAY_UNCERTAINTY = Math.pow(0.5, 1 / days(2));
const SPEED = perDay(TILES_PER_DAY);
/** How often a Vesk with nothing else to do fidgets. */
const GESTURE_CHANCE = perDay(10);

/**
 * The founders are grown Vesk, not newborns: they have whistled and fished and
 * cut wood all their lives before the first day of the world. Without some of
 * that behind them everything they did on day one was novel to them, and two
 * coincidences on the first morning were enough to convince a third of the
 * village of something. Their own fidgets are the most familiar thing there is;
 * the common work is familiar; the rest they have hardly done. A child born in
 * the world starts at nothing, as it should.
 */
function livedBefore(rng: Rng, habits: readonly ActivityId[]): Partial<Record<ActivityId, number>> {
  const lived: Partial<Record<ActivityId, number>> = {};
  for (const h of habits) lived[h] = 10 + rng.int(16);
  for (const [id, def] of Object.entries(ACTIVITIES) as [ActivityId, (typeof ACTIVITIES)[ActivityId]][]) {
    if (def.work && lived[id] === undefined) lived[id] = 4 + rng.int(10);
  }
  return lived;
}

export function makeAgent(rng: Rng, world: World, pos: Vec, parents?: Agent[]): Agent {
  const inherit = (pick: (a: Agent) => number, spread: number) =>
    parents && parents.length
      ? clamp01(parents.reduce((acc, p) => acc + pick(p), 0) / parents.length + rng.gauss() * spread)
      : rng.trait(0.5, 0.45);

  const habits = rng.shuffled(IDLE_ACTIVITIES).slice(0, 4 + rng.int(3));
  if (parents?.length) {
    // Children pick up their parents' fidgets, which is how a family ends up
    // with a family superstition before anyone decides on one.
    for (const h of parents[0].habits.slice(0, 3)) if (!habits.includes(h)) habits.push(h);
  }

  return {
    id: nextId('a'),
    name: personName(rng),
    pos: { ...pos },
    home: { ...pos },
    age: parents ? 0 : rng.int(days(15)),
    alive: true,
    health: 1,
    needs: {
      food: rng.range(0.55, 0.95),
      water: rng.range(0.55, 0.95),
      warmth: 0.8,
      safety: 0.9,
      social: rng.range(0.4, 0.8),
      brack: rng.range(0.5, 0.9),
      vigour: rng.range(0.6, 1),
    },
    traits: {
      piety: inherit((p) => p.traits.piety, 0.18),
      skepticism: inherit((p) => p.traits.skepticism, 0.18),
      charisma: clamp01(
        inherit((p) => p.traits.charisma, 0.18) +
          (parents?.some((p) => p.veneration > 0.3) ? 0.12 : 0),
      ),
      anxiety: inherit((p) => p.traits.anxiety, 0.18),
      imagination: inherit((p) => p.traits.imagination, 0.18),
      conformity: inherit((p) => p.traits.conformity, 0.18),
    },
    mood: 0,
    action: 'idle',
    activity: 'talk',
    target: world.randomLand(rng),
    commitUntil: 0,
    actionSince: 0,
    facing: rng.next() * Math.PI * 2,
    stride: 0,
    heading: 0,
    log: [],
    beliefs: [],
    hunches: [],
    watching: [],
    // Day -1, so the first thing they do rolls them into the real one.
    today: freshDay(-1),
    yesterday: null,
    routine: {},
    routineHour: {},
    dread: null,
    expectations: [],
    deityIds: [],
    religionId: null,
    devotion: 0,
    habits,
    experience: {
      activities: parents ? {} : livedBefore(rng, habits),
      facets: {},
      regions: [],
      harm: [],
      pairs: {},
      cues: {},
    },
    wood: 0,
    homeId: null,
    says: null,
    testimony: null,
    news: null,
    feel: null,
    lastConverse: -999,
    parentIds: parents?.map((p) => p.id) ?? [],
    veneration: 0,
    descendantOf: parents
      ? [
          ...new Set(
            parents.flatMap((p) => [...p.descendantOf, ...(p.veneration > 0.3 ? [p.name] : [])]),
          ),
        ].slice(0, 3)
      : [],
    grudges: {},
    strayingSince: null,
    pressure: 0,
    deliberation: [],
    lastMeeting: null,
  };
}

/**
 * One Vesk's turn.
 *
 * Bodily upkeep, then choose, then move, then do. The choosing and the doing are
 * both in actions.ts now and both return effects rather than reaching into the
 * world; this function is where those effects are handed to the reducer, which
 * is the one place in a turn that writes.
 */
export function updateAgent(sim: Simulation, agent: Agent): void {
  agent.age += 1;

  const temp = sim.weather.temp;
  const shelter = sim.warmthAt(agent);

  agent.needs.food = clamp01(agent.needs.food - DRAIN.food);
  agent.needs.water = clamp01(agent.needs.water - DRAIN.water);
  agent.needs.social = clamp01(agent.needs.social - DRAIN.social);
  agent.needs.brack = clamp01(agent.needs.brack - DRAIN.brack);
  // Strength goes on labour and comes back only with sleep. What labour costs is
  // a property of the action itself now, rather than a table somewhere else
  // keyed by the same names.
  agent.needs.vigour = clamp01(
    agent.needs.vigour -
      DRAIN.vigour -
      ACTIONS[agent.action].vigour +
      (agent.action === 'rest' ? VIGOUR_RECOVERY : 0),
  );
  // Fright wears off faster under a roof than out in the open, which is most of
  // what a house is for as far as a Vesk is concerned.
  agent.needs.safety = clamp01(agent.needs.safety + perDay(0.36 + shelter * 0.9));
  agent.needs.warmth = clamp01(
    agent.needs.warmth +
      (temp < 0 ? temp * perDay(0.7) : perDay(0.6)) +
      shelter * perDay(1.2) -
      (isNight(sim.tick) ? perDay(0.44) : 0) -
      Math.max(0, temp - 0.65) * perDay(0.6),
  );
  agent.mood = clamp(agent.mood * DECAY_MOOD, -1, 1);
  // A shaken picture of the world settles over a few days.
  if (agent.uncertainty) {
    agent.uncertainty *= DECAY_UNCERTAINTY;
    if (agent.uncertainty < 0.01) agent.uncertainty = 0;
  }
  // The weight of other people bearing down, easing off when they stop.
  //
  // Slow on purpose. This is an accumulator of standing hostility, not a flash:
  // an encounter contributes to it once every cooldown at most, so a fast decay
  // meant it could never integrate to anything and the killing mechanism was
  // dead in twelve villages of twelve thousand ticks. At this rate it takes
  // several hundred ticks of a village genuinely closing in on somebody to get
  // anywhere near the part of the curve where anyone comes to harm.
  agent.pressure = clamp01(agent.pressure * DECAY_PRESSURE);

  const starving = agent.needs.food < 0.04 || agent.needs.water < 0.04;
  const freezing = agent.needs.warmth < 0.04;
  const wasting = agent.needs.brack < 0.02;
  agent.health = clamp01(agent.health +
      (starving || freezing || wasting ? perDay(-0.26) : perDay(0.45)));

  // Short of salts, a Vesk starts to come apart: first the shaking, then they
  // simply walk away. The others watch it happen and draw their own conclusions.
  if (agent.needs.brack < BRACK_BREAKING && !agent.strayingSince) {
    agent.strayingSince = sim.tick;
    agent.feel = { kind: 'fear', until: sim.tick + days(1.5) };
    sim.note('life', `${agent.name} has the shakes, and has stopped answering.`);
    sim.recordStory('straying', {
      actor: agent.id,
      actorName: agent.name,
      detail: `${agent.name} lost the thread and walked out of the village.`,
    });
  } else if (agent.needs.brack > BRACK_LOW && agent.strayingSince) {
    agent.strayingSince = null;
    sim.note('life', `${agent.name} has come back to themselves.`);
  }

  if (agent.says && sim.tick > agent.says.until) agent.says = null;
  if (agent.feel && sim.tick > agent.feel.until) agent.feel = null;
  if (agent.news && (sim.tick > agent.news.until || agent.news.told.length >= 3)) {
    agent.news = null;
    if (agent.action === 'proselytise') release(agent);
  }

  const situation = situationOf(sim, agent);
  const effects: Effect[] = [];

  // What they believe gets the first word: a rite owed first thing, a habit
  // gone unkept. Then the ordinary choice, which belief also bends.
  daily(sim, agent, situation);
  choose(sim, agent, situation, effects);
  if (!rooted(sim, agent)) move(sim, agent);
  const arrived = agent.target === null;
  // A tick spent keeping a rite, standing at a refusal, or waiting out an hour
  // is not a tick of the action's own work.
  effects.push(...(conductEffect(sim, agent, arrived) ?? ACTIONS[agent.action].effect(situation, arrived)));

  applyEffects(sim, effects);

  gesture(sim, agent);
  transgress(sim, agent);
}

/**
 * Pick something to do, or carry on with what they were doing.
 *
 * Commitment matters more than utility: a villager who re-plans every tick walks
 * halfway to the river, halfway to the woods, and dies of thirst standing next to
 * the water. What breaks a commitment is a score high enough to break one, which
 * is the whole of what used to be three separate interrupts.
 */
/**
 * How often somebody settled into what they are doing looks up to weigh it
 * again. Re-weighing every option every tick was a third of the turn, and a
 * Vesk halfway through a job does not reconsider their life between axe
 * strokes. Anything that matters still gets through within a few ticks - the
 * turns are staggered so a village never all reconsiders on the same one - and
 * the uncommitted, the idle, and anybody whose body is starting to shout
 * decide every tick as before.
 */
const RECONSIDER = 3;

function settled(sim: Simulation, agent: Agent): boolean {
  if (sim.tick >= agent.commitUntil) return false;
  if (agent.action === 'idle' || agent.action === 'wander') return false;
  if (agent.rite || agent.waiting || agent.news) return false;
  const n = agent.needs;
  if (Math.min(n.food, n.water, n.warmth, n.brack) < 0.3 || n.safety < 0.5) return false;
  if ((sim.tick + staggerOf(agent)) % RECONSIDER === 0) return false;
  // Standing on ground they think is closed is never settled: getting off it is
  // a decision, and it cannot wait for their turn to come round.
  return !isForbidden(sim, agent.pos, agent);
}

const STAGGER = new WeakMap<Agent, number>();
function staggerOf(agent: Agent): number {
  let v = STAGGER.get(agent);
  if (v === undefined) {
    v = 0;
    for (let i = 0; i < agent.id.length; i++) v = (v * 31 + agent.id.charCodeAt(i)) >>> 0;
    v %= RECONSIDER;
    STAGGER.set(agent, v);
  }
  return v;
}

function choose(sim: Simulation, agent: Agent, s: Situation, out: Effect[]): void {
  if (settled(sim, agent)) return;
  const decision = decide(s);
  out.push({ t: 'weighed', who: agent.id, ranked: decision.ranked });

  // Held by something they believe - mid-refusal, mid-rite, waiting out an hour.
  if (holding(sim, agent, decision)) return;
  // A rule took away what they were about to do, or were already on their way
  // to do. Shown, not skipped: they stop and turn back.
  if (refuse(sim, agent, s, decision)) return;

  if (decision.kind === agent.action) {
    // Still what they want. Renew the commitment without throwing away where
    // they had got to - arriving somewhere sets the target to null, and that is
    // the signal the action itself reads to start doing the thing.
    agent.commitUntil = sim.tick + ACTIONS[decision.kind].commit;
    return;
  }
  // Something else wants them. It only gets them if they are not already
  // committed, or if it wants them enough to be worth the walk - which means
  // *clearly* more, not fractionally more. See SWITCH_MARGIN.
  //
  // And walking away from something you have *already arrived at* costs far more
  // than choosing between two things you have not started, so it takes far more
  // to justify. Without this a Vesk with both food and water low commutes
  // between the granary and the river forever: two mouthfuls, and whichever need
  // is now marginally worse pulls them across the village before they have
  // finished. They never top up either one and they starve at a full store,
  // walking the whole time.
  if (sim.tick < agent.commitUntil) {
    const current = ACTIONS[agent.action].score(s);
    const committedHere = agent.target === null ? 2.6 : 1;
    if (decision.score < Math.max(PREEMPT, current * SWITCH_MARGIN * committedHere)) return;
  }

  setAction(sim, agent, decision.kind, s);
  // A rite they keep before this work, or a habit they owe before it, goes first.
  onStart(sim, agent, decision.kind, s, decision.swayed);
}

export function setAction(sim: Simulation, agent: Agent, kind: ActionKind, s?: Situation): void {
  const situation = s ?? situationOf(sim, agent);
  agent.action = kind;
  agent.target = ACTIONS[kind].target(situation);
  agent.commitUntil = sim.tick + ACTIONS[kind].commit;
  agent.actionSince = sim.tick;
}

function release(agent: Agent): void {
  agent.action = 'idle';
  agent.target = null;
  agent.commitUntil = 0;
}

// -------------------------------------------------------------------- moving

function move(sim: Simulation, agent: Agent): void {
  if (!agent.target) return;
  let dx = agent.target.x - agent.pos.x;
  let dy = agent.target.y - agent.pos.y;
  const d = Math.hypot(dx, dy);
  if (d < 0.35) {
    agent.target = null;
    return;
  }

  // People they will not stand near. Avoidance is physical rather than a filter
  // on who may talk to whom: a feud pushes two Vesk apart on the ground, and the
  // village partitions itself into groups that stop hearing each other.
  //
  // Iterating the grudges rather than the village keeps this off the hot path -
  // most Vesk hold none, and scanning everybody for everybody was costing more
  // than the encounter pass itself.
  for (const id in agent.grudges) {
    const grudge = agent.grudges[id];
    if (grudge < 0.6) continue;
    const other = sim.agentsById.get(id);
    if (!other?.alive) continue;
    const away = dist(other.pos, agent.pos);
    if (away > 2.5 || away < 0.01) continue;
    const push = ((grudge - 0.6) / 0.4) * (1 - away / 2.5) * 1.6;
    dx += ((agent.pos.x - other.pos.x) / away) * push;
    dy += ((agent.pos.y - other.pos.y) / away) * push;
  }

  const len = Math.hypot(dx, dy) || 1;
  // Carrying slows you down, and it should be visible that it does.
  const load = 1 - Math.min(0.35, agent.wood * 0.1);
  const step = SPEED * ACTIONS[agent.action].haste * load;

  // Turn toward the heading rather than snapping to it. A village of figures
  // that pivot instantly reads as a swarm of arrows; one that turns reads as
  // people.
  const want = Math.atan2(dy, dx);
  let turn = want - agent.facing;
  while (turn > Math.PI) turn -= Math.PI * 2;
  while (turn < -Math.PI) turn += Math.PI * 2;
  agent.facing += turn * 0.18;
  agent.heading = want;

  const ux = dx / len;
  const uy = dy / len;
  const candidates: Vec[] = [
    { x: agent.pos.x + ux * step, y: agent.pos.y + uy * step },
    { x: agent.pos.x + ux * step, y: agent.pos.y },
    { x: agent.pos.x, y: agent.pos.y + uy * step },
    { x: agent.pos.x - uy * step, y: agent.pos.y + ux * step },
    { x: agent.pos.x + uy * step, y: agent.pos.y - ux * step },
  ];

  const standingInside = isForbidden(sim, agent.pos, agent);
  for (const next of candidates) {
    if (!sim.world.inBounds(next) || sim.world.isWater(next)) continue;
    if (!standingInside && isForbidden(sim, next, agent)) continue;
    agent.stride += Math.hypot(next.x - agent.pos.x, next.y - agent.pos.y);
    agent.pos.x = next.x;
    agent.pos.y = next.y;
    return;
  }

  agent.target = sim.world.randomLand(sim.rng);
}

// --------------------------------------------------------------------- doing

/**
 * Do a thing, in the circumstances it is actually being done in.
 *
 * Every act in the village funnels through here, so nothing can happen without
 * the circumstances being recorded alongside it. That is what lets a belief
 * attach to the night, or to the place, rather than to the act - and it is why a
 * facet never needs an action of its own. "Chopping wood at night" is not a thing
 * anybody wrote down; it is one act meeting one circumstance here.
 */
export function perform(
  sim: Simulation,
  agent: Agent,
  activity: ActivityId,
  deliberate: boolean,
): void {
  const facets = facetsFor(sim, agent);
  const region = regionAt(sim, agent.pos);
  const near = notablesNear(sim, agent);

  // Who falls in with it. This is one output of the general encounter function
  // rather than a rule about crowds; see interaction.ts.
  const { joiners, effects } = sim.drawIn(agent, activity);

  agent.activity = activity;
  recordAction(sim.beliefContext(), agent, activity, facets, region, near, deliberate, joiners.length);
  sim.spawnMote(agent, activity);
  // Was that something their own rule forbids? See conduct.ts.
  afterPerform(sim, agent, activity);

  const ctx = sim.beliefContext();
  for (const joiner of joiners) {
    joiner.activity = activity;
    recordAction(
      ctx,
      joiner,
      activity,
      facetsFor(sim, joiner),
      regionAt(sim, joiner.pos),
      notablesNear(sim, joiner),
      false,
      joiners.length,
    );
    sim.spawnMote(joiner, activity);
    // Swept into something they hold should not be done.
    afterPerform(sim, joiner, activity);
  }
  if (joiners.length) sim.spawnGroupAct(agent, joiners, activity);
  applyEffects(sim, effects);
}

/**
 * People close enough to be part of the occasion. Only the ones who stand out are
 * recorded - an occasion with everybody in it is not about anybody.
 */
export function notablesNear(sim: Simulation, agent: Agent): string[] {
  const out: string[] = [];
  for (const other of sim.agents) {
    if (!other.alive || other.id === agent.id) continue;
    if (other.traits.charisma < 0.55 && other.veneration < 0.2) continue;
    if (dist(other.pos, agent.pos) > 3) continue;
    out.push(other.id);
    if (out.length >= 3) break;
  }
  return out;
}

/**
 * The idle fidgeting superstition is built out of. Devout people lean on the
 * practices their faith already sanctions, which keeps a rite alive between
 * gatherings - and keeps giving the player something to answer.
 */
function gesture(sim: Simulation, agent: Agent): void {
  /**
   * Somebody frightened of something specific does not fidget at their usual
   * rate, and does not reach for their usual fidget. They try things - and by
   * preference things they have hardly ever done, because whatever they have
   * been doing all their lives has plainly not been keeping them safe.
   *
   * This is the behaviour that makes the ward path in beliefs.ts mean anything:
   * without it a frightened Vesk performs exactly the same acts as a calm one,
   * and the thing that gets the credit for their survival is whatever they
   * happened to do most, which is nothing at all interesting.
   */
  const frightened = agent.dread !== null;
  // Waiting at the grounds for something that may not come: the open-sea
  // fisherman, not the lagoon one. Uncertainty is restless, and the hands find
  // something to do - which is why rites cluster around chancy work.
  const waitingOnLuck =
    (agent.action === 'hunt' || agent.action === 'fish') && agent.trip?.arrived != null && agent.target === null;
  // And somebody whose explanations have just failed them reaches for ritual -
  // the sense of control it gives is the point (Lang et al. 2015).
  const shaken = 1 + (agent.uncertainty ?? 0) * 2;
  const rate = GESTURE_CHANCE * (frightened ? 4 : 1) * (waitingOnLuck ? 2.5 : 1) * shaken;
  if (!sim.rng.chance(rate)) return;

  const taboo = dreadOf(agent);
  // Rites worth keeping up: things they believe bring good, and things they
  // believe hold disaster off. The second kind is performed more anxiously.
  const rites = agent.beliefs.filter(
    (b) => (b.mode === 'do' || b.mode === 'prevent') && b.confidence > 0.35,
  );

  if (rites.length && sim.rng.chance(0.25 + agent.devotion * 0.5)) {
    const belief = sim.rng.weighted(rites, (b) => b.confidence * (b.mode === 'prevent' ? 1.5 : 1))!;
    // Work is not something you do as a rite in passing; the gestures are.
    const wanted = activitiesIn(belief.subject).filter(
      (a) => !taboo.activities.has(a) && !ACTIVITIES[a].work && !overLimit(sim, agent, taboo, a),
    );
    if (wanted.length) {
      // At a loose end they keep the whole rite, in order, where they stand
      // (conduct.ts). Busy, they keep a piece of it in passing - a compound rite
      // counts once every part has been done inside the window of memory - and
      // glance up afterwards either way.
      const loose = agent.action === 'idle' || agent.action === 'wander' || agent.action === 'socialise';
      if (loose && !agent.rite && keptRite(sim, agent, belief)) return;
      perform(sim, agent, sim.rng.pick(wanted), false);
      if (!loose || agent.rite) keptRite(sim, agent, belief);
      return;
    }
  }

  const options = agent.habits.filter((h) => !taboo.activities.has(h) && !overLimit(sim, agent, taboo, h));
  if (!options.length) return;
  if (!frightened) {
    perform(sim, agent, sim.rng.pick(options), false);
    return;
  }
  // Reaching for the unfamiliar. Weighted by how *little* they have done it.
  const chosen = sim.rng.weighted(
    options,
    (h) => 1 / (1 + (agent.experience.activities[h] ?? 0) * 0.5),
  );
  perform(sim, agent, chosen ?? sim.rng.pick(options), false);
}

/** A gesture they would not make again today, or not at this hour. */
function overLimit(sim: Simulation, agent: Agent, taboo: Dread, act: ActivityId): boolean {
  const limit = taboo.limits.get(act);
  if (limit !== undefined && (agent.today.counts[act] ?? 0) >= limit) return true;
  return taboo.timed.get(act)?.has(daypartOf(sim.tick)) ?? false;
}

/**
 * Somebody does the forbidden thing.
 *
 * This is the only way a taboo ever gets tested - otherwise the prohibition is
 * self-sealing, nothing bad ever fails to happen, and the village accumulates
 * rules forever.
 *
 * Nothing is dispatched from here any more. The act is simply performed, in the
 * open; whoever holds that prohibition and comes near them in the next while
 * reads it off the field as a contradiction, and what follows follows from that.
 */
function transgress(sim: Simulation, agent: Agent): void {
  const taboo: Dread = dreadOf(agent);
  const forbidden = [...taboo.activities];
  if (!forbidden.length) return;

  const nerve =
    0.2 + agent.traits.skepticism * 0.7 - agent.traits.piety * 0.4 + (1 - agent.health) * 0.3;
  if (!sim.rng.chance(perDay(0.28) * Math.max(0.05, nerve))) return;

  const activity = sim.rng.pick(forbidden);
  // On purpose, in the open, to make a point: not an accident to be undone.
  defying(() => perform(sim, agent, activity, true));
  agent.says = { text: `I ${ACTIVITIES[activity].label}. Nothing happened.`, until: sim.tick + days(1) };
  sim.note(
    'belief',
    `${agent.name} ${ACTIVITIES[activity].verb} in plain sight, which is forbidden. Everyone waits to see what follows.`,
  );
  sim.recordStory('transgression', {
    actor: agent.id,
    actorName: agent.name,
    detail: ACTIVITIES[activity].verb,
  });
}
