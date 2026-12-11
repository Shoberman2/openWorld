import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEMO_FILES, DEMO_FOLDERS, DEMO_MODELS, DEMO_PROJECTS, SAMPLES, sampleAsked, scriptFor, standing, type Asked, type Script } from './demoScript.ts';

const ask = (over: Partial<Asked>): Asked => ({
  text: '', chair: false, projectId: 'general', projectName: 'General', hasFolder: false, mode: 'work', model: 'Claude Sonnet', planned: false, done: [], others: [], ...over,
});
const forSample = (id: string, over: Partial<Asked> = {}): Script => {
  const s = SAMPLES.find((x) => x.id === id)!;
  const project = DEMO_PROJECTS.find((p) => p.id === s.to);
  return scriptFor(ask({ text: s.ask, chair: s.to === 'chair', projectId: project?.id ?? 'general', projectName: project?.name ?? 'General', hasFolder: !!project, mode: s.mode, ...over }));
};
const words = (s: Script) => s.steps.map((step) => ('say' in step ? step.say : '')).join('\n');
const tools = (s: Script) => s.steps.flatMap((step) => ('tool' in step ? [step.tool] : []));

test('every sample points at a project, a model and a mode the demo has', () => {
  const ids = new Set(SAMPLES.map((s) => s.id));
  assert.equal(ids.size, SAMPLES.length);
  for (const s of SAMPLES) {
    assert.ok(s.to === 'chair' || s.to === 'general' || DEMO_PROJECTS.some((p) => p.id === s.to), s.id);
    assert.ok(DEMO_MODELS.some((m) => m.id === s.model), s.id);
    assert.ok(s.ask.length <= 46, `${s.id}: the ask is the chat's title, uncut`);
  }
  for (const p of DEMO_PROJECTS) {
    assert.ok(DEMO_FOLDERS.some((f) => f.dir === p.dir), p.id);
    assert.ok(DEMO_FILES[p.id]?.length, p.id);
  }
});

test('each sample gets its own script, which ends in words', () => {
  assert.deepEqual(SAMPLES.map((s) => forSample(s.id).id), ['fix', 'waitlist', 'bookings', 'plan-launch', 'price', 'status', 'tools']);
  for (const s of SAMPLES) {
    const script = forSample(s.id);
    assert.ok('say' in script.steps.at(-1)!, s.id);
    assert.ok(script.steps.every((step) => 'say' in step || step.ms > 0), s.id);
  }
});

test('the fix reads, edits and runs the tests, in files the project has', () => {
  const steps = tools(forSample('fix'));
  assert.deepEqual(steps, ['Reading src/signup/form.ts', 'Reading src/signup/dates.ts', 'Editing src/signup/dates.ts', 'Editing src/signup/dates.test.ts', 'Running npm test']);
  for (const step of steps.filter((x) => /^(Reading|Editing) /.test(x))) assert.ok(DEMO_FILES.harbor.includes(step.replace(/^\w+ /, '')), step);
});

test('a plan changes nothing, and Work mode then carries it out', () => {
  const plan = forSample('plan');
  assert.equal(plan.planned, true);
  assert.ok(tools(plan).every((x) => x.startsWith('Reading ')));
  assert.match(words(plan), /Nothing has been changed/);
  for (const step of tools(plan)) assert.ok(DEMO_FILES.launch.includes(step.replace(/^\w+ /, '')), step);
  const launch = { projectId: 'launch', projectName: 'Launch Site', hasFolder: true, planned: true, done: ['plan-launch'] };
  // Still in Plan mode, "go" changes nothing and says how to switch.
  const held = scriptFor(ask({ ...launch, text: 'go', mode: 'plan' }));
  assert.equal(held.id, 'still-plan');
  assert.equal(tools(held).length, 0);
  const done = scriptFor(ask({ ...launch, text: 'Go ahead', mode: 'work' }));
  assert.equal(done.id, 'go-launch');
  assert.deepEqual(tools(done), ['Editing pricing.html', 'Editing scripts/waitlist.js', 'Editing index.html']);
  assert.ok(!done.planned);
});

test('a script that changes files runs once in a chat', () => {
  assert.equal(forSample('fix', { done: ['fix'] }).id, 'other');
  assert.equal(scriptFor(ask({ text: 'go', projectId: 'launch', projectName: 'Launch Site', hasFolder: true, planned: true, done: ['plan-launch', 'go-launch'] })).id, 'other');
});

test('the Chairman reports the other chats as they stand', () => {
  assert.match(words(forSample('status')), /city is quiet/);
  const others = [
    { agent: 'Nova', title: 'Fix the date bug in the signup form', project: 'Harbor App', status: 'running' as const, doing: 'Editing src/signup/dates.ts' },
    { agent: 'Atlas', title: 'Plan the launch checklist', project: 'Launch Site', status: 'idle' as const, doing: null },
  ];
  const said = words(forSample('status', { others }));
  assert.match(said, /\*\*Nova\*\* in Harbor App is working on \*Fix the date bug in the signup form\* \(editing src\/signup\/dates\.ts\)/);
  assert.match(said, /\*\*Atlas\*\* in Launch Site has answered \*Plan the launch checklist\*/);
  assert.match(standing([...others, ...Array.from({ length: 6 }, () => others[1])]), /And 2 more in the list/);
});

