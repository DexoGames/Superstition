/**
 * Checks that the cognitive mechanisms are load-bearing rather than decorative.
 *
 *   npm test
 */
import { Simulation } from '../src/sim/sim';
import {
  confirmBelief,
  perceiveEvent,
  resolveExpectations,
  disconfirmBelief,
  makeBelief,
  recordAction,
  type BeliefContext,
} from '../src/sim/beliefs';
import { makeAgent, perform } from '../src/sim/agent';
import { decoyStruck, siteRadius } from '../src/sim/structures';
import { contradicts, quarrels } from '../src/sim/conflict';
import { fieldOf, meet, reckoning, resolve } from '../src/sim/interaction';
import { sigilFor } from '../src/sim/sigil';
import { activitiesIn, compose, facetsIn, peopleIn, satisfiedBy } from '../src/sim/terms';
import { progressOf } from '../src/sim/game';
import { Rng, resetIds } from '../src/sim/rng';
import { days } from '../src/sim/time';
import type { Agent, Belief } from '../src/sim/types';

let failures = 0;

function check(name: string, ok: boolean, detail = ''): void {
  const status = ok ? 'PASS' : 'FAIL';
  if (!ok) failures += 1;
  console.log(`  ${status}  ${name}${detail ? `  ${detail}` : ''}`);
}

function run(seed: number, ticks: number): Simulation {
  const sim = new Simulation(seed);
  for (let i = 0; i < ticks; i++) sim.step();
  return sim;
}

/**
 * A Vesk and a belief context with no world behind them, for the parts of the
 * belief engine that can be checked in isolation.
 *
 * Both are built from the real constructors rather than from object literals.
 * Five hand-written stubs used to sit in this file, and every one of them
 * silently omitted whichever field had been added to `Agent` or to
 * `BeliefContext` last - the `as unknown as Agent` cast they needed is exactly
 * the cast that stops the compiler from saying so. `experience.harm` arriving
 * turned all five into a crash at the end of an otherwise green run.
 */
const STUB_RNG = new Rng(9001);
const STUB_SIM = new Simulation(1);

function loneAgent(over: Partial<Agent> = {}): Agent {
  const agent = makeAgent(STUB_RNG, STUB_SIM.world, { x: 0, y: 0 });
  agent.id = 'x';
  agent.traits = {
    piety: 0.5, skepticism: 0.5, charisma: 0.5, anxiety: 0.5, imagination: 0.5, conformity: 0.5,
  };
  agent.devotion = 0.5;
  agent.mood = 0;
  agent.beliefs = [];
  agent.log = [];
  agent.hunches = [];
  return Object.assign(agent, over);
}

function loneContext(rng: Rng, over: Partial<BeliefContext> = {}): BeliefContext {
  return {
    tick: 0,
    rng,
    params: STUB_SIM.params,
    agents: [],
    deityNameOf: () => null,
    ensureDeity: () => null,
    note: () => {},
    entrenchmentOf: () => 0,
    regionName: (r: number) => `region ${r}`,
    regionOf: () => 0,
    personName: () => null,
    onFormed: () => {},
    ...over,
  };
}

// ---------------------------------------------------------------------------
console.log('\nDeterminism');
{
  const a = run(12345, days(10));
  resetIds();
  const b = run(12345, days(10));
  const censusA = a.beliefCensus();
  const censusB = b.beliefCensus();
  check(
    'same seed replays identically',
    censusA.length === censusB.length &&
      a.living.length === b.living.length &&
      censusA.every((c, i) => c.text === censusB[i].text),
    `${censusA.length} ideas, ${a.living.length} alive`,
  );
}

// ---------------------------------------------------------------------------
console.log('\nAdventitious reinforcement (Skinner)');
{
  // Do a distinctive thing, then have something dramatic happen. One coincidence
  // rarely convinces anyone; a handful in a row usually does. The belief that
  // forms should name the thing that was done.
  //
  // Two versions: one where the act is the only thing recently on their mind,
  // and one in the middle of ordinary life, where their own fidgeting and other
  // people's contagious rites are all competing to be the explanation.
  const trial = (isolate: boolean) => {
    let named = 0;
    let formed = 0;

    for (let n = 0; n < 60; n++) {
      const sim = new Simulation(900 + n);
      for (let i = 0; i < days(0.3); i++) sim.step();
      const agent = sim.living[0];
      agent.beliefs = [];
      agent.log = [];
      agent.traits.skepticism = 0.1;
      agent.traits.imagination = 0.9;

      if (isolate) {
        // Truly alone: no bystander can be credited instead of the act, since
        // people compete with acts to be the explanation.
        const away = sim.world.randomLand(sim.rng);
        for (let tries = 0; tries < 200; tries++) {
          const p = sim.world.randomLand(sim.rng);
          const nearest = Math.min(
            ...sim.living.filter((a) => a.id !== agent.id).map((a) => Math.hypot(a.pos.x - p.x, a.pos.y - p.y)),
          );
          if (nearest > 14) {
            agent.pos = p;
            break;
          }
          agent.pos = away;
        }
      }

      for (let pairing = 0; pairing < 5; pairing++) {
        if (isolate) agent.log = [];
        const before = new Set(agent.beliefs.map((b) => b.id));
        recordAction(sim.beliefContext(), agent, 'spin', [], sim.regionAt(agent.pos), [], false);
        // Struck nearby rather than on top of them, so the trial is about belief
        // rather than about surviving five lightning bolts.
        sim.emit('lightning', { x: agent.pos.x + 4, y: agent.pos.y }, 3, 1, true);

        // Only count a belief this strike actually produced - the village keeps
        // having weather of its own, and those beliefs are not what is on trial.
        const born = agent.beliefs.find((b) => !before.has(b.id));
        if (born) {
          formed += 1;
          if (activitiesIn(born.subject).includes('spin')) named += 1;
          break;
        }
        for (let i = 0; i < days(0.02); i++) sim.step();
      }
    }
    return { named, formed };
  };

  const clean = trial(true);
  const noisy = trial(false);
  const CHANCE = 1 / 20; // twenty practices to choose between

  check('repeated coincidence produces a belief', noisy.formed > 25, `${noisy.formed}/60 trials`);
  // With one memory to work from there are still several readings of it - the
  // act, the act at that hour, the hour itself, the place - so naming the act
  // specifically is one right answer among a handful, not the only one.
  check(
    'with one memory to go on, the act itself is the commonest reading',
    clean.formed > 0 && clean.named / clean.formed > 0.4,
    `${clean.named}/${clean.formed}`,
  );
  check(
    'amid competing acts, it still names it far above chance',
    noisy.formed > 0 && noisy.named / noisy.formed > 0.25,
    `${noisy.named}/${noisy.formed} = ${((noisy.named / noisy.formed) * 100).toFixed(0)}% vs ${(CHANCE * 100).toFixed(0)}% by chance`,
  );
}

