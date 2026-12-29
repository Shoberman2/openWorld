import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { pathToFileURL } from 'node:url';
import type { Host } from './agent-processes.ts';
import { oneLine } from '../shared/bot.ts';
import { bringForward, canType, editorFolder, SCRIPTS, standing, typeInto, written, type Look, type Seat, type Say, type Stands } from './bring-back.ts';

const on = (t: TestContext, platform: NodeJS.Platform) => { const was = process.platform; Object.defineProperty(process, 'platform', { value: platform }); t.after(() => Object.defineProperty(process, 'platform', { value: was })); };
/** Programs that answer as they are told to here, and a list of what they were asked. */
function programs(answers: [RegExp, string | null][] = []) {
  const asked: string[][] = [], ask: Say = async (bin, args, input) => {
    asked.push([bin, ...args, ...(input && !/osascript/.test(bin) ? [`< ${input}`] : [])]);
    const [, out] = answers.find(([is]) => is.test([bin, ...args].join(' '))) ?? [null, ''];
    return { ok: out !== null, out: out ?? 'execution error: Not authorized to send Apple events to Terminal. (-1743)' };
  };
  return { asked, ask };
}
const seat = (name: string, kind: 'terminal' | 'editor' | 'app' | 'tmux' = 'terminal', app = `/Applications/${name}.app`): Seat => ({ pid: 7, tty: 'ttys003', dir: '/work/a b', host: { name, kind, ...(kind === 'tmux' ? {} : { app }) } });

/** It asks for nothing, however often that is looked at. */
const idle = () => 'idle' as const;
/** It stands like this, one after the other, and then as it did last. */
const stands = (...all: Stands[]) => { let n = 0; return () => all[Math.min(n++, all.length - 1)]; };

test('the tab of a terminal is found by its tty, which is given to the script and not written into it', async (t) => {
  on(t, 'darwin');
  for (const name of ['Terminal', 'iTerm2', 'Ghostty']) {
    const { asked, ask } = programs([[/osascript/, 'ok']]);
    assert.equal(await bringForward(seat(name), undefined, ask), 'shown', name);
    assert.deepEqual(asked, [['/usr/bin/osascript', '-', '/dev/ttys003', '/work/a b']]);
  }
  for (const { text } of SCRIPTS) assert.doesNotMatch(text, /ttys|\$\{|do shell script/);
});

test('when macOS does not allow it the app comes to the front, and that is said', async (t) => {
  on(t, 'darwin');
  const no = programs([[/osascript/, null], [/open/, '']]);
  assert.equal(await bringForward(seat('Terminal'), undefined, no.ask), 'denied');
  assert.deepEqual(no.asked.at(-1), ['/usr/bin/open', '-a', '/Applications/Terminal.app']);
  assert.equal(await bringForward(seat('Terminal'), undefined, programs([[/osascript/, 'gone']]).ask), 'gone');
  assert.equal(await bringForward(seat('Ghostty'), undefined, programs([[/osascript/, 'app'], [/open/, '']]).ask), 'app');
  assert.equal(await bringForward(seat('Warp'), undefined, programs([[/open/, '']]).ask), 'app');
  assert.equal(await bringForward({ ...seat('Terminal'), host: null }, undefined, programs().ask), 'cannot');
});

test('a pane of tmux is chosen, and then the terminal that shows it', async (t) => {
  on(t, 'darwin');
  const answers: [RegExp, string][] = [[/list-panes/, '/dev/ttys001 %1 @1 $1\n/dev/ttys003 %4 @2 $1'], [/list-clients/, '10 /dev/ttys020 $9\n5 /dev/ttys021 $1'], [/osascript/, 'ok']];
  process.env.TMUX = '/tmp/own,1,0';
  t.after(() => { delete process.env.TMUX; });
  const { asked, ask } = programs(answers);
  assert.equal(await bringForward(seat('tmux', 'tmux'), (tty) => (tty === 'ttys021' ? { name: 'iTerm2', kind: 'terminal' } : null), ask), 'shown');
  assert.deepEqual(asked.slice(1).map((a) => a.slice(0, 7).join(' ')), ['tmux -S /tmp/own select-window -t @2', 'tmux -S /tmp/own select-pane -t %4', 'tmux -S /tmp/own list-clients -F #{client_activity} #{client_tty} #{session_id}', '/usr/bin/osascript - /dev/ttys021 /work/a b']);
  // Nobody looks at it: there is no window to bring.
  assert.equal(await bringForward(seat('tmux', 'tmux'), () => null, programs([answers[0], [/list-clients/, '']]).ask), 'unseen');
  assert.equal(await bringForward(seat('tmux', 'tmux'), () => null, programs([[/list-panes/, '/dev/ttys999 %1 @1 $1']]).ask), 'gone');
});

test('WezTerm and kitty are asked in their own words', async (t) => {
  on(t, 'darwin');
  const wez = programs([[/cli list/, JSON.stringify([{ pane_id: 3, tty_name: '/dev/ttys001' }, { pane_id: 8, tty_name: '/dev/ttys003' }])]]);
  assert.equal(await bringForward(seat('WezTerm'), undefined, wez.ask), 'shown');
  assert.ok(wez.asked.some((a) => a.slice(1).join(' ') === 'cli activate-pane --pane-id 8'));
  const kitty = programs();
  assert.equal(await bringForward(seat('kitty'), undefined, kitty.ask), 'shown');
  assert.deepEqual(kitty.asked[0].slice(1), ['@', 'focus-window', '--match', 'pid:7']);
  // Without its remote control there is only the app.
  assert.equal(await bringForward(seat('kitty'), undefined, programs([[/focus-window/, null], [/open/, '']]).ask), 'app');
});

test('an editor comes to the front with the window that has the folder, and never opens another one', async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'ow-editor-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  on(t, 'darwin');
  const at = join(home, 'Library', 'Application Support', 'Code', 'User', 'globalStorage');
  mkdirSync(at, { recursive: true });
  const folder = (dir: string) => ({ folder: pathToFileURL(dir).href });
  writeFileSync(join(at, 'storage.json'), JSON.stringify({ windowsState: { lastActiveWindow: folder('/work/other'), openedWindows: [folder('/work'), folder('/work/my app'), { folder: 'vscode-remote://x/y' }, {}] } }));
  assert.equal(editorFolder('VS Code', '/work/my app/src', home), '/work/my app');
  assert.equal(editorFolder('VS Code', '/work/my apple', home), '/work');
  assert.equal(editorFolder('VS Code', '/elsewhere', home), null);
  assert.equal(editorFolder('Cursor', '/work/my app', home), null);
  const { asked, ask } = programs();
  assert.equal(await bringForward(seat('Zed', 'editor'), undefined, ask), 'app');
  assert.deepEqual(asked, [['/usr/bin/open', '-a', '/Applications/Zed.app']]);
});

