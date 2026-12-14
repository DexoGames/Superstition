import { clamp01, dist } from './rng';
import { days } from './time';
import { ACTIVITIES, FACETS } from './activities';
import { adopt, dayView, deposit, vicarious } from './beliefs';
import { knack } from './hunting';
import { stake } from './interaction';
import { keepPractice } from './conduct';
import { kin, trustIn } from './trust';
import {
  MOON_PHRASE,
  PART_PHRASE,
  activitiesIn,
  countsIn,
  facetsIn,
  moonsIn,
  partsIn,
  phraseOf,
  regionsIn,
  sameTerm,
  termKey,
} from './terms';
import { EVENTS, PERSONAL_EVENTS } from './types';
import type { ActivityId, Agent, Belief, Practice, WorldEvent } from './types';
import type { Meeting } from './interaction';
import type { Report } from './reading';
import type { Simulation } from './sim';

/**
 * How views pass from one Vesk to another when nobody is explaining anything.
 *
 * Most of what people come to believe about luck they did not work out and were
 * not told. They watched. The hunter who comes home laden is copied - what he
 * did before he set out, how he went, when - by people who could not say why
 * they do it (over-imitation, success- and prestige-biased copying). Children do
 * what their parents do. And somebody caught doing what everyone knows brings
 * the storm is stopped, in public, and stops - and may keep stopping for the
 * rest of their life without ever being given a reason (norm enforcement).
 *
 * Talk still happens, through the ordinary encounter function in
 * interaction.ts. But it is the slow, lossy road, and it is mostly warnings.
 *
 * Nothing here is a separate kind of belief. Watching deposits on the same
 * suspicion ledger as living (see `vicarious` in beliefs.ts), and a copied
 * practice becomes, by repetition, a habit like any other - whose omission the
 * attribution model then treats as a suspect. The social and the personal are
 * one ledger fed two ways.
 */

/** How far away somebody can be and still be seen clearly enough to learn from. */
export const SEE_REACH = 6;
/** Copied acts are done one at a time, this far apart, so they read as a sequence. */
const PRACTICE_STEP = days(0.03);
/** How long a parent's example takes to be picked up again after the last time. */
const TEACH_COOLDOWN = days(0.8);
/** The age below which a child copies a parent's ways wholesale. */
const CHILDHOOD = days(36);
/** Somebody stopped once for a rule is not stopped again by the same person straight away. */
const SCOLD_COOLDOWN = days(1);
/** How long between chronicle lines about the same two people. */
const PAIR_QUIET = days(3);
const MAX_PRACTICES = 2;
/** The fidgets and rites people copy. Eating and washing are not copied as a way of hunting. */
const UPKEEP: ReadonlySet<ActivityId> = new Set(['eat', 'drink', 'rest', 'wash', 'talk', 'lick']);

// ------------------------------------------------------------------ memory

/**
 * Bookkeeping kept off the agents: who stopped whom when, which pairs the
 * chronicle has lately spoken of, how far each idea has got. Keyed on the
 * simulation so worlds never share it.
 */
interface Ledger {
  scolded: Map<string, number>;
  noted: Map<string, number>;
  /** Households and faiths each lineage has reached, for noting the first crossing. */
  houses: Map<string, Set<string>>;
  faiths: Map<string, Set<string>>;
  taught: Map<string, number>;
  /** Lineages whose enforcement has already been told once. */
  enforced: Set<string>;
}
const LEDGERS = new WeakMap<Simulation, Ledger>();
function ledger(sim: Simulation): Ledger {
  let found = LEDGERS.get(sim);
  if (!found) {
    found = {
      scolded: new Map(),
      noted: new Map(),
      houses: new Map(),
      faiths: new Map(),
      taught: new Map(),
      enforced: new Set(),
    };
    LEDGERS.set(sim, found);
  }
  return found;
}

export { kin };

/** Which household somebody belongs to: their roof, or failing that their parents'. */
function house(agent: Agent): string {
  return agent.homeId ?? (agent.parentIds[0] ? `p:${agent.parentIds[0]}` : agent.id);
}

