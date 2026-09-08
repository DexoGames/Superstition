import { clamp, clamp01, dist, nextId, type Rng } from './rng';
import { personName } from './names';
import { ACTIVITIES, IDLE_ACTIVITIES } from './activities';
import { converse, dreadOf, recordAction, type Dread } from './beliefs';
import { activitiesIn } from './terms';
import { buildSite, forbiddenEscape, isForbidden, tend } from './structures';
import {
  CARRY_MAX,
  FIRE_WOOD,
  HOUSE_WOOD,
  fields,
  findTimber,
  fires,
  isFinished,
  nearest,
  shelterFor,
  warmthAt,
} from './economy';
import { facetsFor, isNight, regionAt, timeOfDay } from './context';
import {
  BRACK_BREAKING,
  BRACK_LOW,
  DRAIN,
  SPENT,
  VIGOUR_COST,
  VIGOUR_RECOVERY,
} from './species';
import type { ActionKind, ActivityId, Agent, Vec } from './types';
import type { Simulation } from './sim';
import type { World } from './world';

const SPEED = 0.085;
const GESTURE_CHANCE = 0.05;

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
    age: parents ? 0 : rng.int(3000),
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
    facing: rng.next() * Math.PI * 2,
    log: [],
    beliefs: [],
    expectations: [],
    deityIds: [],
    religionId: null,
    devotion: 0,
    habits,
    experience: { activities: {}, facets: {}, regions: [], pairs: {} },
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
  };
}

