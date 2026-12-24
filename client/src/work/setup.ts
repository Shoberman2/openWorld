// The setup at the first launch: four short questions, one on the page at a time, each answered with a tap. Nothing
// here reaches a model or another app. It is kept where it was left: a restart, or a move to another city (which loads
// the page again), goes on from the same question.
//
// It owns one element that the Activity window shows. Taking a step, or a change in what it asks about, draws it again.
import type { ChatFolder, ChatProject, TourProgress } from '../../../shared/types.ts';
import { SAVED } from './folderPage.ts';
import { HEADS, LAST, NAME_MAX, STEPS, TITLE, addedSays, after, folderChoices, foundSays, resumeFrom, says, shortPath, stepFrom, tidyName, type Facts, type StepId } from './setupFlow.ts';

export interface SetupHooks {
  /** The Chairman's name now ('' when he was never given one). */
  name(): string;
  /** How things stand now: the keys, the projects, the alerts. Read whenever something is drawn. */
  facts(): Omit<Facts, 'called'>;
  /** It is over. `name`: '' keeps "Chairman". `how`: gone through, or passed up. */
  named(name: string, how: 'tour' | 'skipped'): void;
  /** Look for project folders on this computer. Only ever called when asked for: the computer may ask to allow it. */
  findFolders(): Promise<ChatFolder[]>;
  addProject(dir: string): Promise<ChatProject>;
  /** Open the page where a folder is chosen by its path. */
  chooseFolder(): void;
  /** Turn notifications on. Resolves with a sentence when the computer said no. */
  setAlerts(on: boolean): Promise<string | null>;
  /** How far it got, to go on from there next time. */
  saved(progress: TourProgress): void;
  /** Something was done, for the local log of what is used. `n`: a count, when there is one. */
  did(step: StepId, what: string, n?: number): void;
}

export interface Setup {
  readonly el: HTMLElement;
  readonly done: boolean;
  focus(): void;
  /** Something changed (a project was added): what is asked follows it. */
  refresh(): void;
  /** The answer to a folder that was given by its path while this was going on. */
  saved(project: ChatProject): void;
  /** Private projects were hidden or shown: nothing that names one stays, on the page or for later. */
  privacy(): void;
}

/** How many folders are offered at first, and how many more each time. */
const FIRST = 4, MORE = 6;

