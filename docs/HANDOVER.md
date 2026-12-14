# Handover: superstition rework

State at handover, 2026-12-14. Read this first, then `docs/superstition-engine.md`.

## The goal (the user's words, condensed)

Realistic superstition, built from the ground up out of atomic pieces. Random events happen and
NPCs do things. When the timing lines up, an NPC may link the two by time, order, count or
place ("only hunt once a day, because the one time I hunted twice a storm came"). Views should
transfer between NPCs realistically, and all of it must be **shown, not told**: readable from
what figures do and how they react to each other. The model is grounded in the psychology of
superstition.

## Where things stand

- **Nothing is committed.** 46 tracked files have changed (+6195 / −1842), plus the new files
  listed below, all on `main` against `2417f5e`. Commit before starting anything risky.
- **`npm run typecheck` and `npm run build`: clean** (checked at handover).
- **`npm test`: 121/121 passing** on the round-2 agent's final full run, on this same code. My
  own rerun at handover was stopped part-way at 16 passes and 0 failures. The suite takes
  about 5 minutes or more: run it in the background.
- **Browser:** checked at handover. `npm run dev` on port 5273, with the launch config
  "superstition" in `.claude/launch.json`. 26 in-game days ran with no new console errors. The
  headline showed a natural pre-task rite ("Zuthu is spinning three times (1 of 4) … before
  harvesting"), and the inspector showed a belief with its evidence plus competing half-formed
  readings.

## Documents

| File | What it is |
|---|---|
| `docs/superstition-engine.md` | **The design contract**: psychology (12 mechanisms), the 6-layer architecture, file ownership, acceptance targets |
| `docs/evaluation.md` | Measured metrics, round 1 and round 2 columns, realism problems found, what remains weak |
| `docs/brando-review.md` | Verdict on the user's fork at `/Users/dexter/Documents/Coding/Brando` (not a git repo): what was adopted, what was rejected and why |
| `docs/figure-study.png` | The three figure styles compared (crisp, pixel, painted); crisp is in play |
| `docs/ui-desktop.png`, `docs/ui-mobile.png` | The rebuilt interface after the declutter pass |
| `map/` | Per-noun and per-process cards. The project rule: **the code wins; fix a stale card the same day.** `map/CLAUDE.md` explains how to walk it. Cards were updated by each stream; new ones are `conduct.md`, `trust.md` and `game-and-fish.md` |
| `README.md` | Player-facing description, updated for the new model with measured numbers |

## How the code is laid out now

Simulation, `src/sim/`:

| Module | Role |
|---|---|
| `time.ts` | dayparts (`daypartOf`), day index (`dayOf`), 8-day moon (`moonAt`, `moonPhase`) |
| `terms.ts` | the belief subject algebra. Leaves: `act`, `facet`, `place`, `person`, **`time`, `count`, `first`, `skip`, `moon`**. Combinators: `all`, `with`, `then`, `any` |
| `beliefs.ts` | bouts, day memory (`Agent.today`/`yesterday`, `rollDay`), universal cue novelty (`experience.cues`), **biased contingency hunches** (hits / misses / stray), crystallisation, one-trial aversive learning, refinement on failure, evidence trail, `vicarious`, `adopt` |
| `hunting.ts` | hunt and fish, with real causal structure (dawn and dusk game, fish biting in rain, thinning ground) plus noise. Personal events `catch` / `empty` / `injury` carry `subjectId` |
| `conduct.ts` | **belief → visible behaviour**: refusal (balk), waiting out an hour or moon, pre-task rites (`Agent.rite`), owed or first-thing rites, unease at omissions, violation reactions, anxiety-driven rigidity, improvised rites, the Skinner boost. Hooks into `decide` through `shape` |
| `observe.ts` | **social learning**: watching others' outcomes, copying lucky hunters' practices, kin teaching, scolding and compliance, `hear` (hearsay starts as a suspicion), `chronicleLine` (chronicle discipline) |
| `trust.ts` | directed trust (`Agent.trust`, `Agent.familiar`) earned by track record; `Agent.uncertainty` (shaken) versus doubling down (Festinger) |
| `interaction.ts` | the original one-function encounter field, now using trust and threat bias |

Interface, `src/ui/`: `App.tsx` (header, rail, one side panel), `AgentInspector.tsx` (Life / Mind /
Social tabs), `Village.tsx` (Now / People / Places), `PowerDock.tsx`, `Icon.tsx`, `Sky.tsx`,
`Portrait.tsx`, `shown.ts` (the behaviour lines behind the headline), `WorldCanvas.tsx`,
`gl/GlWorld.ts`, and `vesk/` (procedural figure rig, per-Vesk identity seeded from the id, three
styles). Switch styles with `VESK_STYLE` in `vesk/index.ts`. The style lab is at `?lab` (dev
only, `FigureLab.tsx`).

## The user's decisions (do not reopen)

- **Figures:** procedural and pose-driven, but crafted. The user disliked the old figures and
  also Brando's sprite atlases. Crisp silhouette is the default.
- **Rejected from Brando:** sprite atlases; whisper and vision powers that implant beliefs
  directly (they break "you are given no way to say it"); the hand-placed 16-person village; the
  fixed daily timetable; gifts and heal.
- **The user's design rules apply to all UI work:**
  `/Users/dexter/.claude/skills/ux-design-preferences/SKILL.md`. Cut redundant text, show
  don't tell, no clutter, no em dashes in UI copy, check desktop and mobile with screenshots.

## Open problems, highest value first

1. **Duplicate evidence entries.** Seen live at handover: Zuthu's "Spinning three times on an
   empty stomach brings wind" lists two identical episodes (same day `2·07`, same afternoon,
   same text) and counts them as "Lived it: 2 times". Check that two events on one occasion, or
   one event read twice, aren't satisfying the "≥2 separate occasions" rule. Start at
   `crystallise` and the evidence merge in `beliefs.ts`. This undermines the core claim that
   repetition convinces.
