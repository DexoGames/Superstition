import { ACTIVITIES, FACETS } from './activities';
import type { ActionRecord, ActivityId, Daypart, FacetId, MoonPhase, Term } from './types';

/**
 * What a belief is about.
 *
 * A term is a little expression tree rather than a fixed record, so that
 * anything can be associated with anything: an act, a circumstance, a place, a
 * person, two acts together, two acts in order, either of two rites. Nothing
 * here knows what combinations are "sensible" - the combinators simply compose,
 * and which compositions survive is decided by whether the world keeps agreeing
 * with them.
 *
 *   act(chant)                                  chanting
 *   all[act(chop), facet(at_night)]             chopping wood at night
 *   then[act(chant), act(kneel)]                chanting and then kneeling
 *   with[act(chant), act(ochre)]                chanting, with your face painted
 *   any[act(chant), act(hum)]                   either chanting or humming
 *
 * And the leaves are not only acts and circumstances. A rule can be about the
 * clock, the count, the order of the day, or what was left undone:
 *
 *   all[act(hunt), time(dusk)]                  hunting at dusk
 *   count(hunt, 2)                              hunting more than once in a day
 *   first(chop)                                 chopping wood first thing
 *   skip(hum)                                   going a day without humming
 *   all[act(fish), moon(new)]                   fishing under the dark moon
 */

/** Kept shallow deliberately: a rule nobody can hold in their head is not a rule. */
export const MAX_DEPTH = 3;
export const MAX_LEAVES = 4;

export interface TermContext {
  regionName(region: number): string;
  personName(id: string): string | null;
}

/**
 * What a day looks like so far, for the leaves that are about a day rather than
 * one occasion - how many times, what came first, what has been left undone.
 * Built by beliefs.ts from `Agent.today`; matching without one simply treats
 * those leaves as unknowable from a single record.
 */
export interface DayView {
  counts: Partial<Record<ActivityId, number>>;
  first: ActivityId | null;
  /** Habitual acts not done today, now past the hour they are usually done by. */
  overdue: ReadonlySet<ActivityId>;
}

// ------------------------------------------------------------------ shape

export function leaves(term: Term): Term[] {
  const cached = LEAVES.get(term);
  if (cached) return cached;
  const found = buildLeaves(term);
  LEAVES.set(term, found);
  return found;
}

function buildLeaves(term: Term): Term[] {
  switch (term.t) {
    case 'all':
    case 'with':
    case 'then':
    case 'any':
      return term.terms.flatMap(leaves);
    default:
      return [term];
  }
}

export function depth(term: Term): number {
  switch (term.t) {
    case 'all':
    case 'with':
    case 'then':
    case 'any':
      return 1 + Math.max(0, ...term.terms.map(depth));
    default:
      return 1;
  }
}

/**
 * Memo tables for the pure derivations below.
 *
 * A `Term` is immutable everywhere - `compose`, `simplify` and the mutation in
 * beliefs.ts all build new objects and never write into an existing one - so
 * these are safe, and they matter: `termKey` builds strings and `activitiesIn`
 * allocates arrays, and both are called tens of thousands of times a tick by
 * the encounter field, by `dreadOf`, and by the canvas. Keying on the object
 * lets the whole lot be computed once per idea rather than once per question.
 */
const KEYS = new WeakMap<Term, string>();
const LEAVES = new WeakMap<Term, Term[]>();
const ACTS = new WeakMap<Term, ActivityId[]>();
const FACETS_IN = new WeakMap<Term, FacetId[]>();
const REGIONS = new WeakMap<Term, number[]>();
const PEOPLE = new WeakMap<Term, string[]>();

/**
 * Interned leaves and pairs.
 *
 * A `Term` is an immutable value, so there is no reason for there to be two of
 * any of them. Attribution builds a dozen readings of every event every Vesk
 * perceives, and every one used to allocate fresh objects - which was the single
 * largest source of garbage in the simulation, and worse, it defeated the memo
 * tables above: a brand new object is never a cache hit. Interning makes the
 * common shapes free to build and free to look up.
 */
const INTERNED = new Map<string, Term>();

function intern(key: string, build: () => Term): Term {
  const found = INTERNED.get(key);
  if (found) return found;
  const made = build();
  INTERNED.set(key, made);
  return made;
}

export const actTerm = (activity: ActivityId): Term =>
  intern(`a:${activity}`, () => ({ t: 'act', activity }));
