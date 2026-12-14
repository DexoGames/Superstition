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

Forty-odd of them live on an island ninety-six tiles across. They chop wood, raise houses, sow fields, keep a fire in, eat,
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

A day is 480 ticks and the default speed runs one in about forty seconds, which
is slow enough to follow one Vesk through a morning — there are two slower steps
below it for watching one person, and two faster for watching a century.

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
staggering under timber, stalking low with a spear, hunched at the shore with a line out, lying
down to sleep, kneeling, dancing. Each activity declares a pose and gets animation for free, so
nothing here is art that has to be redrawn.

**What they believe is meant to be readable from what they do**, not from a sentence over their
head. What a state of mind does to the body is layered over the act:

| You see | It means |
|---|---|
| a Vesk stops mid-stride, rocks back with hands up, turns round; the act they set off for hangs over them struck through, with `✕` | they will not do it — it is the second hunt today, or the wrong part of the day, or the wrong ground |
| a row of beads under the act glyph, filling one by one, then `›` and the work | a rite before the work: *clap, clap, clap, then out after game* — you can count along |
| a still figure with its face up and a faint broken line rising from its head, `⌃` | they have done their part and are watching the sky for the answer |
| a figure that cannot keep still, glancing about, `≀` | something they always do has not been done today |
| one leaning in with an arm out, `‼`, and a short hard red arrow to another | they saw a rule broken and rounded on whoever broke it — nothing need be said for the other to stop |
| a faint dotted line from one Vesk to another | somebody quietly doing what they watched somebody else do |

- **Scroll to zoom, drag to pan, click somebody to follow them.** A followed Vesk keeps a soft
  light on them so the dark cannot swallow them. Double-click to pull back.
- An **icon over every head** shows the current act, bright if they hold a belief about it and dim
  if it is only fidgeting. Emotion marks layer on: `!` fear, `✦` an idea arriving, `?` a belief
  that just failed, `≠` an argument in progress, and the four above — `✕` `⌃` `≀` `‼` — plus a
  dashed ring for somebody who has lost the thread. The numbers behind what they chose only appear
  over the one you are following, until you are right in among them.
- Every god and every idea has a **procedural sigil** hashed from its id, drawn on the cairns that
  serve it, above the heads of the Vesk thinking about it, and on its card in the panels — so you
  can see two of them across the map dwelling on the same god without reading a word.
- The **day turns**, in six parts — dawn, morning, midday, afternoon, dusk, night — and the edges of
  the day run warm. The map dims through evening, houses and fires burn holes in the dark, and they
  come home. A lightning strike among sleeping Vesk at three in the morning is a categorically
  different event from the same strike at noon, and the village will tell you so.
- **There is a moon**, eight days round, drawn in the corner of the sky with the part of the day
  beside it, and a full-moon night is visibly paler than a dark one. It causes nothing at all. It
  is there because a calendar is the commonest thing in the world to read meaning into, and a
  village cannot come to fear the dark moon without one to watch.
- **Weather is somewhere, not everywhere.** Cells blow in off the edge on the prevailing wind,
  swell, and thin out, dragging their rain and their shadow across the ground. It can be raining on
  the fields and dry at the seep.

And because a village that only *has* things in it is not the same as a village that is visibly
*doing* something, there is a layer above the objects:

- **Ground belongs to whoever walks it.** Each faith stains the map faintly wherever its members
  actually spend their time. When a congregation splits you watch two soft patches pull apart
  before either has a name for what has happened.
- **Three or more heading for the same place is a procession**, drawn as convergence lines and a
  breathing marker on the destination. A congregation walking to a hill used to look like a
  scatter of figures wandering off.
- **A village closing in on somebody is visible while it is happening**, not after. Collective
  pressure is a real accumulating quantity, and it is drawn as a tightening ring with lines leaning
  in from everyone contributing to it.
- **A headline above the map** says the loudest true thing in one sentence, and clicking it takes
  you there. What people are *doing* about what they believe competes for it on equal terms —
  somebody turning back from the woods, a rite at the edge of the work, somebody rounding on
  somebody else — and so does the **Now** panel.

