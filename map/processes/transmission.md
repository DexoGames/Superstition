---
type: process
universe: live
status: verified
verified: 2026-12-14 · main @ 2417f5e + working tree
consumes: [../objects/belief/belief.md, ../objects/belief/hunch.md, ../objects/agent/agent.md, ../objects/agent/encounter-field.md]
produces: [../objects/belief/belief.md, ../objects/belief/hunch.md, ../objects/agent/social-signals.md]
---

# transmission

How a view gets from one Vesk to another. Four roads, and talk is the slowest of them for anything about luck.

## Input → Movement → Output

| Road | Where | What crosses | `learnedFrom.how` |
|---|---|---|---|
| **watching** | `watchOutcome` (`observe.ts`) after every `emit` | a personal outcome (catch/empty/injury) seen within `SEE_REACH` 6, or a sharp world event laid at a nearby person's act → `vicarious` (`beliefs.ts`) deposits on the *watcher's* ledger, read from the *model's* log | `saw` |
| **over-imitation** | `copyPractice` / `keepPractices` (`observe.ts`) | a successful hunter's odd pre-trip acts, copied as an `Agent.practices` entry and performed before the watcher's own trips — no belief needed | (not a belief) |
| _(all)_ | `adopt`, `dedupeEvidence` (`beliefs.ts`) | `adopt` refuses a rule about the same subject that points the other way from one already held at >0.25 (one says do it, the other shun it); that is argument, not news. Told evidence is deduplicated by occasion (`dedupeEvidence`: tick, who, outcome). A retelling that drifted keeps one story, marked "Half-heard from X, who told it differently". | — |
| **kin** | `teachKin` (`observe.ts`), and birth (`sim.ts` `maybeBirth`) | a parent's practices, then their most confident rule, unmutated, at high confidence | `kin` |
| **scolding** | `scold` (`observe.ts`), from a `seen_breaking` meeting | a communal taboo enforced in public; compliance from conformity and standing | `scolded` |
| **talk** | encounter → `adopt` effect → `hear` (`observe.ts`) | almost always *planted*: a hunch seeded with the teller's story, weighted by [trust](../objects/agent/trust.md), recording the teller in `Hunch.told`. Taken whole only as a communal warning from somebody believed (a minority of tellings), or once enough believed people have said the same thing (illusory truth). Borne out later by the hearer's own luck, it becomes `told` with `borne: true` | `told` |

## Why this shape

**Hearsay is a suspicion.** Round 1 took communal rules on at a 0.38 base and 71% of all beliefs arrived by talk. Now `hear` deposits the teller's story on the hearer's ledger (amount ×(0.25 + trust·0.6), ×0.3 if it is not their work). Two short-cuts: a communal *warning* is taken whole with chance `(trust·0.8 + conformity·0.15 + veneration·0.3 + … − 0.1)·0.45` (negativity bias, but not wholesale); and when the summed trust of distinct tellers in `Hunch.told` passes `0.95 + skepticism·0.8 − conformity·0.35 − uncertainty·0.4` (two family members, or about four acquaintances, for somebody middling), it is believed without being seen (illusory truth). A rival consensus can now also form around a shared copied *practice* (see `maybeSchism`).

**Trust scales every road** - see [trust](../objects/agent/trust.md). `prestige` (which sets the vicarious gain and copying) adds `(trustIn − 0.32)·0.6` in place of the old kin bonus; scold compliance weighs `trustIn(breaker, watcher)·0.45` in place of the parent bonus; `revealDoctrine` is unchanged.

**Agreement pools.** Told a rule they already hold (same subject, outcome and mode, another lineage), a hearer gains a little confidence (`0.05·(0.4 + trust)`) and, if unaffiliated and the teller is at least as sure, re-labels their copy with the teller's lineage (moving its `learnedFrom` key). Separately reached convictions become one idea a faith can gather around, without anyone being talked into anything. Without it, faiths per village fell from 1.33 to 0.83 once hearsay became a suspicion.

**Many at once is one idea.** When several people form the same rule from the same event in the same tick (two deaths in a row in the south fields, and everyone who was there), the later ones take the first one's lineage and the chronicle line is extended ("…Beves, Vad and 10 more came away thinking the same.") rather than repeated (`onFormed`, `sim.ts`).

**A planted hunch keeps the teller's lineage.** `Hunch.lineage` / `Hunch.from` are set by `hear`; `crystallise` re-uses them, so hearsay later borne out counts as the same idea spreading, not a fresh one.

**Watching is the watcher's reading of the model's life.** Novelty is the watcher's, cues are the model's; skip/first cues are dropped unless they share a household. A watched belief takes the model's lineage when the model holds the same subject and outcome.

**Threat travels.** The encounter's adopt roll is ×1.35 for warnings and ×0.65 for promises (`exchangeEffects`).

**Mutation** happens only on `told` copies.

## Steps

1. `emit` → `perceiveEvent` for everyone → `watchOutcome` (`sim.ts`).
2. Per turn, `keepPractices` performs copied acts one per `PRACTICE_STEP` at the start of the matching work.
3. Per encounter, `teachKin` before `meet`; after, `seen_breaking` → `scold`; `adopt` effects → `Simulation.spreadBelief` → `hear`.
4. `chronicleLine` decides what is said: first crossing out of a household or faith, conversions, loud rows, one line per enforced rule. Ordinary tellings are silent.

## If you change this

- **Hits:** sect formation and schism (judge on 8 seeds — single runs swing wildly), census prevalence, structures raised from shared beliefs.
- **Does not hit:** first-hand [attribution](attribution.md).

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/*` | reads `Link.kind` `scold`/`copy`, `Feeling` `scorn`, `Agent.learnedFrom`, `Agent.practices` |
| `test/mechanisms.ts` | "How views pass between them" section |

## See

- Source: `src/sim/observe.ts`, `src/sim/beliefs.ts` (`vicarious`, `adopt`), `src/sim/interaction.ts` (`witnessedViolation`, `stake`)
