# Superstition

An agent-based simulation of how religion gets invented, in a village you can watch. You are the
weather.

The **Vesk** are not people. They are low, six-limbed, plated along the back, and they speak by
humming through a plate in the throat — which is why so much of what they do together is tonal,
and why a silence held on purpose is a heavy thing. Three facts about their bodies do most of the
work here: they cannot make their own salts and must take **brack** from a handful of mineral
seeps, so a few places on the map are quietly necessary to everyone; they tire, so a hungry
village is also a village that cannot build; and deprived of brack they lose the thread, stop
answering, and walk out of the village — which the others notice, and explain.

Thirty of them live on an island. They chop wood, raise houses, sow fields, keep a fire in, eat,
sleep, argue — and they fidget: they hum, they stack stones, they spin around three times for no
reason. Then something happens in the sky, and one of them decides it happened *because* of what
they were doing. Or where they were. Or the hour. Or who was standing there. They run to tell
someone.

Twenty minutes in there is a cairn on a hill, a rite performed at it, a god with a name and a
mark, a patch of ground nobody will cross, a rule against being out after dark, and two Vesk who
will no longer stand near each other.

```bash
npm install
npm run dev
```

Opens at `http://localhost:5273`. No API key needed.

## Two modes

**Observe** leaves the world completely alone. Nothing is asked of you; the theology assembles
itself whether you touch the weather or not, and the *You* panel just keeps score of whether any
of it is aimed at you.

**Covenant** sets you a specific thing to make them believe:

> **Touching a tree brings rain.** — 0 of 26 hold it, 11 needed.

You are given no way to say it. There is no preach button and no way to speak. You have weather,
and the patience to arrange coincidences at the moment they happen to be doing the thing, often
enough that they work it out for themselves — and then let it spread on its own. Keep a
commandment and the next one is harder, usually naming a circumstance as well as an act, which
means catching them doing the right thing at the right time of day.

## Watching

Every Vesk is a figure that animates by what it is doing — swinging an axe, stooping to sow,
staggering under timber, lying down to sleep, kneeling, dancing. Each activity declares a pose and
gets animation for free, so nothing here is art that has to be redrawn.

- **Scroll to zoom, drag to pan, click somebody to follow them.** A followed Vesk keeps a soft
  light on them so the dark cannot swallow them. Double-click to pull back.
- An **icon over every head** shows the current act, bright if they hold a belief about it and dim
  if it is only fidgeting. Emotion marks layer on: `!` fear, `✦` an idea arriving, `?` a belief
  that just failed, `≠` an argument in progress, a dashed ring for somebody who has lost the
  thread.
- Every god and every idea has a **procedural sigil** hashed from its id, drawn on the cairns that
  serve it, above the heads of the Vesk thinking about it, and on its card in the panels — so you
  can see two of them across the map dwelling on the same god without reading a word.
- The **day turns**. The map dims through evening, houses and fires burn holes in the dark, and
  they come home. A lightning strike among sleeping Vesk at three in the morning is a categorically
  different event from the same strike at noon, and the village will tell you so.
- **Weather is somewhere, not everywhere.** Cells blow in off the edge on the prevailing wind,
  swell, and thin out, dragging their rain and their shadow across the ground. It can be raining on
  the fields and dry at the seep.

## The argument

Nothing about the religion is scripted. There is no "form a cult" function waiting for a trigger.

### Anything can attach to anything

A belief's subject is not a fixed record but a small **expression tree**, so combinations are
available without any particular combination having been anticipated:

```
act(chant)                        chanting
all[act(chop), facet(at_night)]   chopping wood at night
place(4)                          going about in the north woods
person(Kasol)                     standing before Kasol
with[act(chant), act(ochre)]      chanting, with your face painted
then[act(chant), act(kneel)]      chanting, and then kneeling
any[act(chant), act(hum)]         either chanting or humming
```

Every remembered occasion is read all of those ways at once, and the readings compete in one
weighted draw. Strike them repeatedly while they chop wood in one place at night and they may
conclude that chopping is dangerous, that the *night* is dangerous, that the *north woods* are
dangerous, or that it was the stick they snapped on the way. **You are conditioning; they are
guessing what you are conditioning on.**

Composites arise unprompted: two acts done close together get read as one rite, and two rites a
Vesk holds separately can fuse into a longer one, because holding one rule is easier than holding
two. Over three 16,000-tick runs, all seven shapes appear on their own.

Beliefs generalise the way they were formed — one about the night is tested by *anything* done at
night, and a prohibition about a region quietly empties that region out.

### Three kinds of rule

A belief is a rite (**do**), a prohibition (**avoid**), or a **protective** rite — *chanting at
night keeps the lightning off*. The third is the interesting one: it is confirmed by nothing
happening, which is what usually happens, and refuted only when the feared thing arrives anyway.
That asymmetry makes protective rites by far the most durable belief in the model. They had to be
deliberately damped after they swept the board on the first run.

