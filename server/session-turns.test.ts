// A saved question is answered when its own session says so, whatever else was written to the file the runs are saved in.
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

const MIN = 60_000, now = Date.now(), at = (minutes: number) => new Date(now - minutes * MIN).toISOString();
const lines = (...list: object[]) => list.map((x) => `${JSON.stringify(x)}\n`).join('');
type Turn = { asked: string; said: string; ago: number };
const APPS = {
  claude: { file: (home: string, id: string) => join(home, '.claude', 'projects', '-somewhere', `${id}.jsonl`), turn: ({ asked, said, ago }: Turn) => lines(
    { type: 'user', message: { role: 'user', content: asked }, timestamp: at(ago) }, { type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Bash', input: {} }] }, timestamp: at(ago) },
    { type: 'user', message: { content: [{ type: 'tool_result', content: 'ok' }] }, timestamp: at(ago) }, { type: 'assistant', message: { content: [{ type: 'text', text: said }] }, timestamp: at(ago - 1) }) },
  codex: { file: (home: string, id: string) => { const d = new Date(at(60)); return join(home, '.codex', 'sessions', String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0'), `rollout-x-${id}.jsonl`); }, turn: ({ asked, said, ago }: Turn) => lines(
    { timestamp: at(ago), type: 'event_msg', payload: { type: 'task_started' } }, { timestamp: at(ago), type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '<environment_context>x</environment_context>' }] } },
    { timestamp: at(ago), type: 'event_msg', payload: { type: 'user_message', message: asked } }, { timestamp: at(ago - 1), type: 'response_item', payload: { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: said }] } },
    { timestamp: at(ago - 1), type: 'event_msg', payload: { type: 'task_complete', last_agent_message: said } }) },
  // (Its lines do not say when they were written.)
  grok: { file: (home: string, id: string) => join(home, '.grok', 'sessions', 'dir', id, 'chat_history.jsonl'), turn: ({ asked, said }: Turn) => lines({ type: 'user', synthetic_reason: 'x', content: 'added by the app' }, { type: 'user', content: [{ type: 'text', text: asked }] }, { type: 'assistant', content: said }) },
} as const;
/** What each app writes that is no answer: opening the session again and leaving, a note of its own, half a line. */
const NOISE = {
  claude: lines({ type: 'user', isMeta: true, message: { content: 'Caveat' } }, { type: 'user', message: { content: '<command-name>/exit</command-name>' }, timestamp: at(0) }, { type: 'user', message: { content: [{ type: 'text', text: '[Request interrupted by user]' }] } }, { type: 'user', isSidechain: true, message: { content: 'a helper' } }, { type: 'summary', summary: 'x' }) + '{"type":"user","mess',
  codex: lines({ timestamp: at(0), type: 'session_meta', payload: {} }, { timestamp: at(0), type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '# AGENTS.md instructions' }] } }, { type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'tick' }], internal_chat_message_metadata_passthrough: { content_item_kinds: ['user.heartbeat'] } } }) + '{"type":"event_msg","payl',
  grok: lines({ type: 'user', synthetic_reason: 'x', content: 'added by the app' }) + '{"type":"us',
};

