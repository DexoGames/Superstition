# The superstition engine — design contract

This is the contract every agent working on the belief rework builds against. It says
what to build and why (the psychology), which files each workstream owns, and how
success is measured. Where it conflicts with older comments or `map/` cards, this wins
until the cards are updated.

## What was wrong (measured 2026-12-13, 3 seeds × 30 days, untouched)

| Symptom | Measured | Cause |
|---|---|---|
| Belief inflation | ~1000 belief chronicle notes per village per month; 40/44 hold beliefs; hunch ledger pinned at 78/80 | relative threshold + every agent perceives every event |
| Lock-step village | one birth/death → 3–6 Vesk crystallise simultaneously | births/deaths perceived village-wide with a 9-tile halo; no first-/second-hand distinction |
| Incoherent telling | "Pe snapped a stick, and then a child was born. Stacking stones at night brings birth." | `onFormed` narrates `agent.activity` *now*, not the evidence |
| "Birth" dominates outcomes | most census entries are `… brings birth` | births are frequent, broadcast, and treated like sky events |
| No visible reaction | belief-driven behaviour ≈ 1% of actions (gesture fidgets + rare taboo blocks) | beliefs only reach behaviour through `gesture()` and `dreadOf` |
| No time / order / count | only facets `at_night`, `at_dawn`; log kept 96 ticks (0.2 day) | no day-level memory, no bouts, no counts, no omissions, no calendar |
| No stakes | outcomes are only world events (weather/birth/death) | no uncertain personal outcomes (hunting, fishing, injury) |

## The psychology we are replicating

Each mechanism below is a known finding. Each must be **load-bearing** (removing it changes
outcomes measurably) and **visible** (an observer of the map can see it happen).

1. **Uncertainty breeds magic (Malinowski).** Trobriand islanders used no magic for lagoon
   fishing (safe, reliable) and elaborate magic for open-sea fishing (dangerous, uncertain).
   → Activities with variable outcomes (hunting, fishing) must generate far more superstition
   per bout than reliable ones (drinking, hauling).
2. **Adventitious reinforcement (Skinner 1948).** Whatever was done just before a reward is
   repeated more, which manufactures more coincidences, which reinforces it. → A believed rite
   must *increase the rate* of the act, closing the loop.
3. **Illusory correlation / cell-A bias.** People over-weight "did X and Y followed" (cell A),
   under-weight "did X, nothing happened" (B) and "Y without X" (C), and ignore D. Sceptics
   weigh B and C more. → Hunches keep biased contingency counts, not a raw deposit pile.