/** Record where a belief came from, for the inspector. */
export function learned(
  agent: Agent,
  belief: Belief,
  from: Agent,
  how: 'saw' | 'told' | 'kin' | 'scolded',
): void {
  const map = (agent.learnedFrom ??= {});
  map[belief.lineage] = { from: from.id, how };
  // Forget the provenance of ideas no longer held, so the record stays small.
  const keys = Object.keys(map);
  if (keys.length > 10) {
    const held = new Set(agent.beliefs.map((b) => b.lineage));
    for (const k of keys) if (!held.has(k)) delete map[k];
  }
}

/**
 * How much somebody is worth copying, in one particular observer's eyes. 0..1.
 *
 * Success first - a hunter who usually comes home laden is watched - then skill,
 * standing, presence, and family. None of it is about whether what they do is
 * actually why they succeed, which is the whole of the trouble.
 */
export function prestige(model: Agent, observer: Agent): number {
  const cues = model.experience.cues;
  const caught = cues['o:catch'] ?? 0;
  const empty = cues['o:empty'] ?? 0;
  const luck = (caught + 1) / (caught + empty + 2.5);
  const skill = Math.max(knack(model, 'hunt'), knack(model, 'fish'));
  return clamp01(
    0.1 +
      luck * 0.45 +
      skill * 0.2 +
      model.veneration * 0.6 +
      model.traits.charisma * 0.2 +
      // Whether they have been right before, by this observer's lights - kin
      // start trusted, so family needs no separate bonus.
      (trustIn(observer, model) - 0.32) * 0.6,
  );
}

/** Awake and paying attention to the world. */
const looking = (agent: Agent) =>
  agent.alive && agent.action !== 'rest' && agent.strayingSince === null;

// ---------------------------------------------------------------- watching

/**
 * Something just happened. Who saw somebody else's part in it, and what did they
 * take from that?
 *
 * Two cases. A personal outcome - the catch, the empty trip, the injury - is
 * watched by whoever was near the person it happened to, and read as a lesson
 * about what that person did. A sharp world event - lightning, hail, a sudden
 * rain - is laid by bystanders at the door of whoever nearby was doing something
 * odd, which is how a taboo against somebody *else's* act is born, and why
 * those are the taboos people enforce.
 */
export function watchOutcome(sim: Simulation, event: WorldEvent): void {
  if (event.kind === 'birth' || event.kind === 'death') return;
  if (PERSONAL_EVENTS.has(event.kind) && event.subjectId) {
    const model = sim.agentsById.get(event.subjectId);
    if (model?.alive) watchPersonal(sim, model, event);
    return;
  }
  if (Math.abs(EVENTS[event.kind].valence) >= 0.4) watchWorld(sim, event);
}

function watchPersonal(sim: Simulation, model: Agent, event: WorldEvent): void {
  creditPractice(sim, model, event);
  const kind = model.today.lastDeliberate;
  const ctx = sim.beliefContext();
  let seen: Parameters<typeof vicarious>[6] | undefined;

  for (const observer of sim.agents) {
    if (observer === model || !looking(observer)) continue;
    const d = dist(observer.pos, model.pos);
    if (d > SEE_REACH) continue;
    const closeness = 1 - d / SEE_REACH;
    const family = kin(observer, model);
    const status = prestige(model, observer);
    // People who do this work themselves are the ones watching how it is done.
    const interest = family
      ? 1
      : 0.3 + Math.max(knack(observer, 'hunt'), knack(observer, 'fish')) * 0.7;
    const gain = (0.3 + closeness * 0.7) * status * interest;
    // A glance from somebody who neither does this work nor cares who did it:
    // not an occasion for them, and not worth reading through. (A catch is
    // still worth copying the look of; see below.)
    if (gain >= 0.06) {
      const household = family || house(observer) === house(model);
      seen ??= {
        log: model.log.filter((r) => event.tick - r.tick <= ctx.params.attributionWindow),
        view: dayView(model, sim.tick),
      };
      const born = vicarious(ctx, observer, model, event, gain, household, seen);
      if (born) settleWatched(sim, observer, model, born);
    } else if (event.kind !== 'catch') continue;

    if (event.kind === 'catch' && (kind === 'hunt' || kind === 'fish')) {
      copyPractice(sim, observer, model, kind, closeness, status, family);
    }
  }
}

