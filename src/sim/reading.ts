import { ACTIVITIES } from './activities';
import type { Meeting } from './interaction';
import type { Agent, ChronicleKind, Exchange, Field, StoryKind } from './types';

/**
 * Naming what happened, after it has happened.
 *
 * This module is downstream of everything. It takes a result the encounter
 * function has already produced and decides what to call it, so that the
 * chronicle has a sentence and the canvas has a colour. Nothing here is
 * consulted before an outcome, nothing here changes an outcome, and nothing here
 * makes its own reading more likely next time - which is the same discipline
 * story.ts keeps with its patterns, and for the same reason.
 *
 * The labels below are therefore not a taxonomy of interactions. They are a
 * taxonomy of *regions*, and the boundaries between them are as arbitrary as
 * the boundary between a hill and a mountain. Two encounters either side of one
 * of these lines were produced by the same arithmetic and differ only in degree.
 */

export type Reading =
  | 'nothing'
  | 'company'
  | 'agreement'
  | 'told'
  | 'convinced'
  | 'disputed'
  | 'quarrel'
  | 'faced_down'
  | 'seen_breaking'
  | 'turned_on';

export interface Report {
  reading: Reading;
  /** Which heading in the chronicle it belongs under. */
  noteKind: ChronicleKind;
  /** 0..1 how much this is worth saying out loud. */
  weight: number;
  /** The line for the chronicle, or null when it is not worth a line. */
  text: string | null;
  /** A structured record, when the sifter should be able to find this later. */
  story: { kind: StoryKind; detail: string; title?: string } | null;
  /** For the link drawn between them. */
  colour: string;
  kind: 'convert' | 'news' | 'quarrel';
}

