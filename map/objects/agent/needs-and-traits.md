---
type: object
cluster: agent
universe: live
status: verified
verified: 2026-09-08 · main @ c838852 + working tree
entity: src/sim/types.ts
---

# Needs and Traits

What a Vesk wants (`Needs`, drains over time, drives every action choice) and how a Vesk is (`Traits`, fixed at birth, weights every judgement).

## Why this shape

**Needs are selected by urgency, not by priority order** — and there is no longer a needs pass at all. `urgency(value, threshold)` (`actions.ts:120`) is a term inside the score of every action that answers a need, and `decide` takes the maximum over all of them; a need competes with work on the same scale rather than being resolved first. An earlier fixed-priority version had brack at 0.31 preempting water at 0.10, and villages died of thirst beside a lake while walking to a mineral seep. The thresholds differ per need (water and food 0.26, warmth 0.3, brack 0.34) precisely so that "how bad is this, relative to what counts as bad for *this* need" is comparable across them.

**Work is gated behind needs by `spare` (`actions.ts:762`), not scored against them.** Chopping once scored 1.15 against foraging at 0.65, and the whole village cut wood while starving. `spare` collapses toward zero when any need presses, so work can only ever happen out of surplus.

**`vigour` is returned only by sleep.** That is what makes a hungry village unable to build, and it is why deficits produce behaviour rather than just a number going down.

Traits are all 0..1 and all read as multipliers, never as gates — `skepticism` makes a belief harder to form, never impossible.

## Shape

- `Needs`: `food`, `water`, `warmth`, `safety`, `social`, `brack` (mineral salts, cannot be synthesised), `vigour` (strength for work).
- `Traits`: `piety`, `skepticism`, `charisma`, `anxiety`, `imagination`, `conformity`.
- Drain rates and thresholds are **not** here — they live in `src/sim/species.ts`. See [vesk](vesk.md).

Citations: `src/sim/types.ts:192`, `:201`, `src/sim/agent.ts:204`, `:251`

## Connected to

- **owns:** nothing — both are plain value records on [Agent](agent.md).
- **owned-by:** [Agent](agent.md).
- **joins:** [the Vesk constants](vesk.md) — `DRAIN`, `SPENT`, `BRACK_LOW`, `BRACK_BREAKING` are the numbers these fields are compared against; the per-action vigour cost moved onto [ActionDef](action.md).
- **looks-like-but-is-not:** `Agent.mood`. Mood is an output — a running consequence of what has happened — not a need to be satisfied.

## If you change this

- **Hits:** the `urgency` terms in the scores that answer needs (`actions.ts:120`) and `spare` (`:762`) — a need that no score reads is a need nobody ever acts on; `DRAIN` (`species.ts:59`); `warmthAt` / `shelterFor` (`economy.ts:334`, `:234`) for warmth; the survival assertions in `test/mechanisms.ts`, which run 8–16 seeds because a single seed cannot distinguish a balance regression from RNG reshuffling.
- **Does not hit:** [Belief](../belief/belief.md) formation. Needs and traits change *what a Vesk does*, and doing is what gets recorded — but no need is ever an input to attribution. Faith reaches behaviour the other way, through `dreadOf` (`beliefs.ts:991`).

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/AgentInspector.tsx` | reads — need bars and trait readout |
| `src/ui/WorldCanvas.tsx` | reads — distress marks |

## See

- Source: `src/sim/types.ts:192`; acted on at `src/sim/agent.ts:204`