### Novelty is what decides — the psychology

```
novelty(count) = 1 / (1 + count / 22)
```

Everyone keeps a lifetime tally of every activity they have performed, every circumstance they
have been in, every region they have entered — and, crucially, every **pairing** of act and
circumstance. Attribution weight divides by all of it. A thing done ten thousand times is
invisible as a cause.

- **A veteran woodcutter never blames the wood.** He has chopped wood every day of his life and
  lived through just as many nights — but he has never chopped wood *at night*, and that pairing
  is brand new. Measured: a lifelong woodcutter blames the work 17% of the time and never blames
  it bare; a novice blames it 67%.
- **Vesk genuinely differ.** Two witnesses to one strike form different beliefs, because they have
  lived differently. Newcomers and oddballs generate the new ideas.
- **Belief gets harder to acquire as a life goes on**, which gives a village's early years their
  formative character.

### And the rest

**Adventitious reinforcement** — Skinner's pigeons: recent and unusual acts win attribution.
**Hyperactive agency detection** — ambiguous events roll to be attributed to a *someone*, which is
where gods come from. **Asymmetric updating** — failures get rationalised away by piety, social
support, entrenchment and sunk conviction before they cost anything. **The partial reinforcement
extinction effect** — a prayer answered every time collapses the moment you stop; one answered
half the time has already taught its holder that silence is normal. **Biased transmission** —
gossip spreads on charisma, conformity and memorability, never on truth, and drifts structurally
in the retelling: a detail lost, a detail added, the rule flipped, or a second half acquired.

Gods **merge** when their portfolios and followers overlap. Sects **schism** when a bloc has a
rival consensus. Vesk who were standing inside an inexplicable event can become **living signs**,
and when a venerated one dies their name transfers to a god that outlives everyone who knew them.

### Faith against need

Dread of a place is weighed against how badly they need what is there — not overridden by it. A
mild worry loses to thirst. A deep conviction does not, and a Vesk who believes hard enough will
walk past the near shore to a further one, or go without. Nothing decides which of those happens;
the numbers do.

## The village

Wood is chopped from the forest, hauled home, and spent on **houses** and **fires**. Grass becomes
**fields**, which are sown, tended, ripen visibly from green to gold, and are harvested into
**grain**. Houses are begun as frames and take real days of work; they weather, and need keeping
up, so there is always something to do. Work only happens when needs are met and there is vigour
left — nobody chops wood hungry or exhausted.

It exists to be a superstition generator: *sowing in the rain*, *building next to the closed
ground*, *taking brack alone at dusk* are real situations that real disasters can coincide with.
And it makes your punishments concrete — hail flattens standing crops, blight rots them, fire eats
houses, a bounty brings the whole harvest on at once.

## Sacred geography

Belief puts things on the ground, all derived from what is actually believed, all named for what
happened at them — *the Burnt Ground*, *the Quiet Acre*, *the Standing Man* — and each keeps its
own origin: when it was made, by whom, and why.

| | Comes from | What it does |
| --- | --- | --- |
| **Cairn** | a shared rite | where they gather; carries the sigil of the idea it serves |
| **Ward** | a shared prohibition | set up where the feared thing struck; standing near it settles them |
| **Decoy** | two prohibitions naming the same disaster | a figure built far from the village, to draw disaster elsewhere |
| **Closed ground** | a death or strike a taboo attached to | an exclusion zone they walk around without being told why |

The decoy does nothing — until the feared thing lands near it, at which point everyone who built
it is convinced beyond argument. Closed ground has one deliberate escape hatch: a Vesk dying of
thirst crosses it anyway, because a prohibition that seals off the water is not a prohibition.

## Faiths harden; crises crack them

Religions accumulate **entrenchment** from age, rites kept, and above all the share of the
congregation born into it. An entrenched faith explains its own failures away and is close to
unsplittable. Against that runs a **hardship** index; when it runs well above its own baseline the
faith enters a crisis and doctrine comes loose. You control hardship, so a drought is a
theological instrument — in testing, a creed sitting at 1.00 entrenchment fell to 0.35 under
sustained blight.

## Conflict

Two Vesk can hold *chanting brings rain* and *chanting draws lightning*. When they meet they
**argue** rather than gossip: both lose mood, the loser's conviction takes a knock, a grudge is
left behind, and grudges make them avoid each other and refuse each other's rites. Where hostility
is high **and** the village is in crisis **and** something provokes it, a mob can kill — gated
behind all three, with a cooldown and a minimum village size — and it entrenches whatever the
victim was denying, which is the grimly accurate part.

## Story sifting

