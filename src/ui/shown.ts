import { ACTIONS } from '../sim/actions';
import { ACTIVITIES } from '../sim/activities';
import { dist } from '../sim/rng';
import { pulse, type Pulse } from '../sim/pulse';
import { PERSONAL_EVENTS, type ActionKind, type ActivityId, type Agent, type Vec } from '../sim/types';
import type { Simulation } from '../sim/sim';
import { BALK_TICKS } from './Figure';

/**
 * What belief looks like from the outside, as one line each.
 *
 * pulse.ts reads the state of the village; this reads the *conduct* of it - who
 * set off and turned back, who is going through a rite at the edge of the work,
 * who rounded on whom, who is quietly copying somebody - because that is where
 * superstition is visible without anybody saying a word. Every line here is a
 * description of what a figure on the map is doing right now, and clicking it
 * follows them. It decides nothing and nothing reads it back.
 */

export type ShownKind = 'balk' | 'rite' | 'scold' | 'copy' | 'unease';

export interface ShownPulse extends Omit<Pulse, 'kind'> {
  kind: Pulse['kind'] | ShownKind;
}

const CAP = 8;
/** How long after a balk it is still worth pointing at. */
const BALK_NEWS = BALK_TICKS * 3;

/** "going out after game", "cutting wood": what the rite is the preface to. */
function preface(then: ActionKind): string {
  const asAct = ACTIVITIES[then as ActivityId];
  return asAct ? asAct.gerund : ACTIONS[then]?.label ?? 'the work';
}

/** The nearest living Vesk to a point, for naming the ends of a line. */
function nearestTo(sim: Simulation, p: Vec, except?: string): Agent | null {
  let best: Agent | null = null;
  let bestD = 1.6;
  for (const a of sim.living) {
    if (a.id === except) continue;
    const d = dist(a.pos, p);
    if (d < bestD) {
      bestD = d;
      best = a;
    }
  }
  return best;
}

export function shownPulse(sim: Simulation): ShownPulse[] {
  const out: ShownPulse[] = [];

  for (const agent of sim.living) {
    // ---- set off, stopped, turned back
    const balk = agent.balked;
    if (balk && sim.tick - balk.tick >= 0 && sim.tick - balk.tick < BALK_NEWS) {
      const act = ACTIVITIES[balk.activity];
      out.push({
        id: `balk:${agent.id}:${balk.tick}`,
        kind: 'balk',
        weight: 0.66 - ((sim.tick - balk.tick) / BALK_NEWS) * 0.2,
        text: `${agent.name} set off ${act.gerund} near ${sim.placeName(agent.pos)}, stopped, and turned back.`,
        pos: { ...agent.pos },
        who: [agent.id],
      });
    }

    // ---- a rite at the edge of the work
    const rite = agent.rite;
    if (rite && rite.step < rite.acts.length && rite.until >= sim.tick) {
      const now = ACTIVITIES[rite.acts[Math.max(0, rite.step)]];
      const of = rite.acts.length > 1 ? ` (${rite.step + 1} of ${rite.acts.length})` : '';
      out.push({
        id: `rite:${agent.id}:${rite.beliefId}`,
        kind: 'rite',
        weight: 0.64,
        text: `${agent.name} is ${now.gerund}${of} at ${sim.placeName(agent.pos)} before ${preface(rite.then)}.`,
        pos: { ...agent.pos },
        who: [agent.id],
      });
    }

    // ---- something usual has not been done today
    if (agent.feel?.kind === 'unease' && agent.feel.until >= sim.tick) {
      out.push({
        id: `unease:${agent.id}`,
        kind: 'unease',
        weight: 0.42,
        text: `${agent.name} keeps stopping to look round, and cannot settle to anything.`,
        pos: { ...agent.pos },
        who: [agent.id],
      });
    }
  }

  // ---- lines between people that nobody spoke
  for (let i = 0; i < sim.links.length; i++) {
    const link = sim.links[i];
    if (link.kind !== 'scold' && link.kind !== 'copy') continue;
    if (sim.tick - link.born > 40) continue;
    const from = nearestTo(sim, link.from);
    const to = nearestTo(sim, link.to, from?.id);
    if (!from || !to) continue;
    if (link.kind === 'scold') {
      out.push({
        id: `scold:${i}:${link.born}`,
        kind: 'scold',
        weight: 0.7,
        text: `${from.name} rounds on ${to.name}${to.activity ? `, who was ${ACTIVITIES[to.activity].gerund}` : ''}.`,
        pos: { ...to.pos },
        who: [to.id, from.id],
      });
    } else {
      out.push({
        id: `copy:${i}:${link.born}`,
        kind: 'copy',
        weight: 0.5,
        text: `${to.name} is doing what ${from.name} does${from.activity ? `: ${ACTIVITIES[from.activity].gerund}` : ''}.`,
        pos: { ...to.pos },
        who: [to.id, from.id],
      });
    }
  }
  return out;
}

/**
 * The village's state and its conduct, ranked together.
 *
 * At most two of any one kind, so a morning when half the hunters turn back from
 * the woods does not push everything else off the list.
 */
export function livePulse(sim: Simulation): ShownPulse[] {
  const all: ShownPulse[] = [...pulse(sim).map((p) => personal(sim, p)), ...shownPulse(sim)];
  const perKind = new Map<string, number>();
  const varied: ShownPulse[] = [];
  for (const item of all.sort((a, b) => b.weight - a.weight)) {
    const seen = perKind.get(item.kind) ?? 0;
    if (seen >= 2) continue;
    perKind.set(item.kind, seen + 1);
    varied.push(item);
    if (varied.length >= CAP) break;
  }
  return varied;
}

/**
 * A hunt that came back empty, a catch, an injury: these happen to one Vesk,
 * not over a place, so the village did not all stand and watch. pulse() words
 * every event as a sign in the sky with a count of witnesses; for these, name
 * who it happened to and where, and nothing more.
 */
function personal(sim: Simulation, item: Pulse): ShownPulse {
  if (item.kind !== 'weather' || !item.id.startsWith('sky:')) return item;
  const event = sim.activeEvents.find((e) => `sky:${e.id}` === item.id);
  if (!event || !PERSONAL_EVENTS.has(event.kind)) return item;
  const who = event.subjectId ? sim.agentsById.get(event.subjectId) : null;
  const place = sim.placeName(event.pos);
  const text =
    event.kind === 'catch'
      ? `${who?.name ?? 'Someone'} came back from ${place} with meat.`
      : event.kind === 'empty'
        ? `${who?.name ?? 'Someone'} came back from ${place} with nothing.`
        : `${who?.name ?? 'Someone'} was hurt at the work near ${place}.`;
  return { ...item, text, weight: Math.min(item.weight, 0.6), who: who ? [who.id] : item.who };
}
