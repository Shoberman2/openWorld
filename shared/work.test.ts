import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { closedStep } from './steps.ts';
import { appName, projectLabel, shownName, sourceOf, standing, stepWords, workKey, savedSource } from './work.ts';

const id = '8a02819a-4187-49d2-bd92-b18cdad839c7';
const desktop = readFileSync(new URL('../desktop/main.cjs', import.meta.url), 'utf8');
const rules = ['threadLink', 'codexLink'].map((name) => new RegExp(new RegExp(`^const ${name} = /(.+)/;$`, 'm').exec(desktop)![1]));

test('an SSHCode thread opens by its own link, and only by its own', () => {
  const at = (threadId: string, href: string | null) => sourceOf({ threadId, href, provider: 'Claude Code' });
  const href = `sshcode://threads/sample0001/${id}`;
  assert.deepEqual(at(id, href).open, { label: 'Open in SSHCode', href });
  const nested = `thread:project:${id}:${id}`;
  assert.ok(at(nested, `sshcode://threads/sample0001/${encodeURIComponent(nested)}`).open);
  // Another thread, no link, or something that is not a link to a thread: its id instead.
  for (const bad of [null, `sshcode://threads/sample0001/${id.replace('8a', '9b')}`, `sshcode://new?prompt=x/${id}`, `sshcode://threads/sample0001/${id}?prompt=x`, `https://threads/sample0001/${id}`, `javascript:alert(1)//${id}`]) {
    const source = at(id, bad);
    assert.equal(source.open, undefined, String(bad));
    assert.equal(source.id, id);
    assert.match(source.where, /SSHCode/);
  }
  assert.equal(at('thread; echo hi', null).id, undefined);
});

test('Codex desktop opens by a whole id, and the others are found by theirs', () => {
  const at = (sessionId: string, provider: string) => sourceOf({ sessionId, provider });
  assert.equal(at(`codex:${id}`, 'Codex desktop').open?.href, `codex://threads/${id}`);
  assert.equal(at(`codex:${id}`, 'Codex desktop').id, id);
  for (const bad of ['codex:12345678', `codex:${id}?x=1`, `codex:${id.toUpperCase()}`, `codex:${id}/..`, `codex:${id.replaceAll('-', '')}`]) assert.equal(at(bad, 'Codex desktop').open, undefined, bad);
  for (const [session, app, word] of [[`codex:${id}`, 'Codex', /codex resume/], [`claude:${id}`, 'Claude Code', /claude --resume/], ['grok:grok-session-1', 'Grok Build', /grok --resume/]] as const) {
    const source = at(session, app);
    assert.equal(source.open, undefined, app);
    assert.equal(source.id, session.split(':')[1]);
    assert.match(source.where, word);
    assert.match(source.where, /Still open\? Go back to that terminal/);
    assert.match(source.where, /then a space and this ID on the same line/);
  }
  assert.equal(at(`claude:${id}`, 'Claude desktop').open, undefined);
  assert.doesNotMatch(at(`claude:${id}`, 'Claude desktop').where, /terminal/);
  // The id of one app under the name of another leads nowhere.
  for (const [session, app] of [[`codex:${id}`, 'Claude Code'], [`claude:${id}`, 'Codex desktop'], ['grok:grok-session-1', 'Codex'], [`codex:${id}`, 'Someone']]) assert.deepEqual(Object.keys(at(session, app)), ['where'], app);
  assert.deepEqual(at('claude:$(echo hi)', 'Claude Code'), { where: 'Go back to Claude Code to continue.' });
});

test('the desktop app lets out exactly the links the page makes', () => {
  const links = [sourceOf({ threadId: id, href: `sshcode://threads/sample0001/${id}`, provider: '' }), sourceOf({ sessionId: `codex:${id}`, provider: 'Codex desktop' })].map((s) => s.open!.href);
  links.forEach((href, i) => assert.match(href, rules[i]));
  for (const url of [`codex://threads/${id}?prompt=x`, `codex://threads/${id}#x`, `codex://threads/${id}/x`, 'codex://threads/new', 'codex://new', `codex://threads/${id}\n`, `codex://threads/${id.toUpperCase()}`]) for (const rule of rules) assert.doesNotMatch(url, rule, url);
});

test('a step is one of a fixed set, with no file, command or address in it', () => {
  for (const [said, told] of [['Editing cart.ts', 'Editing the files'], ['Reading /Users/me/hidden/payroll.csv', 'Reading the files'], ['Running TOKEN=hunter2 npm test', 'Running the tests'], ['Asking you: hunter2', 'Working on it'], ['', ''], ['Thinking', 'Thinking']]) assert.equal(closedStep(said), told);
  assert.equal(stepWords({ status: 'running', finishedAt: null }), 'Working');
  assert.equal(stepWords({ status: 'waiting', finishedAt: null, doing: 'Editing x.ts' }), '');
});

