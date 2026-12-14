---
type: process
universe: live
status: verified
verified: 2026-12-13 · main @ 2417f5e + working tree
consumes: [../objects/world/world-event.md, ../objects/belief/action-record.md, ../objects/belief/experience.md, ../objects/belief/hunch.md, ../objects/world/time.md]
produces: [../objects/belief/belief.md, ../objects/belief/expectation.md]
---

# attribution

Something happened; what caused it? The core movement of the whole project.

## Input → Movement → Output

Takes a [WorldEvent](../objects/world/world-event.md) and one witness. Reads their recent [ActionRecords](../objects/belief/action-record.md) *and the shape of their day so far* many ways at once, weights each reading by how unusual it is for that Vesk, and deposits on each as a [Hunch](../objects/belief/hunch.md) with an evidence episode attached. Produces a [Belief](../objects/belief/belief.md) when a hunch has been noticed on two occasions and its *contingency* strength stands out from the rest of the ledger — or, for one's own injury, sometimes after one.

## Why this shape

**Superstitions are built from atoms, not chosen from a menu.** A reading is a [Term](../objects/belief/term.md) composed from leaves: what was done, where, in what circumstance, beside whom — and, since the superstition engine, *when* (part of day, moon), *how many times today* (`count`), *first thing* (`first`), and *what was left undone* (`skip`). "Never hunt twice in a day" is `count(hunt, 2)` that happened to be on the record before a storm, twice.

**Evidence accumulates; it is not drawn.** Every plausible reading gets weight, weight decays if nothing repeats it, and what a village ends up believing is what kept happening to it.

**People count hits and discount misses** (illusory correlation). `hunchStrength` (`beliefs.ts:1450`) is weight × hits / (hits + missBias·misses + strayBias·strays): a cue that came and was not followed (cell B, recorded by `watchFor` `beliefs.ts:609` expiring in `resolveExpectations` `:638`) and an outcome that came without the cue (cell C, `perceiveEvent` `:1176`) both count, but under-weighted — more so for the credulous. Cell D (neither) is never counted. This is what keeps "hunting brings an empty trip" from forming merely because people hunt a lot.

**Distinctiveness is conditional.** `unusualFor` (`beliefs.ts:312`) is 1 − P(circumstance | act): night fishing is suspicious to someone who always fishes by day, not to the night fisher.

**The bar is relative, floored, and loaded.** `crystallise` (`beliefs.ts:1509`) needs the candidate to stand out `STANDOUT`× from the *rest* of the ledger (excluding itself — measured against itself the bar rose exactly as fast as the evidence), above `FLOOR`, scaled by skepticism and by how many beliefs are already held (`BUDGET`). Crossing it makes conviction likely, not certain, so people with near-identical ledgers do not all have the epiphany on the same tick.

**Whose event it is matters.** `proximityTo` (`beliefs.ts:966`): a personal outcome (catch, empty trip, injury) is felt in full by its subject and only seen by bystanders, who do not attribute it to their own acts. A birth or death sets kin looking for a cause wherever it happened; a stranger's death witnessed close is explained at half strength; a stranger's birth, or any birth or death only heard of, is news — it can confirm a belief someone already holds, but deposits nothing. This is what ended the old lock-step epiphanies, where half the village formed the same belief on the same tick. The outcome's own act is the setting, not a suspect: an empty hunt is never blamed on "hunting". Every other reading of a personal outcome is scoped to that task by `scopeToTask` (`beliefs.ts`), for the subject and for watchers (`vicarious`): a circumstance becomes `all[hunt, with-others]` ("hunting with others"), another act becomes `then[touchtree, hunt]`, and anything that will not fit is dropped. Left bare, an empty hunt taught "being with others draws empty hands", and the believer refused company all day.

**Only misfortune asks "if only".** Omission (`skip`) readings are offered only for bad outcomes (counterfactual asymmetry).

**One-trial learning, for one's own hurt only.** A salient injury may form a tentative avoid belief from one episode (`ONE_TRIAL_FLOOR`, with a temperament roll), held at confidence 0.3.

**Failure refines rather than refutes.** `disconfirmBelief` (`beliefs.ts:407`) may call `refine` (`:447`): the qualifier the convincing episodes shared (hour, place, moon, circumstance) is added to the rite, keeping its lineage. Elaborate rites are old rites.

**Protective rites come from relief.** Dread of a feared outcome makes Vesk fidget; when it does not return, `wardOff` (`beliefs.ts:1627`) deposits `prevent` on what they did, narrated as "waiting for the storm; it never came".

## Steps

1. `perceiveEvent` — `beliefs.ts:985`. Proximity, salience, harm memory, mood, dread.
2. Settle expectations and clear [watches](../objects/belief/hunch.md) the event confirms; the complementary outcome (catch↔empty) counts as a miss.
3. `readings(agent, log, window, tick, view, valence)` — `beliefs.ts:709`. Per record: act, act+facet, act+time, time, act+moon, moon, place; pairs `then`/`with`; day grain: `count`, `first`, `skip`. Rest is not "being out". Persons (non-personal events only).
4. `merge` (`:888`) dedupes by key so one occasion is one notice; normalise against the strongest; `deposit` (`:1457`) `share × susceptibility × habituation × plausibility` with the episode from `makeEpisode` (`:1260`).
5. `crystallise` (`:1509`) as above; `tellEvidence` (`:1336`) turns each episode into one shown-not-told line on `Belief.evidence`, which `Simulation.formationLine` notes in the chronicle.

## If you change this

- **Hits:** what the village believes, and through `dreadOf` (`beliefs.ts:1949`) what it does — count limits, owed habits, feared hours and moons now change behaviour. Tests in `test/mechanisms.ts` under "When, how many times, and what was left undone".
- Calibrate with a 6-seed × 40-day run: formation 3–15 per village per 10 days, ≥30% temporal/count/order/omission/moon cues, every belief with evidence.

## See

- Objects: [Belief](../objects/belief/belief.md), [Term](../objects/belief/term.md), [Experience](../objects/belief/experience.md), [Time](../objects/world/time.md)
- Source: `src/sim/beliefs.ts:709` (readings), `:985` (perceiveEvent), `:1457` (deposit), `:1509` (crystallise), `:1627` (wardOff), `:447` (refine)