// ---------------------------------------------------------------------------
console.log('\nTaboo formation');
{
  const sim = run(4242, days(40));
  const taboos = sim.beliefCensus().filter((c) => c.example.mode === 'avoid');
  check('bad outcomes become prohibitions, not rites', taboos.length > 0, `${taboos.length} taboos`);
  const rites = sim.beliefCensus().filter((c) => c.example.mode === 'do');
  check('good outcomes still become rites', rites.length > 0, `${rites.length} rites`);
}

// ---------------------------------------------------------------------------
console.log('\nPartial reinforcement extinction effect');
{
  const rng = new Rng(7);
  const ctx = loneContext(rng);

  const subject = (): Agent => loneAgent();

  const belief = (): Belief =>
    makeBelief(ctx, subject(), { t: 'act' as const, activity: 'spin' }, 'rain', null, 0.6, 0.45);

  const continuous = belief();
  const partial = belief();
  const holderA = subject();
  const holderB = subject();

  // Acquisition: one prayer always answered, one answered about half the time.
  for (let i = 0; i < 40; i++) {
    confirmBelief(ctx, holderA, continuous, 0.8);
    if (i % 2 === 0) confirmBelief(ctx, holderB, partial, 0.8);
    else disconfirmBelief(ctx, holderB, partial);
  }

  // Level the playing field, then go silent on both.
  continuous.confidence = 0.8;
  partial.confidence = 0.8;
  for (let i = 0; i < 50; i++) {
    disconfirmBelief(ctx, holderA, continuous);
    disconfirmBelief(ctx, holderB, partial);
  }

  check(
    'intermittent reward resists extinction better than constant reward',
    partial.confidence > continuous.confidence * 1.2,
    `partial ${partial.confidence.toFixed(3)} vs continuous ${continuous.confidence.toFixed(3)}`,
  );
}

// ---------------------------------------------------------------------------
console.log('\nExtinction (the sim is not rigged toward belief)');
{
  const rng = new Rng(11);
  const ctx = loneContext(rng);
  const holder = loneAgent();

  const b = makeBelief(ctx, holder, { t: 'act' as const, activity: 'spin' }, 'rain', null, 0.9, 0.45);
  const start = b.confidence;
  for (let i = 0; i < 120; i++) disconfirmBelief(ctx, holder, b);
  check(
    'an unanswered belief decays',
    b.confidence < start * 0.5,
    `${start.toFixed(3)} -> ${b.confidence.toFixed(3)}`,
  );

  const zealot = { ...holder, traits: { ...holder.traits, piety: 0.95, skepticism: 0.02 } } as Agent;
  const z = makeBelief(ctx, zealot, { t: 'act' as const, activity: 'spin' }, 'rain', null, 0.9, 0.45);
  for (let i = 0; i < 120; i++) disconfirmBelief(ctx, zealot, z);
  check(
    'but a devout holder keeps it far longer',
    z.confidence > b.confidence * 1.5,
    `devout ${z.confidence.toFixed(3)} vs ordinary ${b.confidence.toFixed(3)}`,
  );
}

// ---------------------------------------------------------------------------
console.log('\nDoing it together');
{
  const rng = new Rng(21);
  const ctx = loneContext(rng);
  const holder = loneAgent();

  const alone = makeBelief(ctx, holder, { t: 'act' as const, activity: 'chant' }, 'rain', null, 0.6, 0.45);
  const watched = makeBelief(ctx, holder, { t: 'act' as const, activity: 'chant' }, 'rain', null, 0.6, 0.45);
  watched.confidence = alone.confidence;
  for (let i = 0; i < 5; i++) {
    confirmBelief(ctx, holder, alone, 0.7, 0);
    confirmBelief(ctx, holder, watched, 0.7, 5);
  }
  check(
    'a rite answered in company convinces harder than one answered alone',
    watched.confidence > alone.confidence * 1.05,
    `${watched.confidence.toFixed(3)} with five others vs ${alone.confidence.toFixed(3)} alone`,
  );

  // Contagion: a charismatic person starting a social practice pulls people in.
  let pulled = 0;
  let attempts = 0;
  for (let seed = 0; seed < 12; seed++) {
    const sim = new Simulation(500 + seed);
    for (let i = 0; i < days(1); i++) sim.step();
    const leader = sim.living[0];
    leader.traits.charisma = 1;
    const neighbours = sim.living.filter((a) => a.id !== leader.id).slice(0, 5);
    for (const n of neighbours) {
      n.pos = { x: leader.pos.x + 0.6, y: leader.pos.y + 0.6 };
      n.traits.conformity = 1;
      n.log = [];
    }
    attempts += 1;
    perform(sim, leader, 'chant', false);
    if (neighbours.some((n) => n.log.some((r) => r.activity === 'chant'))) pulled += 1;
  }
  check(
    'a social practice spreads to the people standing nearby',
    pulled / attempts > 0.8,
    `${pulled}/${attempts} gatherings`,
  );
}

