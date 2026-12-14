import { clamp01, dist, nextId } from './rng';
import { days } from './time';
import { ACTIVITIES } from './activities';
import { deityEpithet, deityName, religionColour, religionName } from './names';
import { perform } from './agent';
import { activitiesIn, peopleIn } from './terms';
import { outcomeNoun } from './beliefs';
import type { Belief } from './types';
import { EVENTS, type Agent, type Deity, type EventKind, type Religion, type Vec, type WorldEvent } from './types';
import type { Simulation } from './sim';

/** The act at the heart of a creed, for the moment they all do it together. */
/**
 * What a congregation does together for this rule. Only a gesture can be a rite
 * at the high place: a rule like "hunting in company brings a catch" is kept on
 * the hunt, not by forty people miming a hunt on a hilltop. Where the rule names
 * no gesture they kneel together, which is what gathering to ask looks like.
 */
function riteAct(belief: Belief) {
  return activitiesIn(belief.subject).find((a) => !ACTIVITIES[a].work) ?? 'kneel';
}

export const RITE_INTERVAL = days(2.6);
/** A village this size cannot sustain an unbounded number of sects. */
const MAX_RELIGIONS = 5;
const GATHER_TIMEOUT = days(1.3);

/**
 * Hyperactive agency detection, resolved.
 *
 * The agent has decided something *meant* to do this. Now: is it one of the
 * gods they already know, one the neighbours talk about, or a new one?
 */
export function ensureDeity(
  sim: Simulation,
  agent: Agent,
  event: WorldEvent,
  salience: number,
): string {
  const def = EVENTS[event.kind];

  // Already have a god with this in their portfolio.
  const known = agent.deityIds
    .map((id) => sim.deities.get(id))
    .filter((d): d is Deity => Boolean(d))
    .find((d) => d.domains.includes(event.kind));
  if (known) return credit(known, event, salience, sim.tick);

  // Someone else's god already covers this. Borrowing is the common case: new
  // gods are expensive to think up and the neighbours have one that fits.
  const crowded = sim.deities.size >= 5;
  const borrowable = [...sim.deities.values()].filter((d) => d.domains.includes(event.kind));
  if (borrowable.length && (crowded || sim.rng.chance(0.7 + agent.traits.conformity * 0.25))) {
    const chosen = sim.rng.weighted(borrowable, (d) => d.evidence + 1)!;
    if (!agent.deityIds.includes(chosen.id)) agent.deityIds.push(chosen.id);
    return credit(chosen, event, salience, sim.tick);
  }

  // A god they already follow extends its reach to cover something new. This is
  // how a rain god quietly becomes a god of everything.
  const known2 = [...sim.deities.values()];
  if (known2.length && (crowded || sim.rng.chance(0.75))) {
    const chosen = sim.rng.weighted(known2, (d) => d.evidence + 1)!;
    if (chosen.domains.length < 6 && !chosen.domains.includes(event.kind)) {
      chosen.domains.push(event.kind);
      if (chosen.epithets.length < 4) chosen.epithets.push(deityEpithet(sim.rng, event.kind));
    }
    if (!agent.deityIds.includes(chosen.id)) agent.deityIds.push(chosen.id);
    return credit(chosen, event, salience, sim.tick);
  }

  // A new god is born.
  const deity: Deity = {
    id: nextId('d'),
    name: deityName(sim.rng),
    epithets: [deityEpithet(sim.rng, event.kind)],
    domains: [event.kind],
    temperament: def.valence,
    bornTick: sim.tick,
    founderId: agent.id,
    origin: {
      account: `${agent.name} was ${ACTIVITIES[agent.activity].gerund} at ${sim.placeName(event.pos)} when ${def.phrase}, and decided something had meant it.`,
      founder: agent.name,
      kind: event.kind,
      divine: event.divine,
    },
    evidence: salience,
    description: null,
    absorbed: [],
  };
  sim.deities.set(deity.id, deity);
  agent.deityIds.push(deity.id);
  sim.note(
    'faith',
    `${agent.name} names the thing behind ${def.phrase}: ${deity.name}, ${deity.epithets[0]}.`,
  );
  sim.llm?.nameDeity(deity, event, agent);
  return deity.id;
}

