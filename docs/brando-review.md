# Brando review: what to take, what to leave

Brando forked Superstition at `2417f5e`, before the belief rework. Its `beliefs.ts` is byte-identical
to that commit, so every cognition problem measured in `superstition-engine.md` (belief inflation,
lock-step villages, narration that contradicts its own evidence, no time/count/order cues) is still
present there. Its differences are a social layer (`social.ts`, 105 lines), local narrative
(`narrative.ts`, 164 lines), god powers, a hand-built 16-person village, and a rebuilt UI.

## Verdict by feature

| Brando feature | Real strength? | Take it? | How to do it better here |
|---|---|---|---|
| UI hierarchy: watch, select, understand, intervene. Map first, one dismissible inspector with Life / Mind / Social tabs, roster, places list, compact power dock, one icon family | Yes, clearly. Superstition's header stacks text vertically, shows 7 tabs and 15 always-on power buttons, and gives the map a minority of the screen | **Yes** | Rebuild the structure on Superstition's own renderer, and fill the Mind tab with the new data: evidence trail, half-formed hunches, who they learned it from, today's bouts |
| Needs as icon meters, daily rhythm panel, roster with current task | Yes: status as visuals, not sentences | **Yes** | Rhythm comes from what they actually did today (`DayMemory`), not a timetable |
| Same appearance on map and in roster | Yes: following individuals is how you watch an idea spread | **Yes** | Procedural per-Vesk palette and mark, drawn by the same code on map and portrait |
| Pixel-art sprite atlases | Looks warm, but 4 appearances × 4 walking frames and no activity poses | **No** | Sprites cannot show chopping, kneeling, turning back, watching the sky or scolding, which is the whole point. Keep the animated `Figure` poses and improve their craft (outline, scale, default zoom) instead. The flower-like sprites also don't read as low, six-limbed, plated Vesk, and the tiled-roof cottages read as a European farm |
| Directed trust / familiarity / affection | Yes: source credibility is real psychology | **Yes, improved** | Brando's trust only grows from friendly encounters. Here it should also track **epistemic track record**: if your warnings came true for me, I trust your next one (epistemic vigilance) |
| Remembered claims ("Vel told me X", stale after 8 days) | Modest. Mostly inspector flavour | Partly | Fold into `learnedFrom` and the Social tab. No separate system |
| Shock after a failed protective rite, opening people to new ideas | Yes in spirit (prediction error, lack of control raises pattern-seeking) | **Yes, improved** | Brando double-penalises on top of normal disconfirmation, and ignores the famous counter-case: committed believers with social support **double down and preach harder** (Festinger, *When Prophecy Fails*). One uncertainty state, with both outcomes emerging from commitment and support |
| Sermons citing real hits and misses; a prophet promoting an actually repeated hunch | Yes: grounded in evidence | **Yes** | Use `Belief.evidence` and hunch ledgers, which are richer here. Keep the optional Claude layer; the grounded grammar is the fallback |
| Daily routines with fixed roles and a timetable | Mixed. Legible, and regular days make "first thing" and "skipped" meaningful. But it is a hard-coded timetable that overrides the utility model, roles are assigned by index, and the taboo hack compares an action to an activity id | Idea only | Let routine emerge from repeated habit (`routineHour` already exists) plus households and a common hearth as social anchors. No timetable |
| Whisper / vision powers that implant a belief directly | No. It contradicts the thesis ("You are given no way to say it") and the goal of realistic emergence | **No** | |
| Gifts, heal | Weak. Off-theme | No | |
| Hand-placed 40 × 28 village, 16 people | Cosy, but it removes settlement siting, migration and most social dynamics (schisms 2/4 there) | **No** | Take only the closer default framing of the camera |
| Settings sliders for live tuning | Developer tool | Later, behind a disclosure | |
| Story sifter throttles a dominant pattern | Small, sensible | Yes | |
| LLM removed entirely | Preference, not an improvement | No | Keep optional, off by default |

## Order of adoption

1. Interface restructure (largest visible gain, no simulation risk).
2. Epistemic trust network, feeding Stream D's `observe.ts` / `hear()` and a Connections view.
3. Uncertainty state with doubling-down, replacing nothing, extending `disconfirmBelief`.
4. Evidence-grounded sermons and testimony.
5. Emergent household routines (largest balance risk, last).
