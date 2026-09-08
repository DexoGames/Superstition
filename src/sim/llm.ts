import { ACTIVITIES, ACTIVITY_IDS } from './activities';
import { days } from './time';

import {
  EVENTS,
  type Agent,
  type Belief,
  type Deity,
  type EventKind,
  type ActivityId,
  type Religion,
  type Arc,
  type Structure,
  type WorldEvent,
} from './types';
import type { Simulation } from './sim';

const MODEL_RICH = 'claude-sonnet-5';
const MODEL_FAST = 'claude-haiku-4-5-20251001';

export interface LlmSettings {
  naming: boolean;
  testimony: boolean;
  sermons: boolean;
  scripture: boolean;
  budget: number;
}

export const DEFAULT_LLM_SETTINGS: LlmSettings = {
  naming: true,
  testimony: true,
  sermons: true,
  scripture: true,
  budget: 120,
};

interface Job {
  run: () => Promise<void>;
  label: string;
}

const SYSTEM = `You write for a simulation of how superstition and religion emerge in a small pre-literate village.
A player, acting as a god, controls the weather; the villagers form beliefs by associating whatever they happened to be doing with whatever happened next.

Voice: plain, concrete, a little unsettling. Earthy and physical, never whimsical, never fantasy-novel. These people are not stupid; they are reasoning correctly from bad evidence.
Never use the words "magic", "mystical", "ancient", "whimsical". Never explain the joke. Never break the fiction to mention simulations, players, or agents.

Always reply with a single JSON object and nothing else.`;

/**
 * The Claude layer. Everything here is optional: if there is no API key, or a
 * call fails, or the budget runs out, the simulation carries on and the
 * procedural fallbacks in names.ts cover the gap.
 */
export class LlmLayer {
  enabled = false;
  calls = 0;
  pending = 0;
  lastError: string | null = null;
  settings: LlmSettings = { ...DEFAULT_LLM_SETTINGS };

  private queue: Job[] = [];
  private running = false;
  private lastTestimony = -9999;
  private lastSermon = -9999;
  private lastScripture = -9999;
  private inflight = new Set<string>();

  constructor(private sim: Simulation) {}

  async probe(): Promise<void> {
    try {
      const res = await fetch('/api/claude/status');
      const data = (await res.json()) as { enabled?: boolean };
      this.enabled = Boolean(data.enabled);
    } catch {
      this.enabled = false;
    }
  }

  get budgetLeft(): number {
    return Math.max(0, this.settings.budget - this.calls);
  }

  private canSpend(): boolean {
    return this.enabled && this.budgetLeft > 0 && this.queue.length < 6;
  }

  private enqueue(label: string, key: string, run: () => Promise<void>): void {
    if (this.inflight.has(key)) return;
    this.inflight.add(key);
    this.queue.push({
      label,
      run: async () => {
        try {
          await run();
        } finally {
          this.inflight.delete(key);
        }
      },
    });
    void this.drain();
  }

  private async drain(): Promise<void> {
    if (this.running) return;
    this.running = true;
    while (this.queue.length) {
      const job = this.queue.shift()!;
      this.pending = this.queue.length + 1;
      try {
        await job.run();
      } catch (err) {
        this.lastError = `${job.label}: ${String(err)}`;
      }
      this.pending = this.queue.length;
      this.sim.bump();
    }
    this.running = false;
  }