/** Something sharp out of the sky, and who they saw doing what when it came. */
function watchWorld(sim: Simulation, event: WorldEvent): void {
  const ctx = sim.beliefContext();
  const reach = event.radius + 5;
  // Who could be caught in the act at all: near where it fell, lately busy.
  // Found once, not once per onlooker.
  const busy: { who: Agent; struck: number; lean: number }[] = [];
  for (const other of sim.agents) {
    if (!other.alive) continue;
    const struck = dist(other.pos, event.pos);
    if (struck > event.radius + 2) continue;
    const last = other.log[other.log.length - 1];
    if (!last || sim.tick - last.tick > days(0.12)) continue;
    busy.push({ who: other, struck, lean: last.deliberate ? 1 : 0.7 });
  }
  if (!busy.length) return;

  for (const observer of sim.agents) {
    if (!looking(observer)) continue;
    if (dist(observer.pos, event.pos) > reach) continue;

    // The one person nearby most obviously in the middle of something when it
    // struck: close to the observer, close to where it fell, and lately busy.
    let model: Agent | null = null;
    let best = 0;
    for (const { who: other, struck, lean } of busy) {
      if (other === observer) continue;
      const seen = dist(other.pos, observer.pos);
      if (seen > SEE_REACH) continue;
      const score = (1 - seen / SEE_REACH) * (1 - struck / (event.radius + 2.01)) * lean;
      if (score > best) {
        best = score;
        model = other;
      }
    }
    if (!model) continue;

    const gain = 0.35 * best * (0.5 + prestige(model, observer) * 0.5);
    const born = vicarious(ctx, observer, model, event, gain, kin(observer, model));
    if (born) settleWatched(sim, observer, model, born);
  }
}

/**
 * A conviction that came from watching. If the person watched holds the same
 * idea, it is *their* idea, spread - so it takes their lineage, which is what
 * lets a faith count it and a census see it travel.
 */
function settleWatched(sim: Simulation, observer: Agent, model: Agent, born: Belief): void {
  const theirs = model.beliefs.find((b) => b.outcome === born.outcome && sameTerm(b.subject, born.subject));
  if (theirs) {
    born.lineage = theirs.lineage;
    born.deityId ??= theirs.deityId;
    born.originId = model.id;
  }
  learned(observer, born, model, 'saw');
  observer.says = { text: sim.beliefLine(born).slice(0, 74), until: sim.tick + days(0.6) };

  // The line is the occasion they watched - not one of their own that happened
  // to feed the same suspicion.
  const evidence = born.evidence ?? [];
  let seen = null as (typeof evidence)[number] | null;
  for (let i = evidence.length - 1; i >= 0 && !seen; i--) if (evidence[i].who === model.name) seen = evidence[i];
  if (seen) sim.note('belief', `${seen.text} ${observer.name} saw it.`);
  sim.recordStory('belief_formed', {
    actor: observer.id,
    actorName: observer.name,
    subject: model.id,
    subjectName: model.name,
    lineage: born.lineage,
    detail: `${sim.beliefClause(born)}, having watched ${model.name}.`,
  });
  reach(sim, born.lineage, model, observer);
}

// ------------------------------------------------------------ over-imitation

/**
 * Copy what a successful hunter did before setting out.
 *
 * Not because the copier believes it does anything. They saw somebody who
 * usually comes home laden kneel at the edge of the woods first, and that is
 * how it is done. The fidelity is the point: children and novices copy the
 * irrelevant steps along with the relevant ones, and do it more faithfully the
 * more they admire the model.
 */