## The argument

Nothing about the religion is scripted. There is no "form a cult" function waiting for a trigger.

### Anything can attach to anything

A belief's subject is not a fixed record but a small **expression tree** of atomic cues, so
combinations are available without any particular combination having been anticipated. No
superstition is a template; each is assembled, bottom up, out of what one Vesk actually lived
through:

```
act(chant)                        chanting
all[act(chop), time(night)]       chopping wood at night
place(4)                          going about in the north woods
person(Kasol)                     standing before Kasol
count(hunt, 2)                    hunting more than once in a day
first(hum)                        humming first thing
skip(hum)                         going without the morning hum
moon(new)                         going about under the dark moon
all[act(fish), time(dusk)]        fishing at dusk
with[act(chant), act(ochre)]      chanting, with your face painted
then[act(chant), act(kneel)]      chanting, and then kneeling
any[act(chant), act(hum)]         either chanting or humming
```

The atoms are **what** (an act), **where** (a place, a circumstance), **who** (a person standing
there), **when** (a part of the day, a phase of the moon), **how many** (the second or third time
that day), **in what order** (first thing; this, and then that) and **what was missing** (a habit
not kept today). The last three only exist because a Vesk now remembers their *day*, not just
the last few minutes: work is counted in **bouts** — two trips out after game, not forty spear
thrusts — so "I hunted twice this morning, and the storm came this evening" can still be put
together at dusk.

Every remembered occasion is read all of those ways at once, and every reading that holds up gets
weight — none of them wins outright. Strike them repeatedly while they chop wood in one place at
night and they may come to hold that chopping is dangerous, that the *night* is dangerous, that the
*north woods* are dangerous, or that it was the stick they snapped on the way; which one hardens
first depends on what else has been happening to them, and to no one else in quite the same way. **You are conditioning; they are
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

### Suspicion accumulates; it is not drawn

Attribution used to be a lottery. An event happened, every reading of the last
few minutes was weighted, one was drawn, and a fully-formed conviction appeared.
That made the *content* of belief random and the *process* identical every time —
which is why villages felt simultaneously arbitrary and samey, and why a drought
that ruined the same field five summers running produced five unrelated guesses
instead of one hardening certainty about that field.

Every Vesk now keeps a **ledger of hunches**: things half-noticed, not yet
believed. Each one is a small, lopsided contingency table — the way people really
keep score:

- *I did it and it happened* counts for a lot.
- *I did it and nothing happened* counts for a little, and only once it is already
  half-suspected, because nobody notices misses for things they are not watching.
- *It happened anyway, without it* counts for a little too.
- *I didn't, and nothing happened* is not counted at all.

Sceptics weigh the misses more; the credulous hardly at all. Attention is narrow:
one occasion feeds only the handful of readings that stand out, and a hunch nothing
has brought back to mind for a few days is simply gone. Hunches that keep being fed
last for weeks. A belief crystallises when
one stands out from everything else they half-suspect and has been fed by more
than one occasion. What you end up believing is the thing that actually kept
happening — or looked as if it did, to somebody keeping score like that.

Novelty still does its work, and it shows up as *how much a coincidence is worth
to you* rather than as which ticket won: a Vesk who has chopped wood every day of
his life has no good candidate when something goes wrong in the woods, so it takes
far more to convince him of anything at all. (The figures this section used to
quote were measured on the previous model and are to be re-confirmed by the
evaluator.)

### Being told, and whom you believe

Being told something is a reason to watch for it, not a conviction. The teller's
story goes on the listener's ledger, weighted by how far the listener believes the
teller, and it is the listener's own luck afterwards that decides. Two things cut
that short: a warning about something that would hurt everybody, from somebody
believed, which is sometimes taken on one telling; and the same claim from several
believed people, which starts to feel true without ever having been seen.

Whom you believe is earned. Family starts trusted and strangers do not, but what
moves it is track record: a rule somebody passed on that came true in *your* life
makes you believe their next one, and one that let you down makes you believe them
less. Nothing checks whether they were right for a reason.

