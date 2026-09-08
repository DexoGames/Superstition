---
type: object
cluster: story
universe: live
status: verified
verified: 2026-09-08 · main @ c838852 + working tree
entity: src/sim/types.ts
---

# ChronicleEntry

The running prose ticker: one line of finished sentence, tagged by kind so the panel can colour and filter it.

## Why this shape

**Prose, written at the moment it happens, and never parsed.** The structured [StoryRecord](story-record.md) exists so that nothing has to read the chronicle back for meaning. It is read in one other place — `llm.ts:309` takes the recent lines as *context* for a prompt — but as opaque text, never matched on or destructured. Nothing derives state from it.

`kind` is presentation only (colour and filter), not semantics. Eight kinds against nineteen story kinds: the mapping is deliberately lossy, because the reader wants "is this a death or a doctrine" and nothing finer.

Entries are written by `Simulation.note()` (`sim.ts:892`), which is the only writer, so every line in the ticker has one call site to find.

## Shape

- `tick`, `text` (a complete sentence), `kind: ChronicleKind`.
- 8 kinds: `event` `belief` `faith` `life` `divine` `rite` `schism` `voice`.

Citations: `src/sim/types.ts:383`, `:386`; written at `src/sim/sim.ts:892`

## Connected to

- **owns:** nothing.
- **owned-by:** `Simulation.chronicle`.
- **joins:** nothing by id — deliberately. An entry is text, not a reference.
- **looks-like-but-is-not:** [StoryRecord](story-record.md). Same events, different audience: this one is read, that one is queried. Most notable moments write **both**, in adjacent lines — see `sim.ts:224`–`:231`, where a lost belief writes a `belief_lost` record and a note.

## If you change this

- **Hits:** `Simulation.note` (`sim.ts:1118`) — the sole writer; `Chronicle.tsx` and `formatTick` (`Chronicle.tsx:59`), which is reused by `CovenantPanel` and `PantheonPanel` for every timestamp in the UI.
- **Does not hit:** [Arc](arc.md) or the sifter. Sifting never reads the chronicle. Also does not hit the simulation — deleting the whole chronicle would change no behaviour.

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/Chronicle.tsx` | reads — the ticker |
| `src/sim/llm.ts` | reads (`:309`) — recent lines as prompt context, as opaque text |

## See

- Source: `src/sim/types.ts:386`; written at `src/sim/sim.ts:892`
