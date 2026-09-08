---
type: object
cluster: world
universe: live
status: verified
verified: 2026-09-08 · main @ c838852 + working tree
entity: src/sim/context.ts
---

# Region, time of day, and facets

The circumstantial layer: which of twenty-four places you are in, what hour it is, and everything else that was true about the moment. Not a stored object — all of it is computed on demand from position and tick.

## Why this shape

**Twenty-four regions, a 6 × 4 partition** (`REGION_COLS`/`REGION_ROWS`, `context.ts:25`). The size is set by how far a Vesk walks, not by the number: on a 96 × 60 map a ninth of the world was thirty tiles across, so "the north woods" named ground that took two days to cross and deciding it was unlucky wrote off a third of everywhere. A region is now about a morning's walk — small enough that avoiding one is a real choice and that two of them can have genuinely different reputations. `regionName` (`context.ts:50`) gives each a name with a backstory so the map reads as a geography rather than a coordinate grid.

**`facetsFor` is deliberately generous** (`context.ts:115`). The more circumstances get recorded, the more ways an event can be misunderstood — which is the entire point of the simulation. Fifteen facets across company, time, weather, ground, what has been built nearby, and the body.

**Facet weights encode salience, not probability** (`activities.ts:68`). `near_closed` is 1.45 and `near_home` is 0.8: a thing done beside closed ground is far more likely to be blamed than the same thing done by the houses, because it is more *notable*, not because it is more common. This table is a tuning surface for what kind of theology emerges.

**`in_group` is pushed for both "2 or more" and "exactly 1" nearby** (`context.ts:126`) — only true solitude counts as `alone`.

**The day is not owned here any more.** `DAY` (`context.ts:12`) re-exports `TICKS_PER_DAY` from [time](time.md), which is 480 against a year of twelve days. Everything that used to be written as a per-tick constant in this file belongs there now; see that card for the two ways the conversion goes wrong. The year stays short so a Vesk lives through enough nights for the night to stop being novel, which is what makes `experience.pairs` necessary.

## Shape

- `DAY = TICKS_PER_DAY` (480); `timeOfDay(tick)` → 0..1, `isNight`, `daylight` (`context.ts:103`–`:103`).
- `REGION_COUNT = 24`; `regionAt(sim, pos)` → 0..23; `regionName(sim, region)`.
- `facetsFor(sim, agent)` → `FacetId[]`, called once per recorded act.
- `FACETS` (`activities.ts:68`) — label, phrase, and salience weight per facet.

Citations: `src/sim/context.ts:12`, `:24`, `:29`, `:50`, `:93`, `:115`, `:126`; `src/sim/activities.ts:68`

## Connected to

- **owns:** nothing — no stored state at all.
- **owned-by:** nothing; a module of pure functions over `Simulation`.
- **joins:** [ActionRecord](../belief/action-record.md) — `facets` and `region` are stamped onto every record at `perform()`; [Term](../belief/term.md) — `facet` and `place` are two of its four leaves.
- **looks-like-but-is-not:** [Structure](structure.md) with `kind: 'forbidden'`. Closed ground is an object with a radius; a region is a fixed twenty-fourth of the map. Both can be a belief's subject and they behave differently.

## If you change this

- **Hits:** every [ActionRecord](../belief/action-record.md) written after the change — but **not** the ones already written, so old and new records coexist with different facet sets and a term about a removed facet becomes permanently unsatisfiable; `readings()` (`beliefs.ts:277`); `phraseOf` (`terms.ts:236`), which must have a phrase for every facet or beliefs render blank; `Experience.pairs` keys (`beliefs.ts:113`), since they are `activity|facet` strings; `paintGround` (`gl/GlWorld.ts:95`) for `daylight`; and `during` (`actions.ts:754`) plus every score that calls it, which is where time of day now reaches behaviour.
- **Does not hit:** [World](world-and-tile.md) and [Weather](weather.md). This module only *reads* them. Regions are not stored on tiles and adding one changes no terrain.

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/WorldCanvas.tsx` | reads — day/night lighting, place labels |
| `src/ui/AgentInspector.tsx` | reads — the circumstances behind a belief |

## See

- Source: `src/sim/context.ts`; facet table at `src/sim/activities.ts:68`

## Note

`regionCentre` (`src/sim/context.ts:35`) is exported here and called by nothing. Marked **ghost** in `../../CONTEXT.md` — do not implement against it.
