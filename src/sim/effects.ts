import { clamp, clamp01 } from './rng';
import { thin } from './hunting';
import type { Simulation } from './sim';
import type {
  ActionKind,
  ActivityId,
  ChronicleKind,
  EventKind,
  Feeling,
  Needs,
  StoryKind,
  StoryRecord,
  Vec,
} from './types';

/**
 * What changed, as data.
 *
 * Deciding and mutating are different jobs. Everything that decides something -
 * which action to take, what one tick of that action accomplishes, what two
 * people did to each other when they met - returns a list of these and touches
 * nothing. One reducer at the end of the turn applies them.
 *
 * The point is not purity for its own sake. It is that a decision function you
 * can call without consequences is a decision function you can test, replay,
 * show to the player, and reason about; and that the hot loop stays plainly
 * imperative in exactly one place instead of in forty.
 *
 * The vocabulary is deliberately small and generic. There is no effect named
 * after a kind of interaction, because that would put the thing this whole
 * design is trying to remove back in through a side door.
 */

export type Effect =
  /** A bodily need moves. */
  | { t: 'need'; who: string; need: keyof Needs; d: number }
  /** A scalar on a person moves. */
  | { t: 'stat'; who: string; stat: Stat; d: number }
  /** The communal pile. */
  | { t: 'store'; what: 'wood' | 'grain' | 'meat'; d: number }
  /** A running total the panels read. */
  | { t: 'tally'; what: 'harvests'; d: number }
  /** The ground itself. */
  | { t: 'tile'; pos: Vec; field: 'food' | 'timber' | 'moisture' | 'scorch'; d: number }
  /** Something standing on the ground. */
  | {
      t: 'site';
      id: string;
      stock?: number;
      size?: number;
      /** Absolute, for the cases where the new value is not a delta of the old. */
      stockTo?: number;
      sizeTo?: number;
      tended?: boolean;
    }
  /**
   * Do a thing, in the circumstances it is actually being done in. This is the
   * one effect that fans out: it goes through `perform`, which stamps the
   * occasion and is the only way an act becomes evidence.
   */
  | { t: 'do'; who: string; activity: ActivityId; deliberate: boolean }
  /** Head somewhere. `null` means "you have arrived". */
  | { t: 'go'; who: string; to: Vec | null }
  /** Give up on the current action; something else will be chosen next turn. */
  | { t: 'stop'; who: string }
  | { t: 'feel'; who: string; kind: Feeling; ticks: number }
  | { t: 'say'; who: string; text: string; ticks: number }
  | { t: 'grudge'; who: string; at: string; d: number }
  /** Confidence in one specific belief moves, optionally counting as a hit. */
  | { t: 'sure'; who: string; belief: string; d: number; hit?: boolean }
  /**
   * An idea passes from one person to another. The copying, the structural
   * drift and the lineage bookkeeping stay in beliefs.ts; this only says that
   * it happened.
   */
  | { t: 'adopt'; from: string; to: string; belief: string; heat: number }
  /** A line drawn between two people for a moment. */
  | { t: 'thread'; from: Vec; to: Vec; colour: string; kind: 'convert' | 'news' | 'quarrel'; heat: number }
  | { t: 'note'; kind: ChronicleKind; text: string }
  | { t: 'tell'; kind: StoryKind; fields: Omit<StoryRecord, 'id' | 'tick' | 'kind'> }
  | { t: 'end'; who: string; cause: string }
  /**
   * Two of them come face to face. The whole encounter - both directions of the
   * field, both results, and the reading that gets written down - happens when
   * this is applied, which keeps the deciding side of the loop free of it.
   */
  | { t: 'meet'; a: string; b: string }
  /** Somebody carrying news has now told this person. */
  | { t: 'told'; who: string; to: string }
  /** They have run out of people who have not heard it. The urgency goes. */
  | { t: 'hush'; who: string }
  /**
   * A hunting or fishing trip starts waiting at the grounds (`kind` set), or
   * ends (`kind: null`). See hunting.ts.
   */
  | { t: 'trip'; who: string; kind: 'hunt' | 'fish' | null; patience?: number; caught?: boolean }
  /**
   * Something happens *to* somebody: a catch, an empty trip, an injury. Goes out
   * through `sim.emit` with `subjectId`, which is the road every outcome takes
   * into anybody's head.
   */
  | { t: 'outcome'; who: string; kind: EventKind; magnitude: number }
  /** Game or fish taken out of the ground around a spot, with a falloff. */
  | { t: 'thinning'; pos: Vec; field: 'game' | 'fish'; d: number }
  /** Remember the decision that was just made, for the inspector. Changes nothing. */
  | { t: 'weighed'; who: string; ranked: { kind: ActionKind; score: number }[] };

export type Stat = 'health' | 'mood' | 'devotion' | 'wood' | 'pressure';

/** Convenience for the common case of a single agent's scalar moving. */
export const need = (who: string, k: keyof Needs, d: number): Effect => ({ t: 'need', who, need: k, d });
export const stat = (who: string, s: Stat, d: number): Effect => ({ t: 'stat', who, stat: s, d });

/**
 * Apply everything, in order. The only place in the decision path that writes.
 *
 * Effects are applied as they come rather than being sorted or batched: order
 * inside one list is the order the decision meant, and lists from different
 * agents are already sequenced by the tick loop.
 */
export function applyEffects(sim: Simulation, effects: readonly Effect[]): void {
  for (const e of effects) apply(sim, e);
}

