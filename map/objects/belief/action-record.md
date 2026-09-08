---
type: object
cluster: belief
universe: live
status: verified
verified: 2026-09-08 · main @ c838852 + working tree
entity: src/sim/types.ts
---

# ActionRecord

One thing a Vesk did, with everything that was true about the moment. The evidence attribution reads.

## Why this shape

The facets and the region are **stored on the record**, not recomputed later from the tick. That is deliberate: a belief formed a thousand ticks after the fact must be able to ask what the light and the weather were like *then*, and recomputation would answer for now.

`near` is the reason a person can become the subject of a belief without any separate social bookkeeping — it is just another column on the occasion.

`deliberate` separates work from idle fidgeting, so a habitual gesture and a day's chopping are not equally weighted as candidate causes.

## Shape

- `tick`, `activity`, `facets: FacetId[]`, `region`, `near: string[]`, `pos`, `deliberate`.
- Lives in `Agent.log`, a bounded recent window — attribution reads a slice of it, never a whole life.

Citations: `src/sim/types.ts:133`, `src/sim/beliefs.ts:197` (`recordAction`), `src/sim/agent.ts:363` (`perform`)

## Connected to

- **owns:** nothing.
- **owned-by:** [Agent](../agent/agent.md) `.log`.
- **joins:** [Term](term.md) — `onOccasion(term, record)` is the whole matching rule; [Experience](experience.md) — every record also increments the lifetime tallies via `noteExperience` (`beliefs.ts:106`).
- **looks-like-but-is-not:** [ChronicleEntry](../story/chronicle-entry.md) and [StoryRecord](../story/story-record.md). Those are narration for the player; this is evidence for the Vesk.

## If you change this

- **Hits:** `perform()` (`agent.ts:279`) — the **only entry point** for creating a record, so any field added here must be filled there or it is silently undefined. Note that one act can produce *several* records: `perform` calls `drawnIn` (`interaction.ts:466`) and then writes a record for every Vesk who falls in (`agent.ts:369`) — that is how a group rite gives the whole congregation the same evidence, and it means a new field must be filled in **both** call sites. Also `noteExperience` (`beliefs.ts:106`); `onOccasion` / `satisfiedBy` (`terms.ts:205`, `:130`); `readings()` (`beliefs.ts:241`).
- **Does not hit:** the [Chronicle](../story/chronicle-entry.md). Nothing the player reads is generated from an `ActionRecord`.

## Surfaces

| Surface | Role |
|---|---|
| `src/sim/beliefs.ts` | writes (`recordAction`), reads (`readings`) |
| `src/ui/*` | none — records are never rendered |

## See

- Source: `src/sim/types.ts:133`; written at `src/sim/agent.ts:279`