const RULE = '─'.repeat(60);
/**
 * A window with an agent in it. What is typed really stands in it: at the end of `draft`, or where `at` says. Of more than `high` lines the
 * box shows the last ones. `too`: what somebody else writes there right after the so-manieth piece. `keeps`: an Enter does not send them. `low`: the window has only
 * a few lines.
 */
function agentWindow(over: { draft?: string; hint?: string; /** Which agent sits there. */ app?: string; at?: number; wide?: number; high?: number; too?: (n: number) => string; keeps?: boolean; low?: boolean; screen?: (box: string) => string } = {}) {
  const { hint = '', wide = 58, high = 40 } = over, did: string[] = [];
  let line = over.draft ?? '', at = over.at ?? line.length, pieces = 0;
  const box = () => `❯ ${line ? line.match(new RegExp(`.{1,${wide}}`, 'gsu'))!.slice(-high).join('\n  ') : hint}`, put = (what: string) => { line = line.slice(0, at) + what + line.slice(at); at += what.length; };
  const ask: Say = async (bin, args, input = '') => {
    const all = `${args.join(' ')} ${input}`, applescript = /osascript/.test(bin);
    if (args.includes('list-panes')) return { ok: true, out: '/dev/ttys003 %4 @2 $1' };
    if (/cli list/.test(all)) return { ok: true, out: '[{"tty_name":"/dev/ttys003","pane_id":3}]' };
    if (/capture-pane|get-text|history of t|return "=" &/.test(all)) { did.push('see'); return { ok: true, out: `${applescript ? '=' : ''}${(over.screen ?? ((b) => `● Done.${'\n'.repeat(over.low ? 2 : 14)}${RULE}\n${b}\n${RULE}\n ? for shortcuts`))(box())}` }; }
    const enter = args.at(-1) === 'Enter' || input === '\r' || /write text ""|do script ""|send key "enter"/.test(input), words = applescript ? args[3] : args.at(-2) === '--' ? args.at(-1) : /send-text/.test(all) ? input : undefined;
    if (!enter && words === undefined) return { ok: true, out: 'ok' };
    if (!enter) { put(words!); put(over.too?.(++pieces) ?? ''); } else if (!over.keeps) { line = ''; at = 0; }
    did.push(enter ? 'enter' : words!);
    return { ok: true, out: 'ok' };
  };
  return { ask, did };
}
const none = async () => {}, goesOn = () => false;

