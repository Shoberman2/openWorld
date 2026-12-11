// The Chairman's setup at the first launch: he opens the chat himself and, in five short questions (one at a
// time, each answered with a tap), gets you ready to work: who answers, your first project, whether he tells you
// when a reply lands, and what to call him. Each question comes with one part of how the place works. Nothing
// here reaches a model: the words are his script (welcomeFlow.ts), so it works before any model is connected.
//
// It is kept where it was left: a restart, or a move to another city (which loads the page again), goes on from
// the same question.
//
// The setup owns one element that the chat window puts in its message list. It is drawn again only when a step
// is taken or what it asks about changes, so the name being typed survives whatever else the window redraws.
import type { ChatFolder, ChatProject, TourProgress } from '../../../shared/types.ts';
import {
  LAST, NAME_MAX, STEPS, TITLE, addedSays, after, closing, folderChoices, foundSays, modelChoices, resumeFrom, says, shortPath, tidyName,
  type Facts, type StepId,
} from './welcomeFlow.ts';

export { NAME_MAX, tidyName };

export interface TourHooks {
  /** His face, as the chat list draws it. */
  face(): HTMLElement;
  /** The name he has now ('' when he was never given one). */
  name(): string;
  /** How things stand now: the keys, the models, the projects, the alerts. Read whenever something is drawn. */
  facts(): Omit<Facts, 'called'>;
  /** A step was taken: the window scrolls to it. */
  moved(): void;
  /** He has his answer. `name`: '' keeps "Chairman". `how`: the setup was gone through, or passed up. */
  named(name: string, how: 'tour' | 'skipped'): void;
  /** This model answers new chats from now on. */
  pickModel(id: string): void;
  /** Open the page where a model is connected. Absent where there is none. */
  connectModel?(): void;
  /** Look again for connected models. */
  recheckModels(): Promise<unknown>;
  /** Look for project folders on this computer. Only ever called when asked for: the computer may ask to allow it. */
  findFolders(): Promise<ChatFolder[]>;
  /** Make a folder a project. */
  addProject(dir: string): Promise<ChatProject>;
  /** Open the page where a folder is chosen by its path. */
  chooseFolder(): void;
  /** Tell when a reply lands. Resolves with a sentence when the computer said no. */
  setAlerts(on: boolean): Promise<string | null>;
  /** How far it got, to go on from there next time. */
  saved(progress: TourProgress): void;
  /** Something was done, for the local log of what is used. `n`: a count, when there is one. */
  did(step: StepId, what: string, n?: number): void;
  /** What you might ask him first. */
  starters: readonly string[];
}

export interface Tour {
  /** What the window puts in its message list. */
  readonly el: HTMLElement;
  /** The last question is answered: the setup is over and the box you type in comes back. */
  readonly done: boolean;
  /** Only his name is asked (he is being renamed). */
  readonly naming: boolean;
  /** Put the cursor in the box for his name, or on the first answer when there is no box yet. */
  focus(): void;
  /** Something changed (a model was connected, a project added): what he asks follows it. */
  refresh(): void;
  /** The window is in front again: what was missing is looked for again. */
  back(): void;
}

type Entry =
  | { who: 'bot'; step: number; ack: string | null; lines: string[] }
  | { who: 'me'; text: string };

/** How many folders he offers at first, and how many more each time. */
const FIRST = 4, MORE = 6;

/**
 * `only`: 'name' asks the last question alone (he is being renamed). `resume`: where a setup that was left goes on.
 */