console.log('\nRunning to tell people');
{
  let delivered = 0;
  let converted = 0;
  const runs = 14;

  for (let seed = 0; seed < runs; seed++) {
    const sim = new Simulation(700 + seed);
    for (let i = 0; i < days(22); i++) sim.step();
    const carrier = sim.living.find((a) => a.beliefs.length > 0);
    if (!carrier) continue;
    const belief = carrier.beliefs[0];
    const holdersBefore = sim.living.filter((a) =>
      a.beliefs.some((b) => b.lineage === belief.lineage),
    ).length;

    sim.carryNews(carrier, belief);
    for (let i = 0; i < days(4) && carrier.alive; i++) sim.step();

    if (!carrier.news || carrier.news.told.length > 0) delivered += 1;
    const holdersAfter = sim.living.filter((a) =>
      a.beliefs.some((b) => b.lineage === belief.lineage),
    ).length;
    if (holdersAfter > holdersBefore) converted += 1;
  }

  check('someone carrying news actually reaches people', delivered / runs > 0.8, `${delivered}/${runs}`);
  check('and the idea lands at least sometimes', converted > 0, `${converted}/${runs} spread it`);
}

console.log('\nSacred geography');
{
  // Beliefs should put things on the ground. Run several worlds and see what
  // gets built, and whether closed ground is actually treated as closed.
  let withPlaces = 0;
  let kinds = new Set<string>();
  let insideForbidden = 0;
  let sampled = 0;

  for (let seed = 1; seed <= 8; seed++) {
    const sim = new Simulation(seed);
    for (let t = 0; t < days(70); t++) sim.step();
    const derived = sim.structures.filter((st) => st.kind !== 'cairn');
    if (derived.length) withPlaces += 1;
    for (const st of sim.structures) kinds.add(st.kind);

    // Nobody comfortable should be standing on ground they think is closed.
    for (const st of sim.structures) {
      if (st.kind !== 'forbidden') continue;
      for (const a of sim.living) {
        if (a.needs.water < 0.25 || a.needs.food < 0.25 || a.health < 0.5) continue;
        sampled += 1;
        if (Math.hypot(a.pos.x - st.pos.x, a.pos.y - st.pos.y) < siteRadius(st)) insideForbidden += 1;
      }
    }
  }

  check('prohibitions put something on the ground', withPlaces >= 4, `${withPlaces}/8 worlds`);
  check('rites raise cairns', kinds.has('cairn'));
  check(
    'ground people think is closed is walked around',
    sampled === 0 || insideForbidden / sampled < 0.05,
    sampled ? `${insideForbidden}/${sampled} comfortable people were inside` : 'no closed ground in these worlds',
  );
}

console.log('\nThe decoy');
{
  // The payoff: a figure built to attract disaster, and then disaster lands on
  // it. Everyone who believed in it should believe in it a great deal more.
  const sim = new Simulation(3);
  // Long enough that somebody has actually come to believe something. A
  // conviction is accumulated now rather than drawn, so a village needs a few
  // weeks of weather before there is anything to plant a figure for.
  for (let t = 0; t < days(45); t++) sim.step();

  const believers = sim.living.filter((a) => a.beliefs.length).slice(0, 6);
  const lineage = believers[0]?.beliefs[0]?.lineage;
  if (lineage) {
    // Plant a decoy for a feared outcome that these people already believe in.
    const belief = believers[0].beliefs[0];
    belief.mode = 'avoid';
    belief.outcome = 'lightning';
    belief.subject = { t: 'act', activity: 'chop' };
    for (const b of believers.slice(1)) {
      b.beliefs.push({ ...belief, id: `plant-${b.id}`, confidence: 0.5 });
    }
    const spot = { x: sim.world.width * 0.5, y: sim.world.height * 0.5 };
    sim.structures.push({
      id: 'decoy-test',
      kind: 'decoy',
      pos: spot,
      size: 1,
      religionId: null,
      lineage,
      outcome: 'lightning',
      builtTick: sim.tick,
      lastTended: sim.tick,
      name: 'the figure',
      stock: 0,
      origin: null,
    });

    const before = believers.map((a) =>
      a.beliefs.filter((b) => b.lineage === lineage).reduce((m, b) => Math.max(m, b.confidence), 0),
    );
    decoyStruck(sim, 'lightning', spot);
    const after = believers.map((a) =>
      a.beliefs.filter((b) => b.lineage === lineage).reduce((m, b) => Math.max(m, b.confidence), 0),
    );

    const rose = after.filter((v, i) => v > before[i] + 0.05).length;
    check(
      'disaster landing on the decoy convinces everyone who built it',
      rose >= believers.length - 1,
      `${rose}/${believers.length} grew more certain`,
    );
  } else {
    check('decoy scenario could be set up', false, 'no belief to plant');
  }
}

console.log('\nStory sifting');
{
  const sims = [1, 2, 3].map((seed) => {
    const sim = new Simulation(seed);
    for (let t = 0; t < days(100); t++) sim.step();
    return sim;
  });

  const arcs = sims.flatMap((sim) => sim.saga);
  check('episodes are found in the log', arcs.length > 10, `${arcs.length} across 3 worlds`);

  const patterns = new Set(arcs.map((a) => a.pattern));
  check(
    'more than one kind of story gets told',
    patterns.size >= 3,
    [...patterns].join(', '),
  );

  // No pattern should be allowed to swamp the history.
  const counts = new Map<string, number>();
  for (const a of arcs) counts.set(a.pattern, (counts.get(a.pattern) ?? 0) + 1);
  const biggest = Math.max(...counts.values());
  check(
    'no single shape swamps the saga',
    biggest / arcs.length < 0.75,
    `commonest shape is ${((biggest / arcs.length) * 100).toFixed(0)}% of episodes`,
  );

  // An episode is told once, ever.
  for (const sim of sims) {
    const keys = sim.saga.map((a) => a.key);
    check(
      `seed ${sim.seed}: no episode is told twice`,
      new Set(keys).size === keys.length,
      `${keys.length} episodes`,
    );
  }

  // Every summary should be a readable sentence, not a truncated fragment.
  const ragged = arcs.filter((a) => !/[.!?]$/.test(a.summary.trim()) || a.title.length > 60);
  check('summaries and titles are well formed', ragged.length === 0, `${ragged.length} ragged`);
}

