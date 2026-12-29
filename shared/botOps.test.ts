// The bot beside Operations: what it passes on, what stays with the sessions of this computer, and what a button does.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { BotLine, BotNews, BotReply, OpsRow } from './bot.ts';
import { makeBot, PATIENCE, Unanswered, type Ops, type OpsLook, type Think, type World } from './botMind.ts';
import { forOps, uncalled, wishOf, type Thread } from './botRules.ts';
import type { StudioLine } from './studio.ts';

const NOW = Date.parse('2026-12-24T12:00:00Z');
const t = (key: string, title: string, project: string, app: string, standing: Thread['standing'] = 'work'): Thread => ({ key, title, project, app, inside: '', standing, dir: null, step: '', model: null, at: NOW - 60_000 });
const THREADS = [t('login', 'Fix the login page', 'Harbor App', 'Claude Code'), t('mail', 'Mail check', 'Leaf', 'Codex'), t('old', 'Release notes', 'Field Notes', 'Codex', 'done')];
const line = (text: string, more: Partial<StudioLine> = {}): StudioLine => ({ id: `c_${text.length}`, from: 'studio', at: null, text, did: [], buttons: [], work: [], open: null, ...more });

function setup(o: { answer?: (text: string) => Promise<StudioLine> | StudioLine; rows?: OpsRow[]; names?: string[]; threads?: Thread[]; think?: Think; press?: Ops['press']; /** What was said before it was started again. */ kept?: BotLine[]; /** The numbers of what was said there, whoever sees it. */ there?: string[] } = {}) {
  const log: string[] = [], kept: { lines: BotLine[] } = { lines: o.kept ?? [] }, there = o.there ?? [];
  let visible = true, passed = 0;
  const world: World = {
    visible: () => visible, name: () => 'Operations', threads: async () => o.threads ?? THREADS, words: async () => [{ from: 'agent', text: 'All tests pass.', at: null }],
    send: async (x, text) => { log.push(`send ${x.key}: ${text}`); return { ok: true, say: 'Sent.' }; }, stop: async (x) => { log.push(`stop ${x.key}`); return { ok: true, say: 'Stopped it.' }; },
    projects: async () => [{ name: 'Harbor App', dir: '/w/harbor' }, { name: 'Leaf', dir: '/w/leaf' }], starters: async () => ['Codex'],
    start: async (app, p, text) => { log.push(`start ${app} ${p.name}: ${text}`); return { ok: true, say: 'Started.' }; },
  };
  const ops: Ops = {
    place: { business: 'leaf' }, say: async (text, how) => { log.push(`ops ${how.once}: ${text}`); const its = await (o.answer ?? (() => line('Leaf has one thing running.')))(text); there.push(its.id); return its; },
    press: o.press ?? (async (id, n, place) => { log.push(`press ${id} ${n} ${JSON.stringify(place)}`); return { ok: true, say: 'Sent to 40 firms.', left: [] }; }),
    moved: async () => { log.push('moved'); return there.at(-1) ?? ''; }, list: (what) => (what === 'all' || what === 'ask' ? o.rows ?? [] : []), names: () => o.names ?? [],
  };
  const bot = makeBot(world, o.think ?? null, { load: () => ({ lines: kept.lines }), save: (lines) => { kept.lines = lines; } }, () => NOW + passed, undefined, { ...PATIENCE, moment: 0 });
  // (As the page does it: with my last line on the screen as it was begun, unless a test says otherwise.)
  const say = async (text: string, more: { id?: string; of?: string; after?: string; beyond?: boolean; with?: OpsLook | null } = {}) => { const news: BotNews[] = []; await bot.say(text, (n) => news.push(n), more.id, more.of, 'after' in more ? more.after : bot.state().lines.filter((l) => l.from === 'bot').at(-1)?.id ?? '', more.with === null ? undefined : more.with ?? ops, more.beyond); return { news, steps: news.flatMap((n) => ('step' in n ? [n.step] : [])), line: (news.map((n) => ('reply' in n ? n.reply : null)).find(Boolean) as BotReply | undefined)?.line as BotLine, error: news.map((n) => ('error' in n ? n.error : '')).join('') }; };
  return { bot, say, log, kept, ops, there, wait: (ms: number) => { passed += ms; }, hide: () => { visible = false; bot.hide(); } };
}

const NOTHING = 'Nothing is open here that a yes would answer. Say in full what you want.', PRESS_IT = 'Press the button if you mean this.', SINCE = 'More was said in Operations since then. Say in full what you want.', EARLIER = 'Operations is still at work on an earlier message and could take a yes for that one. Say in full what you want.', AWAY = 'Operations is not answering right now. Say it again in a moment.';
const soon = () => new Promise((ok) => { setTimeout(ok, 5); });

test('which sentences are for Operations, and which are for a session', () => {
  const around = { threads: THREADS, projects: ['Harbor App', 'Leaf'], starters: ['Codex'], about: [] }, goes = (said: string) => forOps(wishOf(said, around), said, THREADS);
  for (const said of ['pause leaf', 'please resume harbor app', 'pause everything', 'what does leaf need', 'how is leaf doing', 'start the marketing review for harbor app', 'approve question 9', 'Tell me more about question 9', 'show me question number 4', 'why did the report fail', 'who replied to the campaign', 'what did leaf do today'])
    assert.equal(goes(said), true, said);
  for (const said of ['who needs me', 'what is running', 'what failed', 'what finished today', 'tell the login agent to add a test', 'open the mail check', 'what did the login one say', 'stop the login one', 'stop everything', 'start codex in leaf: fix the tests', 'help', 'hi', 'thanks'])
    assert.equal(goes(said), false, said);
});

test('called by name it is the same as without', async () => {
  for (const name of ['Operator, ', 'hey operator, ', 'Operations: ', 'Ok Operations, ', 'The operator! ']) assert.equal(uncalled(`${name}who needs me?`), 'who needs me?', name);
  for (const said of ['Operator precedence is wrong', 'operator.ts is broken', 'the operator', 'Operator?', 'Operators, please', 'Operations is slow', 'who needs me, operator?']) assert.equal(uncalled(said), said);
  // It is looked at without the name, and passed on with it, word for word.
  const s = setup(); assert.match((await s.say('Operator, who needs me?', { id: 'message-0001' })).line.text, /need/); assert.deepEqual(s.log, []);
  await s.say('Operator, pause Harbor App', { id: 'message-0002' }); assert.deepEqual(s.log, ['moved', 'ops message-0002: Operator, pause Harbor App']);
});

