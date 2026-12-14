---
type: object
cluster: belief
universe: live
status: verified
verified: 2026-12-13 · main @ 2417f5e + working tree
entity: src/sim/types.ts
---

# Term

What a belief is *about*. Called a "ritual" in the README and the UI; it is `Term` in code, and it is not a `Rite` (see `../religion/religion.md`).

## Why this shape

A discriminated union with nine leaves and four combinators, rather than a record of fields. This is the whole answer to "anything should be able to associate with anything": nothing enumerates the legal combinations, so a sequence of two acts, a qualified act, and a merged either-or rite are the same kind of object and cost the same to add. Adding a fifth leaf gives you every composite involving it for free.

The combinators differ in *when* they must be satisfied, which is the load-bearing distinction:

| Combinator | Satisfied when |
|---|---|
| `all` | every sub-term is true of **one occasion** (chopping wood, at night, in the north woods) |
| `with` | every sub-term is satisfied somewhere in the window, any order |
| `then` | satisfied **in order** — backwards does not count |
| `any` | at least one; usually the residue of two rites being fused |

## Shape

- Leaves: `act` · `facet` · `place` · `person`, and the temporal atoms of the superstition engine: `time` (a [daypart](../world/time.md)) · `moon` (a phase) · `count` (`activity`, `n`: done n times today) · `first` (the day's first act) · `skip` (a habit not yet done today). Combinators: `all` · `with` · `then` · `any`, each holding `terms: Term[]` (`types.ts:153`).
- **Two grains of judgement.** `time` and `moon` are judged on one record like a facet (`ActionRecord.daypart` / `.moon`). `count`, `first` and `skip` are judged against the day: `onOccasion(term, record, day?)` and `satisfiedBy(term, log, day?)` take a `DayView` (`counts`, `first`, `overdue`) built by `dayView` (`beliefs.ts:242`). `count` on one record means "this was at least the nth bout today" (`ActionRecord.bout`).
- Keys (`termKey`, `terms.ts:148`): `t:<part>`, `m:<phase>`, `n:<act>:<n>`, `1:<act>`, `k:<act>`. Interned constructors `timeTerm`, `moonTerm`, `countTerm`, `firstTerm`, `skipTerm` (`terms.ts:129`-`:137`). Extractors `partsIn`, `moonsIn`, `countsIn`, `skippedIn` (`terms.ts:211`-`:224`); `activitiesIn` includes count/first activities but not skipped ones.
- Phrases (`phraseOf`, `terms.ts:364`): "hunting more than once in a day", "going a day without humming", "fishing first thing", "being out at dusk", "going about under the full moon"; `PART_PHRASE` and `MOON_PHRASE` are exported for narration.
- Bounded, deliberately: `MAX_DEPTH = 3`, `MAX_LEAVES = 4`. `valid()` rejects anything larger, so recursion cannot run away and a phrase stays sayable.
- Identity is structural, not referential: `termKey()` serialises a term, and `sameTerm` is key equality. Two Vesk who arrive at the same idea independently hold the *same* term.

Citations: `src/sim/types.ts:153`, `src/sim/terms.ts:31`, `src/sim/terms.ts:148`, `src/sim/terms.ts:255`, `src/sim/terms.ts:307`, `src/sim/terms.ts:364`

## Connected to

- **owns:** nothing — a `Term` is a value, never an entity with an id.
- **owned-by:** [Belief](belief.md) (`subject`), [Covenant](../runtime/covenant.md) (`subject`), `Religion.doctrine` indirectly via lineage.
- **joins:** [ActionRecord](action-record.md) — `onOccasion()` tests one record, `satisfiedBy()` tests a window of them.
- **looks-like-but-is-not:** a `Rite` on `Religion`. A rite is a scheduled gathering; a term is the idea being kept.

## If you change this

- **Hits:** `satisfiedBy` / `onOccasion` (`terms.ts:307`, `:281`) — every confirmation and disconfirmation runs through them; `phraseOf` (`terms.ts:364`) — every user-visible sentence; `termKey` (`terms.ts:148`) — belief identity, so a change to its output silently splits lineages that used to be one; `readings()` (`beliefs.ts:709`) which constructs terms; `compose` (`terms.ts:436`) and `maybeFuse` (`beliefs.ts:1847`); `dreadOf` (`beliefs.ts:1949`), which turns count/skip/time/moon leaves into `limits`/`owed`/`timed`/`parts`/`moons`; `Covenant.subject` matching (`game.ts:65`).
- **Does not hit:** [Deity](../religion/deity.md). A god is attached to a `Belief`, never to a `Term` — you can change the term algebra without touching the pantheon.

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/AgentInspector.tsx` | reads (via `beliefText`) |
| `src/ui/SignsPanel.tsx` | reads |
| `src/ui/PantheonPanel.tsx` | reads |
| `test/mechanisms.ts` | reads — composability checks assert all seven shapes arise unprompted |

## See

- Source: `src/sim/terms.ts`, `src/sim/types.ts:153`

## Note

`lastSatisfying` (`src/sim/terms.ts:332`) is exported here and called by nothing — not by `src/`, not by `test/`. Marked **ghost** in `../../CONTEXT.md`; do not implement against it.
