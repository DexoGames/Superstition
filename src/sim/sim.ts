import { Rng, clamp01, dist, nextId, resetIds } from './rng';
import { days, oncePer, perDay } from './time';
import { REGION_COUNT, regionName as regionNameOf, regionAt, daylight, isNight } from './context';
import { MOON_PHRASE, PART_PHRASE, activitiesIn, termKey } from './terms';
import { updateEconomy, makeStructure, warmthAt } from './economy';
import { World } from './world';
import { initialWeather, rollNaturalEvent, stepWeather } from './weather';
import { FAVOUR_REGEN, MAX_FAVOUR, POWER_BY_ID, type PowerId } from './powers';
import { ACTIVITIES, FACETS } from './activities';
import { makeAgent, perform, updateAgent } from './agent';
import { LlmLayer } from './llm';
import {
  beliefClause,
  beliefText,
  maybeFuse,
  decayBeliefs,
  HUNCH_SWEEP,
  decayHunches,
  makeBelief,
  perceiveEvent,
  resolveExpectations,
  wardOff,
  type BeliefContext,
} from './beliefs';
import { ensureDeity, euhemerise, updateFaiths, updateRites } from './religion';
import { record, sift } from './story';
import { newGame, updateGame, type GameState, type Mode } from './game';
import { coolOff } from './conflict';
import { applyEffects, type Effect } from './effects';
import {
  COOLDOWN,
  REACH,
  WITNESS_REACH,
  drawnIn,
  meet,
  reckoning,
  type EncounterCtx,
} from './interaction';
import { readMeeting } from './reading';
import { chronicleLine, hear, keepPractices, scold, teachKin, watchOutcome } from './observe';
import { forgetPeople, met } from './trust';
import {
  decoyStruck,
  structureDescription,
  structureEffects,
  structureLabel,
  updateStructures,
} from './structures';
import {
  EVENTS,
  PERSONAL_EVENTS,
  type Agent,
  type Belief,
  type ChronicleEntry,
  type ChronicleKind,
  type Deity,
  type EventKind,
  type GroupAct,
  type Link,
  type Mote,
  type ActivityId,
  type Religion,
  type Structure,
  type Term,
  type SimParams,
  type Arc,
  type StatSample,
  type StoryRecord,
  type Vec,
  type WeatherState,
  type WorldEvent,
} from './types';

export const DEFAULT_PARAMS: SimParams = {
  superstitionRate: 0.13,
  transmissionRate: 0.7,
  attributionWindow: 96,
  expectationWindow: 264,
  congregationSize: 5,
  populationCap: 44,
  /**
   * Per tick, so it must be derived from the day rather than written flat: at a
   * higher tick resolution a bare constant here silently multiplies how often
   * the sky does something, and a village that used to see eleven events a day
   * starts seeing twenty-six and is struck to pieces inside a season.
   */
  naturalEventRate: perDay(11),
  mutationRate: 0.08,
};

const START_POPULATION = 22;
/** What is left of a screen shake after a day, so it eases at the same rate. */
const SHAKE_DECAY = Math.pow(1e-7, 1 / days(1));
const FAITH_INTERVAL = days(0.2);
const STAT_INTERVAL = days(0.125);
const EVENT_FADE = days(0.35);
const MOTE_FADE = days(0.13);
const LINK_FADE = days(0.15);
const GROUP_FADE = days(0.18);

export interface ActiveEvent extends WorldEvent {
  born: number;
}

export class Simulation {
  seed: number;
  rng: Rng;
  world: World;
  weather: WeatherState;
  params: SimParams = { ...DEFAULT_PARAMS };

  tick = 0;
  agents: Agent[] = [];
  agentsById = new Map<string, Agent>();
  deities = new Map<string, Deity>();
  religions = new Map<string, Religion>();
  structures: Structure[] = [];
  /** Where each kind of disaster last landed, so markers can be put up there. */
  lastStrike: Partial<Record<EventKind, Vec>> = {};
  religionsFounded = 0;

  activeEvents: ActiveEvent[] = [];
  motes: Mote[] = [];
  links: Link[] = [];
  groupActs: GroupAct[] = [];
  chronicle: ChronicleEntry[] = [];
  scripture: { tick: number; title: string; text: string }[] = [];
  /** Structured log for story sifting, alongside the prose chronicle. */
  story: StoryRecord[] = [];
  saga: Arc[] = [];
  toldArcs = new Set<string>();
  stats: StatSample[] = [];

  /**
   * Where the village *is*, which is not where it was founded.
   *
   * Derived, and eased, from where the houses stand and where people actually
   * spend their time. Nothing decides to move a village and there is no
   * migration routine: if a stretch of ground acquires a bad name, dread makes
   * people avoid it, avoiding it means they are somewhere else, being somewhere
   * else means the next roof goes up there, and one day the village is a mile
   * from where it started and nobody ever took a vote. Faith pulls the other
   * way, because the cairn does not move and the devout keep walking back to it.
   */
  village: Vec = { x: 0, y: 0 };
  /** The communal pile. Wood becomes houses and fires; grain becomes dinner. */
  /** Meat is game and fish together. It feeds like grain and rots in days. */
  store = { wood: 14, grain: 12, meat: 0 };
  regionNames: (string | null)[] = new Array(REGION_COUNT).fill(null);

  favour = 45;
  selectedId: string | null = null;
  riteFlash: { pos: Vec; until: number; colour: string } | null = null;
  shake = 0;

  /** Per event kind: how many were the player's doing, and how many were weather. */
  causedByGod: Partial<Record<EventKind, number>> = {};
  causedByNature: Partial<Record<EventKind, number>> = {};
  powersUsed = 0;
  /** Running totals, for the panels and for knowing the village works. */
  harvests = 0;

  /**
   * A slow reading of how badly life is going, against an even slower baseline.
   * When it runs well above that baseline the faiths come loose - which is the
   * player's real lever over an entrenched religion.
   */
  hardship = 0.2;
  hardshipBaseline = 0.2;
  crisisSince: number | null = null;
  recentDeaths = 0;
  /**
   * When blood was last shed here. Not a cooldown any more - it feeds the
   * `sated` term of the encounter field, which decays rather than switching.
   */
  lastKilling = -9999;
  /** How many have been killed by the others. Watched by the tests. */
  killings = 0;
  /**
   * How many of those happened while the village was above its own hardship
   * baseline. Recorded at the moment rather than inferred at the end, because a
   * village that killed somebody in a bad season and then recovered looks, by
   * the time anybody checks, exactly like one that did it in a good one.
   */
  killingsUnderDuress = 0;
  /** Set by spreadBelief so a meeting can be read after its effects have landed. */
  private lastAdopted: Belief | null = null;

