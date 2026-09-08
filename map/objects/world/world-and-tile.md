---
type: object
cluster: world
universe: live
status: verified
verified: 2026-09-08 · main @ 2013f9b + working tree
entity: src/sim/world.ts
---

# World and Tile

The island: a 48 × 30 grid of tiles, generated once per seed, updated by a sparse sweep every tick.

## Why this shape

**`moisture` accumulates; it does not track rainfall.** `world.ts:188` reads `tile.moisture + rain * 0.05 - tile.moisture * dry`. An earlier version set moisture *to* the current local rainfall, which meant everywhere not directly under a cloud became desert within a few hundred ticks. Evaporation being proportional to what is there is what gives the ground a stable damp level instead of a one-way slide.

**The update is a sparse sweep, not a full pass.** A twentieth of the map per tick (`world.ts:174`), starting at a random index. Per-tick cost stays flat regardless of world size, and no tile is systematically favoured. It also means tile state is always slightly stale — anything needing an exact reading should sample the weather directly with `rainAt` (`weather.ts:120`), not read a tile.

**`brack` is the field the species depends on.** `placeSeeps` (`world.ts:100`) puts exactly five seeps on the map, at least 9 apart. Their scarcity is the whole reason a few places become important to everyone before anybody has a god.

Sea level is a quantile of the generated height field, not a fixed number, so every seed gets a comparable land/water ratio.

## Shape

- `World` — `tiles: Tile[]` (row-major, `WORLD_W = 48`, `WORLD_H = 30`), plus lookups (`at`, `atPos`, `inBounds`, `isWater`), queries (`randomLand`, `findFood`, `someShores`, `nearestShore`, `findSettlement`), and `splash()` for circular event effects.
- `Tile` — `terrain: 'water' | 'sand' | 'grass' | 'forest' | 'rock'`, `height`, `moisture`, `food`, `scorch`, `timber`, `brack`.

Citations: `src/sim/world.ts:5`, `:8`, `:100`, `:172`, `:188`, `:201`; `src/sim/types.ts:3`, `:5`

## Connected to

- **owns:** every `Tile`.
- **owned-by:** `Simulation.world` (`sim.ts:80`).
- **joins:** [Weather](weather.md) — `World.update` takes the weather and samples it per tile; [Structure](structure.md) — fields and houses sit on tiles but are not stored in them.
- **looks-like-but-is-not:** [region](region-and-time.md). A region is a 3×3 partition used for belief subjects; it is not a tile property and is computed on demand.

## If you change this

- **Hits:** `World.update` (`:172`) and everything downstream of `tile.food` — foraging (`agent.ts`), field growth (`economy.ts:132`); `splash` (`:201`) and therefore every event's physical effect (`sim.ts:466`); `WorldCanvas` terrain drawing; `findSettlement` (`:152`), which decides where villages start. **Siting is a trap:** three separate attempts to give settlements more elbow room (bonus, penalty, hard reject) each made survival dramatically worse — 3–5 villages of 16 — because water rings the map and demanding room pushes villages inland to die of thirst. All three were reverted.
- **Does not hit:** [Belief](../belief/belief.md) directly. Tiles carry no meaning; meaning attaches to a `region`, which is derived from position.

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/WorldCanvas.tsx` | reads — terrain, moisture tint, timber, seeps |
| `src/sim/economy.ts` | reads/writes — timber cut, fields sown |

## See

- Source: `src/sim/world.ts`; `Tile` at `src/sim/types.ts:5`