export function updateAgent(sim: Simulation, agent: Agent): void {
  agent.age += 1;

  const tile = sim.world.atPos(agent.pos);
  const temp = sim.weather.temp;
  const shelter = warmthAt(sim, agent);

  agent.needs.food = clamp01(agent.needs.food - DRAIN.food);
  agent.needs.water = clamp01(agent.needs.water - DRAIN.water);
  agent.needs.social = clamp01(agent.needs.social - DRAIN.social);
  agent.needs.brack = clamp01(agent.needs.brack - DRAIN.brack);
  // Strength goes on labour and comes back only with sleep.
  agent.needs.vigour = clamp01(
    agent.needs.vigour -
      DRAIN.vigour -
      (VIGOUR_COST[agent.action] ?? 0) +
      (agent.action === 'rest' ? VIGOUR_RECOVERY : 0),
  );
  agent.needs.safety = clamp01(agent.needs.safety + 0.0018);
  agent.needs.warmth = clamp01(
    agent.needs.warmth +
      (temp < 0 ? temp * 0.0035 : 0.003) +
      shelter * 0.006 -
      (isNight(sim.tick) ? 0.0022 : 0) -
      Math.max(0, temp - 0.65) * 0.003,
  );
  agent.mood = clamp(agent.mood * 0.998, -1, 1);

  const starving = agent.needs.food < 0.04 || agent.needs.water < 0.04;
  const freezing = agent.needs.warmth < 0.04;
  const wasting = agent.needs.brack < 0.02;
  agent.health = clamp01(
    agent.health + (starving || freezing || wasting ? -0.0026 : 0.0018),
  );

  // Short of salts, a Vesk starts to come apart: first the shaking, then they
  // simply walk away. The others watch it happen and draw their own conclusions.
  if (agent.needs.brack < BRACK_BREAKING && !agent.strayingSince) {
    agent.strayingSince = sim.tick;
    agent.feel = { kind: 'fear', until: sim.tick + 300 };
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
 * Utility choice with commitment, over needs and work together.
 *
 * The commitment matters more than the utility: a villager who re-plans every
 * tick walks halfway to the river, halfway to the woods, and dies of thirst
 * standing next to the water.
 */
function chooseAction(sim: Simulation, agent: Agent): void {
  const n = agent.needs;
  const religion = agent.religionId ? sim.religions.get(agent.religionId) : undefined;
  const taboo = dreadOf(agent);
  const night = isNight(sim.tick);

  // Somebody who has lost the thread is not choosing anything any more.
  if (agent.strayingSince) {
    if (agent.action !== 'stray') setAction(sim, agent, 'stray', 400);
    return;
  }

  // Whichever need is closest to killing them wins, rather than whichever comes
  // first in a list. A fixed priority order sends a Vesk across the island for
  // salts while dying of thirst.
  const pressing: { kind: ActionKind; urgency: number }[] = [
    { kind: 'drink', urgency: (0.26 - n.water) / 0.26 },
    { kind: 'forage', urgency: (0.26 - n.food) / 0.26 },
    { kind: 'rest', urgency: (0.3 - n.warmth) / 0.3 },
    { kind: 'seek_brack', urgency: (0.34 - n.brack) / 0.34 },
  ];
  let worst = pressing[0];
  for (const option of pressing) if (option.urgency > worst.urgency) worst = option;
  if (worst.urgency > 0) {
    if (agent.action !== worst.kind) setAction(sim, agent, worst.kind, 500);
    return;
  }

  // Standing somewhere they believe nobody should stand outranks everything else.
  const escape = forbiddenEscape(sim, agent);
  if (escape) {
    agent.action = 'flee';
    agent.target = escape;
    agent.commitUntil = sim.tick + 150;
    return;
  }

  if (agent.news && agent.action !== 'proselytise') {
    setAction(sim, agent, 'proselytise', 400);
    return;
  }

  if (religion?.riteState === 'gathering' && agent.action !== 'pilgrimage') {
    setAction(sim, agent, 'pilgrimage', 400);
    return;
  }

  if (sim.tick < agent.commitUntil) return;

  // A taboo about the night empties the village after dark all by itself. But
  // hunger gets you out of bed: the pull of sleep fades as the belly empties.
  const rested = clamp01((Math.min(n.food, n.water) - 0.3) / 0.3);
  const nightPull = night ? (taboo.facets.has('at_night') ? 3.2 : 1.6) * rested : 0;
  const canDo = (id: ActivityId) => !taboo.activities.has(id);

  /**
   * How much attention is left over for work. Nobody chops wood while hungry, so
   * every work score is scaled by this - it collapses to zero as soon as any
   * bodily need starts to press, which keeps the village fed before it builds.
   */
  // Work needs a body that is fed, warm and rested. Vigour is the new gate: a
  // hungry village is also a village that cannot build.
  const spare =
    clamp01((Math.min(n.food, n.water, n.warmth) - 0.35) / 0.3) *
    (n.vigour < SPENT ? 0 : clamp01((n.vigour - SPENT) / 0.25));

  const ripe = fields(sim).filter((f) => f.stock >= 1);
  const unfinished = sim.structures.filter((s) => s.kind === 'house' && !isFinished(s));
  const coldFire = fires(sim).some((f) => f.stock < FIRE_WOOD * 0.5);

  /**
   * A rough shape to the day, which only shows through when nothing is urgent.
   * Mornings are for work, the middle of the day is for the fields and each
   * other, evenings are for the fire, and the night is for sleeping. It is a
   * gentle thumb on the scale rather than a timetable - a hungry Vesk still
   * eats at midnight.
   */
  const hour = timeOfDay(sim.tick);
  const during = (from: number, to: number, weight: number) =>
    hour >= from && hour < to ? weight : 0;
  const morning = during(0.24, 0.45, 0.35);
  const midday = during(0.45, 0.68, 0.3);
  const evening = during(0.68, 0.85, 0.4);

  const options: { kind: ActionKind; score: number }[] = [
    { kind: 'drink', score: (1 - n.water) ** 3 * 2.4 },
    // Eating outranks devotion. A granary full of grain is no use to a village
    // that would rather be at the cairn.
    { kind: 'forage', score: (1 - n.food) ** 2 * (sim.store.grain > 0.5 ? 3.4 : 2.2) },
    { kind: 'rest', score: (1 - n.warmth) ** 2 * 2.2 + (1 - agent.health) * 0.5 + nightPull },
    { kind: 'socialise', score: (1 - n.social) * 0.7 + evening * 0.5 },
    { kind: 'flee', score: (1 - n.safety) ** 3 * 1.2 },
    { kind: 'idle', score: 0.18 + evening * 0.3 },
    { kind: 'seek_brack', score: (1 - n.brack) ** 2 * 1.9 },

    // Work, and only in daylight.
    { kind: 'harvest', score: spare * (!night && ripe.length && canDo('harvest') ? 1.1 : 0) },
    {
      // Wood is what keeps the fires in and the houses going up, so scarcity of
      // it has to actually pull people into the woods.
      kind: 'chop',
      score:
        spare *
        (morning > 0 ? 1.25 : 1) *
        (!night && agent.wood < CARRY_MAX && canDo('chop')
          ? sim.store.wood < 6
            ? 1.0
            : sim.store.wood < 22
              ? 0.7
              : 0
          : 0),
    },
    { kind: 'haul', score: spare * (agent.wood >= CARRY_MAX ? 1.0 : 0) },
    {
      // Raising a roof matters more when people are sleeping without one.
      kind: 'build',
      score:
        spare *
        (!night && unfinished.length && canDo('build')
          ? agent.homeId
            ? 0.8
            : 1.15
          : 0),
    },
    { kind: 'tend', score: spare * (1 + midday) * (!night && fields(sim).length && canDo('tend') ? 0.45 : 0) },
    {
      kind: 'firewood',
      // Keeping the fire in survives a bit of hunger: a village without a fire
      // in winter has a worse problem than an empty stomach.
      // Somebody freezing next to a dead fire goes and puts wood on it. Without
      // this they huddle beside the ashes until they die.
      score:
        coldFire && sim.store.wood > 0.2 && canDo('firewood')
          ? 0.5 + (1 - n.warmth) * 1.9 + (night ? 0.3 : 0)
          : 0,
    },

    {
      kind: 'pilgrimage',
      // Capped deliberately below hunger and cold: piety does not beat dinner.
      score: spare * (agent.devotion > 0.5 && buildSite(sim, agent) ? 0.25 + agent.devotion * 0.2 : 0),
    },
  ];

  let best = options[0];
  for (const o of options) if (o.score > best.score) best = o;
  setAction(sim, agent, best.kind, best.kind === 'idle' ? 60 : 300);
}

/**
 * Would they go there?
 *
 * Dread of a place is weighed against how badly they need what is there. A
 * mild worry loses to hunger; a deep conviction does not, and somebody who
 * believes hard enough will starve rather than cross the ground. Nothing here
 * decides which of those happens - the numbers do.
 */
function acceptable(sim: Simulation, agent: Agent, where: Vec | null, need: number): boolean {
  if (!where) return false;
  const dread = dreadOf(agent).regions.get(regionAt(sim, where)) ?? 0;
  if (dread <= 0) return true;
  return dread * (0.5 + agent.traits.piety) < need;
}

/** The nearest acceptable option, or the least frightening one if none is. */
function goodTarget(
  sim: Simulation,
  agent: Agent,
  options: (Vec | null)[],
  need: number,
): Vec | null {
  for (const option of options) if (acceptable(sim, agent, option, need)) return option;
  return options.find(Boolean) ?? null;
}

function pickTarget(sim: Simulation, agent: Agent, kind: ActionKind): Vec | null {
  const religion = agent.religionId ? sim.religions.get(agent.religionId) : undefined;
  switch (kind) {
    case 'seek_brack':
      return goodTarget(sim, agent, nearestSeeps(sim, agent), 1 - agent.needs.brack);
    case 'stray':
      // Away. Anywhere away.
      return sim.world.randomLand(sim.rng);
    case 'drink':
      // They will walk past the near shore to a further one they do not dread.
      return goodTarget(
        sim,
        agent,
        [sim.world.nearestShore(agent.pos), ...sim.world.someShores(sim.rng, 4)],
        1 - agent.needs.water,
      );
    case 'forage':
      if (sim.store.grain > 0.5) return { ...sim.village };
      return goodTarget(
        sim,
        agent,
        [sim.world.findFood(agent.pos, 14), sim.world.findFood(agent.pos, 26)],
        1 - agent.needs.food,
      );
    case 'rest': {
      // Their own roof if it is still standing, otherwise whatever is warm.
      const home = agent.homeId ? sim.structures.find((s) => s.id === agent.homeId) : null;
      if (home && home.stock > HOUSE_WOOD * 0.4) return { ...home.pos };
      return shelterFor(sim, agent) ?? shelterNear(sim, agent.pos);
    }
    case 'chop':
      return goodTarget(sim, agent, [findTimber(sim, agent.pos)], 0.5) ?? sim.world.randomLand(sim.rng);
    case 'haul':
      return { ...sim.village };
    case 'firewood':
      return nearest(fires(sim), agent.pos)?.pos ?? { ...sim.village };
    case 'build': {
      const site = sim.structures.find((s) => s.kind === 'house' && !isFinished(s));
      return site ? { ...site.pos } : { ...sim.village };
    }
    case 'harvest':
      return nearest(fields(sim).filter((f) => f.stock >= 1), agent.pos)?.pos ?? { ...sim.village };
    case 'tend':
      return nearest(fields(sim), agent.pos)?.pos ?? { ...sim.village };
    case 'pilgrimage': {
      const site = buildSite(sim, agent);
      return site ? { ...site.pos } : religion ? { ...religion.holySite } : { ...agent.home };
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
      return wanderTarget(sim, agent);
  }
}

/** Somewhere to drift to that is not somewhere they are frightened of. */
/** The seeps, nearest first, so somebody avoiding one can try the next. */
function nearestSeeps(sim: Simulation, agent: Agent): Vec[] {
  return [...sim.world.seeps].sort((a, b) => dist(a, agent.pos) - dist(b, agent.pos));
}

function wanderTarget(sim: Simulation, agent: Agent): Vec {
  const taboo = dreadOf(agent);
  for (let attempt = 0; attempt < 12; attempt++) {
    const p = sim.world.randomLand(sim.rng);
    if ((taboo.regions.get(regionAt(sim, p)) ?? 0) > 0.35) continue;
    return p;
  }
  return { ...sim.village };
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
    : agent.wood > 0 ? 0.85
    : 1;
  const step = SPEED * haste;
  agent.facing = Math.atan2(dy, dx);

  const ux = dx / d;
  const uy = dy / d;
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
    agent.pos.x = next.x;
    agent.pos.y = next.y;
    return;
  }

  agent.target = sim.world.randomLand(sim.rng);
}

function release(agent: Agent): void {
  agent.action = 'idle';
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
      // Some of what happens at the water is drinking and some of it is washing,
      // and the difference matters only because a belief might attach to one.
      if (sim.rng.chance(0.06)) perform(sim, agent, sim.rng.chance(0.3) ? 'wash' : 'drink', true);
      if (agent.needs.water > 0.97) release(agent);
      return;
    }

    case 'forage': {
      if (!arrived) return;
      // Eat from the village store first - that is what the fields are for.
      // Wild food is the fallback, and a sign the farming has failed.
      if (sim.store.grain > 0.05) {
        // Eating out of the granary, which is quick, unlike grubbing about.
        sim.store.grain -= 0.03;
        agent.needs.food = clamp01(agent.needs.food + 0.09);
        if (sim.rng.chance(0.06)) perform(sim, agent, 'eat', true);
        if (agent.needs.food > 0.97) release(agent);
        return;
      }
      const here = sim.world.atPos(agent.pos) ?? tile;
      const taken = here ? Math.min(here.food, 0.03) : 0;
      if (taken <= 0.001) {
        const next = sim.world.findFood(agent.pos, 16);
        if (next && dist(next, agent.pos) > 0.5) agent.target = next;
        else release(agent);
        return;
      }
      if (here) here.food -= taken;
      agent.needs.food = clamp01(agent.needs.food + taken * 3.2);
      if (sim.rng.chance(0.05)) perform(sim, agent, 'forage', true);
      if (agent.needs.food > 0.97) release(agent);
      return;
    }

    case 'rest': {
      if (!arrived) return;
      agent.needs.warmth = clamp01(agent.needs.warmth + 0.012 + warmthAt(sim, agent) * 0.01);
      agent.health = clamp01(agent.health + 0.0015);
      if (sim.rng.chance(0.03)) perform(sim, agent, 'rest', true);
      if (agent.needs.warmth > 0.95 && agent.health > 0.9 && !isNight(sim.tick)) release(agent);
      return;
    }

    case 'chop': {
      if (!arrived) return;
      const here = sim.world.atPos(agent.pos);
      if (!here || here.terrain !== 'forest' || here.timber < 0.1) {
        const next = findTimber(sim, agent.pos);
        if (next && dist(next, agent.pos) > 0.5) agent.target = next;
        else release(agent);
        return;
      }
      here.timber = Math.max(0, here.timber - 0.02);
      agent.wood += 0.05;
      if (sim.rng.chance(0.05)) perform(sim, agent, 'chop', true);
      if (agent.wood >= CARRY_MAX) release(agent);
      return;
    }

    case 'haul': {
      if (!arrived) return;
      sim.store.wood += agent.wood;
      agent.wood = 0;
      perform(sim, agent, 'haul', true);
      release(agent);
      return;
    }

    case 'build': {
      if (!arrived) return;
      const site = sim.structures.find((s) => s.kind === 'house' && !isFinished(s));
      if (!site) {
        release(agent);
        return;
      }
      if (dist(site.pos, agent.pos) > 2) {
        agent.target = { ...site.pos };
        return;
      }
      const spend = Math.min(0.13, sim.store.wood);
      sim.store.wood -= spend;
      site.stock += spend;
      site.size = Math.min(1, site.stock / HOUSE_WOOD);
      if (sim.rng.chance(0.04)) perform(sim, agent, 'build', true);
      if (isFinished(site)) {
        sim.note('life', `The house at ${sim.placeName(site.pos)} is finished.`);
        release(agent);
      }
      return;
    }

    case 'tend': {
      if (!arrived) return;
      const field = nearest(fields(sim), agent.pos);
      if (!field) {
        release(agent);
        return;
      }
      if (dist(field.pos, agent.pos) > 2) {
        agent.target = { ...field.pos };
        return;
      }
      const bare = field.stock < 0.06;
      field.stock = clamp01(field.stock + 0.004);
      field.lastTended = sim.tick;
      // Putting seed in bare ground is a different job from weeding a standing
      // crop, and the village remembers them differently.
      if (sim.rng.chance(0.04)) perform(sim, agent, bare ? 'sow' : 'tend', true);
      return;
    }

    case 'harvest': {
      if (!arrived) return;
      const ripe = nearest(fields(sim).filter((f) => f.stock >= 1), agent.pos);
      if (!ripe) {
        release(agent);
        return;
      }
      if (dist(ripe.pos, agent.pos) > 2) {
        agent.target = { ...ripe.pos };
        return;
      }
      sim.store.grain += 2.4;
      sim.harvests += 1;
      ripe.stock = 0;
      perform(sim, agent, 'harvest', true);
      sim.note('life', `The field at ${sim.placeName(ripe.pos)} is taken in.`);
      release(agent);
      return;
    }

    case 'firewood': {
      if (!arrived) return;
      const fire = fires(sim).find((f) => f.stock < FIRE_WOOD);
      if (!fire || sim.store.wood <= 0) {
        release(agent);
        return;
      }
      if (dist(fire.pos, agent.pos) > 2) {
        agent.target = { ...fire.pos };
        return;
      }
      const spend = Math.min(0.05, sim.store.wood);
      sim.store.wood -= spend;
      fire.stock += spend;
      if (sim.rng.chance(0.05)) perform(sim, agent, 'firewood', true);
      if (fire.stock >= FIRE_WOOD) release(agent);
      return;
    }

    case 'seek_brack': {
      if (!arrived) return;
      const seep = nearestSeeps(sim, agent)[0];
      if (!seep) {
        release(agent);
        return;
      }
      if (dist(seep, agent.pos) > 1.6) {
        agent.target = { ...seep };
        return;
      }
      agent.needs.brack = clamp01(agent.needs.brack + 0.05);
      if (sim.rng.chance(0.05)) perform(sim, agent, 'lick', true);
      if (agent.needs.brack > 0.95) release(agent);
      return;
    }

    case 'stray': {
      if (arrived) agent.target = sim.world.randomLand(sim.rng);
      return;
    }

    case 'pilgrimage': {
      if (!arrived) return;
      const site = buildSite(sim, agent);
      if (site && dist(site.pos, agent.pos) < 3) {
        tend(sim, site);
        if (sim.rng.chance(0.04)) perform(sim, agent, 'kneel', true);
      }
      return;
    }

    case 'socialise': {
      if (!arrived) return;
      if (sim.rng.chance(0.06)) perform(sim, agent, 'talk', true);
      agent.target = pickTarget(sim, agent, 'socialise');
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
      news.told.push(target.id);
      const spread = converse(sim.beliefContext(), agent, target, 1.7, news.beliefId);
      sim.tellNews(agent, target, spread);
      return;
    }

    default: {
      if (arrived) agent.target = wanderTarget(sim, agent);
      return;
    }
  }
}

