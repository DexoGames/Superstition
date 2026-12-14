# effects — what a change hits

One job: given a change you are about to make, name the cards to open. This is a catalog, not a waterfall — the waterfalls live on the cards, and if this file and a card disagree, **fix the card** and then this line.

## Before anything else: three facts that are invisible from the code

These cost real time in this project and no file states them.

**0. Every rate is per *day*, and the day is 480 ticks.** Nothing in `src/sim` should contain a bare per-tick decimal; they go through `perDay()` / `days()` in [time](../objects/world/time.md). Two ways to get this wrong, both of which look like balance problems rather than arithmetic ones: multiplying by the wrong day length, and forgetting that sparse-sweep rates (`world.update`, timber regrowth) are charged per *visit* rather than per tick. Read that card before touching a number.

**1. The RNG sequence couples everything to everything.** One seeded `Rng` per run (`src/sim/rng.ts:5`). Any change that consumes a different number of draws — an added `rng.chance()`, a reordered loop, a constant that changes how often a branch is taken — shifts the entire downstream sequence. **Every seed then produces a different world.** A village that was thriving dies, and it looks like a regression in whatever you touched. Judge changes on **8–16 seeds in aggregate**, never on one, and never compare a single seed against a previous run.

**2. `perform()` (`src/sim/agent.ts:279`) is the only funnel.** It is the sole entry point where activity, facets, region and `near` are recorded together. Anything that changes agent state without going through it is invisible to belief formation permanently — no error, no test failure, just a Vesk who can never be blamed for what they did. One call can write *several* records: `perform` → `drawnIn` (`interaction.ts:466`) returns everyone who falls in with the act, and each of them gets a record too (`agent.ts:369`), which is how a group rite gives the whole congregation the same evidence. A new field on `ActionRecord` must be filled in both loops.

**3a. Decisions do not mutate.** Everything that decides — `ActionDef.score` / `.target` / `.effect`, `resolve`, `exchangeEffects`, `reckoning`, `drawnIn` — returns [Effects](../objects/runtime/effect.md), and `applyEffects` (`effects.ts:106`) is the only thing that writes. Reaching into `sim` from inside a decision function compiles fine and quietly breaks the property the inspector is built on.

**3b. Tick order in `step()` (`src/sim/sim.ts:220`) is causal.** Weather before ground before agents before gossip. And slow systems run on different cadences — faith %40, structures %120, births %170, sift %300. A change tested over 100 ticks never reaches the sift and looks inert.

## If you are changing…

