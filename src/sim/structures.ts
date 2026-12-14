import { clamp01, dist, nextId } from './rng';
import { days, perDay } from './time';

import { EVENTS, type Agent, type EventKind, type Structure, type Vec } from './types';
import type { Simulation } from './sim';

/**
 * Sacred geography.
 *
 * Everything here is derived from what people already believe rather than
 * configured: a shared rite grows a cairn, a shared prohibition puts a marker
 * where the feared thing struck, and a place where somebody died becomes ground
 * that three generations will walk around without ever being told why.
 */

/** Outcomes that scar a place rather than merely worrying people about it. */
const SCARRING: EventKind[] = ['death', 'lightning', 'quake', 'illness', 'fire'];

const MAX_STRUCTURES = 14;
/** Closed ground is powerful and permanent, so there must not be much of it. */
const MAX_FORBIDDEN = 3;
/** Size lost per day by a place nobody has tended. */
const DECAY_PER_DAY = 0.18;
/** How often updateStructures runs, in days. Decay is charged per call. */
const UPKEEP_DAYS = 0.6;

/** The places belief builds, as opposed to the ones the village builds. */
const TENDABLE: Structure['kind'][] = ['cairn', 'ward', 'decoy'];
const belongsToBelief = (s: Structure) =>
  s.kind === 'cairn' || s.kind === 'ward' || s.kind === 'decoy' || s.kind === 'forbidden';

/**
 * Ground can only be closed off if doing so does not strand anybody. A taboo
 * that cuts the village off from its own drinking water is not a taboo, it is a
 * mass grave - and in practice such a rule would simply be broken instead.
 */
function canCloseGround(sim: Simulation, where: Vec): boolean {
  if (sim.structures.filter((s) => s.kind === 'forbidden').length >= MAX_FORBIDDEN) return false;
  if (sim.structures.some((s) => s.kind === 'forbidden' && dist(s.pos, where) < 14)) return false;

  // The test that matters is not "is this near water" but "would enough water
  // still be reachable afterwards". A prohibition that seals off the shoreline
  // would be broken within a day anyway, so it never takes hold in the first place.
  const shores = sim.world.shores;
  if (!shores.length) return true;
  const zones = [
    ...sim.structures.filter((s) => s.kind === 'forbidden').map((s) => ({ pos: s.pos, r: siteRadius(s) })),
    { pos: where, r: 2 + 1.4 * 1.4 },
  ];
  const free = shores.filter((sh) => !zones.some((z) => dist(sh, z.pos) < z.r)).length;
  return free / shores.length > 0.7;
}

export function siteRadius(structure: Structure): number {
  return structure.kind === 'forbidden' ? 1.8 + structure.size * 1.0 : 1.6;
}

/** Runs on a slow cycle alongside the faith update. */
export function updateStructures(sim: Simulation): void {
  decay(sim);
  if (sim.structures.filter((s) => s.lineage).length >= MAX_STRUCTURES) return;

  // Group the population's convictions by idea, so siting is driven by what is
  // actually widely held rather than by any one person's notions.
  const census = sim.beliefCensus().filter((row) => row.holders >= 3 && row.confidence > 0.4);

  for (const row of census) {
    if (sim.structures.some((s) => s.lineage === row.lineage)) continue;
    const belief = row.example;

    if (belief.mode === 'avoid') {
      const where = sim.lastStrike[belief.outcome];
      if (!where) continue;
      let kind: Structure['kind'] = SCARRING.includes(belief.outcome) ? 'forbidden' : 'ward';
      if (kind === 'forbidden' && !canCloseGround(sim, where)) kind = 'ward';
      raise(sim, kind, where, row.lineage, belief.outcome);
      return; // one per cycle, so places arrive one at a time
    }
  }

  maybeDecoy(sim, census);
}

/**
 * A decoy: somewhere else for it to land.
 *
 * Built when a congregation is frightened of the same outcome from more than one
 * direction. It does nothing at all - until the feared thing happens to strike
 * near it, at which point it becomes the most convincing object in the world.
 */
function maybeDecoy(sim: Simulation, census: ReturnType<Simulation['beliefCensus']>): void {
  const byOutcome = new Map<EventKind, number>();
  for (const row of census) {
    if (row.example.mode !== 'avoid') continue;
    byOutcome.set(row.example.outcome, (byOutcome.get(row.example.outcome) ?? 0) + 1);
  }

  for (const [outcome, count] of byOutcome) {
    if (count < 2) continue;
    if (sim.structures.some((s) => s.kind === 'decoy' && s.outcome === outcome)) continue;

    const home = sim.structures.find((s) => s.kind === 'cairn')?.pos ?? centreOfPopulation(sim);
    const away = farFrom(sim, home);
    if (!away) continue;
    const example = census.find((r) => r.example.outcome === outcome && r.example.mode === 'avoid')!;
    raise(sim, 'decoy', away, example.lineage, outcome);
    return;
  }
}

