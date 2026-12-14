---
type: object
cluster: belief
universe: live
status: verified
verified: 2026-12-13 · main @ 2417f5e + working tree
entity: src/sim/types.ts
---

# Belief

One Vesk's held idea: this subject, in this mode, brings about this outcome. The unit that forms, spreads, hardens, and dies.

## Why this shape

Three things in the shape are doing real work and are easy to break by tidying:

**`mode` has three values, not two.** `do` (a rite) and `avoid` (a taboo) both predict something happening. `prevent` predicts *nothing* happening — and is therefore confirmed by silence, which is what usually occurs. This makes preventive beliefs structurally the most durable of the three and, uncorrected, they sweep the board: an early build had 16 of 30 ideas held by literally everyone. The damping that stops that is in the confirmation strength at `beliefs.ts:431` onward, not in the type.

**`missRate` is an EMA, not a ratio.** It is what produces the partial reinforcement extinction effect: a belief that was intermittently rewarded during acquisition has already established silence as normal, so later silence does not refute it. A plain hits/misses ratio does not reproduce this.

**`lineage` is separate from `id`.** Every copy descended from one original shares a lineage, which is how prevalence, doctrine membership, and story dedupe are counted. Two Vesk arriving at the same term independently get *different* lineages — same idea, separate traditions — and that is intended.

## Shape

- `subject: Term`, `outcome: EventKind`, `mode: 'do' | 'avoid' | 'prevent'`.
- Evidence: `confidence`, `hits`, `misses`, `missRate`, `schedule` (display-only rolling window), `lastReinforced`.
- Character: `emotion` (charge at formation — drives transmission and resistance), `mci` (minimal counterintuitiveness — mild oddness is more memorable), `revealed?` (authored by a sermon rather than experience).
- Attachment: `deityId` (nullable — an idea need not have a god yet), `lineage`, `originId`, `bornTick`.
- Evidence trail: `evidence?: Evidence[]` — the episodes that convinced them, each with one shown-not-told line in `text` ("Oru went out after game for the second time that day; that evening, the storm broke."). Up to five from the hunch; two carried over on `adopt`, with `heard: true` marking a belief taken on someone's word. `refined?: number` counts how many times a failure made the rite more exact (`refine`, `beliefs.ts:447`) — the lineage is kept.
- Adoption (`adopt`, `beliefs.ts:1759`) refuses a second belief about the same subject and outcome, copies at `confidence × (0.48 + conformity·0.28 + teller charisma·0.12)`, and a retelling that flips the rule flips do↔avoid only — never into `prevent`, which is learned only from relief.
- Capacity is bounded: `MAX_BELIEFS = 5` per agent (`beliefs.ts:97`), enforced by `prune()` (`beliefs.ts:1891`); every belief held also raises the bar for the next (`BUDGET`).

Citations: `src/sim/types.ts:258`, `:236`, `src/sim/beliefs.ts:97`, `:1336`, `:447`

## Connected to

- **owns:** its `subject` [Term](term.md).
- **owned-by:** [Agent](../agent/agent.md)`.beliefs`.
- **joins:** [Expectation](expectation.md) (a fired belief creates one); [Deity](../religion/deity.md) via `deityId`; `Religion.doctrine` via `lineage`; [Structure](../world/structure.md) via `lineage` — a cairn knows which belief justifies it.
- **looks-like-but-is-not:** `Religion.doctrine` — that is a list of lineage strings, not beliefs. Nobody holds a doctrine; they hold beliefs that happen to be orthodox.

## If you change this

- **Hits:** `confirmBelief` / `disconfirmBelief` (`beliefs.ts:379`, `:407`); `decayBeliefs` and `prune` (`:1884`, `:1891`); `adopt` (`:1759`) which copies beliefs between agents, and `resolve` (`interaction.ts:273`) which decides whether that happens; `updateFaiths` (`religion.ts:248`) which reads lineage prevalence to found and split sects; `contradicts` (`conflict.ts:20`) which compares mode and subject; `progressOf` (`game.ts:87`) which counts holders; `beliefCensus` (`sim.ts:1191`); every panel in `src/ui/`.
- **Does not hit:** the [economy](../world/structure.md) and the needs loop. A Vesk eats, drinks, and builds identically whatever it believes — dread reaches behaviour only through `dreadOf` (`beliefs.ts:1949`) and `isForbidden` (`structures.ts:316`), never through `Belief` directly.

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/AgentInspector.tsx` | reads — the per-Vesk belief list with evidence |
| `src/ui/SignsPanel.tsx` | reads — prevalence across the village |
| `src/sim/llm.ts` | reads — testimony and sermon prompts |
| `test/mechanisms.ts` | reads/writes — extinction, PREE, and transmission checks |

## See

- Source: `src/sim/beliefs.ts`, `src/sim/types.ts:258`; narration `Simulation.formationLine` in `src/sim/sim.ts`
