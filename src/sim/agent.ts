import { clamp, clamp01, dist, nextId, type Rng } from './rng';
import { personName } from './names';
import { PRACTICES, PRACTICE_IDS } from './practices';
import { converse, recordAction, taboosOf } from './beliefs';
import { buildSite, forbiddenEscape, isForbidden, tend } from './structures';
import type { ActionKind, Agent, PracticeId, Vec } from './types';
import type { Simulation } from './sim';
import type { World } from './world';

const SPEED = 0.085;
const GESTURE_CHANCE = 0.055;

export function makeAgent(rng: Rng, world: World, pos: Vec, parents?: Agent[]): Agent {
  const inherit = (pick: (a: Agent) => number, spread: number) =>
    parents && parents.length
      ? clamp01(parents.reduce((acc, p) => acc + pick(p), 0) / parents.length + rng.gauss() * spread)
      : rng.trait(0.5, 0.45);

  const habits = rng.shuffled(PRACTICE_IDS).slice(0, 4 + rng.int(3));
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
    age: parents ? 0 : rng.int(3000),
    alive: true,
    health: 1,
    needs: {
      food: rng.range(0.55, 0.95),
      water: rng.range(0.55, 0.95),
      warmth: 0.8,
      safety: 0.9,
      social: rng.range(0.4, 0.8),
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
    action: 'wander',
    target: world.randomLand(rng),
    commitUntil: 0,
    facing: rng.next() * Math.PI * 2,
    log: [],
    beliefs: [],
    expectations: [],
    deityIds: [],
    religionId: null,
    devotion: 0,
    habits,
    says: null,
    testimony: null,
    news: null,
    lastConverse: -999,
    parentIds: parents?.map((p) => p.id) ?? [],
    veneration: 0,
    // A reputation is inherited. Being somebody's grandchild is a head start.
    descendantOf: parents
      ? [...new Set(parents.flatMap((p) => [...p.descendantOf, ...(p.veneration > 0.3 ? [p.name] : [])]))].slice(0, 3)
      : [],
  };
}

export function updateAgent(sim: Simulation, agent: Agent): void {
  agent.age += 1;

  const tile = sim.world.atPos(agent.pos);
  const temp = sim.weather.temp;

  agent.needs.food = clamp01(agent.needs.food - 0.0014);
  agent.needs.water = clamp01(agent.needs.water - 0.0022);
  agent.needs.social = clamp01(agent.needs.social - 0.0011);
  agent.needs.safety = clamp01(agent.needs.safety + 0.0018);
  agent.needs.warmth = clamp01(
    agent.needs.warmth + (temp < 0 ? temp * 0.0035 : 0.003) - Math.max(0, temp - 0.65) * 0.003,
  );
  agent.mood = clamp(agent.mood * 0.998, -1, 1);

  const starving = agent.needs.food < 0.04 || agent.needs.water < 0.04;
  const freezing = agent.needs.warmth < 0.04;
  agent.health = clamp01(agent.health + (starving || freezing ? -0.0032 : 0.0016));

  if (agent.says && sim.tick > agent.says.until) agent.says = null;
  if (agent.news && (sim.tick > agent.news.until || agent.news.told.length >= 3)) {
    agent.news = null;
    if (agent.action === 'proselytise') release(agent);
  }

  chooseAction(sim, agent);
  move(sim, agent);
  act(sim, agent, tile);
  gesture(sim, agent);
  transgress(sim, agent);
}

function setAction(sim: Simulation, agent: Agent, kind: ActionKind, commit: number): void {
  agent.action = kind;
  agent.target = pickTarget(sim, agent, kind);
  agent.commitUntil = sim.tick + commit;
}

/**
 * Utility choice with commitment. The commitment matters more than the utility:
 * a villager who re-plans every tick walks halfway to the river, halfway to the
 * berries, and dies of thirst standing next to the water.
 */