function raise(
  sim: Simulation,
  kind: Structure['kind'],
  pos: Vec,
  lineage: string,
  outcome: EventKind,
): Structure {
  const holders = sim.living.filter((a) => a.beliefs.some((b) => b.lineage === lineage));
  const religionId =
    holders.map((h) => h.religionId).find((id): id is string => Boolean(id)) ?? null;

  const structure: Structure = {
    id: nextId('st'),
    kind,
    pos: { ...pos },
    size: kind === 'forbidden' ? 1.4 : 0.6,
    religionId,
    lineage,
    outcome,
    builtTick: sim.tick,
    lastTended: sim.tick,
    name: placeName(sim, kind, outcome),
    stock: 0,
    origin: {
      tick: sim.tick,
      account: '',
      founders: holders.slice(0, 4).map((h) => h.name),
    },
  };
  sim.structures.push(structure);
  const account = describeRaising(sim, structure, holders.length);
  if (structure.origin) structure.origin.account = account;
  sim.note('faith', account);
  sim.recordStory('structure', { detail: account, title: arcTitle(sim, structure) });
  sim.llm?.nameStructure(structure, sim.structureMeaning(structure));
  return structure;
}

/** A short name for the episode of this place being made. */
function arcTitle(sim: Simulation, structure: Structure): string {
  const where = describePlace(sim, structure.pos);
  switch (structure.kind) {
    case 'forbidden':
      return `The closed ground at ${where}`;
    case 'ward':
      return `The marker at ${where}`;
    case 'decoy':
      return `The figure at ${where}`;
    default:
      return `The cairn at ${where}`;
  }
}

/**
 * Places are named for what happened at them, which is how places actually get
 * named. Claude will overwrite this with something better when it is switched
 * on; without it the map still reads like somewhere people have lived.
 */
const PLACE_WORDS: Record<string, string[]> = {
  lightning: ['the Burnt Ground', 'the Struck Acre', 'the White Scar'],
  death: ['the Quiet Acre', 'the Last Place', 'the Still Ground'],
  quake: ['the Shaken Ground', 'the Broken Acre'],
  illness: ['the Sick Ground', 'the Grey Acre'],
  fire: ['the Black Acre', 'the Burnt Ground'],
  blight: ['the Sour Field', 'the Rotted Acre'],
  hail: ['the Stone-Struck Field', 'the Bruised Acre'],
  frost: ['the Cold Stones', 'the Hard Ground'],
  drought: ['the Dry Acre', 'the Thirsty Ground'],
  storm: ['the Loud Ground', 'the Wind Acre'],
};

function placeName(sim: Simulation, kind: Structure['kind'], outcome: EventKind): string {
  if (kind === 'cairn') return sim.rng.pick(['the Cairn', 'the Stones', 'the High Place']);
  if (kind === 'decoy') return sim.rng.pick(['the Figure', 'the Standing Man', 'the Other One']);
  const words = PLACE_WORDS[outcome];
  if (words) return sim.rng.pick(words);
  return kind === 'forbidden' ? 'the Closed Ground' : 'the Marker';
}

function describeRaising(sim: Simulation, structure: Structure, holders: number): string {
  const where = structure.pos;
  const what = structure.outcome ? EVENTS[structure.outcome].label.toLowerCase() : 'it';
  switch (structure.kind) {
    case 'forbidden':
      return `Nobody will walk there any more. ${holders} of them have marked out the ground where the ${what} came.`;
    case 'ward':
      return `${holders} of them set up a marker where the ${what} struck, and stand near it when they are afraid.`;
    case 'decoy':
      return `${holders} of them build a figure out at ${describePlace(sim, where)} — somewhere else for the ${what} to go.`;
    default:
      return `A cairn is raised at ${describePlace(sim, where)}.`;
  }
}

function describePlace(sim: Simulation, pos: Vec): string {
  const ns = pos.y < sim.world.height * 0.34 ? 'north' : pos.y > sim.world.height * 0.66 ? 'south' : '';
  const ew = pos.x < sim.world.width * 0.34 ? 'west' : pos.x > sim.world.width * 0.66 ? 'east' : '';
  return [ns, ew].filter(Boolean).join('-') || 'the middle ground';
}

