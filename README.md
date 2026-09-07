# Superstition

An agent-based simulation of how religion gets invented. You are the weather.

Thirty-odd people live on an island. They forage, drink, sleep, and fidget — they
hum, they stack stones, they spin around three times for no reason. Then something
happens in the sky, and one of them decides it happened *because* of what they were
just doing. They run to tell someone. That person tells someone else. Twenty minutes
in there is a cairn on a hill, a rite performed at it every few minutes, a god with
a name and four epithets, a patch of ground nobody will walk across, a rule about
never snapping sticks, and a splinter sect that thinks the first lot have it backwards.

You can shape all of this with fourteen weather powers. Or you can touch nothing and
watch a theology assemble itself out of pure noise, which it will.

```bash
npm install
npm run dev
```

Opens at `http://localhost:5273`. No API key needed.

## The argument

Nothing about the religion is scripted. There is no "form a cult" function waiting
for a trigger. The whole thing falls out of a handful of mechanisms, each doing what
the research says the corresponding human mechanism does.

**Adventitious reinforcement.** Every agent keeps a rolling log of the last forty
ticks of things they did. When something salient happens, they attribute it to a
recent act, weighted by `recency^1.6 × (0.4 + unusualness)`. Unusual acts win, which
is why the belief is always "spinning three times" and never "walking". This is
Skinner's pigeons.

**Hyperactive agency detection.** Ambiguous, high-magnitude events — rainbows,
quakes, sunbeams — roll to be attributed to a *someone* rather than a something.
That roll is where gods come from, and they inherit their portfolio from whatever
they were first blamed for. A rain god quietly accretes hail, then birth, then wind,
until it is a god of everything.

**Asymmetric updating.** Confirmation raises confidence at `0.28 × (0.45 + piety)`.
Disconfirmation is discounted first by a rationalisation term built from piety,
social support, how entrenched the faith is, and how much conviction is already sunk
into the idea. Failures cost less than successes gain, so beliefs are sticky by
construction rather than by decree.

**The partial reinforcement extinction effect.** Each belief carries a slow EMA of
how often it goes unanswered. A prayer answered *every* time collapses the moment you
stop answering it. A prayer answered *half* the time has already taught its holder
that silence is normal, so silence proves nothing. This is the strongest lever you
have and most players find it by accident.

**Biased transmission.** Gossip spreads ideas on charisma, conformity, emotional
charge and minimal counterintuitiveness — never on truth. Retellings mutate about 8%
of the time, so one idea becomes a family of them.

Two things sit on top. Gods **merge** when their portfolios and their followers
overlap — you will see "Was also Ozhoorasi, Eniadius" on a deity card. And sects
**schism** when a bloc has drifted from orthodoxy but agrees strongly with each
other; heresy here is not disbelief, it is a rival consensus.

## What you can watch happen

**Every act is visible.** Each practice has a glyph that floats up and fades when
performed — bright when the doer has a belief about it, a dim tick when it is just
fidgeting. Watching that ratio shift is watching a village acquire a religion.

**Rites are contagious.** Social practices — chanting, dancing, kneeling, humming —
pull in whoever is standing nearby, with the size of the gathering set by the
initiator's charisma and the joining decided by each person's conformity. And a rite
that gets answered *while everyone is watching* convinces harder than the same rite
answered alone, so crowds make belief faster than solitude does.

**People run to tell each other.** A belief formed at high emotion, or one that has
just been strongly confirmed, makes its holder drop everything and go at speed to
find someone who has not heard. You will see four people converging on others after a
lightning strike. Ideas move along visible lines between people.

**Taboos get tested.** A belief about a bad outcome becomes a prohibition, and agents
then refuse to perform that act — so it is never disconfirmed. The only thing that
ever tests one is a **transgression**: occasionally someone low on piety or high on
nerve does the forbidden thing in front of everyone, and the village waits to see
what happens. That is the sharpest question the game asks you. Smite them and the
rule is law forever. Do nothing and it starts to rot.

