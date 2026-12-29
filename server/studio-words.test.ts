// What the city makes of the words of Operations. The records are made up, in the shape that it has them in.
import assert from 'node:assert/strict';
import test from 'node:test';
import { actsOf } from './studio-acts.ts';
import { askOf, feedOf, isRow, lineOf, repoAt, repoName, rows, threadIn, viewOf, workOf, type Row } from './studio-words.ts';

const NOW = Date.parse('2026-12-24T15:00:00'), ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();
const card = (id: string, more: Row = {}): Row => ({ id, seq: 101, project: 'bakery', title: `Do ${id}`, department: 'engineering', kind: 'agent', role: 'fix', state: 'running', who: 'Claude Opus', link: null, summary: null, error: null, approval: null, waiting_for: null,
  created_at: ago(90), started_at: ago(60), ended_at: null, ...more });
const question = (id: string, number: number, more: Row = {}): Row => ({ id, number, project: 'bakery', task: null, kind: 'agent.question', title: `Question ${number}?`, body: 'Yes starts it.', more: null, payload: {}, options: [{ id: 'approve', label: 'Approve' }, { id: 'hold', label: 'Not now' }], recommended: 'approve', risk: 'normal', state: 'waiting', expires_at: null, asked_at: ago(5), ...more });
const business = (id: string, more: Row = {}): Row => ({ id, name: id, tier: 'active', stage: 'running', paused: 0, goal: null, about: null, bot: null, hold: null, live_url: null, repo: null, asks: 0, work: { running: 0, queued: 0, needs_you: 0, failed: 0, done: 0, last: null }, ...more });
const overview = (more: Row = {}): Row => ({ now: ago(0), paused: false, companies: [{ id: 'shops', name: 'Shops', position: 0, projects: [business('bakery', { name: 'Bakery (Corner Shop)' })] }], running: [], failures: [], next: [], needs_you: [], your_tasks: [], done_today: [], ...more });

test('the whole picture: every business with its counts, and every piece of work in the words of the city', () => {
  const o = overview({
    companies: [{ id: 'shops', name: 'Shops', projects: [business('calendar', { tier: 'parked' }), business('bakery', { name: 'Bakery (Corner Shop)', tier: 'core', goal: 'cakes sold each week', about: 'Sells cakes.', bot: 'Bakery Bot', hold: 'Nothing goes live before the opening (set 2026-11-25).', live_url: 'bakery.example', repo: 'sam/bakery',
      asks: 2, work: { running: 1, queued: 3, needs_you: 1, failed: 2, done: 9, last: ago(1) } })] }],
    running: [card('t_run', { link: 'localide://threads/sample0001/thread%3Aone' }), card('t_code', { kind: 'code', role: null, who: 'Operations', department: 'operations' })],
    failures: [card('t_bad', { state: 'failed', error: 'The oven is off.\nTraceback: line 7', ended_at: ago(20) })],
    next: [card('t_next', { state: 'queued', started_at: null, after: [{ id: 't_run', title: 'Do t_run', state: 'running' }] }), card('t_late', { state: 'queued', started_at: null, not_before: new Date(NOW + 70 * 60_000).toISOString() })],
    done_today: [card('t_done', { state: 'done', summary: 'The door opens again', ended_at: ago(10) }), card('t_plain', { state: 'done', summary: 'Done', ended_at: ago(11) })],
    your_tasks: [card('t_mine', { kind: 'person', state: 'queued', started_at: null, who: 'You', due_at: new Date(NOW + 26 * 3_600_000).toISOString() })],
    needs_you: [question('a_1', 7, { task: 't_wait' }), question('a_2', 8)],
  });
  const feed = feedOf(o, [card('t_wait', { state: 'needs_you', approval: 'a_1', waiting_for: 'Waiting for your yes' })], new Map(), NOW), of = (id: string) => feed.work.find((w) => w.id === id)!;
  assert.deepEqual([feed.state, feed.yours], ['on', false]);
  // The one that matters most comes first. What waits is both questions and the to-do, which is not counted as next as well.
  assert.deepEqual(feed.businesses.map((b) => b.id), ['bakery', 'calendar']);
  assert.deepEqual(feed.businesses[0], { id: 'bakery', name: 'Bakery', company: 'shops', tier: 'core', paused: false, about: 'Sells cakes.',
    hold: 'Nothing goes live before the opening (set Nov 25).', site: 'https://bakery.example/', repo: 'sam/bakery', counts: { running: 1, failed: 2, done: 9, queued: 2, needs_you: 3 } });
  assert.deepEqual(feed.work.map((w) => [w.id, w.state]), [['t_wait', 'needs_you'], ['t_mine', 'needs_you'], ['t_bad', 'failed'], ['t_run', 'running'], ['t_code', 'running'], ['t_next', 'queued'], ['t_late', 'queued'], ['t_done', 'done'], ['t_plain', 'done']]);
  assert.deepEqual(of('t_run'), { id: 't_run', business: 'bakery', team: 'engineering', title: 'Do t_run', state: 'running', by: 'agent', who: 'Claude Opus', since: ago(60), ended: null, note: null, thread: 'thread:one', ask: null });
  assert.deepEqual([of('t_code').by, of('t_code').who, of('t_code').team, of('t_mine').by, of('t_mine').since], ['code', null, 'operations', 'you', ago(90)]);
  assert.deepEqual(['t_wait', 't_mine', 't_bad', 't_next', 't_late', 't_done', 't_plain'].map((id) => of(id).note), ['Waiting for your yes', 'By tomorrow 5:00 PM', 'The oven is off.', 'Starts after "Do t_run"', 'Starts 4:10 PM', 'The door opens again', null]);
  assert.deepEqual([of('t_wait').ask, of('t_bad').ended, feed.asks.map((a) => [a.id, a.work])], ['a_1', ago(20), [['a_1', 't_wait'], ['a_2', null]]]);
});