test('what is typed is one line of plain letters, and Enter comes after it', async (t) => {
  on(t, 'darwin');
  assert.equal(oneLine(' say\n\nit \u001b[31mred\u0003\r\n\tnow\u2028 '), 'say it [31mred now');
  assert.equal(oneLine(' x =  1;  // two spaces '), 'x =  1;  // two spaces');
  const order: string[] = [], wait = async (ms: number) => { order.push(`wait ${ms}`); }, w = agentWindow();
  const said: Say = async (...all) => { const n = w.did.length, how = await w.ask(...all); order.push(w.did.length > n ? w.did.at(-1)! : 'found'); return how; };
  assert.equal(await typeInto(seat('iTerm2'), '"; do shell script "x\n--', () => { order.push('look'); return 'idle'; }, goesOn, said, wait), 'sent');
  // The window is found first, and what it shows is read. Then its app is asked right before the words, and again right before Enter.
  assert.deepEqual(order, ['found', 'see', 'look', '"; do shell script "x --', 'wait 400', 'see', 'look', 'see', 'enter', 'wait 400', 'see']);
  // Long words go in by pieces, and each is seen before the next one. Where the box has only room for their end, Enter is not pressed.
  const long = 'go through all the files of this folder and tell me about each of them '.repeat(9).slice(0, 600).trim(), typed = (did: string[]) => did.filter((one) => !/^(?:see|enter)$/.test(one));
  for (const high of [40, 6]) {
    const two = agentWindow({ high }); assert.equal(await typeInto(seat('iTerm2'), long, idle, goesOn, two.ask, none), high > 6 ? 'sent' : 'partly', String(high)); assert.equal(typed(two.did).join(''), long); assert.equal(typed(two.did)[0], 'go through all the '); assert.ok(typed(two.did).every((one) => one.length <= 200));
    assert.deepEqual(two.did.slice(0, 5), ['see', 'go through all the ', 'see', typed(two.did)[1], 'see']); assert.deepEqual(two.did.slice(-3), high > 6 ? ['see', 'enter', 'see'] : [typed(two.did).at(-1), 'see', 'see']);
  }
  // Terminal gets all of them at once, and more than it can keep would be cut off and sent all the same.
  for (const [words, how, asked] of [['é'.repeat(501), 'long', 0], [long, 'sent', 1]] as const) { const w = agentWindow(); let n = 0; assert.deepEqual([await typeInto(seat('Terminal'), words, () => (n++ ? 'running' : 'idle'), goesOn, w.ask, none), typed(w.did).length], [how, asked]); }
  // Behind a file at the end the list of files would be open, and Enter would take one of them.
  for (const [words, last] of [['look at @docs/plan.md', 'look at @docs/plan.md '], ['@notes', '@notes '], ['write to alex@example.com', 'write to alex@example.com'], ['look at @docs now', 'look at @docs now']]) { const w = agentWindow(); assert.deepEqual([await typeInto(seat('iTerm2'), words, idle, goesOn, w.ask, none), typed(w.did).join('')], ['sent', last]); }
  // Nothing is typed where that is not allowed, where the window is gone, or when it is not idle any more by then.
  const type = async (name: string, look: () => 'idle' | 'running' | 'other', ...answers: [RegExp, string | null][]) => { const { asked, ask } = programs(answers); return [await typeInto(seat(name), 'hello', look, goesOn, ask, none), asked.filter((a) => a.includes('hello')).length, asked.length]; };
  assert.deepEqual(await type('Terminal', idle, [/osascript/, null]), ['denied', 0, 1]);
  assert.deepEqual(await type('Terminal', idle, [/osascript/, 'gone']), ['gone', 0, 1]);
  assert.deepEqual(await type('Ghostty', idle, [/osascript/, 'app']), ['cannot', 0, 1]); // an earlier version, which does not say which terminal is which
  for (const now of ['running', 'other'] as const) { const { ask, did } = agentWindow(); assert.deepEqual([await typeInto(seat('iTerm2'), 'hello', stands(now), goesOn, ask, none), ...did], ['not', 'see']); }
  // Something is asked there by now: Enter would be an answer to it. The words are there, and that is said.
  for (const now of ['running', 'other'] as const) { const { ask, did } = agentWindow(); assert.deepEqual([await typeInto(seat('iTerm2'), 'hello', stands('idle', now), goesOn, ask, none), ...did], ['held', 'see', 'hello', 'see', 'see']); }
  for (const s of [seat('VS Code', 'editor'), seat('Warp'), { ...seat('Terminal'), tty: null }, { ...seat('Terminal'), host: null }]) assert.equal(await typeInto(s, 'hello', idle, goesOn, programs().ask, none), 'cannot');
  assert.equal(await typeInto(seat('Terminal'), ' \n ', idle, goesOn, programs().ask, none), 'cannot');
  assert.deepEqual(['Terminal', 'iTerm2', 'Ghostty', 'WezTerm', 'kitty', 'Warp'].map((name) => canType(seat(name).host)), [true, true, true, true, true, false]);
});

