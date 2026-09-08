import { TICKS_PER_DAY, days as inDays } from './time';
import type { Simulation } from './sim';
import type { Arc, StoryRecord } from './types';

/**
 * The saga, as a history rather than a list.
 *
 * story.ts finds the episodes. That part is unchanged and stays where it is:
 * exhaustive pattern queries over a structured log, told once each, causing
 * nothing. What was missing was everything after finding them - the episodes
 * arrived as a reverse-chronological stack of unrelated paragraphs, which is a
 * changelog, not a history.
 *
 * Three things are added here, all of them derived and none of them stored:
 *
 *  1. **Cultural weight.** How much an episode explains about the village *as it
 *     is now* - whether the rule it concerns is still kept, whether the faith it
 *     founded still exists, whether the ground it closed is still walked around,
 *     whether the name in it is still said. This is recomputed every time the
 *     saga is read, so an episode can become more important years after it
 *     happened, which is how remembering actually works.
 *
 *  2. **Threads.** Episodes that share a person, an idea, a place or a faith
 *     belong to one story and are told as one, in order, joined by connective
 *     tissue drawn from what they actually share rather than from a template.
 *
 *  3. **Eras.** The whole is cut at the moments the culture turned - a faith
 *     founded, a congregation split, somebody killed, somebody's name outliving
 *     them - and each era is opened with a sentence about what the village was
 *     like then.
 *
 * All of it works with no API key. Where the Claude layer has written a passage
 * for an arc, that passage is used in place of the procedural summary; where it
 * has not, the prose still reads as prose. Nothing here is load-bearing for the
 * simulation, and nothing here can change it.
 */

export interface Thread {
  id: string;
  /** What holds these episodes together. */
  bond: { kind: 'person' | 'idea' | 'place' | 'faith' | 'alone'; label: string };
  arcs: Arc[];
  weight: number;
  /** The episodes told as continuous prose. */
  prose: string[];
}

export interface Era {
  id: string;
  from: number;
  to: number;
  title: string;
  /** A sentence about what the village was, at the time. */
  opening: string;
  threads: Thread[];
  weight: number;
}

// -------------------------------------------------------------- cultural weight

/**
 * How much of the village as it stands is explained by this episode.
 *
 * Deliberately measured against the present rather than against the moment it
 * happened. A quarrel between two people who both died childless is a footnote;
 * the same quarrel, if one side's rule is now what everybody keeps, is the
 * founding argument of the culture - and which of those it turns out to be is
 * not knowable when it happens.
 */
export function culturalWeight(sim: Simulation, arc: Arc): number {
  const population = Math.max(1, sim.living.length);
  let weight = arc.score * 0.12;

  const lineages = new Set(arc.records.map((r) => r.lineage).filter(Boolean) as string[]);
  for (const lineage of lineages) {
    const holders = sim.living.filter((a) =>
      a.beliefs.some((b) => b.lineage === lineage && b.confidence > 0.25),
    ).length;
    // A rule still kept is the strongest claim an episode can have on the present.
    weight += (holders / population) * 2.6;
    if (sim.structures.some((s) => s.lineage === lineage)) weight += 0.7;
    for (const religion of sim.religions.values()) {
      if (religion.doctrine.includes(lineage)) weight += 1.2;
    }
  }

  const faiths = new Set(arc.records.map((r) => r.religionId).filter(Boolean) as string[]);
  for (const id of faiths) if (sim.religions.has(id)) weight += 1.0;

  for (const id of arc.participants) {
    const person = sim.agentsById.get(id);
    if (!person) continue;
    // The living can still be argued with. The remembered dead cannot, which is
    // most of what makes them important.
    if (person.alive) weight += 0.35 + person.veneration * 1.4;
    else if ([...sim.deities.values()].some((d) => d.mortalId === id)) weight += 2.2;
    else if (sim.living.some((a) => a.descendantOf.includes(person.name))) weight += 0.6;
  }

  if (arc.records.some((r) => r.divine)) weight += 0.5;
  // Very old episodes fade a little, but never to nothing - that is what makes
  // them a history rather than a news feed.
  const age = Math.max(0, sim.tick - arc.tick);
  return weight * (0.55 + 0.45 / (1 + age / inDays(120)));
}

// --------------------------------------------------------------------- threads

/**
 * What two episodes have in common, if anything.
 *
 * The distinction between a shared *lead* and a merely shared *participant*
 * matters more than it looks. Every conversion arc lists everybody who came
 * round to the idea, so two unrelated episodes almost always share somebody -
 * and calling that "the same Alek again" when Alek was a bystander in both is a
 * connection the prose has invented. A lead is the first participant: the one it
 * was about.
 */
