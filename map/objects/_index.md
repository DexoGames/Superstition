# Noun index

Every noun in the tree, one line each. `verified` cards cite `path:line`; `stub` cards are honest placeholders.

## belief/ — what an idea is

| Noun | Card | Owned by | Status |
|---|---|---|---|
| `Term` | [term](belief/term.md) | `src/sim/types.ts:119`, `src/sim/terms.ts` | verified |
| `Belief` | [belief](belief/belief.md) | `src/sim/types.ts:146` | verified |
| `ActionRecord` | [action-record](belief/action-record.md) | `src/sim/types.ts:133` | verified |
| `Expectation` | [expectation](belief/expectation.md) | `src/sim/types.ts:215` | verified |
| `Agent.experience` | [experience](belief/experience.md) | `src/sim/types.ts:180` | verified |
| `Hunch` | [hunch](belief/hunch.md) | `src/sim/types.ts:201` | verified |

## agent/ — what a Vesk is

| Noun | Card | Owned by | Status |
|---|---|---|---|
| `Agent` | [agent](agent/agent.md) | `src/sim/types.ts:376` | verified |
| `Needs` / `Traits` | [needs-and-traits](agent/needs-and-traits.md) | `src/sim/types.ts:223`, `:201` | verified |
| the Vesk (species constants) | [vesk](agent/vesk.md) | `src/sim/species.ts` | verified |
| `Link` / `GroupAct` / `Mote` | [social-signals](agent/social-signals.md) | `src/sim/types.ts:350`–`:243` | verified |
| `ActionDef` / `ACTIONS` | [action](agent/action.md) | `src/sim/actions.ts:221`, `:186` | verified |
| conduct (`Agent.rite` / `balked` / `waiting`) | [conduct](agent/conduct.md) | `src/sim/conduct.ts` | verified |
| `Field` / `Exchange` | [encounter-field](agent/encounter-field.md) | `src/sim/types.ts:324`, `:293` | verified |
| trust / uncertainty (`Agent.trust`, `familiar`, `uncertainty`) | [trust](agent/trust.md) | `src/sim/trust.ts` | verified |

## world/ — ground, sky, and what is built on it

| Noun | Card | Owned by | Status |
|---|---|---|---|
| `World` / `Tile` | [world-and-tile](world/world-and-tile.md) | `src/sim/world.ts:4`, `types.ts:5` | verified |
| `Tile.game` / `Tile.fish` / `Agent.trip` — hunting and fishing | [game-and-fish](world/game-and-fish.md) | `src/sim/hunting.ts` | verified |
| `WeatherState` / `WeatherCell` | [weather](world/weather.md) | `src/sim/types.ts:640`, `:460` | verified |
| `WorldEvent` / `EventKind` | [world-event](world/world-event.md) | `src/sim/types.ts:21`, `:61` | verified |
| `Structure` | [structure](world/structure.md) | `src/sim/types.ts:556` | verified |
| region and time of day | [region-and-time](world/region-and-time.md) | `src/sim/context.ts` | verified |
| the day, and every rate | [time](world/time.md) | `src/sim/time.ts` | verified |

## religion/ — private ideas becoming public gods

| Noun | Card | Owned by | Status |
|---|---|---|---|
| `Deity` | [deity](religion/deity.md) | `src/sim/types.ts:504` | verified |
| `Religion` | [religion](religion/religion.md) | `src/sim/types.ts:522` | verified |
| `Sigil` | [sigil](religion/sigil.md) | `src/sim/sigil.ts:11` | verified |

## story/ — what gets written down

| Noun | Card | Owned by | Status |
|---|---|---|---|
| `StoryRecord` | [story-record](story/story-record.md) | `src/sim/types.ts:595` | verified |
| `Arc` | [arc](story/arc.md) | `src/sim/types.ts:613` | verified |
| `ChronicleEntry` | [chronicle-entry](story/chronicle-entry.md) | `src/sim/types.ts:578` | verified |
| `Era` / `Thread` / `Pulse` | [narrative](story/narrative.md) | `src/sim/saga.ts:48`, `:38`; `src/sim/pulse.ts:35` | verified |

## runtime/ — machinery, not fiction

| Noun | Card | Owned by | Status |
|---|---|---|---|
| `Simulation` / `SimParams` | [simulation](runtime/simulation.md) | `src/sim/sim.ts:63`, `types.ts:666` | verified |
| `Rng` | [rng](runtime/rng.md) | `src/sim/rng.ts:5` | verified |
| `Covenant` / `GameState` | [covenant](runtime/covenant.md) | `src/sim/game.ts:166`, `:165` | verified |
| `LlmLayer` | [llm-layer](runtime/llm-layer.md) | `src/sim/llm.ts:55` | verified |
| `PowerDef` | [powers](runtime/powers.md) | `src/sim/powers.ts:9` | verified |
| `StatSample` | [stat-sample](runtime/stat-sample.md) | `src/sim/types.ts:630` | verified |
| `Effect` | [effect](runtime/effect.md) | `src/sim/effects.ts:32` | verified |

## Not nouns

`src/sim/types.ts` (declaration file), `src/sim/activities.ts` and `src/sim/names.ts` (vocabulary tables — cited from the cards that use them), `src/ui/*` (surfaces — listed on each card's **Surfaces** table).