test('whoever is told something by their own name is a session here, whatever it is about', () => {
  const around = { threads: THREADS, projects: ['Harbor App', 'Leaf'], starters: ['Codex'], about: [] }, goes = (said: string) => forOps(wishOf(said, around), said, THREADS);
  // (Operations numbers its questions as well, and it pauses a business.)
  for (const said of ['Tell Login the answer to question 2 is yes', 'tell the login agent question 4 is done', 'please ask the mail check about question 3', 'Pause the Login agent', 'pause the mail check', 'please pause login']) assert.equal(goes(said), false, said);
  for (const said of ['Tell the login agent the answer to question 2 is yes', 'tell the mail check question 3 is done']) assert.equal(forOps(wishOf(said, around), said, THREADS, ['Login Helper', 'Mail', 'Leaf']), false, `${said}, beside a business with that word`);
  for (const said of ['tell leaf question 2 is yes', 'pause leaf', 'pause the agent in leaf', 'tell me more about question 9', 'ask why question 9 waits', 'approve question 2', 'pause everything']) assert.equal(goes(said), true, said);
  // A question by its number is one there, also when a session is called "Question of the day".
  const quiz = [...THREADS, t('quiz', 'Question of the day: why and how', 'Field Notes', 'Codex')];
  for (const said of ['answer question 9 with yes', 'Please answer the question 9: yes', 'reply to question #9 with no', 'skip question 9', 'stop question 9', 'tell question 9 yes', 'message question 9: yes', 'ask why the campaign failed', 'ask how leaf is doing']) assert.equal(forOps(wishOf(said, { ...around, threads: quiz }), said, quiz), true, said);
});

test('a business that a session is called after is paused, and not that session', async () => {
  // The folder of the business is called something else than the business.
  const threads = [t('menu', 'Corner Bakery menu page', 'bakery', 'Claude Code'), t('till', 'Fix the till', 'bakery', 'Codex')], names = ['Corner Bakery', 'bakery', 'Leaf'];
  const s = setup({ threads, names });
  for (const [i, said] of ['pause Corner Bakery', 'Pause the corner bakery please', 'resume corner bakery', 'what does Corner Bakery need'].entries()) await s.say(said, { id: `message-000${i}` });
  assert.deepEqual(s.log.filter((x) => x !== 'moved'), ['ops message-0000: pause Corner Bakery', 'ops message-0001: Pause the corner bakery please', 'ops message-0002: resume corner bakery', 'ops message-0003: what does Corner Bakery need']);
  // By a word of its own a session is still that session, also when some business that nobody spoke of has that word in its name.
  s.log.length = 0; await s.say('pause the menu one'); await s.say('stop the till one'); assert.deepEqual(s.log, ['stop menu', 'stop till']);
  const more = setup({ threads, names: [...names, 'Menu Maker', 'Till and Tray'] }); await more.say('pause the menu one'); await more.say('stop the till one'); assert.deepEqual(more.log, ['stop menu', 'stop till']);
  await more.say('pause Menu Maker', { id: 'message-0009' }); assert.deepEqual(more.log.slice(2), ['moved', 'ops message-0009: pause Menu Maker']);
});

test('a yes presses the one button that stands here, by its number, and is not passed on as a word', async () => {
  const send = { n: 0, label: 'Send it' }, offers = (buttons: StudioLine['buttons'], more: Parameters<typeof setup>[0] = {}) => setup({ answer: (text) => (text === 'look into leaf' ? line('Shall I?', { id: 'c_offer', buttons }) : line('I see.')), ...more });
  for (const yes of ['yes', 'Yup!', 'ok, go for it', 'confirm', 'Approve it please.', 'uh, do that', 'Operator, yes please']) {
    const s = offers([send]), asked = (await s.say('look into leaf')).line; s.log.length = 0; const { line: l } = await s.say(yes);
    assert.deepEqual([s.log, l.did, l.by], [['press c_offer 0 {"business":"leaf"}'], [{ ok: true, say: 'Sent to 40 firms.' }], 'Operations'], yes);
    // It is over with that, for the button as well.
    assert.equal(await s.bot.press(asked.id, 0, s.ops), null); s.log.length = 0; assert.deepEqual([(await s.say(yes, { id: 'message-0009' })).line.text, s.log], [NOTHING, []]);
  }
  // Anything more or less than that presses nothing, and what was offered is over with it, there as well.
  for (const said of ['ok, thanks', 'no', 'yes, but tomorrow', '\u4e0d\u8981 confirm', 'n\u00e3o, yes']) { const s = offers([send]); await s.say('look into leaf'); s.log.length = 0; await s.say(said, { id: 'message-0002' }); assert.deepEqual(s.log, said === 'ok, thanks' ? [] : ['moved', `ops message-0002: ${said}`], said); assert.equal(s.bot.state().lines.some((l) => l.ops?.buttons), false); }
  // An answer to pick is said with its own words, and a screen to look at is opened by the page.
  const pick = offers([{ n: 0, label: 'Yes, Leaf', say: 'pause leaf' }]); await pick.say('look into leaf'); pick.log.length = 0; await pick.say('yes', { id: 'message-0003' }); assert.deepEqual(pick.log, ['moved', 'ops message-0003: pause leaf']);
  const look = offers([{ n: 0, label: 'Open the replies', open: { page: 'replies' } }]); await look.say('look into leaf'); look.log.length = 0; assert.deepEqual([(await look.say('yes')).line.ops, look.log], [{ open: { page: 'replies' } }, []]);
});