test('a number that is not said is counted from what is there, and what stands nowhere is with Operations itself', () => {
  const o = overview({ companies: [{ id: 'shops', name: 'Shops', projects: [business('bakery', { work: undefined })] }], running: [card('t_1'), card('t_2', { project: 'gone' }), card('t_3', { project: null })] });
  const feed = feedOf(o, [], new Map([['bakery', 'sam/bakery']]), NOW);
  assert.deepEqual([feed.businesses[0].counts, feed.businesses[0].repo], [{ running: 1, failed: 0, done: 0, queued: 0, needs_you: 0 }, 'sam/bakery']);
  assert.deepEqual(feed.work.map((w) => w.business), ['bakery', null, null]);
});

test('a state, a team or a field that nobody knows is left out or gets the word that is safe', () => {
  assert.equal(workOf(card('t_1', { state: 'cancelled' })), null);
  assert.equal(workOf(card('t_1', { state: 'constructor' })), null);
  assert.deepEqual([workOf(card('t_1', { department: 'legal' }))!.team, workOf(card('t_1', { kind: 'robot' }))!.by, workOf(card('t_1', { kind: 'constructor', role: null }))!.by], ['operations', 'agent', 'code']);
  assert.deepEqual([askOf(question('a_1', 7, { state: 'answered' })), askOf(question('a_1', 0))], [null, null]);
  const [b] = feedOf(overview({ companies: [{ id: 'shops', name: 'Shops', projects: [business('bakery', { tier: 'flagship', stage: 7, live_url: 'javascript:alert(1)', repo: 'https://example.com/a/b' })] }] })).businesses;
  assert.deepEqual([b.tier, b.site, b.repo], ['active', null, null]);
  // Whatever stands where something else is expected, nothing in here throws.
  const odd: unknown[] = [null, undefined, 7, NaN, '', 'x', [], [null, 7, 'x', []], {}, { id: {} }, { id: 't_1', title: {}, options: 'x', payload: [1], more: 'x' }, true];
  for (const it of odd) for (const key of ['companies', 'running', 'failures', 'next', 'needs_you', 'your_tasks', 'done_today', 'now', 'paused']) feedOf(overview({ [key]: it }), rows(it), new Map(), NOW);
  for (const it of odd) for (const key of Object.keys(card('t'))) workOf(card('t_1', { [key]: it }));
  for (const it of odd) for (const key of Object.keys(question('a', 1))) askOf(question('a_1', 7, { [key]: it }));
  for (const it of odd) for (const key of ['id', 'from', 'text', 'did', 'confirm', 'work', 'open', 'at']) lineOf({ id: 'c_1', from: 'studio', text: 'x', [key]: it });
  for (const it of odd) for (const key of Object.keys(business('b'))) feedOf(overview({ companies: [{ id: 'shops', name: 'Shops', projects: [business('bakery', { [key]: it })] }] }));
});

