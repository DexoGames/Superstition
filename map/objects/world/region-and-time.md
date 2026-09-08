---
type: object
cluster: world
universe: live
status: verified
verified: 2026-09-08 · main @ 2013f9b + working tree
entity: src/sim/context.ts
---

# Region, time of day, and facets

The circumstantial layer: which of nine places you are in, what hour it is, and everything else that was true about the moment. Not a stored object — all of it is computed on demand from position and tick.

## Why this shape

**Nine regions, a 3 × 3 partition** (`REGION_COLS`/`REGION_ROWS`, `context.ts:10`). Few enough that everybody visits several and a belief about one is testable; many enough that a place can be distinctive. `regionName` (`context.ts:37`) gives each a name with a backstory so the map reads as a geography rather than a coordinate grid.

**`facetsFor` is deliberately generous** (`context.ts:98`). The more circumstances get recorded, the more ways an event can be misunderstood — which is the entire point of the simulation. Fifteen facets across company, time, weather, ground, what has been built nearby, and the body.

**Facet weights encode salience, not probability** (`activities.ts:68`). `near_closed` is 1.45 and `near_home` is 0.8: a thing done beside closed ground is far more likely to be blamed than the same thing done by the houses, because it is more *notable*, not because it is more common. This table is a tuning surface for what kind of theology emerges.

**`in_group` is pushed for both "2 or more" and "exactly 1" nearby** (`context.ts:107`) — only true solitude counts as `alone`.

**The day is 200 ticks** (`DAY`, `context.ts:8`), against a year of 2400 (`weather.ts:6`) — twelve days to a year. Short, so a Vesk lives through enough nights for the night to stop being novel, which is what makes `experience.pairs` necessary.

## Shape

- `DAY = 200`; `timeOfDay(tick)` → 0..1, `isNight`, `daylight` (`context.ts:76`–`:86`).
- `REGION_COUNT = 9`; `regionAt(sim, pos)` → 0..8; `regionName(sim, region)`.
- `facetsFor(sim, agent)` → `FacetId[]`, called once per recorded act.
- `FACETS` (`activities.ts:68`) — label, phrase, and salience weight per facet.

Citations: `src/sim/context.ts:8`, `:10`, `:15`, `:37`, `:76`, `:98`, `:107`; `src/sim/activities.ts:68`

## Connected to

- **owns:** nothing — no stored state at all.
- **owned-by:** nothing; a module of pure functions over `Simulation`.
- **joins:** [ActionRecord](../belief/action-record.md) — `facets` and `region` are stamped onto every record at `perform()`; [Term](../belief/term.md) — `facet` and `place` are two of its four leaves.
- **looks-like-but-is-not:** [Structure](structure.md) with `kind: 'forbidden'`. Closed ground is an object with a radius; a region is a fixed ninth of the map. Both can be a belief's subject and they behave differently.

## If you change this

- **Hits:** every [ActionRecord](../belief/action-record.md) written after the change — but **not** the ones already written, so old and new records coexist with different facet sets and a term about a removed facet becomes permanently unsatisfiable; `readings()` (`beliefs.ts:277`); `phraseOf` (`terms.ts:161`), which must have a phrase for every facet or beliefs render blank; `Experience.pairs` keys (`beliefs.ts:112`), since they are `activity|facet` strings; `drawLight` in `WorldCanvas.tsx` for `daylight`; the daily routine weights (`agent.ts:269`–`:271`) for `timeOfDay`.
- **Does not hit:** [World](world-and-tile.md) and [Weather](weather.md). This module only *reads* them. Regions are not stored on tiles and adding one changes no terrain.

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/WorldCanvas.tsx` | reads — day/night lighting, place labels |
| `src/ui/AgentInspector.tsx` | reads — the circumstances behind a belief |

## See

- Source: `src/sim/context.ts`; facet table at `src/sim/activities.ts:68`

## Note

`regionCentre` (`src/sim/context.ts:21`) is exported here and called by nothing. Marked **ghost** in `../../CONTEXT.md` — do not implement against it.
