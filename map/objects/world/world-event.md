---
type: object
cluster: world
universe: live
status: verified
verified: 2026-12-13 · main @ 2417f5e + working tree (personal outcomes added; other line numbers not re-checked)
entity: src/sim/types.ts
---

# WorldEvent and EventKind

Something that happened, somewhere, with an intensity. The only channel by which the world reaches a Vesk's mind.

## Why this shape

**`divine` is on the event but invisible to agents.** The player caused it or nature did, and no Vesk can tell the difference — that is the entire premise of the game. The flag exists so the Signs panel can score *whether the theology is aimed at you*, which is a question only the player gets to ask. Any code path that lets an agent read `divine` breaks the premise, not just the balance.

**`magnitude` scales salience, which scales belief generation.** It is the dial between "it rained" and "something meant that."

**`radius` and `pos` make events local**, which is what makes them attributable to a *place*. A global event has no region and cannot found a sacred geography.

`EventKind` deliberately mixes weather (`rain`, `lightning`, `frost`) with life events (`death`, `birth`, `illness`) and fortune (`bounty`, `blight`), because the attribution engine does not care which is which — a birth is as attachable to a rite as a rainbow, and `Ramiul the Sign-Maker` was named over a birth in an observed run.

## Shape

- `id`, `tick`, `kind: EventKind`, `pos`, `radius`, `magnitude` (0..1), `divine`, `subjectId?` (the Vesk it happened *to*, for `death` / `birth` / `illness`).
- 21 kinds: `rain` `storm` `lightning` `sunbeam` `drought` `fog` `hail` `rainbow` `frost` `heat` `quake` `wind` `bounty` `blight` `fire` `death` `birth` `illness`, plus three **personal** outcomes `catch` `empty` `injury` (`types.ts:42`).
- Personal outcomes (`PERSONAL_EVENTS`, `types.ts:86`) always carry `subjectId`, are emitted by a hunting/fishing trip or a work mishap through the `outcome` [Effect](../runtime/effect.md), are never chronicled as something the sky did, strike no decoy (`sim.ts:520`), and only `injury` has physics — on the subject alone (`sim.ts:656`). See [game-and-fish](game-and-fish.md).
- `EVENTS` (`types.ts:40`) holds the per-kind label, glyph, valence and salience.

Citations: `src/sim/types.ts:21`, `:40`, `:61`; emitted at `src/sim/sim.ts:422`; physics at `src/sim/sim.ts:466`

## Connected to

- **owns:** nothing.
- **owned-by:** `Simulation.activeEvents` (an `ActiveEvent`, `sim.ts:99`, is a `WorldEvent` plus a fade clock).
- **joins:** [Belief](../belief/belief.md) via `outcome: EventKind`; [Expectation](../belief/expectation.md) — a matching event resolves one early; [Deity](../religion/deity.md) via `domains`; [Structure](structure.md) — `decoyStruck` (`structures.ts:260`) cares which kind landed where.
- **looks-like-but-is-not:** [StoryRecord](../story/story-record.md). A story record is written *about* things including events; it is not an event.

## If you change this

- **Hits:** `Simulation.emit` (`sim.ts:481`) — the single entry point; `applyPhysics` (`sim.ts:525`) — what it does to the ground; `perceiveEvent` (`beliefs.ts:370`) — what it does to minds; `rollNaturalEvent` (`weather.ts:137`) — its weighted table needs a row for any new kind, or the kind can only ever be caused by the player; `EVENTS` (`types.ts:40`) — a missing entry is a runtime lookup failure in the panels, not a type error, because the record is keyed by the union.
- **Does not hit:** [Needs](../agent/needs-and-traits.md) directly. Events change the *world* (`applyPhysics`), and the changed world changes needs — there is no path from an event to a need that skips the ground.

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/WorldCanvas.tsx` | reads — event flashes |
| `src/ui/SignsPanel.tsx` | reads `divine` — the only consumer of that flag |
| `src/ui/Chronicle.tsx` | reads indirectly, via notes |

## See

- Source: `src/sim/types.ts:61`; emitted at `src/sim/sim.ts:422`