/** Untended places fall down. Abandoned faiths leave ruins. */
function decay(sim: Simulation): void {
  for (const structure of sim.structures) {
    if (!structure.lineage && structure.kind !== 'cairn') continue;
    const stale = sim.tick - structure.lastTended;
    if (stale > days(4.5)) structure.size -= DECAY_PER_DAY * UPKEEP_DAYS;
    // Forbidden ground does not need anyone to maintain it. Nobody goes there;
    // that is the whole point, and it is exactly why it never wears away.
    if (structure.kind === 'forbidden') structure.size = Math.max(structure.size, 1.2);
  }
  const gone = sim.structures.filter((s) => s.size <= 0.15 && belongsToBelief(s));
  for (const s of gone) {
    sim.note('faith', `${s.name ?? 'The marker'} at ${describePlace(sim, s.pos)} has fallen down. Nobody rebuilds it.`);
  }
  sim.structures = sim.structures.filter((s) => s.size > 0.15 || !belongsToBelief(s));
}

/** What standing near these places does to a person, applied each tick. */
export function structureEffects(sim: Simulation, agent: Agent): void {
  for (const structure of sim.structures) {
    if (structure.kind === 'house' || structure.kind === 'field' || structure.kind === 'fire') {
      continue;
    }
    const d = dist(agent.pos, structure.pos);

    if (structure.kind === 'forbidden') {
      if (d < siteRadius(structure)) {
        // They are somewhere they believe they should not be.
        agent.needs.safety = clamp01(agent.needs.safety - perDay(4));
        agent.mood = Math.max(-1, agent.mood - perDay(0.8));
      }
      continue;
    }

    if (d > 4) continue;
    const holds = structure.lineage
      ? agent.beliefs.some((b) => b.lineage === structure.lineage && b.confidence > 0.3)
      : false;
    if (!holds) continue;
    // A ward or a decoy does nothing to the weather. It does a great deal to
    // the people standing next to it.
    agent.needs.safety = clamp01(agent.needs.safety + perDay(0.8) * structure.size);
  }
}

/**
 * The payoff. If the feared thing actually lands near the decoy built to attract
 * it, the belief is confirmed for everyone who holds it, hard.
 */
export function decoyStruck(sim: Simulation, kind: EventKind, pos: Vec): void {
  for (const structure of sim.structures) {
    if (structure.kind !== 'decoy' || structure.outcome !== kind) continue;
    if (dist(structure.pos, pos) > 6) continue;

    let moved = 0;
    for (const agent of sim.living) {
      // The rule the figure was raised for: same idea, and about this outcome.
      const belief =
        agent.beliefs.find((b) => b.lineage === structure.lineage && b.outcome === kind) ??
        agent.beliefs.find((b) => b.lineage === structure.lineage);
      if (!belief) continue;
      belief.confidence = clamp01(belief.confidence + 0.35 * (1 - belief.confidence));
      belief.hits += 1;
      agent.devotion = clamp01(agent.devotion + 0.15);
      agent.mood = Math.min(1, agent.mood + 0.3);
      moved += 1;
    }
    structure.size = Math.min(4, structure.size + 1);
    if (moved) {
      const account = `The ${EVENTS[kind].label.toLowerCase()} went to ${structure.name ?? 'the figure'} instead of to them. ${moved} of them will never doubt it again.`;
      sim.note('faith', account);
      sim.recordStory('decoy_struck', { lineage: structure.lineage ?? undefined, detail: account });
    }
  }
}

/** The nearest thing this person would tend, if they are minded to tend anything. */
/**
 * The nearest site of theirs worth tending, remembered for a few ticks. Every
 * Vesk asks every turn, it scans every structure, and the answer moves only as
 * they walk or as something is raised.
 */
const SITE = new WeakMap<Agent, { tick: number; count: number; site: Structure | null }>();
const SITE_REUSE = 8;

export function buildSite(sim: Simulation, agent: Agent): Structure | null {
  const cached = SITE.get(agent);
  if (
    cached &&
    cached.count === sim.structures.length &&
    sim.tick >= cached.tick &&
    sim.tick - cached.tick < SITE_REUSE &&
    (!cached.site || sim.structures.includes(cached.site))
  ) {
    return cached.site;
  }
  const site = findBuildSite(sim, agent);
  SITE.set(agent, { tick: sim.tick, count: sim.structures.length, site });
  return site;
}

function findBuildSite(sim: Simulation, agent: Agent): Structure | null {
  let best: Structure | null = null;
  let bestD = Infinity;
  for (const structure of sim.structures) {
    if (!TENDABLE.includes(structure.kind)) continue;
    if (structure.size >= 4) continue;
    const theirs =
      structure.religionId === agent.religionId ||
      (structure.lineage
        ? agent.beliefs.some((b) => b.lineage === structure.lineage && b.confidence > 0.3)
        : false);
    if (!theirs) continue;
    const d = dist(structure.pos, agent.pos);
    if (d < bestD) {
      bestD = d;
      best = structure;
    }
  }
  return best;
}