export function startTour(hooks: TourHooks, only: 'all' | 'name' = 'all', resume: TourProgress | null = null): Tour {
  const root = document.createElement('div');
  root.className = 'owc-tour';
  const had = hooks.name();
  const facts = (): Facts => ({ ...hooks.facts(), called: had });
  const from = only === 'all' ? resumeFrom(resume) : { at: LAST, answered: [], passed: false };
  let at = from.at;
  /** What was answered at each step passed (the words on the button). */
  const answered: string[] = [...from.answered];
  let passed = from.passed;
  let name: string | null = null;
  let field: HTMLInputElement | null = null;
  /** Everything said so far, in order. */
  const log: Entry[] = [];
  /** How much of it was on the page at the last drawing: what came after arrives with a small motion. */
  let drawn = 0;

  // ----- what belongs to the step that is open -----
  /** Something is awaited: this line stands in for the answers. */
  let busy: string | null = null;
  /** A wait that may never end (the computer asks, and is not answered) can be left with these words. */
  let leave: { label: string; go(): void } | null = null;
  let leaveTimer = 0;
  /** Said under the answers: what went wrong, or that nothing changed. */
  let note: { text: string; bad: boolean } | null = null;
  /** The folders found on this computer. null: not looked for. */
  let found: ChatFolder[] | null = null;
  let lookFailed = false;
  let shown = FIRST;
  /** The projects that were here when the project step began, and the ones added since. */
  let known = new Set<string>();
  const added: ChatProject[] = [];
  /** What the open step's words were drawn from, to tell when they are out of date. */
  let sig = '';
  let checkedAt = 0;

  const step = () => STEPS[at];
  const choices = (f = facts()) => modelChoices(f.models, f.defaultModel);
  const signature = (f = facts()) => {
    if (step() === 'models') return `${choices(f).map((c) => c.id).join('|')}#${f.setupHint ?? ''}`;
    if (step() === 'alerts') return `${f.alerts.can}${f.alerts.on}`;
    return '';
  };
  const withFolder = (f = facts()) => f.projects.filter((p) => p.dir);
  const left = () => (found ? folderChoices(found, withFolder(), found.length).rows.length : 0);

  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  };

  /** A step opens: he says his part and asks. `ack`: what he says first about the answer just given. */
  function begin(ack: string | null = null) {
    busy = null;
    note = null;
    const f = facts();
    log.push({ who: 'bot', step: at, ack, lines: only === 'name' ? ['What would you like to call me?'] : says(step(), f, passed) });
    sig = signature(f);
    if (step() === 'project') { found = null; lookFailed = false; shown = FIRST; known = new Set(withFolder(f).map((p) => p.id)); }
  }

  /** The step is answered: on to the next one (or straight to his name). */
  function advance(label: string, ack: string | null = null, to = at + 1) {
    answered[at] = label;
    log.push({ who: 'me', text: label });
    at = Math.min(LAST, to);
    begin(ack);
    hooks.saved({ at, answered: answered.slice(0, at), passed });
    hooks.did(step(), 'shown');
    draw();
    hooks.moved();
    focus();
  }

  function bot(entry: Extract<Entry, { who: 'bot' }>, first: boolean, fresh: boolean) {
    const art = el('article', `owc-msg bot owc-tour-says${fresh ? ' fresh' : ''}`);
    if (first) {
      const who = el('div', 'owc-who owc-tour-who');
      who.append(hooks.face(), el('b', '', (name ?? had) || TITLE));
      art.append(who);
    }
    const box = el('div', 'owc-parts');
    const text = el('div', 'owc-text md');
    for (const line of entry.ack ? [entry.ack, ...entry.lines] : entry.lines) text.append(el('p', '', line));
    box.append(text);
    art.append(box);
    return art;
  }

  function mine(text: string) {
    const art = el('article', 'owc-msg user');
    art.append(el('div', 'owc-bubble', text));
    return art;
  }

  function answer(label: string, go: string, data: Record<string, string> = {}) {
    const b = el('button', 'owc-starter', label);
    b.type = 'button';
    b.dataset.go = go;
    for (const [k, v] of Object.entries(data)) b.dataset[k] = v;
    return b;
  }

  function answers(...list: (HTMLElement | null)[]) {
    const row = el('div', 'owc-tour-answers');
    row.append(...list.filter((b): b is HTMLElement => !!b));
    return row;
  }

  /** The words on the way out of the project step: there is something to be content with, or there is not. */
  const enough = (f: Facts) => (withFolder(f).length ? 'That is enough' : 'Not now');

  /** What can be answered now. */
  function ask(): HTMLElement[] {
    const f = facts();
    const out: HTMLElement[] = [];
    if (busy) {
      const live = el('div', 'owc-live owc-tour-wait');
      const dot = el('span', 'owc-dot');
      dot.dataset.s = 'working';
      live.append(dot, el('span', 'owc-live-text', busy));
      live.setAttribute('role', 'status');
      return leave ? [live, answers(answer(leave.label, 'leave'))] : [live];
    }
    switch (step()) {
      case 'hello':
        out.push(answers(answer('Set me up', 'next'), answer('I will find my way', 'pass')));
        break;
      case 'models': {
        const list = choices(f);
        if (!list.length) out.push(answers(hooks.connectModel ? answer('Connect a model', 'connect') : null, answer('Check again', 'recheck'), answer('Go on without one', 'later')));
        else if (list.length === 1) out.push(answers(answer('Sounds good', 'next')));
        else out.push(answers(...list.map((c) => answer(c.group, 'model', { id: c.id }))));
        break;
      }
      case 'project': {
        if (found) {
          const { rows, more } = folderChoices(found, withFolder(f), shown);
          if (rows.length) {
            const list = el('div', 'owc-tour-folders');
            for (const folder of rows) {
              const row = el('button', 'owc-folder pick');
              row.type = 'button';
              row.dataset.go = 'add';
              row.dataset.dir = folder.dir;
              const words = el('span', 'owc-folder-main');
              words.append(el('b', '', folder.name), el('small', '', shortPath(folder.dir)));
              row.append(words);
              list.append(row);
            }
            out.push(list);
          }
          out.push(answers(more > 0 ? answer('Show more', 'more') : null, answer('Choose a folder', 'choose'), answer(enough(f), 'next')));
        } else {
          out.push(answers(answer(lookFailed ? 'Try again' : 'Find my projects', 'find'), answer('Choose a folder', 'choose'), answer(enough(f), 'next')));
        }
        break;
      }
      case 'alerts':
        if (f.alerts.can && !f.alerts.on) out.push(answers(answer('Yes, tell me', 'alerts'), answer('No, I will look', 'next')));
        else out.push(answers(answer('Got it', 'next')));
        break;
      case 'name': {
        // The last step: a name, typed, or the one he has.
        const form = el('form', 'owc-tour-name');
        field = el('input', '');
        field.type = 'text';
        field.maxLength = NAME_MAX;
        field.placeholder = 'A name';
        field.autocomplete = 'off';
        field.spellcheck = false;
        field.setAttribute('aria-label', 'A name for the Chairman');
        const save = el('button', '', 'Save name');
        save.type = 'submit';
        save.disabled = true;
        const box = field;
        box.addEventListener('input', () => { save.disabled = !tidyName(box.value); });
        form.append(box, save);
        const quick = answers(answer(`Keep ${had || TITLE}`, 'keep'), had ? answer(`Go back to ${TITLE}`, 'title') : null);
        out.push(form, quick);
        break;
      }
    }
    if (note) {
      const p = el('p', `owc-tour-note${note.bad ? ' bad' : ''}`, note.text);
      p.setAttribute('role', note.bad ? 'alert' : 'status');
      out.push(p);
    }
    return out;
  }

  /** After his last words: one thing to do next. These are the window's own buttons. */
  function next(): HTMLElement | null {
    if (only === 'name') return null;
    const f = facts();
    const row = el('div', 'owc-tour-answers');
    const act = (label: string, what: string, data: Record<string, string> = {}) => {
      const b = el('button', 'owc-starter', label);
      b.type = 'button';
      b.dataset.act = what;
      for (const [k, v] of Object.entries(data)) b.dataset[k] = v;
      row.append(b);
    };
    if (!f.models.length) { if (hooks.connectModel) act('Connect a model', 'settings'); }
    else {
      const mine = added[added.length - 1];
      const there = !!mine && f.projects.some((p) => p.id === mine.id);
      // One thing to ask him, and (with a project just added) a first chat in it.
      for (const text of hooks.starters.slice(0, 1)) act(text, 'starter');
      if (there) act(`Start a chat in ${mine.name}`, 'tour-project', { pid: mine.id });
    }
    return row.childElementCount ? row : null;
  }

  function draw() {
    const held = root.contains(document.activeElement);
    field = null;
    root.replaceChildren();
    let first = true;
    log.forEach((entry, i) => {
      if (entry.who === 'me') { root.append(mine(entry.text)); return; }
      root.append(bot(entry, first, i >= drawn && !first));
      first = false;
    });
    drawn = log.length;
    if (name == null) root.append(...ask());
    else { const more = next(); if (more) root.append(more); }
    // The page was drawn under the cursor: it stays in the conversation.
    if (held) focus();
  }

  /** The cursor goes to the box for his name, or to the first answer (never to a folder: a stray key must not add one). */
  function focus() {
    (field ?? root.querySelector<HTMLElement>('.owc-tour-answers button'))?.focus({ preventScroll: true });
  }

  function finish(given: string, said = given) {
    name = given;
    answered[LAST] = said;
    log.push({ who: 'me', text: said }, { who: 'bot', step: at, ack: null, lines: [closing(given, facts().models.length > 0 || only === 'name')] });
    draw();
    if (only !== 'name') hooks.did('name', given ? 'named' : 'kept');
    hooks.named(given, passed ? 'skipped' : 'tour');
    hooks.moved();
  }

  /** Projects that appeared since he last looked (picked here, or on the page where a folder is chosen). */
  function noteAdded() {
    const fresh = withFolder().filter((p) => !known.has(p.id));
    if (!fresh.length) return false;
    for (const p of fresh) {
      known.add(p.id);
      added.push(p);
      log.push({ who: 'me', text: p.name }, { who: 'bot', step: at, ack: null, lines: [addedSays(p.name, left())] });
      hooks.did('project', 'added');
    }
    note = null;
    return true;
  }

  /** While something is awaited the answers are away: `then` runs when it is back, whichever way it went. */
  function wait<T>(says: string, what: Promise<T>, then: (got: { ok: true; value: T } | { ok: false; why: string }) => void, out: { label: string; go(): void } | null = null) {
    const where = at;
    busy = says;
    leave = null;
    clearTimeout(leaveTimer);
    // Not answered after a while: a way to go on without it appears.
    if (out) leaveTimer = window.setTimeout(() => { if (busy && at === where && name == null) { leave = out; draw(); hooks.moved(); focus(); } }, 2500);
    draw();
    hooks.moved();
    const back = (got: { ok: true; value: T } | { ok: false; why: string }) => {
      // The step was left while this was awaited (it was gone on without, a message was written): let it go.
      if (at !== where || name != null || busy !== says) return;
      clearTimeout(leaveTimer);
      leave = null;
      busy = null;
      then(got);
      draw();
      hooks.moved();
      focus();
    };
    what.then((value) => back({ ok: true, value }), (e: unknown) => back({ ok: false, why: e instanceof Error && e.message ? e.message : 'It did not work.' }));
  }

  root.addEventListener('click', (e) => {
    const hit = (e.target as HTMLElement).closest<HTMLElement>('[data-go]');
    if (!hit || name != null || (busy && hit.dataset.go !== 'leave')) return;
    const label = hit.textContent ?? '';
    switch (hit.dataset.go) {
      case 'leave': { const out = leave; leave = null; busy = null; clearTimeout(leaveTimer); out?.go(); break; }
      case 'keep': finish(had, label); break;
      case 'title': finish('', label); break;
      case 'pass':
        // The setup is passed up; the question about his name is not.
        passed = true;
        hooks.did('hello', 'passed');
        advance(label, null, LAST);
        break;
      case 'next': {
        const s = step();
        if (s === 'hello') hooks.did(s, 'setup');
        else if (s === 'models') hooks.did(s, 'one');
        else if (s === 'project') hooks.did(s, added.length ? 'enough' : 'not_now', added.length);
        else if (s === 'alerts') hooks.did(s, facts().alerts.can && !facts().alerts.on ? 'off' : 'ok');
        advance(label, s === 'project' ? after.projects(added.map((p) => p.name)) : s === 'alerts' && facts().alerts.can && !facts().alerts.on ? after.alertsOff : null);
        break;
      }
      case 'model': {
        const pick = choices().find((c) => c.id === hit.dataset.id);
        if (!pick) break;
        hooks.pickModel(pick.id);
        hooks.did('models', 'picked', choices().length);
        advance(label, after.model(pick.label));
        break;
      }
      case 'connect': hooks.did('models', 'connect'); hooks.connectModel?.(); break;
      case 'recheck':
        hooks.did('models', 'recheck');
        checkedAt = Date.now();
        wait('Checking', hooks.recheckModels(), () => {
          if (!choices().length) note = { text: 'Nothing yet. A new sign-in can take a moment to show.', bad: false };
          retell();
        });
        break;
      case 'later': hooks.did('models', 'later'); advance(label, after.noModel); break;
      case 'find':
        hooks.did('project', 'find');
        wait('Looking for your projects', hooks.findFolders(), (got) => {
          if (!got.ok) { lookFailed = true; note = { text: `I could not look: ${got.why}`, bad: true }; hooks.did('project', 'find_failed'); return; }
          found = got.value;
          lookFailed = false;
          note = null;
          const n = left();
          hooks.did('project', 'found', n);
          log.push({ who: 'bot', step: at, ack: null, lines: [foundSays(n, found.length)] });
        });
        break;
      case 'more': shown += MORE; draw(); hooks.moved(); break;
      case 'add': {
        const dir = hit.dataset.dir ?? '';
        const which = found?.find((x) => x.dir === dir);
        if (!which) break;
        wait(`Adding ${which.name}`, hooks.addProject(dir), (got) => {
          if (!got.ok) {
            // It cannot be a project: he says why, and does not offer it again.
            note = { text: `${which.name} could not be added: ${got.why}`, bad: true };
            found = (found ?? []).filter((x) => x.dir !== dir);
            hooks.did('project', 'add_failed');
            return;
          }
          // The window usually tells of it first (refresh): this is for when it did not.
          noteAdded();
        });
        break;
      }
      case 'choose': hooks.did('project', 'choose'); hooks.chooseFolder(); break;
      case 'alerts':
        wait('Your computer is asking. Answer it there.', hooks.setAlerts(true), (got) => {
          const no = !got.ok || !!got.value;
          hooks.did('alerts', no ? 'refused' : 'on');
          queueMicrotask(() => advance(label, no ? after.alertsRefused : after.alertsOn));
        }, { label: 'Go on without it', go: () => { hooks.did('alerts', 'left'); advance('Go on without it', after.alertsOff); } });
        break;
      default: break;
    }
  });
  // What is typed here is a name, not a key for the city or a shortcut of the window.
  root.addEventListener('keydown', (e) => { if (e.target === field && e.key !== 'Escape') e.stopPropagation(); });
  // Return in the box saves the name.
  root.addEventListener('submit', (e) => {
    e.preventDefault();
    const given = tidyName(field?.value ?? '');
    if (given && name == null) finish(given.toLowerCase() === TITLE.toLowerCase() ? '' : given, given);
  });

  /** He has not been answered yet: what he said at this step follows what is true now. */
  function retell() {
    const f = facts();
    const next = signature(f);
    if (next === sig) return false;
    sig = next;
    for (let i = log.length - 1; i >= 0; i--) {
      const entry = log[i];
      if (entry.who === 'bot' && entry.step === at) { entry.lines = says(step(), f, passed); break; }
    }
    note = null;
    return true;
  }

  // What was said before it was left, as it would be said now.
  if (only === 'name') begin();
  else {
    const f = facts();
    const told = passed ? [0] : STEPS.map((_, i) => i).slice(0, at);
    for (const i of told) {
      log.push({ who: 'bot', step: i, ack: null, lines: says(STEPS[i], f) });
      if (answered[i]) log.push({ who: 'me', text: answered[i] });
    }
    begin();
    hooks.did(step(), at ? 'resumed' : 'shown');
  }
  // Nothing arrives with a motion at the start but his last words.
  drawn = Math.max(0, log.length - 1);
  draw();

  return {
    el: root,
    get done() { return name != null; },
    naming: only === 'name',
    focus,
    refresh() {
      if (name != null || only === 'name' || busy) return;
      const changed = step() === 'project' ? noteAdded() : retell();
      if (changed) { draw(); hooks.moved(); }
    },
    back() {
      if (name != null || only === 'name' || busy || step() !== 'models' || choices().length) return;
      if (Date.now() - checkedAt < 5000) return;
      checkedAt = Date.now();
      const where = at;
      void hooks.recheckModels().then(() => { if (at === where && name == null && !busy && retell()) { draw(); hooks.moved(); } }, () => null);
    },
  };
}