function bondBetween(a: Arc, b: Arc): Thread['bond'] | null {
  const shared = <T>(x: T[], y: T[]) => x.find((v) => v !== undefined && y.includes(v));

  const lineage = shared(
    a.records.map((r) => r.lineage).filter(Boolean) as string[],
    b.records.map((r) => r.lineage).filter(Boolean) as string[],
  );
  if (lineage) return { kind: 'idea', label: lineage };

  const leads = [a.participants[0], b.participants[0]].filter(Boolean) as string[];
  const lead = leads.find((id) => a.participants.includes(id) && b.participants.includes(id));
  if (lead) return { kind: 'person', label: lead };

  // A merely shared bystander is deliberately *not* a bond. A conversion arc
  // lists everybody who came round, so in a village of forty almost any two
  // episodes share somebody; threading on that collapsed the whole history into
  // one undifferentiated blob with every other story as a footnote to it.

  const faith = shared(
    a.records.map((r) => r.religionId).filter(Boolean) as string[],
    b.records.map((r) => r.religionId).filter(Boolean) as string[],
  );
  if (faith) return { kind: 'faith', label: faith };

  // Two episodes about the same patch of ground are one story about that ground.
  if (a.pattern === 'ground_closed' && b.pattern === 'ground_closed') {
    return { kind: 'place', label: 'the ground' };
  }
  return null;
}

/** Group episodes that belong to the same story, keeping them in order. */
function threadsOf(sim: Simulation, arcs: Arc[]): Thread[] {
  const groups: { bond: Thread['bond']; arcs: Arc[] }[] = [];

  for (const arc of arcs) {
    let placed = false;
    for (const group of groups) {
      const bond = group.arcs.map((other) => bondBetween(arc, other)).find(Boolean);
      if (!bond) continue;
      group.arcs.push(arc);
      // The strongest bond found wins the label: an idea beats a person, because
      // people carry ideas rather than the other way round.
      if (group.bond.kind === 'alone' || (bond.kind === 'idea' && group.bond.kind !== 'idea')) {
        group.bond = bond;
      }
      placed = true;
      break;
    }
    if (!placed) groups.push({ bond: { kind: 'alone', label: '' }, arcs: [arc] });
  }

  return groups
    .map((group, i) => {
      const sorted = [...group.arcs].sort((a, b) => a.tick - b.tick);
      return {
        id: `th${sorted[0].id}-${i}`,
        bond: group.bond,
        arcs: sorted,
        weight: sorted.reduce((acc, arc) => acc + culturalWeight(sim, arc), 0),
        prose: compose(sim, sorted),
      };
    })
    .sort((a, b) => b.weight - a.weight);
}

// ----------------------------------------------------------------------- prose

/**
 * Episodes joined into paragraphs.
 *
 * The connective is chosen from what the two episodes genuinely share, and if
 * they share nothing but a thread they get no connective at all - a false "and
 * so" is worse than a full stop.
 */
function compose(sim: Simulation, arcs: Arc[]): string[] {
  const out: string[] = [];

  for (let i = 0; i < arcs.length; i++) {
    const arc = arcs[i];
    const body = (arc.passage ?? arc.summary).trim();
    if (i === 0) {
      out.push(`${opening(sim, arc)}${body}`);
      continue;
    }

    const previous = arcs[i - 1];
    // Against the whole of what has been told so far, not only the last thing:
    // an episode can pick a thread back up several steps later.
    const bond =
      arcs.slice(0, i).reverse().map((earlier) => bondBetween(earlier, arc)).find(Boolean) ?? null;
    const gap = within(arc.tick - previous.tick);

    // Every connective is a complete sentence ending in a full stop, so the
    // passage that follows keeps its own capital. Splicing a body onto a comma
    // meant lowercasing whatever came first, and what came first was almost
    // always somebody's name.
    let link = `${capitalise(gap)} on.`;

    if (bond?.kind === 'person') {
      const name = sim.agentsById.get(bond.label)?.name;
      if (name) {
        // Three cases, and the difference between them is the difference between
        // a connection and an invented one: the episode is about them again, the
        // episode merely has them in it, or the body already says their name.
        link = body.startsWith(name)
          ? `${capitalise(gap)} on.`
          : bond.label === arc.participants[0]
            ? `${name} again, ${gap} on.`
            : `With ${name} among them, ${gap} on.`;
      }
    } else if (bond?.kind === 'idea') {
      link = `The same rule, ${gap} on.`;
    } else if (bond?.kind === 'faith') {
      const faith = sim.religions.get(bond.label);
      if (faith) link = `${faith.name} were still keeping it ${gap} later.`;
    } else if (bond?.kind === 'place') {
      link = `At the same ground, ${gap} on.`;
    }

    out.push(`${link} ${body}`);
  }

  return out;
}

/** How an episode is introduced, when it is the first of its thread. */
function opening(sim: Simulation, arc: Arc): string {
  const holders = liveHolders(sim, arc);
  if (holders > 0 && arc.pattern !== 'apostasy') {
    return `${holders === 1 ? 'One of them still keeps this' : `${holders} of them still keep this`}. `;
  }
  if (arc.pattern === 'ground_closed') return 'The ground remembers it. ';
  if (arc.pattern === 'apotheosis') return 'The name is still said. ';
  return '';
}