/**
 * Do a thing, in the circumstances it is actually being done in.
 *
 * Every act in the village funnels through here, so nothing can happen without
 * the circumstances being recorded alongside it. That is what lets a belief
 * attach to the night, or to the place, rather than to the act.
 */
export function perform(
  sim: Simulation,
  agent: Agent,
  activity: ActivityId,
  deliberate: boolean,
): void {
  const def = ACTIVITIES[activity];

  const facets = facetsFor(sim, agent);
  const region = regionAt(sim, agent.pos);
  const near = notablesNear(sim, agent);
  const witnesses = def.social ? joinIn(sim, agent, activity) : 0;

  agent.activity = activity;
  recordAction(sim.beliefContext(), agent, activity, facets, region, near, deliberate, witnesses);
  sim.spawnMote(agent, activity);
}

/**
 * People close enough to be part of the occasion. Only the ones who stand out
 * are recorded - an occasion with everybody in it is not about anybody.
 */
function notablesNear(sim: Simulation, agent: Agent): string[] {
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

/** Who joins in. Charisma decides how many; conviction and grudges decide who. */
function joinIn(sim: Simulation, initiator: Agent, activity: ActivityId): number {
  const joiners: Agent[] = [];
  for (const other of sim.agents) {
    if (!other.alive || other.id === initiator.id) continue;
    if (joiners.length >= 6) break;
    if (dist(other.pos, initiator.pos) > 3.5) continue;
    if (dreadOf(other).activities.has(activity)) continue;
    if ((other.grudges[initiator.id] ?? 0) > 0.5) continue;

    const shares = other.beliefs.some(
      (b) => b.confidence > 0.3 && activitiesIn(b.subject).includes(activity),
    );
    const p = clamp01(
      other.traits.conformity * (0.35 + initiator.traits.charisma * 0.8) * (shares ? 1.6 : 0.4),
    );
    if (sim.rng.chance(p)) joiners.push(other);
  }

  if (!joiners.length) return 0;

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
    joiner.needs.social = clamp01(joiner.needs.social + 0.25);
    joiner.devotion = clamp01(joiner.devotion + 0.01);
    sim.spawnMote(joiner, activity);
  }
  initiator.needs.social = clamp01(initiator.needs.social + 0.25);
  sim.spawnGroupAct(initiator, joiners, activity);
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
 * The idle fidgeting superstition is built out of. Devout people lean on the
 * practices their faith already sanctions, which keeps a rite alive between
 * gatherings - and keeps giving the player something to answer.
 */
function gesture(sim: Simulation, agent: Agent): void {
  if (!sim.rng.chance(GESTURE_CHANCE)) return;

  const taboo = dreadOf(agent);
  // Rites worth keeping up: things they believe bring good, and things they
  // believe hold disaster off. The second kind is performed more anxiously.
  const rites = agent.beliefs.filter(
    (b) => (b.mode === 'do' || b.mode === 'prevent') && b.confidence > 0.35,
  );

  if (rites.length && sim.rng.chance(0.25 + agent.devotion * 0.5)) {
    const belief = sim.rng.weighted(
      rites,
      (b) => b.confidence * (b.mode === 'prevent' ? 1.5 : 1),
    )!;
    const wanted = activitiesIn(belief.subject).filter((a) => !taboo.activities.has(a));
    if (wanted.length) {
      // A compound rite is performed a piece at a time; the whole thing counts
      // once every part has been done inside the window of memory.
      perform(sim, agent, sim.rng.pick(wanted), false);
      return;
    }
  }

  const options = agent.habits.filter((h) => !taboo.activities.has(h));
  if (!options.length) return;
  perform(sim, agent, sim.rng.pick(options), false);
}

/**
 * Somebody does the forbidden thing.
 *
 * This is the only way a taboo ever gets tested - otherwise the prohibition is
 * self-sealing, nothing bad ever fails to happen, and the village accumulates
 * rules forever. It is also the sharpest question the player gets asked: someone
 * has just broken the rule in front of everyone. Do you punish them?
 */
function transgress(sim: Simulation, agent: Agent): void {
  const taboo: Dread = dreadOf(agent);
  const forbidden = [...taboo.activities];
  if (!forbidden.length) return;

  const nerve =
    0.2 + agent.traits.skepticism * 0.7 - agent.traits.piety * 0.4 + (1 - agent.health) * 0.3;
  if (!sim.rng.chance(0.0014 * Math.max(0.05, nerve))) return;

  const activity = sim.rng.pick(forbidden);
  perform(sim, agent, activity, true);
  agent.says = { text: `I ${ACTIVITIES[activity].label}. Nothing happened.`, until: sim.tick + 200 };
  sim.note(
    'belief',
    `${agent.name} ${ACTIVITIES[activity].verb} in plain sight, which is forbidden. Everyone waits to see what follows.`,
  );
  sim.recordStory('transgression', {
    actor: agent.id,
    actorName: agent.name,
    detail: ACTIVITIES[activity].verb,
  });
  sim.witnessTransgression(agent, activity);
}