4. **Temporal contiguity, but at several grains.** The act just before; *the day it happened on*
   ("I hunted twice today and the storm came that evening"); the order of the day ("first thing
   I did"). → Cues exist at occasion grain and at day grain.
5. **Counting and order are cues.** "Twice", "three times", "first", "last", "before X".
6. **Omission.** Once a routine exists, *skipping it* becomes the most suspicious cause there is
   ("the one day I didn't…"). This is how rituals entrench. → `skip` cues for habitual acts.
7. **Distinctiveness / novelty.** Already in the code (`novelty(count)`); generalise it so every
   atomic cue has a lifetime count and a novelty.
8. **One-trial aversive learning (Garcia).** A severe, personal, negative outcome can produce a
   tentative avoidance from a single pairing. Avoidance is then **self-sealing** — the act is
   never performed, so it is never disconfirmed.
9. **Anxiety → ritual (Keinan 2002; Lang et al. 2015).** Stress and lost control raise ritual
   rate and rigidity (more repetition, more exactness). Already partially present as `dread`.
10. **Failure is rationalised as "done wrong" → rituals elaborate.** A failed rite rarely gets
    dropped; the holder adds a condition ("…but only at dawn", "…three times"), drawn from what
    the successful occasions had in common. This is how simple acts grow into complex rites.
11. **Social learning beats instruction.** Rituals spread mostly by *watching*: success-biased
    and prestige-biased copying of what a successful hunter did before setting out (often
    without the copier knowing why — over-imitation), conformity to what many do, and
    credibility-enhancing displays (people believe those who *pay a cost* for a belief).
    Children copy parents at high fidelity. Verbal gossip is a minority path, and spreads
    negative/threat content better than positive.
12. **Norm enforcement.** Someone who sees a taboo broken reacts — stares, stops, approaches,
    scolds. The transgressor may comply without ever hearing the reason, so a norm can spread
    as pure behaviour.

## Architecture: superstition built from atoms, bottom up

No superstition is templated. A belief is a small conjunction of atomic cues, plus an
outcome and a polarity, assembled from what one Vesk actually lived through.

### Layer 0 — episodes and the day (`types.ts`, `beliefs.ts`, `context.ts`, `time.ts`)

- **Bouts, not beats.** Work actions call `recordAction` every beat; "hunted twice today"
  must mean two separate trips. A record continues the current bout if the same activity was
  recorded by this agent within `BOUT_GAP` ticks; otherwise it opens a new bout.
  `ActionRecord` gains `bout: number` (nth bout of this activity today, 1-based),
  `daypart`, `day`, `firstToday: boolean`, `prev: ActivityId | null` (the previous distinct
  bout's activity).
- **Dayparts** replace the two time facets: `dawn | morning | midday | afternoon | dusk | night`.
- **A moon.** An 8-day lunar cycle (`new | waxing | full | waning`), drawn in the sky, giving
  calendar superstitions room to exist. Purely a cue; it causes nothing.
- **Day memory.** `Agent.today` (and `yesterday`): the ordered list of bouts (activity,
  daypart, region, tick), so day-grain cues survive after the 96-tick occasion log has rolled.
- **Routine.** `Agent.routine: Partial<Record<ActivityId, number>>` — an EMA of "did this on a
  given day", updated at day rollover. Habitual (≥ 0.6) acts not yet done today yield `skip`
  cues.

### Layer 1 — atomic cues (`terms.ts`)

Existing leaves stay: `act`, `facet`, `place`, `person`. New leaves:

| Leaf | Meaning | Phrase |
|---|---|---|
| `{t:'time', part}` | during a daypart | "at dusk" |
| `{t:'count', activity, n}` | the nth (or later) bout of an act in one day, n ∈ {2,3} | "hunting more than once in a day" |
| `{t:'first', activity}` | the first thing done that day | "hunting first thing" |
| `{t:'skip', activity}` | a habitual act not done that day | "going without the morning hum" |
| `{t:'moon', phase}` | under a moon phase | "under the dark moon" |

Combinators (`all`, `with`, `then`, `any`) are unchanged, as are `MAX_DEPTH`/`MAX_LEAVES`.
`satisfiedBy`/`onOccasion` must evaluate the new leaves against both the occasion log and
`Agent.today`; every new leaf needs a `termKey`, a phrase, and a novelty source.

**Universal novelty.** `experience.cues: Record<cueKey, number>` counts how many times each
atomic cue has been present for this agent (per bout for occasion cues, per day for day cues).
`noveltyOf` reads it for every leaf type. Pair novelty (`experience.pairs`) generalises to
act×cue.

### Layer 2 — biased contingency hunches (`beliefs.ts`)

A `Hunch` keeps weighted contingency evidence for `(term, outcome, mode)`:

- **A (hit):** cue present in the attribution window and the outcome followed. Weight ×
  salience × novelty × susceptibility, as today.
- **B (miss):** cue present, outcome did not follow within the window. Observed only for
  hunches currently above a noticing floor (people only notice misses for things they already
  half-suspect), weighted by `MISS_BIAS ≈ 0.2 + skepticism × 0.5`.
- **C (outcome without cue):** discounted similarly.
- Strength = `A − MISS_BIAS·B − C_BIAS·C`, decaying. Crystallisation needs strength over the
  bar **and** ≥ 2 separate A occasions — except **one-trial aversive**: a personal outcome with
  valence ≤ −0.6 and salience ≥ 0.75 may crystallise a tentative `avoid` (confidence ≈ 0.3)
  from one pairing.
- **Belief budget.** A Vesk should hold roughly 0–5 beliefs at a time, not 8 pinned. Formation
  should be an *event* in a village (a handful per ten days), not background noise.

### Layer 3 — beliefs that live and change (`beliefs.ts`)

- `Belief.evidence: { tick, day, outcome, cues: string[], text: string }[]` — the actual
  episodes that convinced them (last ~5). This is what narration and the inspector read.
- **Refinement on failure.** When a `do`/`prevent` belief is disconfirmed but rationalised,
  with some probability the holder *specialises* it: adds the cue most common across its hit
  episodes (daypart, place, count, first) via `compose(…, 'all')`. Lineage is kept (it is the
  same rite, done more exactly); the chronicle/inspector can show "now only at dawn".
- **Generalisation** may go the other way for strong avoid beliefs (an avoid of
  "hunting twice" can widen to "working twice") — optional, low rate.

### Layer 4 — belief shown in behaviour (`agent.ts`, `actions.ts`, new `conduct.ts`)

Every belief maps to a visible behavioural policy. Nothing here prints a sentence; it changes
what the figure does.

| Belief | What you see |
|---|---|
| avoid `count(act, 2)` | after one bout, a second is *refused*: the Vesk sets off, stops, turns back (`balk` mark), does something else |
| avoid `time`/`moon` × act | waits — idles near home until the daypart passes, then goes |
| avoid `place` | routes around; turns back at the region edge |
| do/prevent `first(act)` | does that act first thing on waking, every day, before eating |
| do/prevent `act` before uncertain work | a pre-task ritual: performs the rite at the edge of the task site, then starts |
| skipped routine ritual | visible unease (fear mark), goes back to do it, or watches the sky |
| accidental violation | freezes, performs a protective act if they hold one, looks up, hurries home |
| after a rite | `watch` pose: stands looking at the sky for a while |
| dread (existing) | fidgets 4× with unfamiliar acts — keep |

Ritual **rigidity rises with anxiety**: repetitions (clap ×3 → ×5), exact order kept.

### Layer 5 — social transmission (`interaction.ts`, new `observe.ts`)

- **Vicarious conditioning.** A Vesk who *sees* someone within ~6 tiles perform an act and then
  sees that person's good/bad outcome deposits on the same hunch at a reduced rate, scaled by
  the model's prestige (success record, veneration, kinship).
- **Over-imitation.** Copy a successful hunter's pre-task sequence before your own hunt, before
  holding any belief about it. Repetition then makes it a routine; omission then makes it a cue.
- **Norm enforcement.** Seeing a held taboo broken: approach, `scold` link, the transgressor's
  compliance rises with conformity and the scolder's standing. No explanation needed.
- **Kin teaching.** Children copy parents' rites and avoidances at high fidelity.
- **Talk** stays as the existing encounter function but is slower and biased toward threat.
  Second-hand beliefs start weaker and carry the teller's evidence summary, not their own.
- **Events are local.** Births/deaths are perceived by those present and by kin; everyone else
  only *hears about* them, second-hand, at much lower weight.

### Layer 6 — narration from evidence (`sim.ts` notes, `ui/`)

- Chronicle lines are built from `belief.evidence`, never from what the agent is doing now.
  Prefer shown behaviour ("Oru went out after game a second time; the storm broke over the
  north woods that evening.") and let later behaviour carry the belief ("Oru does not go out
  twice any more."). One line per belief formation, not per occasion.
- The inspector shows the evidence trail: each convincing episode, with day/daypart/count.

## Workstreams and file ownership

Agents run concurrently in one working tree. **Use `Edit`, never `Write`, on any file you do
not own outright.** Additive edits to shared unions in `types.ts` are fine. If the build breaks
in a file you do not own, it may be another agent mid-change: wait and re-check before touching
it.

| Stream | Owns | May add to (additively) |
|---|---|---|
| **A · cognition** | `beliefs.ts`, `terms.ts`, `context.ts`, `time.ts`, facets in `activities.ts` | `types.ts` (Term, ActionRecord, Hunch, Belief, Agent memory fields), `sim.ts` (`makeContext`/`onFormed`, perception routing), `agent.ts` (`makeAgent` defaults only) |
| **B · stakes** | hunt/fish actions in `actions.ts` (new entries + helpers), `world.ts` game/fish, `economy.ts` meat/fish, `species.ts` | `types.ts` (ActivityId, ActionKind, EventKind, Tile fields), ACTIVITIES table in `activities.ts`, `sim.ts` (`applyPhysics` for new kinds), `ui/Figure.ts` poses, `ui/gl/*` for drawing game/fish |
| **C · conduct** (phase 2) | new `conduct.ts`, `agent.ts` (`gesture`, `transgress`, choose hooks) | `actions.ts` score hooks, `types.ts` Feeling, `sim.ts` |
| **D · social** (phase 2) | `interaction.ts`, new `observe.ts` | `sim.ts` encounter pass, `types.ts` |
| **E · presentation** (phase 2) | `ui/*` | — |

### Interface between A and B

B emits personal outcomes through the existing path:
`sim.emit(kind, pos, radius≈2, magnitude, false, actorId)` with new `EventKind`s
`catch` (+0.6, ambiguity 0.45), `empty` (−0.35, ambiguity 0.55), `injury` (−0.75,
ambiguity 0.6). A's `perceiveEvent` treats an event with `subjectId` as **personal**: the
subject perceives it at full salience regardless of radius (it happened to *them*); others only
if within a few tiles, as witnesses (vicarious). Personal events are not chronicled as
"the sky did something".

B must give hunting/fishing **real causal structure** alongside the noise — game is more active
at dawn and dusk, fish bite in rain, a ground hunted twice in a day is thinner the second time —
so some learned beliefs are true. Superstition is the false-positive side of a learning system
that also learns true things; the true ones make the false ones credible.

## Acceptance (the evaluator runs this)

Over ≥ 6 seeds × 40 untouched days, plus the scripted scenario:

1. **Rate.** 3–15 belief formations per village per 10 days (was ~300).
2. **Atoms.** ≥ 30% of formed beliefs contain a temporal/count/order/omission/moon cue;
   place, person and plain act beliefs all also appear.
3. **Traceable.** Every formed belief has ≥ 2 evidence episodes (or 1 for one-trial aversive),
   and its chronicle line cites a real episode.
4. **Malinowski.** Superstitions per bout for hunt/fish ≥ 3× those for drink/haul.
5. **Shown.** For count-taboos, second bouts of that act fall ≥ 70% after formation; holders
   of a pre-task rite perform it before ≥ 50% of the relevant tasks; balk/watch/scold marks
   are emitted and drawn.
6. **Spread.** Spread is mostly observational/kin; reaching half the village takes > 3 days.
7. **The scripted scenario.** Force an agent to hunt twice on a day and emit a storm over them
   that evening, on 2–3 separate days. They form a belief containing `count(hunt, 2)`, stop
   hunting twice in a day, and an observing companion or child picks the avoidance up.
8. **Health.** `npm run typecheck` clean; `npm test` passing (tests that encoded the old model
   are updated honestly, not deleted); tick speed within 30% of before (≈ 1.7–2.5 s per 30
   days per seed).