**Somebody can become a god.** People who were standing inside an inexplicable event
compete with *acts* to be its explanation, weighted by charisma. Survive a strike
charismatically in front of witnesses and the rites start being performed toward you
rather than at the sky. Enough of that and you are a living sign; die, and everything
believed about you transfers to a god carrying your name, which goes on being said
long after everyone who knew you is dead.

## Sacred geography

Beliefs put things on the ground. Four kinds, all derived from what is actually
believed rather than configured:

| | Comes from | What it does |
| --- | --- | --- |
| **Cairn** | a shared rite | the focal point for gatherings; tending it earns devotion |
| **Ward** | a shared prohibition | set up where the feared thing struck; standing near it settles people |
| **Decoy** | two prohibitions naming the same disaster | a figure built far from the village, to draw the disaster somewhere else |
| **Closed ground** | a death or strike a taboo attached to | an exclusion zone people walk around without being told why |

They decay untended, so abandoned faiths leave ruins on the map.

The decoy is the best of these: it does *nothing* — until the feared thing happens to
land near it, at which point everyone who built it is convinced beyond argument and it
becomes the centre of the religion. That can happen by accident. You can also make it
happen.

Closed ground has one deliberate escape hatch: someone dying of thirst walks across
it anyway. A prohibition that would seal the village off from its own water is not a
prohibition, it is a mass grave, so it never takes hold in the first place.

## Faiths that harden, and crises that crack them

Religions accumulate **entrenchment** from age, from rites kept, and above all from
the share of the congregation who were *born into* the thing rather than convinced of
it. An entrenched faith explains away its own failures, holds its doctrine on much
thinner support, and is close to unsplittable.

Against that runs a **hardship** index — a slow reading of deaths, hunger and fear
against an even slower baseline. When hardship runs well above that baseline the faith
enters a crisis: entrenchment collapses, new belief formation rises 60%, doctrine
unlocks and schism thresholds relax.

You control hardship. A drought is therefore a theological instrument: an entrenched
faith you dislike can be broken by making life hard enough that its explanations stop
covering the facts. In testing, a creed that had sat at 0.96 entrenchment for years
went to zero under twelve rounds of blight.

## Story sifting

The chronicle records everything that happens, and almost none of it is a story. So
there is a second, structured log underneath it, and eight declarative patterns run
over it looking for episodes that have a shape:

*martyr* (a rule was broken and then answered) · *vindication* (someone was proved
right and the others came round) · *false prophet* · *heresy* · *apostasy* (a long-held
belief finally given up) · *the long silence* (a rite kept for years without ever
working) · *ground closed* · *the decoy answered* · *apotheosis*.

Matches are scored on the people involved, the time they span, whether your hand was
in it, and how recently that shape was used — so no single pattern is allowed to swamp
the history. The best one per pass becomes an entry in the **Saga** tab, told once and
never repeated. Unedited output from a run with no API key:

> **Giazi snapped a stick in two in front of everyone, which was forbidden. A day
> later Giazi was dead. Nobody has broken that rule since.**

> **For 6 seasons they held that kneeling on bare ground before Zeivrik brings rain.
> Sobae does not any more. Nothing happened; that was the problem.**

The technique is from Ryan, Mateas and Wardrip-Fruin. Detection has to be exhaustive
and deterministic, which is why all of it is arithmetic; the telling is the part a
model is good at.

## Playing

- Pick a power, click the map. Keys `1`–`9`, `Esc` to cancel, `Space` to pause.
- **Favour** regenerates per tick, so fast-forwarding does not hand out free miracles.
- Click anyone to read them: needs, temperament, habits, influence, veneration, and
  every rule they have worked out, each with its confidence, hit/miss tally, and
  reinforcement history as a row of ticks.
- Watch for the **rite banner**. A sect walking to its high place is about to perform
  its central practice and then look at the sky. What you do in the next few seconds
  is worth more than anything else you can do.
- **Signs** tells you which god they think you are — the acts they think please you
  and the acts they think anger you, aggregated across the population. The two lists
  routinely contradict each other, because the village does.