function copyPractice(
  sim: Simulation,
  observer: Agent,
  model: Agent,
  kind: 'hunt' | 'fish',
  closeness: number,
  status: number,
  family: boolean,
): void {
  const child = observer.parentIds.includes(model.id) && observer.age < CHILDHOOD;
  if (knack(observer, kind) <= 0 && !child) return;

  const acts = preTrip(model, kind);
  if (!acts.length) return;

  const list = (observer.practices ??= []);
  const existing = list.find((p) => p.before === kind);
  if (existing && existing.acts.join() === acts.join()) return;

  const chance =
    status *
    (0.3 + closeness * 0.7) *
    (0.25 + observer.traits.conformity * 0.6 + (family ? 0.25 : 0)) *
    (1 - observer.traits.skepticism * 0.5) *
    (existing ? 0.25 : 1);
  if (!sim.rng.chance(chance)) return;

  const practice: Practice = { before: kind, acts, from: model.id, tick: sim.tick, kept: 0, dry: 0 };
  if (existing) list.splice(list.indexOf(existing), 1, practice);
  else {
    list.push(practice);
    if (list.length > MAX_PRACTICES) list.shift();
  }
  sim.links.push({
    from: { ...model.pos },
    to: { ...observer.pos },
    born: sim.tick,
    colour: '#9fb79a',
    kind: 'copy',
    heat: 0.2 + status * 0.3,
  });
}

/** The odd things a person did in the stretch before this trip, in order. */
function preTrip(model: Agent, kind: ActivityId): ActivityId[] {
  const bouts = model.today.bouts;
  let start = -1;
  for (let i = bouts.length - 1; i >= 0; i--) {
    if (bouts[i].activity === kind) {
      start = i;
      break;
    }
  }
  if (start < 0) return [];
  const from = bouts[start].tick - days(0.3);
  const acts: ActivityId[] = [];
  for (let i = start - 1; i >= 0 && acts.length < 3; i--) {
    const b = bouts[i];
    if (b.tick < from) break;
    if (ACTIVITIES[b.activity].work || UPKEEP.has(b.activity)) continue;
    if (!acts.includes(b.activity)) acts.unshift(b.activity);
  }
  return acts;
}

interface Queue {
  practice: Practice;
  i: number;
  next: number;
  since: number;
}
const QUEUES = new WeakMap<Agent, Queue>();
const STARTED = new WeakMap<Agent, number>();
const KEPT = new WeakMap<Agent, Map<ActivityId, number>>();

/**
 * Do the copied acts before the work they belong to, one at a time, at the
 * moment the work is taken up. Called every turn; costs nothing for anybody
 * without a practice, which is most of the village.
 */
export function keepPractices(sim: Simulation, agent: Agent): void {
  const list = agent.practices;
  if (!list?.length) return;

  let q = QUEUES.get(agent);
  if (q && q.since !== agent.actionSince) {
    QUEUES.delete(agent);
    q = undefined;
  }
  if (!q) {
    if (STARTED.get(agent) === agent.actionSince) return;
    const practice = list.find((p) => p.before === agent.action);
    if (!practice) return;
    STARTED.set(agent, agent.actionSince);
    // Kept as a rite at the edge of the grounds, drawn step by step, when they
    // are not already keeping one. Only if that is not possible are the acts
    // done in passing on the way.
    if (keepPractice(sim, agent, practice.acts, agent.action)) {
      let kept = KEPT.get(agent);
      if (!kept) KEPT.set(agent, (kept = new Map()));
      kept.set(practice.before, sim.tick);
      return;
    }
    q = { practice, i: 0, next: sim.tick, since: agent.actionSince };
    QUEUES.set(agent, q);
  }
  if (sim.tick < q.next) return;

  sim.perform(agent, q.practice.acts[q.i], false);
  q.i += 1;
  q.next = sim.tick + PRACTICE_STEP;
  if (q.i >= q.practice.acts.length) {
    QUEUES.delete(agent);
    let kept = KEPT.get(agent);
    if (!kept) KEPT.set(agent, (kept = new Map()));
    kept.set(q.practice.before, sim.tick);
  }
}

/**
 * A trip came home, and a practice was kept before it. Success keeps it; a run
 * of empty trips may eventually wear it out - though slowly, because a thing
 * done before every trip is done before the good ones too.
 */
