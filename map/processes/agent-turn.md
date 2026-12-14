---
type: process
universe: live
status: verified
verified: 2026-12-13 · main @ 2417f5e + working tree
consumes: [../objects/agent/action.md, ../objects/agent/needs-and-traits.md, ../objects/agent/vesk.md, ../objects/world/structure.md]
produces: [../objects/belief/action-record.md, ../objects/belief/experience.md, ../objects/runtime/effect.md]
---

# agent-turn

What one Vesk does this tick, and how doing it becomes evidence.

## Input → Movement → Output

Takes one living agent. Bodily upkeep, then score every action and take the best, then move, then one tick of doing it. Everything the deciding half produces is an [Effect](../objects/runtime/effect.md); the reducer at `agent.ts:171` is the only thing in the turn that writes. Produces an [ActionRecord](../objects/belief/action-record.md), increments the novelty tallies, and leaves a ranked scoring behind for the inspector.

## Why this shape

**An action is a value.** All three switches are gone; see [ActionDef](../objects/agent/action.md). `ACTIONS` is a mapped type over `ActionKind`, so the union and the table cannot drift apart.

**One score, one scale.** `decide` (`actions.ts:817`) scores everything and takes the max. There is no separate urgency pass and no interrupt list: critical needs simply score above 8, and 8 is `PREEMPT`, the point at which a pull breaks a commitment. Straying scores 1000, because somebody short of salts is not choosing anything any more.

**Commitment is a correctness mechanism**, and its exact shape matters. `choose` (`agent.ts:223`) renews the commitment when the same action is still best but **does not re-target**, because arriving somewhere sets `target` to `null` and that null is what the action reads to start doing the thing. Re-targeting on arrival means nobody ever finishes drinking; that mistake cost four villages in eight before it was found.

**Work is gated behind `spare` (`actions.ts:762`), not scored against needs.** It is a multiplier that collapses to zero as soon as any bodily need presses, so nobody chops wood while starving without anything having to forbid it.

**The routine is a weighting, not a schedule.** `during` (`actions.ts:754`) tilts scores toward work in the morning, the fields at midday, the fire in the evening. A hungry Vesk still eats at midnight.

**Faith is weighed against need, and the outcome is not hardcoded.** `acceptable` / `goodTarget` (`actions.ts:145`, `:116`) put `dreadOf` on one side and need on the other. A mild worry loses to thirst; a deep conviction does not.

**Avoidance is physical.** `move` (`agent.ts:270`) adds a repulsion away from anyone this Vesk holds a grudge above 0.6 against. A feud partitions the village on the ground rather than filtering a listener list, which is why two theologies can stop meeting.

**Belief bends the turn, visibly.** Before choosing, `daily` keeps first-thing and overdue rites. `decide` passes every score through `shape`, so rules take acts away and rites about work make them more wanted. `holding` and `refuse` turn a taken-away act into a balk or a wait instead of silence. After `setAction`, `onStart` puts a pre-task rite ahead of the work. While a rite or refusal is under way, `conductEffect` stands in for the action's own effect. See [conduct](../objects/agent/conduct.md).

**Settled agents do not re-decide every tick.** `choose` returns early when `settled` holds: still committed, doing real work (not idle/wander), no rite, wait or news, needs ≥0.3 and safety ≥0.5, and not this agent's staggered turn (`RECONSIDER = 3`, offset hashed from the id). Several per-tick caches sit under the turn for speed and must stay pure: `villageState` (`actions.ts`), `closedGround` and the per-agent `buildSite` (`structures.ts`), the `overdue` and `dreadOf` caches (`beliefs.ts`, the latter keyed by a signature of avoid beliefs, not the array, because `prune` reassigns it), and `sim.living`. `step()` sets `ctx.tick` first thing, so day memory never sees a stale clock.

**`perform()` is the single funnel** (`agent.ts:279`). Every act — work, rite, idle gesture — passes through it, and it is the only place activity, facets, region and `near` are recorded together. It also calls `drawnIn` (`interaction.ts:466`) and writes a record for everyone who falls in.

## Steps

1. Age, drain needs by `DRAIN`, apply warmth from shelter; vigour cost comes from `ACTIONS[action].vigour` — `agent.ts:139`.
2. Decay `pressure` — `agent.ts:119`.
3. Straying check: below `BRACK_BREAKING` they lose the thread and walk away — `agent.ts:181`.
4. `situationOf` — everything the scores read, gathered once — `actions.ts:759`.
5. `choose` → `decide` — score every action, take the best, respect or break the commitment — `agent.ts:224`.
6. `move` — grudge repulsion, then candidate steps that refuse water and closed ground — `agent.ts:270`.
7. `ACTIONS[action].effect(situation, arrived)` — returns effects; changes nothing.
8. `applyEffects` — the one write — `agent.ts:209`.
9. `gesture` and `transgress` — `agent.ts:464`, `:374`. Transgressing no longer dispatches anything: the act is performed in the open, and whoever holds that prohibition reads it off the field when they next come near (see [encounter](encounter.md)).

## If you change this

- **Hits:** survival across seeds (judge on 8–16, never one); the economy and taboo checks in `test/mechanisms.ts`; `WorldCanvas` poses, since `Agent.activity` is what `poseFor` (`Figure.ts:51`) reads. A new **activity** needs an entry in `ACTIVITIES` and a pose. A new **action** needs one value in `ACTIONS` and nothing else.
- **Does not hit:** [Deity](../objects/religion/deity.md) and [Religion](../objects/religion/religion.md) directly. An agent never founds a faith on its own turn — that happens in `updateFaiths` on its own cadence.

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/WorldCanvas.tsx` | reads — figure pose, activity icon, target line |
| `src/ui/AgentInspector.tsx` | reads — the ranked scores behind the current action |
| `src/ui/NowPanel.tsx` | reads — what the whole village is doing |

## See

- Objects: [ActionDef](../objects/agent/action.md), [Agent](../objects/agent/agent.md), [Effect](../objects/runtime/effect.md), [the Vesk](../objects/agent/vesk.md)
- Source: `src/sim/agent.ts:105`, `src/sim/actions.ts`