export const facetTerm = (facet: FacetId): Term =>
  intern(`f:${facet}`, () => ({ t: 'facet', facet }));
export const placeTerm = (region: number): Term =>
  intern(`p:${region}`, () => ({ t: 'place', region }));
export const timeTerm = (part: Daypart): Term =>
  intern(`t:${part}`, () => ({ t: 'time', part }));
export const moonTerm = (phase: MoonPhase): Term =>
  intern(`m:${phase}`, () => ({ t: 'moon', phase }));
export const countTerm = (activity: ActivityId, n: number): Term =>
  intern(`n:${activity}:${n}`, () => ({ t: 'count', activity, n }));
export const firstTerm = (activity: ActivityId): Term =>
  intern(`1:${activity}`, () => ({ t: 'first', activity }));
export const skipTerm = (activity: ActivityId): Term =>
  intern(`k:${activity}`, () => ({ t: 'skip', activity }));

/** An act in a circumstance, an act in a place, two acts together or in order. */
export const pairTerm = (
  kind: 'all' | 'with' | 'then',
  a: Term,
  b: Term,
): Term => intern(`${kind}(${termKey(a)},${termKey(b)})`, () => ({ t: kind, terms: [a, b] }));

/** A canonical string, so two spellings of the same idea compare equal. */
export function termKey(term: Term): string {
  const cached = KEYS.get(term);
  if (cached !== undefined) return cached;
  const key = buildKey(term);
  KEYS.set(term, key);
  return key;
}

function buildKey(term: Term): string {
  switch (term.t) {
    case 'act':
      return `a:${term.activity}`;
    case 'facet':
      return `f:${term.facet}`;
    case 'place':
      return `p:${term.region}`;
    case 'person':
      return `w:${term.agentId}`;
    case 'time':
      return `t:${term.part}`;
    case 'moon':
      return `m:${term.phase}`;
    case 'count':
      return `n:${term.activity}:${term.n}`;
    case 'first':
      return `1:${term.activity}`;
    case 'skip':
      return `k:${term.activity}`;
    case 'then':
      // Order matters here and nowhere else.
      return `then(${term.terms.map(termKey).join(',')})`;
    default:
      return `${term.t}(${term.terms.map(termKey).sort().join(',')})`;
  }
}

export const sameTerm = (a: Term, b: Term) => termKey(a) === termKey(b);

function memo<T>(table: WeakMap<Term, T[]>, term: Term, build: () => T[]): T[] {
  const cached = table.get(term);
  if (cached) return cached;
  const found = build();
  table.set(term, found);
  return found;
}

/**
 * The acts a term has somebody *doing*: bare acts, and acts counted or put first.
 * Not acts it says were left undone - see `skippedIn`.
 */
export function activitiesIn(term: Term): ActivityId[] {
  return memo(ACTS, term, () =>
    leaves(term).flatMap((l) =>
      l.t === 'act' || l.t === 'count' || l.t === 'first' ? [l.activity] : [],
    ),
  );
}

const SKIPPED = new WeakMap<Term, ActivityId[]>();
const PARTS = new WeakMap<Term, Daypart[]>();
const MOONS = new WeakMap<Term, MoonPhase[]>();

/** Acts a term is about *not* having done. */
export function skippedIn(term: Term): ActivityId[] {
  return memo(SKIPPED, term, () => leaves(term).flatMap((l) => (l.t === 'skip' ? [l.activity] : [])));
}

export function partsIn(term: Term): Daypart[] {
  return memo(PARTS, term, () => leaves(term).flatMap((l) => (l.t === 'time' ? [l.part] : [])));
}

export function moonsIn(term: Term): MoonPhase[] {
  return memo(MOONS, term, () => leaves(term).flatMap((l) => (l.t === 'moon' ? [l.phase] : [])));
}

/** The counted leaves of a term: "no more than once a day" lives here. */
export function countsIn(term: Term): { activity: ActivityId; n: number }[] {
  return leaves(term).flatMap((l) => (l.t === 'count' ? [{ activity: l.activity, n: l.n }] : []));
}

export function facetsIn(term: Term): FacetId[] {
  return memo(FACETS_IN, term, () => leaves(term).flatMap((l) => (l.t === 'facet' ? [l.facet] : [])));
}

export function regionsIn(term: Term): number[] {
  return memo(REGIONS, term, () => leaves(term).flatMap((l) => (l.t === 'place' ? [l.region] : [])));
}

