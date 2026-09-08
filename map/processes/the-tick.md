---
type: process
universe: live
status: verified
verified: 2026-09-08 · main @ c838852 + working tree
consumes: [../objects/runtime/simulation.md, ../objects/world/weather.md, ../objects/world/world-and-tile.md]
produces: [../objects/world/world-event.md, ../objects/story/chronicle-entry.md]
---

# the-tick

One step of the world. Everything else in this folder happens inside it.

## Input → Movement → Output

Takes the `Simulation` as it stands. Advances the sky, then the ground, then every living Vesk, then the social layer, then the slow systems on their own cadences. Leaves a world one tick older, with any events that fired already perceived and resolved.

## Why this shape

**The order is causal, not incidental.** Weather steps before the world so the ground is watered by the sky as it is *now*; events roll after the weather so a storm breaks under a cloud that exists; agents run after events so they can perceive what just happened; the social pass runs after agents so gossip carries the day's beliefs and not yesterday's.

**Reordering two lines changes every seeded run.** Not because the logic is wrong afterwards, but because the `rng` draw sequence moves — see `../objects/runtime/rng.md`. This is the most common way to "break" the simulation without writing a bug.

**Slow systems are gated on `tick % n`, and the cadences differ deliberately.** Faith every 40, structures every 120, births every 170 (twice, because the Vesk now have more ways to die), sifting every 300, stats every 25. A change tested over 100 ticks will simply never reach the 300-tick sift and will look inert.

## Steps

1. `tick += 1`; regenerate favour; decay screen shake — `sim.ts:221`–`:223`.
2. Set `superstitionRate` from crisis state: ×1.6 while `inCrisis` — `sim.ts:357`.
3. `stepWeather` then `world.update` — `sim.ts:257`–`:230`.
4. `rollNaturalEvent`, and `emit` it if one rolled — `sim.ts:481`–`:235`.
5. **Per living agent** — `sim.ts:237`–`:256`: `updateAgent` → `structureEffects` → `resolveExpectations` → `decayBeliefs` (recording anything lost that was really held: `hits ≥ 2` and at least 800 ticks old) → `maybeZeal` → `maybeCompound` → `maybeWard` → `coolOff` → death check.
6. `encounterPass()`, then `pressurePass()`, then `updateRites` — `sim.ts:291`–`:260`.
7. Cadenced: `updateFaiths` %40, `updateStructures` %120, `updateEconomy` every tick, `sample` %25, `maybeBirth` ×2 %170, `sift` %300, `updateGame` every tick, `readHardship` %50 — `sim.ts:330`–`:271`.
8. Cull the fading render collections — `sim.ts:273`–`:277`.

## If you change this

- **Hits:** every seeded run and every test expectation; `advance()` (`sim.ts:284`), which is what the rAF loop calls with a speed multiplier.
- **Does not hit:** rendering. `WorldCanvas` draws on its own rAF loop from whatever state exists, so it cannot be broken by a reordering here — only by state it reads disappearing.

## Surfaces

| Surface | Role |
|---|---|
| `src/App.tsx` | drives — `setInterval` clock calls `advance()` |
| `test/mechanisms.ts` | drives — determinism and long-run checks |

## See

- Objects: [Simulation](../objects/runtime/simulation.md), [Weather](../objects/world/weather.md), [Rng](../objects/runtime/rng.md)
- Source: `src/sim/sim.ts:220`