function chooseAction(sim: Simulation, agent: Agent): void {
  const n = agent.needs;
  const religion = agent.religionId ? sim.religions.get(agent.religionId) : undefined;

  // Something is actually about to kill them. This overrides any commitment.
  const critical =
    n.water < 0.16 ? 'drink' : n.food < 0.16 ? 'forage' : n.warmth < 0.14 ? 'rest' : null;
  if (critical) {
    if (agent.action !== critical) setAction(sim, agent, critical, 500);
    return;
  }

  // Standing somewhere they believe nobody should stand outranks everything
  // except actually dying.
  const escape = forbiddenEscape(sim, agent);
  if (escape) {
    agent.action = 'flee';
    agent.target = escape;
    agent.commitUntil = sim.tick + 150;
    return;
  }

  // Someone who has just seen the sky answer them is not going foraging.
  if (agent.news && agent.action !== 'proselytise') {
    setAction(sim, agent, 'proselytise', 400);
    return;
  }

  // A rite outranks everything short of that.
  if (religion?.riteState === 'gathering' && agent.action !== 'pilgrimage') {
    setAction(sim, agent, 'pilgrimage', 400);
    return;
  }

  if (sim.tick < agent.commitUntil) return;

  const options: { kind: ActionKind; score: number }[] = [
    { kind: 'drink', score: (1 - n.water) ** 3 * 2.4 },
    { kind: 'forage', score: (1 - n.food) ** 3 * 2.2 },
    { kind: 'rest', score: (1 - n.warmth) ** 3 * 2.0 + (1 - agent.health) * 0.5 },
    { kind: 'socialise', score: (1 - n.social) * 0.6 },
    { kind: 'flee', score: (1 - n.safety) ** 3 * 1.2 },
    { kind: 'wander', score: 0.2 },
    {
      // Devout people tidy the cairn. This is how shrines get built without
      // anyone being told to build one.
      kind: 'build',
      score: agent.devotion > 0.5 && buildSite(sim, agent) ? 0.32 + agent.devotion * 0.45 : 0,
    },
  ];

  let best = options[0];
  for (const o of options) if (o.score > best.score) best = o;
  setAction(sim, agent, best.kind, best.kind === 'wander' ? 60 : 300);
}

function pickTarget(sim: Simulation, agent: Agent, kind: ActionKind): Vec | null {
  const religion = agent.religionId ? sim.religions.get(agent.religionId) : undefined;
  switch (kind) {
    case 'drink':
      return sim.world.nearestShore(agent.pos);
    case 'forage':
      return sim.world.findFood(agent.pos, 14) ?? sim.world.randomLand(sim.rng);
    case 'rest':
      // Rest where you stand, or under the nearest trees if any are close.
      return shelterNear(sim, agent.pos);
    case 'pilgrimage':
      return religion ? { ...religion.holySite } : { ...agent.home };
    case 'build': {
      const site = buildSite(sim, agent);
      return site ? { ...site.pos } : { ...agent.home };
    }
    case 'socialise': {
      const others = sim.agents.filter((a) => a.alive && a.id !== agent.id);
      const near = sim.rng.weighted(others, (a) => 1 / (1 + dist(a.pos, agent.pos)));
      return near ? { ...near.pos } : sim.world.randomLand(sim.rng);
    }
    case 'flee':
      return shelterNear(sim, agent.pos);
    case 'proselytise': {
      const target = nextListener(sim, agent);
      return target ? { ...target.pos } : shelterNear(sim, agent.pos);
    }
    default:
      return sim.world.randomLand(sim.rng);
  }
}

function move(sim: Simulation, agent: Agent): void {
  if (!agent.target) return;
  const dx = agent.target.x - agent.pos.x;
  const dy = agent.target.y - agent.pos.y;
  const d = Math.hypot(dx, dy);
  if (d < 0.35) {
    agent.target = null;
    return;
  }

  const haste =
    agent.action === 'flee' ? 1.5
    : agent.action === 'proselytise' ? 1.4
    : agent.action === 'pilgrimage' ? 1.2
    : 1;
  const step = SPEED * haste;
  agent.facing = Math.atan2(dy, dx);

  const ux = dx / d;
  const uy = dy / d;

  // Nobody walks into the lake. Try sliding around it before giving up on
  // where we were going, or agents abandon the shore they are thirsty for.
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
    // Ground people believe is closed gets walked around - unless they are
    // already stuck inside it, in which case any way out will do.
    if (!standingInside && isForbidden(sim, next, agent)) continue;
    agent.pos.x = next.x;
    agent.pos.y = next.y;
    return;
  }

  // Boxed in: pick somewhere else entirely.
  agent.target = sim.world.randomLand(sim.rng);
}