  /** The game layer, or an idle one in Observe mode. */
  game: GameState = newGame('observe');

  llm: LlmLayer | null = null;

  version = 0;
  private listeners = new Set<() => void>();
  private ctx: BeliefContext;

  constructor(seed = Math.floor(Math.random() * 1e9), mode: Mode = 'observe') {
    resetIds();
    this.seed = seed;
    this.rng = new Rng(seed);
    this.world = new World(this.rng);
    this.weather = initialWeather();
    this.game = newGame(mode);
    this.ctx = this.makeContext();
    this.populate();
  }

  // ------------------------------------------------------------- lifecycle

  private populate(): void {
    const settlement = this.world.findSettlement(this.rng);
    this.village = { ...settlement };
    for (let i = 0; i < START_POPULATION; i++) {
      const pos = this.scatterNear(settlement, 6);
      const agent = makeAgent(this.rng, this.world, pos);
      this.agents.push(agent);
      this.agentsById.set(agent.id, agent);
    }
    // They start with one house, one fire and one field: enough to be a village
    // rather than a crowd, and enough that there is work to watch from tick one.
    const first = makeStructure(this, 'house', settlement, 99);
    first.size = 1;
    for (const agent of this.agents) agent.homeId = first.id;
    makeStructure(this, 'fire', { x: settlement.x + 1.5, y: settlement.y + 1 }, 3);
    makeStructure(this, 'field', { x: settlement.x - 3, y: settlement.y + 2 }, 0.3);

    this.note('life', `${START_POPULATION} people live here. They believe nothing in particular.`);
  }

  private scatterNear(centre: Vec, radius: number): Vec {
    for (let attempt = 0; attempt < 60; attempt++) {
      const p = {
        x: centre.x + this.rng.range(-radius, radius),
        y: centre.y + this.rng.range(-radius, radius),
      };
      if (this.world.inBounds(p) && !this.world.isWater(p)) return p;
    }
    return this.world.randomLand(this.rng);
  }

  attachLlm(): LlmLayer {
    this.llm = new LlmLayer(this);
    void this.llm.probe().then(() => this.bump());
    return this.llm;
  }

  // ------------------------------------------------------------------ tick

  step(): void {
    this.tick += 1;
    // Everything in the turn that reads the belief context reads this clock.
    this.ctx.tick = this.tick;
    this.favour = Math.min(MAX_FAVOUR, this.favour + FAVOUR_REGEN);
    this.shake *= SHAKE_DECAY;

    // In a crisis people reach harder for explanations, which is exactly when
    // new doctrine gets invented.
    this.params.superstitionRate = DEFAULT_PARAMS.superstitionRate * (this.inCrisis ? 1.6 : 1);

    stepWeather(this.weather, this.world, this.rng);
    this.world.update(this.weather, this.weather.temp, this.rng);

    const natural = rollNaturalEvent(this.weather, this.world, this.rng, this.params.naturalEventRate);
    if (natural) {
      this.emit(natural.kind, natural.pos, natural.radius, natural.magnitude, false);
    }

    for (const agent of this.agents) {
      if (!agent.alive) continue;
      updateAgent(this, agent);
      keepPractices(this, agent);
      structureEffects(this, agent);
      resolveExpectations(this.ctx, agent);
      if (this.tick % HUNCH_SWEEP === 0) decayHunches(agent, this.tick);
      if (this.tick % days(1) === 0) forgetPeople(agent, (id) => this.agentsById.get(id)?.alive === true);
      this.settleDread(agent);
      for (const lost of decayBeliefs(agent)) {
        // Only worth remembering if they really held it once.
        if (lost.hits < 2 || this.tick - lost.bornTick < days(4)) continue;
        record(this, 'belief_lost', {
          actor: agent.id,
          actorName: agent.name,
          lineage: lost.lineage,
          detail: `${this.beliefClause(lost)}.`,
        });
        // The sifter keeps every one; the chronicle only the ones that were
        // theirs. Letting go of something a neighbour once said is not news.
        if (!lost.heard && lost.hits >= 3) {
          this.note('belief', `${agent.name} has stopped saying that ${this.beliefClause(lost)}.`);
        }
      }
      this.maybeZeal(agent);
      this.maybeCompound(agent);
      coolOff(agent);
      if (agent.health <= 0) this.kill(agent);
    }

    this.encounterPass();
    this.pressurePass();
    updateRites(this);

    if (this.tick % FAITH_INTERVAL === 0) updateFaiths(this);
    if (this.tick % days(0.6) === 0) updateStructures(this);
    updateEconomy(this);
    if (this.tick % STAT_INTERVAL === 0) this.sample();
    /**
     * Two chances rather than one. The check that stops a village outgrowing its
     * ground is that hungry people do not have children; slowing this down as
     * well simply meant a village could not replace what it lost.
     */
    if (this.tick % days(0.85) === 0) {
      this.maybeBirth();
      this.maybeBirth();
    }
    if (this.tick % days(1.5) === 0) sift(this);
    updateGame(this);
    if (this.tick % days(0.25) === 0) this.readHardship();

    this.activeEvents = this.activeEvents.filter((e) => this.tick - e.born < EVENT_FADE);
    this.motes = this.motes.filter((m) => this.tick - m.born < MOTE_FADE);
    this.links = this.links.filter((l) => this.tick - l.born < LINK_FADE);
    this.groupActs = this.groupActs.filter((g) => this.tick - g.born < GROUP_FADE);
    if (this.riteFlash && this.tick > this.riteFlash.until) this.riteFlash = null;
  }

  /** Drive the sim from a rAF loop. `ticks` is however many the speed calls for. */
  advance(ticks: number): void {
    for (let i = 0; i < ticks; i++) this.step();
    if (ticks > 0) this.bump();
  }

