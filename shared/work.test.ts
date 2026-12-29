import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { closedStep } from './steps.ts';
import { studioLink } from './studio.ts';
import { appName, holderOf, projectLabel, shownName, sourceOf, STANDING, standing, standsAs, stepWords, wasCut, workKey, savedSource } from './work.ts';

const id = '8a02819a-4187-49d2-bd92-b18cdad839c7';
const desktop = readFileSync(new URL('../desktop/main.cjs', import.meta.url), 'utf8');
const ruleOf = (name: string) => new RegExp(new RegExp(`^const ${name} = /(.+)/;$`, 'm').exec(desktop)![1]);
/** A session of each app that has a link, with that link and the rule the desktop app has for it. */
const linked: [app: string, sessionId: string, href: string, label: string, rule: string][] = [
  ['Codex desktop', `codex:${id}`, `codex://threads/${id}`, 'Open in Codex', 'codexLink'],
  ['Claude desktop', `claude:${id}`, `claude://code/continue?session=local_${id.replace('8a', '9b')}`, 'Open in Claude', 'claudeLink'],
  ['Cursor', `cursor:${id}`, `cursor://anysphere.cursor-deeplink/agent?id=${id}`, 'Open in Cursor', 'cursorLink'],
  ['OpenCode', 'opencode:ses_4f2a81ab', 'opencode://session/ses_4f2a81ab', 'Open in OpenCode', 'opencodeLink'],
  ['Antigravity IDE', `antigravity:${id}`, `antigravity-ide://google.google-antigravity/open-conversation?cascadeId=${id}`, 'Open in Antigravity IDE', 'antigravityLink'],
  ['Goose', 'goose:20261224_7', 'goose://resume/20261224_7', 'Open in Goose', 'gooseLink'],
];

test('an Local IDE thread opens by its own link, and only by its own', () => {
  const at = (threadId: string, href: string | null) => sourceOf({ threadId, href, provider: 'Claude Code' });
  const href = `localide://threads/sample0001/${id}`;
  assert.deepEqual(at(id, href).open, { label: 'Open in Local IDE', href });
  const nested = `thread:project:${id}:${id}`;
  assert.ok(at(nested, `localide://threads/sample0001/${encodeURIComponent(nested)}`).open);
  // Another thread, no link, or something that is not a link to a thread: its id instead.
  for (const bad of [null, `localide://threads/sample0001/${id.replace('8a', '9b')}`, `localide://new?prompt=x/${id}`, `localide://threads/sample0001/${id}?prompt=x`, `https://threads/sample0001/${id}`, `javascript:alert(1)//${id}`]) {
    const source = at(id, bad);
    assert.equal(source.open, undefined, String(bad));
    assert.equal(source.id, id);
    assert.match(source.where, /Local IDE/);
  }
  assert.equal(at('thread; echo hi', null).id, undefined);
});

test('a T3 Code thread opens in T3 Code, and is never taken for one of Local IDE', () => {
  const at = (sessionId: string, href?: string) => sourceOf({ sessionId, href, provider: 'Claude Code' }), href = `t3code://threads/sample0001/${id}`;
  assert.deepEqual([at(`t3code:${id}`, href).open, at(`t3code:${id}`, href).id], [{ label: 'Open in T3 Code', href }, id]);
  for (const bad of [undefined, `localide://threads/sample0001/${id}`, `t3code://threads/sample0001/${id.replace('8a', '9b')}`, `t3code://new?prompt=x/${id}`, `${href}?prompt=x`, `${href}\n`, `javascript:alert(1)//${id}`]) {
    const source = at(`t3code:${id}`, bad);
    assert.deepEqual([source.open, source.id], [undefined, id], String(bad)); assert.match(source.where, /T3 Code/); assert.doesNotMatch(source.where, /Local IDE|resume/);
  }
  assert.equal(sourceOf({ threadId: id, href, provider: 'Codex' }).open, undefined);
  assert.deepEqual([at('t3code:$(echo hi)').id, at('t3code:--help me').id], [undefined, undefined]);
  assert.deepEqual([{ threadId: id }, { sessionId: `t3code:${id}` }, { sessionId: `codex:${id}` }, {}].map(holderOf), ['Local IDE', 'T3 Code', '', '']);
  assert.notEqual(workKey({ id: 'r', threadId: id }), workKey({ id: 'r', sessionId: `t3code:${id}` }));
});

