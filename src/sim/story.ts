import { nextId } from './rng';
import { TICKS_PER_DAY, days } from './time';
import { ACTIVITIES } from './activities';
import { activitiesIn } from './terms';
import { EVENTS, type Arc, type StoryRecord, type StoryKind } from './types';
import type { Simulation } from './sim';

/**
 * Story sifting.
 *
 * The chronicle records everything that happens; almost none of it is a story.
 * This module keeps a second, structured log and runs pattern queries over it
 * looking for episodes that have a shape - a person who was vindicated, a rule
 * that was broken and then avenged, a prophet who was wrong for long enough that
 * his congregation left. Matches are scored and the best ones become the Saga,
 * which is the actual narrative of a run as distinct from its transcript.
 *
 * The technique is from Ryan, Mateas and Wardrip-Fruin. The detection has to be
 * exhaustive and deterministic, which is why it is all here and none of it is a
 * language model; the telling is the part a model is good at.
 */

const LOG_LIMIT = 3000;
/** Only look at the recent past, so the sifter's cost does not grow with the run. */
const WINDOW = days(30);

export function record(sim: Simulation, kind: StoryKind, fields: Omit<StoryRecord, 'id' | 'tick' | 'kind'>): void {
  sim.story.push({ id: nextId('sr'), tick: sim.tick, kind, ...fields });
  if (sim.story.length > LOG_LIMIT) sim.story.shift();
}

/** What a pattern hands back before scoring and identity are attached. */
type Candidate = Pick<Arc, 'tick' | 'participants' | 'records' | 'title' | 'summary'> & {
  /**
   * An explicit deduplication key, for patterns whose supporting records carry
   * lineages that are incidental to the episode. Without it a feud is keyed by
   * whichever quarrel happened to be in the recent window, so the same killing
   * is told again every time that window slides.
   */
  key?: string;
};

interface Pattern {
  kind: Arc['pattern'];
  /** How much this shape is worth as a story, before the specifics are weighed. */
  weight: number;
  find(sim: Simulation, log: StoryRecord[]): Candidate[];
}

