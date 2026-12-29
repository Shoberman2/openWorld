// The talk with the bot: what was said, what it did, and the box to write in. It is one of the views of the panel (panel.ts).
// This only draws it. What was said, and what becomes of a message, is in conversation.ts; what the bot knows and may do is on
// the server (server/bot.ts); and how each thread stands is always drawn from the city's own list. The web demo has no server
// to ask: there the bot is in the page (demoTalk.ts).
import type { BotDid, BotLine } from '../../../shared/bot.ts';
import type { Bot } from '../../../shared/botMind.ts';
import { QUICK, REST } from '../../../shared/botPlain.ts';
import type { StudioPlace } from '../../../shared/studio.ts';
import { button as plainButton, el, once } from '../design/dom.ts';
import { icon } from '../design/icons.ts';
import { Conversation, HELD, tooLong, tooMuch, type Outcome } from './conversation.ts';
import type { WorkItem } from './items.ts';

export interface TalkHooks {
  /** The work as it is known now, who needs you first. */
  items(): WorkItem[];
  find(key: string): WorkItem | undefined;
  /** One of them as a row to press, under the title it has in its own app. */
  row(item: WorkItem, title: string): HTMLElement;
  /** Go to it in its own app, as its main button does. */
  open(item: WorkItem): void;
  /** A sentence for the city itself ("make it night"): what came of it. Null when it is none of those. */
  city(said: string): Promise<BotDid | null>;
  /** Operations, beside which this is its bot: what it is about, a row of it by its key (null when it is not there any more), and the way to it. */
  ops?: { yours(): boolean; place(): StudioPlace; show(place: StudioPlace): void; is(key: string): unknown; row(key: string): HTMLElement | null };
  /** "the operator", or the name it was given. */
  name(): string;
  /** Whether private projects may be shown: '' when they may, 'unsure' while nobody can say. */
  hidden(): '' | 'hidden' | 'unsure';
  /** The bot itself, where there is no server to ask: the web demo. */
  alone?: Bot;
  /** Something changed that the panel around it shows. */
  changed(): void;
  /** The server says that private projects are hidden, and this page does not know it yet: all of it has to go now. */
  recheck(): void;
  /** Makes the microphone in the box to write in. It says what it is doing in the words it gives. */
  speak?(status: (words: string | null) => void): HTMLElement;
}
export interface Talk {
  readonly el: HTMLElement;
  /** The box to write in, and one line under what was said. */
  readonly foot: HTMLElement;
  readonly busy: boolean;
  /** It came into view: what was said before is read, and what changed since is drawn. */
  show(): void;
  /** Draw again if anything it shows has changed. */
  tick(): void;
  focus(): void;
  /** Say something, as if it was typed. Comes back with what came of it, in words. */
  say(text: string): Promise<Outcome>;
  /** Another window said something, or the server is there again. */
  heard(): void;
  /** Private projects were hidden, or shown again: nothing that was said stays in the page. */
  forget(): void;
}

/** How many of the last lines are drawn. */
const SHOWN = 60;
/** Where this window keeps the numbers of messages that may not have arrived, and no word of them. */
const MARKS = 'ow.bot.sent';
/** Send and Stop are in one place, and take turns. This long Stop cannot be pressed yet: the second half of a double click on Send lands there. */
const SETTLES = 700;
/** Nobody sees that Stop has become Send and presses that on purpose sooner than this: such a click was still meant for Stop. */
const SEES = 300;

/** One thing in a list. It is made again when `is` is not what it was, and stays the element it is otherwise. */
interface Part { id: string; is: unknown; make(): HTMLElement; /** What is in it, drawn in the same way. */ within?(el: HTMLElement): void }
const there = new WeakMap<HTMLElement, Map<string, { el: HTMLElement; is: string }>>();
/**
 * Draws a list by touching no more of it than has changed. So a screen reader says what is new and not all of it again, and
 * what has the keyboard keeps it.
 */
