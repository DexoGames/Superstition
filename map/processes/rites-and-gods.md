---
type: process
universe: live
status: verified
verified: 2026-09-08 · main @ c838852 + working tree
consumes: [../objects/belief/belief.md, ../objects/religion/deity.md]
produces: [../objects/religion/religion.md, ../objects/world/structure.md]
---

# rites-and-gods

How private beliefs become a named god, a congregation, a doctrine, and a calendar — and how those harden, split, merge and die.

## Input → Movement → Output

Takes the beliefs currently held across the village. Founds faiths where a lineage has enough holders, merges gods that have drifted together, splits congregations that have drifted apart, and runs the gathering state machine that assembles a rite. Produces [Religions](../objects/religion/religion.md), [Deities](../objects/religion/deity.md) and the [Structures](../objects/world/structure.md) they raise.

## Why this shape

**Gods are discovered, not configured.** `ensureDeity` (`religion.ts:27`) is called when a belief needs somebody to credit, and prefers an existing god weighted by `evidence + 1` (`:46`, `:55`, `:130`). That preference is why a village converges on two or three gods rather than accumulating one per belief.

**Entrenchment is the "faith hardens with age" mechanism, and it has an escape hatch.** It grows toward how settled the congregation is (`:430`) and resists schism directly (`:471`), but the schism threshold is `0.3 - entrenchment * 0.22` normally and a flat `0.45` during a crisis (`:400`). So an old faith is nearly unsplittable *until things go wrong* — which is precisely when real ones split.

**Rites are a two-phase gathering** (`riteState: 'idle' | 'gathering'`), so walking to the cairn is a visible, interruptible state rather than an instant event. Doing a rite in company raises faith more than doing it alone — that is the group-interaction behaviour, and it is computed from actually co-located agents in `updateRites` (`:533`), not from the render-only [GroupAct](../objects/agent/social-signals.md).

**Euhemerisation** (`euhemerise`, `:194`) turns a sufficiently venerated Vesk into a god after death, copying the name across. The living carry `descendantOf` so a reputation outlives its owner and names pass down generations.

## Steps

1. `updateVeneration` — who is being talked about — `religion.ts:157`.
2. `euhemerise` on the death of a venerated Vesk — `:194`.
3. `updateFaiths`, every `FAITH_INTERVAL = 40` ticks — `:247`:
   - `syncretise` merges gods that have converged, recording the loser in `absorbed` — `:249`.
   - Found a religion where a lineage has `congregationSize` holders — `:298`.
   - Schism where doctrine has diverged past the entrenchment-adjusted threshold — `:400`, `:471`. The faction that walks out shares either one firm rival belief, or one copied pre-trip practice (`Agent.practices`, matched by `before` + acts, kept at least once) that the prophet does not keep. The second road was added in round 2: once hearsay became a suspicion, dissenters rarely shared a rival belief within 40 days, but they did share how the best hunter sets out. The chronicle names the practice ("It was over kneeling, offering… before going after game. X never did.").
   - Update `entrenchment` — `:428`, `:430`.
4. `updateRites`, every tick — `:533`. Schedule on `RITE_INTERVAL = 520`, assemble, perform, apply the group bonus, raise or tend a cairn.

## If you change this

- **Hits:** [Structure](../objects/world/structure.md) (cairns, wards, holy sites); `PantheonPanel`; `names.ts` (`deityName`, `deityEpithet`, `religionName`, `religionColour`); `llm.ts` naming and sermons — and their procedural fallbacks, which are the default path since the layer is off without a key. The sect and schism checks in `test/mechanisms.ts` currently pass 16/16 seeds forming sects; a change that drops that is a real regression, not RNG reshuffling.
- **Does not hit:** [attribution](attribution.md). Beliefs form with no knowledge of the pantheon; gods are attached afterwards. You can rewrite this entire process without touching how superstitions arise.

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/PantheonPanel.tsx` | reads — gods, origin accounts, rites, keeper counts |
| `src/ui/WorldCanvas.tsx` | reads — holy sites, congregation colour, rite flash |
| `src/sim/llm.ts` | writes — names, descriptions, creeds, sermons |

## See

- Objects: [Deity](../objects/religion/deity.md), [Religion](../objects/religion/religion.md), [Structure](../objects/world/structure.md)
- Source: `src/sim/religion.ts`