const PATTERNS: Pattern[] = [
  // ---------------------------------------------------------------- martyr
  {
    kind: 'martyr',
    weight: 3.4,
    find(_sim, log) {
      const out: Candidate[] = [];
      for (const breaking of log.filter((r) => r.kind === 'transgression')) {
        const death = log.find(
          (r) =>
            r.kind === 'death' &&
            r.actor === breaking.actor &&
            r.tick > breaking.tick &&
            r.tick - breaking.tick < days(3.5),
        );
        if (!death) continue;
        out.push({
          tick: death.tick,
          participants: [breaking.actor!],
          records: [breaking, death],
          title: `${breaking.actorName} and the rule`,
          summary:
            `${breaking.actorName} ${breaking.detail} in front of everyone, which was forbidden. ` +
            `${capitalise(within(death.tick - breaking.tick))} later ${breaking.actorName} was dead. ` +
            `Nobody has broken that rule since.`,
        });
      }
      return out;
    },
  },

  // ----------------------------------------------------------- vindication
  {
    kind: 'vindication',
    weight: 2.6,
    find(sim, log) {
      const out: Candidate[] = [];
      for (const born of log.filter((r) => r.kind === 'belief_formed')) {
        if (!born.lineage) continue;
        const spread = log.filter(
          (r) => r.kind === 'conversion' && r.lineage === born.lineage && r.tick > born.tick,
        );
        if (spread.length < 3) continue;
        const last = spread[spread.length - 1];
        const span = last.tick - born.tick;

        /**
         * Two independent facts about a spread, told as two sentences: how fast
         * it went, and how far it got. Banding them separately is what stops a
         * run of these reading as the same sentence eight times - four
         * vindications in one era used to close with the identical clause,
         * because a village of forty converts sixteen to twenty people whenever
         * an idea takes at all, and one threshold at eight could not tell those
         * apart. The bands are on *share of the living*, not on a raw count, so
         * they keep meaning the same thing as the village grows.
         */
        const share = spread.length / Math.max(1, sim.living.length);
        const perDay = spread.length / Math.max(1, span / TICKS_PER_DAY);
        const pace =
          perDay >= 4
            ? `It went round the village in ${within(span)}.`
            : perDay >= 1.2
              ? `Over ${within(span)}, ${spread.length} others came round to it.`
              : `It took ${within(span)} and ${spread.length} conversations, one at a time.`;
        const close =
          share >= 0.75
            ? 'By the end there was nobody left saying otherwise.'
            : share >= 0.45
              ? 'More of them hold it now than do not.'
              : share >= 0.2
                ? 'It had stopped being one idea in one head.'
                : 'Enough of them took it up that it outlived the argument.';

        out.push({
          tick: last.tick,
          participants: [born.actor!, ...spread.map((s) => s.subject!).filter(Boolean)],
          records: [born, ...spread],
          title: `What ${born.actorName} worked out`,
          summary: `${born.actorName} decided that ${born.detail} ${pace} ${close}`,
        });
      }
      return out;
    },
  },

  // --------------------------------------------------------- false prophet
  {
    kind: 'false_prophet',
    weight: 3.0,
    find(_sim, log) {
      const out: Candidate[] = [];
      for (const revelation of log.filter((r) => r.kind === 'revelation')) {
        const collapse = log.find(
          (r) =>
            (r.kind === 'schism' || r.kind === 'faith_lost') &&
            r.religionId === revelation.religionId &&
            r.tick > revelation.tick &&
            r.tick - revelation.tick < days(20),
        );
        if (!collapse) continue;
        out.push({
          tick: collapse.tick,
          participants: [revelation.actor!],
          records: [revelation, collapse],
          title: `${revelation.actorName} was believed`,
          summary:
            `${revelation.actorName} told them that ${revelation.detail} ` +
            `${capitalise(within(collapse.tick - revelation.tick))} later, ${collapse.detail}`,
        });
      }
      return out;
    },
  },

  // ---------------------------------------------------------------- heresy
  {
    kind: 'heresy',
    weight: 2.8,
    find(_sim, log) {
      const out: Candidate[] = [];
      for (const schism of log.filter((r) => r.kind === 'schism')) {
        out.push({
          tick: schism.tick,
          participants: schism.actor ? [schism.actor] : [],
          records: [schism],
          title: schism.title ?? 'A parting',
          summary: schism.detail,
        });
      }
      return out;
    },
  },

  // -------------------------------------------------------------- apostasy
  {
    kind: 'apostasy',
    weight: 2.2,
    find(_sim, log) {
      const out: Candidate[] = [];
      for (const lost of log.filter((r) => r.kind === 'belief_lost')) {
        const born = log.find(
          (r) => r.kind === 'belief_formed' && r.lineage === lost.lineage && r.tick < lost.tick,
        );
        if (!born || lost.tick - born.tick < days(6)) continue;
        out.push({
          tick: lost.tick,
          participants: [lost.actor!],
          records: [born, lost],
          title: `${lost.actorName} stops`,
          summary:
            `For ${within(lost.tick - born.tick)} they held that ${born.detail} ` +
            `${lost.actorName} does not any more. Nothing happened; that was the problem.`,
        });
      }
      return out;
    },
  },

  // --------------------------------------------------------- the long silence
  {
    kind: 'long_silence',
    weight: 2.9,
    find(sim) {
      const out: Candidate[] = [];
      for (const religion of sim.religions.values()) {
        if (religion.ritesPerformed < 6) continue;
        const lineage = religion.doctrine[0];
        const holder = sim.living.find((a) => a.beliefs.some((b) => b.lineage === lineage));
        const belief = holder?.beliefs.find((b) => b.lineage === lineage);
        if (!belief || belief.misses < belief.hits * 2 || belief.misses < 6) continue;
        out.push({
          tick: sim.tick,
          participants: religion.adherents.slice(0, 4),
          records: [],
          title: `${religion.name} keep going`,
          summary:
            `${religion.name} have ${ACTIVITIES[activitiesIn(belief.subject)[0] ?? 'kneel'].verb} ${religion.ritesPerformed} times now, ` +
            `expecting ${EVENTS[belief.outcome].label.toLowerCase()}. ` +
            `It has come ${belief.hits} times and not come ${belief.misses}. They have not stopped.`,
        });
      }
      return out;
    },
  },

  // ------------------------------------------------------------ a new place
  {
    kind: 'ground_closed',
    weight: 2.4,
    find(_sim, log) {
      return log
        .filter((r) => r.kind === 'structure')
        .map((r) => ({
          tick: r.tick,
          participants: [],
          records: [r],
          title: r.title ?? 'A place is made',
          summary: r.detail,
        }));
    },
  },

  // ------------------------------------------------------------------ feud
  {
    kind: 'feud',
    weight: 3.6,
    find(_sim, log) {
      const out: Candidate[] = [];
      for (const killing of log.filter((r) => r.kind === 'mob')) {
        const before = log.filter(
          (r) => r.kind === 'quarrel' && (r.actor === killing.actor || r.subject === killing.actor),
        );
        out.push({
          // Keyed on the killing itself. It is the episode; the quarrels are
          // context, and which of them are still in the window is not.
          key: `mob:${killing.id}`,
          tick: killing.tick,
          participants: [killing.actor!],
          records: [...before.slice(-3), killing],
          title: killing.title ?? 'A killing',
          summary: before.length
            ? `${killing.actorName} had been arguing with them for ${within(killing.tick - before[0].tick)}. ${killing.detail}`
            : killing.detail,
        });
      }
      return out;
    },
  },

  // ------------------------------------------------------------- the decoy
  {
    kind: 'decoy_answered',
    weight: 4.0,
    find(_sim, log) {
      return log
        .filter((r) => r.kind === 'decoy_struck')
        .map((r) => ({
          tick: r.tick,
          participants: [],
          records: [r],
          title: 'It went to the figure',
          summary: r.detail,
        }));
    },
  },
];

