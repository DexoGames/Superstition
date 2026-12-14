import type { Daypart, MoonPhase } from './time';
export type { Daypart, MoonPhase } from './time';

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
  /**
   * Game on land, fish in the shallows. 0..1, taken down by hunting and fishing
   * and grown back over days - so ground hunted twice in one day is genuinely
   * thinner the second time, and a superstition about it has something true to
   * stand on. See hunting.ts.
   */
  game: number;
  fish: number;
}

export type EventKind =
  | 'rain' | 'storm' | 'lightning' | 'sunbeam' | 'drought' | 'fog'
  | 'hail' | 'rainbow' | 'frost' | 'heat' | 'quake' | 'wind'
  | 'bounty' | 'blight' | 'fire' | 'death' | 'birth' | 'illness'
  /**
   * Personal outcomes. Emitted with `subjectId` set to the one it happened to:
   * a hunt or a fishing trip that came good, one that came home empty, somebody
   * hurt at their work. These are the uncertain, important results of a Vesk's
   * own effort - the raw material Malinowski found all magic grows from.
   */
  | 'catch' | 'empty' | 'injury';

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
  catch:     { label: 'A catch',   phrase: 'the hunt came good',         valence:  0.60, ambiguity: 0.45, colour: '#c9a46a' },
  empty:     { label: 'Nothing',   phrase: 'they came home with nothing', valence: -0.35, ambiguity: 0.55, colour: '#7f7a70' },
  injury:    { label: 'An injury', phrase: 'they were hurt at the work', valence: -0.75, ambiguity: 0.60, colour: '#b0533f' },
};

/**
 * The outcomes that happen *to somebody* rather than over a place. Always
 * emitted with `subjectId`; never chronicled as something the sky did.
 */
export const PERSONAL_EVENTS: ReadonlySet<EventKind> = new Set<EventKind>(['catch', 'empty', 'injury']);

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
  | 'clap' | 'breakstick' | 'touchtree' | 'facesun' | 'backward' | 'ash'
  | 'hunt' | 'fish';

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
  | 'alone' | 'in_group' | 'in_rain' | 'in_cold' | 'in_heat'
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
  /** During a part of the day: "at dusk". */
  | { t: 'time'; part: Daypart }
  /**
   * The nth or later separate bout of an act in one day, n being 2 or 3:
   * "hunting more than once in a day". A bout is a trip, not a stroke of the axe.
   */
  | { t: 'count'; activity: ActivityId; n: number }
  /** The first thing done that day: "hunting first thing". */
  | { t: 'first'; activity: ActivityId }
  /** A habitual act not done that day: "going without the morning hum". */
  | { t: 'skip'; activity: ActivityId }
  /** Under a phase of the moon: "under the dark moon". */
  | { t: 'moon'; phase: MoonPhase }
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
  /**
   * Which separate bout of this activity today this record belongs to, 1-based.
   * Work records a beat every few dozen ticks; "hunting twice in a day" means two
   * trips, so beats of one continuous stretch share a bout. Optional only so
   * hand-built records in tests stay terse; recordAction always sets it.
   */
  bout?: number;
  daypart?: Daypart;
  /** The day as a Vesk counts it (see `dayOf`). */
  day?: number;
  moon?: MoonPhase;
  /** Part of the first bout of anything (other than sleep) that day. */
  firstToday?: boolean;
  /** The activity of the previous distinct bout, for order. */
  prev?: ActivityId | null;
}

/** One separate stretch of an activity, as remembered at the end of a day. */
export interface Bout {
  activity: ActivityId;
  /** 1-based count of this activity's bouts that day. */
  n: number;
  tick: number;
  daypart: Daypart;
  region: number;
  deliberate: boolean;
}

/**
 * What a Vesk remembers of one day. The occasion log forgets after a fifth of a
 * day; this is what lets "I hunted twice this morning, and the storm came this
 * evening" still be put together at dusk.
 */
export interface DayMemory {
  day: number;
  bouts: Bout[];
  /** Bouts of each activity so far today. */
  counts: Partial<Record<ActivityId, number>>;
  /** The first bout of the day that was not sleep, if any yet. */
  first: ActivityId | null;
  /** Last tick each activity was recorded, for telling a new bout from a continuing one. */
  lastTick: Partial<Record<ActivityId, number>>;
  /** The activity of the last deliberate record, and when. */
  lastDeliberate: ActivityId | null;
  lastDeliberateTick: number;
  /** Beliefs about a habit already put to the test today (once a day is enough). */
  tested?: string[];
}

