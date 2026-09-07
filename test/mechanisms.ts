/**
 * Checks that the cognitive mechanisms are load-bearing rather than decorative.
 *
 *   npm test
 */
import { Simulation } from '../src/sim/sim';
import {
  confirmBelief,
  disconfirmBelief,
  makeBelief,
  recordAction,
  type BeliefContext,
} from '../src/sim/beliefs';
import { perform } from '../src/sim/agent';
import { decoyStruck, siteRadius } from '../src/sim/structures';
import { Rng, resetIds } from '../src/sim/rng';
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

// ---------------------------------------------------------------------------
console.log('\nDeterminism');
{
  const a = run(12345, 2000);
  resetIds();
  const b = run(12345, 2000);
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
      for (let i = 0; i < 60; i++) sim.step();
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
        recordAction(sim.beliefContext(), agent, 'spin', false);
        // Struck nearby rather than on top of them, so the trial is about belief
        // rather than about surviving five lightning bolts.
        sim.emit('lightning', { x: agent.pos.x + 4, y: agent.pos.y }, 3, 1, true);

        // Only count a belief this strike actually produced - the village keeps
        // having weather of its own, and those beliefs are not what is on trial.
        const born = agent.beliefs.find((b) => !before.has(b.id));
        if (born) {
          formed += 1;
          if (born.practice === 'spin') named += 1;
          break;
        }
        for (let i = 0; i < 4; i++) sim.step();
      }
    }
    return { named, formed };
  };

  const clean = trial(true);
  const noisy = trial(false);
  const CHANCE = 1 / 20; // twenty practices to choose between

  check('repeated coincidence produces a belief', noisy.formed > 35, `${noisy.formed}/60 trials`);
  check(
    'with nothing else in mind, it names the act that preceded the event',
    clean.formed > 0 && clean.named / clean.formed > 0.9,
    `${clean.named}/${clean.formed}`,
  );
  check(
    'amid competing acts, it still names it far above chance',
    noisy.formed > 0 && noisy.named / noisy.formed > 0.4,
    `${noisy.named}/${noisy.formed} = ${((noisy.named / noisy.formed) * 100).toFixed(0)}% vs ${(CHANCE * 100).toFixed(0)}% by chance`,
  );
}

// ---------------------------------------------------------------------------
console.log('\nTaboo formation');
{
  const sim = run(4242, 8000);
  const taboos = sim.beliefCensus().filter((c) => c.example.mode === 'avoid');
  check('bad outcomes become prohibitions, not rites', taboos.length > 0, `${taboos.length} taboos`);
  const rites = sim.beliefCensus().filter((c) => c.example.mode === 'do');
  check('good outcomes still become rites', rites.length > 0, `${rites.length} rites`);
}

