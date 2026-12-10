// Voice: press Speak, say it, and the city does it. A sentence the city knows (the view, the time, the weather,
// a place to go, a window to open) is done at once. Anything else goes to the Chairman, and his answer is read
// aloud. Hearing happens on this computer (voice/worker.ts); speaking uses the system's own voice.
import { theChair } from '../chat/chairName.ts';
import { prefs } from '../prefs.ts';
import { EXAMPLES, isNothing, understand, type Intent, type Known } from './commands.ts';
import { Ear, micProblem, type Take } from './ear.ts';
import type { FromWorker, ToWorker } from './worker.ts';

export type VoicePhase = 'idle' | 'starting' | 'listening' | 'thinking';
export interface VoiceState {
  phase: VoicePhase;
  /** The speech model is still arriving, 0..1. Null once it is here (or was never asked for). */
  loading: number | null;
  /** How loud the room is, 0..1, while listening. */
  level: number;
  /** A voice is being heard right now. */
  hearing: boolean;
  /** The reply is being read aloud. */
  talking: boolean;
  /** The microphone stays on between sentences. */
  keeping: boolean;
}
export interface Outcome {
  ok: boolean;
  /** A few words: what was done, or why it could not be. */
  say: string;
}
export interface VoiceHooks {
  known(): Known;
  run(intent: Intent): Promise<Outcome> | Outcome;
  /**
   * Words that are not a command: for the chat that is open, or for the Chairman when none is, or when he was
   * named ("Chairman, …"). Absent where there is no chat (the web demo).
   */
  ask?(text: string, chairman: boolean): void;
  /** Words for a new chat in one project. */
  askProject?(project: string, text: string): boolean;
  /** One line on screen. */
  note(html: string, ms?: number): void;
  track?(event: string, props: Record<string, string | number | boolean>): void;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

/** A reply as it should be spoken: no markup, no code, no addresses, and not all night. */
export function forSpeech(text: string, limit = 700): string {
  let s = text
    .replace(/```[\s\S]*?```/g, ' The code is in the chat. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, 'a link')
    .replace(/^\s*\|.*\|\s*$/gm, ' ')
    .replace(/^\s{0,3}(?:#{1,6}|[-*+]|\d+[.)])\s+/gm, '')
    .replace(/[*_~>#|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (s.length > limit) {
    const cut = s.slice(0, limit), stop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '));
    s = `${stop > limit / 2 ? cut.slice(0, stop + 1) : cut.slice(0, cut.lastIndexOf(' '))} The rest is in the chat.`;
  }
  return s;
}

/** Short stretches: some browsers cut a long one off in the middle. */
function stretches(text: string): string[] {
  const out: string[] = [];
  for (const sentence of text.match(/[^.!?]+[.!?]*\s*/g) ?? []) {
    const last = out[out.length - 1];
    if (last !== undefined && last.length + sentence.length <= 200) out[out.length - 1] = last + sentence;
    else out.push(sentence);
  }
  return out.map((s) => s.trim()).filter(Boolean);
}

/** The Chairman's voice: a good English one the system already has. */
function pickVoice(): SpeechSynthesisVoice | null {
  const all = speechSynthesis.getVoices().filter((v) => /^en\b/i.test(v.lang));
  if (!all.length) return null;
  const order = ['Daniel', 'Alex', 'Aaron', 'Arthur', 'Google UK English Male', 'Microsoft Guy', 'Microsoft David', 'Samantha'];
  const score = (v: SpeechSynthesisVoice) => {
    const at = order.findIndex((n) => v.name.startsWith(n));
    return (at < 0 ? order.length : at) * 2 - (/premium|enhanced|natural/i.test(v.name) ? 1 : 0) + (v.localService ? 0 : 0.5);
  };
  return all.sort((a, b) => score(a) - score(b))[0];
}

export class Voice {
  state: VoiceState = { phase: 'idle', loading: null, level: 0, hearing: false, talking: false, keeping: false };
  /** Which model is hearing and where it runs, once it is up; and the last thing it heard, with how long that took. */
  engine: { model: string; device: 'gpu' | 'cpu' } | null = null;
  last: { text: string; ms: number } | null = null;
  private listeners = new Set<(s: VoiceState) => void>();
  private worker: Worker | null = null;
  private ready: Promise<void> | null = null;
  private waiting = new Map<number, (text: string | null) => void>();
  private asked = 0;
  private ear: Ear | null = null;
  private take: Take | null = null;
  private turn = 0;
  private speech = 0;
  private speechTimer: ReturnType<typeof setTimeout> | undefined;
  private quiet: (() => void)[] = [];
  private levelAt = 0;

  constructor(private h: VoiceHooks) {
    // The list of voices arrives late in some browsers: ask early.
    try { speechSynthesis.getVoices(); } catch { /* no speech here */ }
  }

  static get supported() { return Ear.supported(); }

  on(fn: (s: VoiceState) => void) {
    this.listeners.add(fn);
    fn(this.state);
    return () => this.listeners.delete(fn);
  }

  private set(patch: Partial<VoiceState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((f) => f(this.state));
  }

  /**
   * The Speak button and its key. Off: start. One sentence at a time: a second press while you talk means
   * "that is all". Left on (keep listening), or at any other moment: turn the microphone off.
   */
  toggle() {
    const { phase, hearing, keeping } = this.state;
    if (phase === 'idle') void this.begin();
    else if (phase === 'listening' && hearing && !keeping && this.take) this.take.finish();
    else this.end();
  }

  /** Stop everything: the microphone and the talking. */
  stop() { this.end(); this.hush(); }

  private end() {
    this.turn++;
    this.take?.cancel();
    this.take = null;
    this.ear?.close();
    this.ear = null;
    // Nothing waits on a sentence that will not be used.
    for (const give of this.waiting.values()) give(null);
    this.waiting.clear();
    this.set({ phase: 'idle', level: 0, hearing: false, keeping: false });
  }

  /** Something broke while the microphone was on: say so, and turn it off. */
  private broke(e: unknown) {
    if (this.state.phase === 'idle') return;
    this.h.note(esc(this.problem(e)), 9000);
    this.end();
  }

  private async begin() {
    const turn = ++this.turn;
    this.hush();
    this.set({ phase: 'starting' });
    let ear: Ear;
    try { ear = await Ear.open(); } catch (e) {
      if (turn === this.turn) { this.set({ phase: 'idle' }); this.h.note(esc(micProblem(e)), 9000); this.h.track?.('voice_blocked', { why: (e as { name?: string })?.name ?? 'error' }); }
      return;
    }
    if (turn !== this.turn) { ear.close(); return; }
    this.ear = ear;
    ear.onLost = () => { if (turn === this.turn) { this.h.note('The microphone went away. Press Speak to try again.', 7000); this.end(); } };
    const keeping = prefs.voiceKeep;
    this.set({ keeping });
    this.h.track?.('voice_start', { keeping });
    try {
      // The model starts loading while you talk. If it cannot start, the microphone does not stay on for nothing.
      this.model().catch((e) => { if (turn === this.turn) this.broke(e); });
      while (turn === this.turn) {
        // Never listen to its own voice.
        while (this.state.talking) await this.spoken();
        if (turn !== this.turn) return;
        this.set({ phase: 'listening', level: 0, hearing: false });
        const take = ear.take({
          patience: keeping ? 0 : 8,
          level: (v) => { const now = performance.now(); if (now - this.levelAt > 60 || v === 0) { this.levelAt = now; this.set({ level: v }); } },
          speaking: () => this.set({ hearing: true }),
        });
        this.take = take;
        const audio = await take.done;
        if (turn !== this.turn) return;
        this.take = null;
        if (audio) {
          this.set({ phase: 'thinking', level: 0, hearing: false });
          // One sentence at a time: the microphone is closed while it is worked out, unless it was left on.
          if (!keeping) { ear.close(); this.ear = null; }
          await this.model();
          if (turn !== this.turn) return;
          const text = await this.hear(audio);
          if (turn !== this.turn) return;
          await this.act(text ?? '', keeping);
          if (turn !== this.turn) return;
        } else if (!keeping) this.h.note('I did not hear anything. Press Speak and try again.');
        if (!keeping || !prefs.voiceKeep) break;
      }
    } catch (e) {
      if (turn === this.turn) this.h.note(esc(this.problem(e)), 9000);
    } finally {
      if (turn === this.turn) this.end();
    }
  }

  private problem(e: unknown): string {
    const m = String((e as Error)?.message ?? e);
    if (/import|module|MIME/i.test(m)) return 'Voice is not in this build. Run "npm run speech", then build again.';
    if (/fetch|network|load/i.test(m)) return 'The speech model could not be downloaded. It needs the internet once, then it stays on this computer.';
    return `Speech could not start. ${m.slice(0, 160)}`;
  }

  /** The speech model: asked for on the first press, kept for the session, started again if it died. */
  private model(): Promise<void> {
    if (this.ready) return this.ready;
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    this.worker = worker;
    this.set({ loading: 0 });
    // Say what the wait is, once, when it is a real wait (the first time, while the model downloads).
    const slow = setTimeout(() => {
      if (this.state.loading !== null && this.state.loading < 0.9) this.h.note('Getting the speech model. This happens once. It runs on this computer, and nothing you say is sent anywhere.', 9000);
    }, 2500);
    let up = false;
    const ready = new Promise<void>((resolve, reject) => {
      const fail = (message: string) => {
        clearTimeout(slow);
        if (this.worker === worker) { this.worker = null; this.ready = null; this.engine = null; this.set({ loading: null }); }
        worker.terminate();
        const e = new Error(message);
        reject(e);
        // It was up and then died: whoever is talking to it finds out now, not at the next sentence.
        if (up) this.broke(e);
      };
      worker.onmessage = (ev: MessageEvent<FromWorker>) => {
        const m = ev.data;
        if (m.kind === 'progress') this.set({ loading: m.part });
        else if (m.kind === 'ready') { up = true; clearTimeout(slow); this.engine = { model: m.model, device: m.device }; this.set({ loading: null }); this.h.track?.('voice_ready', { model: m.model, device: m.device }); resolve(); }
        else if (m.kind === 'heard') { this.last = { text: m.text, ms: m.ms }; this.waiting.get(m.id)?.(m.text); this.waiting.delete(m.id); this.h.track?.('voice_heard', { ms: m.ms }); }
        else if (m.id !== undefined) { this.waiting.get(m.id)?.(null); this.waiting.delete(m.id); }
        else fail(m.message);
      };
      worker.onerror = (ev) => fail(ev.message || 'import failed');
    });
    this.ready = ready;
    // ?speech=cpu keeps the model off the graphics card: the way out when a driver misbehaves.
    worker.postMessage({ kind: 'load', base: new URL(`${import.meta.env.BASE_URL}speech/`, location.href).href, cpu: new URLSearchParams(location.search).get('speech') === 'cpu' } satisfies ToWorker);
    return ready;
  }

  /** One sentence to words. Null when the model is gone, or does not answer in a minute. */
  private hear(audio: Float32Array): Promise<string | null> {
    const worker = this.worker;
    if (!worker) return Promise.resolve(null);
    const id = ++this.asked;
    return new Promise((resolve) => {
      const late = setTimeout(() => { if (this.waiting.delete(id)) resolve(null); }, 60000);
      this.waiting.set(id, (text) => { clearTimeout(late); resolve(text); });
      worker.postMessage({ kind: 'hear', id, audio } satisfies ToWorker, [audio.buffer]);
    });
  }

  private async act(text: string, keeping: boolean) {
    // Left on at any point of this sentence (the setting may have changed while it was said) counts as left on.
    const open = keeping || prefs.voiceKeep;
    if (isNothing(text)) {
      if (!open) this.h.note('I did not catch that. Press Speak and try again.');
      return;
    }
    const heard = understand(text, this.h.known());
    const intent = heard.intent;
    if (intent?.do === 'deaf') { this.h.note('Stopped listening.'); this.end(); return; }
    if (intent?.do === 'quiet') { this.hush(); return; }
    if (intent?.do === 'help') {
      this.h.note(`<b>Try saying</b> ${EXAMPLES.map(esc).join(' · ')}${this.h.ask ? ` · or ask ${esc(theChair())} anything` : ''}`, 12000);
      this.say(`Try: ${EXAMPLES.slice(0, 3).join('. ')}.${this.h.ask ? ' Or ask me anything.' : ''}`);
      return;
    }
    if (intent && intent.do !== 'ask') {
      let out: Outcome;
      try { out = await this.h.run(intent); } catch { out = { ok: false, say: 'That did not work.' }; }
      this.h.note(`<b>${esc(text)}</b>${out.say ? ` · ${esc(out.say)}` : ''}`);
      if (out.say) this.say(out.say);
      this.h.track?.('voice_command', { do: intent.do, ok: out.ok });
      return;
    }
    // From here on the words are for a model. With the microphone left on, a room has other voices in it:
    // nothing reaches any model, in any chat, unless it was addressed to the Chairman by name.
    if (open && !heard.addressed) return;
    if (intent && intent.project !== null) {
      const ok = this.h.askProject?.(intent.project, intent.text) ?? false;
      this.h.note(ok ? `<b>${esc(intent.project)}</b> · ${esc(intent.text)}` : `<b>${esc(text)}</b> · Chats start in the app.`);
      if (ok) this.say(`Sent to ${intent.project}.`);
      this.h.track?.('voice_command', { do: 'ask', ok });
      return;
    }
    const words = intent ? intent.text : heard.text;
    if (!words) return;
    if (!this.h.ask) {
      this.h.note(`<b>${esc(text)}</b> · On this page, voice moves around the city and changes its time, weather and look. In the app, the Chairman answers everything else.`, 9000);
      return;
    }
    this.h.ask(words, heard.addressed || !!intent);
    this.h.track?.('voice_ask', { keeping: open });
  }

  /** An answer to what was asked aloud: read it. */
  reply(text: string) { this.say(forSpeech(text)); }

  /** Read something aloud (when spoken replies are on). */
  say(text: string) {
    if (!prefs.voiceReplies || prefs.muted || typeof speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined') return;
    const parts = stretches(text);
    if (!parts.length) return;
    // What was being said gives way, but whoever waits for quiet keeps waiting: this is not quiet.
    clearTimeout(this.speechTimer);
    try { speechSynthesis.cancel(); } catch { /* no speech here */ }
    const id = ++this.speech;
    // Left on, the microphone would hear this. Whatever it holds is dropped, mid-sentence or not, and it listens again after.
    if (this.state.keeping) this.take?.cancel();
    const voice = pickVoice();
    const over = () => {
      if (id !== this.speech) return;
      clearTimeout(this.speechTimer);
      this.set({ talking: false });
      this.quiet.splice(0).forEach((f) => f());
    };
    this.set({ talking: true });
    parts.forEach((part, i) => {
      const u = new SpeechSynthesisUtterance(part);
      if (voice) { u.voice = voice; u.lang = voice.lang; }
      u.rate = 1.02;
      u.pitch = 0.92;
      u.volume = Math.max(0.2, prefs.volume);
      if (i === parts.length - 1) { u.onend = over; u.onerror = over; }
      speechSynthesis.speak(u);
    });
    // A browser that never reports the end must not hold the microphone shut forever: after a generous wait
    // the talking is cut off, so that what the microphone hears next is not this.
    this.speechTimer = setTimeout(() => { if (id === this.speech) this.hush(); }, 6000 + text.length * 110);
  }

  /** Stop talking. */
  hush() {
    this.speech++;
    clearTimeout(this.speechTimer);
    try { speechSynthesis.cancel(); } catch { /* no speech here */ }
    if (this.state.talking) this.set({ talking: false });
    this.quiet.splice(0).forEach((f) => f());
  }

  private spoken(): Promise<void> {
    return this.state.talking ? new Promise((r) => { this.quiet.push(r); }) : Promise.resolve();
  }
}
