---
type: object
cluster: religion
universe: live
status: verified
verified: 2026-09-08 · main @ 2013f9b + working tree
entity: src/sim/types.ts
---

# Deity

A named agency behind events. Gods are *discovered* by the simulation, not configured: `ensureDeity` (`religion.ts:26`) is called when a belief needs someone to credit, and either borrows an existing god or names a new one.

## Why this shape

**`origin` is the field that answers the player's real question.** `{ account, founder, kind, divine }` records what happened, and to whom, on the day somebody first said this name — so the Pantheon panel can say *"Inux was leaving food out at the south-east grass when a child was born, and decided something had meant it."* Without it a god is a name and a bar chart.

**`evidence` is the currency of syncretism.** New beliefs preferentially attach to gods that already have evidence (`rng.weighted(known, d => d.evidence + 1)`, `religion.ts:46`, `:55`, `:130`), which is why a village converges on two or three gods instead of accumulating one per belief. Changing the `+ 1` changes how monotheistic the world tends to be.

**`temperament` is an average, not a setting.** It drifts toward the valence of whatever gets attributed, so a god becomes wrathful because wrathful things kept being blamed on it.

**`mortalId` marks euhemerisation** — a god who used to be a person who died (`euhemerise`, `religion.ts:194`). It is a marker, not a live reference: the agent is gone, and `descendantOf` on the living is what carries the name down generations.

**`absorbed` records syncretism**, so a merged god remembers the names it swallowed and old testimony still resolves.

## Shape

- `id`, `name`, `epithets: string[]`, `domains: EventKind[]`.
- `temperament` (−1 wrathful .. +1 benevolent), `evidence`, `description`.
- `bornTick`, `founderId`, `origin`, `mortalId?`, `absorbed: string[]`.

Citations: `src/sim/types.ts:312`, `:322`; `src/sim/religion.ts:26`, `:46`, `:79`, `:94`, `:194`, `:249` (`syncretise`)

## Connected to

- **owns:** its epithets and origin account.
- **owned-by:** `Simulation.deities` (a `Map`).
- **joins:** [Belief](../belief/belief.md) by `deityId`; [Religion](religion.md) by `deityId` — one god may have several sects; [Agent](../agent/agent.md) by `deityIds` and, for euhemerised gods, `mortalId`; [Sigil](sigil.md) derived from `id`.
- **looks-like-but-is-not:** a [Religion](religion.md). A deity is who is credited; a religion is the congregation, the doctrine, the holy site and the rite calendar. A god can exist with no sect at all, and usually does at first.

## If you change this

- **Hits:** `ensureDeity` (`religion.ts:26`) — the only constructor; `updateFaiths` (`:247`) and `syncretise` (`:249`); `euhemerise` (`:194`); `deityName` / `deityEpithet` (`names.ts:40`, `:73`); `PantheonPanel`; `llm.ts` naming prompts and their procedural fallback — the fallback must stay complete, since it is what runs without an API key.
- **Does not hit:** attribution. `readings()` (`beliefs.ts:277`) decides what a belief is *about* with no knowledge of the pantheon; a god is attached afterwards. You can change the whole deity model without touching how superstitions form.

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/PantheonPanel.tsx` | reads — name, epithets, origin prose, keeper counts |
| `src/ui/WorldCanvas.tsx` | reads — sigil over the head |
| `src/sim/llm.ts` | writes `name`, `description` when enabled |

## See

- Source: `src/sim/types.ts:312`; created at `src/sim/religion.ts:26`
