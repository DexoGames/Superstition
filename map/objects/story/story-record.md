---
type: object
cluster: story
universe: live
status: verified
verified: 2026-09-08 · main @ c838852 + working tree
entity: src/sim/types.ts
---

# StoryRecord

The structured event log that story sifting runs over. Nineteen kinds, each a queryable row with participants and a splice-ready sentence fragment.

## Why this shape

**Structured, not prose — and separate from the Chronicle for that reason.** The [ChronicleEntry](chronicle-entry.md) is for reading; this is for querying. Trying to sift narrative out of prose means parsing your own output; keeping a parallel structured log means the sifter can match on `kind`, `actor`, `lineage` and `religionId` directly.

**`detail` is a sentence *fragment*, not a sentence.** It is written to be spliced into a summary by `sift()` — which is why records read a little oddly on their own.

**`title` exists for episodes where prose would not truncate well**, and `divine` marks records the player caused, so the Saga can distinguish a coincidence the village found meaning in from one you arranged.

**Optional fields everywhere is deliberate.** Nineteen kinds share one shape; a `birth` has no `lineage` and a `belief_formed` has no `subjectName`. The alternative — nineteen interfaces — makes the pattern matcher in `story.ts` far worse for no gain, since it queries across kinds.

## Shape

- `id`, `tick`, `kind: StoryKind`, `detail`.
- Optional: `actor`, `actorName`, `subject`, `subjectName`, `lineage`, `religionId`, `title`, `divine`.
- 19 kinds: `belief_formed` `belief_lost` `conversion` `transgression` `death` `birth` `revelation` `schism` `faith_founded` `faith_lost` `rite` `structure` `decoy_struck` `veneration` `apotheosis` `quarrel` `mob` `straying` `commandment`.

Citations: `src/sim/types.ts:396`, `:402`; written at `src/sim/story.ts:26` and `src/sim/sim.ts:888` (`recordStory`)

## Connected to

- **owns:** nothing.
- **owned-by:** `Simulation.storyLog`.
- **joins:** [Arc](arc.md) — an arc holds the records that make it up; [Agent](../agent/agent.md) by `actor` / `subject`; [Belief](../belief/belief.md) by `lineage`; [Religion](../religion/religion.md) by `religionId`.
- **looks-like-but-is-not:** [ChronicleEntry](chronicle-entry.md) (prose, for the player) and [ActionRecord](../belief/action-record.md) (evidence, for the Vesk). Three logs, three audiences, no overlap.

## If you change this

- **Hits:** `record()` (`story.ts:26`) and `Simulation.recordStory` (`sim.ts:1114`); the ten patterns in `PATTERNS` (`story.ts:50`) — a new `StoryKind` that no pattern matches is written and never told; `SagaPanel`. Adding a kind is cheap; **renaming one silently breaks** every pattern that names it, with no type error, because patterns match on the string.
- **Does not hit:** the simulation. Nothing reads the story log back into behaviour — no Vesk remembers a `StoryRecord`. It is a pure output channel, so it can be changed freely without any risk of altering a run.

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/SagaPanel.tsx` | reads — via arcs |
| `src/sim/llm.ts` | reads — passage prompts |

## See

- Source: `src/sim/types.ts:402`; written at `src/sim/story.ts:26`
