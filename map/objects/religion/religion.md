---
type: object
cluster: religion
universe: live
status: verified
verified: 2026-09-08 · main @ c838852 + working tree
entity: src/sim/types.ts
---

# Religion

A congregation: a god, a body of orthodox lineages, a holy site, a rite calendar, and the people who belong. Called a sect or a faith in the UI.

## Why this shape

**`doctrine` is a list of belief *lineages*, not beliefs.** Nobody holds a doctrine; people hold beliefs that happen to be orthodox. This indirection is what lets a faith outlive every founder and what makes heresy computable — `contradicts` (`conflict.ts:20`) compares an individual's belief against another's, and orthodoxy is a separate question of lineage membership.

**`entrenchment` is the "faiths harden with age" mechanism.** It grows toward how settled the congregation is (`religion.ts:431`), rises with rites kept and with the share born into the faith rather than convinced of it, and drops on shock (`:428`). It then feeds back in two places: the schism threshold (`:400` — `0.3 - entrenchment * 0.22`, but `0.45` flat during a crisis) and a straight resistance roll (`:471`). So an old faith is hard to split *except* in a crisis, which is exactly the intended behaviour and is why crisis windows matter.

**`schismOf` and `lastSchismTick`** make splits traceable and rate-limited — a congregation cannot split every other week. A split needs dissent (≥4 members, ≥35% of the congregation, agreeing with under a third of the creed), and then what walks out is a *faction*: the dissenters who firmly (≥0.25) hold one rival, non-creedal practice, at least 3 of them and a tenth of the congregation (`maybeSchism`). The new sect is founded on that practice. It used to take every dissenter and need two rival lineages held by 60% of them, which the lukewarm majority of dissenters diluted below the bar once a Vesk held one or two ideas rather than eight. A congregational rite performs only a gesture (`riteAct`); a creed about work ("hunting in company brings a catch") is knelt for, not mimed on the hilltop.

**`riteState` is a two-phase state machine** (`'idle' | 'gathering'`), because a rite is a gathering that has to assemble before it can happen; people walking toward a cairn is a visible, interruptible state.

## Shape

- `id`, `name`, `deityId`, `prophetId`, `adherents: string[]`, `doctrine: string[]` (lineages), `holySite: Vec`, `colour`, `creed`, `sermons[]`.
- History: `foundedTick`, `schismOf`, `lastSchismTick`.
- Dynamics: `entrenchment`, `nextRite`, `riteState`, `ritesPerformed`.
- `RITE_INTERVAL = 520` ticks (`religion.ts:15`) — a little over two and a half days.

Citations: `src/sim/types.ts:330`, `:349`; `src/sim/religion.ts:15`, `:247`, `:298`, `:400`, `:428`, `:430`, `:471`, `:533`

## Connected to

- **owns:** its doctrine list, sermons, and holy site.
- **owned-by:** `Simulation.religions` (a `Map`).
- **joins:** [Deity](deity.md) by `deityId` — many-to-one, so two sects can worship the same god and disagree; [Agent](../agent/agent.md) by `adherents` and `Agent.religionId`; [Belief](../belief/belief.md) by lineage; [Structure](../world/structure.md) by `religionId`.
- **looks-like-but-is-not:** [Deity](deity.md), and `Religion.nextRite` is not an [Expectation](../belief/expectation.md) — a rite is scheduled, an expectation is staked.

## If you change this

- **Hits:** `updateFaiths` (`religion.ts:248`) — founding, schism, syncretism, entrenchment, all on `FAITH_INTERVAL`; `updateRites` (`:533`) — the gathering state machine and the group-faith bonus; `doctrineText` (`:613`); `religionName` / `religionColour` (`names.ts:120`, `:120`); `PantheonPanel`; the sect and schism checks in `test/mechanisms.ts`.
- **Does not hit:** [Needs](../agent/needs-and-traits.md) or the [economy](../world/structure.md). Adherence changes where a Vesk goes at rite time and what they dread; it does not change what they eat or how they build.

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/PantheonPanel.tsx` | reads — sects, doctrine, keeper counts, rites |
| `src/ui/WorldCanvas.tsx` | reads — holy sites, congregation colour |
| `src/sim/llm.ts` | writes `creed`, `sermons` when enabled |

## See

- Source: `src/sim/types.ts:330`; behaviour at `src/sim/religion.ts`
