import { dist } from './rng';
import { ACTIVITIES } from './activities';
import { readPressure } from './reading';
import { outcomeNoun } from './beliefs';
import { EVENTS, type Agent, type Vec } from './types';
import type { Simulation } from './sim';

/**
 * The significant present.
 *
 * The chronicle is a transcript: it records everything, and almost none of it
 * matters. The saga is a history: it only knows about things that are already
 * over. Between the two there was nothing at all telling you what is happening
 * *now* - which is a strange gap in a thing you are supposed to sit and watch.
 *
 * This module reads the live state of the village and returns the handful of
 * situations that are actually going on, ranked, each with somewhere to look. It
 * is derived on demand and nothing reads it back; like story.ts, it describes
 * and never causes. It is also the one place that is allowed to say what the
 * numbers mean, because saying so is its entire job.
 */

export type PulseKind =
  | 'gathering'
  | 'crowd'
  | 'waiting'
  | 'quarrel'
  | 'news'
  | 'straying'
  | 'weather'
  | 'hunger'
  | 'crisis'
  | 'rising'
  | 'work';

export interface Pulse {
  id: string;
  kind: PulseKind;
  /** 0..1. What to show first when there is only room for three. */
  weight: number;
  /** One line, present tense, plain. */
  text: string;
  /** Where to look, if there is anywhere. */
  pos: Vec | null;
  /** Who it is about, so clicking it can follow them. */
  who: string[];
}

const CAP = 8;

