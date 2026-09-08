export interface Vec { x: number; y: number }

export type Terrain = 'water' | 'sand' | 'grass' | 'forest' | 'rock';

export interface Tile {
  terrain: Terrain;
  height: number;
  moisture: number;
  food: number;
  scorch: number;
  /** Standing wood, on forest tiles. Cut down by chopping, grows back slowly. */
  timber: number;
  /**
   * A mineral seep. There are only a few on any map, and the Vesk cannot live
   * without them, which makes those places important before anybody has decided
   * they mean anything.
   */
  brack: number;
}

export type EventKind =
  | 'rain' | 'storm' | 'lightning' | 'sunbeam' | 'drought' | 'fog'
  | 'hail' | 'rainbow' | 'frost' | 'heat' | 'quake' | 'wind'
  | 'bounty' | 'blight' | 'fire' | 'death' | 'birth' | 'illness';

export interface EventDef {
  label: string;
  /** How an agent would describe it having happened. */
  phrase: string;
  /** -1 catastrophic .. +1 wonderful, from an agent's point of view. */
  valence: number;
  /**
   * How badly it resists a mundane explanation. High ambiguity events are the
   * ones that get attributed to agency rather than to weather.
   */
  ambiguity: number;
  colour: string;
}

export const EVENTS: Record<EventKind, EventDef> = {
  rain:      { label: 'Rain',      phrase: 'the rain came',              valence:  0.45, ambiguity: 0.30, colour: '#6ea8d8' },
  storm:     { label: 'Storm',     phrase: 'the storm broke',            valence: -0.25, ambiguity: 0.35, colour: '#5f6f8a' },
  lightning: { label: 'Lightning', phrase: 'fire fell from the sky',     valence: -0.85, ambiguity: 0.80, colour: '#f4e07a' },
  sunbeam:   { label: 'Sunbeam',   phrase: 'the light broke through',    valence:  0.55, ambiguity: 0.90, colour: '#ffd98a' },
  drought:   { label: 'Drought',   phrase: 'the ground went dry',        valence: -0.60, ambiguity: 0.50, colour: '#c8a165' },
  fog:       { label: 'Fog',       phrase: 'the world went white',       valence: -0.10, ambiguity: 0.88, colour: '#c3ccd6' },
  hail:      { label: 'Hail',      phrase: 'stones fell from the sky',   valence: -0.60, ambiguity: 0.65, colour: '#bcd8e8' },
  rainbow:   { label: 'Rainbow',   phrase: 'the coloured arc stood',     valence:  0.80, ambiguity: 0.98, colour: '#e58fd0' },
  frost:     { label: 'Frost',     phrase: 'the cold came in the night', valence: -0.50, ambiguity: 0.45, colour: '#d6e6f2' },
  heat:      { label: 'Heat',      phrase: 'the air turned to fire',     valence: -0.45, ambiguity: 0.40, colour: '#e2874f' },
  quake:     { label: 'Quake',     phrase: 'the ground shook',           valence: -0.85, ambiguity: 0.95, colour: '#9a7b62' },
  wind:      { label: 'Wind',      phrase: 'the wind rose',              valence: -0.10, ambiguity: 0.55, colour: '#a9bccb' },
  bounty:    { label: 'Bounty',    phrase: 'the land gave freely',       valence:  0.90, ambiguity: 0.70, colour: '#8fd07a' },
  blight:    { label: 'Blight',    phrase: 'the green went black',       valence: -0.80, ambiguity: 0.75, colour: '#6b7a4a' },
  fire:      { label: 'Fire',      phrase: 'the fire spread',            valence: -0.75, ambiguity: 0.40, colour: '#e06a3a' },
  death:     { label: 'Death',     phrase: 'one of us died',             valence: -0.95, ambiguity: 0.60, colour: '#8b6a8b' },
  birth:     { label: 'Birth',     phrase: 'a child was born',           valence:  0.85, ambiguity: 0.55, colour: '#f0c0c8' },
  illness:   { label: 'Illness',   phrase: 'the sickness took hold',     valence: -0.70, ambiguity: 0.72, colour: '#93a06a' },
};