console.log('\nA rule, broken, and answered');
{
  // The martyr pattern is the one the player can deliberately create: someone
  // breaks a taboo in front of everyone, and the god they suspect kills them.
  const sim = new Simulation(11);
  for (let t = 0; t < days(15); t++) sim.step();
  const victim = sim.living[0];

  sim.recordStory('transgression', {
    actor: victim.id,
    actorName: victim.name,
    detail: 'snapped a stick in two',
  });
  for (let t = 0; t < days(0.5); t++) sim.step();
  // One bolt injures; two kill. The point is the sequence, not the survival odds.
  sim.emit('lightning', victim.pos, 2, 1, true);
  sim.emit('lightning', victim.pos, 2, 1, true);
  for (let t = 0; t < days(2); t++) sim.step();

  const martyr = sim.saga.find((a) => a.pattern === 'martyr');
  check('the transgressor was actually struck down', !victim.alive);
  check(
    'breaking a taboo and then dying becomes a story',
    Boolean(martyr),
    martyr ? `"${martyr.summary}"` : 'no martyr arc was sifted out',
  );
}

console.log('\nLiving signs');
{
  // Somebody charismatic standing in the middle of something inexplicable should
  // sometimes be credited with it, by the same machinery that credits an act.
  let credited = 0;
  const runs = 40;

  for (let seed = 0; seed < runs; seed++) {
    const sim = new Simulation(1200 + seed);
    for (let t = 0; t < days(2); t++) sim.step();
    const star = sim.living[0];
    const witness = sim.living[1];
    if (!star || !witness) continue;

    star.traits.charisma = 1;
    star.pos = { ...witness.pos };
    witness.traits.imagination = 0.95;
    witness.traits.skepticism = 0.05;
    witness.beliefs = [];
    witness.log = [];

    for (let n = 0; n < 6 && !witness.beliefs.length; n++) {
      sim.emit('rainbow', star.pos, 4, 1, true);
      for (let t = 0; t < 3; t++) star.pos = { ...witness.pos };
    }
    if (witness.beliefs.some((b) => peopleIn(b.subject).includes(star.id))) credited += 1;
  }

  check(
    'a person standing in it can become the explanation',
    credited > 3,
    `${credited}/${runs} witnesses credited the person rather than an act`,
  );

  // And a venerated person who dies leaves their name behind as a god.
  const sim = new Simulation(5);
  for (let t = 0; t < days(7.5); t++) sim.step();
  const saint = sim.living[0];
  for (const other of sim.living.slice(1, 8)) {
    other.beliefs.push({
      ...makeBelief(
        { tick: sim.tick, rng: sim.rng, params: sim.params, agents: sim.agents,
          deityNameOf: () => null, ensureDeity: () => null, note: () => {}, entrenchmentOf: () => 0, regionName: (r: number) => `region ${r}`, regionOf: () => 0, personName: () => null, onFormed: () => {} },
        other,
        { t: 'all', terms: [{ t: 'act', activity: 'kneel' }, { t: 'person', agentId: saint.id }] } as const,
        'rainbow',
        null,
        0.9,
        0.8,
      ),
      confidence: 0.8,
    });
  }
  for (let t = 0; t < days(0.5); t++) sim.step();
  const venerationReached = saint.veneration;
  // Health regenerates, so setting it to zero is not enough to kill anybody.
  sim.emit('lightning', saint.pos, 2, 1, true);
  sim.emit('lightning', saint.pos, 2, 1, true);
  for (let t = 0; t < 5; t++) sim.step();

  const god = [...sim.deities.values()].find((d) => d.mortalId === saint.id);
  check(
    'a venerated person becomes a god when they die',
    Boolean(god),
    god ? `${god.name}, ${god.epithets[0]}` : `veneration only reached ${venerationReached.toFixed(2)}`,
  );
  if (god) {
    const stillHeld = sim.living.filter((a) => a.beliefs.some((b) => b.deityId === god.id)).length;
    check('and the name goes on being said', stillHeld > 0, `${stillHeld} still invoke it`);
  }
}

console.log('\nSettled faiths, and crises');
{
  // An entrenched creed explains its own failures better than a new one does.
  const make = (settled: number) => {
    const rng = new Rng(33);
    const ctx = loneContext(rng, { entrenchmentOf: () => settled });
    const holder = loneAgent({ religionId: 'r' });
    const belief = makeBelief(ctx, holder, { t: 'act' as const, activity: 'chant' }, 'rain', null, 0.9, 0.45);
    belief.confidence = 0.8;
    for (let i = 0; i < 40; i++) disconfirmBelief(ctx, holder, belief);
    return belief.confidence;
  };

  const young = make(0);
  const old = make(0.9);
  check(
    'an old creed survives disappointment that a new one does not',
    old > young * 1.3,
    `settled ${old.toFixed(3)} vs new ${young.toFixed(3)} after forty silences`,
  );

  /**
   * Entrenchment should actually accumulate in a running world, and what it
   * tracks is age. Measured across several villages rather than one, because
   * which sect happens to be the oldest in any single run is luck - and a test
   * that depends on that luck fails for reasons that have nothing to do with
   * whether faiths settle.
   */
  const settled: { age: number; entrenchment: number }[] = [];
  let sim = new Simulation(1);
  for (const seed of [1, 2, 3, 5]) {
    const run = new Simulation(seed);
    for (let t = 0; t < days(120); t++) run.step();
    if (run.religions.size && !sim.religions.size) sim = run;
    for (const religion of run.religions.values()) {
      settled.push({
        age: (run.tick - religion.foundedTick) / days(1),
        entrenchment: religion.entrenchment,
      });
    }
  }
  const veteranFaiths = settled.filter((r) => r.age > 50);
  const youngFaiths = settled.filter((r) => r.age < 15);
  check(
    'faiths settle as they age',
    veteranFaiths.length > 0 && veteranFaiths.every((r) => r.entrenchment > 0.35),
    veteranFaiths.length
      ? `${veteranFaiths.length} faiths past fifty days, the loosest at ${Math.min(...veteranFaiths.map((r) => r.entrenchment)).toFixed(2)}`
      : 'no faith lasted fifty days',
  );
  check(
    'and a new one is not settled at all',
    youngFaiths.every((r) => r.entrenchment < 0.4),
    `${youngFaiths.length} faiths under a fortnight old`,
  );

  const oldest = [...sim.religions.values()].sort((a, b) => a.foundedTick - b.foundedTick)[0];

  // And hard times should shake them loose. This is the player's lever.
  if (oldest) {
    const before = oldest.entrenchment;
    // Enough to shake them, not enough to wipe them out - the interesting
    // outcome is a faith that survives and comes loose.
    for (let round = 0; round < 26; round++) {
      const where = sim.living[0]?.pos ?? { x: 24, y: 15 };
      sim.emit('blight', where, 12, 1, true);
      sim.emit('drought', where, 14, 1, true);
      for (let t = 0; t < days(0.6); t++) sim.step();
    }
    check('sustained hardship brings on a crisis', sim.inCrisis || sim.hardship > sim.hardshipBaseline, `hardship ${sim.hardship.toFixed(2)} against baseline ${sim.hardshipBaseline.toFixed(2)}`);
    const stillThere = sim.religions.get(oldest.id);
    check(
      'and a crisis loosens what was settled',
      !stillThere || stillThere.entrenchment < before,
      stillThere ? `${before.toFixed(2)} -> ${stillThere.entrenchment.toFixed(2)}` : 'the faith did not survive it',
    );
  }
}

