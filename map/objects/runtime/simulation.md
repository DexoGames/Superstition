---
type: object
cluster: runtime
universe: live
status: verified
verified: 2026-09-08 · main @ c838852 + working tree
entity: src/sim/sim.ts
---

# Simulation and SimParams

The whole world in one object: state, the tick loop, and the mutation methods everything else calls. The hub that twenty modules import.

## Why this shape

**It is a hub by design, and that is the tradeoff to understand before editing.** Almost every `src/sim/*` module imports `./sim` for the `Simulation` type and receives it as its first argument. That means: no module needs to thread ten parameters, any module can reach any state — and the import graph has cycles (`agent.ts` ↔ `sim.ts`, `religion.ts` ↔ `agent.ts`) that TypeScript tolerates because they are type-only or lazily resolved. Adding a *value* import in the wrong direction can turn a benign cycle into a runtime `undefined`.

**`tick` is the only clock.** Everything schedules on `tick % n` (see [the tick](../../processes/the-tick.md)), which is what makes a run reproducible from a seed.

**`living` is a filtered view, not a second list.** `agents` keeps the dead so that `agentsById` lookups from beliefs, grudges and story records still resolve after a death.

**`params` is a per-run copy of `DEFAULT_PARAMS`**, and one field is written at runtime: `superstitionRate` is multiplied by 1.6 while `inCrisis` (`sim.ts:357`). Crisis is therefore not a separate mode — it is a scalar the whole belief system is more sensitive under.

**`Simulation` is also the seam the decision modules talk through.** `actions.ts` and `interaction.ts` never import it for values, only for the type; what they need arrives as a context object (`encounterCtx`, `sim.ts:945`, the same pattern as `beliefContext`). The methods `resolveMeeting`, `perform`, `drawIn`, `spreadBelief` and `warmthAt` exist so the [Effect](effect.md) reducer has somewhere to dispatch to without those modules reaching back into the hub.

## Shape

- Identity: `seed`, `rng`, `tick`, `params`.
- World: `world`, `weather`, `village`, `structures`, `lastStrike`.
- People: `agents`, `agentsById`, `living` (view).
- Faith: `deities`, `religions`, `religionsFounded`.
- Output: `chronicle`, `story`, `saga`, `toldArcs`, `stats`, `scripture`, `activeEvents`, `motes`, `links`, `groupActs`.
- Game: `game`, `favour`, `shake`.
- Conflict: `lastKilling` (feeds the decaying `sated` term, no longer a cooldown), `killings` (watched by the test suite, since violence has no gate to assert on any more).
- `DEFAULT_PARAMS` (`sim.ts:72`): `superstitionRate` .13, `transmissionRate` .7, `attributionWindow` 40, `expectationWindow` 110, `congregationSize` 5, `populationCap` 44, `naturalEventRate` .055, `mutationRate` .08.
- Run constants (`sim.ts:67`–`:74`): `START_POPULATION` 22, `FAITH_INTERVAL` 40, `STAT_INTERVAL` 25, and the four fade windows.

Citations: `src/sim/sim.ts:70`, `:93`, `:220`, `:227`, `:704` (`encounterPass`), `:752` (`resolveMeeting`), `:816` (`pressurePass`), `:873` (`encounterCtx`)

## Connected to

- **owns:** everything. Nothing in the simulation outlives its `Simulation`.
- **owned-by:** `src/App.tsx`, which holds one and drives it.
- **joins:** every other object card.
- **looks-like-but-is-not:** [GameState](covenant.md). The game is laid *over* the simulation (`sim.game`) and is skipped entirely in Observe mode — it is not part of the world.

## If you change this

- **Hits:** potentially everything. Two specific traps: (1) **field order and call order change the RNG sequence.** Any edit that draws a different number of `rng` values reshuffles every seed, so a single-seed comparison against a previous run proves nothing — see `../../effects/CONTEXT.md`. (2) **`beliefContext()` / `makeContext()` (`sim.ts:1025`, `:1030`)** is the adapter `beliefs.ts` sees; a new field the belief engine needs must be added there too or it is invisible.
- **Does not hit:** `src/ui/Figure.ts` and `src/sim/sigil.ts`, which are pure renderers over primitives and take no `Simulation`.

## Surfaces

| Surface | Role |
|---|---|
| `src/App.tsx` | owns — one instance, `useSyncExternalStore` for React, `setInterval` clock, rAF render |
| every panel | reads |
| `test/mechanisms.ts` | constructs — with `resetIds()` per instance for replayable ids |

## See

- Source: `src/sim/sim.ts:80`; params at `src/sim/types.ts:473`
