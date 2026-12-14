---
type: object
cluster: belief
universe: live
status: verified
verified: 2026-12-13 · main @ 2417f5e + working tree
entity: src/sim/types.ts
---

# Hunch

A suspicion that is not a belief yet: a running contingency table for one cue → outcome pairing.

## Why this shape

Every reading of every event deposits weight; hunches decay over weeks; a belief crystallises only when one has been noticed on two separate occasions and its strength stands out. Coincidence fades, repetition convinces.

**Attention is narrow, and forgetting runs on rehearsal.** One occasion deposits on at most `3 + round(imagination·3)` readings (`attended`): the ones that stand out, not the whole field. And a hunch that nothing has fed for `5·noticed^1.35` days is dropped outright (`STALE`, `decayHunches(agent, tick)`), however heavy its first deposit. Before this the ledger sat at its 80 cap with single coincidences; it now averages about 30 at day 40.

**Hearsay is marked.** `Hunch.told` lists the distinct people who said it; see [transmission](../../processes/transmission.md).

**Hits are not the whole ledger.** A hunch also keeps `misses` (the cue was done and the outcome did not follow — cell B) and `stray` (the outcome came with the cue absent — cell C). `hunchStrength` (`beliefs.ts:1450`) discounts both, by `missBias = 0.2 + skepticism·0.5` and `strayBias = 0.06 + skepticism·0.22`: the credulous barely notice misses, the sceptical do. Misses and strays decay faster than hits — forgotten first.

**Misses need watching.** When a cue happens on a new bout and its hunch is heavy enough (`WATCH_FLOOR`), `watchFor` (`beliefs.ts:609`) puts a [Watch](#shape) on `Agent.watching`; if the window passes without the outcome, `resolveExpectations` (`:638`) records a miss.

**Noticed counts occasions, not deposits.** Several readings of one event, or several events in one tick, notice once (`deposit` `beliefs.ts:1457`).

**Episodes are the evidence.** Each occasion that fed the hunch keeps an `Evidence` (up to five): when, which bout, what part of day, what was done that day in order. These become the belief's evidence trail.

## Shape

- `key`, `subject`, `outcome`, `mode` (`do` | `avoid` | `prevent`), `weight`, `noticed`, `misses`, `stray`, `firstTick`, `lastTick`, `episodes: Evidence[]` — `types.ts:323`.
- `Watch { key, outcome, mode, until }` — `types.ts:351`.
- Constants `beliefs.ts:1419`-`:1433`: `HUNCH_HALFLIFE` 45 d, `STANDOUT`, `FLOOR`, `BUDGET`, `ONE_TRIAL_FLOOR`, `MAX_HUNCHES` 80.

## Connected to

- **owned-by:** [Agent](../agent/agent.md) (`hunches`, `watching`).
- **joins:** [Term](term.md) as its subject, [Belief](belief.md) as what it becomes.
- **looks-like-but-is-not:** a low-confidence `Belief`. A hunch drives no behaviour and is never said aloud.

## If you change this

- **Hits:** whether and how fast beliefs form. Judge on ≥6 seeds × 40 days and check the scripted hunt-twice scenario in `test/mechanisms.ts` still names the count.
- **Does not hit:** [transmission](../../processes/transmission.md); hunches never pass between heads.

## See

- Process: [attribution](../../processes/attribution.md)
- Source: `src/sim/beliefs.ts:1450`, `:1457`, `:1509`, `:1692`