  /**
   * Hardship, and the crisis it can tip into.
   *
   * A settled faith explains everything that happens, right up until too much
   * happens. Then the explanations stop covering the facts and the whole thing
   * comes loose - which is when doctrine can actually change.
   */
  private readHardship(): void {
    const living = this.living;
    if (!living.length) return;

    const avgFood = living.reduce((acc, a) => acc + a.needs.food, 0) / living.length;
    const avgSafety = living.reduce((acc, a) => acc + a.needs.safety, 0) / living.length;
    const stress = clamp01(
      (1 - avgFood) * 0.55 + (1 - avgSafety) * 0.35 + Math.min(1, this.recentDeaths / 3) * 0.4,
    );
    this.recentDeaths *= 0.6;

    this.hardship += (stress - this.hardship) * 0.06;
    this.hardshipBaseline += (this.hardship - this.hardshipBaseline) * 0.004;

    const shaken = this.hardship > this.hardshipBaseline * 1.55 + 0.08;
    if (shaken && this.crisisSince === null) {
      this.crisisSince = this.tick;
      this.note(
        'faith',
        'The rite has not kept them fed. People have started asking what the rule is even for.',
      );
    } else if (!shaken && this.crisisSince !== null && this.tick - this.crisisSince > days(3)) {
      this.crisisSince = null;
      this.note('faith', 'Things are easier again. What people settled on during the bad stretch is what they keep.');
    }
  }

  get inCrisis(): boolean {
    return this.crisisSince !== null;
  }

  /**
   * A stretch of being frightened of one particular thing has ended without it
   * coming back. Something gets the credit.
   */
  private settleDread(agent: Agent): void {
    if (!agent.dread || this.tick <= agent.dread.until) return;
    const born = wardOff(this.ctx, agent);
    agent.dread = null;
    if (!born) return;
    agent.feel = { kind: 'epiphany', until: this.tick + days(0.6) };
    agent.says = { text: truncate(this.beliefLine(born), 74), until: this.tick + days(0.4) };
    this.note('belief', this.formationLine(agent, born));
    record(this, 'belief_formed', {
      actor: agent.id,
      actorName: agent.name,
      lineage: born.lineage,
      detail: `${this.beliefClause(born)}.`,
    });
    if (born.emotion > 0.3 && !agent.news) this.carryNews(agent, born);
  }

  /**
   * A belief that has just been answered, and answered convincingly, does not
   * stay in one head. Its holder goes looking for someone to tell.
   */
  private maybeZeal(agent: Agent): void {
    if (agent.news) return;
    for (const belief of agent.beliefs) {
      if (belief.confidence < 0.78) continue;
      if (this.tick - belief.lastReinforced > days(0.02)) continue;
      if (!this.rng.chance(0.35 * (0.3 + agent.traits.charisma))) continue;
      this.carryNews(agent, belief);
      return;
    }
  }

  /**
   * Two rites a person keeps separately can settle into one longer rite. Nobody
   * decides to do this; it is just easier to hold one rule than two.
   */
  private maybeCompound(agent: Agent): void {
    if (!this.rng.chance(oncePer(1190) * (0.4 + agent.traits.conformity))) return;
    const fused = maybeFuse(this.ctx, agent);
    if (!fused) return;
    this.note('belief', `${agent.name} has started saying it is all one thing: ${this.beliefLine(fused)}`);
    this.recordStory('belief_formed', {
      actor: agent.id,
      actorName: agent.name,
      lineage: fused.lineage,
      detail: `${this.beliefClause(fused)}.`,
    });
  }

  /**
   * The chronicle's one line for a belief being formed: the episode that did it,
   * told as it happened. What they now believe is not stated here - it shows in
   * what they do next, and in what they say if you click on them.
   */
  formationLine(agent: Agent, belief: Belief): string {
    const evidence = belief.evidence ?? [];
    const last = evidence[evidence.length - 1];
    if (!last) return `${agent.name} goes quiet, thinking something over.`;
    const tally =
      evidence.length >= 3
        ? ' It had gone that way before.'
        : evidence.length === 2
          ? ' It was not the first time.'
          : ' Once was enough.';
    return `${last.text}${tally}`;
  }

  /** A failed rite explained by doing it more exactly. */
  private refinementLine(agent: Agent, belief: Belief, added: Term): string {
    const how =
      added.t === 'time'
        ? PART_PHRASE[added.part]
        : added.t === 'moon'
          ? MOON_PHRASE[added.phase]
          : added.t === 'place'
            ? `in ${regionNameOf(this, added.region)}`
            : added.t === 'facet'
              ? FACETS[added.facet].phrase
              : 'differently';
    const what = EVENTS[belief.outcome].label.toLowerCase();
    return belief.mode === 'prevent'
      ? `The ${what} came anyway. ${agent.name} decides it was not done right, and from now on does it only ${how}.`
      : `No ${what} came. ${agent.name} decides it was not done right, and from now on does it only ${how}.`;
  }

  carryNews(agent: Agent, belief: Belief): void {
    agent.news = { beliefId: belief.id, told: [], until: this.tick + days(2.1) };
    agent.says = { text: truncate(this.beliefLine(belief), 74), until: this.tick + days(1) };
    // No line for it. Somebody hurrying across the village to find an ear is
    // something you watch happen on the map, not something to be told.
  }

  // -------------------------------------------------------------- rendering

  spawnMote(agent: Agent, activity: ActivityId): void {
    if (this.motes.length > 140) return;
    const loud = agent.beliefs.some(
      (b) => b.confidence > 0.3 && activitiesIn(b.subject).includes(activity),
    );
    const religion = agent.religionId ? this.religions.get(agent.religionId) : null;
    this.motes.push({
      pos: { x: agent.pos.x, y: agent.pos.y },
      glyph: ACTIVITIES[activity].glyph,
      born: this.tick,
      colour: loud ? religion?.colour ?? '#d9a441' : '#7d8794',
      loud,
    });
  }

