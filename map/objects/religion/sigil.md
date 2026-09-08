---
type: object
cluster: religion
universe: live
status: verified
verified: 2026-09-08 · main @ 2013f9b + working tree
entity: src/sim/sigil.ts
---

# Sigil

A small procedural mark, derived deterministically from an id. Every deity and every belief lineage has one.

## Why this shape

**It is derived, never stored.** `sigilFor(id)` is a pure function of the string, so nothing has to persist a mark, migrate one, or keep two copies in sync. Two Vesk on opposite sides of the map with the same mark over their heads are provably talking about the same god.

This is what makes **silent speech** work — the requirement that it be visually obvious what is in an NPC's mind without rows of text. A speech bubble can be sigil + activity glyph + outcome glyph instead of a sentence.

**One generator, two renderers.** `drawSigil` (`sigil.ts:53`) paints to canvas; `sigilPaths` (`sigil.ts:125`) returns SVG path data for `src/ui/Sigil.tsx`. Both consume the same `Sigil`, so the mark over somebody's head and the mark on their sect's card are guaranteed identical rather than merely similar.

Hashing is FNV-1a followed by an LCG for the stroke draws — deliberately not the seeded `Rng`, so generating a sigil never consumes simulation randomness and therefore never shifts a run's RNG sequence. This matters more than it looks: see the RNG note in `../../effects/CONTEXT.md`.

## Shape

- `Sigil` — `strokes: number[]` (indices into 7 stroke primitives), `turns: number[]` (rotation in eighths), `count` (marks in the ring, for strokes that use one).
- `sigilFor(id)` → `Sigil`; `drawSigil(...)` → canvas; `sigilPaths(sigil, r)` → `{ d, fill }[]`.

Citations: `src/sim/sigil.ts:11`, `:20` (`STROKE_KINDS`), `:32`, `:53`, `:125`

## Connected to

- **owns:** nothing.
- **owned-by:** nothing — pure functions over a string.
- **joins:** [Deity](deity.md) by `id`, [Belief](../belief/belief.md) by `lineage`, [Covenant](../runtime/covenant.md) by `id`.
- **looks-like-but-is-not:** `ActivityDef.glyph` (`activities.ts:11`). Those are authored characters for what somebody is *doing*; a sigil is generated and stands for an *idea*.

## If you change this

- **Hits:** every mark in the run changes appearance, since ids are unchanged but the mapping is not — cosmetic, but total. `Sigil.tsx`, `WorldCanvas.tsx` head-drawing, `PantheonPanel`, `CovenantPanel`. The stability check in `test/mechanisms.ts` asserts the same id yields the same mark and that a hundred ids stay near-unique.
- **Does not hit:** anything numeric. No simulation value derives from a sigil, and generating one draws no `rng` — so a change here cannot alter a run.

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/Sigil.tsx` | reads — inline SVG for panels |
| `src/ui/WorldCanvas.tsx` | reads — canvas marks over heads |

## See

- Source: `src/sim/sigil.ts`