// ---------------------------------------------------------------------------
console.log('\nPartial reinforcement extinction effect');
{
  const rng = new Rng(7);
  const ctx: BeliefContext = {
    tick: 0,
    rng,
    params: new Simulation(1).params,
    agents: [],
    deityNameOf: () => null,
    ensureDeity: () => null,
    note: () => {},
    entrenchmentOf: () => 0,
    onFormed: () => {},
  };

  const subject = (): Agent =>
    ({
      id: 'x',
      traits: { piety: 0.5, skepticism: 0.5, charisma: 0.5, anxiety: 0.5, imagination: 0.5, conformity: 0.5 },
      devotion: 0.5,
      mood: 0,
      beliefs: [],
    }) as unknown as Agent;

  const belief = (): Belief =>
    makeBelief(ctx, subject(), 'spin', 'rain', null, 0.6, 0.45);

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
  const ctx: BeliefContext = {
    tick: 0,
    rng,
    params: new Simulation(1).params,
    agents: [],
    deityNameOf: () => null,
    ensureDeity: () => null,
    note: () => {},
    entrenchmentOf: () => 0,
    onFormed: () => {},
  };
  const holder = {
    id: 'x',
    traits: { piety: 0.5, skepticism: 0.5, charisma: 0.5, anxiety: 0.5, imagination: 0.5, conformity: 0.5 },
    devotion: 0.5,
    mood: 0,
    beliefs: [],
  } as unknown as Agent;

  const b = makeBelief(ctx, holder, 'spin', 'rain', null, 0.9, 0.45);
  const start = b.confidence;
  for (let i = 0; i < 120; i++) disconfirmBelief(ctx, holder, b);
  check(
    'an unanswered belief decays',
    b.confidence < start * 0.5,
    `${start.toFixed(3)} -> ${b.confidence.toFixed(3)}`,
  );

  const zealot = { ...holder, traits: { ...holder.traits, piety: 0.95, skepticism: 0.02 } } as Agent;
  const z = makeBelief(ctx, zealot, 'spin', 'rain', null, 0.9, 0.45);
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
  const ctx: BeliefContext = {
    tick: 0,
    rng,
    params: new Simulation(1).params,
    agents: [],
    deityNameOf: () => null,
    ensureDeity: () => null,
    note: () => {},
    entrenchmentOf: () => 0,
    onFormed: () => {},
  };
  const holder = {
    id: 'x',
    traits: { piety: 0.5, skepticism: 0.5, charisma: 0.5, anxiety: 0.5, imagination: 0.5, conformity: 0.5 },
    devotion: 0.5,
    mood: 0,
    beliefs: [],
  } as unknown as Agent;

  const alone = makeBelief(ctx, holder, 'chant', 'rain', null, 0.6, 0.45);
  const watched = makeBelief(ctx, holder, 'chant', 'rain', null, 0.6, 0.45);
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
    for (let i = 0; i < 200; i++) sim.step();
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
    if (neighbours.some((n) => n.log.some((r) => r.practice === 'chant'))) pulled += 1;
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
    for (let i = 0; i < 600; i++) sim.step();
    const carrier = sim.living.find((a) => a.beliefs.length > 0);
    if (!carrier) continue;
    const belief = carrier.beliefs[0];
    const holdersBefore = sim.living.filter((a) =>
      a.beliefs.some((b) => b.lineage === belief.lineage),
    ).length;

    sim.carryNews(carrier, belief);
    for (let i = 0; i < 500 && carrier.alive; i++) sim.step();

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
    for (let t = 0; t < 14000; t++) sim.step();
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
  for (let t = 0; t < 4000; t++) sim.step();

  const believers = sim.living.slice(0, 6);
  const lineage = believers[0]?.beliefs[0]?.lineage;
  if (lineage) {
    // Plant a decoy for a feared outcome that these people already believe in.
    const belief = believers[0].beliefs[0];
    belief.mode = 'avoid';
    belief.outcome = 'lightning';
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
      practice: belief.practice,
      outcome: 'lightning',
      builtTick: sim.tick,
      lastTended: sim.tick,
      name: 'the figure',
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
    for (let t = 0; t < 20000; t++) sim.step();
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
  for (let t = 0; t < 3000; t++) sim.step();
  const victim = sim.living[0];

  sim.recordStory('transgression', {
    actor: victim.id,
    actorName: victim.name,
    detail: 'snapped a stick in two',
  });
  for (let t = 0; t < 100; t++) sim.step();
  // One bolt injures; two kill. The point is the sequence, not the survival odds.
  sim.emit('lightning', victim.pos, 2, 1, true);
  sim.emit('lightning', victim.pos, 2, 1, true);
  for (let t = 0; t < 400; t++) sim.step();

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
    for (let t = 0; t < 400; t++) sim.step();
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
    if (witness.beliefs.some((b) => b.aboutAgentId === star.id)) credited += 1;
  }

  check(
    'a person standing in it can become the explanation',
    credited > 3,
    `${credited}/${runs} witnesses credited the person rather than an act`,
  );

  // And a venerated person who dies leaves their name behind as a god.
  const sim = new Simulation(5);
  for (let t = 0; t < 1500; t++) sim.step();
  const saint = sim.living[0];
  for (const other of sim.living.slice(1, 8)) {
    other.beliefs.push({
      ...makeBelief(
        { tick: sim.tick, rng: sim.rng, params: sim.params, agents: sim.agents,
          deityNameOf: () => null, ensureDeity: () => null, note: () => {}, entrenchmentOf: () => 0, onFormed: () => {} },
        other, 'kneel', 'rainbow', null, 0.9, 0.8, saint.id,
      ),
      confidence: 0.8,
    });
  }
  for (let t = 0; t < 100; t++) sim.step();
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
    const ctx: BeliefContext = {
      tick: 0,
      rng,
      params: new Simulation(1).params,
      agents: [],
      deityNameOf: () => null,
      ensureDeity: () => null,
      note: () => {},
      entrenchmentOf: () => settled,
      onFormed: () => {},
    };
    const holder = {
      id: 'x',
      religionId: 'r',
      traits: { piety: 0.5, skepticism: 0.5, charisma: 0.5, anxiety: 0.5, imagination: 0.5, conformity: 0.5 },
      devotion: 0.5,
      mood: 0,
      beliefs: [],
    } as unknown as Agent;
    const belief = makeBelief(ctx, holder, 'chant', 'rain', null, 0.9, 0.45);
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

  // Entrenchment should actually accumulate in a running world.
  const sim = new Simulation(1);
  for (let t = 0; t < 24000; t++) sim.step();
  const oldest = [...sim.religions.values()].sort((a, b) => a.foundedTick - b.foundedTick)[0];
  check(
    'faiths settle as they age',
    Boolean(oldest) && oldest.entrenchment > 0.5,
    oldest ? `${oldest.name} at ${oldest.entrenchment.toFixed(2)}` : 'no sect formed',
  );

  // And hard times should shake them loose. This is the player's lever.
  if (oldest) {
    const before = oldest.entrenchment;
    // Enough to shake them, not enough to wipe them out - the interesting
    // outcome is a faith that survives and comes loose.
    for (let round = 0; round < 12; round++) {
      const where = sim.living[0]?.pos ?? { x: 24, y: 15 };
      sim.emit('blight', where, 12, 1, true);
      sim.emit('drought', where, 14, 1, true);
      for (let t = 0; t < 120; t++) sim.step();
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

console.log('\nEmergence over a long untouched run');
{
  const seeds = [1, 2, 3, 4];
  let withReligion = 0;
  let withDeity = 0;
  let withSchism = 0;
  let totalIdeas = 0;
  let spread = 0;

  for (const seed of seeds) {
    resetIds();
    const sim = run(seed, 14000);
    if (sim.religions.size > 0) withReligion += 1;
    if (sim.deities.size > 0) withDeity += 1;
    if ([...sim.religions.values()].some((r) => r.schismOf)) withSchism += 1;
    const census = sim.beliefCensus();
    totalIdeas += census.length;
    if (census.some((c) => c.holders > 2)) spread += 1;
    console.log(
      `    seed ${seed}: ${sim.living.length} alive, ${sim.deities.size} gods, ` +
        `${sim.religions.size} sects, ${census.length} ideas, ` +
        `top idea held by ${census[0]?.holders ?? 0}`,
    );
  }

  check('gods get invented', withDeity === seeds.length);
  check('congregations form', withReligion >= seeds.length - 1, `${withReligion}/${seeds.length} seeds`);
  check('ideas spread beyond the person who had them', spread === seeds.length);
  check('ideas stay diverse rather than collapsing to one', totalIdeas / seeds.length > 4);
  check('schisms happen at least sometimes', withSchism > 0, `${withSchism}/${seeds.length} seeds`);
}

console.log(failures === 0 ? '\nAll checks passed.\n' : `\n${failures} check(s) failed.\n`);
process.exit(failures === 0 ? 0 : 1);