  spawnGroupAct(initiator: Agent, joiners: Agent[], activity: ActivityId): void {
    const all = [initiator, ...joiners];
    const centre = all.reduce(
      (acc, a) => ({ x: acc.x + a.pos.x / all.length, y: acc.y + a.pos.y / all.length }),
      { x: 0, y: 0 },
    );
    this.groupActs.push({
      centre,
      members: all.map((a) => ({ ...a.pos })),
      born: this.tick,
      activity,
    });
    // Falling in with somebody is drawn, every time, as the group it makes. It
    // is only *said* when it is new: the first time this many of them have done
    // this together in this place for a while. Dozens of lines a day of "four of
    // them hummed together" was the chronicle narrating what the map already
    // shows, and burying everything that was actually news.
    if (all.length >= 3) {
      const where = placeName(this.world, centre);
      const key = activity;
      const last = this.gatheringsNoted.get(key);
      const biggest = this.gatheringsNoted.get(`${key}|n`) ?? 0;
      if (last === undefined || this.tick - last > days(6) || all.length >= biggest + 3) {
        this.gatheringsNoted.set(key, this.tick);
        this.gatheringsNoted.set(`${key}|n`, Math.max(biggest, all.length));
        this.note(
          'rite',
          `${all.length} of them ${ACTIVITIES[activity].verb} together at ${where}, following ${initiator.name}.`,
        );
      }
    }
  }

  // ---------------------------------------------------------------- events

  emit(
    kind: EventKind,
    pos: Vec,
    radius: number,
    magnitude: number,
    divine: boolean,
    subjectId?: string,
  ): WorldEvent {
    const event: WorldEvent = {
      id: nextId('e'),
      tick: this.tick,
      kind,
      pos: { ...pos },
      radius,
      magnitude: clamp01(magnitude),
      divine,
      subjectId,
    };

    if (divine) this.causedByGod[kind] = (this.causedByGod[kind] ?? 0) + 1;
    else this.causedByNature[kind] = (this.causedByNature[kind] ?? 0) + 1;

    // A personal outcome happened *to* somebody, not over a place: it strikes no
    // decoy, scars no ground, and the sky is not said to have done it.
    const personal = PERSONAL_EVENTS.has(kind);

    if (EVENTS[kind].valence < -0.3 && !personal) {
      this.lastStrike[kind] = { ...event.pos };
      decoyStruck(this, kind, event.pos);
    }

    this.applyPhysics(event);
    this.activeEvents.push({ ...event, born: this.tick });

    // Villagers cannot tell a divine event from a natural one. Neither can the
    // chronicle - it only records that the sky did something.
    if (kind !== 'birth' && kind !== 'death' && !personal) {
      this.note(divine ? 'divine' : 'event', `${capitalise(EVENTS[kind].phrase)} over ${placeName(this.world, event.pos)}.`);
    }

    for (const agent of this.agents) {
      if (!agent.alive) continue;
      perceiveEvent(this.ctx, agent, event);
    }
    // And then what each of them made of what *other people* were doing when it
    // came - the main road by which a hunter's luck becomes a village's lore.
    watchOutcome(this, event);

    return event;
  }

  private applyPhysics(event: WorldEvent): void {
    const { world, weather } = this;
    const { pos, radius, magnitude: m } = event;

    const nearby = (r: number) =>
      this.agents.filter((a) => a.alive && dist(a.pos, pos) < r);

    switch (event.kind) {
      case 'rain':
      case 'storm': {
        world.splash(pos, radius, (t, f) => {
          t.moisture = clamp01(t.moisture + 0.5 * f * m);
          t.scorch = Math.max(0, t.scorch - 0.3 * f);
        });
        weather.rain = clamp01(weather.rain + 0.3 * m);
        weather.cloud = clamp01(weather.cloud + 0.25 * m);
        if (event.kind === 'storm') weather.wind = clamp01(weather.wind + 0.4 * m);
        break;
      }
      case 'lightning': {
        world.splash(pos, 2, (t, f) => {
          t.scorch = clamp01(t.scorch + f * m);
          t.food = clamp01(t.food - f * m * 0.8);
        });
        this.shake = Math.max(this.shake, 0.6 * m);
        for (const a of nearby(2.2)) {
          a.health = clamp01(a.health - 0.55 * m);
          a.needs.safety = 0;
          if (a.health <= 0) this.kill(a, 'struck');
        }
        break;
      }
      case 'hail': {
        world.splash(pos, radius, (t, f) => { t.food = clamp01(t.food - 0.35 * f * m); });
        this.flattenFields(pos, radius, 0.6 * m);
        for (const a of nearby(radius)) a.health = clamp01(a.health - 0.05 * m);
        break;
      }
      case 'frost': {
        world.splash(pos, radius, (t, f) => { t.food = clamp01(t.food - 0.45 * f * m); });
        this.flattenFields(pos, radius, 0.8 * m);
        for (const a of nearby(radius)) a.needs.warmth = clamp01(a.needs.warmth - 0.25 * m);
        weather.forced = { moisture: 0, temp: -0.7 * m, ticks: 400 };
        break;
      }
      case 'heat': {
        world.splash(pos, radius, (t, f) => { t.moisture = clamp01(t.moisture - 0.25 * f * m); });
        weather.forced = { moisture: -0.4 * m, temp: 0.7 * m, ticks: 500 };
        break;
      }
      case 'drought': {
        world.splash(pos, radius, (t, f) => {
          t.moisture = clamp01(t.moisture - 0.6 * f * m);
          t.food = clamp01(t.food - 0.3 * f * m);
        });
        this.flattenFields(pos, radius, 0.5 * m);
        weather.forced = { moisture: -1 * m, temp: 0.3 * m, ticks: 700 };
        break;
      }
      case 'quake': {
        this.shake = Math.max(this.shake, m);
        for (const a of nearby(radius)) {
          a.health = clamp01(a.health - 0.12 * m);
          a.needs.safety = 0;
        }
        for (const s of this.structures) {
          if (s.kind !== 'forbidden' && dist(s.pos, pos) < radius) {
            s.size = Math.max(0.3, s.size - m);
          }
        }
        break;
      }
      case 'bounty': {
        world.splash(pos, radius, (t, f) => {
          if (t.terrain === 'grass' || t.terrain === 'forest') t.food = clamp01(t.food + 0.9 * f * m);
        });
        // And the crop comes on in a rush, which is what they will notice.
        for (const s of this.structures) {
          if (s.kind !== 'field' || dist(s.pos, pos) > radius) continue;
          s.stock = clamp01(s.stock + 0.7 * m);
        }
        break;
      }
      case 'blight':
      case 'fire': {
        world.splash(pos, radius, (t, f) => {
          t.food = clamp01(t.food - 0.85 * f * m);
          if (event.kind === 'fire') t.scorch = clamp01(t.scorch + f * m);
        });
        this.flattenFields(pos, radius, m);
        // Fire in a village is not only a field problem.
        if (event.kind === 'fire') {
          for (const s of this.structures) {
            if (s.kind !== 'house' || dist(s.pos, pos) > radius) continue;
            s.stock = Math.max(0, s.stock - 4 * m);
            s.size = Math.min(1, s.stock / 8);
          }
        }
        break;
      }
      case 'wind': {
        weather.wind = clamp01(weather.wind + 0.5 * m);
        for (const a of nearby(radius)) {
          a.pos.x += (a.pos.x - pos.x) * 0.02 * m;
          a.pos.y += (a.pos.y - pos.y) * 0.02 * m;
        }
        break;
      }
      case 'fog': {
        weather.cloud = clamp01(weather.cloud + 0.4 * m);
        break;
      }
      case 'injury': {
        // Hurt at the work: the one it happened to, and nobody else.
        const hurt = event.subjectId ? this.agentsById.get(event.subjectId) : null;
        if (hurt?.alive) {
          hurt.health = clamp01(hurt.health - 0.22 * m);
          hurt.needs.safety = clamp01(hurt.needs.safety - 0.5 * m);
          if (hurt.health <= 0) this.kill(hurt, 'hurt at the work');
        }
        break;
      }
      // A catch or an empty trip changes nothing but the store, and the store is
      // the trip's business (hunting.ts), not the event's.
      // sunbeam, rainbow, death, birth and illness change nothing in the world.
      default:
        break;
    }
  }