/**
 * Find the episodes, score them, and keep the ones worth telling. Runs on a slow
 * cycle over a bounded window, and never re-tells an arc it has already told.
 */
export function sift(sim: Simulation): void {
  const log = sim.story.filter((r) => sim.tick - r.tick < WINDOW);
  if (log.length < 4) return;

  const found: Arc[] = [];
  for (const pattern of PATTERNS) {
    for (const candidate of pattern.find(sim, log)) {
      // Keyed on the idea and the people, not the moment, so an episode about
      // one belief is told once rather than every time it grows.
      const subject =
        candidate.key ??
        candidate.records.find((r) => r.lineage)?.lineage ??
        candidate.participants.slice(0, 2).join(',');
      const key = `${pattern.kind}:${subject}`;
      if (sim.toldArcs.has(key)) continue;

      // People involved, how long it took, and whether the player's hand was in it.
      const people = 1 + Math.log(1 + candidate.participants.length);
      const span = 1 + Math.min(1, (candidate.records.length ? spanOf(candidate.records) : 0) / days(15));
      const divine = candidate.records.some((r) => r.divine) ? 1.35 : 1;
      // A saga made of eight consecutive vindications is a list, not a history.
      const recent = sim.saga.slice(-6).filter((a) => a.pattern === pattern.kind).length;
      const variety = 1 / (1 + recent * 0.9);
      found.push({
        ...candidate,
        id: nextId('arc'),
        pattern: pattern.kind,
        score: pattern.weight * people * span * divine * variety,
        key,
      });
    }
  }

  if (!found.length) return;
  found.sort((a, b) => b.score - a.score);

  // One arc per pass. The Saga should read like a history, not a firehose.
  const best = found[0];
  sim.toldArcs.add(best.key);
  sim.saga.push(best);
  if (sim.saga.length > 40) sim.saga.shift();
  sim.note('faith', `— ${best.title} —`);
  sim.llm?.narrateArc(best);
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function spanOf(records: StoryRecord[]): number {
  const ticks = records.map((r) => r.tick);
  return Math.max(...ticks) - Math.min(...ticks);
}

/** Ticks as the villagers would reckon them: days and seasons, not numbers. */
function within(ticks: number): string {
  const days = Math.max(1, Math.round(ticks / TICKS_PER_DAY));
  if (days < 2) return 'a day';
  if (days < 12) return `${days} days`;
  const seasons = Math.round(days / 3);
  return seasons <= 1 ? 'a season' : `${seasons} seasons`;
}