function credit(deity: Deity, event: WorldEvent, salience: number, tick: number): string {
  deity.evidence += salience;
  deity.temperament = deity.temperament * 0.9 + EVENTS[event.kind].valence * 0.1;
  if (!deity.domains.includes(event.kind) && deity.domains.length < 5 && tick > 0) {
    deity.domains.push(event.kind);
  }
  return deity.id;
}

/** Everyone who holds a confident belief naming this god. */
function followersOf(sim: Simulation, deityId: string): Agent[] {
  return sim.agents.filter(
    (a) => a.alive && a.beliefs.some((b) => b.deityId === deityId && b.confidence > 0.4),
  );
}

/** Everyone who keeps at least one clause of this creed. */
function congregationOf(sim: Simulation, religion: Religion): Agent[] {
  return sim.agents.filter(
    (a) =>
      a.alive &&
      a.beliefs.some((b) => religion.doctrine.includes(b.lineage) && b.confidence > 0.25),
  );
}

/**
 * A god for a congregation that has a shared practice but nobody in particular
 * to thank for it. Practice comes first and the theology catches up: the group
 * is already doing the thing, so the thing acquires an author.
 */
function deityForPractice(sim: Simulation, members: Agent[], outcome: EventKind, where: Vec): Deity {
  // Someone in the group already believes in something. Use theirs.
  const known = members
    .flatMap((m) => m.deityIds)
    .map((id) => sim.deities.get(id))
    .filter((d): d is Deity => Boolean(d));
  if (known.length) {
    const chosen = sim.rng.weighted(known, (d) => d.evidence + 1)!;
    if (!chosen.domains.includes(outcome) && chosen.domains.length < 6) {
      chosen.domains.push(outcome);
    }
    return chosen;
  }

  const founder = members.reduce((a, b) => (a.traits.charisma > b.traits.charisma ? a : b));
  const event: WorldEvent = {
    id: nextId('e'),
    tick: sim.tick,
    kind: outcome,
    pos: where,
    radius: 4,
    magnitude: 0.8,
    divine: false,
  };
  const id = ensureDeity(sim, founder, event, 0.8);
  return sim.deities.get(id)!;
}

/**
 * How much of what people believe is about a particular living person. Recomputed
 * on the faith cycle rather than maintained incrementally, so it can never drift
 * out of step with what is actually believed.
 */
export function updateVeneration(sim: Simulation): void {
  const totals = new Map<string, number>();
  for (const agent of sim.living) {
    for (const belief of agent.beliefs) {
      const subjects = peopleIn(belief.subject);
      if (!subjects.length) continue;
      for (const who of subjects) {
        totals.set(who, (totals.get(who) ?? 0) + belief.confidence);
      }
    }
  }

  const population = Math.max(4, sim.living.length);
  for (const agent of sim.living) {
    const before = agent.veneration;
    agent.veneration = clamp01(((totals.get(agent.id) ?? 0) / population) * 2.5);

    // The threshold crossing is the moment worth remarking on: this is when the
    // village stops treating somebody as a person who merely got lucky.
    if (before <= 0.3 && agent.veneration > 0.3) {
      sim.note('faith', `They have started doing things in front of ${agent.name}. Nobody has said why.`);
      sim.recordStory('veneration', {
        actor: agent.id,
        actorName: agent.name,
        title: `${agent.name} is watched`,
        detail: `People began performing their rites in front of ${agent.name} rather than at the sky.`,
      });
    }
  }
}

/**
 * A venerated person dies, and stops being a person.
 *
 * Everything believed about them transfers to a god carrying their name, so the
 * name goes on being said long after everyone who knew them is dead. This is
 * euhemerisation, and it is how a good many gods appear to have started.
 */