console.log('\nContext, and who gets blamed');
{
  // Strike people only ever at night, and the village should come to suspect the
  // night - not just whatever they were doing when it happened.
  let namedNight = 0;
  let formed = 0;

  for (let seed = 0; seed < 40; seed++) {
    const sim = new Simulation(2200 + seed);
    for (let t = 0; t < days(2); t++) sim.step();
    const agent = sim.living[0];
    if (!agent) continue;
    agent.traits.imagination = 0.9;
    agent.traits.skepticism = 0.05;
    agent.beliefs = [];

    for (let n = 0; n < 8 && !agent.beliefs.length; n++) {
      // Fast-forward to the small hours, then strike.
      while (!sim.night) sim.step();
      sim.emit('lightning', { x: agent.pos.x + 4, y: agent.pos.y }, 3, 1, true);
      for (let t = 0; t < days(0.15); t++) sim.step();
    }

    const born = agent.beliefs[0];
    if (!born) continue;
    formed += 1;
    if (facetsIn(born.subject).includes('at_night')) namedNight += 1;
  }

  check(
    'a circumstance can be blamed rather than an act',
    formed > 0 && namedNight > 0,
    `${namedNight}/${formed} blamed the night itself`,
  );

  /**
   * Novelty is exculpatory, and under an accumulating model the honest way to
   * measure that is *how much suspicion attaches* to the work after identical
   * exposure - not how many coincidences it takes, which quantises a continuous
   * difference into a whole number and hides it entirely.
   */
  const suspicionOnWork = (veteran: boolean) => {
    let total = 0;
    let n = 0;
    for (let seed = 0; seed < 50; seed++) {
      const sim = new Simulation(2400 + seed);
      for (let t = 0; t < days(1.5); t++) sim.step();
      const agent = sim.living[0];
      if (!agent) continue;
      agent.beliefs = [];
      agent.hunches = [];
      agent.log = [];
      agent.traits.imagination = 0.9;
      agent.traits.skepticism = 0.5;
      // A whole working life of it, or none at all.
      agent.experience.activities.chop = veteran ? 900 : 0;

      for (let pairing = 0; pairing < 2; pairing++) {
        agent.log = [];
        recordAction(sim.beliefContext(), agent, 'chop', ['at_night', 'in_woods'], 4, [], true);
        sim.emit('lightning', { x: agent.pos.x + 4, y: agent.pos.y }, 3, 1, true);
      }

      total += agent.hunches
        .filter((h) => h.outcome === 'lightning' && activitiesIn(h.subject).includes('chop'))
        .reduce((most, h) => Math.max(most, h.weight), 0);
      n += 1;
    }
    return n ? total / n : 0;
  };

  const noviceSuspects = suspicionOnWork(false);
  const veteranSuspects = suspicionOnWork(true);
  check(
    'a lifetime of doing something makes it a less plausible cause',
    noviceSuspects > 0 && veteranSuspects < noviceSuspects * 0.8,
    `after the same two coincidences the novice suspects the work at ${noviceSuspects.toFixed(2)}, the veteran at ${veteranSuspects.toFixed(2)}`,
  );

  // And a conviction has to be earned. One striking coincidence is a fright, not
  // a doctrine - which is the whole difference between a ledger and a lottery.
  let fromOne = 0;
  let trials = 0;
  for (let seed = 0; seed < 40; seed++) {
    const sim = new Simulation(3300 + seed);
    for (let t = 0; t < days(1.5); t++) sim.step();
    const agent = sim.living[0];
    if (!agent) continue;
    trials += 1;
    agent.beliefs = [];
    agent.hunches = [];
    agent.log = [];
    agent.traits.skepticism = 0.02;
    agent.traits.imagination = 0.98;
    recordAction(sim.beliefContext(), agent, 'spin', ['at_night'], 4, [], true);
    sim.emit('lightning', { x: agent.pos.x + 3, y: agent.pos.y }, 3, 1, true);
    if (agent.beliefs.length) fromOne += 1;
  }
  check(
    'and one coincidence, however dramatic, is not enough on its own',
    trials > 0 && fromOne === 0,
    `${fromOne}/${trials} formed a conviction from a single pairing`,
  );
}
console.log('\nThe village');
{
  let fed = 0;
  let built = 0;
  let harvested = 0;
  const seeds = 8;

  for (let seed = 1; seed <= seeds; seed++) {
    const sim = new Simulation(seed);
    for (let t = 0; t < days(70); t++) sim.step();
    if (sim.living.length >= 8) fed += 1;
    if (sim.structures.filter((s) => s.kind === 'house').length > 1) built += 1;
    if (sim.harvests > 3) harvested += 1;
  }

  check('villages survive on what they farm', fed >= seeds - 1, `${fed}/${seeds} still standing`);
  check('houses actually get built', built >= seeds - 1, `${built}/${seeds}`);
  check('fields actually get harvested', harvested >= seeds - 1, `${harvested}/${seeds} villages brought a crop in`);
}