/** The same thing again and again, each time with something in one place of it that has no business there. */
function* bent(it: unknown): Generator<unknown> {
  for (const odd of [null, undefined, -7, true, '', [], [[]], {}, { toString: 1 }]) yield odd;
  if (Array.isArray(it)) for (const [i, one] of it.entries()) for (const part of bent(one)) yield it.map((x, at) => (at === i ? part : x));
  else if (isRow(it)) for (const [key, one] of Object.entries(it)) for (const part of bent(one)) yield { ...it, [key]: part };
}
test('nothing that can come in any place of it ends the picture', () => {
  const known = new Set(['bakery']), asked = question('a_1', 7, { task: 't_1', more: { title: 'More', text: 'It is late' }, payload: { note: 'late', list: [{ a: 1 }] } }), ran = card('t_1', { state: 'failed', error: 'Off', approval: 'a_1', after: [{ title: 'Before' }], due_at: '2026-12-24T12:00:00Z', link: 'localide://threads/sample0001/thread-1' });
  const whole = overview({ companies: [{ id: 'shops', name: 'Shops', position: 0, projects: [business('bakery', { repo: 'someone/bakery', live_url: 'bakery.example', hold: 'Set 2026-01-20' })] }], needs_you: [asked], failures: [ran], next: [card('t_2', { state: 'queued' })], your_tasks: [card('t_3', { state: 'queued', kind: 'person' })] });
  const all: [string, unknown, (it: never) => unknown][] = [
    ['the picture', whole, (it: Row) => (isRow(it) ? feedOf(it) : null)], ['what waits', [ran], (it: Row[]) => feedOf(whole, rows(it))],
    ['what was done', { acts: [{ id: 'act-1', kind: 'release', project: 'bakery', title: 'Live', state: 'done', where: 'Vercel', started_at: '2026-12-24T12:00:00Z', ended_at: null, link: 'https://bakery.example/' }] }, (it: Row) => (isRow(it) ? actsOf(it, known) : null)],
    ['a line of the talk', { id: 'm_1', from: 'studio', at: '2026-12-24T12:00:00Z', text: 'Hello', did: [{ message: 'Done' }], confirm: [{ n: 0, label: 'Yes', action: 'say', params: { text: 'yes' } }, { n: 1, label: 'Open', action: 'open', params: { project: 'bakery' } }], work: [{ id: 't_1', title: 'Bake' }], open: { page: 'home' } }, (it: Row) => (isRow(it) ? lineOf(it) : null)],
    ['a place', { business: 'bakery', work: 't_1', ask: 'a_1', page: 'home' }, (it: unknown) => viewOf(it)],
  ];
  for (const [what, it, read] of all) {
    let times = 0;
    for (const odd of bent(it)) { times++; let out: unknown; assert.doesNotThrow(() => { out = read(odd as never); }, `${what}: ${JSON.stringify(odd)?.slice(0, 400)}`); assert.doesNotMatch(JSON.stringify(out) ?? '', /\[object|undefined|NaN|\\u0000/, what); }
    assert.ok(times > 30, what);
  }
});

test('of a question there is what it is called: what it says is read where it is answered', () => {
  const words = { body: 'hunter2', more: { title: 'hunter2', text: 'hunter2' }, options: [{ id: 'approve', label: 'hunter2' }], payload: { people: ['hunter2'] }, later: 'hunter2' }, until = new Date(NOW + 60 * 60_000).toISOString();
  assert.deepEqual(askOf(question('a_1', 7, { task: 't_1', expires_at: until, ...words })), { id: 'a_1', business: 'bakery', work: 't_1', title: 'Question 7?', askedAt: ago(5), until });
  // The one whether the next work of a business may start says so: several of these are one thing to do.
  assert.deepEqual(askOf(question('a_2', 8, { kind: 'lines.start', project: null })), { id: 'a_2', business: null, work: null, title: 'Question 8?', askedAt: ago(5), until: null, starts: true });
});

test('no customer, folder or trick of letters is in the words', () => {
  const w = workOf(card('t_1', { title: 'Answer C-6ZT4D\u202e about\nthe cake', state: 'failed', error: 'No file at /Users/sam/work/shop/cake.txt. Look in ~/other/place, or file:///private/tmp/x/y' }))!;
  assert.deepEqual([w.title, w.note], ['Answer a customer about the cake', 'No file at cake.txt. Look in place, or y']);
  assert.equal(workOf(card('t_1', { title: 'Write to jane.doe+cakes@mail.example.co.uk, and to sam@example.com.' }))!.title, 'Write to an address, and to an address.');
  for (const at of ['info@müller.de', 'владимир@почта.рф', '用户@例子.公司', "o'neil@example.com", 'sam@mail.example.xn--p1ai', 'संपर्क@उदाहरण.भारत', 'jose\u0301@exa\u0308mple.com']) assert.equal(workOf(card('t_1', { title: `Write to ${at} today` }))!.title, 'Write to an address today', at);
  for (const said of ['Upgrade next@16.1.0?', 'Upgrade @acme/next@latest', 'Ask @jane about it', 'It costs 3@4.50']) assert.equal(workOf(card('t_1', { title: said }))!.title, said);
  assert.equal(workOf(card('t_1', { title: 'Read ~/a/b/. Then /tmp/.. and /tmp/x...' }))!.title, 'Read b. Then tmp. and x.');
  // An address on the web is no folder, and stays as it is.
  assert.equal(lineOf({ id: 'c_1', text: 'Try it: https://shop.example/home/sam/cake?x=/tmp/y (opens at once)\n\n\nIt costs $0 a month, 5/10 done.' })!.text, 'Try it: https://shop.example/home/sam/cake?x=y (opens at once)\n\n\nIt costs $0 a month, 5/10 done.');
  assert.equal(workOf(card('t_1', { title: 'x'.repeat(500) }))!.title.length, 200);
  // However long, and whatever it is made of, it is read at once: everybody else waits meanwhile.
  const from = process.cpuUsage(); for (const one of [' ', '\n', ' \n', '/tmp', '/', '~/', 'C-6ZT4D ', 'is in Studio ', '\u202e', '(', '2026-12-', '"', 'a@', '@a', 'a.', 'x@y.']) { const long = `a${one.repeat(200_000 / one.length)}b`; askOf(question('a_1', 7, { title: long })); workOf(card('t_1', { title: long, error: long, state: 'failed', link: long })); lineOf({ id: 'c_1', text: long, did: [{ message: long }], confirm: [{ action: 'say', label: long, params: { text: long }, odd: [long] }], odd: [long] }); lineOf({ id: 'c_1', text: `/tmp/${long}x` }); lineOf({ id: 'c_1', text: `/tmp/${'.'.repeat(200_000)}x` }); repoName(long); repoAt(`git@github.com:${long}`); }
  const { user, system } = process.cpuUsage(from); assert.ok(user + system < 3_000_000, `${Math.round((user + system) / 1000)} ms of work`);
});

test('a chat is found by its link, and a repository by any address of it on GitHub', () => {
  assert.deepEqual(['localide://threads/sample0001/thread%3Aone%253Atwo', 'localide://threads/sample0001/one?prompt=x', 'localide://new', 'https://example.com/one', 'localide://threads/sample0001/%E0%A4%A', null, 7].map(threadIn), ['thread:one%3Atwo', null, null, null, null, null, null]);
  for (const at of ['git@github.com:Sam/Bakery.git', 'https://github.com/Sam/Bakery', 'https://sam:hunter2@github.com/Sam/Bakery.git/', 'ssh://git@github.com/Sam/Bakery.git', 'ssh://git@ssh.github.com:443/Sam/Bakery', 'git@github.com-work:Sam/Bakery.git']) assert.equal(repoAt(at), 'Sam/Bakery', at);
  for (const at of ['https://github.com.example.com/Sam/Bakery', 'https://gitlab.com/Sam/Bakery', 'git@example.com:Sam/Bakery', '/home/sam/bakery', '../bakery', 'Sam/Bakery', '']) assert.equal(repoAt(at), null, at);
  assert.deepEqual(['Sam/Bakery', 'https://github.com/Sam/Bakery', '../bakery', 'bakery', 7, null].map(repoName), ['Sam/Bakery', 'Sam/Bakery', null, null, null, null]);
});

test('the talk: who said it, what it did, and buttons that only work where they were shown', () => {
  const said: Row = { id: 'c_1', at: ago(1), from: 'studio', text: 'I can pause it.', did: [{ action: 'x', message: 'Noted' }], work: [{ id: 't_1', title: 'Bake' }], open: { page: 'project', project: 'bakery', task: 't_1' },
    confirm: [{ action: 'project.pause', params: { id: 'bakery' }, label: 'Pause Bakery', n: 0 }, { action: 'say', params: { text: 'how is the bakery' }, label: 'Yes, the bakery', n: 1 }, { action: 'open', params: { question: 'a_1' }, label: 'Read question 7', n: 2 }] };
  assert.deepEqual(lineOf(said), { id: 'c_1', from: 'studio', at: ago(1), text: 'I can pause it.', did: ['Noted'], work: [{ id: 't_1', title: 'Bake' }], open: { business: 'bakery', work: 't_1', page: 'project' },
    buttons: [{ n: 0, label: 'Pause Bakery' }, { n: 1, label: 'Yes, the bakery', say: 'how is the bakery' }, { n: 2, label: 'Read question 7', open: { ask: 'a_1' } }] });
  // A press is a yes to the words that stand here. An offer that is not all here as it was said has no button, and says so. A way to look at something stays.
  const offer = (label: string, more: Row = {}) => lineOf({ ...said, text: 'Shall I?', confirm: [{ action: 'x', label, n: 0 }, { action: 'open', params: { question: 'a_1' }, label: 'Read C-7K2MW', n: 1 }], ...more })!, left = [{ n: 1, label: 'Read a customer', open: { ask: 'a_1' } }];
  assert.deepEqual([offer('Refund them').buttons.length, offer('Refund them').there], [2, undefined]);
  for (const one of [offer('Refund C-7K2MW $400'), offer('Write to jane@example.com'), offer(''), offer('Send it to '.repeat(90)), offer('Refund them', { text: 'Refund C-7K2MW $400. Shall I?' }), offer('Refund them', { text: undefined, reply: 'It goes to jane@example.com.' })]) assert.deepEqual([one.buttons, one.there], [left, true]);
  // Something beside its words that is not known here is something to see. (A number or a mark is not.)
  for (const [more, there] of [[{ letters: ['Dear Jane, the shop closes'] }, true], [{ warning: 'This cannot be undone' }, true], [{ position: 2, risk: 'low', hint: 'Refund them', last: null }, undefined]] as const) assert.equal(lineOf({ ...said, text: 'Shall I?', confirm: [{ action: 'x', label: 'Refund them', n: 0, ...more }] })!.there, there, JSON.stringify(more));
  // What it did is read before a button as well. And what a later Operations says beside all of that is not shown here: its button is, and a yes is no press on it.
  for (const [message, there] of [['Wrote it down', undefined], ['Added jane@example.com to it', true], ['Counted them all. '.repeat(40), true]] as const) { const l = offer('Refund them', { did: [{ action: 'x', message: 'Noted' }, { action: 'x', message }] }); assert.deepEqual([l.buttons.length, l.there], [there ? 1 : 2, there], message); }
  for (const [more, there] of [[{ warning: 'This cannot be undone' }, true], [{ costs: { each: ['ten dollars a day'] } }, true], [{ ms: 812, how: 'rules', note: '', about: 'Shall I?', last: null }, undefined]] as const) { const l = offer('Refund them', more); assert.deepEqual([l.buttons.length, l.there], [2, there], JSON.stringify(more)); }
  assert.equal(lineOf({ id: 'c_5', text: 'It is quiet.', warning: 'This cannot be undone' })!.there, undefined, 'nothing is offered');
  // An answer to pick is said in your name: with those words, or not at all. And whoever picks it has read all of what it answers.
  const pick = (label: string, text: unknown, asks = 'Who do you mean?') => lineOf({ id: 'c_4', text: asks, confirm: [{ action: 'say', label, params: { text }, n: 0 }] })!;
  assert.deepEqual([pick('Yes', 'yes', 'Refund C-7K2MW $400?').buttons, pick('Yes', 'yes', 'Refund C-7K2MW $400?').there], [[], true]);
  assert.deepEqual([pick('The baker', 'write to the baker').buttons, pick('The baker', 'write to jane@example.com').buttons, pick('The baker', 'write to jane@example.com').there, pick('jane@example.com', 'the baker').buttons, pick('The baker', 7).there], [[{ n: 0, label: 'The baker', say: 'write to the baker' }], [], true, [], true]);
  // Whoever is not Operations is you, whatever it calls you.
  assert.deepEqual([lineOf({ id: 'c_2', from: 'owner', text: 'hi' })!.from, lineOf({ id: 'c_3', reply: 'Hello' })!.text], ['you', 'Hello']);
  // The same place is always the same words: a button is held to them.
  assert.deepEqual(viewOf({ business: 'bakery', work: 't_1', ask: 'a_1' }), { project: 'bakery', view: { page: 'project', project: 'bakery', task: 't_1', question: 'a_1' } });
  assert.deepEqual([viewOf({ page: 'floors' }), viewOf(null), viewOf({ business: '../x', page: '<b>' })], [{ project: null, view: { page: 'floors' } }, { project: null, view: { page: 'home' } }, { project: null, view: { page: 'home' } }]);
});