  /**
   * Ruin whatever is growing here. Without this the granary quietly insulates the
   * village from everything the player does, and a blight becomes an abstraction.
   */
  private flattenFields(pos: Vec, radius: number, severity: number): void {
    let ruined = 0;
    for (const structure of this.structures) {
      if (structure.kind !== 'field') continue;
      if (dist(structure.pos, pos) > radius) continue;
      if (structure.stock < 0.15) continue;
      structure.stock = Math.max(0, structure.stock - severity);
      ruined += 1;
    }
    // Some of what was already brought in goes with it.
    if (ruined) {
      this.store.grain = Math.max(0, this.store.grain - ruined * severity * 6);
      this.note('life', `${ruined} of the fields are ruined.`);
    }
  }

  /** God powers. The only thing the player can actually do. */
  invoke(powerId: PowerId, pos: Vec): boolean {
    const power = POWER_BY_ID[powerId];
    if (!power || this.favour < power.cost) return false;
    this.favour -= power.cost;
    this.powersUsed += 1;
    this.emit(power.kind, pos, power.radius, power.magnitude, true);
    return true;
  }

  // ------------------------------------------------------------------ life

  private kill(agent: Agent, cause = 'gave out'): void {
    if (!agent.alive) return;
    agent.alive = false;
    agent.says = null;
    agent.pressure = 0;
    this.recentDeaths += 1;
    if (cause === 'mob') {
      this.lastKilling = this.tick;
      this.killings += 1;
      if (this.hardship > this.hardshipBaseline) this.killingsUnderDuress += 1;
    }
    this.note(
      'life',
      cause === 'struck'
        ? `${agent.name} is killed where they stood.`
        : cause === 'mob'
          ? `${agent.name} is killed by the others.`
          : `${agent.name} dies.`,
    );
    record(this, 'death', {
      actor: agent.id,
      actorName: agent.name,
      detail:
        cause === 'struck'
          ? `${agent.name} was killed where they stood.`
          : cause === 'mob'
            ? `${agent.name} was killed by the others.`
            : `${agent.name} died.`,
      divine: cause === 'struck',
    });
    euhemerise(this, agent);
    this.emit('death', agent.pos, 5, 0.9, false, agent.id);
    if (this.selectedId === agent.id) this.selectedId = null;
  }

  private maybeBirth(): void {
    const living = this.agents.filter((a) => a.alive);
    if (living.length >= this.params.populationCap || living.length < 2) return;

    /**
     * There has to be something to feed a child with. That is a condition, not a
     * policy: the ceiling on how big a village gets is spoilage in
     * `updateEconomy`, which quietly takes a share of whatever is put by, so a
     * good site cannot accumulate without limit and scarcity can always come
     * back.
     */
    if (this.store.grain < 0.5) return;

    const candidates = living.filter((a) => a.needs.food > 0.45 && a.age > days(2) && a.health > 0.55);
    if (candidates.length < 2) return;

    const parentA = this.rng.pick(candidates);
    const parentB = this.rng.weighted(
      candidates.filter((a) => a.id !== parentA.id),
      (a) => 1 / (1 + dist(a.pos, parentA.pos)),
    );
    if (!parentB || dist(parentA.pos, parentB.pos) > 6) return;

    const child = makeAgent(this.rng, this.world, parentA.pos, [parentA, parentB]);
    // Children are born into a faith. Vertical transmission is how a religion
    // outlives the people who invented it.
    for (const parent of [parentA, parentB]) {
      for (const belief of parent.beliefs) {
        if (belief.confidence < 0.45 || this.rng.chance(0.35)) continue;
        child.beliefs.push({
          ...belief,
          id: nextId('b'),
          confidence: belief.confidence * 0.6,
          hits: 0,
          misses: 0,
          schedule: [],
          missRate: 0.15,
          bornTick: this.tick,
        });
        (child.learnedFrom ??= {})[belief.lineage] = { from: parent.id, how: 'kin' };
        if (belief.deityId && !child.deityIds.includes(belief.deityId)) {
          child.deityIds.push(belief.deityId);
        }
      }
    }
    this.agents.push(child);
    this.agentsById.set(child.id, child);
    parentA.needs.food -= 0.25;
    parentB.needs.food -= 0.25;
    this.note('life', `${child.name} is born to ${parentA.name} and ${parentB.name}.`);
    this.emit('birth', child.pos, 4, 0.7, false, child.id);
  }