test('what only sounds like a yes, or was not written to the button that stands here, asks for the press, and the buttons stay', async () => {
  const send = { n: 0, label: 'Send it' }, test1 = { n: 1, label: 'Send a test' }, offers = async (buttons: StudioLine['buttons'], more: Partial<StudioLine> = {}) => { const s = setup({ answer: (text) => (text === 'look into leaf' ? line('Shall I?', { id: 'c_offer', buttons, ...more }) : line('I see.')) }); const offer = (await s.say('look into leaf')).line; s.log.length = 0; return { ...s, offer }; };
  const asks = async (why: string, s: Awaited<ReturnType<typeof offers>>, said: string, how: { after?: string; beyond?: boolean } = {}, words = PRESS_IT) => { const { line: l } = await s.say(said, how); assert.deepEqual([l.text, l.by, l.ops?.line, l.ops?.buttons, s.log], [words, 'Operations', 'c_offer', s.offer.ops?.buttons, []], why); return l; };
  for (const said of ['sure', 'send it', 'yes?', 'okay please', 'Operator, sure!']) await asks(said, await offers([send]), said);
  // Something was said after it, or it came while the yes was being written, or nobody says what was on the screen. The next one is to the button that stands right above it now.
  for (const [why, how] of [['the city said something', { beyond: true }], ['begun before it was there', { after: 'the-line-before' }], ['begun in an empty talk', { after: '' }], ['nobody says', { after: undefined }]] as const) {
    const s = await offers([send]), again = await asks(why, s, 'Operator, yes please', how); await s.say('yes', { after: again.id }); assert.deepEqual(s.log, ['press c_offer 0 {"business":"leaf"}'], why);
  }
  const two = await offers([send, test1]), which = await asks('more than one', two, 'yes', {}, 'There is more than one. Press the one you mean.'); await two.bot.press(which.id, 1, two.ops); assert.deepEqual(two.log, ['press c_offer 1 {"business":"leaf"}']);
  // Operations shows more of it than there is here. However often it is said.
  const part = await offers([send], { there: true }); assert.deepEqual([part.offer.ops?.there, part.offer.did], [true, [{ ok: false, say: 'A part of this is shown in Operations only. Look there.' }]]);
  const still = await asks('not all of it is here', part, 'yes'); await asks('nor the second time', part, 'yes', { after: still.id });
});

test('an answer that Operations offers to pick is that one, pressed or typed as it stands there, whatever else it could mean', async () => {
  const picks = [{ n: 0, label: 'Yes', say: 'Yes' }, { n: 1, label: 'No', say: 'No' }, { n: 2, label: 'Only the login one', say: 'stop the login one' }];
  const s = setup({ answer: (text) => (text === 'look into leaf' ? line('Both of them?', { id: 'c_pick', buttons: picks }) : line('I see.')) });
  for (const [i, say, how] of [[0, 'Yes', 'of'], [1, 'No', 'of'], [2, 'stop the login one', 'of'], [3, 'yes!', ''], [4, 'no', ''], [5, 'Stop the login one', '']] as const) {
    const { line: l } = await s.say('look into leaf'); s.log.length = 0; await s.say(say, { id: `message-000${i}`, ...(how ? { of: l.id } : {}) });
    assert.deepEqual(s.log, ['moved', `ops message-000${i}: ${how ? say : picks[i - 3].say}`], say);
  }
  // One that says more than yes goes there as it is, and presses none of them. Not written to them, it brings them back.
  const more = await s.say('look into leaf'); s.log.length = 0; await s.say('yes, but only the login one', { id: 'message-0012' }); assert.deepEqual(s.log, ['moved', 'ops message-0012: yes, but only the login one']);
  await s.say('look into leaf'); s.log.length = 0; const back = (await s.say('yes, but only the login one', { after: more.line.id })).line; assert.deepEqual([back.text, back.ops?.buttons, s.log], ['There is more than one. Press the one you mean.', picks, []]);
  // Not all of it is shown here: typed, it is no pick. Pressed, it is the one that was pressed.
  for (const typed of [true, false]) { const part = setup({ answer: (text) => (text === 'look into leaf' ? line('Both of them?', { id: 'c_pick', buttons: [picks[0]], there: true }) : line('I see.')) }), { line: l } = await part.say('look into leaf'); part.log.length = 0; const got = (await part.say('Yes', { id: 'message-0007', ...(typed ? {} : { of: l.id }) })).line; assert.deepEqual([part.log, got.text], typed ? [[], 'Press the button if you mean this.'] : [['moved', 'ops message-0007: Yes'], 'I see.']); }
  // While Operations cannot be told, it is still here to press, and goes there once it can.
  const { line: asks } = await s.say('look into leaf'), { moved } = s.ops; s.log.length = 0; s.ops.moved = async () => null;
  const { line: gone } = await s.say('Yes', { of: asks.id }); assert.deepEqual([gone.text, gone.by, gone.ops?.line, gone.ops?.buttons, s.log], [AWAY, 'Operations', 'c_pick', picks, []]);
  s.ops.moved = moved; await s.say('Yes', { of: gone.id, id: 'message-0011' }); assert.deepEqual(s.log, ['moved', 'ops message-0011: Yes']);
  // Pressed under an older line, it is none any more, whatever stands under the last one. And a yes that was not written to these asks which one.
  const { line: first } = await s.say('look into leaf'); await s.say('look into leaf'); s.log.length = 0; assert.deepEqual([(await s.say('Yes', { of: first.id })).line.text, s.log], ['That question is too old. Ask me again.', []]);
  const { line: old } = await s.say('look into leaf'); await s.say('what is running?'); s.log.length = 0; assert.equal((await s.say('Yes', { of: old.id })).line.text, 'That question is too old. Ask me again.');
  await s.say('look into leaf'); s.log.length = 0; assert.equal((await s.say('yes', { beyond: true })).line.text, 'There is more than one. Press the one you mean.'); assert.deepEqual(s.log, []);
});

