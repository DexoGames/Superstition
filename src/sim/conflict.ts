import { clamp01, dist } from './rng';
import { ACTIVITIES } from './activities';
import { activitiesIn } from './terms';
import { sameTerm } from './terms';
import type { ActivityId, Agent, Belief } from './types';
import type { Simulation } from './sim';

/**
 * What happens when two people believe incompatible things about the same act.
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

const grudgeBetween = (a: Agent, b: Agent) => (a.grudges[b.id] ?? 0);

function addGrudge(a: Agent, b: Agent, amount: number): void {
  a.grudges[b.id] = clamp01(grudgeBetween(a, b) + amount);
}

/**
 * An argument. Neither side is going to be persuaded by evidence, so what
 * decides it is conviction, charisma, and how many other people already agree.
 */
export function argue(sim: Simulation, a: Agent, b: Agent, pair: [Belief, Belief]): void {
  const [mine, theirs] = pair;

  const weight = (agent: Agent, belief: Belief) =>
    belief.confidence * (0.4 + agent.traits.charisma) * (1 - agent.traits.skepticism * 0.3);

  const mineWeight = weight(a, mine);
  const theirsWeight = weight(b, theirs);
  const total = mineWeight + theirsWeight;
  const winner = sim.rng.next() < mineWeight / total ? a : b;
  const loser = winner === a ? b : a;
  const losing = winner === a ? theirs : mine;

  losing.confidence = clamp01(losing.confidence * 0.86);
  a.mood = Math.max(-1, a.mood - 0.12);
  b.mood = Math.max(-1, b.mood - 0.12);
  a.feel = { kind: 'anger', until: sim.tick + 120 };
  b.feel = { kind: 'anger', until: sim.tick + 120 };

  // Ill feeling is asymmetric: losing an argument stings more than winning one.
  addGrudge(loser, winner, 0.16 + loser.traits.anxiety * 0.1);
  addGrudge(winner, loser, 0.07);

  sim.links.push({
    from: { ...a.pos },
    to: { ...b.pos },
    born: sim.tick,
    colour: '#b4574a',
    kind: 'quarrel',
  });

  sim.note(
    'belief',
    `${a.name} and ${b.name} fall out over it. ${winner.name} is the one still saying it afterwards.`,
  );
  sim.recordStory('quarrel', {
    actor: a.id,
    actorName: a.name,
    subject: b.id,
    subjectName: b.name,
    lineage: mine.lineage,
    detail: `${a.name} and ${b.name} argued about whether ${sim.beliefClause(mine)}.`,
  });
}

/**
 * Somebody has just done the forbidden thing in front of everyone. Whoever holds
 * that prohibition takes it personally.
 */
export function witnessTransgression(
  sim: Simulation,
  transgressor: Agent,
  activity: ActivityId,
): void {
  let witnesses = 0;
  for (const other of sim.agents) {
    if (!other.alive || other.id === transgressor.id) continue;
    if (dist(other.pos, transgressor.pos) > 7) continue;
    const holds = other.beliefs.some(
      (b) => b.mode === 'avoid' && b.confidence > 0.4 && activitiesIn(b.subject).includes(activity),
    );
    if (!holds) continue;
    addGrudge(other, transgressor, 0.25 + other.traits.piety * 0.3);
    other.feel = { kind: 'anger', until: sim.tick + 140 };
    witnesses += 1;
  }

  if (witnesses >= 2) {
    sim.note('belief', `${witnesses} of them saw ${transgressor.name} do it.`);
  }
  considerViolence(sim, transgressor, `${ACTIVITIES[activity].verb} where everyone could see`);
}

/**
 * A village turning on somebody.
 *
 * Gated behind three conditions at once - a crisis, real accumulated hostility,
 * and a specific provocation - so that it reads as a community coming apart
 * rather than as random murder. It is rare, and it should be.
 */
export function considerViolence(sim: Simulation, target: Agent, provocation: string): void {
  if (!sim.inCrisis || !target.alive) return;
  // A village small enough to be in trouble cannot afford to eat its own, and a
  // village that has just done this does not immediately do it again.
  if (sim.living.length < 9) return;
  if (sim.tick - sim.lastKilling < 3000) return;

  const mob = sim.living.filter(
    (a) => a.id !== target.id && grudgeBetween(a, target) > 0.65,
  );
  if (mob.length < 3) return;
  if (!sim.rng.chance(0.12 + mob.length * 0.05)) return;

  sim.note(
    'schism',
    `${mob.length} of them decide it is ${target.name}'s doing. ${target.name} had been ${provocation}.`,
  );
  sim.recordStory('mob', {
    actor: target.id,
    actorName: target.name,
    title: `What was done to ${target.name}`,
    detail:
      `${mob.length} of them decided the hard times were ${target.name}'s doing, ` +
      `and killed ${target.name} for it.`,
  });

  // Everything the victim denied is now beyond question. This is the grim part,
  // and it is the accurate part: killing somebody over a belief entrenches it.
  for (const believer of mob) {
    for (const belief of believer.beliefs) {
      const denied = target.beliefs.some((b) => contradicts(b, belief));
      if (!denied && belief.mode !== 'avoid') continue;
      belief.confidence = clamp01(belief.confidence + 0.3 * (1 - belief.confidence));
    }
    believer.grudges[target.id] = 0;
    believer.mood = Math.max(-1, believer.mood - 0.2);
  }

  sim.lastKilling = sim.tick;
  sim.killAgent(target, 'mob');
}

/** Grudges fade if nothing feeds them. Slowly. */
export function coolOff(agent: Agent): void {
  for (const id of Object.keys(agent.grudges)) {
    const next = agent.grudges[id] - 0.00008;
    if (next <= 0) delete agent.grudges[id];
    else agent.grudges[id] = next;
  }
}

/** Whether these two will even stand near each other any more. */
export function avoids(a: Agent, b: Agent): boolean {
  return grudgeBetween(a, b) > 0.5;
}