export function peopleIn(term: Term): string[] {
  return memo(PEOPLE, term, () => leaves(term).flatMap((l) => (l.t === 'person' ? [l.agentId] : [])));
}

/** Well-formed enough to be believed: not empty, not absurdly deep. */
export function valid(term: Term): boolean {
  const all = leaves(term);
  return all.length > 0 && all.length <= MAX_LEAVES && depth(term) <= MAX_DEPTH;
}

// --------------------------------------------------------------- matching

/**
 * Is this leaf true of this single occasion?
 *
 * Day-grain leaves are read off the record where it carries them (its bout, its
 * place in the day) and off the day so far where it does not: "more than once
 * today" is true of any occasion on a day the act has already been done twice.
 */
function leafOn(term: Term, record: ActionRecord, day?: DayView): boolean {
  switch (term.t) {
    case 'act':
      return record.activity === term.activity;
    case 'facet':
      return record.facets.includes(term.facet);
    case 'place':
      return record.region === term.region;
    case 'person':
      return record.near.includes(term.agentId);
    // Asleep is not out: a night spent asleep is not an occasion of being abroad
    // in it, and must neither fulfil "being out at night" nor test it.
    case 'time':
      return record.daypart === term.part && record.activity !== 'rest';
    case 'moon':
      return record.moon === term.phase && record.activity !== 'rest';
    case 'count':
      return record.activity === term.activity && (record.bout ?? 1) >= term.n;
    case 'first':
      return record.activity === term.activity && record.firstToday === true;
    case 'skip':
      return Boolean(day?.overdue.has(term.activity)) && record.activity !== term.activity;
    default:
      return false;
  }
}

/** True of one occasion - a leaf, or an `all` whose parts are all true of it. */
export function onOccasion(term: Term, record: ActionRecord, day?: DayView): boolean {
  if (term.t === 'all') return term.terms.every((sub) => onOccasion(sub, record, day));
  if (term.t === 'any') return term.terms.some((sub) => onOccasion(sub, record, day));
  return leafOn(term, record, day);
}

/** Is a day-grain leaf true of the day so far, whatever was just done? */
function onDay(term: Term, day: DayView): boolean {
  switch (term.t) {
    case 'count':
      return (day.counts[term.activity] ?? 0) >= term.n;
    case 'first':
      return day.first === term.activity;
    case 'skip':
      return day.overdue.has(term.activity);
    default:
      return false;
  }
}

/**
 * Has this person done the thing, in the window of memory they are working from?
 *
 * `all` needs a single occasion. `with` and `then` range over the window, which
 * is what lets a rite be two separate acts that belong together.
 */
export function satisfiedBy(term: Term, log: ActionRecord[], day?: DayView): boolean {
  switch (term.t) {
    case 'with':
      return term.terms.every((sub) => satisfiedBy(sub, log, day));
    case 'any':
      return term.terms.some((sub) => satisfiedBy(sub, log, day));
    case 'then': {
      let from = 0;
      for (const sub of term.terms) {
        const at = log.findIndex((r, i) => i >= from && satisfiedBy(sub, [r], day));
        if (at < 0) return false;
        from = at + 1;
      }
      return true;
    }
    case 'count':
    case 'first':
    case 'skip':
      return (day !== undefined && onDay(term, day)) || log.some((record) => onOccasion(term, record, day));
    default:
      return log.some((record) => onOccasion(term, record, day));
  }
}

/** The occasion that most recently satisfied this, for dating a belief's evidence. */
export function lastSatisfying(term: Term, log: ActionRecord[]): ActionRecord | null {
  for (let i = log.length - 1; i >= 0; i--) {
    if (satisfiedBy(term, log.slice(0, i + 1))) return log[i];
  }
  return null;
}

// --------------------------------------------------------------- phrasing

/** How a part of the day is said after an act: "hunting at dusk". */
export const PART_PHRASE: Record<Daypart, string> = {
  dawn: 'at first light',
  morning: 'in the morning',
  midday: 'at midday',
  afternoon: 'in the afternoon',
  dusk: 'at dusk',
  night: 'at night',
};

export const MOON_PHRASE: Record<MoonPhase, string> = {
  new: 'under the dark moon',
  waxing: 'under the growing moon',
  full: 'under the full moon',
  waning: 'under the waning moon',
};

