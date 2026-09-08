---
type: process
universe: live
status: verified
verified: 2026-09-08 · main @ 2013f9b + working tree
consumes: [../objects/world/world-event.md, ../objects/belief/action-record.md, ../objects/belief/experience.md]
produces: [../objects/belief/belief.md, ../objects/belief/expectation.md]
---

# attribution

Something happened; what caused it? The core movement of the whole project.

## Input → Movement → Output

Takes a [WorldEvent](../objects/world/world-event.md) and one witness. Reads their recent [ActionRecords](../objects/belief/action-record.md) several ways at once, weights every reading by how *novel* its components are to that particular Vesk, and draws one. Produces a [Belief](../objects/belief/belief.md) — or nothing, which is the common case.

## Why this shape

**All readings compete in one weighted draw.** A single occasion yields candidate subjects at several grains — the bare act, the act qualified by a circumstance, the place, a person who was standing there, and pairs of acts read as a sequence or a set. They are not tried in priority order; they compete. That is what makes two witnesses to the same lightning strike form different beliefs.

**Novelty is what decides.** Every reading's weight is multiplied by `novelty(count) = 1/(1 + count/22)`. A veteran woodcutter cannot blame the woodcutting — they have done it ten thousand times — so the blame lands on whatever was unusual about the occasion. Measured: veteran blames the bare act 17%, novice 67%.

**Pair novelty is separate from component novelty**, and without it the mechanism does not fire at all. See [Experience](../objects/belief/experience.md) — facet blame measured 0/40 before `experience.pairs` existed, because everyone has lived thousands of nights.

**Three modes, not two.** `prevent` beliefs form here too (`maybeProtective`, `beliefs.ts:467`) and are the ones to watch: they are confirmed by silence, so they win by default unless damped. Formation strength was cut 0.3 → 0.16 and confirmation 0.5 → 0.12 for exactly this reason.

## Steps

1. `perceiveEvent(ctx, agent, event)` — `beliefs.ts:345`. Gate on salience, magnitude, distance, `skepticism`, and `params.superstitionRate` (which crisis raises ×1.6).
2. First, check existing beliefs: a matching [Expectation](../objects/belief/expectation.md) is resolved and the belief confirmed. Explaining with what you already believe beats inventing.
3. Otherwise `readings(agent, log, window, tick)` — `beliefs.ts:277`. Builds candidates: leaf act, act + facet (`:297`–`:300`), place, person, and pairs read as `then` / `with` (`:325`–`:328`).
4. Each weight = recency × facet salience × **pair novelty** × (0.45 + act novelty × 0.55), with the pair term boosted ×1.5.
5. `rng.weighted` picks one; `makeBelief` (`beliefs.ts:485`) sets `mci` from novelty, `emotion` from the event, and attaches a [Deity](../objects/religion/deity.md) via `ensureDeity` if the moment warrants one.
6. Stake an [Expectation](../objects/belief/expectation.md) with `witnesses` from the occasion.

## If you change this

- **Hits:** what the village believes, at every level above it — [Deity](../objects/religion/deity.md) formation, [Religion](../objects/religion/religion.md) founding, [Structure](../objects/world/structure.md) raising, [Covenant](../objects/runtime/covenant.md) winnability. Also `test/mechanisms.ts`: the attribution check had to be **split into isolated and competitive cases** once contagion added competing acts, because a single number could no longer distinguish "attribution is broken" from "there was more to blame".
- **Does not hit:** [Needs](../objects/agent/needs-and-traits.md) and the economy. Attribution reads what a Vesk did; it never changes what they do next. Belief reaches behaviour only through `dreadOf` (`beliefs.ts:709`) and rites.

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/AgentInspector.tsx` | reads — the "why do they think this" indicators |
| `test/mechanisms.ts` | asserts — novelty, context learning, individual difference |

## See

- Objects: [Belief](../objects/belief/belief.md), [Term](../objects/belief/term.md), [Experience](../objects/belief/experience.md)
- Source: `src/sim/beliefs.ts:277`, `:345`
