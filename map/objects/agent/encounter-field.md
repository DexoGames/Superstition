---
type: object
cluster: agent
universe: live
status: verified
verified: 2026-09-08 · main @ c838852 + working tree
entity: src/sim/types.ts
---

# Field / Exchange

The continuous input and output space of an encounter. `Field` is what one Vesk brings to bear on another; `Exchange` is what it did. Neither has a member that names a kind of interaction.

## Why this shape

Flat records of scalars, deliberately — not a union, not a variant, not a tagged anything. A union would be a place to write down the kinds of encounter there are, which is the thing this design exists to remove.

`Field` is **directed**. `fieldOf(ctx, self, other, near)` describes what *self* brings; an encounter builds two and resolves two. That is the whole mechanism by which the winner of an argument stopped needing to be chosen.

Two members carry more weight than the rest:

- **`contradiction`** unifies what used to be two functions with two names. A doctrinal incompatibility (`contradicts`, `conflict.ts:20`) and a prohibition broken in plain sight (`witnessedViolation`, `interaction.ts:239`) are the same quantity measured two ways, and whichever is sharper wins. When it comes from a witnessed act there is no belief of theirs to move, and that is carried as `against === null` rather than as a branch.
- **`ambient`** — the mean ill-will the *bystanders* hold toward the other — is what lets a crowd do something a pair cannot. It is also why the proximity-field encounter source matters: sampled pairs could not see it.

`Exchange` members are all 0..1 and independent. A meeting can be simultaneously warm and slightly corrosive; nothing forces one reading.

## Shape

- `Field`: `overlap` `contradiction` `novelty` `regard`(-1..1) `grudge` `ambient` · `conviction` `charisma` `standing` `arousal` · `yielding` · `closeness` `audience` `backing` `duress` `expendable` `sated`.
- `Exchange`: `transmission` `concession` `hardening` `enmity` `affinity` `entrainment` `coercion` `heat`.
- Built by `fieldOf`; consumed by `resolve`, which is pure, total and contains no branch.
- `Agent.pressure` (`types.ts:484`) is the accumulator `coercion` sums into. It decays 0.976/tick and feeds back into `arousal` — the only loop in the design, and deliberately damped (see the `(1 - f.grudge * 0.7)` term on `enmity`, which exists because an earlier draft let ill feeling manufacture more of itself and every Vesk ended up loathing a dozen others).

Citations: `src/sim/types.ts:239`, `src/sim/types.ts:293`, `src/sim/interaction.ts:87`, `src/sim/interaction.ts:262`, `src/sim/interaction.ts:246`

## Connected to

- **owns:** nothing. Both are values, built per encounter and kept only as a readout on `Agent.lastMeeting` (`types.ts:493`).
- **owned-by:** nobody. `Agent.lastMeeting` holds a copy for the inspector; nothing reads it back.
- **joins:** [Belief](../belief/belief.md) — `offer` and `against` are beliefs; [Effect](../runtime/effect.md) — `exchangeEffects` turns an `Exchange` into them.
- **looks-like-but-is-not:** a `Reading` (`reading.ts:21`). That is a *label* applied after the fact. It never appears in a `Field` and never influences an `Exchange`.

## If you change this

- **Hits:** everything social. Adding a `Field` member is cheap and safe; changing a coefficient in `resolve` is not — see the tuning note in [encounter](../../processes/encounter.md). The `hardening` term and the `coercion` exponent are the two that have already killed villages.
- **Does not hit:** [attribution](../../processes/attribution.md) or [Term](../belief/term.md). Beliefs move between heads here; they are never formed here.

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/AgentInspector.tsx` | reads — renders the field as labelled bars |
| `src/sim/reading.ts` | reads — names the result |
| `test/mechanisms.ts` | reads — asserts each named behaviour is a reachable region |

## See

- Process: [encounter](../../processes/encounter.md)
- Source: `src/sim/interaction.ts`, `src/sim/types.ts:239`