console.log('\nFalling out');
{
  // Contradiction has to be detectable before it can be dramatic.
  const sim = new Simulation(9);
  for (let t = 0; t < days(15); t++) sim.step();
  const a = sim.living[0];
  const b = sim.living[1];

  const ante = { t: 'act', activity: 'chant' } as const;
  const ctx = sim.beliefContext();
  const mine = makeBelief(ctx, a, ante, 'rain', null, 0.9, 0.5);
  const theirs = makeBelief(ctx, b, ante, 'rain', null, 0.9, 0.5);
  theirs.mode = 'avoid';
  mine.confidence = 0.8;
  theirs.confidence = 0.8;
  a.beliefs.push(mine);
  b.beliefs.push(theirs);

  check('incompatible beliefs are recognised as such', contradicts(mine, theirs));
  // They may have picked up other disagreements over three thousand ticks; what
  // matters is that the planted one is among the quarrels found.
  const found = quarrels(a, b);
  check(
    'and the pair is found when they meet',
    found.some(([x, y]) => x.id === mine.id && y.id === theirs.id),
    `${found.length} quarrel(s) between them`,
  );

  // The encounter is one function over a continuous field. Nothing chose to have
  // an argument; the contradiction is simply an input, and what comes out the
  // other side is what an argument is.
  b.pos = { ...a.pos };
  const before = { a: a.mood, b: b.mood };
  const ectx = sim.encounterCtx();
  const seen = fieldOf(ectx, a, b, []);
  check(
    'a live contradiction shows up in the field',
    seen.field.contradiction > 0.7,
    `contradiction ${seen.field.contradiction.toFixed(2)}`,
  );
  sim.resolveMeeting(a, b);
  check(
    'arguing costs both of them something',
    a.mood < before.a && b.mood < before.b,
    'both moods fell',
  );
  check(
    'and leaves ill feeling behind',
    Object.keys(a.grudges).length + Object.keys(b.grudges).length > 0,
  );

  // The same function, run over a field with no contradiction in it, does the
  // opposite thing. This is the whole claim of the redesign: argument and
  // persuasion are not two behaviours, they are two regions.
  const hostile = resolve({ ...seen.field, contradiction: 0.9, novelty: 0.2, conviction: 0.85 });
  const easy = resolve({ ...seen.field, contradiction: 0, novelty: 1, conviction: 0.85, grudge: 0 });
  check(
    'contradiction produces concession and ill-will',
    hostile.concession > easy.concession && hostile.enmity > easy.enmity,
    `concession ${hostile.concession.toFixed(3)} against ${easy.concession.toFixed(3)}`,
  );
  check(
    'and its absence produces transmission and warmth instead',
    easy.transmission > hostile.transmission && easy.affinity > hostile.affinity,
    `transmission ${easy.transmission.toFixed(3)} against ${hostile.transmission.toFixed(3)}`,
  );

  // A lopsided field converts rather than merely bruising: the loser of an
  // argument can now take on what beat them, which the old separate `argue`
  // path could not produce at all.
  const lopsided = resolve({
    ...seen.field,
    contradiction: 0.8,
    conviction: 0.95,
    charisma: 0.95,
    yielding: 0.95,
    novelty: 1,
    backing: 0.9,
    audience: 0.8,
  });
  check(
    'a one-sided argument can convert rather than only bruise',
    lopsided.concession > 0.1 && lopsided.transmission > 0.05,
    `concession ${lopsided.concession.toFixed(2)}, transmission ${lopsided.transmission.toFixed(2)}`,
  );
}

console.log('\nViolence, with no gate to hide behind');
{
  // The three-condition gate is gone: crisis, crowd size, village size and the
  // memory of the last killing are continuous terms now. Rarity therefore has to
  // be a property of the shape of the function, so these checks measure it.
  const sim = new Simulation(31);
  for (let t = 0; t < days(6); t++) sim.step();
  const base = fieldOf(sim.encounterCtx(), sim.living[0], sim.living[1], []).field;
  const hated = {
    grudge: 1, ambient: 1, duress: 1, expendable: 1, sated: 0,
    audience: 1, arousal: 1, contradiction: 1,
  };

  const worst = resolve({ ...base, ...hated });
  const settled = resolve({ ...base, ...hated, duress: 0 });
  const lonely = resolve({ ...base, ...hated, audience: 0 });
  const recent = resolve({ ...base, ...hated, sated: 1 });
  const liked = resolve({ ...base, ...hated, grudge: 0, ambient: 0 });
  const tiny = resolve({ ...base, ...hated, expendable: 0 });

  check(
    'good times take the danger out of hatred',
    settled.coercion < worst.coercion * 0.05,
    `${settled.coercion.toFixed(4)} against ${worst.coercion.toFixed(4)}`,
  );
  check('and so does having nobody else there', lonely.coercion < worst.coercion * 0.25, `${lonely.coercion.toFixed(4)}`);
  check('a village that has just done this cannot do it again', recent.coercion < 1e-9);
  check('a village too small to spare anybody does not', tiny.coercion < 1e-9);
  check('and nobody is in danger from people who bear them no ill will', liked.coercion < 1e-9);

  // Empirically: over long untouched runs, killing stays rare, and a village
  // that kills is a village having a bad time. This is the check that replaced
  // the three-condition gate, and it is the one to watch if the curve is retuned.
  let killings = 0;
  let seeds = 0;
  let strained = 0;
  for (let seed = 60; seed < 68; seed++) {
    const run = new Simulation(seed);
    for (let t = 0; t < days(45); t++) run.step();
    if (!run.living.length) continue;
    seeds += 1;
    killings += run.killings;
    strained += run.killingsUnderDuress;
  }
  check(
    'killings stay rare across long runs',
    seeds > 0 && killings / seeds < 2.5,
    `${killings} across ${seeds} villages of 45 days`,
  );
  check(
    'and a village that kills is a village having a bad time',
    killings === 0 || strained === killings,
    `${strained} of ${killings} killings happened above the village's own hardship baseline`,
  );

  // "Rare" and "never" look identical in a sampled run, and the difference
  // matters: with the three-condition gate gone, the only thing keeping this
  // mechanism alive is the shape of a curve, and an earlier tuning killed it
  // outright without failing a single check. This asserts the curve directly.
  const crowd = sim.living.slice(1, 8);
  const victim = sim.living[0];
  for (const a of crowd) a.grudges[victim.id] = 0.9;

  const fires = (pressure: number, tries: number) => {
    victim.pressure = pressure;
    let n = 0;
    for (let i = 0; i < tries; i++) if (reckoning(sim.encounterCtx(), victim, crowd).length) n += 1;
    return n;
  };
  check(
    'a village that has thoroughly closed in on somebody does eventually kill them',
    fires(0.95, 4000) > 0,
    'the lethal curve is reachable at all',
  );
  check(
    'and one that has merely fallen out with them does not',
    fires(0.35, 4000) === 0,
    'nothing at low pressure across four thousand chances',
  );
}