  /**
   * The village as a proximity field.
   *
   * Everybody near enough to anybody is a candidate every tick; a per-person
   * cooldown, not a sampling rate, is what keeps the place from talking to
   * itself continuously. The change matters because it makes group size and
   * density genuine inputs: a pair alone and a pair in the middle of a crowd are
   * now two points in the same continuous space, which is what lets a crowd do
   * things a pair cannot without anything having a concept of a crowd.
   */
  private encounterPass(): void {
    const living = this.living;
    const ctx = this.encounterCtx();

    for (let i = 0; i < living.length; i++) {
      const a = living[i];
      if (this.tick - a.lastConverse < COOLDOWN) continue;

      // Whoever is nearest and also free. Taking the first match in list order
      // would quietly favour whoever happens to be early in the array.
      let partner: Agent | null = null;
      let apart = REACH;
      for (let j = i + 1; j < living.length; j++) {
        const b = living[j];
        if (this.tick - b.lastConverse < COOLDOWN) continue;
        const d = dist(a.pos, b.pos);
        if (d > apart) continue;
        apart = d;
        partner = b;
      }
      if (!partner) continue;

      // One encounter each per tick. The rest of the village is still there.
      a.lastConverse = this.tick;
      partner.lastConverse = this.tick;
      this.resolveMeeting(a, partner, ctx);
    }
  }

  /** Who else is close enough to be part of it. */
  private witnesses(a: Agent, b: Agent): Agent[] {
    const out: Agent[] = [];
    for (const other of this.agents) {
      if (!other.alive || other.id === a.id || other.id === b.id) continue;
      if (dist(other.pos, a.pos) < WITNESS_REACH || dist(other.pos, b.pos) < WITNESS_REACH) {
        out.push(other);
      }
    }
    return out;
  }

  /**
   * One encounter, start to finish: the field both ways, the result both ways,
   * the effects applied, and only then a reading of what it was.
   *
   * The ordering is the point. Nothing knows what kind of meeting this is until
   * after it has happened, and what it gets called cannot change what it did.
   */
  resolveMeeting(a: Agent, b: Agent, given?: EncounterCtx): void {
    const ctx = given ?? this.encounterCtx();
    const near = this.witnesses(a, b);
    // A child at a parent's heel copies before anything is said.
    teachKin(this, a, b);
    const { effects, meeting } = meet(ctx, a, b, near);

    this.lastAdopted = null;
    applyEffects(this, effects);
    const spread = this.takeAdopted();

    const report = readMeeting(meeting, Boolean(spread), (belief) => this.beliefClause(belief));

    // Kept on both of them for the inspector. Written after the fact, read by
    // nothing but the panels.
    const stamp = (self: Agent, other: Agent, half: typeof meeting.forward) => {
      self.lastMeeting = {
        withId: other.id,
        withName: other.name,
        tick: this.tick,
        field: half.field,
        exchange: half.exchange,
        reading: report.reading,
      };
    };
    stamp(a, b, meeting.forward);
    stamp(b, a, meeting.reverse);
    // Familiarity, and a little warmth or ill feeling, in each direction.
    met(a, b, meeting.forward.exchange.affinity, meeting.forward.exchange.enmity);
    met(b, a, meeting.reverse.exchange.affinity, meeting.reverse.exchange.enmity);

    if (report.weight > 0.12) {
      this.links.push({
        from: { ...a.pos },
        to: { ...b.pos },
        born: this.tick,
        colour: report.colour,
        kind: report.kind,
        heat: meeting.heat,
      });
    }

    if (spread) {
      const listener = spread.originId === a.id ? b : a;
      listener.says = { text: truncate(this.beliefLine(spread), 74), until: this.tick + days(0.8) };
    }
    // A rule broken in front of somebody who holds it is not argued about; they
    // are stopped. Same field, read afterwards - nothing chose this in advance.
    if (report.reading === 'seen_breaking') {
      const forward = meeting.forward.against === null && meeting.forward.field.contradiction > 0.35;
      const half = forward ? meeting.forward : meeting.reverse;
      if (half.offer) scold(this, forward ? a : b, forward ? b : a, half.offer, meeting.heat);
    }
    const line = chronicleLine(this, report, meeting, spread);
    if (line) this.note(report.noteKind, line);
    if (report.story) {
      record(this, report.story.kind, {
        actor: a.id,
        actorName: a.name,
        subject: b.id,
        subjectName: b.name,
        lineage: spread?.lineage ?? meeting.forward.offer?.lineage,
        title: report.story.title,
        detail: report.story.detail,
      });
    }
  }

  /**
   * What accumulated collective pressure comes to.
   *
   * There is no condition here and no cooldown; `pressure` is the sum of every
   * nearby Vesk's contribution, decaying each tick, and `reckoning` applies a
   * very steep curve to it. See the note in interaction.ts - this is the one
   * place where a hard gate was traded for the shape of a function, and the
   * killing-frequency check in the test suite is what watches it.
   */
  private pressurePass(): void {
    const ctx = this.encounterCtx();
    for (const agent of this.living) {
      if (agent.pressure < 0.25) continue;
      const crowd = this.living.filter(
        (other) => other.id !== agent.id && dist(other.pos, agent.pos) < WITNESS_REACH,
      );
      const effects = reckoning(ctx, agent, crowd);
      if (!effects.length) continue;
      // The ones who actually bore it, not everybody who happened to be nearby.
      const hands = crowd.filter((c) => (c.grudges[agent.id] ?? 0) > 0.4).length;
      this.note('schism', `${hands} of them decide it is ${agent.name}'s doing.`);
      record(this, 'mob', {
        actor: agent.id,
        actorName: agent.name,
        title: `What was done to ${agent.name}`,
        detail:
          `${hands} of them had been standing closer round ${agent.name} every day, ` +
          `and in the end they killed ${agent.name} for it.`,
      });
      applyEffects(this, effects);
    }
  }

  // ------------------------------------------------------------- seams

  /** Every act funnels through agent.ts; this is the reducer's way in. */
  perform(agent: Agent, activity: ActivityId, deliberate: boolean): void {
    perform(this, agent, activity, deliberate);
  }

  /** Who falls in with somebody who has just started doing something. */
  drawIn(agent: Agent, activity: ActivityId): { joiners: Agent[]; effects: Effect[] } {
    // Only a social act draws anybody in; most of what is performed is not.
    if (!ACTIVITIES[activity].social) return { joiners: [], effects: [] };
    const nearby: Agent[] = [];
    for (const other of this.agents) {
      if (!other.alive || other.id === agent.id) continue;
      if (dist(other.pos, agent.pos) > 3.5) continue;
      nearby.push(other);
    }
    if (!nearby.length) return { joiners: [], effects: [] };
    return drawnIn(this.encounterCtx(), agent, activity, nearby);
  }

