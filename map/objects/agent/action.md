---
type: object
cluster: agent
universe: live
status: verified
verified: 2026-12-13 · main @ 2417f5e + working tree (hunt/fish added; other line numbers not re-checked)
entity: src/sim/actions.ts
---

# ActionDef

An action as a value: what it is worth right now, where it happens, and what one tick of it does.

## Why this shape

There used to be no such thing as "an action". There was an `ActionKind` union and three separate `switch` statements over it — one to choose, one to pick a destination, one to carry it out — plus a vigour cost table in `species.ts` keyed by the same names. Adding one meant editing four places correctly.

`ACTIONS` is typed `{ readonly [K in ActionKind]: ActionDef<K> }` — a mapped type over the union, so **omitting one is a compile error**. That is not decoration. It immediately found `sow`, which had been in `ActionKind` since the first commit with no case in any of the three switches: sowing is an activity performed inside `tend`, nothing had ever set it as an action, and nothing had noticed.

**One score, one scale.** What used to be a critical-need urgency pass plus three hand-written interrupts (standing on closed ground, carrying news, a rite gathering) is now the top of one range: anything above `PREEMPT` (8) breaks a commitment, because a strong enough pull breaks concentration. Nothing else is special. `pilgrimage` shows why this beats the flat interrupt it replaced — it is now scaled by `spare`, so a hungry village no longer walks out on its own harvest to go and kneel.

`effect` returns [Effects](../runtime/effect.md) and mutates nothing, which is what makes `Agent.deliberation` possible: the full ranked scoring is available to the inspector for free, because scoring became a pure thing you can look at.

## Shape

- `kind` · `label` · `vigour` · `haste` · `commit` — data the three switches used to hold in three places.
- `score(s: Situation): number` — 0 means ineligible; above `PREEMPT` it overrides a commitment.
- `target(s: Situation): Vec | null`
- `effect(s: Situation, arrived: boolean): Effect[]`
- `Situation` (`actions.ts:40`) is gathered once per turn by `situationOf` (`actions.ts:759`) so no score has to go and look: dread, religion, `spare`, ripe fields, unfinished houses, a cold fire, an escape from closed ground.
- `decide` (`actions.ts:817`) scores every action and returns the best plus the ranking.
- `rite` and `wander` score 0 permanently: set from outside (`updateRites`) or reached as a fallback, never chosen.
- `hunt` and `fish` (`actions.ts:738`, `:751`) are **trips**, not tasks: walk out, wait at the grounds for `PATIENCE`, then `resolveTrip` ends in a personal outcome. Both share `tripScore` (`actions.ts:810`) and `tripEffect` (`:842`), and only Vesk with a `knack` ever score them. See [game-and-fish](../world/game-and-fish.md).
- `forage` eats `store.meat` before `store.grain` (meat spoils); `chop` and `build` roll a rare `mishap` injury on their beat (`actions.ts:561`, `:612`).

Citations: `src/sim/actions.ts:62`, `src/sim/actions.ts:88`, `src/sim/actions.ts:186`, `src/sim/actions.ts:659`, `src/sim/actions.ts:696`, `src/sim/agent.ts:185`

## Connected to

- **owns:** the vigour cost per action, which used to live in `species.ts`. That file keeps only body constants now.
- **owned-by:** `ACTIONS`, the one table.
- **joins:** [Effect](../runtime/effect.md) — `effect()` returns them; `Agent.action` / `Agent.commitUntil` / `Agent.deliberation`.
- **looks-like-but-is-not:** an `ActivityDef` (`activities.ts:11`). An **action** is what a Vesk is trying to do this turn; an **activity** is an act that gets recorded, can be believed about, and composes with facets. The `tend` action performs the `sow` or the `tend` activity depending on the state of the field.

## If you change this

- **Hits:** survival, immediately and across the board — every score competes with every other. `commit` interacts with `choose` (`agent.ts:223`): a same-kind decision renews the commitment **without re-targeting**, because arriving sets `target` to `null` and that null is the signal the action reads to start doing the thing. Getting this wrong once meant nobody ever finished drinking, and four villages in eight starved.
- **Does not hit:** [Term](../belief/term.md) or facets. An action never hand-authors an act-in-a-circumstance; `perform` (`agent.ts:348`) stamps circumstances, and "chopping wood at night" stays the intersection of one act and one facet.

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/AgentInspector.tsx` | reads — `label`, and renders `deliberation` as scored bars |
| `src/ui/NowPanel.tsx` | reads — the whole village's current business |
| `src/ui/WorldCanvas.tsx` | reads — `intentLine` (`gl/GlWorld.ts:528`), the one-line readout drawn over a figure at zoom |

## See

- Process: [agent-turn](../../processes/agent-turn.md)
- Source: `src/sim/actions.ts`
