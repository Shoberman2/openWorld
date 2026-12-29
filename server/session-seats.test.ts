import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

const root = mkdtempSync(join(tmpdir(), 'ow-seats-')), before = { ...process.env };
after(() => { for (const key of Object.keys(process.env)) if (!(key in before)) delete process.env[key]; Object.assign(process.env, before); rmSync(root, { recursive: true, force: true }); });
Object.assign(process.env, { HOME: root, USERPROFILE: root, OPENWORLD_HOME: join(root, 'ow') });

const { AGENT_CLIS } = await import('./agent-clis.ts'), { seatsOf, hasWindow } = await import('./session-seats.ts'), { SESSION_APPS } = await import('./session-apps.ts');
const { commandFor, goOn, noteTerminals, show, terminal, wayOf } = await import('./session-ways.ts'), { withReports } = await import('./local-sessions.ts');
type Agent = import('./agent-processes.ts').AgentProcess; type Running = import('./agent-processes.ts').Running; type Found = import('./local-sessions.ts').Found;
const mac = process.platform === 'darwin', T0 = Date.parse('2026-12-24T09:00:00Z'), minutes = (n: number) => T0 + n * 60_000;
const TERMINAL = { name: 'Terminal', kind: 'terminal' as const, app: '/System/Applications/Utilities/Terminal.app' };
const agent = (id: string, pid: number, dir: string, began: number, more: Partial<Agent> = {}): Agent => ({ pid, pids: [pid], ids: [], began: minutes(began), cli: AGENT_CLIS.find((c) => c.id === id)!, dir, tty: `ttys00${pid % 10}`, host: TERMINAL, wroteAt: 0, ...more });
const session = (app: string, id: string, dir: string, began: number, used: number, more: Partial<Found> = {}): Found => ({ app, id, dir, label: { claude: 'Claude Code', codex: 'Codex', grok: 'Grok Build', antigravity: 'Antigravity CLI', gemini: 'Gemini CLI' }[app] ?? app, title: '', model: null, status: 'idle', startedAt: new Date(minutes(began)).toISOString(), updatedAt: minutes(used), ...more });
const running = (agents: Agent[], more: Partial<Running> = {}): Running => ({ agents, hostOf: () => null, ttyOf: () => null, hostAt: () => null, ...more });
const said = (sessions: Found[], now: Running) => { const { places, alone } = seatsOf(sessions, now); return { places: sessions.map((s) => { const p = places.get(s); return p ? `${s.id.slice(0, 9)} ${p.seat.pid}${p.sure ? ' sure' : ''}` : `${s.id.slice(0, 9)} -`; }), alone: alone.map((p) => p.pid) }; };

test('a session whose app says which process has it is there, and nowhere else', () => {
  const app = { name: 'Claude', kind: 'app' as const, app: '/Applications/Claude.app' };
  const open = session('claude', 'claude-one', '/w/shop', 0, 5, { pid: 41 }), wrapped = session('grok', 'grok-two-', '/w/shop', 0, 5, { pid: 50 }), desktop = session('claude', 'claude-three', '/w/shop', 0, 5, { pid: 60, label: 'Claude desktop' }), closed = session('claude', 'claude-four', '/w/shop', 0, 9);
  const now = running([agent('claude', 41, '/elsewhere', 0), agent('grok', 51, '/w/shop', 0, { pids: [51, 50] }), agent('claude', 42, '/w/shop', 1)], { hostOf: (pid) => (pid === 60 ? app : null) });
  // (The closed one was used last in that folder. A Claude Code that runs there is not taken for it: Claude Code would have said so.)
  assert.deepEqual(said([open, wrapped, desktop, closed], now), { places: ['claude-on 41 sure', 'grok-two- 51 sure', 'claude-th 60 sure', 'claude-fo -'], alone: [42] });
});