export function tend(sim: Simulation, structure: Structure): void {
  structure.size = Math.min(4, structure.size + 0.05);
  structure.lastTended = sim.tick;
}

/**
 * Ground people walk around rather than across - while they can afford to.
 * Someone dying of thirst crosses it, which is the only reason a taboo about a
 * place ever gets tested at all.
 */
export function isForbidden(sim: Simulation, pos: Vec, agent?: Agent): boolean {
  const closed = closedGround(sim);
  if (!closed.length) return false;
  if (agent && desperate(agent)) return false;
  for (const structure of closed) {
    if (dist(pos, structure.pos) < siteRadius(structure)) return true;
  }
  return false;
}

/** The closed ground, gathered once a tick: asked for every step every Vesk takes. */
const CLOSED = new WeakMap<Simulation, { tick: number; count: number; list: Structure[] }>();
export function closedGround(sim: Simulation): Structure[] {
  const cached = CLOSED.get(sim);
  if (cached && cached.tick === sim.tick && cached.count === sim.structures.length) return cached.list;
  const list = sim.structures.filter((s) => s.kind === 'forbidden');
  CLOSED.set(sim, { tick: sim.tick, count: sim.structures.length, list });
  return list;
}

/**
 * If they are standing on ground they believe is closed, where is the nearest
 * step off it? People do not merely avoid entering such a place; when they find
 * themselves inside one they leave.
 */
export function forbiddenEscape(sim: Simulation, agent: Agent): Vec | null {
  const closed = closedGround(sim);
  if (!closed.length || desperate(agent)) return null;
  for (const structure of closed) {
    const r = siteRadius(structure);
    const d = dist(agent.pos, structure.pos);
    if (d >= r) continue;

    // Straight out the way they came, or any direction if they are dead centre.
    const angle = d > 0.01
      ? Math.atan2(agent.pos.y - structure.pos.y, agent.pos.x - structure.pos.x)
      : sim.rng.next() * Math.PI * 2;
    for (let attempt = 0; attempt < 8; attempt++) {
      const a = angle + (attempt % 2 === 0 ? 1 : -1) * Math.floor(attempt / 2) * 0.7;
      const p = {
        x: structure.pos.x + Math.cos(a) * (r + 1.6),
        y: structure.pos.y + Math.sin(a) * (r + 1.6),
      };
      if (sim.world.inBounds(p) && !sim.world.isWater(p) && !isForbidden(sim, p)) return p;
    }
  }
  return null;
}

export function desperate(agent: Agent): boolean {
  return agent.needs.water < 0.25 || agent.needs.food < 0.25 || agent.health < 0.5;
}

function centreOfPopulation(sim: Simulation): Vec {
  const living = sim.living;
  if (!living.length) return { x: sim.world.width / 2, y: sim.world.height / 2 };
  return living.reduce(
    (acc, a) => ({ x: acc.x + a.pos.x / living.length, y: acc.y + a.pos.y / living.length }),
    { x: 0, y: 0 },
  );
}

/** Somewhere well away from where people live, but still on land. */
function farFrom(sim: Simulation, home: Vec): Vec | null {
  for (let attempt = 0; attempt < 60; attempt++) {
    const angle = sim.rng.next() * Math.PI * 2;
    const r = sim.rng.range(18, 30);
    const p = { x: home.x + Math.cos(angle) * r, y: home.y + Math.sin(angle) * r };
    if (!sim.world.inBounds(p) || sim.world.isWater(p)) continue;
    if (sim.structures.some((s) => dist(s.pos, p) < 5)) continue;
    return p;
  }
  return null;
}

export function structureLabel(structure: Structure): string {
  if (structure.name) return structure.name;
  switch (structure.kind) {
    case 'cairn':
      return 'the cairn';
    case 'ward':
      return 'the marker';
    case 'decoy':
      return 'the figure';
    case 'house':
      return 'a house';
    case 'field':
      return 'a field';
    case 'fire':
      return 'the fire';
    default:
      return 'the closed ground';
  }
}

export function structureDescription(structure: Structure): string {
  const outcome = structure.outcome ? EVENTS[structure.outcome].label.toLowerCase() : 'it';
  switch (structure.kind) {
    case 'house':
      return 'Somebody sleeps here.';
    case 'field':
      return structure.stock >= 1 ? 'Ripe, and ready to take in.' : 'Sown, and coming on.';
    case 'fire':
      return structure.stock > 0 ? 'Lit. People gather round it after dark.' : 'Gone out.';
    case 'cairn':
      return 'Where they gather.';
    case 'ward':
      return `Set up where the ${outcome} struck. They stand near it when frightened.`;
    case 'decoy':
      return `Built to draw the ${outcome} away from where they live.`;
    default:
      return `Where the ${outcome} came. Nobody goes there.`;
  }
}