test('a session opens by the link of its own app, and by nothing else that link could be', () => {
  for (const [provider, sessionId, href, label] of linked) {
    const at = (over: Partial<Parameters<typeof sourceOf>[0]>) => sourceOf({ sessionId, provider, href, ...over });
    assert.deepEqual([at({}).open, at({}).id], [{ label, href }, sessionId.split(':')[1]], provider);
    // The app is called what it is called on this computer.
    assert.equal(at({ place: 'ChatGPT' }).open?.label, 'Open in ChatGPT');
    assert.equal(at({ place: 'ChatGPT' }).show, undefined);
    for (const bad of [undefined, `${href}&prompt=x`, `${href}?prompt=x`, `${href}#x`, `${href}/more`, `${href}\n`, ` ${href}`, href.replace(/^[a-z-]+/, 'https'), href.replace(/^[a-z-]+:/, 'javascript:'), 'cursor://anysphere.cursor-deeplink/prompt?text=x', 'claude://code/new?q=x', 'goose://recipe/x', 'opencode://session/new']) assert.equal(at({ href: bad }).open, undefined, String(bad));
    // The link to another session, and the id of one app under the name of another. (The Claude app has ids of its own: there the server has to be right.)
    if (provider !== 'Claude desktop') assert.equal(at({ sessionId: sessionId.replace(/.$/, 'f') }).open, undefined, provider);
    // The end of another id is not the id.
    if (provider === 'Goose') assert.equal(at({ sessionId: 'goose:abcdefgh', href: 'goose://resume/run-abcdefgh' }).open, undefined);
    assert.deepEqual(Object.keys(at({ provider: provider === 'Goose' ? 'Codex' : 'Goose' })), ['where'], provider);
    assert.deepEqual(Object.keys(at({ provider: 'Someone' })), ['where']);
  }
});

test('one without a link is found by the window it is in, or goes on in a terminal', () => {
  const at = (over: object) => sourceOf({ sessionId: `claude:${id}`, provider: 'Claude Code', ...over });
  assert.deepEqual(at({ place: 'iTerm2' }), { show: 'iTerm2', id, where: 'Go back to the window it runs in to continue.' });
  assert.deepEqual([at({ again: 'Terminal' }).again, at({ again: '' }).again, at({}).again], ['Terminal', '', undefined]);
  // An agent that is only known by its process has a window, and no id that anybody could use.
  assert.deepEqual(sourceOf({ sessionId: 'aider:t4242-mjk2x1ab', provider: 'Aider', place: 'Ghostty' }), { show: 'Ghostty', where: 'Go back to Aider to continue.' });
  for (const bad of ['', ' ', '<b>x</b>', '/Users/me/hidden', 'x\ny', 'x'.repeat(60)]) assert.equal(at({ place: bad }).show, undefined, bad);
  assert.equal(at({ again: 'x; echo hi' }).again, undefined);
  assert.equal(sourceOf({ sessionId: `claude:${id}`, provider: 'Claude desktop' }).where, 'Open the Claude app and choose it there.');
  assert.equal(sourceOf({ sessionId: 'claude:$(echo hi)', provider: 'Claude Code', again: 'Terminal' }).again, undefined);
  assert.deepEqual(at({ sessionId: 'claude:$(echo hi)' }), { where: 'Go back to Claude Code to continue.' });
});