Underneath the chronicle is a structured log, and ten declarative patterns run over it looking for
episodes with a shape: *martyr*, *vindication*, *false prophet*, *heresy*, *apostasy*, *the long
silence*, *ground closed*, *the decoy answered*, *apotheosis*, *feud*. Matches are scored on
people, time span, whether your hand was in it, and how recently that shape was used; the best per
pass becomes an entry in the **Saga**, told once and never repeated. Unedited, with no API key:

> **Beel snapped a stick in two in front of everyone, which was forbidden. A day later Beel was
> dead. Nobody has broken that rule since.**

> **For 6 seasons they held that kneeling on bare ground before Zeivrik brings rain. Sobae does
> not any more. Nothing happened; that was the problem.**

## Playing

- Pick a power, click the map. Keys `1`–`9`, `Esc` to cancel, `Space` to pause. Speeds run from ½×
  so you can actually follow one Vesk through a day.
- **Favour** regenerates per tick, so fast-forwarding does not hand out free miracles.
- Click anyone to read them: needs including brack and vigour, temperament, habits, influence,
  veneration, and every rule they hold with its confidence, hit/miss tally and reinforcement
  history.
- **Faiths** gives each god its origin story, its age, what is done about it, how many say its
  name, and which other gods it is spoken of alongside.
- **Signs** shows which god they think you are. The "pleases you" and "angers you" lists routinely
  contradict each other, because the village does.
- **Rainbow and Sunbeam cost almost nothing and change nothing.** Pure sign — and because
  ambiguity drives agency detection, by far the most efficient way to get a god named after you.
  The cheapest way to be worshipped is to mean something rather than to do something.

## Claude

Optional, off unless you supply a key:

```bash
cp .env.example .env   # add ANTHROPIC_API_KEY
```

The key stays server-side — a middleware in `vite.config.ts` proxies to the API so it never
reaches the browser. Five things use it, each throttled and budgeted: naming gods and sects,
first-person testimony, naming the places belief builds, the myth that accretes around a venerated
Vesk after death, and writing up a sifted saga arc **with the previous entries as context**.

Nothing in the tick loop is ever a model call — 90 ticks per second across 40 agents against 1–3
seconds per request. Anything Claude touches makes a run non-reproducible, so the layer stays out
of every mechanism the tests assert. Where a model does write back into simulation state — a
prophet's sermon inventing a new rule — the response is validated against a fixed vocabulary
first, so a bad answer degrades to nothing.

**Cost:** roughly 9k input and 1.9k output tokens per in-game year — about **2–3 cents**. The
default 120-call budget caps a session around twenty cents, after which everything falls back to
procedural generation.

## Checking it

```bash
npm test
npm run build
```

66 checks, each asserting a mechanism is load-bearing rather than decorative. Among them: that
composed terms match by their composition (a sequence is not satisfied backwards; a qualified rite
needs its circumstance on the same occasion); that compound ideas arise unprompted across seeds;
that nothing happening confirms a protective rite and the disaster arriving refutes it; that a
circumstance can be blamed instead of an act; that a lifetime of doing something makes it a less
plausible cause; that villages survive on what they farm and bring crops in; that contradiction
produces argument and argument produces grudges; that violence needs all three of its gates; that
a commandment is stated in their words, starts unmet, and completes when they believe it; and that
Observe mode sets no commandment at all.

## Layout

```
src/sim/
  species.ts     what the Vesk are, and the rates their bodies run at
  activities.ts  every act, its glyph, and novelty()
  terms.ts       the expression tree beliefs are about; matching and composition
  context.ts     regions, time of day, and what is true about a moment
  beliefs.ts     ★ multi-reading attribution, novelty weighting, the three rule kinds
  economy.ts     wood, houses, fields, fires, seeps
  religion.ts    gods, syncretism, congregations, prophets, rites, schism,
                 veneration, euhemerisation, entrenchment
  structures.ts  the four kinds of place belief builds
  conflict.ts    contradiction, argument, grudges, violence
  story.ts       structured log, ten patterns, scoring, the saga
  game.ts        commandments, godhood, and the Observe/Covenant modes
  sigil.ts       deterministic procedural marks for gods and ideas
  weather.ts     drifting cells; rain and cloud that are somewhere
  agent.ts       needs, committed work, a daily routine, dread weighed against need
  sim.ts         tick loop, events, god powers, hardship and crisis
  llm.ts         the Claude layer, queued and budgeted
src/ui/
  Figure.ts      procedurally animated Vesk; one pose row per activity
  WorldCanvas.tsx  camera, figures, icons, sigils, lighting, buildings, labels
```

TypeScript, React, and a canvas. No engine, no state library, no dependencies beyond React — the
noise, the RNG, the names, the story patterns, the sigils and every pixel of the rendering are in
the repo.