test('whether a saved question was answered', async (ctx) => {
  const home = mkdtempSync(join(tmpdir(), 'ow-turns-')), before = { ...process.env }, store = join(home, 'ow', 'agents.json');
  ctx.after(() => { process.env = before; rmSync(home, { recursive: true, force: true }); });
  Object.assign(process.env, { HOME: home, USERPROFILE: home, OPENWORLD_HOME: join(home, 'ow'), OPENWORLD_NO_GITHUB: '1' });
  for (const key of ['OPENWORLD_PUBLIC_ONLY', 'OPENWORLD_LOCAL_SESSIONS', 'CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'GROK_HOME']) delete process.env[key];
  process.env.OPENWORLD_TERMINALS = '0';
  mkdirSync(dirname(store));
  const { listAgents } = await import('./agents.ts'), { sinceQuestion } = await import('./session-turns.ts');
  let made = 0;
  const id = () => `00000000-0000-4000-8000-${String(++made).padStart(12, '0')}`, write = (file: string, text: string) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); return file; };
  const run = (name: string, over: object) => ({ id: name, repo: 'Shop', name: 'Agent Nova', status: 'needs_input', startedAt: at(60), endedAt: null, ...over });
  const waits = (...runs: object[]) => { writeFileSync(store, JSON.stringify(runs)); return listAgents().filter((a) => a.status === 'needs_input').map((a) => a.id).sort().join(); };
  const said = 'I looked at both.\n\nQUESTION: **Which test?**';

  for (const app of ['claude', 'codex', 'grok'] as const) await ctx.test(app, () => {
    const a = id(), b = id(), { file, turn } = APPS[app], ask = turn({ asked: 'Review it', said, ago: 8 }), A = run('a', { provider: app, sessionId: a, question: 'Which test?' }), B = run('b', { provider: app, sessionId: b, question: 'What time?', startedAt: at(1) });
    const path = write(file(home, a), ask);
    // Nobody answered: it waits, and goes on waiting when the file is touched or opened again, and when something else is saved.
    assert.equal(waits(A), 'a');
    appendFileSync(path, NOISE[app]);
    utimesSync(path, now / 1000 + 600, now / 1000 + 600);
    assert.equal(waits(A, B), 'a,b');
    // Answered in its app. Then an unrelated run asks something, which writes the file they are both in.
    writeFileSync(path, ask + turn({ asked: 'The first one', said: 'Tests passed.', ago: 4 }));
    utimesSync(path, (now - 3 * MIN) / 1000, (now - 3 * MIN) / 1000);
    assert.ok(statSync(store).mtimeMs > statSync(path).mtimeMs);
    assert.equal(waits(A, B), 'b');
    // Asked once more after that answer: open again, until that is answered too.
    appendFileSync(path, turn({ asked: 'And the second?', said, ago: 2 }));
    assert.equal(waits(A, B), 'a,b');
    appendFileSync(path, turn({ asked: 'Both', said: 'Done.', ago: 1 }).slice(0, -20));
    assert.equal(waits(A, B), 'b');
    // The other one has its own session and its own answer.
    write(file(home, b), turn({ asked: 'Plan it', said: 'What time?', ago: 1 }));
    assert.equal(waits(A, B), 'b');
    appendFileSync(file(home, b), turn({ asked: 'Noon', said: 'Noted.', ago: 0 }));
    assert.equal(waits(A, B), '');
    // What the server gives out of all that is that they do not wait.
    assert.doesNotMatch(JSON.stringify(listAgents()), /Which test|What time|Noon|Tests passed/);
  });

  await ctx.test('no evidence is no answer', () => {
    const ask = (over: object, session = id()) => run('x', { provider: 'codex', sessionId: session, question: 'Which test?', ...over });
    // No session file, no session, an app whose sessions are not read here, a file with nothing to read in it.
    assert.deepEqual([ask({}), ask({ sessionId: null }), ask({ provider: 'gemini' }), ask({ provider: 'opencode' })].map((x) => waits(x)), Array(4).fill('x'));
    const odd = id();
    write(APPS.codex.file(home, odd), '{}\nnot json\n\n');
    utimesSync(APPS.codex.file(home, odd), now / 1000 + 600, now / 1000 + 600);
    assert.equal(waits(ask({}, odd)), 'x', 'that a file was written says nothing of who wrote it');
    // The question is not in there: what was said before the runs were last saved could have come before it.
    const older = id();
    write(APPS.codex.file(home, older), APPS.codex.turn({ asked: 'Go on', said: 'Sure.', ago: 4 }));
    assert.equal(waits(ask({}, older)), 'x');
    // Said after that, by its own clock: then it did go on.
    writeFileSync(APPS.codex.file(home, older), APPS.codex.turn({ asked: 'Go on', said: 'Sure.', ago: -5 }));
    assert.equal(waits(ask({}, older)), '');
    // The oldest records do not say what was asked. The line it was asked with does.
    const unsaid = id(), marked = APPS.codex.turn({ asked: 'Review it', said, ago: 8 });
    write(APPS.codex.file(home, unsaid), marked);
    assert.deepEqual(sinceQuestion('codex', unsaid, at(60), undefined).answered, false);
    appendFileSync(APPS.codex.file(home, unsaid), APPS.codex.turn({ asked: 'This one', said: 'Done.', ago: 4 }));
    assert.deepEqual(sinceQuestion('codex', unsaid, at(60), undefined).answered, true);
    appendFileSync(APPS.codex.file(home, unsaid), APPS.codex.turn({ asked: 'And?', said: '> QUESTION: Which test?', ago: 3 }));
    assert.deepEqual(sinceQuestion('codex', unsaid, at(60), undefined).answered, true);
    for (const example of ['`QUESTION: Which test?`', "'QUESTION: Which test?' was the example.", '```\nQUESTION: Which test?\n```']) {
      appendFileSync(APPS.codex.file(home, unsaid), APPS.codex.turn({ asked: 'And?', said: example, ago: 2 }));
      assert.deepEqual(sinceQuestion('codex', unsaid, at(60), undefined).answered, true, example);
    }
    // A short question that is a word of another sentence is not asked by it.
    const short = id();
    write(APPS.codex.file(home, short), APPS.codex.turn({ asked: 'x', said: 'I know why it failed.', ago: 8 }) + APPS.codex.turn({ asked: 'y', said: 'ok', ago: 7 }));
    assert.equal(sinceQuestion('codex', short, at(60), 'Why?').answered, null);
    process.env.OPENWORLD_LOCAL_SESSIONS = '0';
    assert.equal(sinceQuestion('codex', unsaid, at(60), undefined).answered, null);
    delete process.env.OPENWORLD_LOCAL_SESSIONS;
  });

  await ctx.test('only the question itself is asked again, and not words like it', () => {
    const after = (question: string, last: string, first = question) => { const s = id(), { file, turn } = APPS.codex; write(file(home, s), turn({ asked: 'Review it', said: first, ago: 8 }) + turn({ asked: 'The first one', said: last, ago: 4 })); return sinceQuestion('codex', s, at(60), question).answered; };
    for (const last of ['I checked which tests passed.', 'I checked which test passed.', 'Which tests? All of them passed.', 'Now I know which test.', 'Which test passed? The first.', 'You asked: Which test? I ran the first one.', 'You asked which test? The first.', 'To answer "Which test?" I ran both.', '> Which test?\n\nThe first one passed.', 'Your earlier question: Which test? That is done.', 'Which testimony?', 'Somewhich test?', 'QUESTION: Which tests?', 'Which\ntest?',
      // Said, listed or decided, and not asked. Quoted, with the mark and all.
      'Decision: Which test.', '- Which test', 'Which test!', '> QUESTION: Which test?', '  > **QUESTION:** Which test?', '- > QUESTION: Which test?', '"QUESTION: Which test?"', 'You wrote "QUESTION: Which test?" and I did.', 'I had “the unit one. Which test?” in my notes.', "To answer 'Which test?' I ran both.", 'QUESTION: Which test passed? The first.',
      // An example of it, with the mark: in single quotes, as code, and in a block of its own.
      "'QUESTION: Which test?' was the example.", "**'QUESTION: Which test?'** was the example.", '\u2018QUESTION: Which test?\u2019 was the example.', "'QUESTION: Which test? There are two.' is what I wrote.", "You wrote 'I looked at both. QUESTION: Which test?' and I did.", "Then 'QUESTION:' Which test? and the rest.", '`QUESTION: Which test?`', '- `QUESTION: Which test?` was the example.', '`QUESTION:` Which test?', '**`QUESTION`:** Which test?', 'You wrote `QUESTION:` Which test?', '`Which test?`', 'As in ```QUESTION: Which test?```', 'What was said:\n\n```text\nI looked at both.\n\nQUESTION: Which test?\n```\n\nThat is done.', '~~~\nWhich test?\n~~~']) assert.equal(after('Which test?', last), true, last);
    for (const last of ['Which test?', '**Which test?**', 'QUESTION: which  test?', 'Done with that. Which test?', 'One more thing: Which test? There are two.', 'Sorry, which test?', '1. Which test?', '- Which test?', 'I asked before. Which test?', 'QUESTION: Which test? There are two.', '**QUESTION:** Which test? (Unit or browser.)', 'QUESTION: "Which test?"', 'QUESTION: Which test', 'You said "both". Which test?', 'Decision: ship it. Which test?',
      // Something else is quoted, or nothing is: an apostrophe is no quote.
      "It's the tests' order, and I don't know. Which test?", "You said 'both'. Which test?", "QUESTION: 'Which test?'", 'QUESTION: `Which test?`', '`npm test` has two. QUESTION: Which test?', "'QUESTION: Which test?' was the example. Which test?", '```\nnpm test\n```\n\nQUESTION: Which test?', '```\nnpm test\n\nQUESTION: Which test?']) assert.equal(after('Which test?', last), false, last);
    // A longer one, and one that is no question by its sign.
    const long = 'Should I use Postgres or SQLite for the store?';
    assert.deepEqual([after(long, 'You said yes to Postgres or SQLite for the store.'), after(long, `I moved on. ${long}`), after('Ship it?', 'Decision: Ship it.'), after('Ship it?', 'Ship it.'), after('Pick A or B', 'I let the tests pick A or B.'), after('Pick A or B', 'Pick A or B.'), after('Pick A or B', 'Decision: Pick A or B.'), after('Pick A or B', 'QUESTION: Pick A or B. Both work.'), after('Pick A or B', 'Pick A or B now that it runs.')], [true, false, true, true, true, false, true, false, true]);
    // It was never asked in a sentence of its own: that is not to be seen, and no answer.
    assert.equal(after('Which test?', 'Done.', 'I wonder which test you mean.'), null);
  });

  await ctx.test('a session that was seen at work went on, also when its file says nothing of that', async () => {
    const { forgetLocalSessions, localSessions } = await import('./local-sessions.ts'), [a, c] = [id(), id()], dir = (s: string) => dirname(APPS.grok.file(home, s));
    // Neither file has the question or a time in it. One session is in the middle of a turn, the other ended one.
    for (const [s, events] of [[a, ['turn_started']], [c, ['turn_started', 'turn_ended']]] as const) {
      write(APPS.grok.file(home, s), lines({ type: 'user', content: 'Go on' }));
      write(join(dir(s), 'summary.json'), JSON.stringify({ info: { id: s, cwd: '/work/shop' }, created_at: at(60) }));
      write(join(dir(s), 'events.jsonl'), lines(...events.map((type) => ({ type, ts: at(1) }))));
    }
    const A = run('a', { provider: 'grok', sessionId: a, question: 'Which test?' }), C = run('c', { provider: 'grok', sessionId: c, question: 'Which test?' }), B = run('b', { provider: 'grok', question: 'What time?' });
    const save = (...runs: object[]) => { writeFileSync(store, JSON.stringify(runs)); utimesSync(store, now / 1000 - 180, now / 1000 - 180); }, waiting = () => listAgents().filter((x) => x.status === 'needs_input').map((x) => x.id).sort().join();
    save(A, C);
    assert.equal(waiting(), 'a,c', 'nobody looked yet');
    forgetLocalSessions();
    await localSessions();
    const { buildBriefing } = await import('./briefing.ts');
    assert.equal(waiting(), 'c');
    assert.deepEqual([buildBriefing().needsInput.map((x) => x.id), buildBriefing().headline], [['c'], '1 agent has a question.']);
    // It ends, and something else is saved: that is still known of it.
    appendFileSync(join(dir(a), 'events.jsonl'), lines({ type: 'turn_ended', ts: at(0) }));
    forgetLocalSessions();
    await localSessions();
    save(A, C, B);
    assert.equal(waiting(), 'b,c');
    // It asks something new: another run than the one that went on.
    save({ ...A, question: 'Which one now?' }, C);
    assert.equal(waiting(), 'a,c');
  });

  await ctx.test('a long file is read from its end and only so far, and never written', () => {
    const far = id(), path = APPS.claude.file(home, far), { turn } = APPS.claude, work = lines({ type: 'assistant', message: { content: [{ type: 'text', text: 'x'.repeat(100_000) }] } });
    write(path, turn({ asked: 'Review it', said, ago: 8 }) + turn({ asked: 'The first', said: 'ok', ago: 7 }) + work.repeat(60));
    const was = [readFileSync(path, 'utf8').length, statSync(path).mtimeMs], began = Date.now();
    assert.deepEqual(sinceQuestion('claude', far, at(60), 'Which test?').answered, null, 'it is further back than is looked');
    assert.ok(Date.now() - began < 2000);
    // From then on only what is added is read, and what was seen is remembered.
    appendFileSync(path, turn({ asked: 'More', said, ago: 2 }));
    assert.equal(sinceQuestion('claude', far, at(60), 'Which test?').answered, false);
    appendFileSync(path, work.repeat(45));
    assert.equal(sinceQuestion('claude', far, at(60), 'Which test?').answered, false);
    appendFileSync(path, turn({ asked: 'The second', said: 'ok', ago: 1 }));
    assert.equal(sinceQuestion('claude', far, at(60), 'Which test?').answered, true);
    assert.deepEqual(was, [60 * work.length + turn({ asked: 'Review it', said, ago: 8 }).length + turn({ asked: 'The first', said: 'ok', ago: 7 }).length, was[1]]);
  });
});