function creditPractice(sim: Simulation, model: Agent, event: WorldEvent): void {
  const kind = model.today.lastDeliberate;
  if (!kind || !model.practices?.length) return;
  const practice = model.practices.find((p) => p.before === kind);
  const keptAt = KEPT.get(model)?.get(kind);
  if (!practice || keptAt === undefined || event.tick - keptAt > days(1)) return;
  if (event.kind === 'catch') {
    practice.kept += 1;
    practice.dry = 0;
  } else {
    practice.dry += 1;
    if (practice.dry >= 4 && sim.rng.chance(0.3 + model.traits.skepticism * 0.5)) {
      model.practices.splice(model.practices.indexOf(practice), 1);
    }
  }
}

// ---------------------------------------------------------------- teaching

/**
 * A parent and a young child in each other's company. The child picks up the
 * parent's rules and rites as simply how things are done - no evidence asked
 * for, no drift in the copying - and the parent's way of setting out, too.
 */
export function teachKin(sim: Simulation, a: Agent, b: Agent): void {
  const child = b.parentIds.includes(a.id) ? b : a.parentIds.includes(b.id) ? a : null;
  if (!child || child.age >= CHILDHOOD) return;
  const parent = child === a ? b : a;
  const book = ledger(sim);
  const key = `${parent.id}>${child.id}`;
  if (sim.tick - (book.taught.get(key) ?? -Infinity) < TEACH_COOLDOWN) return;
  book.taught.set(key, sim.tick);
  if (!sim.rng.chance(0.4 + child.traits.conformity * 0.4)) return;

  // The parent's own practices come first: a child at a parent's heel copies
  // what they see done before anything they are told.
  for (const p of parent.practices ?? []) {
    const list = (child.practices ??= []);
    if (list.some((q) => q.before === p.before)) continue;
    list.push({ ...p, acts: [...p.acts], from: parent.id, tick: sim.tick, kept: 0, dry: 0 });
    if (list.length > MAX_PRACTICES) list.shift();
    sim.links.push({
      from: { ...parent.pos },
      to: { ...child.pos },
      born: sim.tick,
      colour: '#9fb79a',
      kind: 'copy',
      heat: 0.35,
    });
    return;
  }

  const held = new Set(child.beliefs.map((x) => x.lineage));
  let best: Belief | null = null;
  for (const belief of parent.beliefs) {
    if (belief.confidence < 0.35 || held.has(belief.lineage)) continue;
    if (!best || belief.confidence > best.confidence) best = belief;
  }
  if (!best) return;
  const copy = adopt(sim.beliefContext(), parent, child, best, 'kin');
  if (!copy) return;
  learned(child, copy, parent, 'kin');
  reach(sim, copy.lineage, parent, child);
}

// ----------------------------------------------------------------- hearsay

/**
 * Somebody has been told something. What did it do to them?
 *
 * Usually, not much - and that is the realistic part. A neighbour's story is a
 * reason to watch for the thing, not a conviction: it goes on the suspicion
 * ledger as one occasion's worth of somebody else's evidence, and it is the
 * hearer's own luck afterwards that decides whether it becomes theirs. Two
 * things short-cut that: a warning about what would hurt everybody, from
 * somebody believed, and the same claim from several believed people.
 *
 * Returns the belief if it was taken on whole.
 */
