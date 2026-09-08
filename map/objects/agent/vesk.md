---
type: object
cluster: agent
universe: live
status: verified
verified: 2026-09-08 · main @ c838852 + working tree
entity: src/sim/species.ts
---

# The Vesk — species constants

The made-up intelligent species the simulation is about, and the seven numbers that make their biology produce behaviour. `SPECIES` is the naming record; the rest are tuning constants that other modules compare needs against.

## Why this shape

The constants live in one 60-line file, apart from the logic that reads them, because **they are a balance surface**. Every serious tuning session in this project has been a change to these numbers, and having them scattered through `agent.ts` would make that unauditable.

Three facts about Vesk bodies do most of the work, and each is a constant here:

- **They cannot synthesise salts.** Brack comes from a handful of mineral seeps (`world.ts:124`, `placeSeeps` — eight of them, at least 16 apart). So a few places on the map are quietly necessary to everyone, everybody goes there, and everybody has strong feelings about them long before anybody has a god. This is the mechanism that produces positive place-association without any code that produces positive place-association.
- **They tire.** Each action declares its own cost (`ActionDef.vigour`, `actions.ts:74`) and only `VIGOUR_RECOVERY` (sleep) gives it back. A village short of food is therefore also a village that cannot build — the two failures compound instead of being independent.
- **Deprived of brack they lose the thread.** Below `BRACK_BREAKING` they stop working and walk away, usually for good. The others notice, and explain.

## Shape

| Constant | Value | What it gates |
|---|---|---|
| `DRAIN` | food .0014, water .0022, brack .0002, social .0011, vigour .00025 | idle drain per tick |
| `VIGOUR_RECOVERY` | 0.0075 | sleep only |
| `ActionDef.vigour` | chop .0011 … tend .0005 | per action, declared in `actions.ts` |
| `SPENT` | 0.18 | below this, cannot work at all |
| `BRACK_LOW` | 0.28 | the shortage starts to tell |
| `BRACK_BREAKING` | 0.1 | loses the thread, walks away |

Note `DRAIN.brack` is an order of magnitude below the others — brack is a slow, structural need, not a daily one, which is what makes seeps important without making them urgent.

Citations: `src/sim/species.ts:21`, `:31`, `:41`, `:44`, `:55`, `:58`, `:60`

## Connected to

- **owns:** nothing.
- **owned-by:** nothing — a module of constants, imported directly.
- **joins:** [Needs](needs-and-traits.md) — every constant here is compared against a field there; `World.placeSeeps` (`world.ts:124`) for where brack is; `SPECIES` is read by `CovenantPanel` for panel copy.
- **looks-like-but-is-not:** `DEFAULT_PARAMS` (`sim.ts:72`). Those are simulation knobs (event rates, superstition rate); these are biology.

## If you change this

- **Hits:** the `urgency` thresholds each score sets for itself (`actions.ts:120`) — these numbers and those thresholds are one system and must move together; `spare` (`actions.ts:762`); survival across seeds in `test/mechanisms.ts`. Expect **every seed to reshuffle**: changing a constant changes how many `rng` draws happen, so seed-by-seed comparison against a previous run is meaningless. Judge on 8–16 seeds in aggregate.
- **Does not hit:** [Belief](../belief/belief.md), [Deity](../religion/deity.md), or the [Covenant](../runtime/covenant.md). Biology never enters attribution — it only changes what Vesk are doing when something happens to them.

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/CovenantPanel.tsx` | reads `SPECIES` for copy |
| `src/ui/AgentInspector.tsx` | reads thresholds to colour need bars |

## See

- Source: `src/sim/species.ts`