test('apps and projects are named without anything private', () => {
  assert.deepEqual(['claudeAgent', 'Claude desktop', 'codex', 'Codex desktop', 'grok', 'jane@corp.example'].map(appName), ['Claude Code', 'Claude desktop', 'Codex', 'Codex desktop', 'Grok', 'Agent']);
  assert.equal(projectLabel('web (acme/apps)'), 'web (acme)');
  assert.equal(projectLabel('web (acme)'), 'web (acme)');
  assert.equal(projectLabel('web (/)'), 'web');
  for (const bad of ['/Users/me/hidden', 'TOKEN=hunter2', 'C:\\work\\hidden']) assert.equal(projectLabel(bad), 'A project');
});

test('the building of a project of this computer is named without its folder, and a repo by its own name', () => {
  // (Two folders of one name: the server tells them apart by more of the path.)
  const probe = 'Notes (orchard/device-PROBE)';
  for (const of of [{ sshcodeProject: 'p1' }, { sshcodeProject: 'folder:/Users/me/orchard/device-PROBE' }, { chatProject: 'c1' }]) {
    const project = { name: probe, ...of };
    assert.equal(shownName(project), 'Notes (orchard)');
    assert.equal(project.name, probe);
    for (const bad of ['/Users/me/hidden', 'TOKEN=hunter2', 'C:\\work\\hidden']) assert.equal(shownName({ name: bad, ...of }), 'A project');
    assert.equal(shownName({ name: 'Calendar', ...of }), 'Calendar');
  }
  for (const name of ['openWorld', 'a.b_c-d', 'x'.repeat(100)]) assert.equal(shownName({ name }), name);
});

test('how work stands, and which runs are the same work', () => {
  const at = (status: string, finishedAt: string | null = null) => standing({ status, finishedAt });
  assert.deepEqual([at('running'), at('queued'), at('waiting'), at('completed', 'x'), at('failed', 'x'), at('interrupted', 'x')], ['work', 'work', 'ask', 'done', 'error', 'done']);
  assert.equal(workKey({ id: 'r1', threadId: 't' }), workKey({ id: 'r2', threadId: 't' }));
  assert.notEqual(workKey({ id: 'r1', sessionId: 'claude:1' }), workKey({ id: 'r1', sessionId: 'codex:1' }));
  // An SSHCode thread whose id reads like another app's session, or like a run.
  assert.equal(new Set([{ id: 'x', threadId: 'codex:1' }, { id: 'x', sessionId: 'codex:1' }, { id: 'codex:1' }].map(workKey)).size, 3);
});

test('an id that would be read as an option after a command is not given out', () => {
  for (const id of ['--help-me-now', '-rf-everything', '-abcdefgh']) for (const app of ['grok', 'codex', 'claude'])
    assert.deepEqual(Object.keys(sourceOf({ sessionId: `${app}:${id}`, provider: app === 'grok' ? 'Grok Build' : app })), ['where'], id);
  assert.equal(sourceOf({ sessionId: 'grok:a-session', provider: 'Grok Build' }).id, 'a-session');
});

test('the way back to a run of an earlier version is its id and its folder, and is said to be gone when it is', () => {
  const run = { provider: 'codex' as const, sessionId: '8a02819a-4187-49d2-bd92-b18cdad839c7', folder: 'workspaces/Calendar-agents/ab12cd' };
  const there = savedSource(run);
  assert.deepEqual([there.id, there.open], [run.sessionId, undefined]);
  assert.match(there.where, /folder workspaces\/Calendar-agents\/ab12cd .*codex resume, then a space and this ID/);
  const again = { claude: 'claude --resume', codex: 'codex resume', gemini: 'gemini --resume', grok: 'grok --resume', opencode: 'opencode --session' } as const;
  for (const [provider, command] of Object.entries(again)) assert.ok(savedSource({ ...run, provider: provider as keyof typeof again }).where.includes(`Type ${command},`), provider);
  assert.match(savedSource({ ...run, folder: null }).where, /folder it worked in is gone/);
  assert.equal(savedSource({ ...run, sessionId: null }).id, undefined);
  assert.match(savedSource({ ...run, sessionId: null, folder: null }).where, /no session to go back to, and its folder is gone/);
  // Neither is given out when it is not what it should be.
  for (const bad of ['--help me', 'x', 'a; rm -rf ~']) assert.equal(savedSource({ ...run, sessionId: bad }).id, undefined);
  for (const folder of ['/Users/sam/hunter2', 'workspaces/../../hunter2', 'workspaces/a/$(hunter2)']) assert.doesNotMatch(JSON.stringify(savedSource({ ...run, folder })), /hunter2/);
});