export interface WorldEvent {
  id: string;
  tick: number;
  kind: EventKind;
  pos: Vec;
  radius: number;
  /** 0..1 intensity. Scales salience, and therefore how much belief it generates. */
  magnitude: number;
  /** True when the player caused it. Agents cannot see this; the Signs panel scores against it. */
  divine: boolean;
  subjectId?: string;
}

export type ActivityId =
  | 'chop' | 'build' | 'sow' | 'tend' | 'harvest' | 'forage' | 'haul'
  | 'eat' | 'drink' | 'rest' | 'firewood' | 'wash' | 'lick'
  | 'talk' | 'chant' | 'dance' | 'hum' | 'silence'
  | 'kneel' | 'stack' | 'offer' | 'bury' | 'ochre' | 'spin' | 'whistle'
  | 'clap' | 'breakstick' | 'touchtree' | 'facesun' | 'backward' | 'ash';

export interface ActivityDef {
  label: string;
  /** Past tense, for the chronicle: "Vel <verb>". */
  verb: string;
  /** Gerund, for belief statements: "<gerund> brings rain". */
  gerund: string;
  /** Drawn over their head while they are doing it. */
  glyph: string;
  /** Social activities pull in whoever is standing nearby. */
  social: boolean;
  /** Work keeps the village alive; the rest is what people do with the time left. */
  work: boolean;
}

/**
 * The circumstances an act can be performed in. These matter more than the acts
 * do: a villager who has chopped wood every day of their life will never suspect
 * chopping wood, but they have never chopped wood *at night*.
 */
export type FacetId =
  | 'alone' | 'in_group' | 'at_night' | 'at_dawn' | 'in_rain' | 'in_cold' | 'in_heat'
  | 'near_home' | 'near_water' | 'in_woods' | 'high_up' | 'near_crops'
  | 'near_holy' | 'near_closed' | 'hungry';

export interface FacetDef {
  label: string;
  /** Fits after an act: "chopping wood <phrase>". */
  phrase: string;
  /** How suspicious this circumstance is before novelty is taken into account. */
  weight: number;
}

/**
 * What a belief is about, as a composable expression rather than a fixed shape.
 * See terms.ts - the point is that anything can be associated with anything,
 * including combinations of things, without any of those combinations being
 * anticipated here.
 */
export type Term =
  | { t: 'act'; activity: ActivityId }
  | { t: 'facet'; facet: FacetId }
  | { t: 'place'; region: number }
  | { t: 'person'; agentId: string }
  /** All true of one occasion: chopping wood, at night, in the north woods. */
  | { t: 'all'; terms: Term[] }
  /** All true somewhere in memory, in any order: chanting, and painting the face. */
  | { t: 'with'; terms: Term[] }
  /** True in this order: chanting, and then kneeling. */
  | { t: 'then'; terms: Term[] }
  /** Any one will do. Usually the result of two rites being merged. */
  | { t: 'any'; terms: Term[] };

export interface ActionRecord {
  tick: number;
  activity: ActivityId;
  /** Everything that was true about the circumstances at the time. */
  facets: FacetId[];
  region: number;
  /** Who was standing close enough to be part of the occasion. */
  near: string[];
  pos: Vec;
  /** Deliberate acts as opposed to idle fidgeting. */
  deliberate: boolean;
}

export interface Belief {
  id: string;
  /** Shared by every copy descended from one original idea; used for prevalence. */
  lineage: string;
  subject: Term;
  outcome: EventKind;
  /**
   * 'do'      - doing this brings the outcome about (a rite)
   * 'avoid'   - doing this draws the outcome down (a taboo)
   * 'prevent' - doing this keeps the outcome away (a protective rite)
   *
   * Preventive beliefs are the most durable of the three, because they are
   * confirmed by nothing happening, which is what usually happens.
   */
  mode: 'do' | 'avoid' | 'prevent';
  deityId: string | null;
  confidence: number;
  hits: number;
  misses: number;
  /** Emotional charge at formation; drives transmission and resistance to revision. */
  emotion: number;
  /** Minimal counterintuitiveness: slightly odd ideas are more memorable. */
  mci: number;
  originId: string;
  bornTick: number;
  lastReinforced: number;
  /** Rolling window of recent outcomes; true means confirmed. Display only. */
  schedule: boolean[];
  /**
   * Slow EMA of how often this belief goes unanswered. Built up during
   * acquisition, it is what makes an intermittently-rewarded belief hard to
   * extinguish: silence has already been established as normal.
   */
  missRate: number;
  /** Set when a prophet's sermon authored this belief rather than experience. */
  revealed?: boolean;
}