export function euhemerise(sim: Simulation, agent: Agent): void {
  if (agent.veneration < 0.3) return;

  const beliefs = sim.living.flatMap((a) => a.beliefs.filter((b) => peopleIn(b.subject).includes(agent.id)));
  if (!beliefs.length) return;

  const domains = [...new Set(beliefs.map((b) => b.outcome))].slice(0, 5);
  const deity: Deity = {
    id: nextId('d'),
    name: agent.name,
    epithets: ['Who Was One of Us', ...domains.slice(0, 2).map((d) => deityEpithet(sim.rng, d))],
    domains,
    temperament: beliefs.reduce((acc, b) => acc + EVENTS[b.outcome].valence, 0) / beliefs.length,
    bornTick: sim.tick,
    founderId: agent.id,
    origin: {
      account: `${agent.name} lived here, and died here. The name went on being said.`,
      founder: agent.name,
      kind: domains[0] ?? 'death',
      divine: false,
    },
    mortalId: agent.id,
    evidence: beliefs.reduce((acc, b) => acc + b.confidence, 0),
    description: null,
    absorbed: [],
  };
  sim.deities.set(deity.id, deity);

  for (const holder of sim.living) {
    for (const belief of holder.beliefs) {
      if (!peopleIn(belief.subject).includes(agent.id)) continue;
      belief.deityId = deity.id;
      // Death makes a belief about somebody harder to argue with, not easier.
      belief.confidence = clamp01(belief.confidence + 0.2 * (1 - belief.confidence));
      if (!holder.deityIds.includes(deity.id)) holder.deityIds.push(deity.id);
    }
  }

  sim.note('faith', `${agent.name} is dead. They go on saying the name, and it has stopped meaning the person.`);
  sim.recordStory('apotheosis', {
    actor: agent.id,
    actorName: agent.name,
    title: `${agent.name} afterwards`,
    detail: `${agent.name} died, and the name went on being said. It stopped meaning the person.`,
  });
  sim.llm?.mortalGod(deity, agent, beliefs.map((b) => sim.beliefLine(b)));
}

/**
 * Runs on a slow cycle. Congregations form around a shared practice rather than
 * a shared god - people are doing the same thing long before they agree about
 * who it is for.
 */
export function updateFaiths(sim: Simulation): void {
  updateVeneration(sim);
  syncretise(sim);

  const claimed = new Set<string>();
  for (const r of sim.religions.values()) for (const l of r.doctrine) claimed.add(l);

  const byLineage = new Map<string, Agent[]>();
  for (const agent of sim.agents) {
    if (!agent.alive || agent.religionId) continue;
    for (const belief of agent.beliefs) {
      if (belief.confidence < 0.3 || claimed.has(belief.lineage)) continue;
      const list = byLineage.get(belief.lineage);
      if (list) list.push(agent);
      else byLineage.set(belief.lineage, [agent]);
    }
  }

  for (const [lineage, members] of byLineage) {
    if (sim.religions.size >= MAX_RELIGIONS) break;
    // A congregation is a share of the village, not a fixed count - four
    // believers in a village of nine is a faith; in a village of forty it is a
    // rumour.
    const needed = Math.max(3, Math.min(sim.params.congregationSize, Math.ceil(sim.living.length * 0.22)));
    if (members.length < needed) continue;
    const exemplar = members[0].beliefs.find((b) => b.lineage === lineage)!;
    const centre = centroid(members);
    const deity = exemplar.deityId
      ? sim.deities.get(exemplar.deityId) ?? deityForPractice(sim, members, exemplar.outcome, centre)
      : deityForPractice(sim, members, exemplar.outcome, centre);

    // Everyone in the congregation now has someone to thank.
    for (const m of members) {
      const belief = m.beliefs.find((b) => b.lineage === lineage);
      if (belief && !belief.deityId) belief.deityId = deity.id;
      if (!m.deityIds.includes(deity.id)) m.deityIds.push(deity.id);
    }

    foundReligion(sim, deity, members, null, lineage);
    break; // at most one new sect per cycle, so faiths arrive one at a time
  }

  for (const religion of [...sim.religions.values()]) {
    refreshReligion(sim, religion);
  }
}

