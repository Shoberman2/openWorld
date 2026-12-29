// The work the public web demo shows. A web page cannot see anyone's computer, so nothing is asked of one: a few sample
// agents in sample projects go to work, take their steps and go home, on this clock, through the same code that shows
// the real ones in the app. Every place that lists them says they are samples.
import type { LocalIdeActivity, LocalIdeRun } from '../../../shared/types.ts';

/** `works`: seconds at work, then as long again at home. `from`: when it first sets out (null: not before you follow it). `title` and `says`: its task and its last words, for the bot. */
interface Sample { id: string; project: string; provider: string; model: string; title: string; says: string; steps: string[]; works: number; from: number | null; asks?: boolean }
const READ = 'Reading the files', LOOK = 'Looking through the files', EDIT = 'Editing the files', TEST = 'Running the tests', CHECK = 'Checking the code', PLAN = 'Planning the next steps', SCREEN = 'Checking the screen', BUILD = 'Building it';
export const SAMPLES: Sample[] = [
  { id: 'fix', project: 'Harbor App', provider: 'Claude Code', model: 'opus', title: 'Fix the sign-in bug', says: 'The session ended too early on phones. It is fixed, and there is a test for it.',
    steps: [READ, EDIT, TEST, CHECK], works: 150, from: null },
  { id: 'waitlist', project: 'Launch Site', provider: 'Codex', model: 'codex', title: 'Build the waitlist page', says: 'The form works. I am checking how it looks on a small screen.',
    steps: [LOOK, EDIT, TEST, SCREEN], works: 210, from: 0 },
  { id: 'bookings', project: 'Harbor App', provider: 'Gemini CLI', model: 'gemini', title: 'Show bookings in a calendar', says: 'Bookings show up by day now. The tests are next.',
    steps: [READ, EDIT, TEST, BUILD], works: 180, from: 4 },
  { id: 'plan', project: 'Field Notes', provider: 'Claude Code', model: 'sonnet', title: 'Plan the next release', says: 'Should offline notes be in this release, or in the one after?',
    steps: [READ, PLAN], works: 240, from: 9, asks: true },
  { id: 'price', project: 'Tide API', provider: 'Grok Build', model: 'grok', title: 'Speed up the price lookup', says: 'Prices are kept for a minute now, so most lookups are instant.',
    steps: [LOOK, EDIT, CHECK, TEST], works: 200, from: 16 },
];
/** How long one step takes, in seconds. */
const STEP = 7;
const idOf = (project: string) => `sample:${project}`;

export class DemoFeed {
  /** When each sample last set out, in seconds (absent: not yet). */
  private out = new Map<string, number>();
  constructor(private began: number) { for (const s of SAMPLES) if (s.from !== null) this.out.set(s.id, began + s.from); }

  /** Send one to work now, unless it is there already. Says whether it had to be sent. */
  start(id: string, now: number): boolean {
    const s = SAMPLES.find((x) => x.id === id);
    if (!s || this.phase(s, now).working) return false;
    this.out.set(id, now);
    return true;
  }
  private phase(s: Sample, now: number) {
    const out = this.out.get(s.id);
    if (out === undefined || now < out) return { working: false, for: 0, began: this.began, ended: this.began };
    const round = s.works * 2, turn = Math.floor((now - out) / round), t = now - out - turn * round;
    return { working: t < s.works, for: t, began: out + turn * round, ended: out + turn * round + s.works };
  }
  read(now: number): LocalIdeActivity {
    const active: LocalIdeRun[] = [], recent: LocalIdeRun[] = [];
    for (const s of SAMPLES) {
      const p = this.phase(s, now), iso = (t: number) => new Date(t * 1000).toISOString();
      // One of them stops halfway to ask something, so you see what that looks like.
      const asks = !!s.asks && p.working && p.for > s.works * .3;
      (p.working ? active : recent).push({ id: `sample:${s.id}:${p.began}`, residentId: s.id, sessionId: `sample:${s.id}`, projectId: idOf(s.project), title: s.title, provider: s.provider, model: s.model,
        doing: p.working && !asks ? s.steps[Math.floor(p.for / STEP) % s.steps.length] : undefined, startedAt: iso(p.began), status: asks ? 'waiting' : p.working ? 'running' : 'completed', finishedAt: p.working ? null : iso(p.ended) });
    }
    return { projects: [...new Set(SAMPLES.map((s) => s.project))].map((name) => ({ id: idOf(name), name })), active, recent, inbox: [] };
  }
}
export const demoFeed = new DemoFeed(Date.now() / 1000);
/** The sample an agent of the demo's city stands for. */
export const sampleOf = (agent: string) => SAMPLES.find((s) => `localide:${s.id}` === agent) ?? null;