export function hear(sim: Simulation, teller: Agent, listener: Agent, belief: Belief, heat: number): Belief | null {
  if (listener.beliefs.some((b) => b.lineage === belief.lineage)) return null;
  const ctx = sim.beliefContext();
  teller.lastConverse = sim.tick;
  listener.lastConverse = sim.tick;

  // A rule about hunting luck is a hunter's business. Somebody who never goes
  // out after game nods and forgets.
  const acts = activitiesIn(belief.subject);
  const relevant =
    !PERSONAL_EVENTS.has(belief.outcome) ||
    !acts.length ||
    acts.some((a) => (listener.experience.activities[a] ?? 0) > 4);
  const warning = belief.mode !== 'do' || EVENTS[belief.outcome].valence < 0;
  const communal = !PERSONAL_EVENTS.has(belief.outcome);
  const trust = trustIn(listener, teller);
  // Somebody whose picture of the world has just been shaken listens harder.
  const open = listener.uncertainty ?? 0;

  /**
   * They already think so, having come to it on their own. Two people who each
   * worked out that the dusk is the time to hunt, finding they agree, do not
   * hold two ideas: they hold one, and each is a little surer for the company.
   * The surer of the two names it. This is how convictions reached separately
   * pool into something a whole village can keep together - without anybody
   * being talked into anything.
   */
  const mine = listener.beliefs.find(
    (b) => b.outcome === belief.outcome && b.mode === belief.mode && sameTerm(b.subject, belief.subject),
  );
  if (mine) {
    mine.confidence = clamp01(mine.confidence + 0.05 * (0.4 + trust));
    if (!listener.religionId && belief.confidence >= mine.confidence) {
      const how = listener.learnedFrom?.[mine.lineage];
      if (how && listener.learnedFrom) {
        delete listener.learnedFrom[mine.lineage];
        listener.learnedFrom[belief.lineage] = how;
      }
      mine.lineage = belief.lineage;
      mine.deityId ??= belief.deityId;
    }
    return null;
  }

  /**
   * The one thing taken on somebody's word: a warning about what would hurt
   * everybody, from somebody believed. Negativity bias in transmission - a false
   * alarm costs a little caution, a missed one costs a life - so a threat needs
   * less proof than a promise. Even then it is a minority of tellings; most of
   * what anybody hears goes on the ledger below.
   */
  if (communal && warning) {
    const uptake =
      clamp01(
        trust * 0.8 +
          listener.traits.conformity * 0.15 +
          teller.veneration * 0.3 +
          heat * 0.1 +
          (belief.deityId ? 0.08 : 0) +
          open * 0.3 -
          listener.traits.skepticism * 0.25 -
          0.1,
      ) * 0.45;
    if (sim.rng.chance(uptake)) {
      const copy = adopt(ctx, teller, listener, belief, 'told');
      if (copy) learned(listener, copy, teller, 'told');
      return copy;
    }
  }

  /**
   * Otherwise: something to watch for. The teller's occasion goes on the
   * ledger as theirs, weighted by how far the teller is believed. Whether it
   * becomes the hearer's own is decided by the hearer's luck afterwards - or by
   * hearing it again from enough people they believe (below).
   */
  const story = belief.evidence?.[belief.evidence.length - 1];
  const episode = story
    ? { ...story, who: story.who ?? teller.name, toldBy: story.toldBy ?? teller.name }
    : undefined;
  const amount =
    belief.confidence *
    (0.25 + trust * 0.6) *
    (0.6 + listener.traits.conformity * 0.4) *
    (relevant ? 0.9 : 0.3) *
    (1 + open * 0.6);
  deposit(ctx, listener, belief.subject, belief.outcome, belief.mode, amount, episode);
  const key = `${termKey(belief.subject)}|${belief.outcome}|${belief.mode}`;
  const planted = listener.hunches.find((h) => h.key === key);
  if (!planted) return null;
  if (!planted.lineage) {
    planted.lineage = belief.lineage;
    planted.from = teller.id;
  }
  const sources = (planted.told ??= []);
  if (!sources.includes(teller.id)) sources.push(teller.id);

  /**
   * Illusory truth. The same claim from several people one believes feels true
   * without ever having been seen - repetition stands in for evidence (Hasher et
   * al. 1977; and the more sources, the stronger, Fazio 2015). One teller is a
   * story; two or three believed ones are "what everybody knows". Sceptics want
   * more voices; the shaken and the conforming fewer.
   */
  if (sources.length >= 2 && relevant) {
    let weight = 0;
    for (const id of sources) {
      const who = sim.agentsById.get(id);
      if (who) weight += trustIn(listener, who);
    }
    // Two of the family, or about four acquaintances, for somebody middling.
    const need = 0.95 + listener.traits.skepticism * 0.8 - listener.traits.conformity * 0.35 - open * 0.4;
    if (weight >= need) {
      listener.hunches = listener.hunches.filter((h) => h !== planted);
      const copy = adopt(ctx, teller, listener, belief, 'told');
      if (copy) learned(listener, copy, teller, 'told');
      return copy;
    }
  }
  return null;
}