/** `resume`: where a setup that was left goes on. */
export function startSetup(hooks: SetupHooks, resume: TourProgress | null = null): Setup {
  const root = document.createElement('div');
  root.className = 'oww-setup';
  const had = hooks.name();
  const facts = (): Facts => ({ ...hooks.facts(), called: had });
  const from = resumeFrom(resume);
  let at = from.at, passed = from.passed, done = false;
  const answered = [...from.answered];
  /** What is said first about the answer just given. */
  let ack: string | null = null;
  /** Something is awaited: this line stands in for the answers. */
  let busy: string | null = null, leave: { label: string; go(): void } | null = null, leaveTimer = 0;
  let note: { text: string; bad: boolean } | null = null;
  let found: ChatFolder[] | null = null, lookFailed = false, shown = FIRST;
  /** The projects that were here when the project step began or were shown again, the ones added since, and what those are called ('' for one that may not be named). */
  let known = new Set<string>();
  const counted = new Set<string>();
  let added: string[] = [];
  /** `ack` names projects. */
  let named = false;

  const step = () => STEPS[at] as StepId;
  const withFolder = (f = facts()) => f.projects.filter((p) => p.dir);
  const left = () => (found ? folderChoices(found, withFolder(), found.length).rows.length : 0);
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text?: string) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  };
  const answer = (label: string, go: string, main = false, data: Record<string, string> = {}) => {
    const b = el('button', main ? 'oww-main' : 'oww-quiet', label);
    b.type = 'button';
    b.dataset.go = go;
    Object.assign(b.dataset, data);
    return b;
  };
  const row = (...list: (HTMLElement | null)[]) => { const r = el('div', 'oww-acts'); r.append(...list.filter((b): b is HTMLElement => !!b)); return r; };

  function begin() {
    busy = null;
    note = null;
    if (step() === 'project') { found = null; lookFailed = false; shown = FIRST; known = new Set(withFolder().map((p) => p.id)); }
  }
  /** The step is answered: on to the next one (or straight to the name). */
  function advance(label: string, said: string | null = null, to = stepFrom(at + 1)) {
    answered[at] = label;
    at = Math.min(LAST, to);
    while (answered.length < at) answered.push('');
    ack = said;
    named = false;
    begin();
    hooks.saved({ at, answered: answered.slice(0, at), passed });
    hooks.did(step(), 'shown');
    draw();
    focus();
  }

  function ask(): HTMLElement[] {
    const f = facts();
    if (busy) {
      const live = el('p', 'oww-note', busy);
      live.setAttribute('role', 'status');
      return leave ? [live, row(answer(leave.label, 'leave'))] : [live];
    }
    const out: HTMLElement[] = [];
    const enough = withFolder(f).length ? 'Continue' : 'Not now';
    switch (step()) {
      case 'hello': out.push(row(answer('Set up', 'next', true), answer('Skip', 'pass'))); break;
      case 'project':
        if (found) {
          const { rows, more } = folderChoices(found, withFolder(f), shown);
          for (const folder of rows) {
            const b = answer('', 'add', false, { dir: folder.dir });
            b.className = 'oww-row';
            const words = el('span', 'oww-words');
            words.append(el('b', '', folder.name), el('small', '', shortPath(folder.dir)));
            b.append(words);
            out.push(b);
          }
          out.push(row(answer(enough, 'next', true), more > 0 ? answer('Show more', 'more') : null, answer('Choose a folder', 'choose')));
        } else out.push(row(answer(lookFailed ? 'Try again' : 'Find projects', 'find', true), answer('Choose a folder', 'choose'), answer(enough, 'next')));
        break;
      case 'alerts':
        if (f.alerts.can && !f.alerts.on) out.push(row(answer('Notify me', 'alerts', true), answer('Not now', 'next')));
        else out.push(row(answer('Continue', 'next', true)));
        break;
      case 'name': {
        const form = el('form', 'oww-form'), field = el('input'), save = el('button', 'oww-main', 'Save name');
        field.type = 'text';
        field.maxLength = NAME_MAX;
        field.placeholder = had || TITLE;
        field.autocomplete = 'off';
        field.spellcheck = false;
        field.setAttribute('aria-label', 'A name for the Chairman');
        save.type = 'submit';
        save.disabled = true;
        field.addEventListener('input', () => { save.disabled = !tidyName(field.value); });
        form.append(field, save);
        out.push(form, row(answer(`Keep ${had || TITLE}`, 'keep'), had ? answer(`Go back to ${TITLE}`, 'title') : null));
      }
    }
    if (note) {
      const p = el('p', `oww-note${note.bad ? ' bad' : ''}`, note.text);
      p.setAttribute('role', note.bad ? 'alert' : 'status');
      out.unshift(p);
    }
    return out;
  }
  function draw() {
    if (done) return;
    const held = root.contains(document.activeElement);
    const lines = says(step(), facts(), passed);
    root.replaceChildren(el('h3', '', HEADS[step()]), ...(ack ? [el('p', 'oww-ack', ack)] : []), ...lines.map((line) => el('p', '', line)), ...ask());
    if (held) focus();
  }
  /** The cursor goes to the box for the name, or to the first answer (never to a folder: a stray key must not add one). */
  function focus() { (root.querySelector<HTMLElement>('input') ?? root.querySelector<HTMLElement>('.oww-acts button'))?.focus({ preventScroll: true }); }

  function finish(given: string) {
    done = true;
    hooks.did('name', given ? 'named' : 'kept');
    hooks.named(given, passed ? 'skipped' : 'tour');
  }
  /** Projects that appeared since the step began (picked here, or on the page where a folder is chosen). */
  function noteAdded() {
    const fresh = withFolder().filter((p) => !known.has(p.id));
    for (const p of fresh) { count(p.id, p.name); note = { text: addedSays(p.name, left()), bad: false }; }
    return fresh.length > 0;
  }
  /** One more was added. It counts once, whichever way that was heard. */
  function count(id: string, name: string) {
    known.add(id);
    if (counted.has(id)) return;
    counted.add(id);
    added.push(name);
    hooks.did('project', 'added');
  }
  /** The answer to adding one. Whether it is new is said there: by now the list may have had it for a while, or not have it at all. */
  function noteAnswer(p: ChatProject) {
    if (p.made) count(p.id, p.hidden ? '' : p.name);
    if (p.hidden) note = { text: SAVED, bad: false };
  }
  type Got<T> = { ok: true; value: T } | { ok: false; why: string };
  /** What is awaited now. `cut`: private projects were hidden or shown meanwhile, so its answer is not shown. */
  let awaited: { cut: boolean } | null = null;
  /** While something is awaited the answers are away: `then` runs when it is back, whichever way it went. `late` runs instead when it was cut off. */
  function wait<T>(words: string, what: Promise<T>, then: (got: Got<T>) => void, out: { label: string; go(): void } | null = null, late: ((got: Got<T>) => void) | null = null) {
    const where = at, mine = awaited = { cut: false };
    folderWork = !!late;
    busy = words;
    leave = null;
    clearTimeout(leaveTimer);
    // Not answered after a while: a way to go on without it appears.
    if (out) leaveTimer = window.setTimeout(() => { if (busy && at === where && !done) { leave = out; draw(); focus(); } }, 2500);
    draw();
    const back = (got: Got<T>) => {
      if (mine.cut) { late?.(got); if (!busy && at === where) draw(); return; }
      if (at !== where || done || awaited !== mine) return;
      clearTimeout(leaveTimer);
      leave = null;
      busy = null;
      awaited = null;
      then(got);
      draw();
      focus();
    };
    what.then((value) => back({ ok: true, value }), (e: unknown) => back({ ok: false, why: e instanceof Error && e.message ? e.message : 'It did not work.' }));
  }
  let folderWork = false;

  root.addEventListener('click', (e) => {
    const hit = (e.target as HTMLElement).closest<HTMLElement>('[data-go]');
    if (!hit || done || (busy && hit.dataset.go !== 'leave')) return;
    const label = hit.textContent ?? '', alerts = facts().alerts;
    switch (hit.dataset.go) {
      case 'leave': { const out = leave; leave = null; busy = null; awaited = null; clearTimeout(leaveTimer); out?.go(); break; }
      case 'keep': finish(had); break;
      case 'title': finish(''); break;
      case 'pass': passed = true; hooks.did('hello', 'passed'); advance(label, null, LAST); break;
      case 'next': {
        const s = step(), off = alerts.can && !alerts.on;
        if (s === 'hello') hooks.did(s, 'setup');
        else if (s === 'project') hooks.did(s, added.length ? 'enough' : 'not_now', added.length);
        else if (s === 'alerts') hooks.did(s, off ? 'off' : 'ok');
        // One that may not be named makes it "Saved" for all of them.
        advance(label, s === 'project' ? (added.includes('') ? SAVED : after.projects(added)) : s === 'alerts' && off ? after.alertsOff : null);
        named = s === 'project' && added.length > 0;
        break;
      }
      case 'find':
        hooks.did('project', 'find');
        wait('Looking for your projects', hooks.findFolders(), (got) => {
          if (!got.ok) { lookFailed = true; note = { text: `The folders could not be read: ${got.why}`, bad: true }; hooks.did('project', 'find_failed'); return; }
          found = got.value;
          lookFailed = false;
          const n = left();
          hooks.did('project', 'found', n);
          note = { text: foundSays(n, found.length), bad: false };
        }, null, (got) => {
          // Hidden meanwhile. How it went still counts; what was found does not.
          if (got.ok) hooks.did('project', 'found', folderChoices(got.value, withFolder(), got.value.length).rows.length); else hooks.did('project', 'find_failed');
          if (step() === 'project' && !done && !busy && !found) note = { text: got.ok ? 'Private projects were hidden meanwhile. Look again.' : got.why, bad: true };
        });
        break;
      case 'more': shown += MORE; draw(); break;
      case 'add': {
        const dir = hit.dataset.dir ?? '', which = found?.find((x) => x.dir === dir);
        if (!which) break;
        wait(`Adding ${which.name}`, hooks.addProject(dir), (got) => {
          if (got.ok) { if (!got.value.hidden) noteAdded(); noteAnswer(got.value); return; }
          // It cannot be a project: say why, and do not offer it again.
          note = { text: `${which.name} could not be added: ${got.why}`, bad: true };
          found = (found ?? []).filter((x) => x.dir !== dir);
          hooks.did('project', 'add_failed');
        }, null, (got) => {
          const said = note;
          if (got.ok) noteAnswer(got.value); else { hooks.did('project', 'add_failed'); note = { text: 'The folder could not be added.', bad: true }; }
          if (step() !== 'project' || done || busy) note = said;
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
    }
  });
  // What is typed here is a name, not a key for the city.
  root.addEventListener('keydown', (e) => { if (e.target instanceof HTMLInputElement && e.key !== 'Escape') e.stopPropagation(); });
  root.addEventListener('submit', (e) => {
    e.preventDefault();
    const given = tidyName(root.querySelector('input')?.value ?? '');
    if (given && !done) finish(given.toLowerCase() === TITLE.toLowerCase() ? '' : given);
  });

  begin();
  hooks.did(step(), at ? 'resumed' : 'shown');
  draw();
  return {
    el: root,
    get done() { return done; },
    focus,
    refresh() {
      if (done || busy) return;
      if (step() === 'project') { if (noteAdded()) draw(); }
    },
    saved(p) {
      if (done) return;
      // It counts whatever is on the page by now. What is said there about folders is said on their own question only.
      const said = note;
      if (step() === 'project' && !busy && !p.hidden) noteAdded();
      noteAnswer(p);
      if (step() !== 'project' || busy) note = said; else draw();
    },
    privacy() {
      if (done) { root.replaceChildren(); return; }
      found = null;
      lookFailed = false;
      shown = FIRST;
      added = added.map(() => '');
      if (named) ack = SAVED;
      if (step() === 'project') note = null;
      // The ones that come into view again were here before.
      for (const p of withFolder()) known.add(p.id);
      if (awaited && folderWork) { awaited.cut = true; awaited = null; busy = null; }
      draw();
    },
  };
}