| Change | Open these |
|---|---|
| how beliefs form, or what they can be about | [Hunch](../objects/belief/hunch.md) **first** — belief is accumulated now, not drawn — then [attribution](../processes/attribution.md), [Term](../objects/belief/term.md), [Belief](../objects/belief/belief.md), [Experience](../objects/belief/experience.md) |
| what a belief makes them *do* (refusals, waiting, pre-task rites, reactions to breaking a rule) | [conduct](../objects/agent/conduct.md), then [agent-turn](../processes/agent-turn.md) |
| any rate, interval or duration | [time](../objects/world/time.md) |
| where the village is, or why it moves | nothing to open: `recentre` (`economy.ts:155`) is six lines and there is no migration system. The village is where the roofs and the people are; dread moves the people. |
| what confirms or refutes a belief | [Expectation](../objects/belief/expectation.md), [attribution](../processes/attribution.md) — check the `prevent` branch at `beliefs.ts:431` before touching anything |
| what a Vesk does with its turn | [agent-turn](../processes/agent-turn.md), [action](../objects/agent/action.md), [Needs and Traits](../objects/agent/needs-and-traits.md), [the Vesk](../objects/agent/vesk.md) |
| any survival or balance number | [the Vesk](../objects/agent/vesk.md), [agent-turn](../processes/agent-turn.md), then **fact 1 above** |
| how ideas spread | [encounter](../processes/encounter.md), [transmission](../processes/transmission.md), [trust](../objects/agent/trust.md), [Belief](../objects/belief/belief.md) — spreading is one region of one function now, not a path; every road is scaled by `trustIn` |
| what a failed rite does to the holder (doubt, digging in, uncertainty) | [trust](../objects/agent/trust.md) — `disconfirmBelief` takes an `error`; only a hard failure (≥0.5) can make a committed holder dig in |
| anything two Vesk do to each other | [encounter](../processes/encounter.md), [encounter-field](../objects/agent/encounter-field.md) — and read the tuning note before touching a coefficient in `resolve` |
| what a Vesk can *do* | [action](../objects/agent/action.md) — one value in `ACTIONS`; the mapped type will not let you forget a case |
| any decision function | [Effect](../objects/runtime/effect.md) — return effects, do not write |
| the Saga, the live feed, or any prose | [narrative](../objects/story/narrative.md) — all pure output |
| gods, sects, schism, rites | [rites-and-gods](../processes/rites-and-gods.md), [Deity](../objects/religion/deity.md), [Religion](../objects/religion/religion.md) — a schism can split on a shared rival belief *or* a shared copied practice the prophet does not keep |
| the weather or a god power | [Weather](../objects/world/weather.md), [PowerDef](../objects/runtime/powers.md), [WorldEvent](../objects/world/world-event.md) |
| the ground, terrain, or settlement siting | [World and Tile](../objects/world/world-and-tile.md) — read the siting note; three attempts at giving villages elbow room each made survival worse and were reverted |
| anything built on the map | [Structure](../objects/world/structure.md), [rites-and-gods](../processes/rites-and-gods.md) |
| adding an activity or a facet | [region-and-time](../objects/world/region-and-time.md), [Term](../objects/belief/term.md), [Experience](../objects/belief/experience.md), and `poseFor` (`src/ui/Figure.ts:51`) or it draws as a default stance |
| adding an `EventKind` | [WorldEvent](../objects/world/world-event.md) — needs an `EVENTS` entry, an `applyPhysics` branch, and a `rollNaturalEvent` row, or it can only ever be player-caused (a *personal* kind instead goes in `PERSONAL_EVENTS` and is emitted with a `subjectId`) |
| hunting, fishing, game, fish, meat, injuries at work | [game-and-fish](../objects/world/game-and-fish.md) — check deaths and stored wood over ≥ 12 seeds; hunting competes with chopping for labour |
| adding an `Agent` field | [Agent](../objects/agent/agent.md) — `makeAgent` **and** the stubs in `test/mechanisms.ts`, which have broken on exactly this four times |
| the game, or the commandment | [Covenant](../objects/runtime/covenant.md) — matching is exact on `termKey`, so a term-serialisation change makes commandments unwinnable |
| story sifting or the Saga | [Arc](../objects/story/arc.md), [StoryRecord](../objects/story/story-record.md) — renaming a `StoryKind` silently breaks patterns with no type error |
| anything the player reads | [ChronicleEntry](../objects/story/chronicle-entry.md), [Arc](../objects/story/arc.md), [StatSample](../objects/runtime/stat-sample.md) — all three are pure output; none can alter a run |
| the Claude layer | [LlmLayer](../objects/runtime/llm-layer.md) — read the universe note first; it is live but dormant without a key, and the procedural fallbacks are the default path |

## What is safe

Cards that are **pure output** — nothing reads them back into behaviour, so changes cannot alter a seeded run: [ChronicleEntry](../objects/story/chronicle-entry.md), [StoryRecord](../objects/story/story-record.md), [Arc](../objects/story/arc.md), [Era/Thread/Pulse](../objects/story/narrative.md), [StatSample](../objects/runtime/stat-sample.md), [Mote/Link/GroupAct](../objects/agent/social-signals.md), [Sigil](../objects/religion/sigil.md), and [LlmLayer](../objects/runtime/llm-layer.md). `src/sim/reading.ts` belongs here too: it names an encounter *after* it has happened and can never make its own reading more likely.

Everything in `src/ui/` is a reader. The one exception is `CovenantPanel`, which writes `game.mode`.

## What points INTO this tree from outside

Walking the index outward only answers "what inside moves". These consumers break silently, because nothing in the tree references them.

| Consumer | Points at | Breaks if |
|---|---|---|
| `.claude/launch.json` | `npm run dev`, port **5273** | the script is renamed, or `vite.config.ts:69` changes port — the preview pane then opens a dead page |
| `package.json` scripts | `test/mechanisms.ts` (`test`), `tsc --noEmit && vite build` (`build`) | the test entry point moves; there is no test runner or glob, just that one path |
| `vite.config.ts` middleware | `/api/claude`, `/api/claude/status` → `api.anthropic.com/v1/messages` | `llm.ts:70`/`:121` change endpoint shape; the two files agree only by convention |
| `.env` (uncommitted) | `ANTHROPIC_API_KEY` | absent — which is the normal state; the Claude layer stays dormant and the app is fine |
| `index.html` | `src/main.tsx` | the entry module is renamed |

**Not yet asked of the owner:** whether anything outside this folder — another repo, a scheduled job, a bookmark, a deploy config — hardcodes a path into it. Nothing in the tree can answer that. If such a consumer exists, record it on the card it lands on.