test('in Terminal the words come with an Enter of their own, so the line has to be empty before', async (t) => {
  on(t, 'darwin');
  const type = async (over: Parameters<typeof agentWindow>[0], ...how: ('idle' | 'running' | 'other')[]) => { const { ask, did } = agentWindow(over); let waited = 0; return [await typeInto({ ...seat('Terminal'), app: over?.app }, 'push', stands(...how), goesOn, ask, async (ms) => { waited += ms; }), ...did, waited]; };
  // It is at work, at once or a little later.
  assert.deepEqual(await type({}, 'idle', 'running'), ['sent', 'see', 'push', 400]);
  assert.deepEqual(await type({ app: 'gemini', hint: '  Type your message or @path/to/file' }, 'idle', 'idle', 'idle', 'running'), ['sent', 'see', 'push', 1200]);
  // How a hint begins can be a draft of yours, and so can the hint of another agent. Then nothing is typed. One that shows that it was cut off is a hint.
  for (const over of [{ app: 'cursor', draft: 'Plan, search, build ' }, { app: 'kimi', draft: 'Add a follow-up' }, { draft: 'Add a follow-up' }]) assert.deepEqual(await type(over, 'idle'), ['taken', 'see', 0]);
  assert.equal((await type({ app: 'cursor', hint: 'Plan, search, bui…' }, 'idle', 'running'))[0], 'sent');
  // It took the words for something pasted, and has them in its box: that is where Enter goes. When they stand there no more, or not alone, it does not.
  assert.deepEqual(await type({}, 'idle'), ['sent', 'see', 'push', 'see', 'enter', 'see', 3600]);
  // That one is no better than its word either: they still stand there.
  assert.deepEqual(await type({ keeps: true }, 'idle'), ['typed', 'see', 'push', 'see', 'enter', ...Array(8).fill('see'), 6400]);
  let seen = 0; assert.deepEqual(await type({ screen: (box) => (seen++ ? `${RULE}\n❯ \n${RULE}` : `${RULE}\n${box}\n${RULE}`) }, 'idle'), ['unknown', 'see', 'push', 'see', 3200]);
  // It asks something, maybe because of these words.
  assert.deepEqual(await type({}, 'idle', 'idle', 'other'), ['held', 'see', 'push', 800]);
  assert.deepEqual(await type({}, 'other'), ['not', 'see', 0]);
  // Something is written there, or there is no line to write on: not a letter.
  for (const draft of ['TODO: ', 'half a thought', 'Plan', 'Add a follow-up mail to the harbor']) assert.deepEqual(await type({ draft }, 'idle'), ['taken', 'see', 0], draft);
  // It is stopped while the window is looked at, or something is written there while its app is asked.
  for (const [n, how] of [[0, ['not', 'see']], [1, ['held', 'see', 'push', 'see']]] as const) { const w = agentWindow(); let asked = 0; assert.deepEqual([await typeInto(seat('Terminal'), 'push', idle, () => asked++ >= n, w.ask, none), ...w.did], how); }
  let late = false; const w = agentWindow({ screen: (box) => `${RULE}\n${late ? '❯ half a thought' : box}\n${RULE}` });
  assert.deepEqual([await typeInto(seat('Terminal'), 'push', () => new Promise((done) => { setTimeout(() => { late = true; done('idle'); }, 300); }), goesOn, w.ask, none), ...w.did], ['taken', 'see', 'see']);
  for (const screen of ['Allow changes? [y/N] ', '│ Do you trust the files in this folder? │\n│ ❯ 1. Yes                               │\n│   2. No (Esc)                          │\n╰────────────────────────────────────────╯', '']) assert.deepEqual(await type({ screen: () => screen }, 'idle'), ['nowhere', 'see', 0], screen);
});

/** The end of the window of each, as it was seen on 24 December 2026, 90 columns wide. */
const wide = '─'.repeat(90), GEMINI = (line: string, ...more: string[]) => [' > Say one OWOK', '✦ ok', '                                                                          ? for shortcuts', wide, ' Shift+Tab to accept edits', wide, line, ...more, wide, ' workspace (/directory)                                   sandbox                  /model', ' /private/tmp/work/a                                      no sandbox                 Auto', ''].join('\n');
const COPILOT = (line: string, ...more: string[]) => ['│   ▔▔▔▔                              │                                                │', '╰──────────────────────────────────────────────────────────────────────────────────────╯', ' ● MCP Servers reloaded: 0 servers connected', '', ' /private/tmp/.../a                       Run on: This computer ctrl+e change environment', wide, line, ...more, wide, ' ← open sidebar · Interactive · Manual Approval · / commands · tab next tab      stand-in'].join('\n');
const KIMI = (line: string, ...more: string[]) => [' ❯ Say one OWOK', ' ● ok', '  Worked for 1s · done 6:29 AM', ` ╭${'─'.repeat(86)}╮`, ...[line, ...more].map((text) => ` │ ${text.padEnd(85)}│`), ` ╰${'─'.repeat(86)}╯`, ' fake-1  ~/work/a  main                            /theme to switch the terminal UI theme', '                                                               context: 24% (22.6k/97.7k)'].join('\n');
const AGY = (line: string, ...more: string[]) => ['      ▄▀▀▄        Antigravity CLI 1.6.4', ' ┃ esc to dismiss', wide, line, ...more, wide, '? for shortcuts                                                  auto · Gemini Neon · high'].join('\n');