function foundReligion(
  sim: Simulation,
  deity: Deity,
  members: Agent[],
  schismOf: Religion | null,
  founding?: string,
): Religion {
  const site = schismOf ? offsetSite(sim, schismOf.holySite) : highPlaceNear(sim, centroid(members));
  const religion: Religion = {
    id: nextId('r'),
    name: religionName(sim.rng, deity.name, Boolean(schismOf), [...sim.religions.values()].map((r) => r.name)),
    deityId: deity.id,
    prophetId: null,
    adherents: members.map((m) => m.id),
    doctrine: founding
      ? [founding, ...topLineages(members, 2).filter((l) => l !== founding)]
      : topLineages(members, 3),
    holySite: site,
    foundedTick: sim.tick,
    colour: religionColour(sim.religionsFounded++),
    creed: null,
    sermons: [],
    schismOf: schismOf?.id ?? null,
    entrenchment: 0,
    lastSchismTick: sim.tick,
    nextRite: sim.tick + days(0.6),
    riteState: 'idle',
    ritesPerformed: 0,
  };
  sim.religions.set(religion.id, religion);
  for (const m of members) m.religionId = religion.id;
  electProphet(sim, religion);
  sim.structures.push({
    id: nextId('st'),
    kind: 'cairn',
    pos: { ...site },
    size: 1,
    religionId: religion.id,
    lineage: religion.doctrine[0] ?? null,
    outcome: null,
    builtTick: sim.tick,
    lastTended: sim.tick,
    name: 'the Cairn',
    stock: 0,
    origin: {
      tick: sim.tick,
      account: `Raised when ${members.length} of them first kept the same rule together.`,
      founders: members.slice(0, 4).map((m) => m.name),
    },
  });

  if (schismOf) {
    sim.note(
      'schism',
      `${members.length} break from ${schismOf.name}. They call themselves ${religion.name}.`,
    );
    sim.recordStory('schism', {
      actor: religion.prophetId ?? undefined,
      religionId: schismOf.id,
      title: religion.name,
      detail: `${members.length} broke away from ${schismOf.name} and called themselves ${religion.name}.`,
    });
  } else {
    sim.note(
      'faith',
      `${members.length} now keep the same rule. ${religion.name} is founded at the high place.`,
    );
    sim.recordStory('faith_founded', {
      religionId: religion.id,
      title: religion.name,
      detail: `${members.length} of them started keeping the same rule together, and called it ${religion.name}.`,
    });
  }
  sim.llm?.nameReligion(religion, deity, doctrineText(sim, religion));
  return religion;
}

function refreshReligion(sim: Simulation, religion: Religion): void {
  const members = congregationOf(sim, religion).filter(
    (a) => a.religionId === religion.id || a.religionId === null,
  );

  if (members.length < 2) {
    for (const a of sim.agents) if (a.religionId === religion.id) a.religionId = null;
    sim.religions.delete(religion.id);
    sim.structures = sim.structures.filter(
      (s) => s.religionId !== religion.id || s.kind === 'forbidden',
    );
    sim.note('faith', `${religion.name} is not kept by anyone now. The rite is forgotten.`);
    sim.recordStory('faith_lost', {
      religionId: religion.id,
      title: religion.name,
      detail: `${religion.name} was not kept by anyone any more, and the rite was forgotten.`,
    });
    return;
  }

  const ids = new Set(members.map((m) => m.id));
  religion.adherents = [...ids];
  for (const m of members) m.religionId = religion.id;
  // People who have stopped keeping any clause have quietly left.
  for (const a of sim.agents) {
    if (a.religionId === religion.id && !ids.has(a.id)) a.religionId = null;
  }

  // Doctrine drifts toward whatever the congregation actually believes, but
  // clauses still widely held are kept, so orthodoxy has some inertia.
  // Settled doctrine survives on much thinner support than new doctrine does.
  const threshold = sim.inCrisis ? 0.45 : 0.3 - religion.entrenchment * 0.22;
  const kept = religion.doctrine.filter(
    (l) => members.filter((m) => m.beliefs.some((b) => b.lineage === l)).length / members.length > threshold,
  );
  const fresh = topLineages(members, 3).filter((l) => !kept.includes(l));
  religion.doctrine = [...kept, ...fresh].slice(0, 4);

  updateEntrenchment(sim, religion, members);
  electProphet(sim, religion);
  maybeSchism(sim, religion, members);
}

/**
 * Faiths settle. Age does most of it, but the strongest ingredient is the share
 * of the congregation who were born into the thing rather than convinced of it -
 * people who have never known it to be in question.
 */