test('a yes to what Operations asked in words goes there, when that was the last thing on the screen', async () => {
  const s = setup({ answer: (text) => line(text === 'how is leaf doing' ? 'It is quiet. Shall I look for work?' : 'I see.') }), ask = async () => { await s.say('how is leaf doing'); s.log.length = 0; };
  await ask(); await s.say('yes please', { id: 'message-0002' }); assert.deepEqual(s.log, ['moved', 'ops message-0002: yes please']);
  for (const how of [{ beyond: true }, { after: 'the-line-before' }, { after: '' }, { after: undefined }]) for (const said of ['yes', 'sure', 'yesyes', 'Operator, go ahead', 'sounds good', "that's right", 'Continue.', 'go', 'ok, go now', '👍', 'absolutely', 'of course, please', 'approved', "let's do it", 'Right.', 'perfect, do it', 'Alright', 'do it then', 'that works', 'works for me', 'Good idea!', 'I agree', 'yesss', 's\u00ed', '\ud83d\udc4d\ud83c\udffd', '\ud83d\ude4c', 'yes, for the shop', 'sure, but only for the shop', 'go ahead, but only for the shop', 'yes, for the shop, ok?', 'do it for the shop', 'ok, but only for the shop', 'perfect, do it for the shop', 'please go ahead, but only for the shop', 'ok - yes, for the shop', '\ud83d\udc4d but only the shop', 'fine, except the shop']) { await ask(); assert.deepEqual([(await s.say(said, how)).line.text, s.log], [NOTHING, []], `${said} ${JSON.stringify(how)}`); }
  // Anything that says by itself what it wants goes there all the same.
  for (const [i, said] of ['go through the replies', 'right now it is broken', 'continue with the shop', 'approve question 4', 'fine tune the ads', 'good ones only', 'that works?', 'ok, look into the shop', 'yes or no: is it paused?', 'Yes/no: is it paused?', 'go to the shop', '\ud83d\udc4e'].entries()) { await ask(); await s.say(said, { id: `message-001${i}`, beyond: true }); assert.deepEqual(s.log.at(-1), `ops message-001${i}: ${said}`); }
  await ask(); await s.say('yes, for the shop', { id: 'message-0003' }); assert.deepEqual(s.log, ['moved', 'ops message-0003: yes, for the shop']);
  // The next question came while it was being written.
  const { line: first } = await s.say('how is leaf doing'); await ask(); assert.deepEqual([(await s.say('yes, for the shop', { after: first.id })).line.text, s.log], [NOTHING, []]);
});

test('a yes is never one to an offer that does not stand here any more', async () => {
  // Pressed, and stopped before it was out: the button is gone here, and there it is still open.
  const send = { n: 0, label: 'Send it' }, held: Ops['press'] = (_id, _n, _place, signal) => new Promise((ok) => { signal.addEventListener('abort', () => ok({ ok: false, say: 'That was left.', left: [] })); });
  for (const between of [[], ['what is running?']]) {
    const s = setup({ answer: () => line('This goes to 400 people. Shall I?', { buttons: [send] }), press: held }), asked = (await s.say('send the campaign')).line;
    const going = s.bot.press(asked.id, 0, s.ops); await new Promise((ok) => setTimeout(ok, 5)); s.bot.cancel(); await going; s.log.length = 0;
    for (const said of between) await s.say(said);
    // It is ended there before that comes. And said to something else, it does not go there at all.
    const { line: l } = await s.say('ok, go for it', { id: 'message-0002' }); if (between.length) assert.deepEqual([s.log, l.text], [[], NOTHING]); else assert.deepEqual(s.log, ['moved', 'ops message-0002: ok, go for it']);
  }
  // With a question of the bot itself above it, it is asked to be plain. (The page takes a plain yes for one to that.)
  for (const said of ['sure, go on', 'yes, but only today']) { const own = setup(); assert.ok((await own.say('have login push')).line.ask); assert.equal((await own.say(said)).line.text, 'I wait for a press on the button above.'); assert.deepEqual(own.log, []); }
  // As long as that cannot be done, no yes goes there. Anything else does: it is no answer to what was offered.
  const s = setup(); await s.say('how is leaf doing'); s.log.length = 0; s.ops.moved = async () => { throw new Error('No'); };
  assert.equal((await s.say('go for it')).line.text, 'Operations is not answering right now. Say it again in a moment.'); assert.deepEqual(s.log, []);
  // Said again in a moment, it goes there.
  const { moved } = s.ops; s.ops.moved = async () => { s.log.push('moved'); return s.there.at(-1)!; }; await s.say('go for it', { id: 'message-0003' }); assert.deepEqual(s.log, ['moved', 'ops message-0003: go for it']); s.ops.moved = moved; await s.say('how is leaf doing'); s.log.length = 0;
  await s.say('how is leaf doing', { id: 'message-0004' }); assert.deepEqual(s.log, ['ops message-0004: how is leaf doing']);
});

test('nor to one in an answer that nobody waited for and that can still come', async () => {
  let late: (() => void) | undefined;
  const s = setup({ answer: (text) => (text === 'look into leaf' ? new Promise((ok) => { late = () => ok(line('Shall I pause Leaf?', { buttons: [{ n: 0, label: 'Pause it' }] })); }) : line('It is fine.')) });
  const first = s.say('look into leaf', { id: 'message-0001' }); await soon(); s.bot.cancel('message-0001');
  assert.deepEqual((await first).line.did, [{ ok: false, unsure: true, say: 'I stopped waiting. Operations has your message and may still act on it.' }]);
  // What is not offered yet cannot be ended there, in none of the words for a yes. Another answer that came meanwhile changes nothing about that.
  for (const yes of ['yes', 'Yup!', 'ok, go for it', 'sure', 'send it']) assert.equal((await s.say(yes)).line.text, NOTHING, yes);
  assert.equal((await s.say('how is Field Notes doing')).line.text, 'It is fine.'); assert.equal((await s.say('ok, go for it')).line.text, EARLIER); await s.say('how is Field Notes doing');
  // Now it has come, and is the last thing there. Once something newer is, a yes is one to that.
  late!(); await soon(); assert.equal((await s.say('ok, go for it')).line.text, SINCE); await s.say('how is Field Notes doing'); s.log.length = 0; await s.say('yes', { id: 'message-0005' }); assert.deepEqual(s.log, ['moved', 'ops message-0005: yes']);
  // One that never comes is over after a while.
  const slow = setup({ answer: (text) => (text === 'look into leaf' ? new Promise(() => { /* It thinks. */ }) : line('Yes to what?')) }), going = slow.say('look into leaf', { id: 'message-0001' }); await soon(); slow.bot.clear(); void going;
  assert.equal((await slow.say('yes')).line.text, NOTHING); slow.bot.clear(); assert.equal((await slow.say('yes')).line.text, NOTHING, 'nor after it was cleared once more');
  await slow.say('how is Field Notes doing'); assert.equal((await slow.say('yes')).line.text, EARLIER, 'nor after something else was answered'); await slow.say('how is Field Notes doing');
  slow.wait(PATIENCE.coming); assert.equal((await slow.say('yes')).line.text, 'Yes to what?');
  // OpenWorld was closed while it was at that.
  const you: BotLine = { id: 'message-0009', from: 'you', at: new Date(NOW).toISOString(), text: 'look into leaf' }, unsure: BotLine = { id: 'b', from: 'bot', at: new Date(NOW).toISOString(), text: '', did: [{ ok: false, unsure: true, say: 'I stopped waiting.' }] };
  for (const kept of [[you], [you, unsure]]) {
    const now = setup({ kept }); assert.equal((await now.say('yes')).line.text, NOTHING); assert.deepEqual(now.log, []);
    await now.say('how is leaf doing'); now.log.length = 0; assert.equal((await now.say('yes')).line.text, EARLIER); assert.deepEqual(now.log, ['moved']);
    now.wait(PATIENCE.coming); await now.say('how is leaf doing'); await now.say('yes', { id: 'message-0010' }); assert.equal(now.log.at(-1), 'ops message-0010: yes');
  }
});