2. **Speed: 1.41× the pre-rework speed** against a ≤1.3× target (4.95 s vs 3.51 s per village per
   40 days). The cost is in the features themselves: more rites and vicarious observation.
   Profile `decide` / `situationOf` / `lensOf` / `dayView` and the observe passes. A
   rate-limit on drawing others in was tried and reverted, because it broke the social-pull test.
3. **Scolding is fragile live**: 0.01 per village-day in the final runs (0.04–0.38 in earlier
   ones). Norm enforcement is a headline "shown" behaviour, so it needs to appear in ordinary
   play.
4. **Schisms are rare**: 1 in 8 villages over 70 days, against 4 of 4 seeds before the rework.
5. **Tests close to their bars**: "congregations form" (3 of 4 against a bar of 3) and social
   pull (10 of 12; the real rate is about 79% against 85% at HEAD) may flip on unrelated
   changes.
6. **Death taboos cluster**: one village formed 32 in two episodes. Count beliefs vary widely
   between villages (0–7).
7. **Map overlays at night**: big faint selection and attention circles are still busy in the
   dark palette. Gathering rings are busy at close zoom. There's no pinch-zoom on phones.
8. **Headline for world events** still says "…and 44 of them saw it" for wind and cold. That's
   true, but it's noise; consider dropping the witness count for village-wide weather.
9. **Not yet built**: evidence-grounded sermons and testimony citing real hits and misses (from
   the Brando review), and routines that emerge from households and a common hearth (the
   largest balance risk; do it last).

## How to verify a change

1. `npm run typecheck`
2. A headless metrics script: copy the pattern in `test/_diag.ts`. The evaluation measured 6
   seeds × 40 untouched days. Report against the table in `docs/evaluation.md` and add a column
   there.
3. `npm test` in the background (5+ minutes, 121 checks). Update tests that encode old
   behaviour honestly; don't delete coverage.
4. `npm run build`, then the browser: preview "superstition", run at 40× for about 20 days, check
   the console, open a believer's Mind tab, and take a screenshot.
5. Update the `map/` cards you touched, the README numbers if they moved, and
   `docs/evaluation.md`.

## Conventions learned the hard way

- `TICKS_PER_DAY` is 480. Write rates with `perDay()` / `days()`, never bare per-tick decimals.
- Terms are interned and immutable (`terms.ts` memo tables). Never mutate a `Term`.
- Personal events (`subjectId` set) are perceived by the subject and close witnesses only. When
  they were perceived village-wide, village safety collapsed and faith tests failed.
- Results swing a lot between seeds because small changes reroute the random stream. Judge on
  at least 6 seeds, never on one.
- Several agents working in one tree at the same time: edit with `Edit` only and keep to clear
  file ownership. A type error in someone else's file may just be their edit in progress.
