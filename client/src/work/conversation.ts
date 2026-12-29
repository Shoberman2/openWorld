// What the page knows of the talk with the bot: what was said, and whether the bot is at work, for this window or for another
// one. The server has the talk (server/bot.ts). A message has its number from the moment it is sent: when the answer is lost on
// its way, what came of it is looked up under that number. One that is not known to have arrived stays in the talk with the
// reason, and goes out again under the same number, so nothing is done twice. While private projects are hidden, or nobody can
// say whether they are, nothing of the talk comes into the page. talk.ts draws this.
import { BOT_MAX, isYes, plain, PRESSES, STOPPABLE, type BotDid, type BotLine, type BotNews, type BotOps, type BotReply, type BotState } from '../../../shared/bot.ts';
import type { Bot } from '../../../shared/botMind.ts';
import type { StudioPlace } from '../../../shared/studio.ts';

export interface ConversationHooks {
  /** A sentence for the city itself ("make it night"): what came of it. Null when it is none of those. */
  city(said: string): Promise<BotDid | null>;
  /** Go to a thread in its own app now. False: it is not there any more. */
  open(key: string): boolean;
  /** Operations: what of it is in view, which goes with a message, so that "this one" is understood there. And the way to something in it. */
  ops?: { place(): StudioPlace; show(place: StudioPlace): void };
  /** Whether private projects may be shown: '' when they may, 'unsure' while nobody can say. */
  hidden(): '' | 'hidden' | 'unsure';
  /** The bot itself, where there is no server to ask: the web demo. */
  alone?: Bot;
  /** Something is different: draw it. */
  changed(): void;
  /** Whether private projects may be shown is not what it was. (What is being written can say something of them too.) */
  veil?(): void;
  /** The numbers of the messages that are not known to have arrived, for when the page is loaded again. Never a word of them. */
  marks?: { read(): string[]; write(ids: string[]): void };
}
/** What came of a message, in words that can be read aloud. */
export interface Outcome { ok: boolean; say: string }
/** How a message was written. `last`: what the bot had said last when somebody began with it, since a yes is for that and nothing else. `after`: the same as the server knows it, for "it". `taken`: called once the words are in the talk or in `note`, and need not stand where they were written any more. */
export interface Written { last?: BotLine | null; after?: string; taken?(): void }
/** A message that is not known to have arrived. `why`: '' while it is on its way. */
interface Pending { line: BotLine; of?: string; after: string; why: string }

