---
type: object
cluster: agent
universe: live
status: verified
verified: 2026-09-08 · main @ c838852 + working tree
entity: src/sim/types.ts
---

# Mote, Link, GroupAct — the visible social signals

Three short-lived render hints the simulation emits so the player can see social events happen. They are simulation output, not simulation state: deleting all three changes nothing about what the Vesk do.

## Why this shape

The user requirement was "make it very visually obvious what is going on in an NPC's mind or actions, not just with rows of text." These three types are the answer, and they are separate from the logic that spawns them on purpose — the canvas must be able to draw a conversation that already finished.

Each carries `born` and is culled by age in `step()` (`sim.ts:368`–`:261`, against `MOTE_FADE` / `LINK_FADE` / `GROUP_FADE`). They are position snapshots, not references: a `Link` holds two `Vec`s, so it survives and stays put even if one participant dies mid-fade.

`Mote.loud` is the field worth keeping: it separates an act the doer has a belief about from idle fidgeting, which is what lets the canvas show *conviction* rather than just motion.

## Shape

- `Mote` — `pos`, `glyph`, `born`, `colour`, `loud`. A glyph puffing off somebody who just did something.
- `Link` — `from`, `to`, `born`, `colour`, `kind: 'convert' | 'news' | 'quarrel'`. A line drawn between two Vesk for a moment.
- `GroupAct` — `centre`, `members: Vec[]`, `born`, `activity`. A ring of people doing one thing together.

Citations: `src/sim/types.ts:220`, `:229`, `:237`; culled at `src/sim/sim.ts:258`–`:261`; spawned at `src/sim/sim.ts:385` (`spawnMote`), `:400` (`spawnGroupAct`)

## Connected to

- **owns:** nothing.
- **owned-by:** `Simulation.motes` / `.links` / `.groupActs` (`sim.ts:121`–`:100`).
- **joins:** nothing by id — deliberately. They snapshot positions rather than referencing agents.
- **looks-like-but-is-not:** `Agent.feel` and `Agent.says`. Those live on the agent and follow it as it moves; these are stamped on the world where the thing happened.

## If you change this

- **Hits:** `WorldCanvas.tsx:371` (motes, still drawn on the 2D overlay) and `gl/GlWorld.ts:345` (group acts, and the link drawing beside them); `spawnMote` / `spawnGroupAct` (`sim.ts:444`, `:459`); the fade constants in `sim.ts`.
- **Does not hit:** anything the Vesk can perceive. No agent reads a mote, a link, or a group act — the group *effect* on faith is computed in `updateRites` (`religion.ts:536`) from actual co-located agents, not from a `GroupAct`. Removing these three types would leave the simulation numerically identical and the screen blank.

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/WorldCanvas.tsx` | reads — the only consumer |

## See

- Source: `src/sim/types.ts:220`