test('what stands on the line to write on is read from the windows of the real programs', () => {
  const start = 'Please go through all the files of this folder and tell me about each of them', next = 'Please go through all the files of this folder and tell me about each of', said = 'push it to main';
  for (const [window, sign] of [[GEMINI, ' > '], [GEMINI, ' * '], [COPILOT, '❯ '], [KIMI, '> '], [AGY, '> ']] as const) {
    const how = (...lines: string[]) => standing(window(`${sign}${lines[0]}`, ...lines.slice(1)), said);
    assert.equal(written(window(sign)), ''); assert.equal(how(said), 'alone'); assert.equal(how(''), null); assert.equal(how('Type your message or @path/to/file'), null);
    // Behind a draft, in front of one, in the middle of one, on the last line of one that is wrapped, and above one that begins with an empty line.
    for (const lines of [[`TODO: ${said}`], [`${said}half a thought`], [`one ${said} two`], [start, `  ${next} ${said}`], [said, '', '  half a thought'], ['', `  ${said}`, '  half a thought']]) assert.equal(how(...lines), 'beside', lines.join('/'));
    // Broken where the box ends, wherever that is.
    assert.equal(standing(window(`${sign}${start}`, `  ${next}`), `${start} ${next}`), 'alone'); assert.equal(how('push it', '  to main'), 'alone');
  }
  // What you said before is not it, a list is not it, and neither is a question with choices, one for a single key, or the shell of Gemini CLI.
  assert.equal(standing(GEMINI(' > ').replace('Say one OWOK', said), said), null);
  assert.equal(written(`${wide}\n text\n * a point\n * another one\n`), null); assert.equal(written(' ❯ Say one OWOK\n ● ok\n\nAllow changes? [y/N] '), null);
  const shell = GEMINI(' !   Type your shell command').split('\n').slice(2).join('\n'), grok = '      Do you trust the contents of this directory?\n\n             Yes, proceed                 y\n             No, quit                     n\n';
  // A box that is still in sight, and a question below it. (The files of the app can say nothing of it yet.)
  for (const [window, sign] of [[GEMINI, ' > '], [COPILOT, '❯ '], [KIMI, '> '], [AGY, '> ']] as const) for (const asks of ['Allow changes? [y/N] ', 'Overwrite the file (y/n): ', 'Go on?', '  Allow this?  █', ' a allow · d deny', ' ↵ to confirm · esc to cancel', 'Press Enter to approve', ' ❯ 1. Yes\n   2. No', '╭──────────╮\n│ Go ahead │\n╰──────────╯', 'one\ntwo\nthree\nfour\nfive']) assert.equal(written(`${window(sign)}\n\n${asks}\n`), null, asks);
  // What the real ones have below it for a command is no question, and neither is how one is set.
  for (const set of ['Manual Approval', 'Allow All']) assert.equal(written(COPILOT('❯ push').replace('Manual Approval', set)), 'push', set);
  assert.equal(written(KIMI('> /help').replace(/(╯)(\n fake-1)/, '$1\n │   → help        Show available commands and shortcuts                                │$2')), '/help');
  assert.equal(written(GEMINI(' > /help').replace(' workspace (', ' help   For help on gemini-cli\n workspace (')), '/help');
  for (const screen of [COPILOT('│ ❯ 1. Yes', '│   2. Yes, and remember this folder'), 'Allow changes? [y/N] ', shell, grok, GEMINI(" >   Press 'i' for INSERT mode."), '']) assert.equal(written(screen), null, screen);
  assert.equal(standing(null, said), null); assert.equal(standing(KIMI('> '), '|'), null);
  // Words that repeat themselves, half drawn: they are not there yet, and that is not something else.
  for (const [n, of] of [[1, 2], [2, 4], [3, 4]]) assert.equal(standing(COPILOT(`❯ ${'go on, '.repeat(n * 10)}`), 'go on, '.repeat(of * 10), 'go on, '.repeat(5)), null, `${n} of ${of}`);
  // Longer than the box: it shows the end, with its sign in front, and has to show the last piece and more. (Kimi Code writes how much is above.) That is not all of them, whatever is missing in front.
  const all = `${start} ${next} the boats`, five = [start, next, next, next, 'the boats'], full = five.join(' '), box = (...lines: string[]) => COPILOT(`❯ ${lines[0]}`, ...lines.slice(1).map((line) => `  ${line}`));
  assert.equal(standing(box(...five), full, 'the boats'), 'alone');
  for (const n of [1, 7, 30, 60, start.length + 1]) assert.equal(standing(n > start.length ? box(...five.slice(1)) : box(five[0].slice(n), ...five.slice(1)), full, 'the boats'), 'end', String(n));
  assert.equal(standing(COPILOT('❯ the boats'), all, 'boats'), 'end'); assert.equal(standing(COPILOT('❯ the boats'), all, 'the boats'), null);
  const end = KIMI(`> ${next.slice(30)}`, `  ${next}`, `  ${next}`, '  the boats').replace(/╭─{37}/, '╭───── ↑ 28 more ─────');
  assert.deepEqual([standing(end, full, 'each of the boats'), standing(end, full), standing(end, full, five.join(' ').slice(60)), standing(end.replace('tell me', 'tell xme'), full, 'each of the boats'), standing(end.replace('the boats', 'the boatsx'), full, 'each of the boats')], ['end', null, null, 'beside', 'beside']);
  const orders = 'Do not decommission the old production database before making backups'; assert.equal(standing(box('decommission the', 'old production', 'database before', 'making backups'), orders, 'the old production database before making backups'), 'end');
  // A sign of yours that looks like an edge counts, but for one at the end of a line, where an edge is taken off.
  for (const [window, sign] of [[COPILOT, '❯ '], [KIMI, '> ']] as const) assert.deepEqual([['push | now'], ['push now'], ['cat a |', '  grep b'], ['| a | b |'], ['| a  b |'], ['delete logs/old'], ['delete logs/ old'], ['delete', '  logs/old']].map((lines, i) => standing(window(`${sign}${lines[0]}`, ...lines.slice(1)), ['push | now', 'push | now', 'cat a | grep b', '| a | b |', '| a | b |', 'delete logs/old', 'delete logs/old', 'delete logs/old'][i])), ['alone', null, 'alone', 'alone', null, 'alone', null, 'alone']);
});

