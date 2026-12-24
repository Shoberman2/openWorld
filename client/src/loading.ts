// The screen between the landing page and the city: what is being done, with a check on what is finished, and a way
// to try again when it stops. It is up from the click until the city has been drawn, and it is a real modal dialog:
// while it is up, the keyboard and a screen reader stay in it. When it may go away is decided in startState.ts.
import { DEMO } from './demo.ts';
import { showDownloads } from './download.ts';
import { esc } from './esc.ts';
import { prefs } from './prefs.ts';
import { StartState } from './startState.ts';

const $ = (id: string) => document.getElementById(id)!;
/** No news for this long: offer to start over, and keep going meanwhile. */
const SLOW = 25_000;

const state = new StartState();
let retry = () => location.reload();
let slow: ReturnType<typeof setTimeout> | undefined;
let step = '';
let title = '';
/** The question waiting for an answer, to put again when the picture was lost and came back over it. */
let question: (() => void) | null = null;
const waiting: (() => void)[] = [];

const box = () => $('loading') as HTMLDialogElement;

// The game's keys are read from the window, wherever the focus is: none of them get through while this is up.
// (What the browser does with a key by itself, such as Tab, Enter on a button or Escape, still happens. Letting go of
// a key is let through, so nothing stays held down.)
for (const type of ['keydown', 'keypress'] as const) window.addEventListener(type, (e) => {
  if (!state.up) return;
  e.stopImmediatePropagation();
  // With nothing to press yet, Tab would leave the page.
  if (e.key === 'Tab' && box().open && !$('loading-actions').childElementCount) e.preventDefault();
}, true);

function open() {
  const el = box();
  if (document.pointerLockElement) document.exitPointerLock();
  el.classList.remove('hidden');
  if (!el.open) el.showModal();
}
function close() {
  clearTimeout(slow);
  const el = box();
  el.classList.add('hidden');
  if (el.open) el.close();
  // Closing hands the focus back to the landing page's button, which is gone: the city has it now.
  if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body && document.activeElement.checkVisibility?.() === false) document.activeElement.blur();
  for (const run of waiting.splice(0)) run();
}

function actions(...list: [label: string, solid: boolean, run: () => void][]) {
  const had = $('loading-actions').contains(document.activeElement);
  $('loading-actions').replaceChildren(...list.map(([label, solid, run]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `lp-pill ${solid ? 'lp-solid' : 'lp-ghost'}`;
    b.textContent = label;
    b.addEventListener('click', run);
    return b;
  }));
  if (had) box().focus();
}
/** The landing page, whatever link brought you here. */
const backToStart = () => { location.assign(location.pathname); };

function stop(heading: string, text: string, detail: string, ...list: Parameters<typeof actions>) {
  clearTimeout(slow);
  open();
  box().classList.add('stopped');
  $('loading-title').textContent = heading;
  $('loading-text').innerHTML = `${esc(text)}${detail ? `<small>${esc(detail)}</small>` : ''}`;
  actions(...list);
  // What to do about it is where the keyboard is; the dialog's name and text are read with it.
  $('loading-actions').querySelector('button')?.focus();
}
/** Back from a stop to the steps. */
function resume() {
  box().classList.remove('stopped');
  $('loading-title').textContent = title;
  $('loading-text').textContent = step;
  actions();
  box().focus();
  watch();
}
function watch() {
  clearTimeout(slow);
  slow = setTimeout(() => {
    if (state.phase !== 'loading') return;
    $('loading-text').textContent = 'This is taking longer than usual.';
    actions(['Try again', false, () => retry()]);
  }, SLOW);
}

export const loading = {
  show(name: string, again: () => void) {
    retry = again;
    step = '';
    title = `Opening ${name}`;
    state.show();
    box().dataset.theme = prefs.chatTheme === 'dark' ? 'dark' : 'light';
    box().classList.remove('stopped');
    // Escape has nothing to go back to. (Pressed twice, some browsers close a dialog all the same: it is opened again.)
    box().oncancel = (e) => e.preventDefault();
    box().onclose = () => { if (state.up) { open(); ($('loading-actions').querySelector('button') ?? box()).focus(); } };
    $('loading-title').textContent = title;
    $('loading-steps').replaceChildren();
    actions();
    open();
    box().focus();
  },
  /** What is being done now ("Building Default City: 3 of 9…"). A new step checks off the one before it. */
  say(message: string) {
    if (!state.up) return;
    const [now, detail = ''] = message.replace(/…$/, '').split(/: (.*)/);
    const steps = $('loading-steps');
    if (now !== step) {
      step = now;
      steps.lastElementChild?.classList.add('done');
      const li = document.createElement('li');
      li.innerHTML = `<i aria-hidden="true"></i><span>${esc(now)}</span><small></small>`;
      steps.append(li);
      if (state.phase === 'loading') $('loading-text').textContent = message;
    }
    steps.lastElementChild!.querySelector('small')!.textContent = detail;
    if (state.phase !== 'loading') return;
    actions();
    watch();
  },
  /** The city has been drawn. A failure that is on the screen stays there. */
  done() { if (state.done()) close(); },
  /** It stopped before the city was up. */
  fail(text: string, detail = '') {
    if (state.fail()) stop('The City Did Not Open', text, detail, ['Try again', true, () => retry()], ['Back to start', false, backToStart]);
  },
  noWebGL() {
    if (!state.fail()) return;
    stop('This Browser Can\u2019t Draw The City', 'The city needs WebGL 2, which is off or missing here. Open this page in an up-to-date Chrome, Edge, Firefox or Safari.', '',
      ...(DEMO ? [['Download app', true, showDownloads] as [string, boolean, () => void]] : []), ['Back to start', !DEMO, backToStart]);
  },
  /** The city is ready but the place you were going to is not: go again, or carry on without it. */
  ask(heading: string, text: string): Promise<'again' | 'on'> {
    return new Promise((answer) => {
      const say = (a: 'again' | 'on') => () => { question = null; state.answered(); resume(); answer(a); };
      question = () => stop(heading, text, '', ['Try again', true, say('again')], ['Go to the city', false, say('on')]);
      if (state.ask()) question();
    });
  },
  /** The graphics card dropped the page (out of memory, a driver restart) and the city is not being drawn again. */
  lost() {
    if (state.lost()) stop('The City Stopped Drawing', 'Your graphics card ran out of memory or restarted. Open the city again to carry on.', '', ['Open it again', true, () => retry()], ['Back to start', false, backToStart]);
  },
  /** Whole frames are being drawn: a lost picture is back. */
  drawn() {
    if (!state.drawn()) return;
    if (state.phase === 'away') { box().classList.remove('stopped'); close(); }
    else if (state.phase === 'asking') question?.();
    else resume();
  },
  /** Once nothing covers the city (now, when nothing does): for what is only shown for a while, or takes the focus. */
  afterwards(run: () => void) { if (state.up) waiting.push(run); else run(); },
};
