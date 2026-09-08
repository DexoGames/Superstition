---
type: process
universe: live
status: verified
verified: 2026-09-08 · main @ c838852 + working tree
consumes: [../objects/belief/belief.md, ../objects/agent/agent.md, ../objects/agent/encounter-field.md]
produces: [../objects/belief/belief.md, ../objects/agent/social-signals.md]
---

# transmission

How an idea gets from one Vesk to another, and what it turns into on the way.

**Half of what used to be here has moved.** Whether an idea spreads is now one output of the general [encounter](encounter.md) function — not a path of its own with its own eligibility check. What stays here is the part that was always emergent: the copying, the structural drift, and the lineage bookkeeping.

## Input → Movement → Output

An encounter yields a `transmission` in 0..1. If the roll succeeds, `adopt` (`beliefs.ts:834`) copies the belief. The copy shares the original's `lineage` but may arrive mutated. Produces a second holder, a `convert` link weighted by the exchange's `heat`, a chronicle note and a `conversion` story record.

## Why this shape

**There is no decision left in this file.** `converse` used to answer two quite different questions at once — should this spread, and what happens to it structurally when it does. The first is a judgement about two people meeting and belongs in `resolve`; the second is this. By the time `adopt` is called the decision is made.

**Whether it spreads is a region, not a branch.** High novelty and low contradiction give transmission; high contradiction and lopsided certainty give transmission *and* concession, which is a conversion by defeat — something the old separate `argue` path could not produce at all. See the table in [encounter](encounter.md).

**Biased transmission survives intact.** What crosses is not random: `emotion`, `mci` (minimal counterintuitiveness — mildly odd ideas are more memorable) and the speaker's `charisma` all weight which belief is offered (`interaction.ts:192`) and how hard it is pressed (`push`, `interaction.ts:274`).

**Mutation on copy** (`mutate`, `beliefs.ts:880`) at `params.mutationRate`, drawn from facets the *listener* actually knows. An idea drifts toward the experience of whoever holds it — you cannot inherit a belief about a circumstance you have never been in.

**`lineage` survives mutation, `id` does not.** That is what lets prevalence, doctrine and the History graph track one idea across a village while individual copies differ.

**Encounters are a proximity field, not a sample.** Every pair within `REACH` is a candidate every tick, held down by a per-Vesk `COOLDOWN` rather than by a sampling rate (`sim.ts:778`). This is what makes crowd size a real input: a pair alone and a pair in the middle of a crowd are now two points in the same continuous space.

## Steps

1. `encounterPass` picks pairs — `sim.ts:772`.
2. `fieldOf` chooses the offer and measures its novelty to the listener — `interaction.ts:88`, `:148`.
3. `resolve` produces `transmission` — `interaction.ts:285`.
4. `exchangeEffects` rolls it against `params.transmissionRate` and emits an `adopt` effect — `interaction.ts:379`.
5. `Simulation.spreadBelief` → `adopt` — copies with shared lineage, possibly mutated, prunes — `sim.ts:929`, `beliefs.ts:834`.
6. `readMeeting` names it afterwards; `resolveMeeting` writes the link, the note and the record — `reading.ts:49`, `sim.ts:820` (`resolveMeeting`).
7. Separately: after a big event a witness carries news (`carryNews`, `sim.ts:436`) and the `proselytise` action walks them to somebody who has not heard it, at which point an entirely ordinary encounter happens.

## If you change this

- **Hits:** congregation formation, and through it everything downstream — sects, doctrine, structures, and survival. Transmission volume is the single most sensitive number in the simulation: too low and no sect ever forms, too high and prohibitions reach three holders early, close off the map, and the village starves avoiding its own ground. **Judge on 8–16 seeds.**
- **Does not hit:** [attribution](attribution.md). Nothing here forms a belief from an event.

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/WorldCanvas.tsx` | reads — `convert` links, weighted by `Link.heat` |
| `src/ui/NowPanel.tsx` | reads — who is going round telling people |
| `src/ui/AgentInspector.tsx` | reads — influence, and the last encounter's field |

## See

- Processes: [encounter](encounter.md), [attribution](attribution.md)
- Objects: [Belief](../objects/belief/belief.md), [Field/Exchange](../objects/agent/encounter-field.md)
- Source: `src/sim/beliefs.ts:534`, `src/sim/interaction.ts:262`
