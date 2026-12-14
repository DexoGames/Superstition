# Superstition engine — evaluation

Measured against the acceptance list in [superstition-engine.md](superstition-engine.md), 2026-12-13, working tree on `main @ 2417f5e`.

**Method.** Six villages (seeds 1–6), 40 days each, from a scratch harness that reads only public sim state (`sim.living`, `sim.links`, `conductStats`, belief and hunch fields). "Before" is the tree straight after the five workstreams were merged. "After" is the tree after the fixes below. Ranges are min–max across villages. Timings are noisy on this machine (±15% run to run), so speed is given as a ratio against `HEAD` measured in the same sitting.

## Metrics

| Acceptance criterion | Target | Before | After |
|---|---|---|---|
| Own formations per village per 10 days | 3–15 | 2.5 | **4.6** (1.8–10) |
| Formations on day 1, per village | (low: no burst) | 1.67 | 1.83 |
| Temporal / count / order / omission / moon share of cues | ≥30% | 60% | **63%** |
| Count beliefs per village (natural) | some | 0.33 | 0.33 |
| Every formed belief has ≥1 evidence episode | 100% | 100% | **100%** |
| …and ≥2 distinct episodes | ≈100% (1 allowed for one-trial) | 95.5%¹ | **95%** |
| Malinowski: beliefs per hunting/fishing trip vs per drink/haul | ≥3× | 0.014 vs 0 | **0.075 vs 0** |
| Acquired by own experience / watching / kin / told / scolded | mostly watching + kin | 7 / 17 / 15 / 61 / 0.4% | 9 / 8 / 11 / **71** / 0.4% |
| Lineages reaching half the village, per village | some, taking >3 days | 0.67, ≥15.9 d | **1.0**, ≥5.1 d (mean 10.7) |
| Scolds per village-day | ordinary play | 0.07 | **0.28** |
| Schisms per village (40 d; 70 d) | some | 0.17; — | 0.17; 1 in 8 |
| Faiths per village | — | 1.17 | 1.33 |
| Population alive at day 40 | stable | 44 | 43.7 (42–44) |
| Count-taboo second bouts fall | ≥70% | 27%→3% (stream C) | not re-measured |
| Pre-task rite kept on eligible trips | ≥50% | 87% (stream C) | not re-measured |
| Scripted hunt-twice scenario forms and is followed | yes | 17/17 | in `npm test`: all 115 checks pass |
| Speed vs `HEAD` (same sitting) | ≤1.3× | 2.2× | **1.35–1.55×** (3.75 vs 2.76 s; 3.87 vs 2.52 s) |

¹ Inflated: the same told story arriving from two mouths counted as two episodes. Deduplicating by occasion (fix 6) first dropped this to 59%; keying the dedupe on *(tick, who, outcome)* rather than the text restored genuine repeats.

Visible-behaviour share (agent-samples showing a balk, wait, rite, watch, scold or unease) went 3.3% → 2.1%. That fall is deliberate: most of the "before" share was one anxious Vesk re-running the same rite all day and a watch mark after every incidental act (problems 4 and 5). Per occasion the behaviour is now rarer and legible.

## Realism problems found, with examples

1. **Day memory was being wiped.** `rollDay` was called with the context's stale tick, treated "a different day" as a new day, and filed today away as empty. Most days ended with no counts, so "only hunt once a day" beliefs were nearly impossible to form naturally. Every count/first/skip cue sat on top of this. *Fixed.*
2. **Personal outcomes made rules about everything.** An empty hunt in company taught Ema, a kin-taught believer, that *"Being with others draws empty hands. Nobody does it."* Afterwards Bomid said "Not with others." several times a day while idle at home. Real hunting magic attaches to the hunt (Malinowski). *Fixed:* readings of a catch, empty trip or injury are scoped to the task ("hunting with others", "touching a tree, and then hunting").
3. **Refusals were cryptic and repeated.** "Not that." and "Not with others." appeared several times a day, once for every act a single rule happened to cover. *Fixed:* one refusal per rule per half-day, and the line names the act ("No hunting with others.").
4. **Devotion rites ran back to back.** An anxious idle believer kept hum×5 dozens of times a day, which read as a stuck machine. *Fixed:* a whole rite at a loose end at most every 0.3 day, with a single gesture in passing between them.
5. **Sky-watching after every act.** Watch marks followed every incidental believed act (0.61 per believer-day, up to 2.2). *Fixed:* at most every 0.4 day, except after a pre-task or undoing rite, where looking up is the point.
6. **Evidence was duplicated and garbled.** The same "As X tells it…" episode appeared twice. A drifted retelling ("Drinking angers Peethae") kept evidence about something else (the south fields). *Fixed:* evidence is deduplicated by occasion, and a drifted copy keeps one story marked *"Half-heard from X, who told it differently"*.
7. **Contradictory rules held together.** Bomid held both *"Hunting with others angers Drethuvev"* and *"Hunting with others brings a good catch."* *Fixed:* `adopt` refuses a rule about the same subject that points the other way from one already held. That is argued in the encounter, not absorbed.
8. **The chronicle was buried in gatherings.** Lines like "N of them hummed together at the south shore, following Odo" ran to ~70 per 25 days. *Fixed:* a gathering is noted only when it is news (first of its act in 6 days, or clearly bigger). The map still draws every one.
9. **Congregations mimed work.** *"7 of Kin of Drethuvev went out after game together at the high place."* A creed about hunting was acted out on the hilltop. *Fixed:* congregational rites perform a gesture, and kneel where the creed names none.
10. **The pulse said "waiting for nothing".** It counted people dreading an outcome as waiting for it. *Fixed:* it lists only hoped-for answers to kept rites, in outcome nouns ("a good catch").
11. **Founders were newborns.** With empty experience, everything was novel on day one, and two coincidences convinced a third of a village by the first evening. *Partly fixed:* founders now carry a lived history of their own fidgets and the common work. Day-1 formations are still about 1.8 per village, mostly about weather cues they have never tallied.
12. **Copied practices were invisible.** Pre-trip acts copied from a successful hunter were done in passing, so there was nothing to watch. *Fixed:* they are kept as a `task` rite at the grounds, drawn step by step.

