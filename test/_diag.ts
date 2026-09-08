import { Simulation } from '../src/sim/sim';
import { recordAction } from '../src/sim/beliefs';
import { activitiesIn } from '../src/sim/terms';
import { days } from '../src/sim/time';

// The noisy attribution trial, lifted from mechanisms.ts.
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
  for (let pairing = 0; pairing < 5; pairing++) {
    const before = new Set(agent.beliefs.map((b) => b.id));
    recordAction(sim.beliefContext(), agent, 'spin', [], sim.regionAt(agent.pos), [], false);
    sim.emit('lightning', { x: agent.pos.x + 4, y: agent.pos.y }, 3, 1, true);
    const born = agent.beliefs.find((b) => !before.has(b.id));
    if (born) {
      formed += 1;
      if (activitiesIn(born.subject).includes('spin')) named += 1;
      break;
    }
    for (let i = 0; i < days(0.02); i++) sim.step();
  }
}
console.log(`noisy: ${named}/${formed} = ${((named / formed) * 100).toFixed(0)}%`);

const sizes: number[] = [];
for (let seed = 20; seed < 32; seed++) {
  const sim = new Simulation(seed);
  for (let i = 0; i < days(70); i++) sim.step();
  sizes.push(sim.beliefCensus().length);
}
sizes.sort((a, b) => a - b);
const busiest = sizes[sizes.length - 1];
const mid = sizes.filter((n) => n > busiest * 0.06 && n < busiest * 0.85).length;
console.log(`spread: ${mid}/12 in between, ${sizes.join(' ')}`);
