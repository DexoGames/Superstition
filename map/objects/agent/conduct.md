---
type: object
cluster: agent
universe: live
status: verified
verified: 2026-12-13 · main @ 2417f5e + working tree
entity: src/sim/conduct.ts
---

# Conduct

How a belief changes what a Vesk visibly *does*. No type of its own: a policy layer (`conduct.ts`) plus four optional fields on `Agent` — `rite`, `balked`, `waiting`, `stillUntil` — and three `Feeling`s, `balk`, `watch` and `unease`.

## Why this shape

**Belief has to be seen, not read.** Before this layer, beliefs reached behaviour only through idle fidgets and a few hard-coded "taboo act scores zero" checks. A village could hold forty convictions and go about its day unchanged; belief-driven behaviour measured about 1% of what agents did. Now every belief shape maps onto something the figure does differently, and nothing here writes a chronicle line.

**Rules are read generically.** Nothing enumerates belief shapes. `shape` (`conduct.ts:309`) asks whether *starting this act now* would satisfy an avoid belief's subject. It uses a hypothetical `ActionRecord` and the same matcher (`onOccasion`/`satisfiedBy`) that attribution forms beliefs with. So "not twice", "not at dusk", "not under the dark moon", "not with others" and "not without the morning hum" are all handled by the same lines. The hard-coded `s.dread.activities.has(...)` gates in `actions.ts` are gone for the same reason.

**A refusal is shown.** `refuse` (`conduct.ts:415`) fires only when the rule took away what would otherwise have won, or what they were already walking to. It produces a stop, a `balk` feel, a few words ("Not twice."), and a short hold (`stillUntil`). A rule too weak to take the act away is not a refusal: they do it anyway, and `afterPerform` (`:737`) reacts afterwards. Repeated refusals of the same act, or under the same rule, within half a day are silent (`balked.rule`). A rule about a circumstance names the act it is about: "No hunting with others.", not "Not with others."

**Hours and moons are waited out**, not obeyed by giving the work up. `waiting` keeps them idle near home until the part of the day passes (`holding`, `:379`).

**Rites happen where the work is.** `onStart` (`:455`) runs after `setAction`. It looks for a do/prevent belief tied to the work: by naming it, by its outcome (catch/empty/injury → hunting, fishing, chopping), or by evidence that the work preceded the outcome. If one exists, `Agent.rite` holds the acts until they have been kept one per beat at the site (`conductEffect`, `:586`). An avoid rule with a `skip` leaf ("going out without the hum") is kept by doing the omitted act first.

**Rites are improvised before they are believed.** `improvise` (`:502`) has a frightened Vesk, or one fresh from an empty trip, make an unfamiliar gesture before going back out. That puts a ritual act right before the work in memory, which is the shape a pre-task rite is later learned from (Keinan; Lang et al.).

**Rites are occasions, not tics.** A whole devotion rite at a loose end is kept at most every `DEVOTION_GAP` (0.3 day); between them a believer keeps one piece of it in passing. Looking up at the sky (`lookUp`) is rate-limited to `LOOK_GAP` (0.4 day) except after a pre-task or undoing rite. Before these gaps an anxious idle believer ran the same rite back to back all day.

**Copied practices are kept as rites.** A way of setting out copied by watching a successful hunter (`observe.ts` `copyPractice`) is kept through `keepPractice` as a `task` rite at the grounds, drawn step by step like a believed one, so what was learned by watching can itself be watched.

**Anxiety makes rites longer and stricter.** `rigid` (`:547`) repeats acts like clapping and spinning 3 to 5 times depending on anxiety, dread and lost safety.

**The Skinner loop is closed.** A do-belief about work multiplies that action's score when its circumstances hold. Gesture rites become whole in-place rites at a loose end. Both raise the rate of the believed act: measured, clapping goes from 1.0 to 11.8 records per believer-day.

## Shape

- `conduct.ts`: `shape`, `holding`, `refuse`, `onStart`, `conductEffect`, `daily`, `afterPerform`, `defying`, `rooted`, `keptRite`; `conductStats` is pure output for diagnostics and tests.
- `Agent.rite { beliefId, acts, step, then, until, here?, at?, why? }`: `why` is `task | first | owed | undo | devotion`.
- `Agent.balked { activity, tick, rule? }` · `Agent.waiting { activity, reason, since }` · `Agent.stillUntil`.
- `Situation.part`, `.moon`, `.view` (`actions.ts`) and `Decision.restrained`, `.swayed`.

Citations: `src/sim/conduct.ts:309`, `:379`, `:415`, `:455`, `:586`, `:643`, `:737`; `src/sim/agent.ts:214`, `:241`, `:272`, `:387`; `src/sim/actions.ts:956`

## Connected to

- **owns:** nothing.
- **owned-by:** the [agent-turn](../../processes/agent-turn.md).
- **joins:** [Belief](../belief/belief.md) (it reads beliefs and never writes one), [Term](../belief/term.md) (matching), [ActionDef](action.md) (scores bent in `decide`), `dreadOf` (limits for idle gestures).
- **looks-like-but-is-not:** `religion.ts` rites, the scheduled congregational gathering. `Agent.rite` is one Vesk keeping their own rite before a piece of work.

## If you change this

- **Hits:** the Skinner loop (more doing means more coincidence, which means more belief), so attribution rates downstream; village food when refusals bite (check population on 6 seeds × 40 days); the renderer, which draws `balk`, `watch`, `unease` and `rite`.
- **Does not hit:** what anybody believes. Conduct never deposits, crystallises or edits a belief directly. The beliefs it causes come from the ordinary attribution path, because doing changes what there is to attribute.

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/*` | reads `feel`, `rite`, `balked`, `waiting` |
| `test/mechanisms.ts` "Belief, shown in what they do" | asserts, by controlled comparison |

## See

- Process: [agent-turn](../../processes/agent-turn.md)
- Source: `src/sim/conduct.ts`