/**
 * A suspicion that has not become a belief yet.
 *
 * The single most important change to how these people think. Attribution used
 * to be a lottery: an event happened, every reading of the last few minutes was
 * weighted, one was drawn, and a fully-formed conviction appeared. That made the
 * *content* of belief random and the *process* identical every time - which is
 * why villages felt simultaneously arbitrary and samey, and why a drought that
 * ruined the same field five times produced five unrelated guesses instead of
 * one hardening certainty about that field.
 *
 * Now every reading of every event adds a little weight to a hunch, hunches
 * decay if nothing repeats them, and a belief crystallises only when one has
 * accumulated enough. Coincidence fades. Repetition convinces. The thing you end
 * up believing is the thing that actually kept happening, which is both what
 * really goes on in a head and far less random than a die.
 */
export interface Hunch {
  /** Canonical term key, so the same idea accumulates in one place. */
  key: string;
  subject: Term;
  outcome: EventKind;
  mode: 'do' | 'avoid' | 'prevent';
  /** Accumulated evidence, decaying. Crossing the threshold makes it a belief. */
  weight: number;
  /** How many separate occasions have fed it. */
  noticed: number;
  firstTick: number;
  lastTick: number;
}

export interface Expectation {
  beliefId: string;
  outcome: EventKind;
  deadline: number;
  /** How many others were doing it too. A thing that works in company convinces harder. */
  witnesses: number;
}

export interface Traits {
  piety: number;
  skepticism: number;
  charisma: number;
  anxiety: number;
  imagination: number;
  conformity: number;
}

export interface Needs {
  food: number;
  water: number;
  warmth: number;
  safety: number;
  social: number;
  /** Mineral salts, taken from seeps in the rock. They cannot make their own. */
  brack: number;
  /** Strength for work. Spent on labour, returned only by sleep. */
  vigour: number;
}

/**
 * What a Vesk can be doing with their turn.
 *
 * A closed vocabulary, and one value per entry in actions.ts - the table there
 * is a mapped type over this union, so the two cannot drift apart. ('sow' used
 * to be listed here and was unreachable: sowing is an activity performed inside
 * `tend`, not a thing anybody sets out to do. Nothing noticed for as long as
 * there were three separate switches to keep in step.)
 */
export type ActionKind =
  | 'forage' | 'drink' | 'rest' | 'wander' | 'socialise'
  | 'pilgrimage' | 'rite' | 'flee' | 'proselytise'
  | 'chop' | 'haul' | 'build' | 'tend' | 'harvest' | 'firewood' | 'idle'
  | 'seek_brack' | 'stray';

/**
 * The continuous input space of an encounter.
 *
 * One directed half: everything true about what `self` brings to bear on
 * `other` at this moment. Nothing here names a kind of interaction. Whether a
 * meeting reads afterwards as an argument, a conversion, a rite joined, or a
 * village turning on somebody is decided by where these numbers land - not by
 * anything having chosen a branch in advance.
 *
 * Every member is 0..1 unless noted.
 */
export interface Field {
  // ---- what is between them
  /** How much of what they hold, the other holds too. */
  overlap: number;
  /**
   * The sharpest live incompatibility. Doctrinal contradiction and a
   * prohibition broken in plain sight are the same quantity measured two ways,
   * which is why they no longer need separate paths.
   */
  contradiction: number;
  /** How unfamiliar what self is pressing would be to other. */
  novelty: number;
  /** -1..1. Kin, shared faith, rites kept together; minus ill feeling. */
  regard: number;
  /** Self's accumulated ill-will toward other. */
  grudge: number;
  /** The mean ill-will the bystanders hold toward other. A crowd's temper. */
  ambient: number;