function apply(sim: Simulation, e: Effect): void {
  switch (e.t) {
    case 'need': {
      const a = sim.agentsById.get(e.who);
      if (a) a.needs[e.need] = clamp01(a.needs[e.need] + e.d);
      return;
    }

    case 'stat': {
      const a = sim.agentsById.get(e.who);
      if (!a) return;
      if (e.stat === 'mood') a.mood = clamp(a.mood + e.d, -1, 1);
      else if (e.stat === 'wood') a.wood = Math.max(0, a.wood + e.d);
      else a[e.stat] = clamp01(a[e.stat] + e.d);
      return;
    }

    case 'store':
      sim.store[e.what] = Math.max(0, sim.store[e.what] + e.d);
      return;

    case 'tally':
      sim.harvests += e.d;
      return;

    case 'tile': {
      const tile = sim.world.atPos(e.pos);
      if (tile) tile[e.field] = clamp01(tile[e.field] + e.d);
      return;
    }

    case 'site': {
      const site = sim.structures.find((s) => s.id === e.id);
      if (!site) return;
      if (e.stock !== undefined) site.stock = Math.max(0, site.stock + e.stock);
      if (e.size !== undefined) site.size = Math.max(0, site.size + e.size);
      if (e.stockTo !== undefined) site.stock = Math.max(0, e.stockTo);
      if (e.sizeTo !== undefined) site.size = Math.max(0, e.sizeTo);
      if (e.tended) site.lastTended = sim.tick;
      return;
    }

    case 'do': {
      const a = sim.agentsById.get(e.who);
      if (a?.alive) sim.perform(a, e.activity, e.deliberate);
      return;
    }

    case 'go': {
      const a = sim.agentsById.get(e.who);
      if (a) a.target = e.to ? { ...e.to } : null;
      return;
    }

    case 'stop': {
      const a = sim.agentsById.get(e.who);
      if (!a) return;
      a.action = 'idle';
      a.target = null;
      a.commitUntil = 0;
      return;
    }

    case 'feel': {
      const a = sim.agentsById.get(e.who);
      if (a) a.feel = { kind: e.kind, until: sim.tick + e.ticks };
      return;
    }

    case 'say': {
      const a = sim.agentsById.get(e.who);
      if (a) a.says = { text: e.text, until: sim.tick + e.ticks };
      return;
    }

    case 'grudge': {
      const a = sim.agentsById.get(e.who);
      if (!a) return;
      const next = clamp01((a.grudges[e.at] ?? 0) + e.d);
      if (next <= 0) delete a.grudges[e.at];
      else a.grudges[e.at] = next;
      return;
    }

    case 'sure': {
      const a = sim.agentsById.get(e.who);
      const b = a?.beliefs.find((x) => x.id === e.belief);
      if (!b) return;
      // Movement is proportional to the room left, so nothing saturates hard.
      b.confidence = clamp01(b.confidence + e.d * (e.d > 0 ? 1 - b.confidence : b.confidence));
      if (e.hit !== undefined) {
        if (e.hit) b.hits += 1;
        else b.misses += 1;
        b.lastReinforced = sim.tick;
      }
      return;
    }

    case 'adopt': {
      const from = sim.agentsById.get(e.from);
      const to = sim.agentsById.get(e.to);
      const belief = from?.beliefs.find((x) => x.id === e.belief);
      if (!from || !to || !belief) return;
      sim.spreadBelief(from, to, belief, e.heat);
      return;
    }

    case 'thread':
      sim.links.push({
        from: { ...e.from },
        to: { ...e.to },
        born: sim.tick,
        colour: e.colour,
        kind: e.kind,
        heat: e.heat,
      });
      return;

    case 'note':
      sim.note(e.kind, e.text);
      return;

    case 'tell':
      sim.recordStory(e.kind, e.fields);
      return;

    case 'end': {
      const a = sim.agentsById.get(e.who);
      if (a?.alive) sim.killAgent(a, e.cause);
      return;
    }

    case 'meet': {
      const a = sim.agentsById.get(e.a);
      const b = sim.agentsById.get(e.b);
      if (a?.alive && b?.alive) sim.resolveMeeting(a, b);
      return;
    }

    case 'told': {
      const a = sim.agentsById.get(e.who);
      if (a?.news && !a.news.told.includes(e.to)) a.news.told.push(e.to);
      return;
    }

    case 'hush': {
      const a = sim.agentsById.get(e.who);
      if (a) a.news = null;
      return;
    }

    case 'trip': {
      const a = sim.agentsById.get(e.who);
      if (!a) return;
      const last = a.trip?.last ?? -Infinity;
      const caught = a.trip?.caught ?? true;
      a.trip =
        e.kind === null
          ? { kind: null, arrived: null, patience: 0, last: sim.tick, caught: e.caught ?? false }
          : { kind: e.kind, arrived: sim.tick, patience: e.patience ?? 0, last, caught };
      return;
    }

    case 'outcome': {
      const a = sim.agentsById.get(e.who);
      if (a?.alive) sim.emit(e.kind, a.pos, 2, e.magnitude, false, a.id);
      return;
    }

    case 'thinning':
      thin(sim.world, e.pos, e.field, e.d);
      return;

    case 'weighed': {
      const a = sim.agentsById.get(e.who);
      if (a) a.deliberation = e.ranked;
      return;
    }
  }
}