function updateEntrenchment(sim: Simulation, religion: Religion, members: Agent[]): void {
  const age = Math.min(1, (sim.tick - religion.foundedTick) / days(70));
  const kept = Math.min(1, religion.ritesPerformed / 24);
  const bornInto =
    members.filter((m) => m.parentIds.length > 0 && sim.tick - m.age > religion.foundedTick).length /
    Math.max(1, members.length);

  const settled = clamp01(age * 0.45 + kept * 0.3 + bornInto * 0.35);

  if (sim.inCrisis) {
    // Hard times undo in weeks what took years to set.
    religion.entrenchment = Math.max(0, religion.entrenchment - 0.05);
  } else {
    religion.entrenchment += (settled - religion.entrenchment) * 0.08;
  }
}

function electProphet(sim: Simulation, religion: Religion): void {
  const members = religion.adherents
    .map((id) => sim.agentsById.get(id))
    .filter((a): a is Agent => Boolean(a?.alive));
  if (!members.length) return;
  let best = members[0];
  let bestScore = -Infinity;
  for (const m of members) {
    const score = m.traits.charisma * 1.6 + m.devotion + m.traits.piety * 0.6;
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  if (religion.prophetId !== best.id) {
    const first = religion.prophetId === null;
    religion.prophetId = best.id;
    sim.note('faith', first
      ? `${best.name} speaks for ${religion.name}.`
      : `${best.name} takes up the voice of ${religion.name}.`);
  }
}

/**
 * A congregation splits when a bloc has drifted away from orthodoxy but agrees
 * strongly with each other. Heresy is not disbelief - it is a rival consensus.
 */
function maybeSchism(sim: Simulation, religion: Religion, members: Agent[]): void {
  if (!religion.doctrine.length) return;
  if (sim.religions.size >= MAX_RELIGIONS) return;

  // A crisis is when a congregation can actually come apart. Outside one, an
  // entrenched faith is close to unsplittable.
  const shaken = sim.inCrisis;
  if (members.length < (shaken ? 7 : 10)) return;
  if (sim.tick - religion.foundedTick < (shaken ? days(6) : days(10))) return;
  if (sim.tick - religion.lastSchismTick < (shaken ? days(10) : days(20))) return;
  if (!shaken && sim.rng.next() < religion.entrenchment * 0.85) return;

  const agreement = (a: Agent) =>
    religion.doctrine.filter((l) => a.beliefs.some((b) => b.lineage === l && b.confidence > 0.3))
      .length / religion.doctrine.length;

  const dissenters = members.filter((m) => agreement(m) < 0.34 && m.id !== religion.prophetId);
  if (dissenters.length < 4 || dissenters.length / members.length < 0.35) return;

  // What walks out is a *faction*: the dissenters who share one rival practice,
  // held firmly, that is not in the creed. Not every lukewarm member - most of
  // those have no strong view of anything and stay where they are. Sects split
  // on what is *done* far more than on whole rival systems, and they split
  // small: a handful leaving over one rite is the ordinary shape of a schism.
  //
  // (It used to need two rival lineages held by 60% of *all* dissenters. That
  // was reachable while everybody held eight ideas; with one or two each, the
  // lukewarm majority of dissenters diluted every faction below the bar, and
  // congregations never came apart.)
  const firm = new Map<string, number>();
  for (const d of dissenters) {
    for (const b of d.beliefs) {
      if (b.confidence < 0.25 || religion.doctrine.includes(b.lineage)) continue;
      firm.set(b.lineage, (firm.get(b.lineage) ?? 0) + 1);
    }
  }
  let rival: string | null = null;
  let most = 0;
  for (const [lineage, n] of firm) if (n > most) [rival, most] = [lineage, n];
  const bar = Math.max(3, members.length * 0.1);

  const deity = sim.deities.get(religion.deityId);
  if (!deity) return;

  if (rival && most >= bar) {
    const faction = dissenters.filter((d) => d.beliefs.some((b) => b.lineage === rival && b.confidence >= 0.2));
    if (faction.length >= 3) {
      religion.lastSchismTick = sim.tick;
      foundReligion(sim, deity, faction, religion, rival);
      return;
    }
  }

  /**
   * Or a way of doing things. Hunters who all kneel, offer and clap before
   * going out - because that is how the best of them did it - and a prophet
   * who does not: nobody needs a rival doctrine to stop standing with
   * somebody who does it wrong. Copied practices carry no lineage, so they are
   * matched by what is done and before what.
   */
  const prophet = religion.prophetId ? sim.agentsById.get(religion.prophetId) : undefined;
  const keyOf = (p: { before: string; acts: string[] }) => `${p.before}:${p.acts.join('+')}`;
  const theirs = new Set((prophet?.practices ?? []).map(keyOf));
  const ways = new Map<string, Agent[]>();
  for (const d of dissenters) {
    for (const p of d.practices ?? []) {
      if (p.kept < 1) continue;
      const k = keyOf(p);
      if (theirs.has(k)) continue;
      const list = ways.get(k);
      if (list) list.push(d);
      else ways.set(k, [d]);
    }
  }
  let way: string | null = null;
  let followers: Agent[] = [];
  for (const [k, list] of ways) if (list.length > followers.length) [way, followers] = [k, list];
  if (!way || followers.length < bar) return;

  religion.lastSchismTick = sim.tick;
  foundReligion(sim, deity, followers, religion);
  const [before, acts] = way.split(':');
  const done = acts.split('+').map((a) => ACTIVITIES[a as keyof typeof ACTIVITIES].gerund);
  const leader = prophet ? prophet.name : 'the old faith';
  sim.note(
    'schism',
    `It was over ${done.join(', ')} before going ${before === 'hunt' ? 'after game' : 'fishing'}. ${leader} never did.`,
  );
}

/**
 * Syncretism: two gods with overlapping portfolios and overlapping followers
 * stop being two gods.
 */
function syncretise(sim: Simulation): void {
  const list = [...sim.deities.values()];
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      if (!sim.deities.has(a.id) || !sim.deities.has(b.id)) continue;
      if (!a.domains.some((d) => b.domains.includes(d))) continue;

      const fa = followersOf(sim, a.id);
      const fb = followersOf(sim, b.id);
      if (fa.length < 2 || fb.length < 2) continue;
      const overlap = fa.filter((x) => fb.includes(x)).length / Math.min(fa.length, fb.length);
      if (overlap < 0.5) continue;

      const [keep, gone] = a.evidence >= b.evidence ? [a, b] : [b, a];
      for (const agent of sim.agents) {
        for (const belief of agent.beliefs) if (belief.deityId === gone.id) belief.deityId = keep.id;
        agent.deityIds = [...new Set(agent.deityIds.map((id) => (id === gone.id ? keep.id : id)))];
      }
      for (const r of sim.religions.values()) if (r.deityId === gone.id) r.deityId = keep.id;

      for (const d of gone.domains) if (!keep.domains.includes(d)) keep.domains.push(d);
      for (const e of gone.epithets) if (keep.epithets.length < 5) keep.epithets.push(e);
      keep.evidence += gone.evidence;
      keep.absorbed.push(gone.name);
      sim.deities.delete(gone.id);
      sim.note('faith', `${gone.name} and ${keep.name} are spoken of as one. ${keep.name} remains.`);
    }
  }
}

