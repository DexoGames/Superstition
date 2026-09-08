---
type: object
cluster: runtime
universe: live
status: verified
verified: 2026-09-08 · main @ c838852 + working tree
entity: src/sim/rng.ts
---

# Rng

One seeded mulberry32 generator per `Simulation`. Everything stochastic goes through it, so a seed replays exactly.

## Why this shape

**One instance, not several.** Determinism is a property of the whole call sequence, not of the generator, so a second `Rng` anywhere — or a call to `Math.random()` — breaks replay silently and only under some seeds.

**`nextId` / `resetIds` (`rng.ts:98`, `:98`) are part of the same contract.** Ids are a monotonic counter rendered in base 36, not random, and `resetIds()` runs per `Simulation` so a replayed seed produces identical *id strings* as well as identical numbers. Tests compare ids; without the reset they would pass alone and fail in a suite.

**This is the single most important thing to understand before tuning anything.** Any change that consumes a different number of draws — an extra `rng.chance()`, a reordered loop, a new constant that alters how often a branch is taken — shifts the entire downstream sequence. Every seed then produces a different world. A village that was thriving now dies, and it looks like a regression in whatever you just touched. It usually is not. **Judge changes on 8–16 seeds in aggregate, never on one.** This cost hours of misdiagnosis in this project and it is invisible from the code.

## Shape

- `Rng` — `next()` (mulberry32), plus `int`, `range`, `chance`, `pick`, `weighted`, `gauss`.
- Helpers in the same module: `clamp`, `clamp01`, `lerp`, `dist`, `dist2`.
- `nextId(prefix)`, `resetIds()` — module-level counter, deliberately outside the `Rng`.

Citations: `src/sim/rng.ts:5`, `:13` (`next`), `:75`–`:85`, `:92`, `:98`

## Connected to

- **owns:** nothing.
- **owned-by:** `Simulation.rng`; also constructed directly in tests.
- **joins:** every module that draws. `weighted()` in particular is the backbone of attribution (`beliefs.ts:277`), event selection (`weather.ts:136`) and deity choice (`religion.ts:46`).
- **looks-like-but-is-not:** the FNV/LCG hash in `sigil.ts:22`. That is deliberately *not* this generator, so drawing a sigil consumes no simulation randomness and cannot shift a run.

## If you change this

- **Hits:** every seeded run and every test. Changing the algorithm invalidates all recorded expectations at once.
- **Does not hit:** anything structural. No type depends on `Rng` beyond taking it as an argument.

## Surfaces

| Surface | Role |
|---|---|
| `test/mechanisms.ts` | constructs — determinism check compares two runs of one seed |
| `src/ui/*` | none — the UI never draws randomness |

## See

- Source: `src/sim/rng.ts`