  // ---- what self is
  /** Conviction in whatever they are pressing. */
  conviction: number;
  charisma: number;
  /** Veneration, and speaking for a faith. Being the sort of person who is heard. */
  standing: number;
  /** How charged they are right now: mood, fear, hunger, devotion, urgency. */
  arousal: number;

  // ---- what other is
  /** Willingness to take on what they are told: conformity, low skepticism, loneliness. */
  yielding: number;

  // ---- the occasion
  /** 1 when they are touching, 0 at the edge of earshot. */
  closeness: number;
  /** How many others are close enough to be part of it, saturating. */
  audience: number;
  /** The share of that audience already holding what self is pressing. */
  backing: number;
  /** How badly life is going, against the village's own baseline. */
  duress: number;
  /** How much a village this size could absorb losing somebody. */
  expendable: number;
  /** A decaying memory of the last killing. Blood recently shed makes more of it less likely. */
  sated: number;
}

/**
 * What the half-encounter did.
 *
 * No member names an event either. `argue`, `converse`, `witnessTransgression`
 * and `considerViolence` are all regions of this output space rather than four
 * things that could happen.
 */
export interface Exchange {
  /** How much of self's offer takes root in other. */
  transmission: number;
  /** How much of other's contradicting conviction gives way. */
  concession: number;
  /** How much self's own conviction stiffens from having said it out loud. */
  hardening: number;
  /** Ill-will created in self toward other. */
  enmity: number;
  /** Warmth created in self toward other. */
  affinity: number;
  /** How much other is drawn into doing what self is doing. */
  entrainment: number;
  /**
   * Collective force self contributes against other. One person's is nearly
   * nothing; it is the sum across a crowd that matters, and the response to
   * that sum is steep enough that the far tail is where somebody dies.
   */
  coercion: number;
  /** How loud it was. Drives what is drawn and what is worth reporting. */
  heat: number;
}

export type Feeling = 'fear' | 'epiphany' | 'doubt' | 'anger';

/** Short-lived visual markers. The simulation owns them; the canvas just draws them. */
export interface Mote {
  pos: Vec;
  glyph: string;
  born: number;
  colour: string;
  /** Loud motes are acts the doer has a belief about; quiet ones are idle fidgeting. */
  loud: boolean;
}

export interface Link {
  from: Vec;
  to: Vec;
  born: number;
  colour: string;
  kind: 'convert' | 'news' | 'quarrel';
  /** 0..1 how loud the exchange was. Drawn as weight, not as a different kind of line. */
  heat: number;
}

export interface GroupAct {
  centre: Vec;
  members: Vec[];
  born: number;
  activity: ActivityId;
}

