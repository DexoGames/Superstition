---
type: object
cluster: belief
universe: live
status: verified
verified: 2026-09-08 · main @ c838852 + working tree
entity: src/sim/types.ts
---

# Expectation

A prediction a belief has staked: this outcome, by this deadline. Resolving it is what turns a held idea into evidence for or against itself.

## Why this shape

The deadline is what makes disconfirmation possible at all. Without it a `do` belief is never wrong — the rain simply has not come *yet*. With it, silence becomes an answer.

`witnesses` sits on the expectation rather than the belief because it is a property of the occasion, not of the idea: a thing that worked while forty people watched convinces harder than the same thing done alone, and one belief accumulates both kinds of evidence over its life.

**The asymmetry is in the resolution, not the type.** At `resolveExpectations` (`beliefs.ts:260`), a `prevent` belief whose deadline passes with nothing happening is *confirmed* — weakly, at 0.12; every other mode is disconfirmed. That single branch is why protective rites are the hardest superstitions to kill, and it is exactly the kind of thing a tidying pass deletes.

## Shape

- `beliefId`, `outcome: EventKind`, `deadline: number`, `witnesses: number`.
- Lives in `Agent.expectations`; resolved once, then dropped.

Citations: `src/sim/types.ts:184`, `src/sim/beliefs.ts:242`

## Connected to

- **owns:** nothing.
- **owned-by:** [Agent](../agent/agent.md) `.expectations`.
- **joins:** [Belief](belief.md) by `beliefId`; [WorldEvent](../world/world-event.md) — an arriving event of the right kind resolves one early.
- **looks-like-but-is-not:** `Religion.nextRite`. That is a schedule for a gathering; this is a testable claim.

## If you change this

- **Hits:** `resolveExpectations` (`beliefs.ts:260`) and through it `confirmBelief` / `disconfirmBelief` (`:167`, `:191`); `perceiveEvent` (`beliefs.ts:370`), which can satisfy one early; the partial-reinforcement and extinction checks in `test/mechanisms.ts`.
- **Does not hit:** transmission. `adopt` (`beliefs.ts:834`) copies beliefs, never expectations — a borrowed idea starts with no stake of its own.

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/AgentInspector.tsx` | reads — what a Vesk is currently waiting on |

## See

- Source: `src/sim/types.ts:184`; resolved at `src/sim/beliefs.ts:242`
