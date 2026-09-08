# Noun index

Every noun in the tree, one line each. `verified` cards cite `path:line`; `stub` cards are honest placeholders.

## belief/ — what an idea is

| Noun | Card | Owned by | Status |
|---|---|---|---|
| `Term` | [term](belief/term.md) | `src/sim/types.ts:119`, `src/sim/terms.ts` | verified |
| `Belief` | [belief](belief/belief.md) | `src/sim/types.ts:146` | verified |
| `ActionRecord` | [action-record](belief/action-record.md) | `src/sim/types.ts:133` | verified |
| `Expectation` | [expectation](belief/expectation.md) | `src/sim/types.ts:184` | verified |
| `Agent.experience` | [experience](belief/experience.md) | `src/sim/types.ts:273` | verified |

## agent/ — what a Vesk is

| Noun | Card | Owned by | Status |
|---|---|---|---|
| `Agent` | [agent](agent/agent.md) | `src/sim/types.ts:244` | verified |
| `Needs` / `Traits` | [needs-and-traits](agent/needs-and-traits.md) | `src/sim/types.ts:192`, `:201` | verified |
| the Vesk (species constants) | [vesk](agent/vesk.md) | `src/sim/species.ts` | verified |
| `Link` / `GroupAct` / `Mote` | [social-signals](agent/social-signals.md) | `src/sim/types.ts:220`–`:243` | verified |
| `ActionDef` / `ACTIONS` | [action](agent/action.md) | `src/sim/actions.ts:62`, `:186` | verified |
| `Field` / `Exchange` | [encounter-field](agent/encounter-field.md) | `src/sim/types.ts:239`, `:293` | verified |

## world/ — ground, sky, and what is built on it

| Noun | Card | Owned by | Status |
|---|---|---|---|
| `World` / `Tile` | [world-and-tile](world/world-and-tile.md) | `src/sim/world.ts:8`, `types.ts:5` | verified |
| `WeatherState` / `WeatherCell` | [weather](world/weather.md) | `src/sim/types.ts:447`, `:460` | verified |
| `WorldEvent` / `EventKind` | [world-event](world/world-event.md) | `src/sim/types.ts:21`, `:61` | verified |
| `Structure` | [structure](world/structure.md) | `src/sim/types.ts:364` | verified |
| region and time of day | [region-and-time](world/region-and-time.md) | `src/sim/context.ts` | verified |

## religion/ — private ideas becoming public gods

| Noun | Card | Owned by | Status |
|---|---|---|---|
| `Deity` | [deity](religion/deity.md) | `src/sim/types.ts:312` | verified |
| `Religion` | [religion](religion/religion.md) | `src/sim/types.ts:330` | verified |
| `Sigil` | [sigil](religion/sigil.md) | `src/sim/sigil.ts:11` | verified |

## story/ — what gets written down

| Noun | Card | Owned by | Status |
|---|---|---|---|
| `StoryRecord` | [story-record](story/story-record.md) | `src/sim/types.ts:402` | verified |
| `Arc` | [arc](story/arc.md) | `src/sim/types.ts:420` | verified |
| `ChronicleEntry` | [chronicle-entry](story/chronicle-entry.md) | `src/sim/types.ts:386` | verified |
| `Era` / `Thread` / `Pulse` | [narrative](story/narrative.md) | `src/sim/saga.ts:37`, `pulse.ts:35` | verified |

## runtime/ — machinery, not fiction

| Noun | Card | Owned by | Status |
|---|---|---|---|
| `Simulation` / `SimParams` | [simulation](runtime/simulation.md) | `src/sim/sim.ts:80`, `types.ts:473` | verified |
| `Rng` | [rng](runtime/rng.md) | `src/sim/rng.ts:5` | verified |
| `Covenant` / `GameState` | [covenant](runtime/covenant.md) | `src/sim/game.ts:21`, `:165` | verified |
| `LlmLayer` | [llm-layer](runtime/llm-layer.md) | `src/sim/llm.ts:54` | verified |
| `PowerDef` | [powers](runtime/powers.md) | `src/sim/powers.ts:8` | verified |
| `StatSample` | [stat-sample](runtime/stat-sample.md) | `src/sim/types.ts:437` | verified |
| `Effect` | [effect](runtime/effect.md) | `src/sim/effects.ts:32` | verified |

## Not nouns

`src/sim/types.ts` (declaration file), `src/sim/activities.ts` and `src/sim/names.ts` (vocabulary tables — cited from the cards that use them), `src/ui/*` (surfaces — listed on each card's **Surfaces** table).