test('Enter is not pressed when something was written there already', async (t) => {
  on(t, 'darwin');
  process.env.TMUX = '/tmp/own,1,0';
  t.after(() => { delete process.env.TMUX; });
  const long = 'paint all the boats in the harbor red, and the big one blue', first = 'paint all the boats in ', rest = 'the harbor red, and the big one blue', much = 'paint all the boats that are in the harbor red, '.repeat(12).trim(), wait = (after: number) => (n: number) => (n === after ? ' wait' : '');
  for (const [name, kind] of [['tmux', 'tmux'], ['iTerm2', 'terminal'], ['WezTerm', 'terminal'], ['kitty', 'terminal']] as const) {
    const type = async (over: Parameters<typeof agentWindow>[0], words = 'push', look: Look = idle) => { const { ask, did } = agentWindow(over); return [await typeInto({ ...seat(name, kind), app: over?.app }, words, look, goesOn, ask, none), ...did.filter((one, i) => one !== 'see' || did[i - 1] !== 'see')]; };
    assert.deepEqual(await type({}), ['sent', 'see', 'push', 'see', 'enter', 'see'], name);
    assert.deepEqual(await type({ hint: 'a hint that nobody knows here' }, long), ['sent', 'see', first, 'see', rest, 'see', 'enter', 'see'], name);
    // Something else took the Enter, as a list that is open there: they still stand in the box, and it is not said that they went. Unless it is at work by then, and only draws late.
    // One that asks something by now while they still stand there was not asked that by them: Enter can have chosen in a list.
    for (const [now, how] of [['idle', 'typed'], ['other', 'typed'], ['running', 'sent'], ['asks', 'typed']] as const) assert.deepEqual(await type({ keeps: true }, 'push', stands('idle', 'idle', now)), [how, 'see', 'push', 'see', 'enter', 'see'], name);
    // Words that are just what the app draws into an empty box: they still stand there, and nobody took them.
    assert.equal((await type({ app: 'cursor', keeps: true }, 'Add a follow-up'))[0], 'typed', name);
    // How they begin is taken away while its app is asked for the last time, or right behind the first piece. What is left is not what was to be sent.
    for (const [words, less] of [['In staging only, deploy the new API and run a smoke test', 'deploy the new API and run a smoke test'], ['Do not deploy the new API', 'deploy the new API']]) {
      let asks = 0, gone = false; const w = agentWindow({ wide: 28, screen: (box) => `${RULE}\n${gone ? `❯ ${less.match(/.{1,28}(?:\s|$)/g)!.join('\n  ')}` : box}\n${RULE}` });
      assert.deepEqual([await typeInto(seat(name, kind), words, () => { if (++asks > 2) gone = true; return 'idle'; }, goesOn, w.ask, none), w.did.includes('enter')], ['partly', false], `${name} ${words}`);
      let looks = 0; const v = agentWindow({ wide: 18, screen: (box) => `${RULE}\n${looks++ < 2 ? box : `❯ ${box.replace(/\s+/g, ' ').slice(2).slice(words.length - less.length).match(/.{1,18}(?:\s|$)/g)?.join('\n  ') ?? ''}`}\n${RULE}` });
      assert.deepEqual([['partly', 'unseen'].includes(await typeInto(seat(name, kind), words, idle, goesOn, v.ask, none)), v.did.includes('enter')], [true, false], `${name} ${words}, early`);
    }
    // It asks something by now, and they do not stand there any more: that is a turn of its own.
    for (const box of [null, '❯ ']) { const w: ReturnType<typeof agentWindow> = agentWindow({ screen: (now) => (!w.did.includes('enter') ? `${RULE}\n${now}\n${RULE}` : box === null ? 'Allow changes? [y/N] ' : `${RULE}\n${box}\n${RULE}`) }); assert.equal(await typeInto(seat(name, kind), 'push', stands('idle', 'idle', 'asks'), goesOn, w.ask, none), 'sent', `${name} asks ${box}`); }
    // It took a file of a list, and the box has more than the words now. Or a question stands there, and nobody knows what came of them. A new hint is no word of yours.
    for (const [box, how] of [['❯ push/me.md', 'typed'], ['❯ Try "fix the lights"', 'sent'], [null, 'unknown']] as const) { const w: ReturnType<typeof agentWindow> = agentWindow({ screen: (now) => (!w.did.includes('enter') ? `${RULE}\n${now}\n${RULE}` : box ? `${RULE}\n${box}\n${RULE}` : 'Allow changes? [y/N] ') }); assert.equal(await typeInto(seat(name, kind), 'push', idle, goesOn, w.ask, none), how, `${name} ${box}`); }
    // All of the words are there, so that you can go on with them.
    for (const over of [{ draft: 'TODO: ' }, { draft: 'half a thought', at: 0 }, { draft: 'I was just about to ask you whether the boats in the harbor should have flags' }]) { assert.deepEqual(await type(over), ['beside', 'see', 'push', 'see'], name); assert.deepEqual(await type(over, long), ['beside', 'see', first, 'see', rest, 'see'], name); }
    // The same in a very narrow one, where the first letters take all of the lines that the box has.
    // (Also a draft that begins like the hint of an empty box. A whole hint is one, and one that shows that it was cut off.)
    for (const [over, how] of [[{ draft: 'Ship to production. ' }, 'beside'], [{ app: 'cursor', draft: 'Plan, search, build ' }, 'beside'], [{ app: 'kimi', draft: 'Add a follow-up' }, 'beside'], [{}, 'sent'], [{ app: 'cursor', hint: 'Plan, search, build anything' }, 'sent'], [{ app: 'cursor', hint: 'Plan, search, build…' }, 'sent']] as const) assert.equal((await type({ ...over, wide: 20, high: 2 }, 'run the tests locally'))[0], how, `${name} narrow ${JSON.stringify(over)}`);
    // In a very low window the box can have one line only, and then a draft of yours is out of sight above the words. What stood there before counts, unless it is a hint that is known.
    for (const [over, how] of [[{ draft: 'half a thought that is as wide as the box and a little more ', high: 1, wide: 60 }, 'beside'], [{ hint: 'a hint that nobody knows here' }, 'beside'], [{ app: 'cursor', hint: 'Add a follow-up' }, 'sent'], [{}, 'sent']] as const) assert.equal((await type({ low: true, ...over }))[0], how, `${name} ${JSON.stringify(over)}`);
    // A question is there: a letter would be the answer. One that comes with the first letters gets no more of them, and no Enter.
    assert.deepEqual(await type({ screen: () => 'Allow changes? [y/N] ' }, long), ['nowhere', 'see'], name);
    let n = 0; assert.deepEqual(await type({ screen: (box) => (n++ ? 'Allow changes? [y/N] ' : `${RULE}\n${box}\n${RULE}`) }, long), ['unseen', 'see', first, 'see'], name);
    // It comes with the last ones.
    n = 0; assert.deepEqual(await type({ screen: (box) => (n++ > 1 ? 'Allow changes? [y/N] ' : `${RULE}\n${box}\n${RULE}`) }, long), ['unseen', 'see', first, 'see', rest, 'see'], name);
    // Somebody writes there in the middle of it: no more goes in, and no Enter. After the last piece all of the words are there. Also where the box shows only their end.
    for (const high of [40, 6]) {
      const how = async (after: number) => { const [as, ...did] = await type({ high, too: wait(after) }, much); return [as, did.filter((one) => !/^(?:see|enter)$/.test(String(one))).length, did.includes('enter')]; };
      // (Before the first look it cannot be told from a draft of yours.)
      assert.deepEqual([await how(0), await how(1), await how(2), await how(3), await how(4)], [high > 6 ? ['sent', 4, true] : ['partly', 4, false], ['beside', 4, false], ['begun', 2, false], ['begun', 3, false], ['beside', 4, false]], `${name} ${high}`);
    }
    // While its app is asked, right before Enter.
    let late = false; const w = agentWindow({ screen: (box) => `${RULE}\n${box}${late ? ' wait' : ''}\n${RULE}` }); let asks = 0;
    assert.deepEqual([await typeInto(seat(name, kind), 'push', () => { late = ++asks > 1; return 'idle'; }, goesOn, w.ask, none), w.did.includes('enter')], ['beside', false], name);
    // It is stopped in the last moment, while the window is still looked at. No Enter then, and no more words.
    for (const [n, how] of [[0, ['not', 'see']], [1, ['begun', 'see', first]], [2, ['begun', 'see', first, 'see']], [3, ['held', 'see', first, 'see', rest]], [4, ['held', 'see', first, 'see', rest, 'see']]] as const) { const w = agentWindow(); let asked = 0; assert.deepEqual([await typeInto(seat(name, kind), long, idle, () => asked++ >= n, w.ask, none), ...w.did.filter((one, i) => one !== 'see' || w.did[i - 1] !== 'see')], how, name); }
    // It is stopped while it waits for a piece to be drawn: nobody looks on for that.
    for (const [after, how] of [[1, 'begun'], [2, 'held']] as const) {
      let looks = 0, off = false; const w: ReturnType<typeof agentWindow> = agentWindow({ screen: (box) => { const typed = w.did.filter((one) => !/^(?:see|enter)$/.test(one)).length; if (typed === after && ++looks > 2) off = true; return `${RULE}\n${typed === after ? '❯ ' : box}\n${RULE}`; } });
      assert.deepEqual([await typeInto(seat(name, kind), long, idle, () => off, w.ask, none), looks, w.did.includes('enter')], [how, 3, false], `${name} ${after}`);
    }
    // It is stopped, or not idle any more, between two pieces: also beside a draft.
    for (const draft of ['', 'TODO: ']) for (const now of ['other', 'running'] as const) assert.deepEqual(await type({ draft }, long, stands('idle', now)), ['begun', 'see', first, 'see'], name);
    assert.equal((await type({}, much, stands('idle', 'idle', 'other'))).filter((one) => one !== 'see').length, 3, name);
    // The longer the words, the longer it can take to draw the next ones. (Nobody waits for ever.)
    for (const [slow, how] of [[6000, 'sent'], [60_000, 'unseen']] as const) {
      let now = 0, size = 0, since = 0;
      const w = agentWindow({ wide: 1000, screen: (box) => { if (box.length !== size) { size = box.length; since = now; } return `${RULE}\n${size > 400 && now - since < slow ? '❯ ' : box}\n${RULE}`; } });
      assert.equal(await typeInto(seat(name, kind), much, idle, goesOn, w.ask, async (ms) => { now += ms; }), how, `${name} ${slow}`);
    }
    // A busy computer draws it later. It has time as long as something new comes.
    let drawn = 0; assert.equal((await type({ wide: 1000, screen: (box) => `${RULE}\n${box.slice(0, 2 + (drawn += 8))}\n${RULE}` }, much))[0], 'sent', name);
    n = 0; assert.equal((await type({ screen: (box) => `${RULE}\n${n++ < 5 ? '❯ ' : box}\n${RULE}` }))[0], 'sent', name);
  }
  // A window that cannot be read is not typed into. Ghostty never tells: there the words are typed, and Enter is yours.
  const blind: Say = async (_bin, args) => (args.includes('capture-pane') ? { ok: false, out: 'no' } : { ok: true, out: '/dev/ttys003 %4 @2 $1' }), ghostty = agentWindow(), stopped = agentWindow();
  assert.equal(await typeInto(seat('tmux', 'tmux'), 'push', idle, goesOn, blind, none), 'nowhere');
  assert.deepEqual([await typeInto(seat('Ghostty'), long, idle, goesOn, ghostty.ask, none), ...ghostty.did], ['left', first, rest]);
  assert.deepEqual([await typeInto(seat('Ghostty'), long, stands('idle', 'other'), goesOn, stopped.ask, none), ...stopped.did], ['begun', first]);
});

