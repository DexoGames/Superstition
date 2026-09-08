import { sameTerm } from './terms';
import { perDay } from './time';
import type { Agent, Belief } from './types';

/**
 * Incompatibility, as a predicate.
 *
 * What used to be here as well - argument, taking offence at a broken rule, a
 * village turning on somebody - has gone to interaction.ts, where it is not four
 * things any more. What is left is the part that was always a *vocabulary* item
 * rather than an interaction type: the question of whether two convictions can
 * both be held, which is a fact about beliefs and not about people meeting.
 *
 * Contradiction here is not disagreement about facts - both parties have exactly
 * the same evidence. It is disagreement about what the evidence meant, which is
 * why it does not resolve, and why it curdles.
 */

/** Two beliefs about the same thing that cannot both be kept. */
export function contradicts(a: Belief, b: Belief): boolean {
  if (!sameTerm(a.subject, b.subject)) return false;
  if (a.mode !== b.mode) return true;
  // The same rite credited to rival gods is its own kind of quarrel.
  if (a.deityId && b.deityId && a.deityId !== b.deityId) return true;
  return false;
}

/** Every pair of incompatible convictions these two are holding. */
export function quarrels(a: Agent, b: Agent): [Belief, Belief][] {
  const out: [Belief, Belief][] = [];
  for (const mine of a.beliefs) {
    if (mine.confidence < 0.3) continue;
    for (const theirs of b.beliefs) {
      if (theirs.confidence < 0.3) continue;
      if (contradicts(mine, theirs)) out.push([mine, theirs]);
    }
  }
  return out;
}

/** Grudges fade if nothing feeds them. Slowly. */
export function coolOff(agent: Agent): void {
  for (const id of Object.keys(agent.grudges)) {
    const next = agent.grudges[id] - perDay(0.016);
    if (next <= 0) delete agent.grudges[id];
    else agent.grudges[id] = next;
  }
}

/**
 * Whether these two will stand near each other any more.
 *
 * Read by the panels and by movement, where it is a physical repulsion rather
 * than a filter on who is allowed to talk to whom - so a feud partitions the
 * village on the ground, and the two halves stop hearing each other because they
 * are not in the same place, not because a rule said they could not be.
 */
export function avoids(a: Agent, b: Agent): boolean {
  return (a.grudges[b.id] ?? 0) > 0.5;
}
