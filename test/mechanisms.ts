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
  freshDay,
  makeBelief,
  recordAction,
  type BeliefContext,
} from '../src/sim/beliefs';
import { makeAgent, perform } from '../src/sim/agent';
import { decoyStruck, siteRadius } from '../src/sim/structures';
import { contradicts, quarrels } from '../src/sim/conflict';
import { fieldOf, meet, reckoning, resolve } from '../src/sim/interaction';
import { sigilFor } from '../src/sim/sigil';
import {
  activitiesIn,
  compose,
  countsIn,
  partsIn,
  peopleIn,
  satisfiedBy,
  skippedIn,
  timeTerm,
} from '../src/sim/terms';
import { progressOf } from '../src/sim/game';
import { Rng, resetIds } from '../src/sim/rng';
import { dayOf, daypartOf, days } from '../src/sim/time';
import { huntOdds, knack, localGame, resolveTrip } from '../src/sim/hunting';
import { applyEffects } from '../src/sim/effects';
import { facetsFor, timeOfDay } from '../src/sim/context';
import { PERSONAL_EVENTS } from '../src/sim/types';
import { conductStats, resetConductStats } from '../src/sim/conduct';
import { hear, scold, teachKin } from '../src/sim/observe';
import { trustIn } from '../src/sim/trust';
import { witnessedViolation } from '../src/sim/interaction';
import { actTerm } from '../src/sim/terms';
import type { Agent, Belief, Evidence } from '../src/sim/types';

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
  const sim = new Simulation(4242);
  // Counted as they form, not as they stand at the end: a rite is answered or
  // not every time it is kept, and many are worn away within the month - which
  // is the asymmetry (taboos are never tested) rather than a failure to form.
  let ritesFormed = 0;
  const ctx = sim.beliefContext();
  const formed = ctx.onFormed;
  ctx.onFormed = (agent, belief, event) => {
    if (belief.mode === 'do') ritesFormed += 1;
    formed(agent, belief, event);
  };
  for (let i = 0; i < days(40); i++) sim.step();
  const taboos = sim.beliefCensus().filter((c) => c.example.mode === 'avoid');
  check('bad outcomes become prohibitions, not rites', taboos.length > 0, `${taboos.length} taboos`);
  check('good outcomes still become rites', ritesFormed > 0, `${ritesFormed} rites formed`);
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
console.log('\nShaken, or dug in (Festinger)');
{
  /**
   * The same hard failure - a protective rite kept and the feared thing came
   * anyway - and two opposite responses, decided by how much is staked on it.
   */
  const rng = new Rng(13);
  let doubled = 0;
  const ctx = loneContext(rng, { onDoubleDown: () => { doubled += 1; } });

  const casual = loneAgent({ devotion: 0.1 });
  const loose = makeBelief(ctx, casual, { t: 'act' as const, activity: 'spin' }, 'storm', null, 0.4, -0.5);
  loose.mode = 'prevent';
  loose.confidence = 0.4;
  const c0 = loose.confidence;
  disconfirmBelief(ctx, casual, loose, 0.95);
  check(
    'a lightly held rite that fails shakes the holder: less sure, and uncertain',
    loose.confidence < c0 && (casual.uncertainty ?? 0) > 0.2 && doubled === 0,
    `confidence ${c0.toFixed(2)} → ${loose.confidence.toFixed(2)}, uncertainty ${(casual.uncertainty ?? 0).toFixed(2)}`,
  );

  const devout = loneAgent({ devotion: 0.95 });
  const firm = makeBelief(ctx, devout, { t: 'act' as const, activity: 'spin' }, 'storm', null, 0.9, -0.5);
  firm.mode = 'prevent';
  firm.confidence = 0.95;
  const d0 = firm.confidence;
  disconfirmBelief(
    { ...ctx, entrenchmentOf: () => 0.9 },
    devout,
    firm,
    0.95,
  );
  check(
    'a deeply committed holder meets the same failure surer than before, and goes out to tell people',
    firm.confidence >= d0 && (devout.uncertainty ?? 0) === 0 && doubled === 1,
    `confidence ${d0.toFixed(2)} → ${firm.confidence.toFixed(2)}, uncertainty ${(devout.uncertainty ?? 0).toFixed(2)}, preached ${doubled}`,
  );

  /** Uncertainty opens the mind: the shaken suspect more from the same occasion. */
  const susceptible = (u: number): number => {
    let total = 0;
    for (let seed = 0; seed < 8; seed++) {
      const s2 = new Simulation(8301 + seed);
      for (let i = 0; i < days(0.5); i++) s2.step();
      const a = s2.living[0];
      a.hunches = [];
      a.beliefs = [];
      a.uncertainty = u;
      for (let k = 0; k < 3; k++) {
        recordAction(s2.beliefContext(), a, 'whistle', [], s2.regionAt(a.pos), [], true);
        s2.step();
      }
      perceiveEvent(s2.beliefContext(), a, {
        id: `t${seed}`, kind: 'storm', pos: { ...a.pos }, radius: 6, magnitude: 0.8, tick: s2.tick, divine: false,
      } as Parameters<typeof perceiveEvent>[2]);
      for (const h of a.hunches) total += h.weight;
    }
    return total;
  };
  const calm = susceptible(0);
  const shaken = susceptible(0.8);
  check(
    'somebody shaken reads more into the same occasion',
    shaken > calm * 1.3,
    `suspicion laid down: calm ${calm.toFixed(2)}, shaken ${shaken.toFixed(2)}`,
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
  let carried = 0;
  const runs = 14;

  for (let seed = 0; seed < runs; seed++) {
    const sim = new Simulation(700 + seed);
    for (let i = 0; i < days(22); i++) sim.step();
    // A village with no conviction yet at three weeks has no news to carry -
    // untestable there rather than a failure to deliver, so it is not counted.
    // And the carrier is someone on their feet: the earliest believers are
    // often the hunters who got hurt (one-trial aversion), and a messenger who
    // dies of their wounds on the way says nothing about whether news travels.
    const carrier = sim.living.find((a) => a.beliefs.length > 0 && a.health > 0.6);
    if (!carrier) continue;
    carried += 1;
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

  check(
    'someone carrying news actually reaches people',
    carried >= runs * 0.7 && delivered / carried > 0.8,
    `${delivered}/${carried} carriers (of ${runs} villages)`,
  );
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

    // The planted rule itself, not the most confident copy of its lineage: with
    // agreement pooling, a believer may already hold the same lineage near
    // certainty, which cannot rise further.
    const planted = believers.map((a, i) =>
      i === 0 ? belief : a.beliefs.find((b) => b.id === `plant-${a.id}`)!,
    );
    const before = planted.map((b) => b.confidence);
    decoyStruck(sim, 'lightning', spot);
    const after = planted.map((b) => b.confidence);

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
  // The saga takes one arc per pass, every day and a half; give it two passes,
  // so the test asks whether the death becomes a story, not whether it beats
  // whatever else happened to ripen that same evening.
  for (let t = 0; t < days(4); t++) sim.step();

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

    // Separate occasions, a little while apart: six arcs in the same instant
    // are one sighting, not six.
    for (let n = 0; n < 6 && !witness.beliefs.length; n++) {
      sim.emit('rainbow', star.pos, 4, 1, true);
      for (let t = 0; t < 3; t++) {
        sim.step();
        star.pos = { ...witness.pos };
      }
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
  // The crisis check below needs a faith that has actually settled, so keep the
  // village whose most settled faith is most settled - not merely the first
  // village with any faith, which can be one founded last week.
  let mostSettled = -1;
  for (const seed of [1, 2, 3, 5]) {
    const run = new Simulation(seed);
    for (let t = 0; t < days(120); t++) run.step();
    const top = Math.max(-1, ...[...run.religions.values()].map((r) => r.entrenchment));
    if (top > mostSettled) [sim, mostSettled] = [run, top];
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

  const oldest = [...sim.religions.values()].sort((a, b) => b.entrenchment - a.entrenchment)[0];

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
    // The hour is on the record now, not a facet: blaming the night is a
    // belief whose subject carries the night leaf.
    if (partsIn(born.subject).includes('night')) namedNight += 1;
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
        recordAction(sim.beliefContext(), agent, 'chop', ['in_woods'], 4, [], true);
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
    recordAction(sim.beliefContext(), agent, 'spin', [], 4, [], true);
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
  const night = timeTerm('night');

  const both = compose(chant, kneel, 'with')!;
  const inOrder = compose(chant, kneel, 'then')!;
  const atNight = compose(chant, night, 'all')!;
  check('two rites can be folded into one', Boolean(both) && Boolean(inOrder));

  const rec = (activity: string, tick: number, daypart?: string) =>
    ({ tick, activity, facets: [], region: 0, near: [], pos: { x: 0, y: 0 }, deliberate: false, daypart }) as never;

  const chantThenKneel = [rec('chant', 1), rec('kneel', 2)];
  const kneelThenChant = [rec('kneel', 1), rec('chant', 2)];

  check('a combined rite needs both halves', !satisfiedBy(both, [rec('chant', 1)]));
  check('and is satisfied when both are done', satisfiedBy(both, chantThenKneel));
  check('a sequence cares about the order', satisfiedBy(inOrder, chantThenKneel));
  check('and is not satisfied backwards', !satisfiedBy(inOrder, kneelThenChant));
  check(
    'a qualified rite needs the circumstance on the same occasion',
    !satisfiedBy(atNight, [rec('chant', 1)]) &&
      satisfiedBy(atNight, [rec('chant', 1, 'night')]) &&
      !satisfiedBy(atNight, [rec('chant', 1, 'morning')]),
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

console.log('\nThe uncertain work (Malinowski)');
{
  /**
   * Hunting and fishing exist to give the Vesk outcomes that matter and that
   * they cannot predict - the open sea, not the lagoon. That only works if the
   * trips actually happen, come out both ways, and arrive in anybody's head as
   * something that happened *to somebody* rather than as weather.
   */
  const tally = { hunt: { catch: 0, empty: 0 }, fish: { catch: 0, empty: 0 } };
  let personal = 0;
  let unattributed = 0;
  let chronicledAsSky = 0;
  for (const seed of [41, 42, 43, 44]) {
    resetIds();
    const sim = new Simulation(seed);
    const emit = sim.emit.bind(sim);
    sim.emit = (kind, pos, radius, magnitude, divine, subjectId) => {
      if (PERSONAL_EVENTS.has(kind)) {
        personal += 1;
        const who = subjectId ? sim.agentsById.get(subjectId) : undefined;
        if (!who) unattributed += 1;
        const trip = who?.action === 'hunt' ? 'hunt' : who?.action === 'fish' ? 'fish' : null;
        if (trip && (kind === 'catch' || kind === 'empty')) tally[trip][kind] += 1;
      }
      return emit(kind, pos, radius, magnitude, divine, subjectId);
    };
    for (let i = 0; i < days(20); i++) sim.step();
    chronicledAsSky += sim.chronicle.filter(
      (e) => (e.kind === 'event' || e.kind === 'divine') && /hunt came good|home with nothing|hurt at the work/.test(e.text),
    ).length;
  }
  const hunts = tally.hunt.catch + tally.hunt.empty;
  const fishings = tally.fish.catch + tally.fish.empty;
  check('people go hunting', hunts > 20, `${hunts} hunts in 4 villages × 20 days`);
  check('people go fishing', fishings > 15, `${fishings} fishing trips`);
  const huntRate = tally.hunt.catch / Math.max(1, hunts);
  const fishRate = tally.fish.catch / Math.max(1, fishings);
  check(
    'and neither comes out the same way every time',
    huntRate > 0.15 && huntRate < 0.75 && fishRate > 0.15 && fishRate < 0.75,
    `hunts come good ${(huntRate * 100).toFixed(0)}%, fishing ${(fishRate * 100).toFixed(0)}%`,
  );
  check(
    'every catch, empty trip and injury happens to somebody',
    personal > 0 && unattributed === 0,
    `${personal} personal outcomes, ${unattributed} without a subject`,
  );
  check('and none is chronicled as something the sky did', chronicledAsSky === 0, `${chronicledAsSky} found`);

  // Real structure under the noise: game moves at dawn and dusk.
  resetIds();
  const sim = new Simulation(45);
  const hunter = sim.living[0];
  const grounds: { x: number; y: number }[] = [];
  for (let y = 4; y < sim.world.height - 4 && grounds.length < 40; y += 5) {
    for (let x = 4; x < sim.world.width - 4 && grounds.length < 40; x += 5) {
      const tile = sim.world.at(x, y);
      if (tile && tile.terrain === 'forest') grounds.push({ x: x + 0.5, y: y + 0.5 });
    }
  }
  const tickAt = (hour: number) => {
    // Find a tick in the first day with this time of day.
    for (let t = 0; t < days(1); t++) if (Math.abs(timeOfDay(t) - hour) < 0.003) return t;
    return 0;
  };
  const meanOdds = (hour: number) => {
    const at = tickAt(hour);
    const saved = sim.tick;
    sim.tick = at;
    const mean = grounds.reduce((sum, p) => sum + huntOdds(sim, hunter, p, at), 0) / grounds.length;
    sim.tick = saved;
    return mean;
  };
  const dawn = meanOdds(0.27);
  const midday = meanOdds(0.52);
  const dusk = meanOdds(0.78);
  check(
    'hunting at dawn and dusk beats hunting at midday',
    dawn > midday * 1.25 && dusk > midday * 1.25,
    `dawn ${(dawn * 100).toFixed(0)}%, midday ${(midday * 100).toFixed(0)}%, dusk ${(dusk * 100).toFixed(0)}%`,
  );

  // And ground hunted twice in one day is thinner the second time.
  const ground = grounds[0];
  hunter.pos = { ...ground };
  hunter.trip = { kind: 'hunt', arrived: sim.tick, patience: 0, last: -Infinity, caught: false };
  const before = localGame(sim.world, ground);
  const oddsBefore = huntOdds(sim, hunter, ground);
  hunter.action = 'hunt';
  applyEffects(sim, resolveTrip(sim, hunter, 'hunt'));
  const after = localGame(sim.world, ground);
  const oddsAfter = huntOdds(sim, hunter, ground);
  check(
    'a ground hunted once is thinner, and a second hunt there that day is worse odds',
    after < before && oddsAfter < oddsBefore,
    `game ${before.toFixed(2)} → ${after.toFixed(2)}, odds ${(oddsBefore * 100).toFixed(0)}% → ${(oddsAfter * 100).toFixed(0)}%`,
  );
  for (let i = 0; i < days(4); i++) sim.step();
  const later = localGame(sim.world, ground);
  check('and the game comes back over days', later > after, `${after.toFixed(2)} → ${later.toFixed(2)} four days on`);
}

// ---------------------------------------------------------------------------
console.log('\nWhen, how many times, and what was left undone');
{
  /**
   * The scenario this whole layer exists for: somebody hunts twice in a day, and
   * a storm breaks that evening. Again a day or two later. What they come to
   * believe should be about the *second hunt* - not about hunting, which they
   * do every day the storm does not come, and not about the evening.
   *
   * The control is the same hunter, the same storms, one hunt a day. Nothing in
   * the engine knows which run is the "right" one: the count can only be
   * blamed where the count was there to see.
   */
  const scenario = (trips: number) => {
    let formed = 0;
    let counted = 0;
    for (let seed = 0; seed < 20; seed++) {
      const sim = new Simulation(4100 + seed);
      for (let i = 0; i < days(1); i++) sim.step();
      const a = sim.living[0];
      a.traits.skepticism = 0.3;
      a.traits.imagination = 0.7;
      a.beliefs = [];
      a.hunches = [];
      let born: Belief | undefined;
      for (let day = 0; day < 4 && !born; day++) {
        const start = dayOf(sim.tick);
        while (dayOf(sim.tick) === start || daypartOf(sim.tick) !== 'morning') sim.step();
        for (let trip = 0; trip < trips; trip++) {
          if (trip) for (let i = 0; i < days(0.25); i++) sim.step();
          a.actionSince = sim.tick;
          recordAction(sim.beliefContext(), a, 'hunt', facetsFor(sim, a), sim.regionAt(a.pos), [], true);
        }
        while (daypartOf(sim.tick) !== 'dusk') sim.step();
        const before = new Set(a.beliefs.map((b) => b.id));
        sim.emit('storm', { x: a.pos.x + 1, y: a.pos.y }, 4, 1, true);
        born = a.beliefs.find((b) => !before.has(b.id) && b.outcome === 'storm');
      }
      if (!born) continue;
      formed += 1;
      if (countsIn(born.subject).some((c) => c.activity === 'hunt')) counted += 1;
    }
    return { formed, counted };
  };
  const twice = scenario(2);
  const once = scenario(1);
  check(
    'hunting twice before a storm, a few days running, becomes "never hunt twice in a day"',
    twice.formed >= 10 && twice.counted / twice.formed > 0.7,
    `${twice.counted}/${twice.formed} named the second hunt (of 20 hunters)`,
  );
  check(
    'and with one hunt a day nobody blames a count that never happened',
    once.counted === 0,
    `${once.counted}/${once.formed} beliefs named a count`,
  );

  /**
   * Omission. A habit left undone is itself something that happened: "I did not
   * hum this morning, and then I was hurt." Only for things that are a habit,
   * and only past the hour they are usually done by.
   */
  const skipHunch = (didIt: boolean) => {
    let found = 0;
    for (let seed = 0; seed < 12; seed++) {
      const sim = new Simulation(5100 + seed);
      for (let i = 0; i < days(1.2); i++) sim.step();
      while (daypartOf(sim.tick) !== 'afternoon') sim.step();
      const a = sim.living[0];
      a.hunches = [];
      a.beliefs = [];
      a.traits.imagination = 0.8;
      a.routine = { hum: 1 };
      a.routineHour = { hum: 0.05 };
      a.today = freshDay(dayOf(sim.tick));
      if (didIt) recordAction(sim.beliefContext(), a, 'hum', [], sim.regionAt(a.pos), [], false);
      sim.emit('lightning', { x: a.pos.x + 3, y: a.pos.y }, 3, 1, true);
      if (a.hunches.some((h) => skippedIn(h.subject).includes('hum'))) found += 1;
    }
    return found;
  };
  const skipped = skipHunch(false);
  const kept = skipHunch(true);
  check(
    'a habit left undone is suspected when something goes wrong',
    skipped >= 8,
    `${skipped}/12 suspected the missed hum`,
  );
  check('but not on a day it was kept', kept === 0, `${kept}/12`);

  /**
   * "We must have done it wrong." A rite that fails is, for a believer, more often
   * made more exact than abandoned - and what it is made more exact with is
   * whatever the occasions that convinced them had in common.
   */
  const episode = (tick: number, part: string): Evidence => ({
    tick, day: tick, outcome: 'rain', cues: [`a:spin`, `t:${part}`], text: '', act: 'spin',
    bout: 1, part: part as never, outcomePart: part as never, region: 0, personal: false,
  });
  const refines = (parts: string[]) => {
    let refined = 0;
    let lineage = true;
    for (let seed = 0; seed < 10; seed++) {
      const rng = new Rng(600 + seed);
      const holder = loneAgent({
        traits: { piety: 0.9, skepticism: 0.1, charisma: 0.5, anxiety: 0.5, imagination: 0.5, conformity: 0.5 },
      });
      const ctx = loneContext(rng);
      const b = makeBelief(ctx, holder, { t: 'act', activity: 'spin' }, 'rain', null, 0.8, 0.45);
      b.evidence = parts.map((p, i) => episode(i * 100, p));
      const id = b.id;
      for (let i = 0; i < 20 && !b.refined; i++) disconfirmBelief(ctx, holder, b);
      if (b.refined) {
        refined += 1;
        lineage &&= b.id === id && partsIn(b.subject).includes('dusk') && activitiesIn(b.subject).includes('spin');
      }
    }
    return { refined, lineage };
  };
  const common = refines(['dusk', 'dusk', 'dusk']);
  const scattered = refines(['dawn', 'midday', 'night']);
  check(
    'a failed rite is made more exact with what its convincing occasions shared',
    common.refined >= 7 && common.lineage,
    `${common.refined}/10 became "spinning at dusk", same belief`,
  );
  check('and is left as it was when they shared nothing', scattered.refined === 0, `${scattered.refined}/10`);

  /**
   * One-trial learning. Taste aversion and injury are learned from a single
   * pairing - the one exception to "one coincidence is not enough", and an
   * exception only for one's own hurt. It is held tentatively.
   */
  let aversions = 0;
  let tentative = true;
  for (let seed = 0; seed < 20; seed++) {
    const sim = new Simulation(5600 + seed);
    for (let i = 0; i < days(1.3); i++) sim.step();
    const a = sim.living[0];
    a.beliefs = [];
    a.hunches = [];
    a.traits.skepticism = 0.3;
    a.actionSince = sim.tick;
    recordAction(sim.beliefContext(), a, 'hunt', facetsFor(sim, a), sim.regionAt(a.pos), [], true);
    sim.emit('injury', a.pos, 1, 0.9, false, a.id);
    const born = a.beliefs.find((b) => b.outcome === 'injury');
    if (born) {
      aversions += 1;
      tentative &&= born.mode === 'avoid' && born.confidence <= 0.4 && (born.evidence?.length ?? 0) === 1;
    }
  }
  check(
    'getting hurt once can be enough to start avoiding what came before it',
    aversions >= 4 && tentative,
    `${aversions}/20 formed an aversion from one injury, each held tentatively`,
  );

  /**
   * Births and deaths are felt where they happen and in the family, not by
   * everyone within a long walk. And somebody else's child is not something you
   * go looking for a reason for.
   */
  const lifeHunches = (kind: 'birth' | 'death', near: boolean, family: boolean) => {
    let any = 0;
    for (let seed = 0; seed < 10; seed++) {
      const sim = new Simulation(5900 + seed);
      for (let i = 0; i < days(1.2); i++) sim.step();
      const [a, other] = sim.living;
      a.hunches = [];
      a.beliefs = [];
      a.parentIds = [];
      other.parentIds = family ? [a.id] : [];
      const at = near ? { x: a.pos.x + 1, y: a.pos.y } : { x: a.pos.x + 30, y: a.pos.y };
      recordAction(sim.beliefContext(), a, 'chant', [], sim.regionAt(a.pos), [], true);
      sim.emit(kind, at, 4, 0.9, false, other.id);
      if (a.hunches.some((h) => h.outcome === kind)) any += 1;
    }
    return any;
  };
  const farStranger = lifeHunches('death', false, false);
  const farChild = lifeHunches('death', false, true);
  const nearStrangerBirth = lifeHunches('birth', true, false);
  const nearChildBirth = lifeHunches('birth', true, true);
  check('a death far off, in another family, goes unexplained', farStranger === 0, `${farStranger}/10`);
  check('a death in the family is looked into wherever it happened', farChild >= 7, `${farChild}/10`);
  check(
    "a neighbour's birth is witnessed but not explained; one's own child's is",
    nearStrangerBirth === 0 && nearChildBirth >= 7,
    `stranger ${nearStrangerBirth}/10, own ${nearChildBirth}/10`,
  );
}

console.log('\nHow views pass between them (social learning)');
{
  /** A belief held firmly by `who`, for setting up a scene. */
  const hold = (sim: Simulation, who: Agent, subject: Belief['subject'], outcome: Belief['outcome'], mode: Belief['mode'], confidence = 0.8): Belief => {
    const b = makeBelief(sim.beliefContext(), who, subject, outcome, null, 0.6, mode === 'do' ? 0.5 : -0.6);
    b.mode = mode;
    b.confidence = confidence;
    who.beliefs.push(b);
    return b;
  };
  const prep = (seed: number) => {
    const sim = new Simulation(seed);
    for (let i = 0; i < days(0.4); i++) sim.step();
    const [model, observer] = sim.living;
    for (const a of [model, observer]) {
      a.beliefs = [];
      a.hunches = [];
      a.log = [];
      a.parentIds = [];
      a.action = 'idle';
      a.strayingSince = null;
      a.traits.skepticism = 0.2;
      a.traits.imagination = 0.8;
    }
    return { sim, model, observer };
  };

  /**
   * Watching somebody else's luck. Somebody standing by a hunter who spun round
   * before setting out and came home laden suspects the spinning - on the same
   * ledger as their own experience. Somebody too far off to see learns nothing.
   */
  let nearSuspects = 0;
  let farSuspects = 0;
  for (let seed = 0; seed < 12; seed++) {
    for (const near of [true, false]) {
      const { sim, model, observer } = prep(6100 + seed);
      observer.pos = near ? { x: model.pos.x + 1.5, y: model.pos.y } : { x: model.pos.x + 30, y: model.pos.y };
      const ctx = sim.beliefContext();
      recordAction(ctx, model, 'spin', [], sim.regionAt(model.pos), [], true);
      recordAction(ctx, model, 'hunt', [], sim.regionAt(model.pos), [], true);
      sim.emit('catch', model.pos, 2, 0.9, false, model.id);
      const suspects = observer.hunches.some((h) => h.outcome === 'catch' && h.key.includes('a:spin'));
      if (suspects) {
        if (near) nearSuspects += 1;
        else farSuspects += 1;
      }
    }
  }
  check('watching a catch makes the watcher suspect what the hunter did first', nearSuspects >= 8, `${nearSuspects}/12`);
  check('and nobody learns from what they could not see', farSuspects === 0, `${farSuspects}/12`);

  /**
   * A broken rule is read against the whole rule. A taboo on fishing in the
   * afternoon is not broken by fishing at dusk - matching on the act alone had
   * every holder of a qualified rule glaring at every fisherman.
   */
  {
    const { sim, model: breaker, observer: watcher } = prep(6200);
    hold(sim, watcher, { t: 'all', terms: [actTerm('fish'), timeTerm('afternoon')] }, 'empty', 'avoid');
    const record = (part: 'afternoon' | 'dusk') => ({
      tick: sim.tick, activity: 'fish' as const, facets: [], region: 0, near: [], pos: { ...breaker.pos },
      deliberate: true, daypart: part,
    });
    const ectx = sim.encounterCtx();
    breaker.activity = 'fish';
    breaker.log = [record('dusk')];
    const atDusk = witnessedViolation(ectx, watcher, breaker);
    breaker.log = [record('afternoon')];
    const inAfternoon = witnessedViolation(ectx, watcher, breaker);
    check('a qualified rule is broken only by doing all of it', !atDusk && Boolean(inAfternoon));
  }

  /**
   * Enforcement. Somebody caught doing what brings the lightning is stopped in
   * public, and a conformist often gives it up - acquiring the rule without
   * being given a reason.
   */
  let scolds = 0;
  let complied = 0;
  for (let seed = 0; seed < 16; seed++) {
    const { sim, model: breaker, observer: watcher } = prep(6300 + seed);
    breaker.traits.conformity = 0.85;
    breaker.traits.skepticism = 0.1;
    const rule = hold(sim, watcher, actTerm('breakstick'), 'lightning', 'avoid', 0.85);
    const before = sim.links.length;
    scold(sim, watcher, breaker, rule, 0.6);
    if (sim.links.slice(before).some((l) => l.kind === 'scold')) scolds += 1;
    if (breaker.learnedFrom?.[rule.lineage]?.how === 'scolded') complied += 1;
  }
  check('seeing a communal taboo broken brings a scolding', scolds === 16, `${scolds}/16`);
  check('and the scolded often comply, taking the rule on', complied >= 6, `${complied}/16`);

  /**
   * Hearsay is a suspicion, not a conviction. A story about somebody's luck is
   * never taken whole on one telling; a warning about the storm sometimes is -
   * and far more often from family than from a stranger (epistemic trust).
   */
  let luckTaken = 0;
  let luckPlanted = 0;
  let strangerStorm = 0;
  let kinStorm = 0;
  for (let seed = 0; seed < 40; seed++) {
    const { sim, model: teller, observer: listener } = prep(6400 + seed);
    listener.traits.conformity = 0.5;
    const luck = hold(sim, teller, { t: 'all', terms: [actTerm('fish'), timeTerm('dusk')] }, 'catch', 'do', 0.7);
    const storm = hold(sim, teller, actTerm('whistle'), 'storm', 'avoid', 0.7);
    if (hear(sim, teller, listener, luck, 0.3)) luckTaken += 1;
    else if (listener.hunches.some((h) => h.outcome === 'catch')) luckPlanted += 1;
    if (hear(sim, teller, listener, storm, 0.3)) strangerStorm += 1;

    const again = prep(6400 + seed);
    again.observer.parentIds = [again.model.id];
    again.observer.traits.conformity = 0.5;
    const warned = hold(again.sim, again.model, actTerm('whistle'), 'storm', 'avoid', 0.7);
    if (hear(again.sim, again.model, again.observer, warned, 0.3)) kinStorm += 1;
  }
  check(
    "a story about somebody's luck plants a suspicion and is not taken whole",
    luckTaken === 0 && luckPlanted >= 30,
    `luck: ${luckTaken} taken, ${luckPlanted} planted (of 40)`,
  );
  check(
    'a warning is sometimes believed on one telling, and far more readily from family than a stranger',
    strangerStorm < 20 && kinStorm > strangerStorm * 1.5,
    `storm warning taken: stranger ${strangerStorm}/40, parent ${kinStorm}/40`,
  );

  /**
   * Illusory truth: the same claim from several believed people becomes
   * "what everybody knows" without the hearer ever seeing it happen.
   */
  let oneTeller = 0;
  let threeTellers = 0;
  for (let seed = 0; seed < 12; seed++) {
    const { sim, observer: listener } = prep(6600 + seed);
    listener.traits.conformity = 0.6;
    const tellers = sim.living.filter((a) => a !== listener).slice(0, 3);
    for (const t of tellers) {
      t.beliefs = [];
      (listener.trust ??= {})[t.id] = 0.75;
    }
    const subject = { t: 'all', terms: [actTerm('fish'), timeTerm('dusk')] } as Belief['subject'];
    const rules = tellers.map((t) => hold(sim, t, subject, 'catch', 'do', 0.7));
    for (const r of rules.slice(1)) r.lineage = rules[0].lineage;
    // Every listener has a fishing life, so the claim is their business.
    listener.experience.activities.fish = 20;
    if (hear(sim, tellers[0], listener, rules[0], 0.3)) oneTeller += 1;
    let took = listener.beliefs.some((b) => b.lineage === rules[0].lineage);
    for (let k = 1; k < 3 && !took; k++) took = Boolean(hear(sim, tellers[k], listener, rules[k], 0.3));
    if (took) threeTellers += 1;
  }
  check(
    'one telling is a story; the same thing from three trusted people is believed',
    oneTeller === 0 && threeTellers >= 9,
    `one teller ${oneTeller}/12, three tellers ${threeTellers}/12`,
  );

  /** Track record: a teller whose rule came true for me is believed more next time. */
  {
    const { sim, model: teller, observer: listener } = prep(6700);
    const rule = hold(sim, listener, actTerm('whistle'), 'storm', 'avoid', 0.6);
    listener.learnedFrom = { [rule.lineage]: { from: teller.id, how: 'told' } };
    const before = trustIn(listener, teller);
    for (let k = 0; k < 3; k++) confirmBelief(sim.beliefContext(), listener, rule, 0.8);
    const after = trustIn(listener, teller);
    for (let k = 0; k < 6; k++) disconfirmBelief(sim.beliefContext(), listener, rule, 0.8);
    const fallen = trustIn(listener, teller);
    check(
      'a teller who was right is trusted more, and one who was wrong less',
      after > before + 0.08 && fallen < after,
      `trust ${before.toFixed(2)} → ${after.toFixed(2)} after three hits → ${fallen.toFixed(2)} after misses`,
    );
  }

  /** Children take their parents' rules as how things are done, unaltered. */
  let taught = 0;
  for (let seed = 0; seed < 10; seed++) {
    const { sim, model: parent, observer: child } = prep(6500 + seed);
    child.parentIds = [parent.id];
    child.age = 0;
    const rule = hold(sim, parent, actTerm('clap'), 'blight', 'avoid', 0.8);
    for (let k = 0; k < 6; k++) {
      sim.tick += days(1);
      teachKin(sim, parent, child);
    }
    const copy = child.beliefs.find((b) => b.lineage === rule.lineage);
    if (copy && child.learnedFrom?.[rule.lineage]?.how === 'kin' && copy.subject === rule.subject) taught += 1;
  }
  check('a young child picks up a parent\'s rule faithfully', taught >= 8, `${taught}/10`);
}

// ---------------------------------------------------------------------------
console.log('\nBelief, shown in what they do');
{
  /**
   * Every check here is a controlled comparison: the same seeds run twice, once
   * as they are and once with one belief put into the heads that matter. What
   * changes is what the belief does to behaviour, and nothing else.
   */
  type Arm = { hit: number; of: number };
  const trial = (
    who: (a: Agent) => boolean,
    subject: Belief['subject'] | null,
    outcome: Belief['outcome'],
    mode: Belief['mode'],
    measure: (a: Agent) => [number, number],
    span = 12,
  ): Arm => {
    const arm = { hit: 0, of: 0 };
    for (const seed of [8101, 8102, 8103]) {
      const sim = new Simulation(seed);
      for (let i = 0; i < days(2); i++) sim.step();
      const chosen = sim.living.filter(who);
      if (subject) {
        for (const a of chosen) {
          const b = makeBelief(sim.beliefContext(), a, subject, outcome, null, 0.6, mode === 'do' ? 0.5 : -0.5);
          b.mode = mode;
          b.confidence = 0.7;
          a.beliefs.push(b);
        }
      }
      const seen = new WeakMap<Agent, unknown>();
      for (let i = 0; i < days(span); i++) {
        sim.step();
        for (const a of chosen) {
          if (!a.alive || !a.yesterday || seen.get(a) === a.yesterday) continue;
          seen.set(a, a.yesterday);
          if (subject && !a.beliefs.some((b) => b.subject === subject && b.confidence >= 0.3)) continue;
          const [x, n] = measure(a);
          arm.hit += x;
          arm.of += n;
        }
      }
    }
    return arm;
  };
  const rate = (a: Arm) => a.hit / Math.max(1, a.of);
  const show = (c: Arm, t: Arm) => `${c.hit}/${c.of} → ${t.hit}/${t.of}`;
  const hunter = (a: Agent) => knack(a, 'hunt') > 0;
  const twice = (a: Agent): [number, number] =>
    a.yesterday!.counts.hunt ? [(a.yesterday!.counts.hunt ?? 0) >= 2 ? 1 : 0, 1] : [0, 0];

  resetConductStats();
  const countRule = { t: 'count', activity: 'hunt', n: 2 } as Belief['subject'];
  const c0 = trial(hunter, null, 'storm', 'avoid', twice);
  const c1 = trial(hunter, countRule, 'storm', 'avoid', twice);
  check(
    'held "not twice in a day", hunters stop going out a second time',
    rate(c0) > 0 && rate(c1) <= rate(c0) * 0.3,
    `days with a second hunt ${show(c0, c1)}`,
  );
  check('and the refusal is seen: they set off, stop, and turn back', conductStats.balks > 0, `${conductStats.balks} balks`);

  const morning = (a: Agent): [number, number] => {
    const bouts = a.yesterday!.bouts.filter((b) => b.activity === 'hunt');
    return [bouts.filter((b) => b.daypart === 'morning').length, bouts.length];
  };
  resetConductStats();
  const hourRule = { t: 'all', terms: [{ t: 'act', activity: 'hunt' }, timeTerm('morning')] } as Belief['subject'];
  const h0 = trial(hunter, null, 'storm', 'avoid', morning);
  const h1 = trial(hunter, hourRule, 'storm', 'avoid', morning);
  check(
    'a rule about an hour is waited out, not obeyed by giving the work up',
    rate(h0) > 0 && rate(h1) <= rate(h0) * 0.4 && conductStats.waits > 0,
    `morning share of hunts ${show(h0, h1)}, ${conductStats.waits} waits`,
  );

  const firstHum = (a: Agent): [number, number] => [a.yesterday!.first === 'hum' ? 1 : 0, a.yesterday!.first ? 1 : 0];
  const f0 = trial(() => true, null, 'illness', 'prevent', firstHum, 8);
  const f1 = trial(() => true, { t: 'first', activity: 'hum' } as Belief['subject'], 'illness', 'prevent', firstHum, 8);
  check(
    'a rite kept "first thing" is what they do on waking',
    rate(f1) >= 0.5 && rate(f1) > rate(f0) * 3,
    `days begun with the hum ${show(f0, f1)}`,
  );

  resetConductStats();
  const preTask = { t: 'then', terms: [{ t: 'act', activity: 'whistle' }, { t: 'act', activity: 'hunt' }] } as Belief['subject'];
  trial(hunter, preTask, 'catch', 'do', () => [0, 0], 8);
  check(
    'a rite tied to the hunt is kept at the edge of the grounds before most hunts',
    conductStats.taskRiteChances > 0 && conductStats.taskRites >= conductStats.taskRiteChances * 0.5,
    `${conductStats.taskRites}/${conductStats.taskRiteChances} outings`,
  );

  const claps = (a: Agent): [number, number] => {
    const now = a.experience.activities.clap ?? 0;
    const prev = (a as Agent & { _claps?: number })._claps ?? now;
    (a as Agent & { _claps?: number })._claps = now;
    return [now - prev, 1];
  };
  const k0 = trial(() => true, null, 'rain', 'do', claps, 8);
  const k1 = trial(() => true, { t: 'act', activity: 'clap' } as Belief['subject'], 'rain', 'do', claps, 8);
  check(
    'believing an act works makes it more frequent (the loop that feeds coincidence)',
    rate(k1) >= rate(k0) * 2,
    `claps a day ${rate(k0).toFixed(2)} → ${rate(k1).toFixed(2)}`,
  );

  // Swept into the forbidden thing: a freeze, eyes on the sky, home.
  const sim = new Simulation(8201);
  for (let i = 0; i < days(1); i++) sim.step();
  const a = sim.living[0];
  a.traits.piety = 0.8;
  const rule = makeBelief(sim.beliefContext(), a, { t: 'act', activity: 'clap' }, 'storm', null, 0.6, -0.5);
  rule.mode = 'avoid';
  rule.confidence = 0.7;
  a.beliefs = [rule];
  perform(sim, a, 'clap', false);
  check(
    'doing what their own rule forbids stops them, and sends them home watching the sky',
    (a.stillUntil ?? 0) > sim.tick && a.feel?.kind === 'watch' && a.action === 'flee',
    `still ${(a.stillUntil ?? 0) - sim.tick} ticks, feel ${a.feel?.kind}, ${a.action}`,
  );
}

console.log(failures === 0 ? '\nAll checks passed.\n' : `\n${failures} check(s) failed.\n`);
process.exit(failures === 0 ? 0 : 1);