test('the starters the chat already offers are answered too', () => {
  const harbor = { projectId: 'harbor', projectName: 'Harbor App', hasFolder: true };
  assert.equal(scriptFor(ask({ ...harbor, text: 'Explain this project to me' })).id, 'about');
  assert.equal(scriptFor(ask({ ...harbor, text: 'Find one thing worth fixing' })).id, 'find');
  assert.equal(scriptFor(ask({ ...harbor, text: 'What can you help me with here?' })).id, 'help');
  assert.equal(scriptFor(ask({ text: 'What can you help me with here?', chair: true })).id, 'tools');
  // A folder the demo knows nothing about, and no folder at all, still get an answer that fits.
  assert.match(words(scriptFor(ask({ projectId: 'x1', projectName: 'field-notes', hasFolder: true, text: 'Explain this project to me' }))), /sample folders/);
  assert.match(words(scriptFor(ask({ text: 'Explain this project to me' }))), /no folder behind this chat/);
});

test('anything else is answered honestly: the page says it follows a script', () => {
  const project = scriptFor(ask({ projectId: 'harbor', projectName: 'Harbor App', hasFolder: true, text: 'Rewrite the whole **app** in Rust please, and take your time doing it over the weekend' }));
  assert.equal(project.id, 'other');
  assert.match(words(project), /only follow a script on this page/);
  assert.match(words(project), /Rewrite the whole app in Rust please, and take your time\.\.\./);
  const chair = scriptFor(ask({ text: 'Tell me a joke', chair: true }));
  assert.equal(chair.id, 'chair');
  assert.match(words(chair), /only follow a script on this page/);
  const plan = scriptFor(ask({ projectId: 'harbor', projectName: 'Harbor App', hasFolder: true, mode: 'plan', text: 'Add dark mode' }));
  assert.equal(plan.id, 'plan');
  assert.equal(plan.planned, true);
  assert.match(words(plan), /only follow a script on this page/);
});

test('nothing the page says breaks the house style', () => {
  const all: Script[] = [
    ...SAMPLES.map((s) => forSample(s.id)),
    scriptFor(ask({ text: 'hello', chair: true })),
    scriptFor(ask({ text: 'hello' })),
    scriptFor(ask({ text: 'hello', mode: 'plan' })),
    scriptFor(ask({ text: 'go', mode: 'plan', planned: true })),
    scriptFor(ask({ text: 'go', projectId: 'launch', projectName: 'Launch Site', hasFolder: true, planned: true })),
    ...['harbor', 'launch'].flatMap((id) => ['Explain this project to me', 'Find one thing worth fixing', 'What can you help me with here?']
      .map((text) => scriptFor(ask({ text, projectId: id, projectName: id, hasFolder: true })))),
  ];
  for (const script of all) {
    const said = `${words(script)} ${tools(script).join(' ')}`;
    assert.ok(!/[—–]/.test(said), `${script.id}: a dash`);
    assert.ok(!/\p{Extended_Pictographic}/u.test(said), `${script.id}: an emoji`);
  }
  for (const s of SAMPLES) assert.ok(!/[—–]/.test(s.ask + s.shows), s.id);
});

test('a sample is known by its words, however they were typed', () => {
  assert.equal(sampleAsked('  what is everyone working on?  ')?.id, 'status');
  assert.equal(sampleAsked('What is everyone doing'), null);
});

test('read-only previews report findings and leave the edits available for later', () => {
  const diagnosis = forSample('fix', { access: 'read' });
  assert.deepEqual(tools(diagnosis), ['Reading src/signup/form.ts', 'Reading src/signup/dates.ts']);
  assert.match(words(diagnosis), /no files changed/);
  assert.equal(forSample('fix', { access: 'edit', done: [diagnosis.id] }).id, 'fix');
  const plan = { projectId: 'launch', planned: true, text: 'go' };
  const held = scriptFor(ask({ ...plan, access: 'read' }));
  assert.deepEqual(tools(held), []);
  assert.equal(held.planned, true);
  assert.match(words(held), /read-only/);
  assert.equal(scriptFor(ask({ ...plan, access: 'edit', done: [held.id] })).id, 'go-launch');
});

test('coding demos use the selected project, language and access level', () => {
  for (const [id, project, language, command] of [
    ['fix', 'harbor', 'TypeScript', 'npm test'],
    ['bookings', 'harbor', 'Python', 'python -m unittest'],
    ['waitlist', 'launch', 'JavaScript', 'node --test'],
  ]) {
    const sample = SAMPLES.find((x) => x.id === id)!;
    assert.equal(sample.to, project);
    assert.ok(sample.shows.startsWith(language));
    const run = forSample(id);
    assert.ok(tools(run).some(x => x.startsWith('Running ' + command)));
    for (const tool of tools(run).filter(x => /^(Reading|Editing) /.test(x))) {
      assert.ok(DEMO_FILES[project].includes(tool.split(' ')[1]));
    }
    const read = forSample(id, { access: 'read' });
    assert.ok(tools(read).every(x => x.startsWith('Reading ')));
    assert.match(words(read), /no files changed/);
    assert.equal(forSample(id, { done: [read.id] }).id, id);
    assert.ok(!tools(forSample(id, { done: [run.id] })).some(x => x.startsWith('Editing ')));
  }
});
