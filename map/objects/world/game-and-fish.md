---
type: object
cluster: world
universe: live
status: verified
verified: 2026-12-13 · main @ 2417f5e + working tree
entity: src/sim/hunting.ts
---

# Game, fish, and the trip

The uncertain work. `Tile.game` / `Tile.fish`, the `hunt` / `fish` actions, and the personal outcomes a trip ends in.

## Why this shape

**Malinowski's lagoon and open sea.** Every other way a Vesk makes a living is reliable — water is where water is, a tended field ripens — and reliable work grows no magic. A trip out after game or fish is a *bout* whose result the hunter cannot see coming: walk to the grounds, wait (`PATIENCE`, `hunting.ts:235`), then it comes good, comes home empty, or somebody is hurt (`resolveTrip`, `hunting.ts:250`). Outcomes are variable-ratio — measured over 6 seeds × 40 days, hunts came good 41%, fishing 41%.

**Real structure under the noise.** Superstition is the false-positive side of a learning system that also learns true things, so a trip's odds are not a coin:

| Cause | Effect | Where |
|---|---|---|
| Game moves at dawn and dusk | odds ×0.55 at midday up to ×1.45 at the peaks | `gameStirring`, `hunting.ts:197` |
| Fish bite towards dusk and in rain | ×1.4 in rain, peak at dusk | `fishBiting`, `hunting.ts:204` |
| Ground hunted is thinner | a kill takes 0.24 game from the ground, a miss 0.1; regrowth about three days | `thin` `hunting.ts:123`, `world.ts:313` |
| Practice | up to +15% | `skill`, `hunting.ts:213` |

A village that comes to believe "hunt at first light" is right, and that is what makes "never hunt twice in a day" sound like the same kind of knowledge — and the second hunt of a day genuinely *is* poorer, because the hunter usually goes back to the same thinned ground.

**A subset, not everybody.** `knack` (`hunting.ts:60`) is hashed from the id plus a lean from temperament — bolder Vesk hunt, more conformist ones fish — and is zero for about two thirds of the village. A hunter's luck is therefore the hunter's own business, and a hunting rite is something the others *watch*.

**Twice in a day happens on its own.** `tripScore` (`actions.ts:810`) damps a new trip for a while after a good one, but not after an empty one (`Agent.trip.caught`). Measured: 16% of hunter-days have two or more hunts. Nothing schedules it; an empty morning and an empty store do.

**Stocking draws no randomness.** Game and fish are stocked from a coordinate hash (`speckle`, `world.ts:425`), so adding them did not shift a single later roll — the same seed still makes the same island.

## Shape

- `Tile.game` (land, cap 0.9 forest / 0.6 grass / 0.12 sand, scaled down by scorch: `gameCap`, `world.ts:432`), `Tile.fish` (shallows only — water within two tiles of land, `World.shallow`, `stockShallows` `world.ts:129`; cap `FISH_CAP`).
- `Agent.trip?` — `{ kind, arrived, patience, last, caught }` (`types.ts:626`). Set and cleared only through the `trip` [Effect](../runtime/effect.md).
- `Simulation.store.meat` — game and fish together, eaten before grain, spoiling at 40% a day (`economy.ts:255`). About a third of what a village eats.
- Personal outcomes `catch` / `empty` / `injury` go out as `sim.emit(kind, pos, 2, magnitude, false, subjectId)` via the `outcome` effect (`effects.ts:288`). See [WorldEvent](world-event.md).
- `mishap` (`hunting.ts:304`) — the rarer injury at ordinary work, rolled per beat of `chop` (0.35%) and `build` (0.15%).

## Connected to

- **owns:** nothing outside its own tile fields.
- **owned-by:** [World and Tile](world-and-tile.md) (the fields), [ActionDef](../agent/action.md) (the two actions).
- **joins:** [attribution](../../processes/attribution.md) — every trip ends in a personal event, which is the raw material for hunting and fishing superstitions; `Agent.experience.activities.hunt` feeds `skill`.
- **looks-like-but-is-not:** `Tile.food`. Food is foraged by hand, steadily; game and fish are taken in a bout and may not be there at all.

## If you change this

- **Hits:** village balance. Hunting competes with chopping for labour: an early version with ~75% of Vesk taking to it dropped mean stored wood from 13 to 5 across 12 seeds. Check deaths and wood across ≥ 12 seeds × 40 days (`many.mts` pattern in the stream B notes) before and after.
- **Hits:** what gets believed. Personal outcomes are frequent (≈ 2 trips a village a day); widening who perceives them multiplies belief formation and its cost.
- **Does not hit:** weather or the player's powers. There is no power that causes a catch; the player can only make it rain on the fisher.

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/gl/GlWorld.ts` | reads — `paintWildlife` (`:429`) draws game bodies (more visible at dawn and dusk) and fish rings in the shallows, thinning with the stock |
| `src/ui/Figure.ts` | `hunt` stalk-and-throw and `fish` crouch-with-line poses (`:82`, `:95`), spear and line tools |
| `test/mechanisms.ts` | asserts — trips happen and come out both ways, personal events carry a subject, dawn/dusk beats midday, ground hunted is thinner and recovers |

## See

- Source: `src/sim/hunting.ts`; actions at `src/sim/actions.ts:738`, `:751`
