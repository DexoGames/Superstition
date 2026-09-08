---
type: object
cluster: world
universe: live
status: verified
verified: 2026-09-08 · main @ c838852 + working tree
entity: src/sim/types.ts
---

# Structure

Everything built on the map, in one type: the four that belief raises (`cairn`, `ward`, `decoy`, `forbidden`) and the three the economy raises (`house`, `field`, `fire`).

## Why this shape

**One type, seven kinds, deliberately.** Houses and cairns share decay, tending, siting, naming, and an origin account; splitting them would duplicate all of that to express a distinction the code never needs. The `lineage` and `outcome` fields are simply null on the economic kinds.

**`origin` is what makes sacred geography answerable.** `{ tick, account, founders }` — why this place exists, kept so it can still be answered years later, long after everyone who was there is dead. This is what lets the Pantheon panel say *"Inux was leaving food out at the south-east grass when a child was born, and decided something had meant it."*

**`stock` is load-bearing for houses and caused a silent, fatal bug.** Shelter scales with `stock / HOUSE_WOOD`, not with a boolean. Before that, decay pushed `stock` below the `isFinished` threshold, `warmthAt` returned 0, and villages froze to death with timber stacked outside their own houses — a total failure that looked like a balance problem. Freezing Vesk now also refuel dead fires.

**`kind: 'forbidden'` is closed ground**, and it is only respected because dread is weighed against need — see `isForbidden` (`structures.ts:316`) and `dreadOf` (`beliefs.ts:991`). A mild worry loses to thirst; a deep conviction does not. Nothing here hardcodes the outcome.

## Shape

- `id`, `kind: StructureKind`, `pos`, `size` (grows with tending, falls without), `builtTick`, `lastTended`, `name`.
- Belief kinds: `religionId`, `lineage`, `outcome`.
- Economic kinds: `stock` — wood invested for houses and fires, ripeness for fields.
- `origin: { tick, account, founders } | null`.

Citations: `src/sim/types.ts:357`, `:364`, `:372`, `:378`, `:380`; `src/sim/economy.ts:15` (`HOUSE_WOOD`), `:49` (`isFinished`), `economy.ts:318` (`warmthAt`); `src/sim/structures.ts:285` (`buildSite`), `:312` (`isForbidden`)

## Connected to

- **owns:** its `origin` account.
- **owned-by:** `Simulation.structures` — one flat list; `houses()` / `fields()` / `fires()` (`economy.ts:45`–`:47`) are filtered views, not separate collections.
- **joins:** [Belief](../belief/belief.md) by `lineage`; [Religion](../religion/religion.md) by `religionId`; [Agent](../agent/agent.md) by `homeId` (houses only).
- **looks-like-but-is-not:** a [region](region-and-time.md). Closed ground is a `Structure` with a radius; a region is one of nine fixed partitions. A belief can be about either, and they read differently.

## If you change this

- **Hits:** `updateStructures` (`structures.ts:59`) — decay and collapse; `updateEconomy` (`economy.ts:198`) — building and harvest; `siteRadius` (`structures.ts:54`) and `isForbidden` (`:312`); `warmthAt` / `shelterFor` (`economy.ts:334`, `:234`); all seven draw paths in `WorldCanvas.tsx`; `PantheonPanel` for meaning and origin. **Builder presence:** houses must start as frames sited near an actual Vesk (`sitePlot`, `economy.ts:62`) — an earlier economy conjured finished buildings at the map centre with nobody nearby.
- **Does not hit:** [Weather](weather.md). Nothing built changes the sky. A ward does not reduce lightning; it changes who stands where and what they believe about it, which is the point.

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/WorldCanvas.tsx` | reads — seven distinct draw paths plus labels |
| `src/ui/PantheonPanel.tsx` | reads — what a place means and why |
| `test/mechanisms.ts` | reads/writes — economy and taboo checks |

## See

- Source: `src/sim/types.ts:364`; behaviour split across `src/sim/structures.ts` and `src/sim/economy.ts`