  private async ask(model: string, prompt: string, maxTokens: number): Promise<Record<string, unknown> | null> {
    this.calls += 1;
    const res = await fetch('/api/claude', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        system: SYSTEM,
        messages: [{ role: 'user', content: prompt }],
      }),
    });
    if (!res.ok) {
      this.lastError = `HTTP ${res.status}`;
      // A missing or rejected key is not going to fix itself: switch the layer
      // off rather than spending the budget discovering that repeatedly.
      if (res.status === 401 || res.status === 403 || res.status === 503) {
        this.enabled = false;
        this.calls -= 1;
        this.lastError = res.status === 503 ? 'no API key' : 'API key rejected';
      }
      return null;
    }
    const data = (await res.json()) as { content?: { type: string; text?: string }[] };
    const text = (data.content ?? []).map((c) => c.text ?? '').join('');
    return extractJson(text);
  }

  // ---------------------------------------------------------------- naming

  nameDeity(deity: Deity, event: WorldEvent, founder: Agent): void {
    if (!this.settings.naming || !this.canSpend()) return;
    const domains = deity.domains.map((d) => EVENTS[d].label).join(', ');
    this.enqueue('nameDeity', `deity:${deity.id}`, async () => {
      const out = await this.ask(
        MODEL_RICH,
        `A villager called ${founder.name} has just decided that ${EVENTS[event.kind].phrase} because something wanted it to.
This is the first god anyone here has named. Its concerns so far: ${domains}.
The villager is ${describeTraits(founder)}.

Give this god a name in an invented language - two or three syllables, speakable, no apostrophes, not obviously derived from any real-world mythology.
Give it one epithet: a short phrase describing it by what it does, in the plain register these people would use, like "the Withholder" or "Who Looks Down".
Give a one-sentence description of what the villagers think it is - concrete, from their point of view, no hedging.

JSON: {"name": string, "epithet": string, "description": string}`,
        400,
      );
      if (!out) return;
      const name = str(out.name);
      if (name) {
        const old = deity.name;
        deity.name = name.slice(0, 24);
        for (const r of this.sim.religions.values()) {
          if (r.deityId === deity.id) r.name = r.name.replace(old, deity.name);
        }
      }
      const epithet = str(out.epithet);
      if (epithet) deity.epithets = [epithet.slice(0, 48), ...deity.epithets].slice(0, 4);
      deity.description = str(out.description);
      this.sim.note('faith', `They say of ${deity.name}: ${deity.epithets[0]}.`);
    });
  }

  nameReligion(religion: Religion, deity: Deity, doctrine: string[]): void {
    if (!this.settings.naming || !this.canSpend()) return;
    this.enqueue('nameReligion', `religion:${religion.id}`, async () => {
      const out = await this.ask(
        MODEL_RICH,
        `A group of ${religion.adherents.length} villagers have converged on the same rules and become a sect.
Their god: ${deity.name}, ${deity.epithets.join('; ')}.
What they actually believe, in their own words:
${doctrine.map((d) => `- ${d}`).join('\n') || '- (nothing agreed yet)'}
${religion.schismOf ? 'They have just broken away from an older sect, and are bitter about it.' : ''}

Name the sect. Short, plain, the kind of name people would actually use about themselves - no more than five words.
Write their creed: one or two sentences they would repeat to each other, built only out of what they believe above. It should sound like something worn smooth by repetition.

JSON: {"name": string, "creed": string}`,
        400,
      );
      if (!out) return;
      const name = str(out.name);
      if (name) religion.name = name.slice(0, 48);
      religion.creed = str(out.creed);
      if (religion.creed) this.sim.note('faith', `${religion.name}: "${religion.creed}"`);
    });
  }

  /** Places get named by what happened at them, not by what they are for. */
  nameStructure(structure: Structure, meaning: string): void {
    if (!this.settings.naming || !this.canSpend()) return;
    this.enqueue('nameStructure', `structure:${structure.id}`, async () => {
      const out = await this.ask(
        MODEL_RICH,
        `A village has just put something up on the ground.
What it is: ${structure.kind === 'cairn' ? 'a heap of stones where they gather' : structure.kind === 'ward' ? 'a marker set up where something bad struck' : structure.kind === 'decoy' ? 'a rough figure built far from where they live, meant to attract something bad away from them' : 'a patch of ground they have closed off and will not walk over'}.
Why: ${meaning}

Give it the name the villagers use for it. Two to four words, plain and physical, the way a place gets named by what happened there rather than by what it is for - "the Burnt Stones", "Where Ovel Fell", "the Quiet Acre".
No apostrophes unless a person's name needs one. Do not use the word "shrine", "sacred", "altar" or "totem".

JSON: {"name": string}`,
        200,
      );
      if (!out) return;
      const name = str(out.name);
      if (!name) return;
      structure.name = name.slice(0, 40);
      this.sim.note('faith', `They have started calling it ${structure.name}.`);
    });
  }

  /** The myth that accretes around somebody after they stop being a person. */
  mortalGod(deity: Deity, was: Agent, beliefs: string[]): void {
    if (!this.settings.naming || !this.canSpend()) return;
    this.enqueue('mortalGod', `mortal:${deity.id}`, async () => {
      const out = await this.ask(
        MODEL_RICH,
        [
          `${was.name} was a person in this village, and has just died.`,
          `Before dying, ${was.name} was ${describeTraits(was)}.`,
          'By the end, people were performing their rites in front of them rather than at the sky:',
          beliefs.slice(0, 4).map((b) => `- ${b}`).join(NEWLINE),
          '',
          `Now ${was.name} is dead and the name is still being used - but for something else.`,
          '',
          'Write one epithet for what the name now means. A short phrase in the plain register these people use, describing them by what they are held to do - "Who Went First", "the One the Fire Missed".',
          `Then write two sentences of what is now said about ${was.name}, as their grandchildren would say it - people who never met them. Compress it the way remembered people get compressed: one thing they did, one thing they are now held responsible for.`,
          'Do not use the words "legend", "myth", "divine" or "ascended". Keep the name exactly as it is.',
          '',
          'JSON: {"epithet": string, "description": string}',
        ].join(NEWLINE),
        500,
      );
      if (!out) return;
      const epithet = str(out.epithet);
      if (epithet) deity.epithets = [epithet.slice(0, 48), ...deity.epithets].slice(0, 4);
      deity.description = str(out.description);
      if (deity.description) this.sim.note('faith', `Of ${deity.name}, they say: ${deity.description}`);
    });
  }

  // ------------------------------------------------------------- testimony

  testimony(agent: Agent, belief: Belief, event: WorldEvent): void {
    if (!this.settings.testimony || !this.canSpend()) return;
    if (this.sim.tick - this.lastTestimony < days(1.1)) return;
    this.lastTestimony = this.sim.tick;

    const deity = belief.deityId ? this.sim.deities.get(belief.deityId) : null;
    this.enqueue('testimony', `testimony:${belief.id}`, async () => {
      const out = await this.ask(
        MODEL_FAST,
        `${agent.name} is ${describeTraits(agent)}.
Just now, ${EVENTS[event.kind].phrase}.
Shortly before that, ${agent.name} ${ACTIVITIES[agent.activity].verb}.
${agent.name} has concluded: ${this.sim.beliefLine(belief)}
${deity ? `They believe this was ${deity.name}, ${deity.epithets[0]}.` : 'They have not decided whether anything intended it.'}
${agent.beliefs.length > 1 ? `They already hold: ${agent.beliefs.filter((b) => b.id !== belief.id).slice(0, 3).map((b) => this.sim.beliefLine(b)).join(' ')}` : ''}

Write what ${agent.name} says about it, first person, one or two sentences. No quotation marks.
They are working it out as they speak. Do not have them doubt themselves - the reasoning feels obvious to them.

JSON: {"testimony": string}`,
        300,
      );
      if (!out) return;
      const text = str(out.testimony);
      if (!text) return;
      agent.testimony = { text, tick: this.sim.tick };
      agent.says = { text: truncate(text, 74), until: this.sim.tick + days(1.1) };
      this.sim.note('voice', `${agent.name}: "${text}"`);
    });
  }

  // --------------------------------------------------------------- sermons

  /**
   * The one path that writes back into the simulation. The prophet preaches, and
   * whatever they invent becomes a real belief that real agents act on - and that
   * the player then has to decide whether to reward.
   */
  sermon(religion: Religion, prophet: Agent, exemplar: Belief): void {
    if (!this.settings.sermons || !this.canSpend()) return;
    if (this.sim.tick - this.lastSermon < days(4.5)) return;
    this.lastSermon = this.sim.tick;

    const deity = this.sim.deities.get(religion.deityId);
    const recent = this.sim.chronicle
      .slice(-14)
      .filter((c) => c.kind === 'event' || c.kind === 'divine' || c.kind === 'life')
      .slice(-6)
      .map((c) => c.text);

    this.enqueue('sermon', `sermon:${religion.id}:${religion.ritesPerformed}`, async () => {
      const out = await this.ask(
        MODEL_RICH,
        `${prophet.name} speaks for ${religion.name}, ${religion.adherents.length} people who worship ${deity?.name ?? 'something unnamed'}${deity ? `, ${deity.epithets[0]}` : ''}.
${prophet.name} is ${describeTraits(prophet)}.
The rite they have just performed together: ${this.sim.beliefLine(exemplar)}, expecting ${EVENTS[exemplar.outcome].label.toLowerCase()}.
That expectation has been met ${exemplar.hits} times and disappointed ${exemplar.misses} times.
What the village has lived through lately:
${recent.map((r) => `- ${r}`).join('\n') || '- nothing worth remembering'}

Write what ${prophet.name} says to them after the rite. Two or three sentences, spoken aloud, no quotation marks.
If the rite has been failing, they must explain the failures without abandoning the rite - that is what a prophet is for.

Then add one new rule to the faith. Pick an activity from this list: ${ACTIVITY_IDS.join(', ')}.
Pick a consequence from this list: ${Object.keys(EVENTS).join(', ')}.
Choose "do" if keeping the rule brings the consequence, or "avoid" if breaking the rule invites it.
The rule must follow from what you had them say.

JSON: {"sermon": string, "activity": string, "outcome": string, "mode": "do" | "avoid", "why": string}`,
        700,
      );
      if (!out) return;

      const sermon = str(out.sermon);
      if (sermon) {
        religion.sermons.push({ tick: this.sim.tick, text: sermon, prophet: prophet.name });
        this.sim.note('voice', `${prophet.name} to ${religion.name}: "${sermon}"`);
      }

      const activity = out.activity as ActivityId;
      const outcome = out.outcome as EventKind;
      const mode = out.mode === 'avoid' ? 'avoid' : 'do';
      if (!ACTIVITY_IDS.includes(activity) || !(outcome in EVENTS)) return;

      this.sim.revealDoctrine(religion, prophet, activity, outcome, mode, str(out.why));
    });
  }

  // ----------------------------------------------------------------- saga

  /**
   * Narration of one sifted episode.
   *
   * The prompt carries the arc's own records *and* the saga written so far, so
   * what comes back is continuous with what came before rather than an isolated
   * vignette. This is the whole reason the sifter exists.
   */
  narrateArc(arc: Arc): void {
    if (!this.settings.scripture || !this.canSpend()) return;
    if (this.sim.tick - this.lastScripture < days(3.5)) return;
    this.lastScripture = this.sim.tick;

    const earlier = this.sim.saga
      .filter((a) => a.id !== arc.id)
      .slice(-5)
      .map((a) => `- ${a.title}: ${a.summary}`)
      .join(NEWLINE);

    const faiths = [...this.sim.religions.values()]
      .map((r) => `${r.name}, ${r.adherents.length} people${r.creed ? `, who say: ${r.creed}` : ''}`)
      .join(NEWLINE);

    this.enqueue('narrateArc', `arc:${arc.id}`, async () => {
      const out = await this.ask(
        MODEL_RICH,
        [
          'Something has happened in the village that is worth remembering.',
          '',
          'What happened, in order:',
          arc.records.map((r) => `- ${r.detail}`).join(NEWLINE) || `- ${arc.summary}`,
          '',
          `The shape of it: ${SHAPES[arc.pattern]}`,
          `In plain terms: ${arc.summary}`,
          '',
          earlier
            ? `What the village already remembers, oldest first:${NEWLINE}${earlier}`
            : 'Nothing has been remembered before this. This is the first thing.',
          '',
          faiths ? `Who believes what right now:${NEWLINE}${faiths}` : 'Nobody has organised into anything yet.',
          '',
          'Write how this will be remembered. Three to five short sentences, plain past tense.',
          'Refer back to what they already remember where it genuinely connects - a name that has come up before, a rule made earlier, a place that already meant something. Do not force a connection that is not there.',
          'Remember it the way people actually remember: the names survive, the causes get simplified, and the weather becomes a decision somebody made.',
          'No verse, no archaic English, no moral at the end.',
          '',
          'Give it a title of two to four words.',
          '',
          'JSON: {"title": string, "passage": string}',
        ].join(NEWLINE),
        700,
      );
      if (!out) return;
      const passage = str(out.passage);
      if (!passage) return;
      arc.passage = passage;
      const title = str(out.title);
      if (title) arc.title = title.slice(0, 60);
      this.sim.bump();
    });
  }
}

