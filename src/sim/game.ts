import { clamp01 } from './rng';
import { days } from './time';
import { ACTIVITIES, ACTIVITY_IDS, FACETS, FACET_IDS } from './activities';
import { phraseOf, sameTerm, termKey } from './terms';
import { EVENTS, type EventKind, type Term } from './types';
import type { Simulation } from './sim';

/**
 * The game, laid over the simulation rather than built into it.
 *
 * In Observe mode none of this runs and the world is left alone. In Covenant
 * mode you are given something specific to make them believe, and the whole
 * apparatus - weather, reinforcement, gossip, rites - becomes the means.
 *
 * The objective is deliberately stated in their terms and not yours: you are not
 * asked to cause rain, you are asked to get them to *believe something about*
 * rain. There is no button for that. You can only arrange coincidences and wait.
 */

export type Mode = 'observe' | 'covenant';

export interface Covenant {
  id: string;
  /** The idea they must come to hold. */
  subject: Term;
  outcome: EventKind;
  mode: 'do' | 'avoid' | 'prevent';
  /** Share of the living who must hold it, and how sure they must be. */
  share: number;
  confidence: number;
  /** Set when it has been kept. */
  keptAt: number | null;
  bornTick: number;
}

export interface CovenantProgress {
  holders: number;
  believers: number;
  population: number;
  /** 0..1 toward the goal. */
  fraction: number;
  /** What the commandment asks for, in their words. */
  text: string;
}

/**
 * Commandments are drawn from what this village could plausibly arrive at - an
 * act they actually perform, a circumstance they are actually in - so the task is
 * hard but never impossible.
 */
export function makeCovenant(sim: Simulation, difficulty: number): Covenant {
  const rng = sim.rng;

  // Prefer things somebody has actually done; fall back to the whole vocabulary.
  const done = new Set<string>();
  for (const agent of sim.living) {
    for (const id of Object.keys(agent.experience.activities)) done.add(id);
  }
  const acts = [...done].length ? [...done] : ACTIVITY_IDS;
  const activity = rng.pick(acts) as (typeof ACTIVITY_IDS)[number];

  // Harder commandments name a circumstance too, which is far more work: you
  // have to catch them doing the thing at the right moment, repeatedly.
  const qualified = difficulty > 0 && rng.chance(0.35 + difficulty * 0.2);
  const subject: Term = qualified
    ? { t: 'all', terms: [{ t: 'act', activity }, { t: 'facet', facet: rng.pick(FACET_IDS) }] }
    : { t: 'act', activity };

  const good: EventKind[] = ['rain', 'sunbeam', 'rainbow', 'bounty', 'birth'];
  const bad: EventKind[] = ['lightning', 'storm', 'hail', 'blight', 'drought', 'frost'];
  const mode: Covenant['mode'] = rng.chance(0.55) ? 'do' : rng.chance(0.5) ? 'avoid' : 'prevent';
  const outcome = mode === 'do' ? rng.pick(good) : rng.pick(bad);

  return {
    id: `cov${sim.tick}`,
    subject,
    outcome,
    mode,
    share: 0.4 + Math.min(0.3, difficulty * 0.1),
    confidence: 0.45,
    keptAt: null,
    bornTick: sim.tick,
  };
}

/** How close they are to believing what you asked for. */
export function progressOf(sim: Simulation, covenant: Covenant): CovenantProgress {
  const population = Math.max(1, sim.living.length);
  let holders = 0;
  for (const agent of sim.living) {
    const held = agent.beliefs.some(
      (b) =>
        b.outcome === covenant.outcome &&
        b.mode === covenant.mode &&
        b.confidence >= covenant.confidence &&
        sameTerm(b.subject, covenant.subject),
    );
    if (held) holders += 1;
  }
  const believers = sim.living.filter((a) => a.beliefs.length > 0).length;

  return {
    holders,
    believers,
    population,
    fraction: clamp01(holders / population / covenant.share),
    text: covenantText(sim, covenant),
  };
}

export function covenantText(sim: Simulation, covenant: Covenant): string {
  const subject = phraseOf(covenant.subject, sim.termContext);
  const what = EVENTS[covenant.outcome].label.toLowerCase();
  switch (covenant.mode) {
    case 'avoid':
      return `${cap(subject)} draws ${what}.`;
    case 'prevent':
      return `${cap(subject)} keeps the ${what} off.`;
    default:
      return `${cap(subject)} brings ${what}.`;
  }
}

/** A plain-language nudge, so the task never feels arbitrary. */
export function covenantHint(covenant: Covenant): string {
  const acts = covenant.subject.t === 'all' ? covenant.subject.terms : [covenant.subject];
  const act = acts.find((t) => t.t === 'act');
  const facet = acts.find((t) => t.t === 'facet');
  const doing = act && act.t === 'act' ? ACTIVITIES[act.activity].gerund : 'what they do';
  const when = facet && facet.t === 'facet' ? ` ${FACETS[facet.facet].phrase}` : '';
  const what = EVENTS[covenant.outcome].label.toLowerCase();

  if (covenant.mode === 'prevent') {
    return `Watch for ${doing}${when}, then let nothing happen. They must come to feel the ${what} stays away because of it.`;
  }
  if (covenant.mode === 'avoid') {
    return `Watch for ${doing}${when}, and answer it with ${what}. Punish it often enough and they will stop.`;
  }
  return `Watch for ${doing}${when}, and answer it with ${what} while they are still near it.`;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * How much of the village credits *somebody* with what happens - regardless of
 * whether they have got you right. Being believed in is not the same as being
 * understood, and this measures only the first.
 */
export function godhood(sim: Simulation): { faith: number; named: number; total: number } {
  let named = 0;
  let total = 0;
  for (const agent of sim.living) {
    for (const belief of agent.beliefs) {
      if (belief.confidence < 0.3) continue;
      total += 1;
      if (belief.deityId) named += 1;
    }
  }
  const share = sim.living.length
    ? sim.living.filter((a) => a.beliefs.some((b) => b.deityId && b.confidence > 0.4)).length /
      sim.living.length
    : 0;
  return { faith: share, named, total };
}

export interface GameState {
  mode: Mode;
  covenant: Covenant | null;
  /** How many have been kept, which is also the difficulty. */
  kept: number;
  /** Set when the village dies out with a commandment outstanding. */
  lost: boolean;
  history: { text: string; keptAt: number }[];
}

export function newGame(mode: Mode): GameState {
  return { mode, covenant: null, kept: 0, lost: false, history: [] };
}

/** Runs once per tick when the game layer is on. */
export function updateGame(sim: Simulation): void {
  const game = sim.game;
  if (game.mode !== 'covenant') return;

  if (!game.covenant) {
    if (sim.tick < days(2) || sim.living.length < 4) return;
    game.covenant = makeCovenant(sim, game.kept);
    sim.note('divine', `A commandment: ${covenantText(sim, game.covenant)}`);
    return;
  }

  if (!sim.living.length) {
    game.lost = true;
    return;
  }

  if (sim.tick % days(0.2) !== 0) return;
  const progress = progressOf(sim, game.covenant);
  if (progress.fraction < 1) return;

  game.covenant.keptAt = sim.tick;
  game.kept += 1;
  game.history.push({ text: progress.text, keptAt: sim.tick });
  sim.note('faith', `It is kept: ${progress.text} They believe it because you made it so.`);
  sim.recordStory('commandment', {
    title: 'A thing they were made to believe',
    detail: `They came to hold that ${progress.text.toLowerCase()}`,
    divine: true,
  });
  game.covenant = null;
}

export { termKey };