test('a message that came to nothing leaves nothing behind that a yes could be taken for, and one that may have got there does', async () => {
  for (const [why, error, goes] of [['refused', new Error('Operations is not answering right now.'), true], ['no answer', new Unanswered('Operations has not answered yet.'), false]] as const) {
    let fails = true; const s = setup({ answer: () => { if (fails) throw error; return line('Shall I look?'); } });
    assert.equal((await s.say('look into leaf')).line.text, error.message); fails = false; await s.say('how is leaf doing'); s.log.length = 0;
    const { line: l } = await s.say('yes', { id: 'message-0002' }); assert.deepEqual([s.log, l.text], goes ? [['moved', 'ops message-0002: yes'], 'Shall I look?'] : [['moved'], EARLIER], why);
  }
  // It came just while the older offers were being ended: that can have been too late for it.
  let answer: (l: StudioLine) => void = () => { /* Set below. */ };
  const s = setup({ answer: (text) => (text === 'look into leaf' ? new Promise((ok) => { answer = ok; }) : line('It is quiet. Shall I look?')) }), first = s.say('look into leaf', { id: 'message-0001' }); await new Promise((ok) => setTimeout(ok, 5)); s.bot.cancel('message-0001'); await first; await s.say('how is leaf doing');
  s.ops.moved = async () => { s.log.push('moved'); const latest = s.there.at(-1)!; answer(line('Shall I pause Leaf?', { buttons: [{ n: 0, label: 'Pause it' }] })); await soon(); return latest; };
  s.log.length = 0; assert.equal((await s.say('yes')).line.text, EARLIER); assert.deepEqual(s.log, ['moved']);
});

test('nor to a line that is not the last one there any more, whoever said the next one and wherever it was seen', async () => {
  const picks = [{ n: 0, label: 'Yes', say: 'Yes' }, { n: 1, label: 'No', say: 'No' }, { n: 2, label: 'Only the shop', say: 'only the shop' }];
  const begin = async (buttons: StudioLine['buttons'] = []) => { let late: (() => void) | undefined; const s = setup({ answer: (text) => (text === 'count them' ? new Promise((ok) => { late = () => ok(line('Shall I?', { id: 'c_late' })); }) : line('Both of them?', { id: 'c_both', buttons })) }), going = s.say('count them', { id: 'message-0001' }); await soon(); s.bot.cancel('message-0001'); await going; const { line: asked } = await s.say('look into leaf'); s.log.length = 0; return { ...s, asked, late: async () => { late!(); await soon(); } }; };
  // A message was stopped, and its answer came after the question here: nobody saw what it asks. Pressed or typed, a yes stays here, and the question has to be answered in full.
  for (const pressed of [true, false]) {
    const s = await begin(pressed ? picks : []), yes = async () => (await s.say('Yes', pressed ? { of: s.asked.id } : {})).line;
    await s.late(); const no = await yes(); assert.deepEqual([no.text, no.by, no.ops, s.log], [SINCE, undefined, undefined, ['moved']], String(pressed));
    s.log.length = 0; assert.deepEqual([(await s.say('yes')).line.text, s.log], [NOTHING, []], 'nor said once more'); await s.say('both of them', { id: 'message-0003' }); assert.deepEqual(s.log, ['moved', 'ops message-0003: both of them']);
  }
  // Before it came: that is said, and the button does not stay for another try that would be taken for the other one.
  const still = await begin(picks), { line: held } = await still.say('Yes', { of: still.asked.id }); assert.deepEqual([held.text, held.by, held.ops, still.log], [EARLIER, undefined, undefined, ['moved']]);
  // Every answer that was offered to pick is one to that line, also when it is no yes. It can go there while the other one is still to come, and not once that is there.
  for (const pick of [1, 2]) { const s = await begin(picks); await s.say(picks[pick].say, { of: s.asked.id, id: 'message-0004' }); assert.deepEqual(s.log, ['moved', `ops message-0004: ${picks[pick].say}`]); }
  for (const pick of [0, 1, 2]) { const s = await begin(picks); await s.late(); assert.deepEqual([(await s.say(picks[pick].say, { of: s.asked.id })).line.text, s.log], [SINCE, ['moved']], picks[pick].say); }
  for (const how of [{}, { beyond: true }]) { const s = await begin(picks); await s.late(); assert.deepEqual([(await s.say('Only the shop!', how)).line.text, s.log], [SINCE, ['moved']], 'typed in its own way'); }
  // A yes with more words after it says to what as little as a yes does. Whatever does not begin with one goes there at any time.
  for (const [said, goes] of [['yes, for the shop', false], ['Ok, yeah, the first two', false], ['yes but only on Monday', false], ['ok, now pause the shop', true], ['yesterday was better', true], ['yes or no: is it paused?', true], ['no', true]] as const) {
    const s = await begin(); if (!goes) { assert.deepEqual([(await s.say(said)).line.text, s.log], [EARLIER, ['moved']], said); await s.say('look into leaf'); s.log.length = 0; }
    await s.late(); const { line: l } = await s.say(said, { id: 'message-0005' }); assert.deepEqual([s.log, l.text === SINCE], goes ? [['moved', `ops message-0005: ${said}`], false] : [['moved'], true], said);
  }
  // Something else was said here in between, or nothing of it was ever here.
  const own = setup({ there: ['c_from_before'] }); assert.equal((await own.say('yes, for the shop')).line.text, NOTHING); await own.say('look into leaf'); await own.say('what is running?'); own.log.length = 0; assert.deepEqual([(await own.say('yes, for the shop')).line.text, own.log], [NOTHING, []]);
  // Somebody went on with it in Operations itself, or in another app of it.
  for (const said of ['Yes', 'perfect, do it', '\ud83d\udc4d\ud83c\udffd']) { const s = setup({ answer: () => line('Shall I?', { id: 'c_mine' }) }); await s.say('look into leaf'); s.there.push('c_typed_there'); s.log.length = 0; assert.deepEqual([(await s.say(said)).line.text, s.log], [SINCE, ['moved']], said); }
});