- **Rainbow and Sunbeam cost almost nothing and change nothing.** No food, no water,
  no damage. They are pure sign — and because ambiguity drives agency detection, by
  far the most efficient way to get a god named after you. The cheapest way to be
  worshipped is to mean something rather than to do something.

## Claude

Optional, and off unless you supply a key:

```bash
cp .env.example .env   # add ANTHROPIC_API_KEY
```

The key stays server-side — a small middleware in `vite.config.ts` proxies to the API
so it never reaches the browser. Five things use it, each throttled and capped by a
call budget you can see and adjust in the Signs panel:

| When | Model | What comes back |
| --- | --- | --- |
| A god or sect crystallises | `claude-sonnet-5` | Its name, epithets and creed, from the events that produced it |
| Someone forms a belief | `claude-haiku-4-5` | What they say about what they saw, first person |
| A place is raised | `claude-sonnet-5` | What the villagers call it — "the Burnt Stones", "Where Ovel Fell" |
| A venerated person dies | `claude-sonnet-5` | The myth their grandchildren inherit, from people who never met them |
| The sifter promotes an arc | `claude-sonnet-5` | The episode written up, **with the previous saga entries as context** |

That last row is the important one: the prompt carries the arc's own records *plus*
what the village already remembers, so what comes back is continuous with what came
before instead of an isolated vignette.

Two rules govern all of it. Nothing in the tick loop can be a model call — 80 ticks
per second across 40 agents against 1–3 seconds per request. And anything a model
touches makes a run non-reproducible, so the LLM layer stays out of every mechanism
the tests assert. Where a model does write back into simulation state — the prophet's
sermon inventing a new rule — the response is validated against a fixed vocabulary
first, so a bad answer degrades to nothing rather than corrupting anything.

**Cost:** roughly 9k input and 1.9k output tokens per in-game year (2400 ticks, four
minutes at 1×), which is about **2–3 cents**. The default 120-call budget caps a
session at around seven in-game years, or roughly twenty cents, after which everything
silently falls back to procedural generation. With no key at all the simulation is
unchanged and fully playable; the gods just get their names from a syllable generator.

## Checking it

```bash
npm test
npm run build
```

`test/mechanisms.ts` asserts that every mechanism above is load-bearing rather than
decorative: that a fixed seed replays identically; that repeated coincidence produces
a belief naming the act that preceded it, both in isolation (31/31) and amid competing
explanations (81% against 5% by chance); that a rite answered in company convinces
harder than one answered alone; that social practices spread to bystanders; that
someone carrying news actually reaches people; that an intermittently rewarded belief
resists extinction better than a constantly rewarded one; that an unanswered belief
*does* decay, so the model is not rigged toward belief; that prohibitions put things on
the ground and closed ground is walked around; that disaster landing on a decoy
convinces everyone who built it; that a person standing inside an inexplicable event
can become its explanation and a god when they die; that an old creed survives
disappointment a new one does not, and that hardship undoes it; and that the sifter
finds several kinds of story, never tells one twice, and lets no single shape swamp
the saga.

## Layout

```
src/sim/
  beliefs.ts     attribution, asymmetric updating, expectations, transmission
  religion.ts    gods, syncretism, congregations, prophets, doctrine, rites,
                 schism, veneration, euhemerisation, entrenchment
  structures.ts  siting, growth, decay and effects of the four kinds of place
  story.ts       structured log, eight patterns, scoring, the saga
  agent.ts       needs, committed action, contagious rites, evangelism, transgression
  sim.ts         tick loop, events, god powers, hardship and crisis, chronicle
  weather.ts     seasonal random walk and the natural event stream
  llm.ts         the Claude layer, queued and budgeted
src/ui/          canvas world, powers, and the five panels
```

Written in TypeScript with React and a canvas. No engine, no state library, no
dependencies beyond React — the noise, the RNG, the name generation, the story
patterns and the rendering are all in the repo.
