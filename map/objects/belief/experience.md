---
type: object
cluster: belief
universe: live
status: verified
verified: 2026-12-13 · main @ 2417f5e + working tree
entity: src/sim/types.ts
---

# Experience — the novelty tallies

A lifetime count of what a Vesk has done, where, and in what circumstances. Not colour: it is the mechanism that decides who gets blamed for what.

## Why this shape

Familiarity is exculpatory. `novelty(count) = 1 / (1 + count / 22)` (`activities.ts:95`), and attribution weight is multiplied by it. A thing done ten thousand times is invisible as a cause; a thing done for the first time last night is glaring.

**`pairs` is the field that makes this work, and it exists because the map did not work without it.** With only per-activity and per-facet tallies, facet blame measured **0 out of 40**: everyone has lived through thousands of nights, so night is never novel to anyone. Keying `activity|facet` makes the *combination* the novel thing — a woodcutter has chopped wood ten thousand times and lived ten thousand nights, but has never chopped wood *at night*, so the night takes the blame. Measured after the fix: a veteran blames the bare act 17% of the time, a novice 67%.

**`cues` extends novelty to every atom.** Parts of the day, moon phases, counts (`n:hunt:2`), firsts (`1:hum`) and skips (`k:hum`) are tallied in `cues`, along with `act|t:<part>` and `act|m:<phase>` pairs. They are counted per *bout*, not per beat — you were out at dusk once, not forty times because you swung an axe forty times — and skips are counted as days close (`closeDay`, `beliefs.ts:209`), so a day without the morning hum becomes ordinary to somebody who often goes without it. Conditional distinctiveness, `unusualFor` (`beliefs.ts:312`), reads these as 1 − P(circumstance | act).

Beside the tallies, `Agent.routine` (EMA of "did this act on a given day", rate 0.2) and `Agent.routineHour` (usual hour of day) define habits: at `routine ≥ 0.6`, an act not done by its usual hour is *overdue* and becomes a `skip` cue.

`regions` is a plain `number[]` indexed by region id because there are exactly nine (`REGION_COUNT`, `context.ts:26`).

## Shape

- `activities: Partial<Record<ActivityId, number>>`
- `facets: Partial<Record<FacetId, number>>`
- `regions: number[]`
- `pairs: Partial<Record<string, number>>` — keyed `"activity|facet"`
- `cues: Partial<Record<string, number>>` — keyed by term key (`t:dusk`, `m:full`, `n:hunt:2`, `1:hum`, `k:hum`, `o:<outcome>` for outcome habituation) and `act|t:<part>` / `act|m:<phase>`

Citations: `src/sim/types.ts:587`, `:617`, `src/sim/beliefs.ts:259`, `:312`, `:326`, `:346`

## Connected to

- **owns:** nothing.
- **owned-by:** [Agent](../agent/agent.md) `.experience`.
- **joins:** [ActionRecord](action-record.md) — every record increments these via `noteExperience`; [Term](term.md) — `noveltyOf(agent, term)` (`beliefs.ts:346`) scores a whole term through its leaves.
- **looks-like-but-is-not:** `Agent.habits`. Habits are a personal repertoire of idle gestures; experience is a count of everything.

## If you change this

- **Hits:** `noteExperience` (`beliefs.ts:259`) and `closeDay` (`:209`) — the only writers; `readings()` (`beliefs.ts:709`) — every attribution weight; `noveltyOf` (`:346`); `makeBelief` (`:1714`), which uses it for `mci`; the novelty checks in `test/mechanisms.ts`. Also `makeAgent` (`agent.ts:41`) — it must initialise all five sub-fields (and `routine`, `routineHour`, `today`) or a newborn throws on its first act, and test stubs have to be completed to match.
- **Does not hit:** confirmation. Novelty decides what a belief is *about* at formation; it plays no part in whether an existing belief is confirmed or extinguished.

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/AgentInspector.tsx` | reads — the "why do they think this" indicators |
| `test/mechanisms.ts` | writes — the veteran/novice fixtures set tallies directly |

## See

- Source: `src/sim/types.ts:587`; scored at `src/sim/beliefs.ts:326`
