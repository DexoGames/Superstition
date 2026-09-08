---
type: process
universe: live
status: verified
verified: 2026-09-08 · main @ c838852 + working tree
consumes: [../objects/world/world-event.md, ../objects/belief/action-record.md, ../objects/belief/experience.md, ../objects/belief/hunch.md]
produces: [../objects/belief/belief.md, ../objects/belief/expectation.md]
---

# attribution

Something happened; what caused it? The core movement of the whole project.

## Input → Movement → Output

Takes a [WorldEvent](../objects/world/world-event.md) and one witness. Reads their recent [ActionRecords](../objects/belief/action-record.md) several ways at once, weights every reading by how *novel* its components are to that particular Vesk, and deposits a share of that weight on each as a [Hunch](../objects/belief/hunch.md). Produces a [Belief](../objects/belief/belief.md) when one of those hunches has finally accumulated enough — which is rarely, and never from one occasion.

## Why this shape

**Evidence accumulates; it is not drawn.** This is the change everything else follows from. A weighted lottery over readings made the *content* of belief random and the *process* identical every time, and let nothing carry over between events - the same field could ruin the same crop five summers running and produce five unrelated guesses. Now every plausible reading gets weight, weight decays if nothing repeats it, and what a village ends up believing is what actually kept happening to it. See [Hunch](../objects/belief/hunch.md) for the three wedged constants that make this work at all.

**All readings compete, and none of them wins outright.** A single occasion yields candidates at several grains — the bare act, the act qualified by a circumstance, the place, a person standing there, and pairs of acts read as a sequence or a set. They are not tried in priority order. That is what makes two witnesses to the same lightning strike come to believe different things.

**Novelty is still what decides, but it decides how much a coincidence is worth rather than which ticket wins.** `plausibility` (`beliefs.ts:529`) scales the whole deposit by how good the best available reading was, so a veteran woodcutter - who has no good candidate at all - needs far more before he will say anything. Measured: after the same two coincidences the novice suspects the work at 5.6, the veteran at 3.2. **Removing that factor silently cancels the entire novelty model**, because shares are normalised against the strongest reading and every agent's best candidate then gets the same full share.

**A place can be suspected two ways.** Novelty alone says the valley you have lived in all your life is the last place you would blame, however often it has flooded — which is not how anybody works. `reputation` (`beliefs.ts:129`) is the second road: harm remembered per region, in `experience.harm`, deliberately *not* divided by how often they have been there. Sized to make a place *competitive* with an odd act, not to beat it — at 1.9 every belief in the village became a belief about ground.

**Pair novelty is separate from component novelty**, and without it the mechanism does not fire at all. See [Experience](../objects/belief/experience.md) — facet blame measured 0/40 before `experience.pairs` existed, because everyone has lived thousands of nights.

**Want makes people credulous.** `desperation` (`beliefs.ts:461`) raises the deposit with hunger, thirst, fear and injury. Hard times are when doctrine gets made.

**Three modes, not two,** and `prevent` now has a proper source. A bad, close event puts a Vesk in **dread** of that specific outcome (`beliefs.ts:411`); while dreading they fidget four times as often and reach for acts they have hardly ever performed (`agent.ts:425`); if the feared thing does not return, `wardOff` (`beliefs.ts:697`) deposits on everything they did while frightened, against the outcome that never came. That is how protective rites are born, and it is the natural superstition the old model could not produce — a near miss set a mood flag and changed no behaviour. Relief is deliberately worth about half a normal deposit: one quiet week is not a doctrine, and at full strength `prevent` beliefs outnumbered everything else 349 to 1.

## Steps

1. `perceiveEvent(ctx, agent, event)` — `beliefs.ts:370`. Gate on salience, magnitude, distance, `skepticism`, and `params.superstitionRate` (which crisis raises ×1.6).
2. First, settle expectations: a matching [Expectation](../objects/belief/expectation.md) confirms its belief — or, if that belief was a `prevent`, refutes it, since the thing it was supposed to hold off has just happened (`:431`). Explaining with what you already believe beats inventing.
3. `susceptibility` (`beliefs.ts:467`) — the gain on this occasion. Imagination, event ambiguity, `desperation` (`:461`), ×0.25 if something was already confirmed, ×0.4 if this outcome is already explained, and down with skepticism. It scales *how much evidence gets recorded*; it is no longer the chance of inventing a conviction outright.
4. `readings(agent, log, window, tick)` — `beliefs.ts:295`. Candidates at several grains: leaf act, act + facet, place (novelty **and** `reputation`), person, and pairs read as `then` / `with`.
5. Normalise against the strongest reading (`:526`) and `deposit` (`:599`) `share × susceptibility × plausibility` on every reading above 0.28 of it. Nothing is discarded; nothing wins.
6. `crystallise` (`beliefs.ts:636`) — a hunch becomes a [Belief](../objects/belief/belief.md) only at `noticed >= 2` **and** weight over `CONVICTION × (0.8 + skepticism × 0.5)`. `makeBelief` (`:785`) then sets `mci` from novelty, `emotion` from the event, and attaches a [Deity](../objects/religion/deity.md) if the moment warrants one.
7. Stake an [Expectation](../objects/belief/expectation.md) with `witnesses` from the occasion. Between events, `decayHunches` (`:739`) halves untouched weight every 45 days.

## If you change this

- **Hits:** what the village believes, at every level above it — [Deity](../objects/religion/deity.md) formation, [Religion](../objects/religion/religion.md) founding, [Structure](../objects/world/structure.md) raising, [Covenant](../objects/runtime/covenant.md) winnability. Also `test/mechanisms.ts`: the attribution check had to be **split into isolated and competitive cases** once contagion added competing acts, because a single number could no longer distinguish "attribution is broken" from "there was more to blame".
- **Does not hit:** [Needs](../objects/agent/needs-and-traits.md) and the economy. Attribution reads what a Vesk did; it never changes what they do next. Belief reaches behaviour only through `dreadOf` (`beliefs.ts:991`) and rites.

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/AgentInspector.tsx` | reads — the "why do they think this" indicators |
| `test/mechanisms.ts` | asserts — novelty asymmetry (measured as suspicion weight, not as a win rate), that no conviction forms from one pairing, context learning, individual difference |

## See

- Objects: [Belief](../objects/belief/belief.md), [Term](../objects/belief/term.md), [Experience](../objects/belief/experience.md)
- Source: `src/sim/beliefs.ts:295` (readings), `:370` (perceiveEvent), `:599` (deposit), `:636` (crystallise), `:697` (wardOff)
