---
type: object
cluster: belief
universe: live
status: verified
verified: 2026-09-08 · main @ c838852 + working tree
entity: src/sim/types.ts
---

# Experience — the novelty tallies

A lifetime count of what a Vesk has done, where, and in what circumstances. Not colour: it is the mechanism that decides who gets blamed for what.

## Why this shape

Familiarity is exculpatory. `novelty(count) = 1 / (1 + count / 22)` (`activities.ts:95`), and attribution weight is multiplied by it. A thing done ten thousand times is invisible as a cause; a thing done for the first time last night is glaring.

**`pairs` is the field that makes this work, and it exists because the map did not work without it.** With only per-activity and per-facet tallies, facet blame measured **0 out of 40**: everyone has lived through thousands of nights, so night is never novel to anyone. Keying `activity|facet` makes the *combination* the novel thing — a woodcutter has chopped wood ten thousand times and lived ten thousand nights, but has never chopped wood *at night*, so the night takes the blame. Measured after the fix: a veteran blames the bare act 17% of the time, a novice 67%.

`regions` is a plain `number[]` indexed by region id because there are exactly nine (`REGION_COUNT`, `context.ts:26`).

## Shape

- `activities: Partial<Record<ActivityId, number>>`
- `facets: Partial<Record<FacetId, number>>`
- `regions: number[]`
- `pairs: Partial<Record<string, number>>` — keyed `"activity|facet"`, read through `seenPair` (`beliefs.ts:130`)

Citations: `src/sim/types.ts:275`, `:285`, `src/sim/activities.ts:95`, `src/sim/beliefs.ts:98`, `:112`, `:297`

## Connected to

- **owns:** nothing.
- **owned-by:** [Agent](../agent/agent.md) `.experience`.
- **joins:** [ActionRecord](action-record.md) — every record increments these via `noteExperience`; [Term](term.md) — `noveltyOf(agent, term)` (`beliefs.ts:106`) scores a whole term through its leaves.
- **looks-like-but-is-not:** `Agent.habits`. Habits are a personal repertoire of idle gestures; experience is a count of everything.

## If you change this

- **Hits:** `noteExperience` (`beliefs.ts:106`) — the only writer; `readings()` (`beliefs.ts:106`, weights at `:300` and `:328`) — every attribution weight; `noveltyOf` (`:116`); `makeBelief` (`:485`), which uses it for `mci`; the novelty checks in `test/mechanisms.ts`. Also `makeAgent` (`agent.ts:41`) — it must initialise all four sub-fields or a newborn throws on its first act, and test stubs have to be completed to match.
- **Does not hit:** confirmation. Novelty decides what a belief is *about* at formation; it plays no part in whether an existing belief is confirmed or extinguished.

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/AgentInspector.tsx` | reads — the "why do they think this" indicators |
| `test/mechanisms.ts` | writes — the veteran/novice fixtures set tallies directly |

## See

- Source: `src/sim/types.ts:275`; scored at `src/sim/activities.ts:95`
