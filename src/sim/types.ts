export interface Vec { x: number; y: number }

export type Terrain = 'water' | 'sand' | 'grass' | 'forest' | 'rock';

export interface Tile {
  terrain: Terrain;
  height: number;
  moisture: number;
  food: number;
  scorch: number;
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

export type PracticeId =
  | 'dance' | 'chant' | 'clap' | 'stack' | 'offer' | 'wash' | 'facesun'
  | 'backward' | 'touchtree' | 'whistle' | 'bury' | 'sleepeast' | 'ochre'
  | 'silence' | 'spin' | 'ash' | 'redberry' | 'breakstick' | 'kneel' | 'hum';

export interface PracticeDef {
  label: string;
  /** Drawn as a floating mote when the act is performed. */
  glyph: string;
  /**
   * Social practices are contagious: performing one in company pulls others in,
   * which is how a private tic becomes a collective rite.
   */
  social: boolean;
  /** Past tense, for chronicle lines. */
  phrase: string;
  /** Gerund, for belief statements. */
  gerund: string;
  /**
   * How much the act stands out in memory. Unusual acts win attribution, which
   * is why superstitions attach to spinning three times and not to walking.
   */
  unusualness: number;
}

export interface ActionRecord {
  tick: number;
  practice: PracticeId;
  pos: Vec;
  /** Deliberate acts (drinking, eating, resting) as opposed to idle gestures. */
  deliberate: boolean;
}

export interface Belief {
  id: string;
  /** Shared by every copy descended from one original idea; used for prevalence. */
  lineage: string;
  practice: PracticeId;
  outcome: EventKind;
  /** 'do' is a rite to perform, 'avoid' is a taboo. */
  mode: 'do' | 'avoid';
  deityId: string | null;
  /**
   * Set when the belief is about a person rather than about the world. Somebody
   * survived something inexplicable in front of witnesses, and now the rite is
   * performed toward them.
   */
  aboutAgentId?: string;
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
}

export type ActionKind =
  | 'forage' | 'drink' | 'rest' | 'wander' | 'socialise'
  | 'pilgrimage' | 'rite' | 'build' | 'flee' | 'proselytise';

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
  kind: 'convert' | 'news';
}

export interface GroupAct {
  centre: Vec;
  members: Vec[];
  born: number;
  practice: PracticeId;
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
  target: Vec | null;
  /** Stick with the current task until this tick. Without it they dither and starve. */
  commitUntil: number;
  facing: number;
  log: ActionRecord[];
  beliefs: Belief[];
  expectations: Expectation[];
  deityIds: string[];
  religionId: string | null;
  devotion: number;
  /** Personal repertoire of idle gestures, drawn from at random. */
  habits: PracticeId[];
  says: { text: string; until: number } | null;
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

export type StructureKind = 'cairn' | 'ward' | 'decoy' | 'forbidden';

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
  /** The belief that justifies it. */
  lineage: string | null;
  practice: PracticeId | null;
  outcome: EventKind | null;
  builtTick: number;
  lastTended: number;
  name: string | null;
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
  | 'veneration' | 'apotheosis';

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
    | 'long_silence' | 'ground_closed' | 'decoy_answered' | 'apotheosis';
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

export interface WeatherState {
  temp: number;
  rain: number;
  wind: number;
  cloud: number;
  season: number;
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