test('a stop while the window is being looked for types nothing', async (t) => {
  process.env.TMUX = '/tmp/own,1,0';
  t.after(() => { delete process.env.TMUX; });
  let off = false;
  const { asked, ask } = programs([[/list-panes/, '/dev/ttys003 %4 @2 $1'], [/capture-pane/, `${RULE}\n> \n${RULE}`]]);
  assert.equal(await typeInto(seat('tmux', 'tmux'), 'hello', () => (off ? 'other' : 'idle'), goesOn, (...all) => { off = true; return ask(...all); }, async () => {}), 'not');
  assert.deepEqual(asked.map((a) => a[3]), ['list-panes', 'capture-pane']);
});

test('tmux gets the letters as they are, also ones that look like an option or a key', async (t) => {
  process.env.TMUX = '/tmp/own,1,0';
  t.after(() => { delete process.env.TMUX; });
  const w = agentWindow(), asked: string[][] = [], ask: Say = (bin, args, input) => { asked.push([bin, ...args]); return w.ask(bin, args, input); };
  assert.equal(await typeInto(seat('tmux', 'tmux'), '-l Enter; C-c', idle, goesOn, ask, async () => {}), 'sent');
  assert.deepEqual(asked.slice(1).filter((a) => a[3] !== 'capture-pane'), [['tmux', '-S', '/tmp/own', 'send-keys', '-t', '%4', '-l', '--', '-l Enter; C-c'], ['tmux', '-S', '/tmp/own', 'send-keys', '-t', '%4', 'Enter']]);
});