const COUNT_PHRASE = (n: number) => (n <= 2 ? 'more than once in a day' : 'three times in a day');

/** Act-like leaves head a phrase; everything else hangs off them. */
const actLike = (t: Term) => t.t === 'act' || t.t === 'count' || t.t === 'first' || t.t === 'skip';

/** The term as a noun phrase: "chopping wood at night in the north woods". */
export function phraseOf(term: Term, ctx: TermContext): string {
  switch (term.t) {
    case 'act':
      return ACTIVITIES[term.activity].gerund;
    case 'count':
      return `${ACTIVITIES[term.activity].gerund} ${COUNT_PHRASE(term.n)}`;
    case 'first':
      return `${ACTIVITIES[term.activity].gerund} first thing`;
    case 'skip':
      return `going a day without ${ACTIVITIES[term.activity].gerund}`;
    case 'time':
      return `being out ${PART_PHRASE[term.part]}`;
    case 'moon':
      return `going about ${MOON_PHRASE[term.phase]}`;
    case 'facet':
      return `being ${FACETS[term.facet].phrase}`;
    case 'place':
      return `going about in ${ctx.regionName(term.region)}`;
    case 'person': {
      const name = ctx.personName(term.agentId);
      return name ? `standing before ${name}` : 'standing before the one who is gone';
    }
    case 'all': {
      // An act with its circumstances hung off it, which is how people say it.
      // A bare act is dropped when the same act is also counted or put first -
      // "hunting more than once in a day", not "hunting and hunting more than…".
      const marked = new Set(
        term.terms.flatMap((t) => (t.t === 'count' || t.t === 'first' ? [t.activity] : [])),
      );
      const acts = term.terms.filter((t) => actLike(t) && !(t.t === 'act' && marked.has(t.activity)));
      const rest = term.terms.filter((t) => !actLike(t));
      const head = acts.length ? acts.map((t) => phraseOf(t, ctx)).join(' and ') : null;
      const tail = rest.map((t) => qualifier(t, ctx)).join(' ');
      return head ? `${head}${tail ? ` ${tail}` : ''}` : tail || 'going about';
    }
    case 'with':
      return joinPhrases(term.terms.map((t) => phraseOf(t, ctx)), 'and');
    case 'then':
      return term.terms.map((t) => phraseOf(t, ctx)).join(', and then ');
    default:
      return joinPhrases(term.terms.map((t) => phraseOf(t, ctx)), 'or');
  }
}

/** The trailing form of a circumstance: "at night", "in the north woods". */
function qualifier(term: Term, ctx: TermContext): string {
  switch (term.t) {
    case 'facet':
      return FACETS[term.facet].phrase;
    case 'time':
      return PART_PHRASE[term.part];
    case 'moon':
      return MOON_PHRASE[term.phase];
    case 'place':
      return `in ${ctx.regionName(term.region)}`;
    case 'person': {
      const name = ctx.personName(term.agentId);
      return name ? `before ${name}` : 'before the one who is gone';
    }
    default:
      return phraseOf(term, ctx);
  }
}

function joinPhrases(parts: string[], word: string): string {
  if (parts.length <= 1) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} ${word} ${parts[parts.length - 1]}`;
}

// ------------------------------------------------------------ composition

/** Fold two ideas into one. This is how two rites become a single longer rite. */
export function compose(a: Term, b: Term, kind: 'with' | 'then' | 'any' | 'all'): Term | null {
  if (sameTerm(a, b)) return null;
  const parts = [...flatten(a, kind), ...flatten(b, kind)];
  const seen = new Set<string>();
  const terms: Term[] = [];
  for (const part of parts) {
    const key = termKey(part);
    if (seen.has(key)) continue;
    seen.add(key);
    terms.push(part);
  }
  if (terms.length < 2) return null;
  const composed: Term = { t: kind, terms };
  return valid(composed) ? composed : null;
}

/** Keep trees flat where the combinator is associative, so they stay readable. */
function flatten(term: Term, kind: string): Term[] {
  return term.t === kind && 'terms' in term ? term.terms : [term];
}

/** Drop one leaf, for a retelling that loses a detail. */
export function simplify(term: Term, dropIndex: number): Term | null {
  if (!('terms' in term)) return null;
  const kept = term.terms.filter((_, i) => i !== dropIndex % term.terms.length);
  if (!kept.length) return null;
  return kept.length === 1 ? kept[0] : { ...term, terms: kept };
}
