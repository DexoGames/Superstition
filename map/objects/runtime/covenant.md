---
type: object
cluster: runtime
universe: live
status: verified
verified: 2026-09-08 · main @ c838852 + working tree
entity: src/sim/game.ts
---

# Covenant and GameState

The game layer: a commandment you must make them believe, and the state tracking whether you have. Called *the commandment* in the UI.

## Why this shape

**The game is laid over the simulation, not built into it.** `updateGame` returns immediately unless `mode === 'covenant'` (`game.ts:181`), so Observe mode leaves the world untouched and the sandbox stays a first-class mode rather than a stripped-down game.

**The objective is stated in their terms, not yours.** You are not asked to cause rain; you are asked to get them to *believe something about* rain. There is no button for that — only weather, and patience. That asymmetry is the whole design, and it is why `Covenant.subject` is a [Term](../belief/term.md): the goal is expressed in the same language the Vesk think in.

**Commandments are drawn from what this village has actually done** (`makeCovenant`, `game.ts:51`–`:59`), falling back to the full vocabulary only if nobody has done anything. So the task is hard but never impossible — you are never asked to make them believe something about an act they will never perform.

**`share` and `confidence` scale with `kept`**, which is the difficulty curve: 0.4 + up to 0.3 more, and harder commandments add a circumstance (`qualified`, `:63`), which is far more work because you must catch them doing the thing at the right *moment*, repeatedly.

**`godhood` measures being believed in, not being understood** (`game.ts:149`) — the share of the living who credit *somebody* with what happens, whether or not they have got you right.

## Shape

- `Covenant` — `id`, `subject: Term`, `outcome: EventKind`, `mode: 'do' | 'avoid' | 'prevent'`, `share`, `confidence`, `keptAt`, `bornTick`.
- `GameState` — `mode: 'observe' | 'covenant'`, `covenant`, `kept` (also the difficulty), `lost`, `history[]`.
- Gating: no commandment before tick 400 or with fewer than 4 alive (`game.ts:185`); progress checked every 40 ticks (`:196`).

Citations: `src/sim/game.ts:21`, `:50`, `:63`, `:86`, `:148`, `:165`, `:180`, `:185`, `:196`

## Connected to

- **owns:** its `subject` [Term](../belief/term.md).
- **owned-by:** `Simulation.game`.
- **joins:** [Belief](../belief/belief.md) — `progressOf` (`:86`) counts holders by exact `sameTerm` match plus mode, outcome and confidence; [Sigil](../religion/sigil.md) by `id`.
- **looks-like-but-is-not:** a [Religion](../religion/religion.md)'s doctrine. Doctrine emerges from the village; a covenant is imposed from outside and the village never knows it exists.

## If you change this

- **Hits:** `CovenantPanel.tsx`; `progressOf` — matching is *exact* on the term, so any change to `termKey` (`terms.ts:116`) silently makes commandments unwinnable; `sim.note` / `recordStory` on completion (`game.ts:205`–`:208`).
- **Does not hit:** the simulation, in either mode. Nothing in `agent.ts`, `beliefs.ts` or `religion.ts` reads `GameState` — the Vesk cannot be nudged toward a commandment, which is what makes winning one mean something. Verified by the Observe-mode check in `test/mechanisms.ts`, which asserts no covenant is ever set.

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/CovenantPanel.tsx` | reads, and writes `mode` |
| `test/mechanisms.ts` | reads — commandment set, starts unmet, completes when believed |

## See

- Source: `src/sim/game.ts`
