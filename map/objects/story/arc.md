---
type: object
cluster: story
universe: live
status: verified
verified: 2026-09-08 · main @ 2013f9b + working tree
entity: src/sim/types.ts
---

# Arc

An episode the sifter found: a coherent run of records matching one of ten declarative patterns, scored and kept if it is worth telling. This is the story-sifting output (Ryan / Mateas / Wardrip-Fruin).

## Why this shape

**Patterns are declarative and live in one table** (`PATTERNS`, `story.ts:41`), so a new kind of story is a new row rather than new code. The ten: `martyr`, `vindication`, `false_prophet`, `heresy`, `apostasy`, `long_silence`, `ground_closed`, `decoy_answered`, `apotheosis`, `feud`.

**`key` is a dedupe key, so an episode is told once.** Without it, a slow-running sift re-finds the same martyrdom every 300 ticks and the Saga becomes a stutter.

**`score` is multiplicative** (`story.ts:289`): `weight × people × span × divine × variety`. Multiplication rather than a sum means an episode has to be good on *every* axis — many participants over a long span with varied record kinds — so a big number in one term cannot carry a dull episode.

**`records` is held, not summarised away**, so the Claude layer can write a `passage` from the actual evidence rather than from a summary of it. `passage` is the only optional field and stays undefined without an API key — the `summary` is always populated procedurally.

## Shape

- `id`, `key` (dedupe), `pattern` (one of ten), `tick`, `participants: string[]`, `records: StoryRecord[]`, `title`, `summary`, `score`, `passage?`.

Citations: `src/sim/types.ts:420`; `src/sim/story.ts:41` (`PATTERNS`), `:263` (`sift`), `:288`, `:296`

## Connected to

- **owns:** its `records` (by reference to the log).
- **owned-by:** `Simulation.saga`.
- **joins:** [StoryRecord](story-record.md); [Agent](../agent/agent.md) by `participants`; [Era/Thread](narrative.md), which weighs an arc against the village as it stands now, groups it with the arcs it belongs to, and joins them into prose.
- **looks-like-but-is-not:** a [Religion](../religion/religion.md)'s `sermons`. Those are in-fiction text a prophet said; an arc is out-of-fiction narration for the player.

An arc's `score` is fixed at the moment it is sifted. Its **cultural weight** (`saga.ts:69`) is not — that is recomputed against present state every time the Saga is read, which is why the order of the history changes as the village does. Do not conflate the two: `score` decides whether an episode is told at all, weight decides how much room it gets afterwards.

## If you change this

- **Hits:** `sift()` (`story.ts:263`) and the `PATTERNS` table; `SagaPanel`; `llm.ts` passage generation. Sifting runs on a slow cadence — `sim.tick % 300` (`sim.ts:247`) — so a pattern change shows up only after the next sweep, which looks like "it did not work" if you test over 100 ticks.
- **Does not hit:** anything in the simulation. Arcs are terminal output; nothing reads one back.

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/SagaPanel.tsx` | reads — the only consumer |
| `src/sim/llm.ts` | writes `passage` when enabled |

## See

- Source: `src/sim/types.ts:420`; found at `src/sim/story.ts:263`