test('macOS can read the scripts for Terminal', { skip: process.platform !== 'darwin' }, (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'ow-script-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  // (Read, not run. Those of iTerm2 and Ghostty can only be read where these are installed.)
  for (const { text } of SCRIPTS.filter((s) => s.name === 'Terminal')) assert.equal(spawnSync('/usr/bin/osacompile', ['-o', join(dir, 'x.scpt'), '-'], { input: text, encoding: 'utf8' }).stderr, '');
});

test('what tmux or a terminal could not choose is not called shown', async (t) => {
  on(t, 'darwin');
  process.env.TMUX = '/tmp/own,1,0';
  t.after(() => { delete process.env.TMUX; });
  const rest: [RegExp, string][] = [[/list-panes/, '/dev/ttys003 %4 @2 $1'], [/list-clients/, '10 /dev/ttys020 $9'], [/osascript/, 'ok']];
  const show = async (...no: [RegExp, null][]) => { const { asked, ask } = programs([...no, ...rest]); return [await bringForward(seat('tmux', 'tmux'), () => ({ name: 'iTerm2', kind: 'terminal' }), ask), asked.some(([bin]) => /osascript/.test(bin))]; };
  assert.deepEqual(await show(), ['shown', true]);
  for (const what of [/select-window/, /select-pane/, /list-clients/, /switch-client/]) assert.deepEqual(await show([what, null]), ['cannot', false], String(what));
  // The pane of kitty is chosen, and the app stays behind.
  assert.equal(await bringForward(seat('kitty'), undefined, programs([[/\/open/, null]]).ask), 'cannot');
});

test('words that are there without their Enter are told apart from words that never got there', async (t) => {
  on(t, 'darwin');
  process.env.TMUX = '/tmp/own,1,0';
  t.after(() => { delete process.env.TMUX; });
  /** These things go wrong like this, and all others well. */
  const wrong = (name: 'tmux' | 'iTerm2', what: RegExp, how: { ok: boolean; out: string; late?: true }, words = 'hello') => { const w = agentWindow(), ask: Say = (bin, args, input = '') => (what.test(`${args.join(' ')} ${input}`) ? Promise.resolve(how) : w.ask(bin, args, input)); return typeInto(seat(name, name === 'tmux' ? 'tmux' : 'terminal'), words, idle, goesOn, ask, none); };
  const failed = { ok: false, out: 'syntax' }, denied = { ok: false, out: '(-1743)' }, late = { ok: false, out: '', late: true as const }, WORDS = /newline NO/;
  assert.deepEqual([await wrong('tmux', / Enter $/, failed), await wrong('tmux', /-- hello/, failed), await wrong('iTerm2', /write text ""/, denied)], ['typed', 'cannot', 'typed']);
  // It failed in the middle, or was ended after a minute: then nobody knows, and it is not tried again in another way.
  assert.deepEqual([await wrong('iTerm2', WORDS, failed), await wrong('iTerm2', WORDS, late), await wrong('iTerm2', WORDS, denied)], ['unknown', 'unknown', 'denied']);
  // How they begin got there, and the rest did not.
  assert.equal(await wrong('tmux', /-- the harbor/, failed, 'paint all the boats in the harbor red'), 'unknown');
  assert.equal(await wrong('iTerm2', /./, failed), 'cannot');
});