/**
 * One occasion that convinced somebody: the actual thing they lived through,
 * kept so it can be told, inspected, and used to refine the rite later.
 */
export interface Evidence {
  tick: number;
  day: number;
  outcome: EventKind;
  /** Keys of every atomic cue present on the occasion (see `termKey`). */
  cues: string[];
  /** How it would be told, in the third person, from the episode itself. */
  text: string;
  /** The bout the belief's subject points at, when it names an act. */
  act: ActivityId | null;
  /** Which bout of that act it was, that day. */
  bout: number;
  /** The daypart of the act, and of the outcome. */
  part: Daypart;
  outcomePart: Daypart;
  region: number;
  /** True when it happened to them, rather than over them. */
  personal: boolean;
  /** The day's recent bouts at the time, for telling which act it points at. */
  recent?: Bout[];
  /**
   * Whose occasion it was, when it was not the holder's own - somebody watched
   * coming home laden, or watched snapping a stick before the lightning. The
   * telling names them, not the watcher.
   */
  who?: string;
  /** Set when this occasion is somebody else's story, heard rather than seen. */
  toldBy?: string;
}

/** A copied pre-task sequence. See `Agent.practices`. */
export interface Practice {
  /** The work it is done before. */
  before: ActivityId;
  acts: ActivityId[];
  /** Who it was copied from, and when. */
  from: string;
  tick: number;
  /** Trips it has been kept before that came good, and that came home empty in a row. */
  kept: number;
  dry: number;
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
  /**
   * The occasions that convinced them, most recent last, at most five. Empty for
   * a belief that was told or taught rather than lived; a retelling keeps the
   * teller's, which is what they were told.
   */
  evidence?: Evidence[];
  /** How many times a failure has been explained by making the rite more exact. */
  refined?: number;
  /** Set when this belief came from somebody else rather than from experience. */
  heard?: boolean;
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
  /**
   * Cell A of the contingency table: accumulated, decaying weight of occasions
   * when the cue was present and the outcome followed.
   */
  weight: number;
  /** How many separate hit occasions have fed it. */
  noticed: number;
  /**
   * Cell B: the cue was present and the outcome did not follow. Counted only
   * once a hunch is heavy enough to be watched for, and weighted down by how
   * little people notice misses for things they already half-believe.
   */
  misses: number;
  /** Cell C: the outcome came without the cue. Discounted the same way. */
  stray: number;
  firstTick: number;
  lastTick: number;
  /** The hit occasions, most recent last, at most five. */
  episodes: Evidence[];
  /**
   * When the suspicion was first planted by somebody's telling: whose idea it
   * was, and its lineage. If the hearer's own luck later bears it out, the
   * conviction is that idea, spread - not a new one - and remembers who said it.
   */
  lineage?: string;
  from?: string;
  /**
   * Everybody who has told them this, by id, distinct. Hearsay is a suspicion,
   * not a conviction; the same claim from several people they trust is what
   * makes it feel true without their ever having seen it (illusory truth).
   */
  told?: string[];
}