### Shaken, or dug in

When a protective rite is kept and the feared thing comes anyway, the same failure
goes two ways. Somebody lightly committed loses some faith in it and is left
uncertain for a few days: they read more into whatever happens next, listen more
readily, and fidget through more small rites. Somebody deeply committed (sure of it,
devout, with company in believing it) comes out surer and goes looking for someone
to tell, as Festinger found.

### Once can be enough

The exception is being hurt. A bad enough thing that happens *to you* — a spear in
the leg on the second hunt of the day — can make a tentative avoidance out of a
single pairing, the way one bad meal puts you off a food for life. And an
avoidance is **self-sealing**: you stop doing the thing, so the thing never gets
the chance to be shown harmless.

### If only I had

Once something is a habit, *not* doing it becomes a cause. A Vesk who hums every
morning and one day does not, and comes home empty-handed, has a reason ready made.
Only a bad outcome raises the question — nobody wonders what they forgot on a good
day — and it is how a fidget becomes a rite: done daily, then missed, then blamed,
then never missed again.

### A rite that fails gets stricter

A failed rite is rarely given up. It is explained: it was not done right. The
holder looks at the times it *did* work, finds what they had in common — they were
at dusk, it was the first trip out, it was by the water — and from then on it has to
be done that way. It is the same rite, done more exactly, and over a few failures a
single clap becomes three claps at dusk before the first hunt. This is where
elaborate ritual comes from, and nobody designs it.

### Uncertain work breeds magic

Malinowski noticed that the islanders he lived with used no magic at all for
fishing in the lagoon, where it was safe and the catch was sure, and a great deal
for fishing in the open sea. The Vesk hunt and fish, and a trip out ends in a catch,
an empty-handed walk home, or an injury, and happens *to the person who went*.
That is where superstition concentrates; nobody forms a rule about drinking water.
(Measured over six villages and forty days: about seven formed beliefs per hundred hunting or fishing trips, and none at all about drinking or hauling.)

Not all of it is noise. Game really is about at dawn and dusk, fish really do bite
better in rain and at dusk, and ground hunted twice in a day really is thinner the
second time. Some of what the village comes to believe is simply true, and the
true rules are what make the false ones credible.

### Fear, and the rites it invents

Something bad and close puts a Vesk in **dread of that particular thing**. While
dreading they fidget four times as often and reach by preference for acts they
have *hardly ever performed* — whatever they have been doing all their lives has
plainly not been keeping them safe. If the feared thing does not come back, the
unusual thing they did takes the credit, and a protective rite is born. This is
the most natural superstition there is and the old model had no room for it at
all: a near miss set a mood flag for a few minutes and changed no behaviour.

### Want makes people credulous

Hunger, thirst, fear and injury all raise how much a coincidence deposits, and
how readily somebody takes on what they are told. A fed, watered, warm village
weighs evidence about as well as anybody can. A hungry one is looking much harder
for a reason. Which is why hard times are when doctrine gets made, and why the
interesting thing to do to a village is not to kill it but to make it
uncomfortable.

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

## Leaving

There is no migration routine, and nothing in the simulation ever decides to
move a village. The village *centre* is simply a weighted mean of the roofs and
the people, eased over seasons — and everything else follows from conditions that
already existed.

Ground that keeps producing disasters accumulates a **reputation**: a second road
to suspecting a place, alongside novelty. This matters because novelty alone says
the valley you have lived in all your life is the last place on earth you would
blame, however many times it has flooded — which is not how anybody works. A
place you know far too well and which keeps doing this to you is exactly the
place that gets a name.

That name becomes an `avoid` belief about the ground, which becomes region dread,
which quietly routes every target selection somewhere else. Being somewhere else
is what moves the centre; the centre is where the next roof gets sited; roofs
nobody sleeps under fall down. A season later the village is half a mile from
where it was and nobody proposed it.

Faith pulls the other way, and that is the tension you asked for: the cairn does
not move, the devout keep walking back to it, and their bodies are in that
average too. A pious village drags its heels. A faithless one is gone.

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

