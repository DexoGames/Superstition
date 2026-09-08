---
type: object
cluster: runtime
universe: live
status: verified
verified: 2026-09-08 · main @ c838852 + working tree
entity: src/sim/types.ts
---

# StatSample

A periodic snapshot of the village, taken every 25 ticks and kept as a rolling window of 600. The data behind the History graph.

## Why this shape

**Sampled, not derived on demand.** Belief prevalence at tick 3,000 cannot be recomputed later — the beliefs are gone. If it is not sampled it is lost, which is why this exists at all rather than the panel computing from live state.

**`lineages: Record<string, number>` is the interesting field.** It carries prevalence *per belief lineage* at each sample, so the History graph can show one idea rising while another dies — the shape of a theology over time rather than a single "how religious are they" number.

**The window is bounded and drops from the front** (`sim.ts:921`): 600 samples at `STAT_INTERVAL = 25` is 15,000 ticks, about six in-world years. Long runs lose their early history, and that is accepted rather than a bug.

## Shape

- `tick`, `population`, `believers`, `avgConfidence`, `religions`, `lineages: Record<string, number>`.
- `STAT_INTERVAL = 25` (`sim.ts:69`); capped at 600 (`sim.ts:921`).

Citations: `src/sim/types.ts:437`; written at `src/sim/sim.ts:897` (`sample`), `:913`, `:921`

## Connected to

- **owns:** nothing.
- **owned-by:** `Simulation.stats`.
- **joins:** [Belief](../belief/belief.md) by lineage key — by string only, so a lineage that has died still appears in old samples with no object to resolve to. That is intended: the graph must be able to show an idea that no longer exists.
- **looks-like-but-is-not:** `Simulation.beliefCensus()` (`sim.ts:965`), which computes the same kind of numbers for *now*. Census is live, samples are history.

## If you change this

- **Hits:** `Simulation.sample` (`sim.ts:1123`) and `History.tsx:28` (`sim.stats`), the only reader. A new field is `undefined` for every sample already taken in a running session, so the graph must tolerate gaps rather than assume the field.
- **Does not hit:** anything in the simulation. Pure output — nothing reads a sample back into behaviour.

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/History.tsx` | reads — the only consumer, rendered inside `SignsPanel` |

## See

- Source: `src/sim/types.ts:437`; written at `src/sim/sim.ts:897`
