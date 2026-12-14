---
type: object
cluster: world
universe: live
status: verified
verified: 2026-12-13 · main @ 2417f5e + working tree
entity: src/sim/time.ts
---

# Time

The day is the unit. `TICKS_PER_DAY` is the resolution it is simulated at, and everything else is written per-day and converted.

## Why this shape

Every rate used to be a bare per-tick decimal - `0.0022` water drain, `0.004` field growth, a `520`-tick rite interval - which meant the length of a day was silently encoded in about forty constants at once and could never be changed. Wanting to *watch* the village rather than skim it made that the first thing in the way.

**The conversion trap, which cost most of an afternoon.** Some rates are charged per tick and some per *visit* of a sparse sweep. `world.update` touches a twentieth of the map per tick, so a tile's turn comes round every 20 ticks; converting its rates as though they were per-tick makes them twenty times too strong. The ground dried out in hours, the food cap went to nothing, and every village starved in the middle of a green island. `visit()` (`world.ts:245`) exists to make that distinction impossible to forget.

The other half of the trap is which day you multiply by. The old day was 200 ticks; a rate's per-day value is `oldPerTick × 200`, not `× 480`. Half the constants in the first pass were converted against the new day and came out 2.4x too fast, which is subtle enough to look like a balance problem rather than an arithmetic one.

**Time is also something a Vesk can be superstitious about.** The clock the villagers live by is here too, so that beliefs about *when* are judged against the same boundaries the narration uses: `timeOfDay` / `isNight` / `daylight` moved here from `context.ts` (which re-exports them); `daypartOf(tick)` names one of six parts — dawn, morning, midday, afternoon, dusk, night; `dayOf(tick)` numbers days with the boundary in the small hours (timeOfDay 0.2), so a night's fishing belongs to the evening it started in; and an 8-day moon, `moonAt` 0..1 and `moonPhase` (new / waxing / full / waning, two days each). The old `at_night` / `at_dawn` facets are gone — the hour is now a `time` leaf on the [Term](../belief/term.md), stamped on every [ActionRecord](../belief/action-record.md).

## Shape

- `TICKS_PER_DAY` 480, `DAYS_PER_YEAR` 12, `TICKS_PER_YEAR`.
- `perDay(x)` a per-day rate as per-tick; `days(n)` / `hours(n)` durations as ticks; `oncePer(n)` a "about once every n days" chance.
- `DAY_OFFSET`, `timeOfDay`, `isNight`, `daylight`; `Daypart`, `DAYPARTS`, `daypartOf`; `dayOf`; `MOON_DAYS` 8, `MoonPhase`, `moonAt`, `moonPhase`.

Citations: `src/sim/time.ts:25`, `:35`, `:56`, `:83`, `:99`, `:122`

## Connected to

- **owns:** nothing.
- **owned-by:** nobody - it is a module of constants.
- **joins:** every other file. `species.ts`, `actions.ts`, `economy.ts`, `structures.ts`, `religion.ts`, `sim.ts`, `weather.ts`, `interaction.ts` and `beliefs.ts` all derive from it.
- **looks-like-but-is-not:** the speed ladder in `src/App.tsx:17`. That is ticks per *second* of wall clock - how fast you watch. This is ticks per simulated day - how finely the day is modelled.

## If you change this

- **Hits (clock):** `daypartOf` / `dayOf` boundaries change what counts as "the same day" for `count` / `first` / `skip` beliefs and which hour a belief names; `MOON_DAYS` changes how often moon beliefs can be tested. Rerun the hunt-twice scenario in `test/mechanisms.ts`.
- **Hits (rates):** nothing, if every rate really is written through `perDay`/`days`. That is the point of it. A bare decimal anywhere in a per-tick path is a latent bug that only appears when this number moves.
- **Does not hit:** anything expressed as a probability *per event* rather than per tick - `superstitionRate`, `transmissionRate`, `mutationRate`. `naturalEventRate` looks like one of those and is not; it is per tick and must be derived.

## See

- Source: `src/sim/time.ts`