console.log('\nOne function, many readings');
{
  // Every named behaviour the old dispatch table had must be reachable as a
  // region of the same output space, out of the same call.
  const sim = new Simulation(77);
  for (let t = 0; t < days(20); t++) sim.step();
  const pair = sim.living.slice(0, 2);
  const base = fieldOf(sim.encounterCtx(), pair[0], pair[1], []).field;

  const region = (over: Partial<typeof base>) => resolve({ ...base, ...over });
  const gossip = region({ contradiction: 0, novelty: 1, conviction: 0.8, charisma: 0.8, yielding: 0.8, grudge: 0 });
  const rite = region({ contradiction: 0, overlap: 1, regard: 0.8, charisma: 0.9, yielding: 0.9, standing: 0.8, novelty: 0 });
  const row = region({ contradiction: 0.9, conviction: 0.9, grudge: 0.6, arousal: 0.9, novelty: 0.1 });

  check(
    'gossip is the region where ideas pass',
    gossip.transmission > gossip.enmity && gossip.transmission > row.transmission,
    `${gossip.transmission.toFixed(2)} transmission`,
  );
  check(
    'a rite is the region where people fall in',
    rite.entrainment > gossip.entrainment && rite.entrainment > row.entrainment,
    `${rite.entrainment.toFixed(2)} against ${gossip.entrainment.toFixed(2)}`,
  );
  check(
    'a row is the region where ill-will is made',
    row.enmity > row.transmission && row.enmity > gossip.enmity,
    `${row.enmity.toFixed(2)} enmity`,
  );

  // And a real meeting, run end to end, is resolved both ways rather than
  // dispatched one way.
  pair[1].pos = { ...pair[0].pos };
  const outcome = meet(sim.encounterCtx(), pair[0], pair[1], sim.living.slice(2, 5));
  check(
    'a real encounter is resolved in both directions',
    Number.isFinite(outcome.meeting.advantage) && outcome.effects.length > 0,
    `${outcome.effects.length} effects, advantage ${outcome.meeting.advantage.toFixed(3)}`,
  );
}

console.log('\nSigils');
{
  const first = sigilFor('deity-abc');
  const again = sigilFor('deity-abc');
  check(
    'the same idea always carries the same mark',
    JSON.stringify(first) === JSON.stringify(again),
  );

  const marks = new Set<string>();
  for (let i = 0; i < 120; i++) marks.add(JSON.stringify(sigilFor(`d${i}`)));
  check('and different ideas mostly carry different ones', marks.size > 110, `${marks.size}/120 distinct`);
}

console.log('\nAnything can attach to anything');
{
  // Terms compose, and matching follows the composition rather than a fixed shape.
  const chant = { t: 'act', activity: 'chant' } as const;
  const kneel = { t: 'act', activity: 'kneel' } as const;
  const night = { t: 'facet', facet: 'at_night' } as const;

  const both = compose(chant, kneel, 'with')!;
  const inOrder = compose(chant, kneel, 'then')!;
  const atNight = compose(chant, night, 'all')!;
  check('two rites can be folded into one', Boolean(both) && Boolean(inOrder));

  const rec = (activity: string, tick: number, facets: string[] = []) =>
    ({ tick, activity, facets, region: 0, near: [], pos: { x: 0, y: 0 }, deliberate: false }) as never;

  const chantThenKneel = [rec('chant', 1), rec('kneel', 2)];
  const kneelThenChant = [rec('kneel', 1), rec('chant', 2)];

  check('a combined rite needs both halves', !satisfiedBy(both, [rec('chant', 1)]));
  check('and is satisfied when both are done', satisfiedBy(both, chantThenKneel));
  check('a sequence cares about the order', satisfiedBy(inOrder, chantThenKneel));
  check('and is not satisfied backwards', !satisfiedBy(inOrder, kneelThenChant));
  check(
    'a qualified rite needs the circumstance on the same occasion',
    !satisfiedBy(atNight, [rec('chant', 1)]) &&
      satisfiedBy(atNight, [rec('chant', 1, ['at_night'])]),
  );

  // And composites really do arise on their own, over a long run.
  let composite = 0;
  let shapes = new Set<string>();
  for (const seed of [1, 2, 3]) {
    const sim = new Simulation(seed);
    for (let t = 0; t < days(80); t++) sim.step();
    for (const row of sim.beliefCensus()) {
      shapes.add(row.example.subject.t);
      if (row.example.subject.t !== 'act') composite += 1;
    }
  }
  check(
    'compound and qualified ideas arise unprompted',
    composite > 10 && shapes.size >= 3,
    `${composite} of them, shapes: ${[...shapes].join(', ')}`,
  );
}