/** A half-suspicion being watched: the cue just happened; will the outcome follow? */
export interface Watch {
  key: string;
  outcome: EventKind;
  mode: 'do' | 'avoid' | 'prevent';
  until: number;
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
  | 'seek_brack' | 'stray'
  | 'hunt' | 'fish';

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

/**
 * 'balk'   - set off to do something, remembered it is forbidden, turned back
 * 'watch'  - eyes on the sky after a rite, or after doing the forbidden thing
 * 'unease' - a rite they always keep has not been kept today
 * 'scorn'  - saw somebody else break a rule they hold (stream D)
 */
export type Feeling = 'fear' | 'epiphany' | 'doubt' | 'anger' | 'balk' | 'watch' | 'unease' | 'scorn';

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
  kind: 'convert' | 'news' | 'quarrel' | 'scold' | 'copy';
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
  /** Hunches whose cue just occurred, waiting to see whether the outcome follows. */
  watching: Watch[];
  /** Today, and yesterday, as remembered bout by bout. */
  today: DayMemory;
  yesterday: DayMemory | null;
  /**
   * How habitual each act is: a slow average of "did this on a given day", taken
   * at each day's end. At 0.6 or above, not doing it is itself a cue.
   */
  routine: Partial<Record<ActivityId, number>>;
  /** The usual time of day (0..1) of each act's first bout, for knowing when it is overdue. */
  routineHour: Partial<Record<ActivityId, number>>;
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
    /**
     * Lifetime counts of every other atomic cue, keyed by `termKey`: dayparts and
     * moon phases per record, `count`/`first` per bout, `skip` per day, and
     * outcomes seen (`o:<kind>`) for habituation. The universal novelty source
     * for every leaf that has no tally of its own above.
     */
    cues: Partial<Record<string, number>>;
  };
  /** What they are carrying home. */
  wood: number;
  /**
   * A hunting or fishing trip in progress, and the last one that ended. A trip
   * is a *bout*: walk out, wait at the grounds, and then it comes good or it
   * does not. See hunting.ts. Optional so older fixtures need not carry it.
   */
  trip?: {
    kind: 'hunt' | 'fish' | null;
    /** When they reached the grounds and started waiting, or null if still walking. */
    arrived: number | null;
    /** How long this one will take once they are there. */
    patience: number;
    /** When the last trip of either kind ended. */
    last: number;
    /**
     * Whether the last trip came good. An empty trip is a reason to go straight
     * back out; a good one is a reason to sit by the fire. This is the whole of
     * why anybody ever hunts twice in a day.
     */
    caught: boolean;
  };
  /** The house they sleep in, if they have got one built. */
  homeId: string | null;
  says: { text: string; until: number } | null;
  /** A short-lived state of mind, drawn as a mark above them. */
  feel: { kind: Feeling; until: number } | null;
  /**
   * A rite being kept before a piece of work, or first thing on waking: the acts
   * are performed one per beat where they stand, and then `then` proceeds. See
   * conduct.ts. Optional so older fixtures need not carry it.
   */
  rite?: {
    beliefId: string;
    acts: ActivityId[];
    step: number;
    then: ActionKind;
    until: number;
    /** Kept where they stand (first thing on waking, a late habit, after a violation) rather than at the task site. */
    here?: boolean;
    /** When the last act of it was performed, so the acts come one to a beat. */
    at?: number;
    /** Why it is being kept, for the inspector: before work, first thing, owed, or to undo a violation. */
    why?: 'task' | 'first' | 'owed' | 'undo' | 'devotion';
  } | null;
  /** The last time they set off to do something and turned back, for the inspector and renderer. */
  balked?: { activity: ActivityId; tick: number; rule?: string } | null;
  /**
   * Waiting out a part of the day or a phase of the moon they will not do
   * something in: they keep near home, and go when it has passed.
   */
  waiting?: { activity: ActivityId; reason: 'hour' | 'moon'; since: number } | null;
  /** Standing still until this tick: the pause of a balk, or the freeze after doing the forbidden thing. */
  stillUntil?: number;
  testimony: { text: string; tick: number } | null;
  /**
   * Something just happened that they cannot keep to themselves. While this is
   * set they abandon what they were doing and go and find people to tell.
   */
  news: { beliefId: string; told: string[]; until: number } | null;
  lastConverse: number;
  /**
   * Where each belief they hold came from, by lineage, when it came from
   * somebody else: watched (`saw`), told (`told`), taught at home (`kin`), or
   * corrected in public (`scolded`). Absent for a belief they lived their way
   * into. Read by the inspector; nothing in the simulation decides on it.
   */
  learnedFrom?: Record<
    string,
    {
      from: string;
      how: 'saw' | 'told' | 'kin' | 'scolded';
      /**
       * Set on a `told` belief that the hearer did not take on trust: it sat as
       * a suspicion until their own luck bore it out. Theirs, primed by talk.
       */
      borne?: boolean;
    }
  >;
  /**
   * How far they believe each other person, by id, 0..1. Directed: Ava trusting
   * Bel says nothing about Bel trusting Ava. Absent means the default for that
   * pair (`trustIn` in observe.ts): high inside a household or family, low for
   * strangers. Moved by warm or hostile meetings, and above all by track
   * record - a warning that came true in *my* life makes me believe the next one.
   */
  trust?: Record<string, number>;
  /** How well they know each other person, by id, 0..1. Grows with meeting. */
  familiar?: Record<string, number>;
  /**
   * How shaken their picture of the world is, 0..1. Raised by prediction error
   * that they could not explain away - a protective rite kept and the feared
   * thing came anyway - and eased over days. While it is high they look harder
   * for new explanations, listen more readily, and reach for ritual. The deeply
   * committed are not shaken this way; they dig in instead (see
   * `disconfirmBelief`).
   */
  uncertainty?: number;
  /**
   * Things they do before setting out, copied from somebody they watched come
   * home laden - not because they believe anything about them, but because that
   * is what the successful do (over-imitation). Kept up, a practice becomes a
   * routine; a routine skipped becomes a suspect. See observe.ts.
   */
  practices?: Practice[];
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