test('a session that is open in two processes has both, and is seen in the one its app goes by', () => {
  const app = { name: 'Claude', kind: 'app' as const, app: '/Applications/Claude.app' }, two = session('claude', 'claude-one', '/w/shop', 0, 5, { pid: 41, pids: [41, 42, 60] });
  const now = running([agent('claude', 42, '/w/shop', 0), agent('claude', 41, '/w/shop', 0), agent('claude', 43, '/w/shop', 0)], { hostOf: (pid) => (pid === 60 ? app : null) });
  assert.deepEqual(said([two], now), { places: ['claude-on 41 sure'], alone: [43] });
  // Where the first one is cannot be seen: then in the next.
  assert.deepEqual(said([{ ...two, pid: 40, pids: [40, 42] }], now), { places: ['claude-on 42 sure'], alone: [41, 43] });
  assert.deepEqual(said([{ ...two, pid: 60, pids: [60, 42] }], now), { places: ['claude-on 60 sure'], alone: [41, 43] });
});

test('for the others it is the agent of that app in the same folder, and it is only sure when it can be no other', () => {
  const one = session('codex', 'codex-one', '/w/shop', 1, 30), old = session('codex', 'codex-old', '/w/shop', -90, -60), other = session('codex', 'codex-other', '/w/cafe', 2, 40);
  assert.deepEqual(said([one, old, other], running([agent('codex', 41, '/w/shop/', 0)])), { places: ['codex-one 41 sure', 'codex-old -', 'codex-oth -'], alone: [] });
  // Two that were used since it was started: the last one is likely on its screen, and that is not sure.
  const later = session('codex', 'codex-two', '/w/shop', 20, 45);
  assert.deepEqual(said([one, later], running([agent('codex', 41, '/w/shop', 0)])).places, ['codex-one -', 'codex-two 41']);
  // Two agents in one folder have what began under each.
  assert.deepEqual(said([one, later], running([agent('codex', 41, '/w/shop', 0), agent('codex', 42, '/w/shop', 10)])).places, ['codex-one 41', 'codex-two 42']);
  // One that was told to take an old session up has that, also before anything new was said in it.
  assert.deepEqual(said([old], running([agent('codex', 41, '/w/shop', 0, { ids: ['codex-old'] })])).places, ['codex-old 41 sure']);
  assert.deepEqual(said([old], running([agent('codex', 41, '/w/shop', 0)])), { places: ['codex-old -'], alone: [41] });
  // A session in a window of the app is not the one in the terminal, and an agent of another app is not either.
  assert.deepEqual(said([{ ...one, label: 'Codex desktop' }], running([agent('codex', 41, '/w/shop', 0)])).alone, [41]);
  assert.deepEqual(said([one], running([agent('gemini', 41, '/w/shop', 0)])), { places: ['codex-one -'], alone: [41] });
  // It works in another folder than it was started in: not a second session, and not known to be this one.
  assert.deepEqual(said([other], running([agent('codex', 41, '/w/shop', 0)])), { places: ['codex-oth -'], alone: [] });
});

test('Kimi Code says which process has a session since a version of its own: before that its window is a guess, also when it is the only one', () => {
  const one = session('kimi', 'kimi-one-', '/w/shop', 1, 30, { label: 'Kimi Code' }), now = running([agent('kimi', 41, '/w/shop', 0)]);
  assert.deepEqual(said([{ ...one, pid: 41, pids: [41] }], now), { places: ['kimi-one- 41 sure'], alone: [] });
  assert.deepEqual(said([one], now), { places: ['kimi-one- 41'], alone: [] });
});

test('every app that is listed can be asked, and its command is one that is known', () => {
  for (const [app, { cli, words, read }] of Object.entries(SESSION_APPS)) {
    assert.equal(typeof words, 'function', app); assert.equal(typeof read, 'function', app);
    if (cli) assert.ok(AGENT_CLIS.some((c) => c.id === cli), `${app}: ${cli}`);
  }
  for (const label of ['Claude desktop', 'Codex desktop', 'Cursor', 'Copilot', 'Zed']) assert.ok(hasWindow(label), label);
  for (const label of ['Claude Code', 'Codex', 'Cursor CLI', 'Copilot CLI', 'Aider']) assert.ok(!hasWindow(label), label);
});