const BUSY = 'One moment, I am still on your last message.', GONE = 'OpenWorld does not answer. Start it again and send this once more: nothing is done twice.', LOST = 'That did not reach OpenWorld.', CAME = 'OpenWorld has your message, and does not answer now. What came of it is here once it is back.', OLD = 'That question is too old. Ask me again.', UNKNOWN = 'I do not know yet whether that arrived.';
const LOOK = 'Look at the thread before you say it again.', DOWN = `OpenWorld does not answer. Start it again. ${LOOK}`, ON = 'OpenWorld does not answer, so it could not be stopped from here.', STILL = 'I am still on that.', UNSAID = 'A message was on its way when private projects were hidden. It may not have arrived.', CLOSED = 'That session is not there any more.', SEVERAL = 'More than one is called that. Press the one you mean.', PRESSED = 'OpenWorld did not say whether that went through. Look in Operations before you press it again.', BEFORE = 'A message that you sent before this page was loaded again may not have arrived. If it is not in the talk, write it once more.';
const since = (said: string) => `Something else was said meanwhile, so I did not take “${said}” as an answer. Look at it, and write it again if you still mean it.`;
/** What is no command for the city goes nowhere then. */
const VEILED = { hidden: 'Private projects are hidden, so I cannot see your threads. Settings turns them back on.', unsure: 'I am checking whether private projects may be shown. Say it again in a moment.' };
const SECOND_THOUGHT = 'I stopped what I was at. Send this again if there is more in it than that.', LATE = 'It had gone out already when you said this. Look above, and send this again if it still counts.';
/** What is about to go out waits for a yes, because of something that was said. The words of that stay in the box. */
export const HELD = 'That waits for your yes now, in case this was about it. Send this again if it is something new.';
const nothing: Outcome = { ok: false, say: '' };
/** The page was answered, and the answer is no. */
class Refused extends Error { constructor(message: string, readonly status: number) { super(message); } }
const newId = () => (typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`);
/** What Operations offers, for who only hears it: a yes would press a button that nobody has read out. */
const heardOf = ({ buttons = [], there }: BotOps) => { const names = buttons.map((b) => b.label.replace(/[.?!]+$/, '')); return !names.length ? '' : names.length > 1 ? `${names.join(', or ')}?` : there ? `There is a button for that in the talk: ${names[0]}.` : `Say yes for this: ${names[0]}.`; };
/** (Who only hears it has to know what there is to pick, or that it waits.) */
const outcome = (l: BotLine): Outcome => ({ ok: !l.did?.some((d) => !d.ok), say: [l.text, l.which ? `${l.replies?.join(', or ')}?` : '', ...l.did?.map((d) => d.say) ?? [], l.ask ? 'I wait for your yes in the talk.' : '', l.ops ? heardOf(l.ops) : ''].filter(Boolean).join(' ') });
/** How many characters it is over what the bot takes. */
export const tooMuch = (text: string) => Math.max(0, text.trim().length - BOT_MAX);
export const tooLong = (over: number) => `That is ${over.toLocaleString('en-US')} ${over === 1 ? 'character' : 'characters'} too long. The most is ${BOT_MAX.toLocaleString('en-US')}.`;
const YES = /^(?:yes|yep|yeah|yup|sure|ok|okay|do it|do that|go ahead|go for it|confirm|confirmed|approve it|please do|yes please)$/, NO = /^(?:no|nope|no thanks|do not|don t|leave it|never mind|nevermind|cancel|stop|forget it)$/;
/**
 * What is typed or said while the bot is at work, part by part. In front of what counts there can be courtesy and calm words (BEFORE_IT), as in one breath nobody says a comma:
 * "no worries just cancel it". GOES: "don't stop". HALT: nothing but a stop, as its Stop button is. SECOND: it begins like a stop or a second thought ("stop the login one").
 * WITHIN: it ends like one, or says that it was wrong ("I think you should stop that", "that is not what I meant"). What begins like an order to an agent (ORDER) is one all the same.
 */
const AFTER = '(?:it|this|that|please|now|right now|right away|immediately|at once|yet|for now|thanks|thank you)', PAUSE = '(?:a|one) (?:second|sec|moment|minute)';
const POLITE = '(?:oh|please|sorry|hey|hm+|um+|uh+|ok|okay|well|so|just|actually|chairman|operator|you|(?:can|could|would|will) (?:you|we)(?: please)?|i said)', CALM = '(?:(?:do not|don t|dont|no) worr(?:y|ies)(?: about (?:it|that|this|anything))?|(?:it is|that is|it s|that s) (?:fine|ok|okay|all right)|no problem)';
const BEFORE_IT = new RegExp(`^(?:(?:${POLITE}|${CALM})(?: |$))+`), NEUTRAL = new RegExp(`^(?:${AFTER}(?: |$))*$`), GOES = /^(?:(?:no|wait) )*(?:do not|don t|dont|never|not|no need to)(?: you)?(?: dare)? (?:stop|cancel|undo|abort|halt|wait|hold|forget)\b(?: (?:it|that|this)\b)? ?/;
const TAKEN = '(?:ignore|disregard|skip|drop) (?:it|that|this)|(?:i )?take (?:it|that) back|call (?:it|that) off|hold (?:on|it|off|up)|hang on|never ?mind|forget (?:it|that)|scratch that|leave it', ONE = '(?:one|thread|agent|chat|project|message|order|thing)';
const HALT = new RegExp(`^(?:(?:no|wait|stop|oops|whoops) )*(?:stop|cancel|undo|abort|halt|wait|no|nope|nah|nvm|oops|whoops|${PAUSE}|${TAKEN}|not (?:that|this|it|yet|now)|(?:the )?wrong ${ONE}|(?:do not|don t|dont)(?: (?:send|do|start|tell|say|pass)(?: (?:it|that|this|him|her|them|anything))?(?: on)?)?)(?: (?:${AFTER}|${PAUSE}|no|wait|stop))*$`);
const SECOND = /^(?:stop|cancel|undo|abort|halt|wait|no|nope|nah|nvm|oops|whoops|hold|hang on|never ?mind|forget|scratch|ignore|disregard|not|do not|don t|dont|start over|(?:i )?take (?:it|that) back|(?:the )?wrong)\b/, ORDER = /^(?:tell|ask|start(?! over\b)|begin|open|message|launch|run|show)\b/;
const WITHIN = new RegExp(`\\b(?:(?:stop|cancel|undo|abort|halt|wait|${TAKEN}|(?:do not|don t|dont) (?:send|do) (?:it|that|this))(?: (?:${AFTER}|everything|(?:the|that|this|my|your)(?: last)? ${ONE}))*$|not what i (?:mean|meant|want|wanted|said)\\b|did(?: not|n t|nt) (?:mean|want) (?:that|this|it|to)\\b|(?:a|by|my) mistake\\b|changed my mind\\b|second thoughts?\\b|let(?: us|s| s) not\\b|^(?:that|this|it)(?: is| s| was)(?: the)? wrong\\b)`);
/**
 * '': it goes on. 'halt': a stop, and nothing else. 'second': a stop with more in it. Then nothing goes out either, and the words stay in the box. The last part that says so counts:
 * "no, don't stop", "don't wait, cancel it". `soon`: something is about to go out, and it is shown that it can still be stopped. Any word can be about that then ("the cart one", "in staging
 * only", "ask me first"), and no list has all of them. So everything but a clear yes is a 'hold': it waits for a yes.
 */
export function isHalt(text: string, soon = false): '' | 'halt' | 'second' | 'hold' {
  let stop = false, more = false;
  // (What is long says it at the beginning or at the end.)
  for (const part of (text.length > 600 ? `${text.slice(0, 300)}. ${text.slice(-300)}` : text).split(/[,.;:!?\n—–]+|\s-+\s|\b(?:and|but|then)\b/i)) {
    let like = plain(part).replace(BEFORE_IT, '');
    // ("Don't wait cancel it": what stands behind that counts as well.)
    for (let goes = GOES.exec(like); goes; goes = GOES.exec(like)) { stop = false; like = like.slice(goes[0].length).replace(BEFORE_IT, ''); }
    if (NEUTRAL.test(like)) continue;
    if (HALT.test(like)) stop = true; else { more = true; if (SECOND.test(like) || !ORDER.test(like) && WITHIN.test(like)) stop = true; }
  }
  return stop ? more ? 'second' : 'halt' : soon && !isYes(text) ? 'hold' : '';
}
const CLEAR = /^(?:clear(?: (?:this|the|our))?(?: (?:chat|talk|conversation))?|start over|new chat|forget (?:it all|everything))[.!]?$/i;

/**
 * In milliseconds. `silence`: this long without a sign of life is a lost connection (the server gives one every ten seconds).
 * `look` and `retry`: how soon it is asked again whether an answer is there, or whether anybody is. `whole`: nobody waits longer
 * than this for one answer. It is seen like something of another window then, and comes in when it is there. `city`: the same for
 * what the city does by itself.
 */
const PACE = { silence: 35_000, look: 900, retry: 800, whole: 360_000, city: 30_000 };
const wait = (ms: number) => new Promise((ok) => { setTimeout(ok, ms); });

/**
 * `said`: a message, and `of` the line that offered it as a name to pick. `after`: the last line of the bot when somebody began to
 * write it: when that is another one by now, "it" can be another thread. `beyond`: and something else stood on the screen below that. `until`: nobody waits longer for it. `did`: what the answer has for this window to do is
 * done, or was begun. `quit`: you stopped it, so this window does nothing more for it, whether the bot heard that (`stopped`) or not.
 * `stopping`: whether that got through, once it is known. `letGo`: ends the wait for the city.
 */
interface Own { id: string; said: string; of?: string; after?: string; beyond: boolean; until: number; stopper: AbortController; stopped: boolean; stopping?: Promise<boolean>; quit: boolean; did: boolean; letGo?(): void }

export class Conversation {
  lines: BotLine[] = [];
  /** What it is doing, the last one now. */
  steps: string[] = [];
  /** What stands in `note`, and the question that it is about: it goes with that. `to`: the message that it is about, until what came of that is there. */
  private noted: { why: string; of: string; to?: string } = { why: '', of: '' };
  /** One sentence about what was just tried, under everything. */
  get note() { return this.noted.why; }
  set note(why: string) { this.noted = { why, of: '' }; }
  /** What is being done for this window. */
  private own: Own | null = null;
  /** What it is at for another window, or for this one before it was loaded again. */
  private other: { id: string; step: string } | null = null;
  /** The server says that private projects are hidden. */
  private told = false;
  /** Whether they were the last time this looked. */
  private was: '' | 'hidden' | 'unsure' = '';
  /** The messages of this window that are not known to have arrived, by their numbers. */
  private pending = new Map<string, Pending>();
  /** The numbers of the ones that this window sent before it was loaded again. Their words are not here any more. */
  private before: string[];
  /** What the city did for an answer. The server does not know of that. */
  private also = new Map<string, BotDid[]>();
  /** Lines that are only here: said to the city, or by the page. */
  private local = new Set<string>();
  /** Reads of the talk, as they were asked for: one that was overtaken does not count. */
  private asked = 0;
  /** The newest read that said something, and the last one from before private projects were hidden or shown. */
  private heard = 0;
  private from = 0;
  /** Reads that are on their way. */
  private reading = 0;
  /** So many reads in a row were not answered. */
  private misses = 0;
  /** Something changed while this window was at work itself. */
  private missed = false;
  private again: ReturnType<typeof setTimeout> | undefined;

  constructor(private h: ConversationHooks, private pace = PACE) { this.before = h.marks?.read() ?? []; }
  private mark() { this.h.marks?.write([...this.before, ...this.pending.keys()]); }

  get busy() { return !!(this.own ?? this.other); }
  /** (That the server said so counts for more than a doubt.) */
  get veiled(): '' | 'hidden' | 'unsure' { return this.told ? 'hidden' : this.h.hidden(); }

  // ---------- the talk as the server has it ----------

  private async ask<T>(method: string, path: string, body?: unknown, within = 8000): Promise<T> {
    const res = await fetch(path, { method, signal: AbortSignal.timeout(within), headers: body === undefined ? undefined : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const out = await res.json() as T & { error?: string };
    if (!res.ok) throw new Refused(out?.error || 'That did not work.', res.status);
    return out;
  }
  /** Null: nobody answered, or not with a talk. */
  private async read(open = false): Promise<BotState | null> {
    try {
      const state = await this.ask<BotState>('GET', open ? '/api/bot?open=1' : '/api/bot');
      return Array.isArray(state?.lines) && typeof state.hidden === 'boolean' ? state : null;
    } catch { return null; }
  }
  private take(state: BotState) {
    this.told = state.hidden;
    // (Drawn at once: what was shown before must not stand there until somebody looks.)
    if (this.turned()) { this.begone(); this.h.changed(); }
    if (this.veiled) return;
    const there = new Set(state.lines.map((l) => l.id)), had = this.lines.filter((l) => !this.local.has(l.id) && !this.pending.has(l.id));
    // Somebody started over in another window. What only this one had was a part of that talk too.
    if (had.length && !had.some((l) => there.has(l.id))) this.local.clear();
    for (const [id, p] of this.pending) if (there.has(id)) this.pending.delete(id); else if (id !== this.own?.id) p.why = state.busy !== null && p.why && ![GONE, LOST, UNKNOWN].includes(p.why) ? p.why : LOST;
    // (Somebody answers now, and what came of it is in there.)
    if ([CAME, DOWN, ON].includes(this.note) || (this.note === BUSY && state.busy === null) || (this.noted.of && !state.lines.some((l, i) => l.ask?.id === this.noted.of || (l.id === this.noted.of && i === state.lines.length - 1)))) this.note = '';
    // (Somebody started over: the message that it is about is gone.)
    if (this.noted.to && state.busy === null && !there.has(this.noted.to)) this.note = '';
    if (this.before.some((id) => !there.has(id))) this.note = BEFORE;
    this.before = [];
    this.mark();
    this.lines = [...state.lines.map((l) => (this.also.has(l.id) ? { ...l, did: [...l.did ?? [], ...this.also.get(l.id)!] } : l)), ...this.lines.filter((l) => this.local.has(l.id) && !there.has(l.id)), ...[...this.pending.values()].map((p) => p.line)].sort((a, b) => a.at.localeCompare(b.at));
    this.other = state.busy === null ? null : { id: state.id ?? '', step: state.busy };
    this.tie();
    if (!this.own) this.steps = this.other?.step ? [this.other.step] : [];
  }
  /** Look again what was said, for a window that shows it. `open`: it was just opened. */
  async load(open = false): Promise<void> {
    if (this.h.alone) return;
    if (this.own) { this.missed = true; return; }
    const n = ++this.asked;
    this.reading++;
    const state = await this.read(open);
    this.reading--;
    // (That they are hidden counts all the same when it was asked once more since: that one may never be answered. They can be shown again by now, and that is asked below.)
    const old = n !== this.asked;
    if (old && !(state?.hidden && n > this.heard && n > this.from)) return;
    if (state) this.heard = n;
    this.misses = state ? 0 : this.misses + 1;
    const { from } = this;
    if (state) this.take(state);
    // Nobody is there any more. (It is looked at again when the connection is back.)
    else if (this.misses >= 5) { this.other = null; this.steps = []; }
    this.h.changed();
    // (Only when they were not hidden before: what was asked for since does not count any more then.)
    if (old) { if (this.from !== from) void this.load(); return; }
    // It is at work for somebody else: this sees the end of that also when nobody tells it.
    clearTimeout(this.again);
    // (And that they are shown again is not missed, when it was asked and nobody answered.)
    if (this.other || !state && this.told && this.misses < 5) this.again = setTimeout(() => void this.load(), this.pace.look * 1.5);
  }
  /** Whether private projects may be shown is not what it was when this was asked last. */
  private turned() {
    const now = this.veiled, turned = now !== this.was;
    this.was = now;
    return turned;
  }
  /** Private projects were hidden, or are shown again: nothing that was said before that stays in the page, and nothing that is still on its way comes in. */
  look() { if (this.turned()) { this.begone(); if (!this.was) void this.load(); } }
  private drop() { this.lines = []; this.steps = []; this.note = ''; this.also.clear(); this.local.clear(); }
  /** The talk was opened. What was said to the city while private projects are hidden is not kept for the next time. */
  opened() { this.look(); const { note } = this; if (this.veiled && !this.own) this.drop(); this.note = note === UNSAID || note === BEFORE ? note : ''; }
  /** As if the page was new. What is being done goes on without it, unless private projects are hidden: then the server ends it. */
  forget() { this.was = this.veiled; this.begone(); }
  private begone() {
    const own = this.own, unsaid = this.note === UNSAID || this.veiled === 'hidden' && this.pending.size + this.before.length > 0;
    own?.stopper.abort();
    this.own = this.other = null;
    this.from = this.asked++;
    this.missed = false;
    clearTimeout(this.again);
    this.drop();
    own?.letGo?.();
    // While nobody can say whether private projects may be shown, what may not have arrived is kept, and is there again as soon as they may. Once they are hidden, no word of it stays here, and that is said.
    if (this.veiled === 'hidden') { this.pending.clear(); this.before = []; }
    for (const p of this.pending.values()) p.why ||= UNKNOWN;
    if (!this.veiled) this.lines = [...this.pending.values()].map((p) => p.line);
    this.mark();
    if (unsaid) this.note = UNSAID;
    this.h.veil?.();
  }

  // ---------- one thing for this window ----------

  /** Whether this window is still at this. What was hidden meanwhile is out of the page at once, and not only when it is drawn the next time. */
  private still(own: Own): boolean { const { was } = this; this.look(); if (this.was !== was) this.h.changed(); return this.own === own; }
  private begin(id: string, said = '', of?: string, after?: string): Own {
    clearTimeout(this.again);
    // What is on its way by now is older than what is being done here, and is asked for once more after that.
    this.asked++;
    if (this.reading) this.missed = true;
    this.other = null;
    this.steps = [];
    this.note = '';
    return this.own = { id, said, of, after, beyond: this.beyond, until: Date.now() + this.pace.whole, stopper: new AbortController(), stopped: false, quit: false, did: false };
  }
  private end(own: Own) {
    if (this.own !== own) return;
    this.own = null;
    this.steps = [];
    this.h.changed();
    // Another window did something meanwhile, or this one lost sight of the server.
    if (this.missed || this.other) { this.missed = false; void this.load(); }
  }
  /** (One that is not known to have arrived stays, however much was said since.) */
  private put(...more: BotLine[]) { const all = [...this.lines, ...more]; this.lines = all.filter((l, i) => i >= all.length - 200 || this.pending.has(l.id)); }
  /** A line of this window's own: it is not on the server, so it stays only here. */
  private mine(from: BotLine['from'], text: string): BotLine { const line: BotLine = { id: newId(), from, at: new Date().toISOString(), text }; this.local.add(line.id); return line; }
  /** It is not known to have arrived: it stays in the talk with the reason, and can be sent again. (One that did arrive needs no more than its answer.) */
  private miss(own: Own, why: string): Outcome { const p = this.pending.get(own.id); if (p) p.why = why; else this.note = why = CAME; return { ok: false, say: why }; }
  /** What the city does with a sentence. Nobody waits for that once it was stopped, or for ever. */
  private async inCity(own: Own, said: string): Promise<BotDid | null> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const enough = new Promise<BotDid>((done) => {
      own.letGo = () => done({ ok: false, say: 'I stopped waiting for the city. It may still do that.' });
      timer = setTimeout(() => done({ ok: false, say: 'The city takes too long with that. Look what became of it before you say it again.' }), Math.max(0, Math.min(this.pace.city, own.until - Date.now())));
    });
    try { return await Promise.race([this.h.city(said), enough]); } finally { clearTimeout(timer); own.letGo = undefined; }
  }
  /** What an answer has for this window to do: go to a thread, and tell the city something. Once, and only in the window that asked. */
  private async does(own: Own, line: BotLine): Promise<Outcome> {
    const done: BotDid[] = [], add = (did: BotDid) => {
      done.push(did);
      this.also.set(line.id, done);
      this.lines = this.lines.map((l) => (l.id === line.id ? { ...line, did: [...line.did ?? [], ...done] } : l));
      this.h.changed();
      return outcome({ ...line, did: [...line.did ?? [], ...done] });
    };
    if (own.did) return outcome(line);
    own.did = true;
    if (own.quit) return line.open || line.city?.length ? add({ ok: false, say: 'You stopped me before I did that.' }) : outcome(line);
    const gone = !!line.open && !this.h.open(line.open);
    if (gone) this.note = CLOSED;
    if (line.ops?.open) this.h.ops?.show(line.ops.open);
    for (const command of line.city ?? []) {
      const did = await this.inCity(own, command).catch(() => null) ?? { ok: false, say: `The city cannot do that: “${command}”.` };
      if (this.own !== own) return nothing;
      add(did);
      // (What it says of a stop is there as well.)
      if (own.quit) break;
    }
    const all = outcome({ ...line, did: [...line.did ?? [], ...done] });
    return gone ? { ok: false, say: `${all.say} ${CLOSED}` } : all;
  }

  /** The last thing the bot said here. */
  get last(): BotLine | undefined { return this.lines.filter((l) => l.from === 'bot').at(-1); }
  /** Something was said here after the last line that the server knows, by the city or by the page. A yes can be one to that. */
  private get beyond(): boolean { return !!this.last && this.local.has(this.last.id); }
  /** The last one of these that the server knows as well. */
  get after(): string { return this.lines.filter((l) => l.from === 'bot' && !this.local.has(l.id)).at(-1)?.id ?? ''; }
  /** What was typed is an answer to that: a name that it offered, or a yes or a no. (That is only one while nothing came after the question, but for what did not arrive.) */
  private meant(said: string, last: BotLine | null | undefined, now = true): { name: string; of: string } | { yes: boolean; line: BotLine } | 'several' | null {
    const like = plain(said);
    if (last?.which) {
      const names = last.replies ?? [], same = names.includes(said) ? [said] : names.filter((name) => plain(name) === like);
      return same.length === 1 ? { name: same[0], of: last.id } : same.length ? 'several' : null;
    }
    if (last?.ask && (!now || last === this.lines.filter((l) => !this.pending.has(l.id)).at(-1))) for (const yes of [true, false]) if ((yes ? YES : NO).test(like) || (yes && PRESSES.test(said)) || like === plain(yes ? last.ask.yes : last.ask.no)) return yes && /[?？]/.test(said) ? null : { yes, line: last };
    return null;
  }
  /** Why a message has not arrived. '' for one that did, or is on its way. */
  why(id: string): string { return this.pending.get(id)?.why ?? ''; }
  /** Once more, under its number. */
  async resend(id: string): Promise<Outcome> {
    const p = this.pending.get(id);
    this.look();
    return !p?.why || this.busy || this.veiled ? nothing : this.go(p.line.text, p.of, id, { after: p.after });
  }
  /** What these words are while it is at work: a stop, or something that can be about what is about to go out. '' for all others: they stay where they were written. */
  meanwhile(text: string) { return isHalt(text, !!this.steps.at(-1)?.startsWith(STOPPABLE)); }
  /**
   * Say something. Comes back when all of it is done. `of`: it is one of the names that this line offered, so it is that one, and no
   * command. What is not taken (`how.taken`) stays where it was written, and `note` says why.
   */
  async say(text: string, of?: string, how: Written = {}): Promise<Outcome> {
    let said = text.trim();
    this.look();
    if (!said) return nothing;
    if (this.busy) {
      const halt = of ? '' : this.meanwhile(said), { id } = this.own ?? this.other ?? {};
      if (halt === 'hold') { const held = await this.hold(); return held ? this.while(id, HELD) : { ok: false, say: held === null ? this.note : BUSY }; }
      if (!halt) return { ok: false, say: BUSY };
      if (!await this.stop()) return { ok: false, say: this.note };
      if (halt === 'second') return this.while(id, SECOND_THOUGHT);
      how.taken?.();
      return { ok: true, say: 'Stopping.' };
    }
    if (tooMuch(said)) return this.not(tooLong(tooMuch(said)));
    // Hidden just now: no answer to what was said before counts, not even as a command, and no word of it comes back into the page.
    if (!of && this.veiled && this.meant(said, how.last, false)) { how.taken?.(); return this.not(VEILED[this.veiled]); }
    if (!of && !this.veiled) {
      const meant = this.meant(said, this.last), key = (m: typeof meant) => (m === null || m === 'several' ? m : JSON.stringify('line' in m ? [m.line.ask!.id, m.yes] : [m.of, m.name]));
      // An answer to another question than the one that is there now, or to none. (That one can have been answered in another window, or be gone with the whole talk.)
      if (how.last !== undefined && key(this.meant(said, how.last, false)) !== key(meant)) { how.taken?.(); return this.not(since(said)); }
      if (meant === 'several') { this.not(SEVERAL); this.about(SEVERAL, this.last!.id); return { ok: false, say: SEVERAL }; }
      if (meant && 'line' in meant) { how.taken?.(); await this.answer(meant.line, meant.yes); const now = this.lines.find((l) => l.id === meant.line.id); return this.note ? { ok: false, say: this.note } : now ? outcome(now) : nothing; }
      if (meant) { said = meant.name; of = meant.of; }
    }
    if (!of && CLEAR.test(said)) { how.taken?.(); return this.clear(); }
    // (The same words as one that did not arrive are that one.)
    const again = [...this.pending].find(([, p]) => p.line.text === said && p.of === of)?.[0];
    return again ? this.go(said, of, again, { ...how, after: this.pending.get(again)!.after }) : this.go(said, of, newId(), how, true);
  }
  /** Why nothing came of an answer to a question (or to the last line, which offers names), for as long as that is there. */
  private about(why: string, of: string) { this.noted = { why, of }; }
  /** Something was said while it was at work on this message. The line about that goes with what comes of the message: with the question, for as long as it waits. Or it was too late. */
  private while(to: string | undefined, why: string): Outcome { this.noted = { why, of: '', to }; this.tie(); this.h.changed(); return { ok: false, say: this.note || why }; }
  private tie() {
    const { why, to } = this.noted, its = to && this.lines.find((l) => l.to === to);
    if (!its) return;
    if (why === HELD) { if (its.ask) this.about(HELD, its.ask.id); else this.note = ''; }
    else if (its.did?.some((d) => d.ok || d.unsure)) this.note = LATE; else this.about(why, '');
  }
  /** Nothing comes of it, and why. */
  private not(why: string): Outcome { this.note = why; this.h.changed(); return { ok: false, say: why }; }
  /** `fresh`: the city was not asked yet whether that is for it. */
  private async go(said: string, of: string | undefined, id: string, how: Written = {}, fresh = false): Promise<Outcome> {
    const after = how.after ?? this.after, own = this.begin(id, said, of, after), line: BotLine = { id, from: 'you', at: new Date().toISOString(), text: said };
    this.lines = this.lines.filter((l) => l.id !== id);
    // While private projects are hidden, only what the city did is put into the talk: anything else could say something of them.
    if (!this.veiled) { this.pending.set(id, { line, of, after, why: '' }); this.mark(); this.put(line); how.taken?.(); }
    this.h.changed();
    try {
      const done = of || !fresh ? null : await this.inCity(own, said).catch((): BotDid => ({ ok: false, say: 'The city could not do that.' }));
      if (!this.still(own)) return nothing;
      if (done || own.quit) {
        const its = this.mine('bot', done?.say ?? 'Stopped.');
        this.pending.delete(id);
        this.mark();
        this.local.add(id);
        if (this.veiled) { this.put(line); how.taken?.(); }
        this.put(its);
        return { ok: !!done?.ok, say: its.text };
      }
      if (this.veiled) return this.not(VEILED[this.veiled]);
      return this.h.alone ? await this.inPage(own, this.h.alone) : await this.send(own);
    } finally { this.end(own); }
  }
  private async inPage(own: Own, bot: Bot): Promise<Outcome> {
    let got = nothing;
    const all: BotNews[] = [];
    await bot.say(own.said, (n) => { all.push(n); }, own.id, own.of, own.after, undefined, own.beyond);
    for (const news of all) got = await this.hear(own, news) ?? got;
    return got;
  }
  /** One piece of news about an answer. Not null when that was the end of it. */
  private async hear(own: Own, news: BotNews): Promise<Outcome | null> {
    // The server knows that before this page does.
    if ('error' in news && news.hidden) this.told = true;
    if (!this.still(own)) return null;
    if ('error' in news && news.busy) return this.miss(own, news.error);
    // It arrived. The same words are a new message from here on.
    this.pending.delete(own.id);
    this.mark();
    if ('you' in news) this.lines = this.lines.map((l) => (l.id === own.id ? news.you : l));
    else if ('step' in news) this.steps = [...this.steps.filter((s) => s !== news.step), news.step];
    else if ('error' in news) {
      this.local.add(own.id);
      this.put(this.mine('bot', news.error));
      return { ok: false, say: news.error };
    } else {
      const { line } = news.reply;
      this.lines = this.lines.filter((l) => l.id !== line.id);
      this.put(line);
      this.tie();
      this.h.changed();
      return this.does(own, line);
    }
    this.h.changed();
    return null;
  }
  private async send(own: Own): Promise<Outcome> {
    let quiet: ReturnType<typeof setTimeout> | undefined, got: Outcome | null = null;
    const alive = () => { clearTimeout(quiet); quiet = setTimeout(() => own.stopper.abort(), Math.max(0, Math.min(this.pace.silence, own.until - Date.now()))); };
    try {
      alive();
      const res = await fetch('/api/bot', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: own.said, id: own.id, of: own.of, after: own.after, beyond: own.beyond, place: this.h.ops?.place() }), signal: own.stopper.signal });
      if (!res.ok || !res.body) {
        // It was answered, and not taken.
        const why = (await res.json().catch(() => null) as { error?: string } | null)?.error;
        if (why) return await this.hear(own, { error: why }) ?? nothing;
        throw new Error();
      }
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      for (let rest = ''; !got;) {
        const { value, done } = await reader.read();
        if (this.own !== own) { void reader.cancel().catch(() => null); return nothing; }
        alive();
        const parts = (rest + (value ?? '')).split('\n');
        rest = done ? '' : parts.pop()!;
        for (const part of parts) if (part) got = await this.hear(own, JSON.parse(part) as BotNews) ?? got;
        if (done) break;
      }
    } catch { /* The connection was lost, or half an answer came. What came of it is looked up. */ } finally { clearTimeout(quiet); }
    if (this.own !== own) return nothing;
    return got ?? this.catchUp(own);
  }
  /** The answer did not arrive. What came of the message is in the talk, under its number, or it never got there. */
  private async catchUp(own: Own): Promise<Outcome> {
    const state = await this.settled(own);
    if (this.own !== own) return nothing;
    if (!state) return this.miss(own, GONE);
    if (!state.hidden && !state.lines.some((l) => l.id === own.id)) return this.miss(own, LOST);
    this.take(state);
    if (this.own !== own) return nothing;
    // (From here on it is seen like something of another window.)
    if (state.id === own.id) return { ok: false, say: STILL };
    const answer = state.lines.find((l) => l.to === own.id);
    if (answer) return this.does(own, answer);
    this.note = `I cannot say what came of that. ${LOOK}`;
    return { ok: false, say: this.note };
  }
  /** The talk once the bot is done with this, or as it is when that takes too long. Null when nobody answers any more. */
  private async settled(own: Own): Promise<BotState | null> {
    // (Once nobody waits for it any more, one look that is not answered is enough.)
    for (let missed = 0; missed < (Date.now() > own.until ? 1 : 5);) {
      const state = await this.read();
      if (!this.still(own)) return null;
      if (state && (state.id !== own.id || Date.now() > own.until)) return state;
      if (state) missed = 0; else missed++;
      if (state?.busy && !this.steps.includes(state.busy)) { this.steps = [...this.steps, state.busy]; this.h.changed(); }
      await wait(state ? this.pace.look : this.pace.retry);
      if (this.own !== own) return null;
    }
    return null;
  }

  /** A yes or a no to what it asked. */
  async answer(line: BotLine, yes: boolean): Promise<void> {
    if (this.busy || !line.ask) return;
    const id = line.ask.id, own = this.begin(id), now = () => this.lines.find((l) => l.id === line.id);
    const put = (next: BotLine) => { this.lines = this.lines.map((l) => (l.id === line.id ? next : l)); }, over = (did: BotDid) => { const next: BotLine = { ...line, did: [did] }; delete next.ask; put(next); };
    this.steps = [yes ? 'Doing it' : 'Leaving it'];
    this.h.changed();
    try {
      const reply = this.h.alone ? await this.h.alone.answer(id, yes) : await this.ask<BotReply>('POST', '/api/bot/answer', { id, yes }, this.pace.whole);
      if (!this.still(own)) return;
      if (reply === 'busy') this.about(BUSY, id); else if (reply?.line?.id) put(reply.line); else throw new Refused(OLD, 404);
    } catch (e) {
      if (this.own !== own) return;
      if (e instanceof Refused && e.status !== 404) { this.about(e.message, id); return; }
      // It was answered in another window, or the answer was lost: the talk has what came of it.
      const refused = e instanceof Refused, state = this.h.alone ? null : await this.settled(own);
      if (this.own !== own) return;
      if (state) this.take(state);
      if (this.own !== own || state?.id === id || now()?.did) return;
      if (refused) over({ ok: false, say: OLD });
      else if (!state) this.about(DOWN, id);
      else if (now()?.ask) this.about('That did not reach OpenWorld. Press it again.', id);
      else if (now()) over({ ok: false, unsure: true, say: `OpenWorld was closed before it said what came of this. ${LOOK}` });
      else this.note = `I cannot say what came of that. ${LOOK}`;
    } finally { this.end(own); }
  }
  /** One of the buttons that Operations offered under a line. */
  async press(line: BotLine, n: number): Promise<void> {
    if (this.busy || !line.ops?.buttons?.some((b) => b.n === n)) return;
    const own = this.begin(`${line.id}-${n}`);
    this.steps = ['Doing it'];
    this.h.changed();
    try {
      const { line: next } = await this.ask<BotReply>('POST', '/api/bot/press', { id: line.id, n }, this.pace.whole);
      if (this.still(own)) this.lines = this.lines.map((l) => (l.id === line.id ? next : l));
    } catch (e) {
      // (What came of it, if anything, is in the talk then.)
      if (this.own === own) { this.note = e instanceof Refused ? e.message : PRESSED; this.missed = true; }
    } finally { const { note } = this; this.end(own); if (note) this.note = note; }
  }
  /** Nothing more is begun for what it is at. False: that did not get through, and `note` says so. */
  stop(): Promise<boolean> {
    const own = this.own;
    if (!own) return this.halt(null, this.other?.id);
    // (Pressed twice it is one stop, and both hear whether it got through.)
    return own.stopped ? own.stopping ?? Promise.resolve(true) : own.stopping = this.halt(own, own.id);
  }
  /** What is about to go out waits for a yes instead. False: it has gone out by now. null: that did not get through, and `note` says so. */
  private async hold(): Promise<boolean | null> {
    const id = (this.own ?? this.other)?.id;
    if (!id) return false;
    if (this.h.alone) return this.h.alone.cancel(id, true);
    try { return (await this.ask<{ ok: boolean }>('POST', '/api/bot/stop', { id, hold: true })).ok; } catch { this.not(ON); return null; }
  }
  private async halt(own: Own | null, id: string | undefined): Promise<boolean> {
    const still = () => this.own === own && (own ?? this.other)?.id === id;
    if (!id) return true;
    if (own) { own.stopped = own.quit = true; own.letGo?.(); }
    this.steps = [...this.steps.filter((s) => s !== 'Stopping'), 'Stopping'];
    this.h.changed();
    if (this.h.alone) { this.h.alone.cancel(id); return true; }
    try { await this.ask('POST', '/api/bot/stop', { id }); return true; } catch {
      // (It is over by now, or this is at something else: that has nothing to do with it.)
      if (!still()) return true;
      if (own) own.stopped = false;
      this.steps = this.steps.filter((s) => s !== 'Stopping');
      this.note = ON;
      this.h.changed();
      return false;
    }
  }
  /** Start over: what was said is gone here and on the server. */
  async clear(): Promise<Outcome> {
    const own = this.begin(newId());
    this.steps = ['Clearing the talk'];
    this.h.changed();
    try {
      if (this.h.alone) this.h.alone.clear(); else await this.ask('DELETE', '/api/bot');
      if (this.own !== own) return nothing;
      this.drop();
      this.pending.clear();
      this.before = [];
      this.mark();
      return { ok: true, say: 'Cleared.' };
    } catch (e) {
      if (this.own !== own) return nothing;
      this.note = e instanceof Refused ? e.message : 'OpenWorld does not answer, so I cannot say that it was cleared.';
      this.missed = true;
      return { ok: false, say: this.note };
    } finally { this.end(own); }
  }
}