## Tests

`npm run typecheck` and `npm run build` are clean, and `npm test` passes 115/115. One test was changed, to remove timing fragility rather than to lower a bar: the martyr scenario now runs 4 days after the death instead of 2, so the saga (one arc per 1.5 days) gets two passes. The social-practice test (10/12 against a bar of 0.8) is close to its bar: over 80 seeds the underlying rate is 79%, against 85% at `HEAD`, so it may flip on unrelated changes.

## Fixes for speed

`rollDay` never goes backwards. `step()` sets `ctx.tick` first. There are per-tick caches for village state, closed ground and `sim.living`, and per-agent caches for `buildSite`, `overdue` and `dreadOf` (keyed by a signature of avoid beliefs). `decide` uses an insertion sort, and `lensOf` is cached on the situation. Settled agents re-decide every third tick, staggered, but never while standing on closed ground. Readings of personal outcomes are trimmed below 25% of the strongest before they are scoped.

## What remains weak

- **Speed is over budget** at 1.35–1.55× `HEAD`, against a target of 1.3×. The remaining cost is mostly watching (`watchOutcome` → `vicarious`, ~9%) and gestures (~18%), which are the features themselves.

- **Telling still dominates spread** (71%). Doctrine and storm rules travel by conversation because `hear()` credits communal rules at a 0.38 base. The contract wanted watching and kin to lead. The next lever is that hearsay about communal events stays a hunch until the listener's own experience corroborates it.
- **Natural count beliefs are rare** (0.33 per village per 40 days). The cue now survives, but it competes with time and place readings that are present on every occasion.
- **Schisms are rare.** Dissent is everywhere (most members hold no creed firmly), but firmly-held rival practices are not: 1 schism in 8 villages × 70 days after reworking `maybeSchism` to split off the faction that shares a rival practice instead of every lukewarm dissenter. Before that rework, the fixes above had brought it to 0 of 4 in the test run.
- **The day-1 burst** is smaller but present, driven by weather cues.
- **Hunch ledgers sit near their cap** (~68 of 80) by day 40.

---

# Round 2

Measured 2026-12-14 on the same harness (seeds 1–6, 40 days; schisms also 8 villages × 70 days). "Round 1" is the "After" column above, re-measured at the start of round 2.

| Acceptance criterion | Target | Round 1 | Round 2 |
|---|---|---|---|
| Own formations per village per 10 days | 3–15 | 4.6 | **3.6** (1–12) |
| Formations on day 1, per village | low | 1.83 | **0.83** |
| Temporal / count / order / omission / moon share of cues | ≥30% | 63% | **73%** |
| Count beliefs per village (natural, 40 d) | 1–3 | 0.33 | **2.0** (0–7; median 1) |
| …and ≥2 distinct evidence episodes | ≈100% | 95% | 96% |
| Malinowski: beliefs per trip vs per drink/haul | ≥3× | 0.075 vs 0 | 0.060 vs 0 |
| Acquired own / saw / kin / told / scolded | watching + kin + own > told | 9 / 8 / 11 / 71 / 0.4% | **15 / 22 / 25 / 34 / 0%** (a further 2.5% told, then borne out) |
| Lineages reaching half the village, per village | some, >3 days | 1.0, ≥5.1 d | 0.5, ≥21 d |
| Hunches held at day 40 (cap 80) | rarely at cap | 66 | **28** (19–40) |
| Schisms (40 d; 8 villages × 70 d) | some | 0.17; 1 in 8 | 0; 1 in 8 |
| Faiths per village (40 d) | — | 1.33 | 2.0 |
| Scolds per village-day | ordinary play | 0.28 | 0.01 (0.04–0.38 in earlier round-2 runs) |
| Population alive at day 40 | stable | 43.7 | 43.7 |
| Speed vs `HEAD` (same sitting) | ≤1.3× | 1.55× | **1.41×** (4.95 vs 3.51 s) |