function release(agent: Agent): void {
  agent.action = 'wander';
  agent.target = null;
  agent.commitUntil = 0;
}

/** Somewhere close to shelter from the weather, for resting and hiding. */
function shelterNear(sim: Simulation, from: Vec): Vec {
  let best = { ...from };
  let bestScore = 0;
  for (let dy = -4; dy <= 4; dy++) {
    for (let dx = -4; dx <= 4; dx++) {
      const tile = sim.world.at(Math.floor(from.x + dx), Math.floor(from.y + dy));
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

function act(sim: Simulation, agent: Agent, tile: ReturnType<World['atPos']>): void {
  const ctx = sim.beliefContext();
  const arrived = !agent.target;

  switch (agent.action) {
    case 'drink': {
      if (!arrived) return;
      const shore = sim.world.nearestShore(agent.pos);
      if (shore && dist(shore, agent.pos) > 1.6) {
        agent.target = shore;
        return;
      }
      agent.needs.water = clamp01(agent.needs.water + 0.05);
      if (sim.rng.chance(0.06)) perform(sim, agent, 'wash', true);
      if (agent.needs.water > 0.97) release(agent);
      return;
    }
    case 'forage': {
      if (!arrived) return;
      const here = sim.world.atPos(agent.pos) ?? tile;
      const taken = here ? Math.min(here.food, 0.03) : 0;
      if (taken <= 0.001) {
        const next = sim.world.findFood(agent.pos, 16);
        if (next && dist(next, agent.pos) > 0.5) agent.target = next;
        else release(agent);
        return;
      }
      if (here) here.food -= taken;
      agent.needs.food = clamp01(agent.needs.food + taken * 2.4);
      if (sim.rng.chance(0.05)) perform(sim, agent, 'redberry', true);
      if (agent.needs.food > 0.97) release(agent);
      return;
    }
    case 'rest': {
      if (!arrived) return;
      agent.needs.warmth = clamp01(agent.needs.warmth + 0.012);
      agent.health = clamp01(agent.health + 0.0015);
      if (sim.rng.chance(0.03)) perform(sim, agent, 'sleepeast', true);
      if (agent.needs.warmth > 0.95 && agent.health > 0.9) release(agent);
      return;
    }
    case 'build': {
      if (!arrived) return;
      const site = buildSite(sim, agent);
      if (!site) {
        release(agent);
        return;
      }
      if (dist(site.pos, agent.pos) > 2) {
        agent.target = { ...site.pos };
        return;
      }
      tend(sim, site);
      if (sim.rng.chance(0.05)) {
        perform(sim, agent, 'stack', true);
        release(agent);
      }
      return;
    }
    case 'pilgrimage': {
      if (arrived && sim.rng.chance(0.03)) perform(sim, agent, 'kneel', true);
      return;
    }
    case 'proselytise': {
      const news = agent.news;
      if (!news) {
        release(agent);
        return;
      }
      const target = nextListener(sim, agent);
      if (!target) {
        agent.news = null;
        release(agent);
        return;
      }
      if (dist(target.pos, agent.pos) > 1.8) {
        agent.target = { ...target.pos };
        return;
      }
      // Caught them. Say it while it is still burning.
      news.told.push(target.id);
      const spread = converse(ctx, agent, target, 1.7, news.beliefId);
      sim.tellNews(agent, target, spread);
      return;
    }
    case 'wander':
    case 'socialise':
    case 'flee': {
      if (arrived) agent.target = pickTarget(sim, agent, agent.action);
      return;
    }
    default:
      return;
  }
}

/**
 * The idle fidgeting that superstition is built out of. Devout agents lean on
 * the practices their faith already sanctions, which keeps a rite alive between
 * gatherings - and keeps giving the player something to answer.
 */
function gesture(sim: Simulation, agent: Agent): void {
  if (!sim.rng.chance(GESTURE_CHANCE)) return;

  const forbidden = taboosOf(agent);
  const rites = agent.beliefs.filter((b) => b.mode === 'do' && b.confidence > 0.35);

  if (rites.length && sim.rng.chance(0.25 + agent.devotion * 0.5)) {
    const belief = sim.rng.weighted(rites, (b) => b.confidence)!;
    if (!forbidden.has(belief.practice)) {
      perform(sim, agent, belief.practice, false);
      return;
    }
  }

  const options = agent.habits.filter((h) => !forbidden.has(h));
  if (!options.length) return;
  perform(sim, agent, sim.rng.pick(options), false);
}

/**
 * Do a thing, visibly. Social practices are contagious, so this is also where a
 * private tic turns into something several people are doing at once.
 */
export function perform(
  sim: Simulation,
  agent: Agent,
  practice: PracticeId,
  deliberate: boolean,
): void {
  const def = PRACTICES[practice];
  const witnesses = def.social ? joinIn(sim, agent, practice) : 0;
  recordAction(sim.beliefContext(), agent, practice, deliberate, witnesses);
  sim.spawnMote(agent, practice);
}

/** Who joins in. Charisma decides how many; conviction decides who. */
function joinIn(sim: Simulation, initiator: Agent, practice: PracticeId): number {
  const joiners: Agent[] = [];
  for (const other of sim.agents) {
    if (!other.alive || other.id === initiator.id) continue;
    if (joiners.length >= 6) break;
    if (dist(other.pos, initiator.pos) > 3.5) continue;
    if (taboosOf(other).has(practice)) continue;

    const shares = other.beliefs.some((b) => b.practice === practice && b.confidence > 0.3);
    const p = clamp01(
      other.traits.conformity *
        (0.35 + initiator.traits.charisma * 0.8) *
        (shares ? 1.6 : 0.4),
    );
    if (sim.rng.chance(p)) joiners.push(other);
  }

  if (!joiners.length) return 0;

  const ctx = sim.beliefContext();
  for (const joiner of joiners) {
    recordAction(ctx, joiner, practice, false, joiners.length);
    joiner.needs.social = clamp01(joiner.needs.social + 0.25);
    joiner.devotion = clamp01(joiner.devotion + 0.01);
    sim.spawnMote(joiner, practice);
  }
  initiator.needs.social = clamp01(initiator.needs.social + 0.25);
  sim.spawnGroupAct(initiator, joiners, practice);
  return joiners.length;
}

/** The nearest person who has not heard this yet. */
function nextListener(sim: Simulation, agent: Agent): Agent | null {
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

/**
 * Somebody does the forbidden thing.
 *
 * This is the only way a taboo ever gets tested - otherwise the prohibition is
 * self-sealing, nothing bad ever fails to happen, and the village accumulates
 * rules forever. It is also the most interesting question the player gets asked:
 * someone has just broken the rule in front of everyone. Do you punish them?
 */
function transgress(sim: Simulation, agent: Agent): void {
  const forbidden = [...taboosOf(agent)];
  if (!forbidden.length) return;

  const nerve = 0.2 + agent.traits.skepticism * 0.7 - agent.traits.piety * 0.4 + (1 - agent.health) * 0.3;
  if (!sim.rng.chance(0.0014 * Math.max(0.05, nerve))) return;

  const practice = sim.rng.pick(forbidden);
  recordAction(sim.beliefContext(), agent, practice, true);
  agent.says = { text: `I ${PRACTICES[practice].label}. Nothing happened.`, until: sim.tick + 200 };
  sim.note(
    'belief',
    `${agent.name} ${PRACTICES[practice].phrase} in plain sight, which is forbidden. Everyone waits to see what follows.`,
  );
  sim.recordStory('transgression', {
    actor: agent.id,
    actorName: agent.name,
    detail: PRACTICES[practice].phrase,
  });
}