console.log('\nRites against things that have not happened');
{
  // A protective rite is confirmed by silence, so it must gain from an
  // expectation running out rather than losing.
  const rng = new Rng(51);
  const ctx = loneContext(rng);
  const holder = loneAgent({
    needs: { food: 1, water: 1, warmth: 1, safety: 1, social: 1, brack: 1, vigour: 1 },
    expectations: [],
  });

  const ward = makeBelief(ctx, holder, { t: 'act', activity: 'chant' }, 'lightning', null, 0.6, -0.5);
  ward.mode = 'prevent';
  const before = ward.confidence;
  holder.beliefs.push(ward);
  holder.expectations.push({ beliefId: ward.id, outcome: 'lightning', deadline: -1, witnesses: 0 });
  resolveExpectations(ctx, holder);
  check('nothing happening confirms a protective rite', ward.confidence > before);

  // But the thing itself happening refutes it.
  const after = ward.confidence;
  holder.expectations.push({ beliefId: ward.id, outcome: 'lightning', deadline: 999, witnesses: 0 });
  perceiveEvent(ctx, holder, {
    id: 'e1', tick: 0, kind: 'lightning', pos: { x: 0, y: 0 }, radius: 4, magnitude: 1, divine: true,
  });
  check('and the disaster arriving refutes it', ward.confidence < after);
}

console.log('\nThe game');
{
  const sim = new Simulation(7, 'covenant');
  for (let t = 0; t < days(6); t++) sim.step();
  check('a commandment is set', Boolean(sim.game.covenant));

  if (sim.game.covenant) {
    const p = progressOf(sim, sim.game.covenant);
    check('and it is stated in their words, not yours', /\w/.test(p.text) && p.text.endsWith('.'), p.text);
    check('and starts unmet', p.fraction < 1, `${p.holders}/${p.population} hold it`);

    // Planting the belief in enough of them should complete it.
    const need = Math.ceil(sim.living.length * sim.game.covenant.share);
    for (const agent of sim.living.slice(0, need + 1)) {
      const belief = makeBelief(
        sim.beliefContext(), agent, sim.game.covenant.subject,
        sim.game.covenant.outcome, null, 0.9, 0.5,
      );
      belief.mode = sim.game.covenant.mode;
      belief.confidence = 0.9;
      agent.beliefs.push(belief);
    }
    for (let t = 0; t < days(0.4); t++) sim.step();
    check('and is kept once they believe it', sim.game.kept > 0);
  }

  // Observe mode must leave the world completely alone.
  const quiet = new Simulation(7);
  for (let t = 0; t < days(6); t++) quiet.step();
  check('observe mode sets no commandment', quiet.game.covenant === null && quiet.game.kept === 0);
}

console.log('\nEmergence over a long untouched run');
{
  const seeds = [1, 2, 3, 4];
  let withReligion = 0;
  let withDeity = 0;
  let withSchism = 0;
  let totalIdeas = 0;
  let spread = 0;
  let surviving = 0;

  for (const seed of seeds) {
    resetIds();
    const sim = run(seed, days(70));
    if (sim.religions.size > 0) withReligion += 1;
    if (sim.deities.size > 0) withDeity += 1;
    if ([...sim.religions.values()].some((r) => r.schismOf)) withSchism += 1;
    const census = sim.beliefCensus();
    totalIdeas += census.length;
    // A village that died down to a handful cannot demonstrate transmission -
    // that is untestable there rather than false, so it is not counted.
    if (sim.living.length >= 8) {
      surviving += 1;
      if (census.some((c) => c.holders > 2)) spread += 1;
    }
    console.log(
      `    seed ${seed}: ${sim.living.length} alive, ${sim.deities.size} gods, ` +
        `${sim.religions.size} sects, ${census.length} ideas, ` +
        `top idea held by ${census[0]?.holders ?? 0}`,
    );
  }

  check('gods get invented', withDeity === seeds.length);
  check('congregations form', withReligion >= seeds.length - 1, `${withReligion}/${seeds.length} seeds`);
  check(
    'ideas spread beyond the person who had them',
    surviving > 0 && spread >= surviving - 1,
    `${spread}/${surviving} villages that lasted`,
  );
  check('ideas stay diverse rather than collapsing to one', totalIdeas / seeds.length > 4);
  check('schisms happen at least sometimes', withSchism > 0, `${withSchism}/${seeds.length} seeds`);

  /**
   * The distribution matters more than the average, and this is the check that
   * says so.
   *
   * Conviction used to be an absolute weight, and how heavy a suspicion gets
   * depends on how eventful a particular world happens to be - so the bar sat in
   * the middle of the between-world variance and split every run into one of two
   * kinds: villages that cleared it constantly and ended with two hundred ideas,
   * and villages that never cleared it and believed nothing at all. Over ten
   * seeds the counts were 231, 0, 64, 5, 143, 13, and so on: extreme variance,
   * and yet only two stories. With the bar set relative to what that Vesk's
   * *other* suspicions weigh, the same ten seeds spread out continuously.
   *
   * So: most worlds should land in the middle, rather than at the ends. One
   * village in ten going quiet is an outcome; half of them doing it is the bug.
   */
  const sizes: number[] = [];
  for (let seed = 20; seed < 32; seed++) {
    resetIds();
    const sim = run(seed, days(70));
    sizes.push(sim.beliefCensus().length);
  }
  const busiest = Math.max(...sizes);
  const middling = sizes.filter((n) => n > busiest * 0.06 && n < busiest * 0.85).length;
  check(
    'worlds differ by degree rather than falling into two kinds',
    middling >= sizes.length * 0.5,
    `${middling}/${sizes.length} in between, counts ${[...sizes].sort((a, b) => a - b).join(' ')}`,
  );
}

console.log(failures === 0 ? '\nAll checks passed.\n' : `\n${failures} check(s) failed.\n`);
process.exit(failures === 0 ? 0 : 1);