/** Rites: the moment the player is being asked a question. */
export function updateRites(sim: Simulation): void {
  for (const religion of sim.religions.values()) {
    const members = religion.adherents
      .map((id) => sim.agentsById.get(id))
      .filter((a): a is Agent => Boolean(a?.alive));
    if (members.length < 2) continue;

    if (religion.riteState === 'idle') {
      if (sim.tick >= religion.nextRite) {
        religion.riteState = 'gathering';
        religion.nextRite = sim.tick + GATHER_TIMEOUT;
        sim.note('rite', `${religion.name} begin to walk to the high place.`);
      }
      continue;
    }

    if (religion.riteState === 'gathering') {
      const present = members.filter((m) => dist(m.pos, religion.holySite) < 3.2);
      const enough = present.length >= Math.max(2, Math.ceil(members.length * 0.5));
      if (enough || sim.tick >= religion.nextRite) {
        if (present.length >= 2) performRite(sim, religion, present);
        else sim.note('rite', `${religion.name} wait at the high place. Too few come.`);
        religion.riteState = 'idle';
        religion.nextRite = sim.tick + RITE_INTERVAL + sim.rng.int(days(0.8));
      }
    }
  }
}

function performRite(sim: Simulation, religion: Religion, present: Agent[]): void {
  // A rite has to be something you *do*. Most doctrine is prohibition, so look
  // down the creed for the first clause that can actually be performed.
  const held = present.flatMap((a) => a.beliefs);
  let exemplar = religion.doctrine
    .map((lineage) => held.find((b) => b.lineage === lineage && b.mode === 'do'))
    .find(Boolean);

  if (!exemplar) {
    // Nothing in the creed is performable: fall back to the congregation's
    // strongest positive practice, and let the creed catch up to it later.
    exemplar = held
      .filter((b) => b.mode === 'do' && b.confidence > 0.3)
      .sort((a, b) => b.confidence - a.confidence)[0];
    if (exemplar && !religion.doctrine.includes(exemplar.lineage)) {
      religion.doctrine = [exemplar.lineage, ...religion.doctrine].slice(0, 4);
    }
  }

  if (!exemplar) {
    sim.note('rite', `${religion.name} gather, but no one can say what should be done.`);
    return;
  }

  for (const agent of present) {
    agent.action = 'rite';
    // Whatever the creed says to do, done here, now, together. If the creed is
    // about a circumstance rather than an act, they simply gather and wait.
    perform(sim, agent, riteAct(exemplar), true);
    agent.devotion = clamp01(agent.devotion + 0.08);
  }

  religion.ritesPerformed += 1;
  const cairn = sim.structures.find(
    (s) => s.religionId === religion.id && s.kind === 'cairn',
  );
  if (cairn) {
    cairn.size = Math.min(4, cairn.size + 0.34);
    cairn.lastTended = sim.tick;
  }

  sim.riteFlash = { pos: religion.holySite, until: sim.tick + days(0.45), colour: religion.colour };
  sim.note(
    'rite',
    `${present.length} of ${religion.name} ${ACTIVITIES[riteAct(exemplar)].verb} together at the high place. They are asking for ${outcomeNoun(exemplar.outcome)}.`,
  );

  const prophet = religion.prophetId ? sim.agentsById.get(religion.prophetId) : undefined;
  if (prophet) sim.llm?.sermon(religion, prophet, exemplar);
}