test('the command that takes a session up again is whole, whatever its folder is called', { skip: process.platform === 'win32' }, () => {
  const id = '8a02819a-4187-49d2-bd92-b18cdad839c7', of = (app: string, dir: string, label?: string, its = id) => commandFor({ app, id: its, dir, label: label ?? '' });
  assert.equal(of('claude', '/w/shop'), `cd /w/shop && claude --resume ${id}`);
  assert.deepEqual([of('codex', '/w/shop'), of('antigravity', '/w/shop', 'Antigravity CLI'), of('grok', '/w/shop'), of('gemini', '/w/shop')].map((c) => c?.split('&& ')[1].split(' ').slice(0, 2).join(' ')), ['codex resume', 'agy --conversation', 'grok --resume', 'gemini --resume']);
  assert.equal(of('claude', "/w/it's $(echo hi) & more"), `cd '/w/it'\\''s $(echo hi) & more' && claude --resume ${id}`);
  // Nothing that is kept in an app of its own, no folder that would break the line, no id that is an option, and no app that is not known.
  for (const none of [of('claude', '/w/shop', 'Claude desktop'), of('cursor', '/w/shop', 'Cursor'), of('claude', '/w/a\nb'), of('claude', '/w/shop', '', '--help-me'), of('zed', '/w/shop', 'Zed'), of('nobody', '/w/shop'), of('t3code', '/w/shop')]) assert.equal(none, null);
});

test('the page gets the name of an app, a link without a folder, or that it can go on', { skip: !mac }, async () => {
  const id = '8a02819a-4187-49d2-bd92-b18cdad839c7', seat = { pid: 41, tty: 'ttys001', host: TERMINAL, dir: '/w/shop' }, s = session('codex', id, '/w/shop', 0, 5, { href: `codex://threads/${id}` });
  assert.deepEqual(wayOf({ ...s, place: { seat, sure: true } }), { place: 'Terminal' });
  assert.deepEqual(wayOf(s), { href: s.href, again: 'Terminal' });
  const app = { pid: 0, tty: null, host: { name: 'ChatGPT', kind: 'app' as const, app: '/Applications/ChatGPT.app' }, dir: '/w/shop' };
  assert.deepEqual(wayOf({ ...s, label: 'Codex desktop', place: { seat: app, sure: false } }), { href: s.href, place: 'ChatGPT' });
  // A link that has a folder in it stays here.
  const link = 'vscode://file/w/shop?session=x', chat = { ...s, app: 'copilot', label: 'Copilot', href: link, place: { seat: { ...app, host: { name: 'VS Code', kind: 'editor' as const, app: '/Applications/Visual Studio Code.app' } }, sure: false, link } };
  assert.deepEqual(wayOf(chat), { place: 'VS Code' });
  // At work and not to be seen where: nothing is offered that would make a second one of it.
  assert.deepEqual(wayOf({ ...s, href: null, status: 'running' }), {});
  // On a server that you are logged in to there is no window here.
  assert.deepEqual(wayOf({ ...s, href: null, place: { seat: { ...seat, host: null }, sure: true } }), {});
  assert.equal((await show({ ...s, place: undefined })).ok, false);
  assert.deepEqual(await goOn({ ...s, place: { seat, sure: true } }), { ok: false, say: 'It is open already.' });
  // The terminal your agents run in is the one a closed one goes on in.
  noteTerminals([undefined, 'VS Code', 'iTerm2']); assert.equal(terminal(), 'iTerm2');
  noteTerminals(['Ghostty']); assert.equal(terminal(), 'iTerm2');
  noteTerminals(['Terminal']); assert.equal(terminal(), 'Terminal');
});

