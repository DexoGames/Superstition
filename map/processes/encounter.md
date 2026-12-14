---
type: process
universe: live
status: verified
verified: 2026-12-13 · main @ 2417f5e + working tree
consumes: [../objects/belief/belief.md, ../objects/agent/agent.md, ../objects/agent/encounter-field.md]
produces: [../objects/runtime/effect.md, ../objects/story/story-record.md, ../objects/agent/social-signals.md]
---

# encounter

Two Vesk near each other. One function, both directions, no branch on what kind of meeting it is.

**Replaces `conflict-escalation`.** That card described five separately-dispatched paths — `converse`, `argue`, `witnessTransgression`, `considerViolence`, `joinIn`. They no longer exist as paths.

## Input → Movement → Output

Takes two living Vesk within `REACH` and everyone close enough to be part of it. Builds a [Field](../objects/agent/encounter-field.md) for each direction, resolves each into an `Exchange`, and returns [Effects](../objects/runtime/effect.md). Produces belief transmission, confidence movement both ways, grudges, warmth, entrainment, and accumulated pressure — and, afterwards and downstream, a name for what it was.

## Why this shape

**There is no such thing as a kind of encounter.** `resolve` (`interaction.ts:273`) contains no branch. It is arithmetic over four derived quantities — `push`, `give`, `accord`, `friction` — and every output is a product of those and the raw field. Which of the five old behaviours a meeting resembles is decided by where its inputs land, not by an eligibility check run beforehand.

**Both directions, every time.** `meet` (`interaction.ts:426`) calls `fieldOf` twice and `resolve` twice. The winner of an argument is `advantage = xf.concession - xr.concession` and nothing had to pick one. This also produced a behaviour the old code could not express at all: a lopsided field yields large `concession` **and** `transmission` in the same direction — the loser of an argument taking on what beat them.

**A broken rule and a doctrinal contradiction are the same quantity.** `witnessedViolation` (`interaction.ts:239`) reads what the other has done in the last 40 ticks against what this one holds forbidden, and it feeds the same `contradiction` field. The asymmetry — nothing of theirs to knock down, because they made no claim — is carried as `against === null`, which is data, not a code path.

**Naming happens afterwards and cannot feed back.** `readMeeting` (`reading.ts:49`) is called by `Simulation.resolveMeeting` (`sim.ts:820`) *after* `applyEffects`. Its labels are a taxonomy of regions, not of behaviours; two encounters either side of one of its lines came out of the same arithmetic. Same discipline as `story.ts`, same reason.

**Violence has no gate.** This is the deliberate trade, and it is the thing to watch. The three simultaneous conditions (crisis, ≥3 grudges over 0.65, cooldown plus minimum village size) are now continuous terms — `duress`, `ambient`, `expendable`, `sated`. Each meeting's `coercion` is summed into `Agent.pressure`, decayed 0.976 per tick (`agent.ts:119`), and `reckoning` (`interaction.ts:537`) applies `pressure^9 × 4.5e-4`. **Rarity is a property of the curve, not of a rule.** If you retune `resolve`, the killing-frequency checks in `test/mechanisms.ts` are the only thing standing between you and a village that eats itself every season.

**Avoidance is physical.** `avoids()` no longer filters who may speak to whom. A grudge over 0.6 pushes two Vesk apart on the ground (`agent.ts:227`), so a feud partitions the village spatially and the halves stop hearing each other because they are not in the same place.

## Steps

1. `encounterPass` (`sim.ts:772`) — every living pair within `REACH` (4) whose `lastConverse` is `COOLDOWN` (10) ticks old; nearest eligible partner, one meeting per Vesk per tick.
2. `witnesses` (`sim.ts:802`) — everyone within `WITNESS_REACH` (6) of either.
3. `fieldOf` × 2 (`interaction.ts:88`) — contradiction, overlap, offer, novelty, grudge, ambient, audience, backing, regard, duress, expendable, sated.
4. `resolve` × 2 (`interaction.ts:273`) — pure, total, branch-free.
5. `exchangeEffects` × 2 (`interaction.ts:365`) — the only randomness in the path.
6. `applyEffects` (`effects.ts:106`) — the only writing.
7. `readMeeting` (`reading.ts:49`) — a name, a chronicle line, a link colour. Nothing reads it back.
8. `pressurePass` (`sim.ts:884`) → `reckoning` (`interaction.ts:537`) — the far tail.

Separately, and reading a *different output of the same function*: `drawnIn` (`interaction.ts:466`), called from `perform` (`agent.ts:348`), decides who falls in with an act. This was `joinIn`.

## If you change this

- **Hits:** transmission volume, and therefore congregation formation, `updateStructures` (a prohibition reaching three holders closes ground), and survival — a village that closes too much of its own map starves. **Judge on 8–16 seeds.** Two coefficients have already been found by measurement rather than taste, and both failed in the same way — too much shared experience, too many prohibitions, a map the Vesk could not walk on:
  - `hardening` gave a flat bonus for having spoken at all. Every belief drifted to ~0.76 confidence unaided and every village died. It is now multiplied by `backing × audience`: social proof needs a society present.
  - `entrainment` at 1.2 formed crowds constantly. Mean harvests over eight seeds: 108 at 1.0, 77 at 1.2. Crowds are not free — every joiner gets an `ActionRecord`.
- **Does not hit:** [attribution](attribution.md). Nothing here forms a belief from an event; ideas only move between heads. `adopt` (`beliefs.ts:834`) still owns the copying and the structural drift.

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/AgentInspector.tsx` | reads — the last encounter's field vector and where it landed |
| `src/ui/gl/GlWorld.ts` | draws — pressure rings (`:372`), converging figures, link heat |
| `src/ui/WorldCanvas.tsx` | reads — link weight is `Link.heat`, not link kind |
| `src/sim/pulse.ts` | reads — "a crowd is tightening around X" |

## See

- Objects: [encounter-field](../objects/agent/encounter-field.md), [Belief](../objects/belief/belief.md), [Effect](../objects/runtime/effect.md)
- Source: `src/sim/interaction.ts`, `src/sim/reading.ts:49`, `src/sim/sim.ts:704`

## Broken rules (2026-12)

`witnessedViolation` (`interaction.ts`) now requires the whole rule to be satisfied by what the other was seen doing (`satisfiedBy` over their recent records and `dayView`), and weights the offence by `stake`: 1 for communal outcomes, 0.35 for personal luck. A `seen_breaking` reading is no longer chronicled; `resolveMeeting` hands it to `scold` (`observe.ts`), which draws a `scold` link, sets `scorn` on both, and may make the breaker stop and take the rule on. What gets a chronicle line is decided by `chronicleLine` (`observe.ts`), not by `readMeeting`.