  /** An idea actually passing over. The structural side of it lives in beliefs.ts. */
  spreadBelief(from: Agent, to: Agent, belief: Belief, heat: number): void {
    // Mostly what is heard becomes something to watch for, not a conviction.
    const copy = hear(this, from, to, belief, heat);
    if (!copy) return;
    this.lastAdopted = copy;
    if (heat > 0.5) to.feel = { kind: 'epiphany', until: this.tick + days(0.45) };
  }

  private takeAdopted(): Belief | null {
    const taken = this.lastAdopted;
    this.lastAdopted = null;
    return taken;
  }

  warmthAt(agent: Agent): number {
    return warmthAt(this, agent);
  }

  encounterCtx(): EncounterCtx {
    return {
      tick: this.tick,
      rng: this.rng,
      params: this.params,
      duress: clamp01(
        (this.hardship - this.hardshipBaseline) / Math.max(0.15, this.hardshipBaseline),
      ),
      population: this.living.length,
      sinceKilling: this.tick - this.lastKilling,
      isProphet: (id) => {
        for (const r of this.religions.values()) if (r.prophetId === id) return true;
        return false;
      },
      sameFaith: (a, b) => Boolean(a.religionId) && a.religionId === b.religionId,
    };
  }

  // ----------------------------------------------------------- doctrine/LLM

  /** A prophet's sermon becomes a real belief that real people then act on. */
  revealDoctrine(
    religion: Religion,
    prophet: Agent,
    activity: ActivityId,
    outcome: EventKind,
    mode: 'do' | 'avoid',
    why: string | null,
  ): void {
    const belief = makeBelief(
      this.ctx,
      prophet,
      { t: 'act', activity },
      outcome,
      religion.deityId,
      0.75,
      EVENTS[outcome].valence,
    );
    belief.mode = mode;
    belief.revealed = true;
    belief.confidence = 0.62;
    prophet.beliefs.push(belief);

    let taken = 0;
    for (const id of religion.adherents) {
      const adherent = this.agentsById.get(id);
      if (!adherent?.alive || adherent.id === prophet.id) continue;
      const accepts = clamp01(
        0.35 + adherent.traits.conformity * 0.5 + adherent.devotion * 0.3 - adherent.traits.skepticism * 0.4,
      );
      if (!this.rng.chance(accepts)) continue;
      adherent.beliefs.push({
        ...belief,
        id: nextId('b'),
        confidence: 0.45,
        revealed: true,
        heard: true,
      });
      (adherent.learnedFrom ??= {})[belief.lineage] = { from: prophet.id, how: 'told' };
      if (!adherent.deityIds.includes(religion.deityId)) adherent.deityIds.push(religion.deityId);
      taken += 1;
    }

    if (!religion.doctrine.includes(belief.lineage)) {
      religion.doctrine = [belief.lineage, ...religion.doctrine].slice(0, 4);
    }
    this.note(
      'faith',
      `${prophet.name} adds a rule to ${religion.name}: ${this.beliefLine(belief)}${why ? ` (${why})` : ''} ${taken} take it up.`,
    );
    record(this, 'revelation', {
      actor: prophet.id,
      actorName: prophet.name,
      religionId: religion.id,
      lineage: belief.lineage,
      detail: `${this.beliefClause(belief)}.`,
    });
    this.bump();
  }

  // ---------------------------------------------------------------- helpers

  /** The formation last written up, so others reaching it at once join that line. */
  private lastFormed: {
    key: string;
    tick: number;
    lineage: string;
    entry: { text: string };
    first: string;
    others: string[];
  } | null = null;

  beliefContext(): BeliefContext {
    this.ctx.tick = this.tick;
    return this.ctx;
  }

  private makeContext(): BeliefContext {
    return {
      tick: this.tick,
      rng: this.rng,
      params: this.params,
      agents: this.agents,
      deityNameOf: (id) => (id ? this.deities.get(id)?.name ?? null : null),
      regionName: (region) => regionNameOf(this, region),
      personName: (id) => {
        const person = this.agentsById.get(id);
        return person?.alive ? person.name : null;
      },
      ensureDeity: (agent, event, salience) => ensureDeity(this, agent, event, salience),
      note: (kind, text) => this.note(kind, text),
      regionOf: (pos) => regionAt(this, pos),
      entrenchmentOf: (agent, belief) => {
        if (!agent.religionId) return 0;
        const religion = this.religions.get(agent.religionId);
        return religion && religion.doctrine.includes(belief.lineage) ? religion.entrenchment : 0;
      },
      onFormed: (agent, belief, event) => {
        const line = this.beliefLine(belief);
        agent.says = { text: truncate(line, 74), until: this.tick + 200 };
        /**
         * Several people who lived through the same thing in the same place can
         * all come away with the same lesson at once - two deaths in a row in
         * the south fields, and nobody who was there goes back. That is one
         * idea, held together from the start, not a dozen that happen to agree:
         * it shares a lineage, and the chronicle says it once.
         */
        const same = this.lastFormed;
        const key = `${event.id}|${belief.outcome}|${belief.mode}|${termKey(belief.subject)}`;
        if (same && same.key === key && same.tick === this.tick) {
          belief.lineage = same.lineage;
          same.others.push(agent.name);
          const n = same.others.length;
          const who =
            n === 1 ? same.others[0]
            : n === 2 ? `${same.others[0]} and ${same.others[1]}`
            : `${same.others[0]}, ${same.others[1]} and ${n - 2} more`;
          same.entry.text = `${same.first} ${who} came away thinking the same.`;
        } else {
          this.note('belief', this.formationLine(agent, belief));
          const entry = this.chronicle[this.chronicle.length - 1];
          this.lastFormed = { key, tick: this.tick, lineage: belief.lineage, entry, first: entry.text, others: [] };
        }
        record(this, 'belief_formed', {
          actor: agent.id,
          actorName: agent.name,
          lineage: belief.lineage,
          detail: `${this.beliefClause(belief)}.`,
          divine: event.divine,
        });
        this.llm?.testimony(agent, belief, event);
        if (belief.emotion > 0.36 && !agent.news) this.carryNews(agent, belief);
      },
      onRefined: (agent, belief, added) => {
        this.note('belief', this.refinementLine(agent, belief, added));
      },
      onDoubleDown: (agent, belief) => {
        // Surer for it, and they need others to be sure too.
        agent.feel = { kind: 'epiphany', until: this.tick + days(0.5) };
        if (!agent.news) this.carryNews(agent, belief);
      },
    };
  }