test('what an app writes down counts for more than its hook, but for an approval that only the hook knows of', () => {
  const file = session('gemini', 'gemini-one', '/w/shop', 0, 10, { status: 'running', doing: 'Running a command' }), told = (status: Found['status'], at: number, more: Partial<Found> = {}) => session('gemini', 'gemini-one', '/w/shop', 0, at, { status, label: 'Gemini CLI', ...more });
  const one = (f: Found, r: Found) => { const [s, ...more] = withReports([f], [r]); assert.equal(more.length, 0); return [s.status, s.doing]; };
  assert.deepEqual(one(file, told('waiting', 11)), ['waiting', undefined]);
  // It went on since, or is over.
  assert.deepEqual(one(file, told('waiting', 9)), ['running', 'Running a command']);
  assert.deepEqual(one({ ...file, status: 'idle', doing: undefined }, told('running', 11)), ['idle', undefined]);
  // Also where the file looks as if the turn was over: some write down that a tool is used only when it is done. But not in an app that is open nowhere.
  const over: Found = { ...file, status: 'idle', doing: undefined };
  assert.deepEqual([one(over, told('waiting', 11)), one(over, told('waiting', 9)), one({ ...over, shut: true }, told('waiting', 11))], [['waiting', undefined], ['idle', undefined], ['idle', undefined]]);
  // That nothing in the files says that it is over stays with it, until its hook says so after that.
  const quiet: Found = { ...over, unended: true }, ends = (f: Found, r: Found) => withReports([f], [r]).map((s) => [s.status, s.unended]);
  assert.deepEqual([withReports([quiet], []), ends(quiet, told('running', 11)), ends(quiet, told('idle', 9)), ends(quiet, told('idle', 11)), ends(quiet, told('idle', 11, { unended: true })), ends(quiet, told('waiting', 11))],
    [[quiet], [['idle', true]], [['idle', true]], [['idle', undefined]], [['idle', true]], [['waiting', undefined]]]);
  // The files say that it is over, and the hook said something else after that. For two minutes a turn that it said began goes on.
  const against = (status: Found['status'], more: Partial<Found> = {}, of: Partial<Found> = {}) => withReports([{ ...over, ...of }], [told(status, 11, more)]).map((s) => [s.status, s.unended, s.cut]), fresh = Date.now() - 60_000;
  assert.deepEqual([against('running'), against('failed'), against('idle', { unended: true, cut: true }), against('waiting', {}, { shut: true }), against('idle'), against('running', { updatedAt: fresh }), against('running', { updatedAt: fresh }, { shut: true })],
    [[['idle', true, undefined]], [['idle', true, undefined]], [['idle', true, true]], [['idle', true, true]], [['idle', undefined, undefined]], [['running', undefined, undefined]], [['idle', true, true]]]);
  // Its hook says that a turn ended that the files have as cut off.
  assert.deepEqual(withReports([{ ...quiet, cut: true }], [told('idle', 11)]).map((s) => [s.unended, s.cut]), [[undefined, undefined]]);
  // What its app calls stopped stays that when its hook says that it is over, before or after that.
  for (const minute of [9, 11]) assert.deepEqual(withReports([{ ...over, cut: true }], [told('idle', minute)]).map((s) => [s.status, s.unended, s.cut]), [['idle', undefined, true]]);
  // What the hook said before an end that the files have does not count, also when that was a second before. (A hook takes a moment: that it waits, said just after the end, is of the turn that ended.)
  const stop: Partial<Found> = { cut: true, updatedAt: Date.now() - 600_000 }, says = (status: Found['status'], seconds: number, more: Partial<Found> = {}, of: Partial<Found> = {}) => { const [s] = withReports([{ ...over, ...stop, ...of }], [told(status, 11, { updatedAt: Date.now() - 600_000 + seconds * 1000, ...more })]); return [s.status, s.unended, s.cut]; };
  assert.deepEqual([says('waiting', -1), says('running', -1), says('waiting', 1), says('waiting', 60)], [['idle', undefined, true], ['idle', undefined, true], ['idle', true, true], ['waiting', undefined, undefined]]);
  // Unless its hook says that this turn began after that end. One that failed is over as well.
  const later = { startedAt: new Date(Date.now() - 599_500).toISOString() }, failed: Partial<Found> = { status: 'failed', cut: undefined };
  assert.deepEqual([says('waiting', 1, later), says('waiting', 1, {}, failed), says('waiting', 1, later, failed), says('waiting', 60, {}, failed), says('waiting', -1, {}, failed)].map(([status]) => status), ['waiting', 'failed', 'waiting', 'waiting', 'failed']);
  assert.deepEqual([withReports([{ ...over, status: 'failed' }], [told('running', 11, { updatedAt: fresh })])[0].status, says('running', 60, {}, failed)[0], says('idle', 60, {}, failed)[0]], ['running', 'failed', 'failed']);
  // A turn that began after the stop is another one, and that one was not stopped. What the files do not call an end is no end: a question of that moment is open.
  assert.deepEqual([says('running', 60), says('idle', 60, { unended: true, cut: true }), says('waiting', -1, {}, { unended: true }), says('running', 1, {}, { unended: true })], [['idle', true, undefined], ['idle', true, true], ['waiting', undefined, undefined], ['idle', true, true]]);
  // An app that only lists a session says nothing of how it stands.
  const listed = session('antigravity', 'agy-one--', '/w/shop', 0, 10, { listed: { shutAt: 0 } }), hook = session('antigravity', 'agy-one--', '/w/shop', 0, 12, { status: 'running', label: 'Antigravity' });
  assert.deepEqual(withReports([listed], [hook]).map((s) => [s.status, s.label]), [['running', 'Antigravity CLI']]);
  assert.deepEqual(withReports([{ ...listed, listed: { shutAt: minutes(13) } }], [hook]).map((s) => s.status), ['idle']);
  assert.deepEqual(withReports([{ ...listed, listed: { shutAt: minutes(13) } }], [{ ...hook, surface: 'app' }]).map((s) => [s.status, s.label]), [['running', 'Antigravity']]);
  const ofList = (r: Found, more: Partial<Found> = {}) => withReports([{ ...listed, unended: true, ...more }], [r]).map((s) => [s.status, s.unended]);
  assert.deepEqual([ofList({ ...hook, status: 'idle' }), ofList({ ...hook, status: 'idle', updatedAt: minutes(9) }), ofList(hook), ofList(hook, { listed: { shutAt: minutes(13) } })], [[['idle', undefined]], [['idle', true]], [['running', undefined]], [['idle', true]]]);
  // What only the hook tells of is there as well.
  assert.equal(withReports([file], [{ ...hook, id: 'agy-two--' }]).length, 2);
});