export function doctrineText(sim: Simulation, religion: Religion): string[] {
  const out: string[] = [];
  for (const lineage of religion.doctrine) {
    for (const id of religion.adherents) {
      const agent = sim.agentsById.get(id);
      const belief = agent?.beliefs.find((b) => b.lineage === lineage);
      if (belief) {
        out.push(sim.beliefLine(belief));
        break;
      }
    }
  }
  return out;
}

function topLineages(members: Agent[], n: number): string[] {
  const counts = new Map<string, number>();
  for (const m of members) {
    for (const b of m.beliefs) {
      if (b.confidence < 0.3) continue;
      counts.set(b.lineage, (counts.get(b.lineage) ?? 0) + b.confidence);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([lineage]) => lineage);
}

function centroid(members: Agent[]): Vec {
  const sum = members.reduce((acc, m) => ({ x: acc.x + m.pos.x, y: acc.y + m.pos.y }), { x: 0, y: 0 });
  return { x: sum.x / members.length, y: sum.y / members.length };
}

/** Holy sites want to be somewhere that already feels like somewhere. */
function highPlaceNear(sim: Simulation, near: Vec): Vec {
  let best = near;
  let bestScore = -Infinity;
  for (let dy = -9; dy <= 9; dy++) {
    for (let dx = -9; dx <= 9; dx++) {
      const x = Math.floor(near.x + dx);
      const y = Math.floor(near.y + dy);
      const tile = sim.world.at(x, y);
      if (!tile || tile.terrain === 'water') continue;
      const score = tile.height * 3 + (tile.terrain === 'rock' ? 1.2 : 0) - (Math.abs(dx) + Math.abs(dy)) * 0.06;
      if (score > bestScore) {
        bestScore = score;
        best = { x: x + 0.5, y: y + 0.5 };
      }
    }
  }
  return best;
}

function offsetSite(sim: Simulation, from: Vec): Vec {
  for (let attempt = 0; attempt < 40; attempt++) {
    const angle = sim.rng.next() * Math.PI * 2;
    const r = sim.rng.range(10, 20);
    const p = { x: from.x + Math.cos(angle) * r, y: from.y + Math.sin(angle) * r };
    if (sim.world.inBounds(p) && !sim.world.isWater(p)) return highPlaceNear(sim, p);
  }
  return from;
}