function liveHolders(sim: Simulation, arc: Arc): number {
  const lineages = new Set(arc.records.map((r) => r.lineage).filter(Boolean) as string[]);
  if (!lineages.size) return 0;
  return sim.living.filter((a) =>
    a.beliefs.some((b) => lineages.has(b.lineage) && b.confidence > 0.25),
  ).length;
}

// ------------------------------------------------------------------------ eras

/** The kinds of record that mark a turn in what the village is. */
const HINGES = new Set(['faith_founded', 'schism', 'apotheosis', 'mob', 'faith_lost']);

/**
 * Cut the history where the culture turned.
 *
 * Not at round numbers and not at fixed intervals - at the moments after which
 * the village was a different place: a faith founded, a congregation split, a
 * killing, a name outliving its owner.
 */
export function eras(sim: Simulation): Era[] {
  const arcs = [...sim.saga].sort((a, b) => a.tick - b.tick);
  if (!arcs.length) return [];

  const hinges = sim.story
    .filter((r) => HINGES.has(r.kind))
    .sort((a, b) => a.tick - b.tick);

  const bounds: { at: number; by: StoryRecord | null }[] = [{ at: 0, by: null }];
  for (const hinge of hinges) {
    const last = bounds[bounds.length - 1];
    // Two turns inside a fortnight are one turn.
    if (hinge.tick - last.at < inDays(13)) continue;
    bounds.push({ at: hinge.tick, by: hinge });
  }

  const out: Era[] = [];
  for (let i = 0; i < bounds.length; i++) {
    const from = bounds[i].at;
    const to = i + 1 < bounds.length ? bounds[i + 1].at : Infinity;
    const mine = arcs.filter((a) => a.tick >= from && a.tick < to);
    if (!mine.length) continue;

    const threads = threadsOf(sim, mine);
    out.push({
      id: `era${i}`,
      from,
      to: Math.min(to, sim.tick),
      title: eraTitle(sim, bounds[i].by, i),
      opening: eraOpening(sim, from, Math.min(to, sim.tick), bounds[i].by),
      threads,
      weight: threads.reduce((acc, t) => acc + t.weight, 0),
    });
  }

  // Newest first, the way a history is usually opened.
  return out.reverse();
}

function eraTitle(sim: Simulation, hinge: StoryRecord | null, index: number): string {
  if (!hinge) return index === 0 ? 'Before there was anything to call it' : 'The early years';
  switch (hinge.kind) {
    case 'faith_founded': {
      const name = hinge.religionId ? sim.religions.get(hinge.religionId)?.name : null;
      return `The years of ${name ?? hinge.title ?? 'the first agreement'}`;
    }
    case 'schism':
      return hinge.title ? `After ${hinge.title} broke away` : 'After the parting';
    case 'apotheosis':
      return hinge.actorName ? `After ${hinge.actorName}` : 'After the name outlived its owner';
    case 'mob':
      return hinge.actorName ? `After what was done to ${hinge.actorName}` : 'The bad years';
    case 'faith_lost':
      return hinge.title ? `After ${hinge.title} was forgotten` : 'After the rite was forgotten';
    default:
      return 'After the rite was forgotten';
  }
}

function eraOpening(
  sim: Simulation,
  from: number,
  to: number,
  hinge: StoryRecord | null,
): string {
  const near = (tick: number) =>
    sim.stats.reduce<null | (typeof sim.stats)[number]>(
      (best, s) => (!best || Math.abs(s.tick - tick) < Math.abs(best.tick - tick) ? s : best),
      null,
    );
  const start = near(from);
  const end = near(to);

  const bits: string[] = [];
  if (start && end) {
    const grew = end.population - start.population;
    bits.push(
      grew > 3
        ? `There were ${start.population} of them at the start of it and ${end.population} by the end.`
        : grew < -3
          ? `There were ${start.population} of them at the start of it and ${end.population} left by the end.`
          : `There were about ${end.population} of them throughout.`,
    );
    if (end.religions > start.religions) {
      bits.push(`The number of things worth belonging to went from ${start.religions} to ${end.religions}.`);
    } else if (end.religions < start.religions) {
      bits.push(`${start.religions - end.religions} of the faiths did not survive it.`);
    }
  }
  if (hinge) bits.push(hinge.detail);
  return bits.join(' ');
}

// ---------------------------------------------------------------------- shared

/** Ticks as the Vesk would reckon them: days and seasons, never numbers. */
export function within(ticks: number): string {
  const days = Math.max(1, Math.round(ticks / TICKS_PER_DAY));
  if (days < 2) return 'a day';
  if (days < 12) return `${days} days`;
  const seasons = Math.round(days / 3);
  if (seasons < 5) return seasons <= 1 ? 'a season' : `${seasons} seasons`;
  const years = Math.round(days / 12);
  return years <= 1 ? 'a year' : `${years} years`;
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