export interface Agent {
  id: string;
  name: string;
  pos: Vec;
  home: Vec;
  age: number;
  alive: boolean;
  health: number;
  needs: Needs;
  traits: Traits;
  mood: number;
  action: ActionKind;
  /** The last thing they actually did, for the icon over their head. */
  activity: ActivityId;
  target: Vec | null;
  /** Stick with the current task until this tick. Without it they dither and starve. */
  commitUntil: number;
  /**
   * When they started what they are doing now. The beat of an action is measured
   * from here, so work has a steady visible cadence instead of a random flicker.
   */
  actionSince: number;
  facing: number;
  /**
   * Distance walked, accumulated. The renderer drives the walk cycle from this
   * rather than from the clock, so legs move in proportion to actual ground
   * covered - a Vesk under a load of timber takes visibly shorter, slower steps
   * than one running from something, instead of everybody skating along at the
   * same cadence.
   */
  stride: number;
  /** Smoothed heading, so they turn rather than snapping round. */
  heading: number;
  log: ActionRecord[];
  beliefs: Belief[];
  /** Things half-noticed, not yet believed. See Hunch. */
  hunches: Hunch[];
  /**
   * A specific thing they are frightened of right now, after something bad
   * happened close to them. While this is set they behave differently - they
   * reach for unusual acts, frequently - and if the feared thing does not come
   * back, whatever they were doing gets the credit.
   */
  dread: { outcome: EventKind; until: number; since: number } | null;
  expectations: Expectation[];
  deityIds: string[];
  religionId: string | null;
  devotion: number;
  /** Personal repertoire of idle gestures, drawn from at random. */
  habits: ActivityId[];
  /**
   * A lifetime tally of what this person has done and where. Familiarity is
   * exculpatory: things done ten thousand times are invisible as causes, and
   * suspicion falls on whatever they have hardly ever done.
   */
  experience: {
    activities: Partial<Record<ActivityId, number>>;
    facets: Partial<Record<FacetId, number>>;
    regions: number[];
    /**
     * How much harm this person has seen in each place.
     *
     * Novelty alone cannot give a place a bad name, and that is a real hole. It
     * is right that a lifetime of chopping wood makes chopping wood an
     * implausible cause - but applied to *ground* it says the valley you have
     * lived in all your life is the last place on earth you would blame, no
     * matter how many times it has flooded. People do not work that way, and
     * neither should they. So a place can be suspected two ways: because you
     * hardly know it, or because you know it far too well and it keeps doing
     * this to you.
     */
    harm: number[];
    /**
     * How often they have done a particular thing in a particular circumstance,
     * keyed "activity|facet". This is what makes chopping wood *at night*
     * suspicious to a man who has chopped wood every day of his life and lived
     * through just as many nights: he has never done the two together.
     */
    pairs: Partial<Record<string, number>>;
  };
  /** What they are carrying home. */
  wood: number;
  /** The house they sleep in, if they have got one built. */
  homeId: string | null;
  says: { text: string; until: number } | null;
  /** A short-lived state of mind, drawn as a mark above them. */
  feel: { kind: Feeling; until: number } | null;
  testimony: { text: string; tick: number } | null;
  /**
   * Something just happened that they cannot keep to themselves. While this is
   * set they abandon what they were doing and go and find people to tell.
   */
  news: { beliefId: string; told: string[]; until: number } | null;
  lastConverse: number;
  parentIds: string[];
  /** How much other people's beliefs are about this person. */
  veneration: number;
  /** Names of venerated forebears, kept so a reputation outlives its owner. */
  descendantOf: string[];
  /** Ill feeling toward particular people, by their id. Grows from argument. */
  grudges: Record<string, number>;
  /** Set when brack starvation has taken their sense of what they were doing. */
  strayingSince: number | null;
  /**
   * How much collective force is currently bearing on this person. Accumulated
   * from the coercion every nearby Vesk contributes and decayed every tick, so
   * a village closing in on somebody is a thing you can see building rather
   * than an event that fires. Read by the canvas; read back by the encounter
   * field, because being under pressure changes how you are treated.
   */
  pressure: number;
  /**
   * Last turn's ranked action scores, kept for the inspector. Pure output -
   * nothing reads it back, and writing it consumes no randomness.
   */
  deliberation: { kind: ActionKind; score: number }[];
  /** The last encounter this person had, for the inspector. Pure output. */
  lastMeeting: {
    withId: string;
    withName: string;
    tick: number;
    field: Field;
    exchange: Exchange;
    /** What it would be called, after the fact. Never read back into anything. */
    reading: string;
  } | null;
}

export interface Deity {
  id: string;
  name: string;
  epithets: string[];
  domains: EventKind[];
  /** -1 wrathful .. +1 benevolent, averaged over the events attributed to it. */
  temperament: number;
  bornTick: number;
  founderId: string;
  /** What happened, and to whom, on the day somebody first named this. */
  origin: { account: string; founder: string; kind: EventKind; divine: boolean } | null;
  /** Set when this god used to be a person who died. */
  mortalId?: string;
  evidence: number;
  description: string | null;
  absorbed: string[];
}

export interface Religion {
  id: string;
  name: string;
  deityId: string;
  prophetId: string | null;
  adherents: string[];
  /** Belief lineages that count as orthodoxy. */
  doctrine: string[];
  holySite: Vec;
  foundedTick: number;
  colour: string;
  creed: string | null;
  sermons: { tick: number; text: string; prophet: string }[];
  schismOf: string | null;
  /**
   * How settled the faith is: grows with age, with rites kept, and with the
   * proportion of members who were born into it rather than convinced of it.
   * Entrenched doctrine is harder to disconfirm and harder to split.
   */
  entrenchment: number;
  /** Cooldown anchor: a congregation cannot split every other week. */
  lastSchismTick: number;
  nextRite: number;
  riteState: 'idle' | 'gathering';
  ritesPerformed: number;
}