## One encounter function

There is no code path for having an argument. There is no code path for gossip, for joining in
with a rite, for taking offence at a broken rule, or for a village turning on somebody. There used
to be five, each reached by its own eligibility check — which meant the interesting question,
*which of those is this?*, had been answered before any of the actual numbers were looked at.

Now two Vesk standing near each other produce a **field**: what they share, what they cannot both
be right about, how sure each is, how novel it is to the other, who is watching, whose side the
watchers are on, how much ill feeling is already in the air, how badly the village is doing. One
branch-free function turns that into a **result**: how much of the idea passed over, how much
conviction gave way, how much each dug in, how much offence was taken, how much warmth, how much
the other was drawn to join in, how much of the crowd's weight came down on one of them. It is
evaluated in both directions, which is how the winner of an argument stopped needing to be chosen
— whoever conceded more lost it.

Everything the five old paths did is a region of that output space:

| | inputs | comes out as |
|---|---|---|
| gossip | nothing to disagree about, they have not heard it | an idea passes |
| agreement | nothing to disagree about, they already hold it | both get surer |
| an argument | flat contradiction, both certain | both concede a little, both take offence |
| **a conversion** | flat contradiction, certainty lopsided | ground given **and** the idea taken — a thing the old separate `argue` could not produce at all |
| a rule broken | the contradiction is what they were seen doing | offence, no idea passes |
| a rite joined | nothing to disagree about, high standing | others fall in |
| a killing | ill will everywhere, hard times, a crowd | crowd weight, summed, in the far tail |

Naming what happened is a separate module that runs *afterwards*, purely so the chronicle has a
sentence — the same discipline the story sifter keeps, and for the same reason. Two encounters
either side of the line between "an argument" and "somebody faced down" were produced by the same
arithmetic and differ only in degree.

**On violence.** It used to be gated behind three simultaneous conditions. Those are now
continuous terms — hardship, crowd size, how much a village this size can spare a person, and a
decaying memory of the last killing — and rarity is a property of the shape of the curve rather
than of a rule: a crowd's contributions are summed into a `pressure` that decays every tick, and
the response to it is a ninth power. An ordinary quarrel, an unpopular person, even a genuinely
hated one in good times, comes to nothing. This is the one place where a deliberate hard boundary
was traded for a curve, so the test suite watches the killing rate empirically instead.

## Story sifting

Underneath the chronicle is a structured log, and ten declarative patterns run over it looking for
episodes with a shape: *martyr*, *vindication*, *false prophet*, *heresy*, *apostasy*, *the long
silence*, *ground closed*, *the decoy answered*, *apotheosis*, *feud*. Matches are scored on
people, time span, whether your hand was in it, and how recently that shape was used; the best per
pass becomes an entry in the **Saga**, told once and never repeated.

The Saga is then assembled into a history rather than a stack. Each episode is given a **cultural
weight** measured against the village *as it stands now* — is the rule still kept, is the faith
still alive, does the ground still get walked around, is the name still said — so an episode can
become more important years after it happened, and the order changes as the village changes its
mind about what mattered. Episodes sharing a lead, an idea, a place or a faith are told as one
**thread**, joined by connective tissue drawn from what they actually share (a merely shared
bystander is deliberately not a connection). The whole is cut into **eras** at the moments the
culture turned — a faith founded, a congregation split, somebody killed, a name outliving its
owner — each opened with a sentence about what the village was then. All of it works with no API
key; where Claude has written a passage it is used in place of the procedural one.

Unedited, with no API key:

> **Beel snapped a stick in two in front of everyone, which was forbidden. A day later Beel was
> dead. Nobody has broken that rule since.**

> **For 6 seasons they held that kneeling on bare ground before Zeivrik brings rain. Sobae does
> not any more. Nothing happened; that was the problem.**

## Playing

- Pick a power, click the map. Keys `1`–`9`, `Esc` to cancel, `Space` to pause. Speeds run from ½×
  so you can actually follow one Vesk through a day.