test('the desktop app lets out exactly the links the page makes', () => {
  const thread = `localide://threads/sample0001/${id}`, all = [...linked.map(([, , href, , rule]) => [href, ruleOf(rule)] as const), [thread, ruleOf('threadLink')] as const, [thread.replace('localide', 't3code'), ruleOf('t3Link')] as const];
  // Every rule there is, and each takes its own link and no other.
  assert.equal(all.length, desktop.match(/^const \w+Link = \//gm)!.length);
  for (const [href, own] of all) for (const [other, rule] of all) assert.equal(rule.test(href), other === href, `${href} by ${rule} and not ${own}`);
  assert.equal(/^const sessionLinks = \[(.+)\];$/m.exec(desktop)![1].split(', ').length, all.length - 1);
  for (const [href, rule] of all) for (const end of ['?prompt=x', '&prompt=x', '#x', '/x', '\n', '%0a']) assert.doesNotMatch(href + end, rule, href + end);
  for (const url of ['codex://threads/new', 'codex://new', 'cursor://anysphere.cursor-deeplink/prompt?text=x', 'cursor://anysphere.cursor-deeplink/mcp/install?name=x', 'claude://code/new?q=x', 'goose://extension?cmd=x', 'opencode://open-project?directory=/x', 'antigravity://open?prompt=x', 'vscode://file/Users/me?session=x']) for (const [, rule] of all) assert.doesNotMatch(url, rule, url);
});

test('a step is one of a fixed set, with no file, command or address in it', () => {
  for (const [said, told] of [['Editing cart.ts', 'Editing the files'], ['Reading /Users/me/hidden/payroll.csv', 'Reading the files'], ['Running TOKEN=hunter2 npm test', 'Running the tests'], ['Asking you: hunter2', 'Working on it'], ['', ''], ['Thinking', 'Thinking']]) assert.equal(closedStep(said), told);
  assert.equal(stepWords({ status: 'running', finishedAt: null }), 'Working');
  assert.equal(stepWords({ status: 'waiting', finishedAt: null, doing: 'Editing x.ts' }), '');
});

test('apps and projects are named without anything private', () => {
  assert.deepEqual(['claudeAgent', 'Claude desktop', 'codex', 'Codex desktop', 'grok', 'jane@corp.example', 'Codex in VS Code', 'Kiro CLI', 'gptme', 'Pi in the sky'].map(appName), ['Claude Code', 'Claude desktop', 'Codex', 'Codex desktop', 'Grok', 'Agent', 'Codex', 'Kiro CLI', 'gptme', 'Agent']);
  assert.equal(projectLabel('web (acme/apps)'), 'web (acme)');
  assert.equal(projectLabel('web (acme)'), 'web (acme)');
  assert.equal(projectLabel('web (/)'), 'web');
  for (const bad of ['/Users/me/hidden', 'TOKEN=hunter2', 'C:\\work\\hidden']) assert.equal(projectLabel(bad), 'A project');
});

test('what Operations does by itself has its name, and leads to its own page on this computer and nowhere else', () => {
  const run = (href: string | null) => sourceOf({ provider: 'Operations', href }), where = 'Go back to Operations to continue.';
  assert.equal(appName('Operations'), 'Operations');
  for (const href of [studioLink({ work: 't_1' }), studioLink({ ask: 'a_1' }, 4499), studioLink({ business: 'bakery' })]) assert.deepEqual(run(href), { open: { label: 'Open in Operations', href }, where });
  for (const href of [null, '', 'https://example.com/?work=t_1', 'http://127.0.0.1:4477@example.com/', 'javascript:alert(1)', 'local-operations://t_1']) assert.deepEqual(run(href), { where }, String(href));
});

test('the building of a project of this computer is named without its folder, and a repo by its own name', () => {
  // (Two folders of one name: the server tells them apart by more of the path.)
  const probe = 'Notes (orchard/device-PROBE)';
  for (const of of [{ localideProject: 'p1' }, { localideProject: 'folder:/Users/me/orchard/device-PROBE' }, { chatProject: 'c1' }]) {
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
  assert.deepEqual([at('running'), at('queued'), at('waiting'), at('completed', 'x'), at('failed', 'x'), at('interrupted', 'x')], ['work', 'queued', 'ask', 'done', 'error', 'done']);
  assert.deepEqual([STANDING[at('queued')], stepWords({ status: 'queued', finishedAt: null, doing: 'Running the tests' }), at('queued', 'x')], ['Queued', '', 'done']);
  // One that was stopped or cut off is over, and is not called finished.
  const says = (status: string, finishedAt: string | null = 'x') => standsAs({ standing: standing({ status, finishedAt }), cut: wasCut({ status, finishedAt }) });
  assert.deepEqual([says('completed'), says('interrupted'), says('cancelled'), says('failed'), says('running', null), says('waiting', null)], ['Finished', 'Stopped', 'Stopped', 'Hit a problem', 'Working', 'Needs you']);
  // The same for an Local IDE thread: the server gives the run at work in front of one in line, if there is one.
  const inLine = { status: 'queued', finishedAt: null, threadId: id, doing: 'Running the tests' };
  assert.deepEqual([standing(inLine), stepWords(inLine)], ['queued', '']);
  assert.equal(workKey({ id: 'r1', threadId: 't' }), workKey({ id: 'r2', threadId: 't' }));
  assert.notEqual(workKey({ id: 'r1', sessionId: 'claude:1' }), workKey({ id: 'r1', sessionId: 'codex:1' }));
  // An Local IDE thread whose id reads like another app's session, or like a run.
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
