---
type: object
cluster: belief
universe: live
status: verified
verified: 2026-09-08 · main @ 2013f9b + working tree
entity: src/sim/types.ts
---

# Term

What a belief is *about*. Called a "ritual" in the README and the UI; it is `Term` in code, and it is not a `Rite` (see `../religion/religion.md`).

## Why this shape

A discriminated union with four leaves and four combinators, rather than a record of fields. This is the whole answer to "anything should be able to associate with anything": nothing enumerates the legal combinations, so a sequence of two acts, a qualified act, and a merged either-or rite are the same kind of object and cost the same to add. Adding a fifth leaf gives you every composite involving it for free.

The combinators differ in *when* they must be satisfied, which is the load-bearing distinction:

| Combinator | Satisfied when |
|---|---|
| `all` | every sub-term is true of **one occasion** (chopping wood, at night, in the north woods) |
| `with` | every sub-term is satisfied somewhere in the window, any order |
| `then` | satisfied **in order** — backwards does not count |
| `any` | at least one; usually the residue of two rites being fused |

## Shape

- Leaves: `act` · `facet` · `place` · `person`. Combinators: `all` · `with` · `then` · `any`, each holding `terms: Term[]`.
- Bounded, deliberately: `MAX_DEPTH = 3`, `MAX_LEAVES = 4`. `valid()` rejects anything larger, so recursion cannot run away and a phrase stays sayable.
- Identity is structural, not referential: `termKey()` serialises a term, and `sameTerm` is key equality. Two Vesk who arrive at the same idea independently hold the *same* term.

Citations: `src/sim/types.ts:119`, `src/sim/terms.ts:22`, `src/sim/terms.ts:57`, `src/sim/terms.ts:94`, `src/sim/terms.ts:118`, `src/sim/terms.ts:130`

## Connected to

- **owns:** nothing — a `Term` is a value, never an entity with an id.
- **owned-by:** [Belief](belief.md) (`subject`), [Covenant](../runtime/covenant.md) (`subject`), `Religion.doctrine` indirectly via lineage.
- **joins:** [ActionRecord](action-record.md) — `onOccasion()` tests one record, `satisfiedBy()` tests a window of them.
- **looks-like-but-is-not:** a `Rite` on `Religion`. A rite is a scheduled gathering; a term is the idea being kept.

## If you change this

- **Hits:** `satisfiedBy` / `onOccasion` (`terms.ts:118`, `:130`) — every confirmation and disconfirmation runs through them; `phraseOf` (`terms.ts:161`) — every user-visible sentence; `termKey` (`terms.ts:57`) — belief identity, so a change to its output silently splits lineages that used to be one; `readings()` (`beliefs.ts:277`) which constructs terms; `compose` (`terms.ts:214`) and `maybeFuse` (`beliefs.ts:636`); `Covenant.subject` matching (`game.ts:93`).
- **Does not hit:** [Deity](../religion/deity.md). A god is attached to a `Belief`, never to a `Term` — you can change the term algebra without touching the pantheon.

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/AgentInspector.tsx` | reads (via `beliefText`) |
| `src/ui/SignsPanel.tsx` | reads |
| `src/ui/PantheonPanel.tsx` | reads |
| `test/mechanisms.ts` | reads — composability checks assert all seven shapes arise unprompted |

## See

- Source: `src/sim/terms.ts`, `src/sim/types.ts:119`

## Note

`lastSatisfying` (`src/sim/terms.ts:151`) is exported here and called by nothing — not by `src/`, not by `test/`. Marked **ghost** in `../../CONTEXT.md`; do not implement against it.