// --------------------------------------------------------------- enforcing

/**
 * Somebody seen breaking a rule the watcher holds - and the rule is the kind
 * that endangers everybody. The watcher stops them: stands in their way, hums
 * low, says the one thing that needs saying. Whether the other gives it up is
 * conformity and standing, not argument; and somebody who gives it up has
 * learned the rule, however little they were told about why.
 */
export function scold(sim: Simulation, watcher: Agent, breaker: Agent, rule: Belief, heat: number): void {
  const book = ledger(sim);
  const key = `${watcher.id}>${breaker.id}|${rule.lineage}`;
  if (sim.tick - (book.scolded.get(key) ?? -Infinity) < SCOLD_COOLDOWN) return;
  book.scolded.set(key, sim.tick);

  const weight = stake(rule);
  const standing = clamp01(watcher.veneration + watcher.traits.charisma * 0.4 + watcher.devotion * 0.3);

  sim.links.push({
    from: { ...watcher.pos },
    to: { ...breaker.pos },
    born: sim.tick,
    colour: '#c9663f',
    kind: 'scold',
    heat: clamp01(0.35 + heat * 0.5 + weight * 0.2),
  });
  const glare = days(0.35 + weight * 0.2);
  watcher.feel = { kind: 'scorn', until: sim.tick + glare };
  breaker.feel = { kind: 'scorn', until: sim.tick + glare };
  watcher.says = { text: rebuke(rule), until: sim.tick + days(0.4) };

  // Holding the opposite makes somebody stubborn; holding nothing makes them
  // biddable.
  const defiant = breaker.beliefs.some(
    (b) => b.mode === 'do' && b.confidence > 0.3 && sameTerm(b.subject, rule.subject),
  );
  const comply = clamp01(
    // Being stopped by somebody you believe is being stopped; by somebody you
    // do not, it is being shouted at. A parent starts trusted, so needs no
    // separate term.
    (0.08 + breaker.traits.conformity * 0.5 + standing * 0.3 + trustIn(breaker, watcher) * 0.45) *
      (0.35 + 0.65 * weight) *
      (0.5 + rule.confidence * 0.8) *
      (defiant ? 0.3 : 1) -
      breaker.traits.skepticism * 0.25,
  );
  const ctx = sim.beliefContext();

  if (sim.rng.chance(comply)) {
    // Giving it up is visible: they stop what they were doing.
    const acts = activitiesIn(rule.subject);
    if (acts.includes(breaker.activity) || acts.includes(breaker.action as ActivityId)) {
      breaker.action = 'idle';
      breaker.target = null;
      breaker.commitUntil = 0;
    }
    const copy = adopt(ctx, watcher, breaker, rule, 'scolded');
    if (copy) {
      learned(breaker, copy, watcher, 'scolded');
      reach(sim, copy.lineage, watcher, breaker);
    }
    // Told once per rule: the first time a village is seen enforcing it is news,
    // the twentieth is just how things are.
    if (!book.enforced.has(rule.lineage) && quiet(sim, watcher, breaker)) {
      book.enforced.add(rule.lineage);
      sim.note(
        'belief',
        `${watcher.name} catches ${breaker.name} ${phraseOf(rule.subject, ctx)}, and stands in the way, humming low, until ${breaker.name} gives it up.`,
      );
      sim.recordStory('transgression', {
        actor: breaker.id,
        actorName: breaker.name,
        subject: watcher.id,
        subjectName: watcher.name,
        lineage: rule.lineage,
        detail: `${watcher.name} stopped ${breaker.name} ${phraseOf(rule.subject, ctx)}.`,
      });
    }
    return;
  }

  // Not given up. Defiance in front of somebody who cares is a lasting thing.
  watcher.grudges[breaker.id] = clamp01((watcher.grudges[breaker.id] ?? 0) + 0.08 * weight);
  if (heat > 0.6 && weight >= 1 && quiet(sim, watcher, breaker)) {
    const verb = ACTIVITIES[breaker.activity]?.gerund ?? 'on';
    sim.note('belief', `${breaker.name} goes on ${verb}, with ${watcher.name} glaring.`);
  }
}