export function pulse(sim: Simulation): Pulse[] {
  const out: Pulse[] = [];
  const living = sim.living;
  if (!living.length) return out;

  // ---- a congregation on the move
  for (const religion of sim.religions.values()) {
    if (religion.riteState !== 'gathering') continue;
    const walking = religion.adherents
      .map((id) => sim.agentsById.get(id))
      .filter((a): a is Agent => Boolean(a?.alive) && a!.action === 'pilgrimage');
    if (!walking.length) continue;
    const arrived = walking.filter((a) => dist(a.pos, religion.holySite) < 3.2).length;
    out.push({
      id: `gather:${religion.id}`,
      kind: 'gathering',
      weight: 0.72 + Math.min(0.2, walking.length * 0.02),
      text:
        arrived >= 2
          ? `${arrived} of ${religion.name} are already at the high place. ${walking.length - arrived} more are still walking.`
          : `${walking.length} of ${religion.name} have put down what they were doing and started walking to the high place.`,
      pos: { ...religion.holySite },
      who: walking.map((a) => a.id),
    });
  }

  // ---- a village closing in on somebody
  for (const agent of living) {
    const line = readPressure(agent);
    if (!line) continue;
    const round = living.filter(
      (a) => a.id !== agent.id && (a.grudges[agent.id] ?? 0) > 0.3 && dist(a.pos, agent.pos) < 7,
    );
    out.push({
      id: `pressure:${agent.id}`,
      kind: 'crowd',
      weight: 0.8 + agent.pressure * 0.2,
      text: `${agent.name}: ${line}${round.length ? ` ${round.length} of them will not let it go.` : ''}`,
      pos: { ...agent.pos },
      who: [agent.id, ...round.map((a) => a.id)],
    });
  }

  // ---- somebody has done their part and is watching the sky
  // Only those waiting for something they *want*: a rite kept and its answer
  // due. Somebody who has just broken a rule is not "waiting for nothing", they
  // are dreading it, and that is drawn elsewhere.
  const hoped = (a: Agent) =>
    a.expectations.filter((e) => {
      if (EVENTS[e.outcome].valence <= 0) return false;
      const b = a.beliefs.find((x) => x.id === e.beliefId);
      return !!b && b.mode === 'do';
    });
  const waiting = living.filter((a) => hoped(a).length > 0);
  if (waiting.length >= 2) {
    const kinds = new Set(waiting.flatMap((a) => hoped(a).map((e) => e.outcome)));
    const wanted = [...kinds].slice(0, 2).map((k) => outcomeNoun(k)).join(' or ');
    out.push({
      id: 'waiting',
      kind: 'waiting',
      weight: 0.5 + Math.min(0.25, waiting.length * 0.03),
      text: `${waiting.length} of them have done their part and are waiting for ${wanted}. This is when an answer counts for the most.`,
      pos: centre(waiting),
      who: waiting.map((a) => a.id),
    });
  }

  // ---- an argument that is still going on
  for (let i = 0; i < sim.links.length; i++) {
    const link = sim.links[i];
    if (link.kind !== 'quarrel' || sim.tick - link.born > 24) continue;
    if (link.heat < 0.25) continue;
    out.push({
      id: `row:${i}:${link.born}`,
      kind: 'quarrel',
      weight: 0.45 + link.heat * 0.35,
      text: 'Two of them are standing too close and not agreeing.',
      pos: { x: (link.from.x + link.to.x) / 2, y: (link.from.y + link.to.y) / 2 },
      who: [],
    });
  }

  // ---- somebody who cannot keep it to themselves
  const carrying = living.filter((a) => a.news);
  for (const agent of carrying.slice(0, 2)) {
    const belief = agent.beliefs.find((b) => b.id === agent.news!.beliefId);
    out.push({
      id: `news:${agent.id}`,
      kind: 'news',
      weight: 0.55,
      text: belief
        ? `${agent.name} is going round telling people: ${sim.beliefClause(belief)}.`
        : `${agent.name} is looking for someone to tell.`,
      pos: { ...agent.pos },
      who: [agent.id],
    });
  }

  // ---- somebody walking out of the village
  for (const agent of living) {
    if (agent.strayingSince === null) continue;
    out.push({
      id: `stray:${agent.id}`,
      kind: 'straying',
      weight: 0.78,
      text: `${agent.name} has stopped answering and is walking away. The others are watching it happen.`,
      pos: { ...agent.pos },
      who: [agent.id],
    });
  }

  // ---- something in the sky, where it can be seen
  for (const event of sim.activeEvents) {
    if (sim.tick - event.born > 20) continue;
    const def = EVENTS[event.kind];
    if (def.ambiguity < 0.5 && Math.abs(def.valence) < 0.5) continue;
    const near = living.filter((a) => dist(a.pos, event.pos) < event.radius + 9);
    if (!near.length) continue;
    out.push({
      id: `sky:${event.id}`,
      kind: 'weather',
      weight: 0.6 + def.ambiguity * 0.25 + (event.divine ? 0.1 : 0),
      text: `${capitalise(def.phrase)} over ${sim.placeName(event.pos)}, and ${near.length} of them saw it.`,
      pos: { ...event.pos },
      who: near.map((a) => a.id),
    });
  }

  // ---- a crowd doing one thing
  const grouped = new Set<string>();
  for (const group of sim.groupActs) {
    if (sim.tick - group.born > 30 || group.members.length < 4) continue;
    if (grouped.has(group.activity)) continue;
    grouped.add(group.activity);
    out.push({
      id: `group:${group.activity}:${group.born}`,
      kind: 'work',
      // Deliberately low. People falling in with each other happens constantly
      // and is the *background* of this place, not its news.
      weight: 0.2 + group.members.length * 0.025,
      text: `${group.members.length} of them ${ACTIVITIES[group.activity].verb} together, because one of them started.`,
      pos: { ...group.centre },
      who: [],
    });
  }

  // ---- somebody the village has started to treat differently
  for (const agent of living) {
    if (agent.veneration < 0.32) continue;
    out.push({
      id: `rising:${agent.id}`,
      kind: 'rising',
      weight: 0.5 + agent.veneration * 0.3,
      text: `People are doing their rites in front of ${agent.name} now, rather than at the sky. Nobody has said why.`,
      pos: { ...agent.pos },
      who: [agent.id],
    });
  }

  // ---- the state of the village itself
  const hungry = living.filter((a) => a.needs.food < 0.3).length;
  if (hungry >= Math.max(3, living.length * 0.3)) {
    out.push({
      id: 'hunger',
      kind: 'hunger',
      weight: 0.68,
      text: `${hungry} of ${living.length} are going hungry. The granary holds ${sim.store.grain.toFixed(1)}.`,
      pos: { ...sim.village },
      who: [],
    });
  }

  if (sim.inCrisis) {
    out.push({
      id: 'crisis',
      kind: 'crisis',
      weight: 0.9,
      text: 'The rite has not kept them fed. Doctrine is loose, and what they settle on now is what they will keep.',
      pos: { ...sim.village },
      who: [],
    });
  }

  // At most two of any one kind, so eight lines are eight different things
  // rather than eight versions of whichever one happens most often.
  const perKind = new Map<PulseKind, number>();
  const varied: Pulse[] = [];
  for (const item of out.sort((a, b) => b.weight - a.weight)) {
    const seen = perKind.get(item.kind) ?? 0;
    if (seen >= 2) continue;
    perKind.set(item.kind, seen + 1);
    varied.push(item);
    if (varied.length >= CAP) break;
  }
  return varied;
}

function centre(agents: Agent[]): Vec {
  return agents.reduce(
    (acc, a) => ({ x: acc.x + a.pos.x / agents.length, y: acc.y + a.pos.y / agents.length }),
    { x: 0, y: 0 },
  );
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
