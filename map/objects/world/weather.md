---
type: object
cluster: world
universe: live
status: verified
verified: 2026-09-08 · main @ c838852 + working tree
entity: src/sim/types.ts
---

# WeatherState and WeatherCell

The sky. A handful of bodies of weather drifting across the map on a prevailing wind, plus the seasonal scalars they move within.

## Why this shape

**Cells, not one number for the whole world.** The point is that the sky is *local*: it can be raining on the fields and dry at the seep, and the Vesk notice things like that. A global `rain` scalar cannot produce a belief about a place.

**The old scalars survive as the view from the centre of the map.** `stepWeather` recomputes `w.cloud` and `w.rain` at world centre each tick (`weather.ts:81`–`:80`) so that everything which only wants to know "is it raining" still works. They are a *convenience reading*, not the truth — anything positional must call `rainAt(w, pos)` or `cloudAt(w, pos)`.

**`forced` is a target offset the walk relaxes toward, not an addend.** An earlier version added `forced.temp` to `w.temp` every tick; temperature pinned at 1.0 and everybody died. It is now folded into `targetTemp` at `weather.ts:47` and decays over `forced.ticks`.

**Cells spawn on the upwind edge.** `spawnCell` (`weather.ts:84`–`:93`) picks the edge the wind is coming *from*. Getting this backwards spawns every cell downwind, where it blows straight off the map — measured mean rainfall over the whole island was 0.0001, and villages quietly died of a drought that had no in-fiction cause.

## Shape

- `WeatherState` — `temp`, `rain`, `wind`, `cloud` (the centre-of-map readings), `season` (0..1 over `YEAR = 2400` ticks), `windDir` (radians; everything in the sky follows it), `cells: WeatherCell[]` (capped at 7), `forced: { moisture, temp, ticks }`.
- `WeatherCell` — `pos`, `radius` (6–16), `strength` (swells 0→1→0 over its life), `wet` (below ~0.45 it is cloud only, no rain), `drift`, `age`, `life` (900–2600).

Citations: `src/sim/types.ts:447`, `:460`; `src/sim/weather.ts:6`, `:37`, `:46`, `:54`, `:78`, `:83`, `:109`, `:120`

## Connected to

- **owns:** its cells.
- **owned-by:** `Simulation.weather`.
- **joins:** [World](world-and-tile.md) — `World.update` samples `rainAt` per tile; [WorldEvent](world-event.md) — `rollNaturalEvent` (`weather.ts:137`) rolls events *where the weather actually is*, so a storm breaks under a cloud rather than in clear sky; [PowerDef](../runtime/powers.md) — god powers write `forced`.
- **looks-like-but-is-not:** `Tile.moisture`. That is ground state with its own inertia; this is the sky right now.

## If you change this

- **Hits:** `World.update` (`world.ts:245`) via `rainAt`; field growth in `updateEconomy` (`economy.ts:198`) — which must use `rainAt(field.pos)`, not the global `weather.rain`, or crops never ripen; `rollNaturalEvent` (`weather.ts:137`); `drawWeather` in `WorldCanvas.tsx`; `Simulation.invoke` (`sim.ts:664`).
- **Does not hit:** [Belief](../belief/belief.md) formation. Weather reaches a Vesk's *mind* only as a [WorldEvent](world-event.md) or as a [facet](region-and-time.md) on an `ActionRecord` — never directly. It does reach their *body*: `agent.ts:136` reads `sim.weather.temp` for warmth drain, and `facetsFor` (`context.ts:115`) samples `rainAt` and `temp` for `in_rain` / `in_cold` / `in_heat`. So a temperature change alters survival immediately and belief only through what people are then doing.

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/WorldCanvas.tsx` | reads — drifting cloud shadows and rain |
| `src/ui/WeatherControls.tsx` | writes indirectly, via powers |

## See

- Source: `src/sim/weather.ts`; types at `src/sim/types.ts:447`