test('an app of the same name that is another one is not taken for it', { skip: !mac }, () => {
  // (Only a test on a Mac without these apps in /Applications can say it all: there, those are found first.)
  const make = (name: string, id: string) => { const dir = join(root, 'Applications', `${name}.app`, 'Contents'); mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, 'Info.plist'), `<plist><string>${id}</string></plist>`); };
  make('Zed', 'dev.zed.Zed');
  const zed = session('zed', 'zed-one--', '/w/shop', 0, 5, { label: 'Zed' }), place = seatsOf([zed], running([])).places.get(zed);
  assert.deepEqual([place?.seat.host?.name, place?.seat.host?.kind, place?.sure, place?.seat.pid], ['Zed', 'editor', false, 0]);
});

test('what Local IDE runs has its seat, so that its process is nobody else, and takes none from a terminal', () => {
  const app = { name: 'Local IDE', kind: 'app' as const, app: '/Applications/Local IDE.app' }, inApp = { tty: null, host: app };
  const theirs = session('claude', 'claude-ssh', '/w/shop', 0, 5, { pid: 41 }), also = session('codex', 'codex-ssh', '/w/cafe', 1, 60), mine = session('codex', 'codex-one', '/w/cafe', 1, 30);
  const look = (sessions: Found[], now: Running, left: Found[]) => { const { places, alone } = seatsOf(sessions, now, new Set(left)); return [sessions.filter((s) => places.get(s)?.seat.pid).map((s) => `${s.id} ${places.get(s)!.seat.pid}${places.get(s)!.sure ? ' sure' : ''}`), alone.map((p) => p.pid)]; };
  assert.deepEqual(look([theirs], running([agent('claude', 41, '/w/shop', 0, inApp)]), [theirs]), [['claude-ssh 41 sure'], []]);
  // One whose app does not say which process has it: the one without a terminal in its folder.
  assert.deepEqual(look([also], running([agent('codex', 42, '/w/cafe', 0, inApp)]), [also]), [['codex-ssh 42 sure'], []]);
  // The agent in the terminal there is yours, however much newer the other session is, and one that is nobody's is still told.
  assert.deepEqual(look([also, mine], running([agent('codex', 43, '/w/cafe', 0)]), [also]), [['codex-one 43 sure'], []]);
  assert.deepEqual(look([also], running([agent('codex', 44, '/w/cafe', 0), agent('codex', 45, '/w/other', 0)]), [also]), [[], [44, 45]]);
});