"Told" now includes doctrine a prophet hands to adherents (`revealDoctrine`), which is unchanged and grows with the number of faiths.

## What changed

1. **Hearsay is a suspicion.** `hear()` deposits the teller's story on the hearer's ledger, weighted by trust, and records the teller in `Hunch.told`. It is taken whole only as a communal warning from somebody believed (`uptake ≤ 0.45`, roughly 1 in 10 from a stranger and 1 in 4 from a parent), or by **illusory truth**: once the summed trust of distinct tellers clears a bar set by scepticism, conformity and uncertainty. A suspicion later borne out by the hearer's own luck is filed `told` with `borne: true`.
2. **Epistemic trust** (`src/sim/trust.ts`): `Agent.trust` and `Agent.familiar`, directed per pair, defaulting to 0.72 for kin and otherwise 0.32 plus up to 0.3 for familiarity and 0.08 for sharing a roof. Meetings move it a little. **Track record** moves it most: `confirmBelief` and `disconfirmBelief` credit or debit whoever passed the rule on. Trust scales hearsay, the vicarious gain (through `prestige`) and scold compliance.
3. **Shaken or dug in.** `disconfirmBelief` takes an `error`. A hard failure (≥0.5, e.g. a protective rite kept and the feared thing came anyway) meets a holder with `commitment > 0.62` → the belief hardens and `onDoubleDown` sends them out to tell people. Otherwise the ordinary loss applies and the leftover surprise becomes `Agent.uncertainty`, which halves in about two days. It raises susceptibility (×1+0.8u), listening (×1+0.6u) and the gesture rate (×1+2u). Mild, unanswered rites never take the dig-in path, so extinction tests are unchanged.
4. **Second trips happen for a reason.** Home empty-handed before mid-afternoon, a hungry hunter goes back out (`tripScore`). Second trips went from 4–16 to 6–22 per village per 40 days, and the count cue weight rose 1.5 → 2.1. Natural count beliefs went from 0.33 to 1.5 per village.
5. **Attention and forgetting.** One occasion feeds at most `3 + 3·imagination` readings (`attended`), and a hunch nothing has fed for `5·noticed^1.35` days is dropped. Ledgers went from 66 to 36.
6. **Many at once is one idea.** When several people form the same rule from the same event in the same tick (two deaths in a row in the south fields), they share one lineage and the chronicle says it once: "…Beves, Vad and 10 more came away thinking the same." That replaced 13 identical lines.
7. **Schism by practice.** A faction can also walk out over a copied pre-trip practice the prophet does not keep.
8. **Agreement pools.** When somebody is told a rule they already hold, having reached it themselves, they do not take on a second idea: they are a little surer, and the surer holder's lineage names both. Without this, convictions reached separately stayed separate lineages and faiths formed half as often (0.83 per village) once hearsay stopped carrying doctrine.
9. **Speed.** Onlookers to one event share the watched person's log and day view; `watchWorld` finds who was busy once per event; glancing onlookers (gain < 0.06) no longer read a catch through; `drawIn` returns at once for non-social acts.

## Tests

`npm run typecheck` and `npm run build` are clean; `npm test` passes 121/121. Seven checks, two of them split from the old hearsay check: a luck story is planted, not taken; a warning is taken far more readily from a parent than from a stranger; one teller vs three trusted tellers (illusory truth); track record moves trust both ways; a lightly held rite failing shakes the holder; a committed holder meets the same failure surer and preaches; uncertainty raises what one occasion lays down.

Four checks changed, each to measure what it claims rather than a side effect. The storm-warning check now compares stranger with parent, because "mostly taken on" is the behaviour this round removes. "Good outcomes still become rites" counts rites as they form rather than at day 40, because seed 4242 forms three and wears them all away. "A crisis loosens what was settled" now picks the village with the most settled faith, because with slower spread the first village with any faith had one a week old (entrenchment 0.02). The decoy check now follows the planted rule rather than the most confident copy of its lineage, and `decoyStruck` confirms the copy about the struck outcome, because with agreement pooling a believer can already hold that lineage near certainty.

## What remains weak

- **Sect formation is near its test bar.** "Congregations form" passes 3/4 seeds against a bar of 3, and swings with trajectory.
- **Scolding is rare** in this round's final runs (0.01 per village-day): with fewer communal taboos held firmly, there is less to enforce.
- **Death taboos cluster.** Seed 1 forms 32 death-related rules in 40 days, mostly in two episodes. That is now told as two events, but it is still a lot of taboo.
- **Count beliefs are uneven across villages** (0–7). A village with many empty mornings gets many second trips and many count rules; a well-fed one gets none. Vicarious readings now use the watched person's day (they used the watcher's, so watching somebody hunt twice could not suggest a count rule).
- **Speed is still over budget** at 1.41× `HEAD` (target 1.3×), measured alone. The added cost is the features themselves: gestures roughly doubled in round 1 (each runs `drawIn` and `recordAction`), watching other people's luck, and more faiths keeping more rites. A per-actor limit on drawing people in saved time but lowered the measured social pull (80% vs 85% at `HEAD`) and was reverted.