test('nor to what it offered before the talk was cleared, or before OpenWorld was started again', async () => {
  const offer = () => line('This goes to 40 people. Shall I?', { buttons: [{ n: 0, label: 'Send it' }] }), first = setup({ answer: offer });
  // (The words that are left of it after a start have no button any more.)
  await first.say('send the campaign', { id: 'message-0001' }); const kept = first.kept.lines; assert.equal(kept.at(-1)?.text, 'This goes to 40 people. Shall I?');
  for (const [how, s, does] of [['cleared', first, () => { first.bot.clear(); }], ['started again', setup({ answer: offer, kept, there: [...first.there] }), () => { /* It was. */ }]] as const) {
    s.log.length = 0; does();
    // (After a start the words are still there, as something that Operations said. So it hears that yes, once the offer was ended.)
    const { line: l } = await s.say('confirm', { id: 'message-0002' }); if (how === 'cleared') assert.deepEqual([s.log, l.text], [[], NOTHING]); else assert.deepEqual(s.log, ['moved', 'ops message-0002: confirm']);
  }
  // More was said there while OpenWorld was closed.
  const later = setup({ kept, there: [...first.there, 'c_while_closed'] }); assert.deepEqual([(await later.say('confirm')).line.text, later.log], [SINCE, ['moved']]);
});

test('an offer that cannot be shown as it was said has no button here, and a yes is none to it', async () => {
  const s = setup({ answer: (text) => (text === 'refund them' ? line('Refund a customer $400. Shall I?', { there: true }) : line('Yes to what?')) }), { line: l } = await s.say('refund them', { id: 'message-0001' });
  assert.deepEqual([l.text, l.did, l.ops?.buttons], ['Refund a customer $400. Shall I?', [{ ok: false, say: 'A part of this is shown in Operations only. Look there.' }], undefined]);
  s.log.length = 0; assert.equal((await s.say('yes', { id: 'message-0002' })).line.text, 'A part of this is shown in Operations only. Look there.'); assert.deepEqual(s.log, []);
  // Nor is a longer one, not even when it is word for word what a button there says for you. Pressed, it is that button.
  const part = async () => { const x = setup({ answer: () => line('For all of them?', { id: 'c_part', there: true, buttons: [{ n: 0, label: 'Yes, all', say: 'Yes, all of them' }] }) }), asked = (await x.say('refund them')).line; x.log.length = 0; return { ...x, asked }; };
  const typed = await part(); assert.deepEqual([(await typed.say('Yes, all of them')).line.text, typed.log], ['A part of this is shown in Operations only. Look there.', []]);
  const pressed = await part(); await pressed.say('Yes, all of them', { of: pressed.asked.id, id: 'message-0003' }); assert.deepEqual(pressed.log, ['moved', 'ops message-0003: Yes, all of them']);
});

test('what it does not know itself goes to Operations, word for word and under its own number, and to no AI app', async () => {
  const s = setup({ think: async () => { throw new Error('not to be asked'); }, answer: () => line('Started.', { did: ['Started the count for Leaf'], work: [{ id: 't_1', title: 'Count the signups' }], open: { work: 't_1' } }) });
  const r = await s.say('add a task for leaf: count the signups', { id: 'message-0001' });
  assert.deepEqual(s.log, ['moved', 'ops message-0001: add a task for leaf: count the signups']);
  assert.deepEqual(r.steps, ['Asking Operations']);
  assert.deepEqual([r.line.text, r.line.by, r.line.did], ['Started.', 'Operations', [{ ok: true, say: 'Started the count for Leaf' }]]);
  assert.deepEqual(r.line.ops, { line: 'c_8', place: { business: 'leaf' }, rows: [{ key: 'work t_1', title: 'Count the signups' }], open: { work: 't_1' } });
});

test('from any other window nothing goes there, and its own AI app is asked, as without Operations', async () => {
  let asked = 0;
  const s = setup({ think: async () => { asked++; return { by: 'Claude Code', answer: { say: 'I do not know.', threads: [], read: [], actions: [] } }; } });
  assert.equal((await s.say('why did the report fail', { with: null })).line.text, 'I do not know.');
  assert.deepEqual([asked, s.log], [1, []]);
});

test('any other page sees what waits there as well, and nothing that is said in it goes there', async () => {
  let asked = 0;
  const rows: OpsRow[] = [{ key: 'ask a_1', title: 'Send the campaign?', state: 'needs_you' }];
  const s = setup({ rows, answer: () => line('Shall I pause Leaf?', { buttons: [{ n: 0, label: 'Pause it' }] }), think: async () => { asked++; return { by: 'Claude Code', answer: { say: 'I do not know.', threads: [], read: [], actions: [] } }; } }), look: OpsLook = { list: s.ops.list, names: s.ops.names };
  const r = await s.say('Who needs me?', { with: look });
  assert.deepEqual([r.line.text, r.line.ops?.rows?.length], ['One needs you.', 1]);
  // What only Operations can do is said where it can be said. Anything else is for the AI app here, as without Operations.
  for (const said of ['pause leaf', 'approve question 9', 'tell me more about question 9']) assert.match((await s.say(said, { with: look })).line.text, /^From this page I can only look at Operations\. Say that in the window of OpenWorld itself/, said);
  assert.equal((await s.say('why did the report fail', { with: look })).line.text, 'I do not know.');
  assert.match((await s.say('what can you do?', { with: look })).line.text, /thread/);
  assert.deepEqual([asked, s.log], [1, []]);
  // What was offered in the other window is over with that: nobody sees it any more, so a "yes" is none to it.
  await s.say('look into leaf', { id: 'message-0009' });
  assert.equal(s.kept.lines.at(-1)?.text, 'Shall I pause Leaf?');
  s.log.length = 0; await s.say('Who needs me?', { with: look }); assert.deepEqual(s.log, []);
  assert.equal((await s.say('yes', { id: 'message-0010' })).line.text, NOTHING); assert.deepEqual(s.log, []);
  // From there no yes presses anything either.
  await s.say('look into leaf'); s.log.length = 0; assert.deepEqual([(await s.say('yes', { with: look })).line.text, s.log], ['I do not know.', []]);
});

