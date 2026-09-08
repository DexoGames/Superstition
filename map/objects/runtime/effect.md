---
type: object
cluster: runtime
universe: live
status: verified
verified: 2026-09-08 · main @ c838852 + working tree
entity: src/sim/effects.ts
---

# Effect

What changed, as data. Returned by everything that decides; applied by one reducer.

## Why this shape

Deciding and mutating are different jobs. A decision function you can call without consequences is one you can test, replay, and show to the player — which is exactly what `Agent.deliberation` and the inspector's encounter readout are made of.

The vocabulary is deliberately small and **generic**. There is no effect named after a kind of interaction, because that would reintroduce through a side door the enumeration this architecture exists to remove. `grudge` and `sure` and `adopt`, never `argue` and `convert`.

Two variants fan out rather than writing a field, and they are the ones to know about:

- `do` → `perform` (`agent.ts:279`), the single funnel that stamps facets, region and `near`. Anything that changes agent state without going through it is invisible to belief formation forever.
- `meet` → `Simulation.resolveMeeting` (`sim.ts:752`), which runs a whole encounter. Meeting somebody is an effect, which is how `proselytise` can walk across the village and then have an entirely ordinary encounter without a second code path for it.

## Shape

- Around twenty variants, all `{ t: ... }`-tagged: `need` `stat` `store` `tally` `tile` `site` · `do` `go` `stop` · `feel` `say` · `grudge` `sure` `adopt` · `thread` `note` `tell` · `end` `meet` `told` `hush` `weighed`.
- `applyEffects(sim, effects)` (`effects.ts:106`) applies in order. Order within one list is the order the decision meant; lists from different agents are already sequenced by the tick loop.
- `site` carries both deltas (`stock`, `size`) and absolutes (`stockTo`, `sizeTo`), because some structure updates genuinely are not deltas of the old value.
- `weighed` writes `Agent.deliberation` and changes nothing else. It consumes no randomness, so it cannot shift a seeded run.

Citations: `src/sim/effects.ts:32`, `src/sim/effects.ts:106`, `src/sim/agent.ts:171`

## Connected to

- **owns:** nothing.
- **owned-by:** nobody — effects are values, created and consumed inside one turn.
- **joins:** [ActionDef](../agent/action.md) (`effect()` returns them), [encounter](../../processes/encounter.md) (`exchangeEffects`, `reckoning`, `drawnIn` return them).
- **looks-like-but-is-not:** a [StoryRecord](../story/story-record.md). A `tell` effect *creates* one; the record is output the sifter reads, the effect is a change being requested.

## If you change this

- **Hits:** every decision site. Adding a variant means adding a `case` — the switch is exhaustive over the union, so the compiler finds them all.
- **Does not hit:** determinism, by itself. The reducer draws no randomness; all of that stays in `exchangeEffects` (`interaction.ts:347`) and in `ActionDef.effect`.

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/*` | none — nothing in the UI constructs or reads an `Effect` |

## See

- Source: `src/sim/effects.ts`