function arrange(parent: HTMLElement, parts: Part[]) {
  const before = there.get(parent) ?? new Map<string, { el: HTMLElement; is: string }>(), after = new Map<string, { el: HTMLElement; is: string }>();
  for (const [id, { el }] of before) if (!parts.some((p) => p.id === id)) el.remove();
  parts.forEach((p, i) => {
    const old = before.get(p.id), is = JSON.stringify(p.is) ?? '', el = old?.is === is ? old.el : p.make();
    if (old && old.el !== el) {
      const held = old.el.contains(document.activeElement);
      old.el.replaceWith(el);
      if (held) (el.tagName === 'BUTTON' ? el : el.querySelector<HTMLElement>('button:not([disabled])'))?.focus({ preventScroll: true });
    }
    if (parent.children[i] !== el) parent.insertBefore(el, parent.children[i] ?? null);
    after.set(p.id, { el, is });
    p.within?.(el);
  });
  there.set(parent, after);
}

export function startTalk(h: TalkHooks): Talk {
  const button = (label: string, run: () => void, cls: string) => once(plainButton(label, run, cls));
  const root = el('div', 'oww-talk'), foot = el('div', 'oww-foot'), form = el('form', 'oww-write so-composer'), field = el('textarea'), bar = el('div', 'so-composer-bar'), note = el('p', 'oww-note');
  const send = el('button', 'so-icon-btn solid'), halt = button('', () => void talk.stop(), 'so-icon-btn solid'), heard = el('span', 'oww-heard so-hint');
  for (const [b, label, drawn] of [[send, 'Send', icon('arrow-up', 18)], [halt, 'Stop', icon('square', 14, true)]] as const) { b.title = label; b.setAttribute('aria-label', label); b.innerHTML = drawn; }
  root.setAttribute('role', 'log');
  root.tabIndex = -1;
  field.rows = 1;
  field.placeholder = 'Ask or tell me anything';
  field.setAttribute('aria-label', 'Message');
  field.setAttribute('enterkeyhint', 'send');
  note.id = 'oww-write-note';
  note.setAttribute('role', 'status');
  field.setAttribute('aria-describedby', note.id);
  send.type = 'submit';
  halt.hidden = true;
  once(send);
  const speak = h.speak?.((words) => { heard.textContent = words ?? ''; });
  bar.append(heard, ...(speak ? [speak] : []), send, halt);
  form.append(field, bar);
  // Anywhere in the box is the place to write.
  form.addEventListener('pointerdown', (e) => { if (e.target === form || e.target === bar || e.target === heard) { e.preventDefault(); field.focus({ preventScroll: true }); } });
  foot.append(note, form);

  /** To the end of the talk. An answer that is longer than the window is read from its beginning: then it stands at the top, under what you said. */
  const bottom = () => {
    const box = root.parentElement, [before, last] = [...root.children].slice(-2) as HTMLElement[], from = !last || before.className === 'oww-you' ? before : last;
    // (Where it has its place, and not where it is seen: a new line still rises into it.)
    if (box && from) box.scrollTop = from.offsetTop - root.offsetTop - 8;
  };
  /** Whoever was at the end of the talk is there after this too, also when the box to write in takes more of the room. */
  function atTheEnd(change: () => void) {
    const box = root.parentElement, was = box && [root.scrollHeight, box.clientHeight], end = !box || box.scrollHeight - box.scrollTop - box.clientHeight < 60;
    change();
    if (end && box && (root.scrollHeight !== was![0] || box.clientHeight !== was![1])) bottom();
  }
  const fit = () => atTheEnd(() => { field.style.height = 'auto'; field.style.height = `${Math.min(field.scrollHeight, 168)}px`; });
  const talk = new Conversation({
    city: (said) => h.city(said), hidden: () => h.hidden(), alone: h.alone, ops: h.ops,
    open(key) { const item = h.find(key); if (item) h.open(item); return !!item; },
    // What is being written goes with what was said. While nobody can say whether it may be shown it is only put aside.
    veil() {
      const { veiled } = talk;
      if (veiled) {
        if (field.value.trim()) aside.push({ text: field.value, begun });
        field.value = '';
        begun = undefined;
      }
      if (veiled === 'hidden') aside = [];
      back();
      fit();
      if (veiled && !h.hidden()) h.recheck();
    },
    changed: () => { draw(); h.changed(); },
    marks: h.alone ? undefined : {
      read() { try { const ids = JSON.parse(sessionStorage.getItem(MARKS) ?? '[]'); return Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : []; } catch { return []; } },
      write(ids) { try { if (ids.length) sessionStorage.setItem(MARKS, JSON.stringify(ids)); else sessionStorage.removeItem(MARKS); } catch { /* A window without storage: it is not known after a reload. */ } },
    },
  });
  /** What the bot had said last when you began to write, here and as the server knows it. */
  let begun: { last: BotLine | null; after: string } | undefined, since = false;
  /** What was put aside. Each comes back by itself once the box is free, and never together with something else. */
  let aside: { text: string; begun: typeof begun }[] = [];
  function back() { if (talk.veiled || field.value.trim()) return; const its = aside.pop(); if (its) { field.value = its.text; begun = its.begun; } }
  /** When Send and Stop last changed places. */
  let turned = 0;

  // ---------- one line ----------

  /** What was said, as text: a line that begins with a dash is one of a list. */
  function prose(text: string): HTMLElement[] {
    const out: HTMLElement[] = [], plain: string[] = [];
    let list: HTMLElement | null = null;
    const flush = () => { if (plain.length) out.push(el('p', '', plain.join('\n'))); plain.length = 0; };
    for (const line of text.split('\n')) {
      const item = /^\s*[-*\u2022]\s+(.*)$/.exec(line);
      if (!item) { list = null; if (line.trim()) plain.push(line); else flush(); continue; }
      flush();
      if (!list) out.push(list = el('ul'));
      const li = el('li');
      li.append(el('span', '', item[1]));
      list.append(li);
    }
    flush();
    return out;
  }
  function did(d: BotDid) {
    const box = el('div', 'oww-did');
    box.dataset.ok = d.unsure ? 'unsure' : String(d.ok);
    if (d.say) { const line = el('p'); if (d.ok && !d.unsure) line.innerHTML = icon('check', 15); line.append(el('span', '', d.say)); box.append(line); }
    if ((d.ok || d.unsure) && d.text) box.append(el('blockquote', '', d.text));
    return box;
  }
  function question(l: BotLine) {
    const box = el('div', 'oww-ok'), row = el('div', 'oww-acts'), { yes, no, text } = l.ask!;
    if (text) box.append(el('blockquote', '', text));
    row.append(...([[yes, true, 'so-btn main'], [no, false, 'so-btn plain']] as const).map(([label, says, cls]) => { const b = button(label, () => void talk.answer(l, says), cls); b.disabled = talk.busy; return b; }));
    box.append(row);
    return box;
  }
  /** `of`: the line that offers them as names. One of those is that thread, also when it is called "Clear" or "Make it night". */
  const picks = (answers: string[], of?: string) => { const list = el('div', 'oww-picks'); list.append(...answers.map((a) => button(a, () => void talk.say(a, of), 'oww-pick'))); return list; };
  /** What a row says of a thread. */
  const told = (x: WorkItem) => [x.standing, x.cut, x.step, x.app, x.inside, x.project, x.at];
  const rowOf = (item: WorkItem, title: string): Part => ({ id: `row ${item.key}`, is: [title, told(item)], make() {
    const row = h.row(item, title);
    // How a thread stands changes all the time. That is read when somebody goes there, and not called out from up here.
    row.setAttribute('aria-live', 'off');
    return row;
  } });
  const words = (id: string, text: string, cls = ''): Part => ({ id, is: text, make() {
    const said = prose(text);
    if (said.length === 1 && said[0].tagName === 'P') { said[0].className = cls; return said[0]; }
    const box = el('div', `oww-bot ${cls}`);
    box.append(...said);
    return box;
  } });
  /** Under a message that is not known to have arrived: why, and once more. */
  function missed(l: BotLine): Part[] {
    const why = l.from === 'you' ? talk.why(l.id) : '';
    return why ? [{ id: `why ${l.id}`, is: [why, talk.busy], make() {
      const box = el('div', 'oww-bot'), row = el('div', 'oww-acts'), b = button('Send again', () => void talk.resend(l.id), 'so-btn plain');
      b.disabled = talk.busy;
      row.append(b);
      box.append(el('p', '', why), row);
      return box;
    } }] : [];
  }
  /** What it speaks of, as one list: first what is in Operations, then the threads. */
  function threadsOf(l: BotLine): Part[] {
    const theirs = (l.ops?.rows ?? []).flatMap(({ key }): Part[] => (h.ops?.is(key) ? [{ id: `row ${key}`, is: h.ops.is(key), make() { const row = h.ops!.row(key)!; row.setAttribute('aria-live', 'off'); return row; } }] : []));
    const rows = [...theirs, ...(l.threads ?? []).flatMap((t) => { const item = h.find(t.key); return item ? [rowOf(item, t.title)] : []; })];
    return rows.length ? [{ id: 'threads', is: '', make: () => el('div', 'so-list'), within: (list) => arrange(list, rows) }] : [];
  }
  /** What Operations offers: something it does, an answer that goes back in your words, or a way that leads there. Only as long as nothing else was said. (A page that only looks has the ways alone.) */
  function offers(l: BotLine): Part[] {
    const list = (l.ops?.buttons ?? []).filter((b) => h.ops?.yours() || (b.open && !b.say)), first = list.find((b) => !b.say && !b.open);
    return list.length ? [{ id: 'offers', is: [list, talk.busy], make() {
      const row = el('div', 'oww-acts');
      row.append(...list.map((b) => { const x = button(b.label, () => { if (b.say) void talk.say(b.say, l.id); else if (b.open) h.ops?.show(b.open); else void talk.press(l, b.n); }, `so-btn ${b === first ? 'main' : 'plain'}`); x.disabled = talk.busy; return x; }));
      return row;
    } }] : [];
  }
  function partsOf(l: BotLine, last: boolean): Part[] {
    return [
      ...(l.text ? [words('text', l.text)] : []),
      ...(l.did ?? []).map((d, i): Part => ({ id: `did ${i}`, is: d, make: () => did(d) })),
      // (One thing at a time: while it is at work on something, no question can be answered.)
      ...(l.ask ? [{ id: `ask ${l.ask.id}`, is: [l.ask, talk.busy], make: () => question(l) }] : []),
      // One that was closed since, or is hidden, is not there to go to.
      ...threadsOf(l),
      ...(last ? offers(l) : []),
      ...(last && !talk.busy && l.replies?.length ? [{ id: 'picks', is: l.replies, make: () => picks(l.replies!, l.which || l.replies!.includes(REST) ? l.id : undefined) }] : []),
    ];
  }
  /** Before anything was said: what there is to ask, and who gets to read it. */
  function opening(): Part[] {
    const veiled = talk.veiled;
    if (veiled) return [words('text', veiled === 'unsure' ? 'Checking whether private projects may be shown.' : 'Private projects are hidden, so I cannot see your threads. I still know the city: ask me for the map, or make it night.')];
    return [
      words('about', h.alone ? 'These are sample agents. Ask about them, or about the city.'
        : h.ops?.yours() ? 'What is about your businesses goes to Operations, and is in the talk there too.'
          : 'What I do not know myself I ask the AI app you are signed in to. It gets your message and the titles of your threads.', 'oww-note'),
      { id: 'picks', is: QUICK, make: () => picks(QUICK) },
    ];
  }

  // ---------- all of it ----------

  const draw = () => atTheEnd(drawAll);
  function drawAll() {
    // (One that did not arrive stays in sight, however much was said since.)
    const { lines, steps, busy } = talk, shown = lines.filter((l, i) => i >= lines.length - SHOWN || talk.why(l.id)), over = tooMuch(field.value), held = document.activeElement, inside = root.contains(held);
    root.setAttribute('aria-label', `The talk with ${h.name()}`);
    arrange(root, [
      ...(shown.length ? shown.flatMap((l, i): Part[] => [{ id: l.id, is: l.from, make: () => el('div', l.from === 'you' ? 'oww-you' : 'oww-bot'), within: (line) => arrange(line, partsOf(l, i === shown.length - 1)) }, ...missed(l)])
        : [{ id: 'opening', is: '', make: () => el('div', 'oww-bot'), within: (line: HTMLElement) => arrange(line, opening()) }]),
      ...(busy ? [{ id: 'wait', is: '', make() {
        const wait = el('div', 'oww-wait');
        wait.append(el('ul'));
        return wait;
      }, within: (wait: HTMLElement) => arrange(wait.querySelector('ul')!, (steps.length ? steps : ['Looking into it']).map((s, i, all) => ({ id: s, is: i < all.length - 1, make() {
        const over = i < all.length - 1, li = el('li');
        li.dataset.done = String(over);
        if (over) li.innerHTML = icon('check', 15);
        li.append(el('span', '', s));
        return li;
      } }))) }] : []),
    ]);
    // Send and Stop are two buttons in one place.
    if (busy !== send.hidden) {
      const has = held === send || held === halt;
      send.hidden = busy; halt.hidden = !busy;
      turned = Date.now();
      if (has) field.focus({ preventScroll: true });
    }
    const early = () => Date.now() < turned + SETTLES;
    halt.disabled = early() || steps.at(-1) === 'Stopping';
    if (halt.disabled && busy) setTimeout(() => { if (!early()) halt.disabled = talk.steps.at(-1) === 'Stopping'; }, SETTLES + 20);
    send.disabled = over > 0;
    const says = over ? tooLong(over) : talk.note;
    if (note.textContent !== says) note.textContent = says;
    // (On a phone the box to write in would bring up the keyboard.)
    if (inside && !root.contains(document.activeElement)) (matchMedia('(pointer: coarse)').matches ? root : field).focus({ preventScroll: true });
  }

  // The second half of a double click never sends: the first one has, or it was on Stop. (`detail` counts the clicks; a key has none, and no such trouble.)
  send.addEventListener('click', (e) => { if (e.detail > 1 || e.detail && Date.now() < turned + SEES) e.preventDefault(); });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = field.value;
    if (talk.busy && !talk.meanwhile(text) || !text.trim() || tooMuch(text)) return;
    // (What is not taken stays in the box, and a line under it says why.)
    void talk.say(text, undefined, { ...begun, taken() { if (field.value !== text) return; field.value = ''; begun = undefined; back(); fit(); } })
      // (A question has come because of it, and the words are still there. What is changed in them from here on is written after that. As they are, they are not.)
      .then(({ say }) => { if (say === HELD) since = true; });
    bottom();
  });
  field.addEventListener('input', () => { if (since || !field.value.trim()) begun = undefined; since = false; if (field.value.trim()) begun ??= { last: talk.last ?? null, after: talk.after }; fit(); talk.note = ''; draw(); });
  field.addEventListener('keydown', (e) => {
    // (Not while a word is still being put together, in Japanese say.)
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!e.repeat) form.requestSubmit(send); }
  });

  return {
    el: root, foot,
    get busy() { return talk.busy; },
    // (What was put aside comes back also when the box was emptied by hand: the next time somebody comes here, and not under a hand that is on its way to Send.)
    show() { talk.opened(); back(); fit(); draw(); bottom(); void talk.load(true).then(bottom); },
    tick() { talk.look(); draw(); },
    focus() { field.focus({ preventScroll: true }); },
    say: (text) => { const answer = talk.say(text); bottom(); return answer; },
    heard() { if (root.isConnected) void talk.load(); },
    forget() { talk.forget(); draw(); if (root.isConnected) void talk.load(); },
  };
}
