import { clamp01 } from './rng';
import type { Agent } from './types';

/**
 * Who believes whom.
 *
 * Trust here is directed and earned two ways. The cheap way is warmth: people
 * who get on believe each other a little more. The way that matters is track
 * record, seen from the listener's side - when a rule somebody passed on is
 * borne out in *my* life, I believe the next thing they tell me; when it fails
 * me, I believe them less. That is epistemic vigilance (Sperber et al. 2010):
 * people do not believe whoever is warm, they believe whoever has been right
 * about things they could check. It is also what lets one reliable elder carry
 * a village and one unlucky braggart carry nobody.
 *
 * Nothing here is consulted for what is *true*. A teller whose rule happened to
 * coincide twice with the listener's luck is trusted exactly as much as one who
 * was right for a reason - which is how superstition rides on credibility.
 */

/** Parent, child, or sharing a parent. */
export function kin(a: Agent, b: Agent): boolean {
  if (a.parentIds.includes(b.id) || b.parentIds.includes(a.id)) return true;
  return a.parentIds.some((p) => b.parentIds.includes(p));
}

/** Under one roof. */
export function housemates(a: Agent, b: Agent): boolean {
  return a.homeId !== null && a.homeId === b.homeId;
}

/**
 * Where trust starts before anybody has been proved right or wrong. Family
 * high; otherwise low, raised by knowing somebody - and living under one roof
 * a little. (Not much: the whole founding village sleeps in one hall, and
 * that does not make forty people a household.)
 */
export function baseTrust(listener: Agent, speaker: Agent): number {
  if (kin(listener, speaker)) return 0.72;
  const known = listener.familiar?.[speaker.id] ?? 0;
  return 0.32 + known * 0.3 + (housemates(listener, speaker) ? 0.08 : 0);
}

/** How far `listener` believes `speaker`, 0..1. Ill feeling takes it down. */
export function trustIn(listener: Agent, speaker: Agent): number {
  const held = listener.trust?.[speaker.id];
  const base = held ?? baseTrust(listener, speaker);
  return clamp01(base - (listener.grudges[speaker.id] ?? 0) * 0.5);
}

/** Move one person's trust in another. */
export function nudgeTrust(listener: Agent, speakerId: string, d: number, base?: number): void {
  if (!d || listener.id === speakerId) return;
  const map = (listener.trust ??= {});
  const from = map[speakerId] ?? base ?? 0.32;
  map[speakerId] = clamp01(from + d * (d > 0 ? 1 - from : from) * 2);
}

/**
 * A meeting. Familiarity grows whatever happened; warmth and ill feeling move
 * trust, a little - most of trust is earned elsewhere.
 */
export function met(a: Agent, b: Agent, affinity: number, enmity: number): void {
  const known = (a.familiar ??= {});
  known[b.id] = clamp01((known[b.id] ?? 0) + 0.02);
  const d = affinity * 0.025 - enmity * 0.05;
  if (Math.abs(d) > 0.0005) nudgeTrust(a, b.id, d, baseTrust(a, b));
}

/**
 * Something somebody told them has just been borne out, or let them down, in
 * their own life. This is the main road to believing someone.
 */
export function credit(
  listener: Agent,
  speakerId: string | undefined,
  right: boolean,
  strength: number,
  people: readonly Agent[],
): void {
  if (!speakerId || speakerId === listener.id) return;
  // Starting from where trust stood, which for a pair with no history yet is
  // the default for that pair - a parent's track record starts from a parent's.
  let base: number | undefined;
  if (listener.trust?.[speakerId] === undefined) {
    const speaker = people.find((p) => p.id === speakerId);
    base = speaker ? baseTrust(listener, speaker) : undefined;
  }
  nudgeTrust(listener, speakerId, (right ? 0.06 : -0.045) * clamp01(strength + 0.2), base);
}

/** Drop the dead and the forgotten so the maps stay the size of a village. */
export function forgetPeople(agent: Agent, alive: (id: string) => boolean): void {
  for (const map of [agent.trust, agent.familiar]) {
    if (!map) continue;
    for (const id in map) if (!alive(id)) delete map[id];
  }
}
