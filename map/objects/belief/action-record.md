---
type: object
cluster: belief
universe: live
status: verified
verified: 2026-12-13 · main @ 2417f5e + working tree
entity: src/sim/types.ts
---

# ActionRecord

One thing a Vesk did, with everything that was true about the moment. The evidence attribution reads.

## Why this shape

The facets and the region are **stored on the record**, not recomputed later from the tick. That is deliberate: a belief formed a thousand ticks after the fact must be able to ask what the light and the weather were like *then*, and recomputation would answer for now.

`near` is the reason a person can become the subject of a belief without any separate social bookkeeping — it is just another column on the occasion.

`deliberate` separates work from idle fidgeting, so a habitual gesture and a day's chopping are not equally weighted as candidate causes.

**Beats are grouped into bouts.** An agent performing `hunt` writes a record every beat, but "hunting twice today" means two *trips*. `recordAction` (`beliefs.ts:510`) opens a new bout when the gap since the last record of that act exceeds `BOUT_GAP` (0.22 day) or a fresh deliberate decision was taken (`Agent.actionSince`), and stamps the record with the bout number, the [daypart](../world/time.md), the day, the moon, whether it was the day's first act, and the act before it. The time leaves of a [Term](term.md) are judged against these stamps — not recomputed from the tick, for the same reason facets are stored.

## Shape

- `tick`, `activity`, `facets: FacetId[]`, `region`, `near: string[]`, `pos`, `deliberate`.
- Optional (filled by `recordAction`): `bout?: number` (1 = first trip today), `daypart?: Daypart`, `day?: number`, `moon?: MoonPhase`, `firstToday?: boolean`, `prev?: ActivityId | null`.
- The day's shape is kept beside the log on `Agent.today` / `Agent.yesterday` (`DayMemory`: `day`, `bouts: Bout[]`, `counts`, `first`, `lastTick`, `lastDeliberate`, `lastDeliberateTick`), rolled lazily by `rollDay` (`beliefs.ts:195`). `rollDay` only ever moves forward (`now <= today.day` returns): called once with a stale context tick it used to file the day away and start an empty one, which wiped most days' counts and made count beliefs almost impossible.
- Lives in `Agent.log`, a bounded recent window — attribution reads a slice of it, never a whole life.

Citations: `src/sim/types.ts:174`, `:203`, `:218`, `src/sim/beliefs.ts:510` (`recordAction`), `:195` (`rollDay`)

## Connected to

- **owns:** nothing.
- **owned-by:** [Agent](../agent/agent.md) `.log`.
- **joins:** [Term](term.md) — `onOccasion(term, record)` is the whole matching rule; [Experience](experience.md) — every record also increments the lifetime tallies via `noteExperience` (`beliefs.ts:259`).
- **looks-like-but-is-not:** [ChronicleEntry](../story/chronicle-entry.md) and [StoryRecord](../story/story-record.md). Those are narration for the player; this is evidence for the Vesk.

## If you change this

- **Hits:** `perform()` (`agent.ts:279`) — the **only entry point** for creating a record, so any field added here must be filled there or it is silently undefined. Note that one act can produce *several* records: `perform` calls `drawnIn` (`interaction.ts:466`) and then writes a record for every Vesk who falls in (`agent.ts:369`) — that is how a group rite gives the whole congregation the same evidence, and it means a new field must be filled in **both** call sites. Also `noteExperience` (`beliefs.ts:259`); `onOccasion` / `satisfiedBy` (`terms.ts:281`, `:307`); `readings()` (`beliefs.ts:709`); `makeEpisode` (`beliefs.ts:1260`), which copies today's latest bouts into the evidence episode.
- **Does not hit:** the [Chronicle](../story/chronicle-entry.md). Nothing the player reads is generated from an `ActionRecord`.

## Surfaces

| Surface | Role |
|---|---|
| `src/sim/beliefs.ts` | writes (`recordAction`), reads (`readings`) |
| `src/ui/*` | none — records are never rendered |

## See

- Source: `src/sim/types.ts:174`; written at `src/sim/beliefs.ts:510` via `perform` in `src/sim/agent.ts`