/** The one thing a person stopping somebody actually says. */
export function rebuke(rule: Belief): string {
  const counts = countsIn(rule.subject);
  if (counts.length) return counts[0].n >= 3 ? 'Not a third time!' : 'Not twice in one day!';
  const parts = partsIn(rule.subject);
  if (parts.length) return `Not ${PART_PHRASE[parts[0]]}!`;
  const moons = moonsIn(rule.subject);
  if (moons.length) return `Not ${MOON_PHRASE[moons[0]]}!`;
  if (regionsIn(rule.subject).length) return 'Not here!';
  const facets = facetsIn(rule.subject);
  if (facets.length) return `Not ${FACETS[facets[0]].phrase}!`;
  const acts = activitiesIn(rule.subject);
  return acts.length ? `No ${ACTIVITIES[acts[0]].gerund}!` : 'Stop that!';
}

// -------------------------------------------------------------- the record

/** Has the chronicle spoken of these two lately? Marks them if not. */
function quiet(sim: Simulation, a: Agent, b: Agent): boolean {
  const book = ledger(sim);
  const key = a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`;
  if (sim.tick - (book.noted.get(key) ?? -Infinity) < PAIR_QUIET) return false;
  book.noted.set(key, sim.tick);
  return true;
}

/**
 * Note that an idea has reached somebody. Returns what, if anything, about the
 * crossing is worth a line: the first time it leaves the house it started in,
 * and the first time it crosses from one faith to another.
 */
function reach(sim: Simulation, lineage: string, from: Agent, to: Agent): 'house' | 'faith' | null {
  const book = ledger(sim);
  let houses = book.houses.get(lineage);
  if (!houses) book.houses.set(lineage, (houses = new Set([house(from)])));
  const before = houses.size;
  houses.add(house(to));

  let crossed: 'house' | 'faith' | null = before === 1 && houses.size === 2 ? 'house' : null;
  if (from.religionId && to.religionId && from.religionId !== to.religionId) {
    let faiths = book.faiths.get(lineage);
    if (!faiths) book.faiths.set(lineage, (faiths = new Set([from.religionId])));
    const had = faiths.size;
    faiths.add(to.religionId);
    if (had === 1 && faiths.size === 2) crossed = 'faith';
  }
  return crossed;
}

/**
 * Which encounters deserve a line in the chronicle, and what it says.
 *
 * An ordinary telling is not news; a village is forty people talking. What is
 * worth reading is the moment an idea first gets out of the house it started
 * in, or across a faith; somebody talked out of what they held; and a row loud
 * enough to be heard. Everything else is left to be seen on the map.
 */
export function chronicleLine(
  sim: Simulation,
  report: Report,
  meeting: Meeting,
  spread: Belief | null,
): string | null {
  const { a, b } = meeting;
  switch (report.reading) {
    case 'told': {
      if (!spread) return null;
      const teller = spread.originId === a.id ? a : b;
      const heard = teller === a ? b : a;
      const crossed = reach(sim, spread.lineage, teller, heard);
      if (!crossed || !quiet(sim, a, b)) return null;
      const clause = sim.beliefClause(spread);
      return crossed === 'faith'
        ? `${heard.name}, who keeps another faith, takes it from ${teller.name} all the same: ${clause}.`
        : `Word of it gets out of ${teller.name}'s house: ${teller.name} tells ${heard.name} that ${clause}.`;
    }
    case 'convinced':
      if (spread) {
        const teller = spread.originId === a.id ? a : b;
        reach(sim, spread.lineage, teller, teller === a ? b : a);
      }
      return quiet(sim, a, b) ? report.text : null;
    case 'quarrel':
    case 'faced_down':
      return meeting.heat > 0.55 && quiet(sim, a, b) ? report.text : null;
    case 'seen_breaking':
      // Enforcement says its own piece, once, when it changes what somebody does.
      return null;
    case 'turned_on':
      return quiet(sim, a, b) ? report.text : null;
    default:
      return report.text;
  }
}
