---
type: object
cluster: runtime
universe: live
status: verified
verified: 2026-09-08 · main @ 2013f9b + working tree
entity: src/sim/powers.ts
---

# PowerDef and favour

The fourteen things a god can do, and the currency that limits them. The player's entire vocabulary.

## Why this shape

**`material: false` is the design statement.** Sunbeam and rainbow change nothing — no food, no moisture, no damage — and they are the two cheapest powers in the game (4 and 6 against lightning's 18). Meaning something turns out to be a lot less work than doing something, and a rainbow is described in its own hint as the strongest omen available. A player who learns this is playing the game the way it is meant to be played.

**`FAVOUR_REGEN` is per tick, not per second** (`powers.ts:52`), so fast-forwarding does not hand out free miracles. At 0.05 against `MAX_FAVOUR = 100` that is roughly twenty seconds of world time for a rainbow and a minute or so for a bolt of lightning — slow enough that intervening is a decision.

**`cost` orders the table**, and the table is a flat array so the UI can render it in a meaningful order without sorting.

**Every power maps to an `EventKind`**, so a divine act and a natural one are the same object downstream — which is exactly why the Vesk cannot tell them apart.

## Shape

- `PowerDef` — `id`, `label`, `kind: EventKind`, `cost`, `radius`, `magnitude`, `glyph`, `material`, `hint`.
- 14 powers, costs 4–26. `POWERS` (array, ordered) and `POWER_BY_ID` (lookup).
- `MAX_FAVOUR = 100`, `FAVOUR_REGEN = 0.05` per tick.

Citations: `src/sim/powers.ts:8`, `:25`, `:42`, `:46`, `:52`; spent at `src/sim/sim.ts:605` (`invoke`)

## Connected to

- **owns:** nothing — a static table.
- **owned-by:** nothing; imported directly. Current favour lives on `Simulation.favour`.
- **joins:** [WorldEvent](../world/world-event.md) by `kind`; [Weather](../world/weather.md) — the lasting powers (`drought`, `heat`) write `weather.forced`.
- **looks-like-but-is-not:** `EVENTS` (`types.ts:40`). That describes what an event *is* for every kind including ones the player cannot cause (`death`, `birth`, `illness`, `fire`); this describes what the player may *do*. Fourteen powers against eighteen event kinds.

## If you change this

- **Hits:** `WeatherControls.tsx` (the palette), `WorldCanvas.tsx` (targeting and cost preview), `Simulation.invoke` (`sim.ts:605`) which checks favour and emits. A new power needs its `kind` to exist in `EVENTS` and to be handled by `applyPhysics` (`sim.ts:466`), or it will be believed in but do nothing.
- **Does not hit:** attribution. `readings()` never sees a `PowerDef` — by the time a belief forms, a divine act is just a [WorldEvent](../world/world-event.md) like any other.

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/WeatherControls.tsx` | reads — the power palette and hints |
| `src/ui/WorldCanvas.tsx` | reads — targeting reticle, radius preview |

## See

- Source: `src/sim/powers.ts`; spent at `src/sim/sim.ts:605`