test('how it all stands is told of both', async () => {
  const rows: OpsRow[] = [{ key: 'ask a_1', title: 'Send the campaign?', state: 'needs_you' }, { key: 'ask a_2', title: 'Pay for the map?', state: 'needs_you' }, { key: 'work t_9', title: 'Read the forecast', state: 'running' }];
  const s = setup({ rows });
  let r = await s.say('What is going on?');
  assert.equal(r.line.text, '2 need you and 3 are working.');
  assert.deepEqual([r.line.threads?.map((x) => x.key), r.line.ops?.rows?.map((x) => x.key)], [['login', 'mail'], ['ask a_1', 'ask a_2', 'work t_9']]);
  // Nobody here needs you, and something there does: it is not said that nobody does.
  const only = setup({ rows: rows.slice(0, 1) });
  r = await only.say('Who needs me?');
  assert.deepEqual([r.line.text, r.line.threads, r.line.ops?.rows?.length], ['One needs you.', [], 1]);
  assert.equal((await setup().say('Who needs me?')).line.text, 'Nobody needs you. 2 are working.');
  const busy = setup(); busy.ops.list = (what) => (what === 'work' || what === 'all' ? Array.from({ length: 5 }, (_, i): OpsRow => ({ key: `work t_${i}`, title: `Piece ${i}`, state: 'running' })) : []);
  assert.deepEqual([(await busy.say('Who needs me?')).line.text, (await busy.say('What is going on?')).line.text], ['Nobody needs you. 7 are working.', '7 are working.']);
  // Both a session and Operations need you: that is one number.
  const both = setup({ threads: [...THREADS, t('ask', 'Which color?', 'Leaf', 'Codex', 'ask')], rows: rows.slice(0, 1) }); assert.equal((await both.say('Who needs me?')).line.text, '2 need you.');
  assert.match((await setup({ rows }).say('hi')).line.text, /^Hi\. 2 need you and 3 are working\.$/);
  assert.deepEqual(s.log, [], 'none of this is asked there');
});

test('a long list has room for both', async () => {
  const many = Array.from({ length: 12 }, (_, i) => t(`k${i}`, `Piece ${i}`, 'Leaf', 'Codex')), rows = Array.from({ length: 9 }, (_, i): OpsRow => ({ key: `ask a_${i}`, title: `Question ${i}`, state: 'needs_you' }));
  const { line: l } = await setup({ threads: many, rows }).say('what is going on?');
  assert.deepEqual([l.threads?.length, l.ops?.rows?.length], [5, 3]);
  assert.match(l.text, /Here are the first 8\.$/);
  const few = (await setup({ threads: many.slice(0, 2), rows }).say('what is going on?')).line;
  assert.deepEqual([few.threads?.length, few.ops?.rows?.length], [2, 6]);
});

test('the rest of a long list comes when it is asked for, nothing of it twice, and also what was not there before', async () => {
  const many = Array.from({ length: 14 }, (_, i) => t(`k${i}`, `Piece ${i}`, 'Leaf', 'Codex')), rows = Array.from({ length: 6 }, (_, i): OpsRow => ({ key: `ask a_${i}`, title: `Question ${i}`, state: 'needs_you' }));
  const s = setup({ threads: many, rows }), keys = (l: BotReply['line']) => [...l.threads?.map((x) => x.key) ?? [], ...l.ops?.rows?.map((x) => x.key) ?? []], seen: string[] = [];
  let l = (await s.say('what is going on?')).line;
  assert.match(l.text, /Here are the first 8\.$/); assert.deepEqual(l.replies, ['Show the rest']); seen.push(...keys(l));
  l = (await s.say('Show the rest')).line;
  assert.deepEqual([l.text, l.replies], ['Here are the next 8.', ['Show the rest']]); seen.push(...keys(l));
  l = (await s.say('and the others?')).line;
  assert.deepEqual([l.text, l.replies], ['Here are the last 4.', undefined]); seen.push(...keys(l));
  assert.deepEqual([...seen].sort(), [...many.map((x) => x.key), ...rows.map((x) => x.key)].sort(), 'everybody was named, and nobody twice');
  assert.deepEqual(s.log, [], 'none of it was asked there');
  // It was all of it, so the same words mean nothing more here: they go on to Operations as they are.
  const passed = (x: typeof s) => x.log.filter((l) => l.startsWith('ops ')).length;
  await s.say('Show the rest'); assert.equal(passed(s), 1);
  // Whoever is through meanwhile is not named any more.
  for (const stay of [1, 0]) {
    const ten = many.slice(0, 10).map((x) => ({ ...x })), less = setup({ threads: ten }); l = (await less.say('who is working?')).line; assert.equal(keys(l).length, 8);
    const left = ten.filter((x) => !keys(l).includes(x.key)); for (const x of left.slice(stay)) x.standing = 'done';
    assert.deepEqual([(l = (await less.say('more')).line).text, keys(l)], stay ? ['Here is the last one.', [left[0].key]] : ['That was all of them.', []]);
  }
  // Something else was said since: then there is no rest of anything. And after a restart nothing offers it.
  const other = setup({ threads: many }); await other.say('what is going on?'); await other.say('thanks'); await other.say('Show the rest'); assert.equal(passed(other), 1);
  // Its button is for the list it stands under. So it goes on with that one, also when something else was said in another window meanwhile, and also where a session is called "REST".
  const two = setup({ threads: [...many, t('api', 'The REST API', 'Leaf', 'Codex')] }), first = (await two.say('what is going on?')).line; await two.say('thanks');
  const went = (await two.say('Show the rest', { of: first.id })).line; assert.deepEqual([went.text, went.open], ['Here are the last 7.', undefined]);
  assert.equal(new Set([...keys(first), ...keys(went)]).size, 15); assert.deepEqual(keys((await two.say('Show the rest', { of: first.id })).line), keys(went), 'the same button, the same rest');
  assert.equal((await two.say('Show the rest', { of: 'made-up-line' })).line.text, 'That list is too old. Ask me again.'); assert.equal(passed(two), 0);
  const before = setup({ threads: many }); await before.say('what is going on?'); assert.deepEqual(before.kept.lines.at(-1)?.replies, ['Show the rest']);
  const again = setup({ threads: many, kept: before.kept.lines }); assert.equal(again.bot.state().lines.at(-1)?.replies, undefined); await again.say('Show the rest'); assert.equal(passed(again), 1);
});