  beliefLine(belief: Belief): string {
    return beliefText(belief, this.deityNameFor(belief), this.ctx);
  }

  /** The same belief phrased to sit inside a longer sentence. */
  beliefClause(belief: Belief): string {
    return beliefClause(belief, this.deityNameFor(belief), this.ctx);
  }

  regionName = (region: number): string => regionNameOf(this, region);

  /** Everything needed to put a belief into words, for the panels. */
  get termContext() {
    return this.ctx;
  }

  regionAt(pos: Vec): number {
    return regionAt(this, pos);
  }

  get daylight(): number {
    return daylight(this.tick);
  }

  get night(): boolean {
    return isNight(this.tick);
  }

  placeName(pos: Vec): string {
    return placeName(this.world, pos);
  }



  private deityNameFor(belief: Belief): string | null {
    return belief.deityId ? this.deities.get(belief.deityId)?.name ?? null : null;
  }

  /** Public so conflict.ts can end a life without reaching into internals. */
  killAgent(agent: Agent, cause: string): void {
    this.kill(agent, cause);
  }

  /** Structured log entry for the story sifter. */
  recordStory(kind: StoryRecord['kind'], fields: Omit<StoryRecord, 'id' | 'tick' | 'kind'>): void {
    record(this, kind, fields);
  }

  note(kind: ChronicleKind, text: string): void {
    this.chronicle.push({ tick: this.tick, text, kind });
    if (this.chronicle.length > 400) this.chronicle.shift();
  }

  private sample(): void {
    const living = this.agents.filter((a) => a.alive);
    const lineages: Record<string, number> = {};
    let confidenceTotal = 0;
    let beliefCount = 0;
    let believers = 0;

    for (const agent of living) {
      if (agent.beliefs.length) believers += 1;
      for (const belief of agent.beliefs) {
        lineages[belief.lineage] = (lineages[belief.lineage] ?? 0) + 1;
        confidenceTotal += belief.confidence;
        beliefCount += 1;
      }
    }

    this.stats.push({
      tick: this.tick,
      population: living.length,
      believers,
      avgConfidence: beliefCount ? confidenceTotal / beliefCount : 0,
      religions: this.religions.size,
      lineages,
    });
    if (this.stats.length > 600) this.stats.shift();
  }

  /** A one-line reading of what a place is for, used by the panels and by Claude. */
  structureMeaning(structure: Structure): string {
    const holder = this.living.find((a) =>
      a.beliefs.some((b) => b.lineage === structure.lineage),
    );
    const belief = holder?.beliefs.find((b) => b.lineage === structure.lineage);
    return belief
      ? `${structureDescription(structure)} They say: ${this.beliefLine(belief)}`
      : structureDescription(structure);
  }

  structureLabel(structure: Structure): string {
    return structureLabel(structure);
  }

  get living(): Agent[] {
    // Asked for many times a tick; who is alive changes only on a birth or a
    // death, both of which bump the census below.
    if (this.livingCache && this.livingCache.tick === this.tick && this.livingCache.count === this.agents.length) {
      const list = this.livingCache.list;
      if (list.every((a) => a.alive)) return list;
    }
    const list = this.agents.filter((a) => a.alive);
    this.livingCache = { tick: this.tick, count: this.agents.length, list };
    return list;
  }
  private livingCache: { tick: number; count: number; list: Agent[] } | null = null;
  /** When a gathering of this act at this place was last worth a line, and how big. */
  private gatheringsNoted = new Map<string, number>();

  get selected(): Agent | null {
    return this.selectedId ? this.agentsById.get(this.selectedId) ?? null : null;
  }

  agentAt(pos: Vec, radius = 1.2): Agent | null {
    let best: Agent | null = null;
    let bestD = radius;
    for (const a of this.agents) {
      if (!a.alive) continue;
      const d = dist(a.pos, pos);
      if (d < bestD) {
        bestD = d;
        best = a;
      }
    }
    return best;
  }

  /**
   * Everything the population currently believes, grouped by idea rather than
   * by holder. This is the thing the player is actually playing against.
   */
  beliefCensus(): {
    lineage: string;
    example: Belief;
    holders: number;
    confidence: number;
    text: string;
  }[] {
    const groups = new Map<string, { example: Belief; holders: number; total: number }>();
    for (const agent of this.living) {
      for (const belief of agent.beliefs) {
        const entry = groups.get(belief.lineage);
        if (entry) {
          entry.holders += 1;
          entry.total += belief.confidence;
          if (belief.confidence > entry.example.confidence) entry.example = belief;
        } else {
          groups.set(belief.lineage, { example: belief, holders: 1, total: belief.confidence });
        }
      }
    }
    return [...groups.entries()]
      .map(([lineage, g]) => ({
        lineage,
        example: g.example,
        holders: g.holders,
        confidence: g.total / g.holders,
        text: this.beliefLine(g.example),
      }))
      .sort((a, b) => b.holders * b.confidence - a.holders * a.confidence);
  }

  // ------------------------------------------------------- react integration

  bump(): void {
    this.version += 1;
    for (const listener of this.listeners) listener();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getVersion = (): number => this.version;
}

/** Trim to a whole word, so speech bubbles do not cut off mid-syllable. */
function truncate(text: string, n: number): string {
  if (text.length <= n) return text;
  const cut = text.slice(0, n);
  const space = cut.lastIndexOf(' ');
  return `${(space > n * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Rough compass-and-terrain description, so the chronicle reads like a place. */
function placeName(world: World, pos: Vec): string {
  const ns = pos.y < world.height * 0.34 ? 'north' : pos.y > world.height * 0.66 ? 'south' : '';
  const ew = pos.x < world.width * 0.34 ? 'west' : pos.x > world.width * 0.66 ? 'east' : '';
  const dir = [ns, ew].filter(Boolean).join('-') || 'middle';
  const tile = world.atPos(pos);
  const what =
    tile?.terrain === 'forest' ? 'woods'
    : tile?.terrain === 'rock' ? 'rocks'
    : tile?.terrain === 'sand' ? 'shore'
    : tile?.terrain === 'water' ? 'water'
    : 'grass';
  return `the ${dir} ${what}`;
}
