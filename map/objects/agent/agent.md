---
type: object
cluster: agent
universe: live
status: verified
verified: 2026-09-08 · main @ c838852 + working tree
entity: src/sim/types.ts
---

# Agent

One Vesk. Called a villager in the README and the UI; `Agent` in code. The largest interface in the tree and the one most things reach into.

## Why this shape

Five groups of fields, and the boundaries between them matter more than the fields do:

**Body** (`needs`, `health`, `age`, `pos`) is what the simulation of survival runs on. **Mind** (`beliefs`, `expectations`, `experience`, `log`) is what the simulation of superstition runs on. **Standing** (`religionId`, `devotion`, `veneration`, `descendantOf`, `grudges`, `pressure`) is social. **Presentation** (`says`, `feel`, `testimony`, `activity`, `facing`) exists so the canvas can show what is happening without the renderer computing anything. **Readout** (`deliberation`, `lastMeeting`) exists so a player can see the reasoning; nothing reads it back, and writing it consumes no randomness.

The one field that looks like an optimisation and is not: **`commitUntil`**. Without it, agents re-plan every tick, dither between two equally-scored needs, and die standing beside water. It is a correctness field, and how it is renewed matters as much as that it exists — see [agent-turn](../../processes/agent-turn.md).

`pressure` is the only place in the design where an output feeds back into an input. It is the sum of every nearby Vesk's `coercion` against this one, decays 0.976 per tick, feeds `arousal`, and is what `reckoning` applies its ninth power to. It replaced the three-condition gate on mob violence, so it is the field to watch if killings ever stop being rare.

`strayingSince` is nullable rather than a boolean because the behaviour needs a start time — brack starvation takes their sense of what they were doing, and how long they have been gone is what the others explain.

## Shape

- Identity and body: `id`, `name`, `pos`, `home`, `age`, `alive`, `health`, `needs`, `traits`, `mood`.
- Doing: `action: ActionKind`, `activity: ActivityId` (the last thing actually done, for the icon), `target`, `commitUntil`, `facing`.
- Mind: `log: ActionRecord[]`, `beliefs: Belief[]`, `expectations`, `experience`, `habits`.
- Standing: `deityIds`, `religionId`, `devotion`, `veneration`, `descendantOf`, `parentIds`, `grudges`, `pressure`, `lastConverse` (which is now the encounter cooldown, not a gossip timer).
- Holdings: `wood`, `homeId`.
- Presentation: `says`, `feel`, `testimony`, `news`.
- Condition: `strayingSince`.
- Readout, pure output: `deliberation: { kind, score }[]`, `lastMeeting: { withId, withName, tick, field, exchange, reading }`.

Citations: `src/sim/types.ts:244`, `:260` (`commitUntil`), `:418` (`pressure`), `:423`–`:432` (readout)

## Connected to

- **owns:** [Belief](../belief/belief.md), [Expectation](../belief/expectation.md), [ActionRecord](../belief/action-record.md), [Experience](../belief/experience.md) — all by value, all dying with the agent.
- **owned-by:** `Simulation.agents` (`sim.ts:111`); `Simulation.living` is the filtered view everything else uses.
- **joins:** [Religion](../religion/religion.md) by `religionId`, [Deity](../religion/deity.md) by `deityIds`, [Structure](../world/structure.md) by `homeId`, other agents by `grudges` / `parentIds` / `descendantOf`.
- **looks-like-but-is-not:** a `Deity` with `mortalId` set. That is a god who *used to be* an agent — euhemerisation (`religion.ts:216`) copies the name across; it does not keep a reference to a living Vesk.

## If you change this

- **Hits:** `makeAgent` (`agent.ts:41`) — every new field needs a default here **and** in the stubs in `test/mechanisms.ts`, which have broken on exactly this four times; `updateAgent` (`agent.ts:133`); `Simulation.kill` / `maybeBirth`; `drawFigure` / `drawHeads` (`src/ui/WorldCanvas.tsx`) if it is a presentation field; `AgentInspector`. A field that the encounter field should read also needs a line in `fieldOf` (`interaction.ts:88`).
- **Does not hit:** [Weather](../world/weather.md) and [World](../world/world-and-tile.md). The sky and the ground do not read agents — the coupling is one-way, agents read the world.

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/WorldCanvas.tsx` | reads — figure, pose, icon, mood mark, follow camera |
| `src/ui/AgentInspector.tsx` | reads — the full mind |
| `src/sim/llm.ts` | reads — testimony prompts |
| `test/mechanisms.ts` | writes — fixture agents |

## See

- Source: `src/sim/types.ts:244`; behaviour at `src/sim/agent.ts`