const NEWLINE = String.fromCharCode(10);

const SHAPES: Record<Arc['pattern'], string> = {
  martyr: 'somebody broke a rule and then something happened to them',
  vindication: 'one person was right, or at least was proved right, and the others came round',
  false_prophet: 'somebody was believed, and should not have been',
  heresy: 'a group decided the others had it wrong and left',
  apostasy: 'somebody stopped believing something they had held for a long time',
  long_silence: 'they keep doing it although it mostly does not work',
  ground_closed: 'a place came to mean something',
  decoy_answered: 'the thing they feared went where they had arranged for it to go',
  apotheosis: 'somebody died and their name went on being used for something else',
  feud: 'a quarrel about what something meant, which ended with somebody dead',
};


function describeTraits(agent: Agent): string {
  const t = agent.traits;
  const bits: string[] = [];
  bits.push(t.piety > 0.6 ? 'devout' : t.skepticism > 0.6 ? 'hard to convince' : 'ordinary');
  if (t.anxiety > 0.65) bits.push('frightened of most things');
  if (t.charisma > 0.65) bits.push('listened to');
  if (t.imagination > 0.65) bits.push('quick to see patterns');
  if (t.conformity > 0.7) bits.push('goes along with the group');
  return bits.join(', ');
}

function str(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function truncate(text: string, n: number): string {
  if (text.length <= n) return text;
  const cut = text.slice(0, n);
  const space = cut.lastIndexOf(' ');
  return `${(space > n * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** Models sometimes wrap JSON in prose or fences. Take the first object that parses. */
function extractJson(text: string): Record<string, unknown> | null {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidates = [fenced?.[1], text];
  for (const candidate of candidates) {
    if (!candidate) continue;
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start === -1 || end <= start) continue;
    try {
      const parsed = JSON.parse(candidate.slice(start, end + 1));
      if (parsed && typeof parsed === 'object') return parsed as Record<string, unknown>;
    } catch {
      /* try the next candidate */
    }
  }
  return null;
}