test('a button is pressed once, with the line and the place it was offered in, and what came of it stands under it', async () => {
  const offer = { id: 'c_send', buttons: [{ n: 0, label: 'Send it' }, { n: 1, label: 'Open the replies', open: { page: 'replies' } }] };
  const s = setup({ answer: () => line('Shall I send it?', offer) }), asked = (await s.say('send the campaign', { id: 'message-0002' })).line;
  assert.deepEqual(asked.ops?.buttons?.map((b) => b.label), ['Send it', 'Open the replies']);
  assert.equal(s.kept.lines.at(-1)?.ops?.buttons, undefined, 'no button is there after a restart: it has ended by then');
  s.log.length = 0; const done = await s.bot.press(asked.id, 0, s.ops) as BotReply;
  assert.deepEqual(s.log, ['press c_send 0 {"business":"leaf"}']);
  assert.deepEqual([done.line.did, done.line.ops?.buttons], [[{ ok: true, say: 'Sent to 40 firms.' }], undefined]);
  assert.equal(await s.bot.press(asked.id, 0, s.ops), null, 'not a second time');
  assert.equal(await s.bot.press('nothing', 0, s.ops), null);
  assert.equal(s.log.length, 1);
});

test('what was offered ends with whatever is said next, and there as well before it hears anything else', async () => {
  const s = setup({ answer: () => line('Shall I send it?', { buttons: [{ n: 0, label: 'Send it' }] }) }), asked = (await s.say('send the campaign', { id: 'message-0003' })).line;
  // Said to the sessions here. A "yes" after that must not be taken there for one to the offer.
  s.log.length = 0; await s.say('what is running?');
  assert.deepEqual(s.log, []);
  assert.equal(await s.bot.press(asked.id, 0, s.ops), null);
  assert.equal(s.bot.state().lines.some((l) => l.ops?.buttons), false);
  await s.say('send the campaign', { id: 'message-0004' });
  // Said there, it ends them by itself.
  await s.say('how is leaf doing', { id: 'message-0005' });
  assert.deepEqual(s.log, ['moved', 'ops message-0004: send the campaign', 'moved', 'ops message-0005: how is leaf doing']);
});

test('a stop, or hiding private projects, ends the wait, and it is not said that nothing was done', async () => {
  let answer: (l: StudioLine) => void = () => { /* Set below. */ };
  const s = setup({ answer: () => new Promise((ok) => { answer = ok; }) }), first = s.say('start the weekly report for leaf', { id: 'message-0006' });
  await new Promise((ok) => setTimeout(ok, 20));
  assert.equal(s.bot.cancel('message-0006'), true);
  const l = (await first).line;
  assert.deepEqual([l.text, l.did], ['', [{ ok: false, unsure: true, say: 'I stopped waiting. Operations has your message and may still act on it.' }]]);
  answer(line('Started.'));
  const second = s.say('start the weekly report for harbor app', { id: 'message-0007' });
  await new Promise((ok) => setTimeout(ok, 20));
  s.hide();
  const r = await second;
  assert.equal(r.line, undefined);
  assert.match(r.error, /hidden/);
  assert.equal(JSON.stringify(s.bot.state()), JSON.stringify({ lines: [], busy: null, hidden: true }));
  // Once they are shown again it is not said that it was left: it may have been done.
  assert.deepEqual([s.kept.lines.at(-1)?.text, s.kept.lines.at(-1)?.did], ['', [{ ok: false, unsure: true, say: 'Private projects were hidden meanwhile. Operations may have your message, and may act on it.' }]]);
});

test('a press that was stopped, or a business hidden, before it is out does not go out', async () => {
  let given: AbortSignal | undefined;
  const s = setup({ answer: () => line('Shall I?', { buttons: [{ n: 0, label: 'Do it' }] }), press: (_id, _n, _place, signal) => { given = signal; return new Promise((ok) => { signal.addEventListener('abort', () => ok({ ok: false, say: 'That was left.', left: [] })); }); } });
  const asked = (await s.say('pause leaf')).line, going = s.bot.press(asked.id, 0, s.ops); await new Promise((ok) => setTimeout(ok, 5));
  assert.equal(given?.aborted, false); assert.equal(s.bot.cancel(), true); assert.equal(given?.aborted, true);
  assert.deepEqual((await going as BotReply).line.did, [{ ok: false, say: 'That was left.' }]);
});

test('what Operations cannot do is said in its words', async () => {
  const s = setup({ answer: () => { throw new Error('Operations is not answering right now.'); }, press: async () => { throw new Error('That button has ended. Ask me again.'); } });
  assert.equal((await s.say('how is leaf doing')).line.text, 'Operations is not answering right now.');
  const other = setup({ answer: () => line('Shall I?', { buttons: [{ n: 0, label: 'Do it' }] }), press: async () => { throw new Error('That button has ended. Ask me again.'); } }), asked = (await other.say('pause leaf')).line;
  assert.deepEqual((await other.bot.press(asked.id, 0, other.ops) as BotReply).line.did, [{ ok: false, say: 'That button has ended. Ask me again.' }]);
});
