---
type: object
cluster: belief
universe: live
status: verified
verified: 2026-09-08 · main @ c838852 + working tree
entity: src/sim/types.ts
---

# Hunch

A suspicion that is not a belief yet. The single most important change to how these people think.

## Why this shape

Attribution used to be a lottery: an event happened, every reading of the last few minutes was weighted, `rng.weighted` drew one, and a fully-formed conviction appeared. Two consequences, both bad. The *content* of belief was random and the *process* was identical every run - high-variance content on a zero-variance procedure, which is exactly what "too random, and yet samey" describes. And nothing accumulated: a drought that ruined the same field five summers running produced five independent draws rather than one hardening certainty about that field, so the world's actual history barely shaped what anybody believed.

Now every reading of every event deposits weight on a hunch; hunches decay over weeks; a belief crystallises only when one has accumulated enough **and** has been fed by more than one occasion. Coincidence fades, repetition convinces.

**Novelty still decides, but it decides differently.** It used to pick which ticket won. It now sets how much a coincidence is *worth to you*, through `plausibility` (`beliefs.ts:529`), which scales the whole deposit by how good the best available reading actually was. That is the load-bearing subtlety: shares are taken against the strongest reading so a busy morning is not worth more than a quiet one, and without the second factor that normalisation silently cancels the entire novelty model - veteran and novice convince in the same two coincidences.

**Three numbers are wedged against each other** and cannot be tuned independently (`beliefs.ts:560`-`:585`):

| | |
|---|---|
| `HUNCH_HALFLIFE` 45 days | sets the level sustained suspicion plateaus at |
| `CONVICTION` 3.0 | must sit *under* that plateau or villages believe nothing at all |
| the deposit gain, 40 | must be low enough that one occasion cannot clear the threshold |

Set the threshold above the plateau and most villages go their whole existence with an empty pantheon. Set it low enough that a single deposit clears it and the "noticed at least twice" floor becomes the only thing deciding anything, flattening novelty, scepticism and plausibility into the same two coincidences for everyone.

## Shape

- `key` (term + outcome + mode), `subject`, `outcome`, `mode`, `weight`, `noticed`, `firstTick`, `lastTick`.
- `deposit` (`beliefs.ts:599`) adds evidence; `crystallise` (`:648`) turns the heaviest into a `Belief`; `decayHunches` (`:723`) fades them on a sweep every eighth of a day.
- Capped at `MAX_HUNCHES` 80, evicting the lightest.

Citations: `src/sim/types.ts:186`, `src/sim/beliefs.ts:498`, `:604`, `:648`, `:723`

## Connected to

- **owns:** nothing. Held by value on `Agent.hunches`.
- **owned-by:** [Agent](../agent/agent.md).
- **joins:** [Term](term.md) as its subject, [Belief](belief.md) as what it becomes.
- **looks-like-but-is-not:** a low-confidence `Belief`. A belief with confidence 0.1 is something they hold and act on weakly; a hunch is something they have *not said out loud* and which drives no behaviour at all.

## If you change this

- **Hits:** whether any belief ever forms. Judge on 8-16 seeds over at least 40 days, and check *both* that convictions appear and that the novelty asymmetry survives - the two pull in opposite directions and it is easy to fix one by destroying the other.
- **Does not hit:** [transmission](../../processes/transmission.md). A belief that has crystallised spreads by the ordinary encounter machinery; hunches are private and never pass between heads.

## See

- Process: [attribution](../../processes/attribution.md)
- Source: `src/sim/beliefs.ts:560`