export type StructureKind = 'cairn' | 'ward' | 'decoy' | 'forbidden' | 'house' | 'field' | 'fire';

/**
 * A place that exists because of something people believe. Cairns are raised for
 * rites, markers for prohibitions, figures to draw disaster somewhere else, and
 * closed ground where something happened that nobody will walk over again.
 */
export interface Structure {
  id: string;
  kind: StructureKind;
  pos: Vec;
  /** Grows with tending, falls down without it. */
  size: number;
  religionId: string | null;
  /** The belief that justifies it, for the places belief builds. */
  lineage: string | null;
  outcome: EventKind | null;
  builtTick: number;
  lastTended: number;
  name: string | null;
  /** Houses and fires: how much wood has gone into it. Fields: how ripe. */
  stock: number;
  /** Why this place exists, kept so it can still be answered years later. */
  origin: { tick: number; account: string; founders: string[] } | null;
}

export type ChronicleKind =
  | 'event' | 'belief' | 'faith' | 'life' | 'divine' | 'rite' | 'schism' | 'voice';

export interface ChronicleEntry {
  tick: number;
  text: string;
  kind: ChronicleKind;
}

/**
 * The structured event log that story sifting runs over. The prose chronicle is
 * for reading; this is for querying.
 */
export type StoryKind =
  | 'belief_formed' | 'belief_lost' | 'conversion' | 'transgression'
  | 'death' | 'birth' | 'revelation' | 'schism' | 'faith_founded'
  | 'faith_lost' | 'rite' | 'structure' | 'decoy_struck'
  | 'veneration' | 'apotheosis' | 'quarrel' | 'mob' | 'straying' | 'commandment'
  | 'migration';

export interface StoryRecord {
  id: string;
  tick: number;
  kind: StoryKind;
  actor?: string;
  actorName?: string;
  subject?: string;
  subjectName?: string;
  lineage?: string;
  religionId?: string;
  /** A sentence fragment the sifter can splice into a summary. */
  detail: string;
  /** A short name for the episode, when prose would not truncate well. */
  title?: string;
  /** True when the player caused the event behind this record. */
  divine?: boolean;
}

export interface Arc {
  id: string;
  /** Deduplication key, so an episode is told once. */
  key: string;
  pattern:
    | 'martyr' | 'vindication' | 'false_prophet' | 'heresy' | 'apostasy'
    | 'long_silence' | 'ground_closed' | 'decoy_answered' | 'apotheosis' | 'feud';
  tick: number;
  participants: string[];
  records: StoryRecord[];
  title: string;
  summary: string;
  score: number;
  /** Filled in by the Claude layer when it is on. */
  passage?: string;
}

export interface StatSample {
  tick: number;
  population: number;
  believers: number;
  avgConfidence: number;
  religions: number;
  lineages: Record<string, number>;
}

/** One body of weather, drifting across the map on the wind. */
export interface WeatherCell {
  id: string;
  pos: Vec;
  radius: number;
  /** Swells from 0 to 1 and back down over its life. */
  strength: number;
  /** How much water it is carrying; below about half it is only cloud. */
  wet: number;
  drift: number;
  age: number;
  life: number;
}

export interface WeatherState {
  temp: number;
  rain: number;
  wind: number;
  cloud: number;
  season: number;
  /** Radians. Everything in the sky moves this way. */
  windDir: number;
  cells: WeatherCell[];
  /** Lingering overrides pushed by god powers, so drought and heat persist. */
  forced: { moisture: number; temp: number; ticks: number };
}

export interface SimParams {
  superstitionRate: number;
  transmissionRate: number;
  attributionWindow: number;
  expectationWindow: number;
  congregationSize: number;
  populationCap: number;
  naturalEventRate: number;
  mutationRate: number;
}
