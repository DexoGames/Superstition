---
type: object
cluster: story
universe: live
status: verified
verified: 2026-09-08 · main @ c838852 + working tree
entity: src/sim/saga.ts
---

# Era / Thread / Pulse

The three derived shapes that turn a log into something readable. `Era` and `Thread` assemble the past; `Pulse` reports the present. All three are computed on demand and stored nowhere.

## Why this shape

[story.ts](arc.md) finds episodes and stops. What came out was a reverse-chronological stack of unrelated paragraphs — a changelog, not a history — and there was nothing at all saying what was happening *right now*, which is a strange gap in a thing whose whole proposition is watching.

**Cultural weight is measured against the present, not the moment.** `culturalWeight` (`saga.ts:70`) asks whether the rule is still kept, the faith still exists, the ground is still walked around, the name still said. So an episode can become *more* important years after it happened, and the Saga reorders itself as the village changes its mind about what mattered. This is the one genuinely unusual idea here and it is why nothing is cached.

**Threads bond on a lead, an idea, a place or a faith — never on a shared bystander.** `bondBetween` (`saga.ts:119`) deliberately refuses the last one. A conversion arc lists everybody who came round, so in a village of forty almost any two episodes share somebody; threading on that collapsed the whole history into one blob with every other story as a footnote to it. The connectives obey the same rule: "Voar again" is only used when Voar is the *lead* of the new episode, "With Voar among them" when they merely appear in it.

**Eras are cut where the culture turned**, not at round numbers: a faith founded, a congregation split, somebody killed, a name outliving its owner (`HINGES`, `saga.ts:267`). Two turns inside a fortnight count as one.

**Everything works with no API key.** Where the Claude layer has written a passage for an arc it is used in place of the procedural summary; where it has not, the prose still reads as prose. The model is polish, never load-bearing.

`Pulse` (`pulse.ts:35`) is the same discipline pointed at live state: ranked situations, each with somewhere on the map to look. Capped at two per kind, so eight lines are eight different things rather than eight versions of whichever happens most often.

## Shape

- `Thread`: `bond` (`person` | `idea` | `place` | `faith` | `alone`) · `arcs` · `weight` · `prose: string[]`.
- `Era`: `from` · `to` · `title` · `opening` · `threads` · `weight`. Newest first.
- `Pulse`: `kind` · `weight` · `text` · `pos` · `who`.
- `eras(sim)` (`saga.ts:275`) and `pulse(sim)` (`pulse.ts:50`) are the only entry points. Both are pure reads.

Citations: `src/sim/saga.ts:37`, `src/sim/saga.ts:47`, `src/sim/saga.ts:69`, `src/sim/saga.ts:118`, `src/sim/saga.ts:275`, `src/sim/pulse.ts:35`, `src/sim/pulse.ts:50`

## Connected to

- **owns:** nothing.
- **owned-by:** nobody — recomputed every render.
- **joins:** [Arc](arc.md), [StoryRecord](story-record.md), [Religion](../religion/religion.md), [Agent](../agent/agent.md).
- **looks-like-but-is-not:** [ChronicleEntry](chronicle-entry.md). The chronicle is the transcript and keeps everything; these keep almost nothing, and rank what is left.

## If you change this

- **Hits:** `SagaPanel` and `NowPanel` only.
- **Does not hit:** anything at all in the simulation. This is pure output — nothing here can alter a seeded run, and `pulse` in particular is called from the canvas render loop, so it must stay cheap and must never touch `sim.rng`.

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/SagaPanel.tsx` | reads — eras, threads, weight bars |
| `src/ui/NowPanel.tsx` | reads — the live feed |
| `src/ui/WorldCanvas.tsx` | reads — the headline banner and the attention ring |

## See

- Objects: [Arc](arc.md), [StoryRecord](story-record.md)
- Source: `src/sim/saga.ts`, `src/sim/pulse.ts`