/** How the pair of exchanges reads, once you know how it came out. */
export function readMeeting(
  meeting: Meeting,
  spread: boolean,
  clause: (belief: NonNullable<Meeting['forward']['offer']>) => string,
): Report {
  const { a, b, forward, reverse } = meeting;
  const f = forward.field;
  const r = reverse.field;
  const xf = forward.exchange;
  const xr = reverse.exchange;

  const contradiction = Math.max(f.contradiction, r.contradiction);
  const coercion = Math.max(xf.coercion, xr.coercion);
  const concession = Math.max(xf.concession, xr.concession);
  const lopsided = Math.abs(xf.concession - xr.concession);
  const witnessed = (forward.against === null && f.contradiction > 0.35) ||
    (reverse.against === null && r.contradiction > 0.35);

  // Ordered from the loudest reading down. A meeting gets the first name that
  // fits it; that is a presentation decision and nothing else depends on it.
  if (coercion > 0.06 && Math.max(a.pressure, b.pressure) > 0.35) {
    const under = a.pressure > b.pressure ? a : b;
    return {
      reading: 'turned_on',
      noteKind: 'schism',
      weight: 0.95,
      text: `They are standing closer round ${under.name} than anybody needs to.`,
      story: null,
      colour: '#8f3f38',
      kind: 'quarrel',
    };
  }

  if (witnessed) {
    const breaker = forward.against === null && f.contradiction > 0.35 ? b : a;
    const watcher = breaker === b ? a : b;
    return {
      reading: 'seen_breaking',
      noteKind: 'belief',
      weight: 0.75,
      text: `${watcher.name} sees ${breaker.name} ${ACTIVITIES[breaker.activity].verb}, which ${watcher.name} holds must not be done.`,
      // No story record. A deliberate transgression already writes one where it
      // happens; witnessing is not a second event, and recording it here once
      // per onlooker buried the sifter in duplicates of the same moment.
      story: null,
      colour: '#b4574a',
      kind: 'quarrel',
    };
  }

  if (spread && contradiction > 0.3) {
    const won = xf.concession > xr.concession ? a : b;
    const lost = won === a ? b : a;
    const idea = won === a ? forward.offer : reverse.offer;
    return {
      reading: 'convinced',
      noteKind: 'belief',
      weight: 0.85,
      text: idea
        ? `${lost.name} had been saying otherwise. ${won.name} says it plainer, and ${lost.name} comes round: ${clause(idea)}.`
        : `${won.name} talks ${lost.name} round.`,
      story: {
        kind: 'conversion',
        detail: `${won.name} argued ${lost.name} out of what ${lost.name} had held, and into ${idea ? clause(idea) : 'their own account of it'}.`,
      },
      colour: '#d9a441',
      kind: 'convert',
    };
  }

  if (spread) {
    const teller = xf.transmission > xr.transmission ? a : b;
    const heard = teller === a ? b : a;
    const idea = teller === a ? forward.offer : reverse.offer;
    return {
      reading: 'told',
      noteKind: 'belief',
      weight: 0.55,
      text: idea ? `${teller.name} tells ${heard.name}: ${clause(idea)}.` : null,
      story: {
        kind: 'conversion',
        detail: `${teller.name} brought ${heard.name} round.`,
      },
      colour: '#8fb3d9',
      kind: 'convert',
    };
  }

  if (contradiction > 0.3 && concession > 0.04) {
    const won = xf.concession > xr.concession ? a : b;
    const lost = won === a ? b : a;
    const idea = won === a ? forward.offer : reverse.offer;
    // A one-sided exchange reads as somebody being faced down; an even one reads
    // as a row. Same function, same inputs, different part of the distribution.
    const even = lopsided < concession * 0.4;
    return {
      reading: even ? 'quarrel' : 'faced_down',
      noteKind: 'belief',
      weight: even ? 0.8 : 0.7,
      text: even
        ? `${a.name} and ${b.name} fall out over it${idea ? `: whether ${clause(idea)}` : ''}. Neither gives much ground.`
        : `${won.name} has the better of ${lost.name} over it. ${lost.name} says less of it afterwards.`,
      story: {
        kind: 'quarrel',
        detail: idea
          ? `${a.name} and ${b.name} argued about whether ${clause(idea)}.`
          : `${a.name} and ${b.name} argued.`,
      },
      colour: '#b4574a',
      kind: 'quarrel',
    };
  }

  if (Math.max(xf.hardening, xr.hardening) > 0.12 && f.overlap > 0.3) {
    return {
      reading: 'agreement',
      noteKind: 'belief',
      weight: 0.3,
      text: null,
      story: null,
      colour: '#7f9c78',
      kind: 'convert',
    };
  }

  if (Math.max(xf.affinity, xr.affinity) > 0.2) {
    return { reading: 'company', noteKind: 'belief', weight: 0.15, text: null, story: null, colour: '#5c6672', kind: 'news' };
  }

  return { reading: 'nothing', noteKind: 'belief', weight: 0, text: null, story: null, colour: '#5c6672', kind: 'news' };
}

/**
 * A one-line reading of a single half-encounter, for the inspector. Same
 * discipline: describes, never decides.
 */
export function readHalf(field: Field, x: Exchange): string {
  const parts: string[] = [];
  if (x.transmission > 0.08) parts.push('pressing an idea');
  if (x.concession > 0.06) parts.push('giving ground');
  if (field.contradiction > 0.3) parts.push('flatly contradicted');
  if (x.enmity > 0.15) parts.push('taking offence');
  if (x.affinity > 0.25) parts.push('easy company');
  if (x.entrainment > 0.3) parts.push('inclined to join in');
  if (x.coercion > 0.02) parts.push('leaning on them');
  return parts.length ? parts.join(', ') : 'nothing much passing either way';
}

/** How somebody under collective pressure is described. Display only. */
export function readPressure(agent: Agent): string | null {
  if (agent.pressure < 0.2) return null;
  if (agent.pressure < 0.45) return 'people have started standing apart from them';
  if (agent.pressure < 0.7) return 'the village has begun to close around them';
  return 'they are not going to be left alone much longer';
}
