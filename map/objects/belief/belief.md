---
type: object
cluster: belief
universe: live
status: verified
verified: 2026-09-08 · main @ c838852 + working tree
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
- Capacity is bounded: `MAX_BELIEFS = 8` per agent (`beliefs.ts:47`), enforced by `prune()` (`beliefs.ts:681`).

Citations: `src/sim/types.ts:146`, `:149`, `:168`, `:179`, `src/sim/beliefs.ts:47`

## Connected to

- **owns:** its `subject` [Term](term.md).
- **owned-by:** [Agent](../agent/agent.md)`.beliefs`.
- **joins:** [Expectation](expectation.md) (a fired belief creates one); [Deity](../religion/deity.md) via `deityId`; `Religion.doctrine` via `lineage`; [Structure](../world/structure.md) via `lineage` — a cairn knows which belief justifies it.
- **looks-like-but-is-not:** `Religion.doctrine` — that is a list of lineage strings, not beliefs. Nobody holds a doctrine; they hold beliefs that happen to be orthodox.

## If you change this

- **Hits:** `confirmBelief` / `disconfirmBelief` (`beliefs.ts:191`, `:173`); `decayBeliefs` and `prune` (`:674`, `:681`); `adopt` (`:534`) which copies beliefs between agents, and `resolve` (`interaction.ts:273`) which decides whether that happens; `updateFaiths` (`religion.ts:248`) which reads lineage prevalence to found and split sects; `contradicts` (`conflict.ts:20`) which compares mode and subject; `progressOf` (`game.ts:87`) which counts holders; `beliefCensus` (`sim.ts:1191`); every panel in `src/ui/`.
- **Does not hit:** the [economy](../world/structure.md) and the needs loop. A Vesk eats, drinks, and builds identically whatever it believes — dread reaches behaviour only through `dreadOf` (`beliefs.ts:991`) and `isForbidden` (`structures.ts:316`), never through `Belief` directly.

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/AgentInspector.tsx` | reads — the per-Vesk belief list with evidence |
| `src/ui/SignsPanel.tsx` | reads — prevalence across the village |
| `src/sim/llm.ts` | reads — testimony and sermon prompts |
| `test/mechanisms.ts` | reads/writes — extinction, PREE, and transmission checks |

## See

- Source: `src/sim/beliefs.ts`, `src/sim/types.ts:146`