- **Favour** regenerates per tick, so fast-forwarding does not hand out free miracles.
- **Now** is the live feed: who is walking where, who cannot keep something to themselves, who the
  village has started standing too close to, and who has done their part and is watching the sky.
  Every line points somewhere on the map; click it and the camera goes there.
- Click anyone to read them: needs including brack and vigour, temperament, habits, influence,
  veneration, and every rule they hold with its confidence, hit/miss tally and reinforcement
  history — **and the actual scores they used to pick what they are doing**, plus the input vector
  of their last encounter and where it landed. Nothing about the reasoning is hidden.
- For every rule, **how they came by it** — lived it, watched it happen to somebody, were told,
  were taught it at home, or were rounded on for breaking it — and **the occasions that convinced
  them**, dated and placed in the day ("the second time that day"). If it has failed and been made
  stricter, it says so and shows what it is now.
- **Today**: what they have done so far and how many times — *hunt ×2* is the line to watch —
  and what they did first. Below their beliefs, **half-noticed**: the suspicions that have not
  become anything yet, with what has counted for and against each, so you can watch a superstition
  form before anybody says it out loud.
- The **chronicle** folds repetition: a rumour going round is one line with a count, not thirty.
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

81 checks, each asserting a mechanism is load-bearing rather than decorative. Among them: that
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
  time.ts        the day is the unit; every rate is written per-day, not per-tick
  species.ts     what the Vesk are, and the rates their bodies run at
  activities.ts  every act, its glyph, and novelty()
  terms.ts       the expression tree beliefs are about; matching and composition
  context.ts     regions, time of day, and what is true about a moment
  beliefs.ts     ★ the hunch ledger: multi-reading attribution, novelty weighting,
                 accumulation, dread and the rites it invents, the three rule kinds
  economy.ts     wood, houses, fields, fires, seeps
  religion.ts    gods, syncretism, congregations, prophets, rites, schism,
                 veneration, euhemerisation, entrenchment
  structures.ts  the four kinds of place belief builds
  conflict.ts    contradiction and grudges, as predicates
  interaction.ts ★ the one encounter function: the continuous field, the result,
                 and everything the five old dispatch paths used to do
  actions.ts     ★ every action as a value - score, target, per-tick effect - in
                 one table that is a mapped type over ActionKind
  effects.ts     what changed, as data; one reducer applies it
  reading.ts     naming an encounter after the fact, for the chronicle only
  pulse.ts       the significant present: what is going on right now
  story.ts       structured log, ten patterns, scoring, the saga
  saga.ts        cultural weight, threads, eras, and the prose that joins them
  game.ts        commandments, godhood, and the Observe/Covenant modes
  sigil.ts       deterministic procedural marks for gods and ideas
  weather.ts     drifting cells; rain and cloud that are somewhere
  agent.ts       the turn: upkeep, choose, move, do — and perform(), the one funnel
  sim.ts         tick loop, the encounter pass, events, god powers, hardship and crisis
  llm.ts         the Claude layer, queued and budgeted
src/ui/
  gl/Renderer.ts hand-rolled WebGL2: one instanced draw for the ground, one
                 triangle batch for everything with a shape. No dependency.
  gl/GlWorld.ts  the world painted into that batch - ground, buildings, figures
  Figure.ts      the pose table the figures are still computed from, per frame
  WorldCanvas.tsx  camera, input, and the 2D overlay that carries only words
  NowPanel.tsx   the live feed, and the whole village's current business
  SagaPanel.tsx  the history: eras, threads, weight
```

TypeScript, React, and a canvas. No engine, no state library, no dependencies beyond React — the
noise, the RNG, the names, the story patterns, the sigils and every pixel of the rendering are in
the repo.

## Changing it

Before editing, read [`map/CLAUDE.md`](map/CLAUDE.md) — a walkable map of what the nouns are, how
they move, and what else moves if you touch one. Start at
[`map/effects/CONTEXT.md`](map/effects/CONTEXT.md), which names the two or three cards worth
opening for the change in front of you, and states three coupling facts that are invisible from
the code itself.
