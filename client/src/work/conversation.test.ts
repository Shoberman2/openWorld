// The talk as a window has it, against the real bot (shared/botMind.ts) over a connection that can be slow, cut or gone.
import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import type { BotDid, BotLine, BotNews } from '../../../shared/bot.ts';
import { BOT_MAX } from '../../../shared/bot.ts';
import { makeBot, PATIENCE, type Ops, type Store, type Think, type World } from '../../../shared/botMind.ts';
import type { Thread } from '../../../shared/botRules.ts';
import { Conversation, isHalt, type ConversationHooks } from './conversation.ts';

const thread = (key: string, title: string, standing: Thread['standing'] = 'work'): Thread => ({ key, title, project: 'Shop', app: 'Codex', inside: '', dir: null, standing, step: '', model: null, at: 0 });
const soon = (ms = 5) => new Promise((ok) => setTimeout(ok, ms));
const gate = () => { let open = () => { /* Set below. */ }; const wait = new Promise<void>((ok) => { open = ok; }); return { wait, open }; };

/** The server of one test: its bot, and what happens to the connection. */
function server(ctx: TestContext, think: Think | null = null, titles = ['Fix the login page', 'Cart totals']) {
  const sent: string[] = [], calls: string[] = [], kept: { lines: BotLine[]; seen: string[] } = { lines: [], seen: [] }, store: Store = { load: () => structuredClone(kept), save: (lines, seen) => { kept.lines = lines; kept.seen = seen; } };
  const s = { sent, calls, hidden: false, /** So long a plain order waits for a stop. */ moment: 0, stuck: false, /** Operations, when it is there. */ ops: undefined as Ops | undefined, hold: null as Promise<void> | null, /** The connection: as it should be, refused, lost on the way there, or cut before the answer. */ line: 'ok' as 'ok' | 'gone' | 'lost' | 'cut', restart: () => { s.bot = made(); }, bot: null as unknown as ReturnType<typeof makeBot>, changed: [] as (() => void)[] };
  const world: World = { visible: () => !s.hidden, name: () => 'the operator', threads: async () => [thread('login', titles[0]), thread('cart', titles[1])], words: async () => [], projects: async () => [], starters: async () => [],
    send: async (t, text) => { sent.push(`${t.key}: ${text}`); await s.hold; return { ok: true, say: `Sent to ${t.title}.` }; }, stop: async (t) => { sent.push(`stop ${t.key}`); return { ok: true, say: `Stopped ${t.title}.` }; }, start: async () => ({ ok: true, say: '' }) };
  const made = () => makeBot(world, think, store, Date.now, () => { for (const f of s.changed) f(); }, { ...PATIENCE, get moment() { return s.moment; } });
  s.restart();
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  const real = globalThis.fetch;
  ctx.after(() => { globalThis.fetch = real; });
  globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
    const path = url.replace(/^\/api\/bot|\?.*$/g, ''), method = init.method ?? 'GET', body = init.body ? JSON.parse(String(init.body)) as { text: string; id: string; of?: string; after?: string; beyond?: boolean; yes: boolean; hold?: boolean; n: number; place?: object } : null, line = s.line;
    calls.push(`${method} ${url}`);
    if (line === 'gone' || line === 'lost' && method === 'POST') throw new TypeError('fetch failed');
    if (method === 'GET') return json(s.bot.state());
    if (method === 'DELETE') { s.bot.clear(); return s.stuck ? json({ error: 'The talk is gone here, but not from the disk.' }, 500) : json({ ok: true }); }
    if (path === '/stop') return json({ ok: s.bot.cancel(body!.id, body!.hold) });
    if (path === '/answer') {
      const reply = await s.bot.answer(body!.id, body!.yes);
      if (line === 'cut') throw new TypeError('fetch failed');
      return reply === 'busy' ? json({ error: 'One moment, I am still on your last message.' }, 409) : reply ? json(reply) : json({ error: 'That question is too old. Ask again.' }, 404);
    }
    if (path === '/press') {
      const reply = s.ops ? await s.bot.press(body!.id, body!.n, s.ops) : null;
      if (line === 'cut') throw new TypeError('fetch failed');
      return reply === 'busy' ? json({ error: 'One moment, I am still on your last message.' }, 409) : reply ? json(reply) : json({ error: 'That button has ended. Ask again.' }, 404);
    }
    if (body!.text === 'refuse this') return json({ error: 'Talk to the operator on the computer that runs OpenWorld.' }, 403);
    const text = new TextEncoder();
    return new Response(new ReadableStream({ async start(out) {
      const abort = () => { try { out.error(new Error('aborted')); } catch { /* It is over. */ } };
      init.signal?.addEventListener('abort', abort);
      let half = false;
      await s.bot.say(body!.text, (news: BotNews) => {
        try {
          // (Cut in the middle of a line, as a connection is.)
          if (line === 'cut' && 'reply' in news) { out.enqueue(text.encode(JSON.stringify(news).slice(0, 40))); half = true; out.close(); } else if (!half) out.enqueue(text.encode(`${JSON.stringify(news)}\n\n`));
        } catch { /* The page is gone. */ }
      }, body!.id, body!.of, body!.after, s.ops && ({ ...s.ops, place: body!.place ?? {} } as Ops), body!.beyond === true);
      init.signal?.removeEventListener('abort', abort);
      try { if (!half) out.close(); } catch { /* The page is gone. */ }
    } }), { status: 200 });
  }) as typeof fetch;
  return s;
}
/** Nothing comes back for a message. `arrives`: it got there all the same. `gone`: and nobody can be asked what came of it. */
function silent(arrives: boolean, gone = false) {
  const there = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (gone && init?.method !== 'POST') throw new TypeError('fetch failed');
    if (init?.method !== 'POST') return there(url, init);
    if (arrives) await there(url, { ...init, signal: undefined });
    return new Promise((_, no) => { init.signal?.addEventListener('abort', () => no(new Error('aborted'))); });
  }) as typeof fetch;
  return () => { globalThis.fetch = there; };
}
/** A window with the talk open. */
function page(more: Partial<ConversationHooks> = {}, pace: { silence?: number; look?: number; retry?: number; whole?: number; city?: number } = {}) {
  const w = { opened: [] as string[], field: '', city: [] as string[], hidden: '' as '' | 'hidden' | 'unsure', draws: 0, veils: [] as string[] };
  const talk = new Conversation({
    async city(said): Promise<BotDid | null> { if (!/^make it night/i.test(said)) return null; w.city.push(said); return { ok: true, say: 'Night.' }; },
    open: (key) => { w.opened.push(key); return true; }, hidden: () => w.hidden, changed: () => { w.draws++; }, veil: () => { w.veils.push(talk.veiled); }, ...more,
  }, { silence: 500, look: 5, retry: 5, whole: 5000, city: 2000, ...pace });
  return { talk, w, said: () => talk.lines.map((l) => [l.text, ...l.did?.map((d) => d.say) ?? []].filter(Boolean).join(' ')), /** The messages that are not known to have arrived, with the reason. */ missed: () => talk.lines.flatMap((l) => (talk.why(l.id) ? [`${l.text} | ${talk.why(l.id)}`] : [])),
    /** Written in the box, and sent from there: what is not taken stays in it. `last`: what the bot had said last when that was begun. */
    write(text: string, last?: BotLine | null) { w.field = text; return talk.say(text, undefined, { ...(last === undefined ? { last: talk.last ?? null, after: talk.after } : { last, after: last?.id ?? '' }), taken: () => { w.field = ''; } }); } };
}
const GONE = 'OpenWorld does not answer. Start it again and send this once more: nothing is done twice.', LOST = 'That did not reach OpenWorld.';

test('a message goes out once and its answer comes in, and what the city can do itself never leaves the page', async (ctx) => {
  const s = server(ctx), { talk, w, said } = page();
  assert.deepEqual(await talk.say(' tell login to npm  test '), { ok: true, say: 'Sent to Fix the login page.' });
  assert.deepEqual([s.sent, said(), talk.busy, talk.note], [['login: npm  test'], ['tell login to npm  test', 'Sent to Fix the login page.'], false, '']);
  await talk.say('open the cart one');
  assert.deepEqual(w.opened, ['cart']);
  const calls = s.calls.length;
  assert.deepEqual(await talk.say('make it night'), { ok: true, say: 'Night.' });
  assert.equal(s.calls.length, calls);
  // Read again, everything is where it was.
  const before = said();
  await talk.load();
  assert.deepEqual(said(), before);
  // Not here: that is said, and stays.
  assert.deepEqual(await talk.say('refuse this'), { ok: false, say: 'Talk to the operator on the computer that runs OpenWorld.' });
  await talk.load();
  assert.equal(said().at(-1), 'Talk to the operator on the computer that runs OpenWorld.');
});

test('an answer that is lost on its way is looked up, and nothing is done twice', async (ctx) => {
  const s = server(ctx), { talk, w, said } = page();
  s.line = 'cut';
  assert.deepEqual(await talk.say('tell login to push'), { ok: true, say: 'Sent to Fix the login page.' });
  assert.deepEqual([s.sent, said()], [['login: push'], ['tell login to push', 'Sent to Fix the login page.']]);
  // The same while it still goes on.
  const hold = gate();
  s.hold = hold.wait;
  const slow = page({}, { silence: 20 }), going = slow.talk.say('tell cart to push');
  await soon(60);
  assert.equal(slow.talk.busy, true, 'nothing was heard for long, and it is not given up');
  hold.open();
  assert.deepEqual(await going, { ok: true, say: 'Sent to Cart totals.' });
  assert.deepEqual([s.sent, w.field, slow.w.field], [['login: push', 'cart: push'], '', '']);
});

test('a message that never arrived stays in the talk with the reason, and is sent again under its number', async (ctx) => {
  const s = server(ctx), { talk, w, said, missed, write } = page({}, { silence: 30 });
  s.line = 'lost';
  assert.equal((await write('tell login to push')).ok, false);
  assert.deepEqual([w.field, talk.note, missed(), s.sent], ['', '', [`tell login to push | ${LOST}`], []]);
  // Read again, it is still there: the server does not have it.
  s.line = 'ok';
  await talk.load();
  assert.deepEqual(missed(), [`tell login to push | ${LOST}`]);
  assert.equal((await talk.resend(talk.lines[0].id)).ok, true);
  assert.deepEqual([said(), missed()], [['tell login to push', 'Sent to Fix the login page.'], []]);
  // It arrived, and then nobody answered any more. Sent once more it has the same number, so it is not done again. The same words written anew are that one too.
  for (const text of ['tell cart to push', 'tell login to wait']) {
    const back = silent(true, true);
    assert.equal((await write(text)).say, GONE);
    assert.deepEqual([w.field, missed()], ['', [`${text} | ${GONE}`]]);
    back();
    s.restart();
    assert.match((text === 'tell cart to push' ? await talk.resend(talk.lines.at(-1)!.id) : await write(text)).say, /^Sent to /);
    assert.deepEqual(missed(), []);
  }
  assert.deepEqual([s.sent, said().length], [['login: push', 'cart: push', 'login: wait'], 6]);
  // One that is not lost cannot be sent once more.
  await talk.resend(talk.lines[0].id);
  assert.equal(s.sent.length, 3);
  // The bot said that it has it, and then nobody answered any more. What came of it is there later.
  s.line = 'cut';
  const there = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: RequestInit) => { if (!init?.method || init.method === 'GET') throw new TypeError('fetch failed'); return there(url, init); }) as typeof fetch;
  await write('tell cart to wait');
  assert.deepEqual([talk.note, missed(), said().at(-1)], ['OpenWorld has your message, and does not answer now. What came of it is here once it is back.', [], 'tell cart to wait']);
  globalThis.fetch = there; s.line = 'ok';
  await talk.load();
  assert.equal(said().at(-1), 'Sent to Cart totals.');
});

test('two windows have one talk: what is said in one is seen in the other, and one thing is done at a time', async (ctx) => {
  const s = server(ctx), a = page(), b = page(), hold = gate();
  s.changed.push(() => void b.talk.load());
  s.hold = hold.wait;
  const going = a.talk.say('tell login to push');
  await soon(20);
  assert.deepEqual([b.talk.busy, b.talk.steps, b.said()], [true, ['Telling Codex'], ['tell login to push']]);
  assert.deepEqual(await b.talk.say('tell cart to push'), { ok: false, say: 'One moment, I am still on your last message.' });
  // One that has not heard of it yet is refused by the server. The words stay, with the reason.
  const c = page();
  await c.write('tell cart to push');
  assert.deepEqual([c.w.field, c.missed()], ['', ['tell cart to push | One moment, I am still on your last message.']]);
  hold.open();
  await going;
  await soon(20);
  assert.deepEqual([b.talk.busy, b.said(), s.sent], [false, a.said(), ['login: push']]);
  // A question that is answered in one is answered in the other, and a second press does nothing more.
  await a.talk.say('stop everything');
  await soon(20);
  const ask = b.talk.lines.at(-1)!;
  assert.ok(ask.ask);
  await Promise.all([a.talk.answer(a.talk.lines.at(-1)!, true), b.talk.answer(ask, true)]);
  await soon(20);
  assert.deepEqual(s.sent.slice(1), ['stop login', 'stop cart']);
  for (const w of [a, b]) assert.deepEqual([w.talk.lines.at(-1)!.did?.length, w.talk.lines.at(-1)!.ask, w.talk.busy], [2, undefined, false]);
});

test('Stop ends what this window sees going on, by its number, and says when it cannot', async (ctx) => {
  const s = server(ctx), a = page(), b = page(), hold = gate();
  s.hold = hold.wait;
  const said = a.talk.say('tell login to push');
  await soon(20);
  await b.talk.load();
  assert.equal(b.talk.busy, true);
  s.line = 'gone';
  await b.talk.stop();
  assert.match(b.talk.note, /could not be stopped from here/);
  s.line = 'ok';
  await a.talk.stop();
  assert.ok(s.calls.includes('POST /api/bot/stop'));
  hold.open();
  // It was with Codex already: that is what is said, and not that it was stopped.
  assert.equal((await said).say, 'Sent to Fix the login page.');
  // The other window saw it go on. With nobody there any more it does not wait for ever.
  s.line = 'gone';
  for (let i = 0; i < 200 && b.talk.busy; i++) await soon(10);
  assert.equal(b.talk.busy, false);
  s.line = 'ok';
  // Without anything going on there is nothing to stop.
  const calls = s.calls.length;
  await a.talk.stop();
  assert.equal(s.calls.length, calls);
});

test('a "stop" that is typed while it is at work is for the bot, and takes back what did not go out yet', async (ctx) => {
  const s = server(ctx), { talk, w, said, write } = page(), other = page();
  s.moment = 200;
  const first = talk.say('tell login to push');
  await soon(20);
  assert.deepEqual([talk.steps, s.sent], [['You can still press Stop. To Fix the login page (Shop, Codex): push'], []]);
  assert.deepEqual([await write('Wait, no!'), w.field], [{ ok: true, say: 'Stopping.' }, '']);
  assert.equal((await first).say, 'Stopped. Nothing went out.');
  // The same from another window, that sees it go on.
  const second = talk.say('tell cart to push');
  await soon(20);
  await other.talk.load();
  assert.deepEqual(other.talk.steps, ['You can still press Stop. To Cart totals (Shop, Codex): push']);
  await other.write('stop');
  assert.equal((await second).say, 'Stopped. Nothing went out.');
  assert.deepEqual([s.sent, said().length], [[], 4]);
  // It begins like one, and has more in it: that is a stop as well, and the words stay in the box.
  const third = talk.say('tell login to push');
  await soon(20);
  assert.deepEqual([await write('no, the cart one'), w.field], [{ ok: false, say: 'I stopped what I was at. Send this again if there is more in it than that.' }, 'no, the cart one']);
  assert.equal((await third).say, 'Stopped. Nothing went out.');
  assert.match(talk.note, /^I stopped what I was at\./);
  // Anything else that is said then can be about it. It waits for a yes, and the words stay in the box. From another window too.
  for (const [text, from, yes] of [['in staging only', { talk, write, w }, false], ['tell cart to deploy', other, true]] as const) {
    const about = talk.say('tell login to push');
    await soon(20);
    await other.talk.load();
    assert.deepEqual([(await from.write(text)).say, from.w.field], ['That waits for your yes now, in case this was about it. Send this again if it is something new.', text]);
    assert.equal((await about).say, 'I held this back. Shall it go out all the same? I wait for your yes in the talk.');
    const line = talk.lines.at(-1)!;
    assert.deepEqual([line.ask?.text, line.ask?.yes, s.sent], ['To Fix the login page (Shop, Codex): push', 'Send it', []]);
    await talk.answer(line, yes);
    assert.deepEqual(s.sent.splice(0), yes ? ['login: push'] : []);
  }
  // A doubt is no yes, also when it is sent once more as it stands there, or written to the question.
  const doubt = talk.say('tell login to push'), was = talk.last ?? null;
  await soon(20);
  assert.match((await write('Sure?', was)).say, /^That waits for your yes now/); await doubt;
  assert.match((await write('Sure?', was)).say, /^(?!Sent)/);
  await write('Sure?'); await write('Sure？');
  assert.deepEqual(s.sent, []);
  // The line about it goes with the question: here it is cleared, or answered in another window.
  const waits = talk.say('tell login to push');
  await soon(20);
  await other.talk.load();
  await other.write('in staging only'); await waits; await other.talk.load();
  assert.match(other.talk.note, /^That waits for your yes now/);
  await talk.answer(talk.lines.at(-1)!, false); await other.talk.load();
  assert.deepEqual([other.talk.note, s.sent], ['', []]);
  // The talk was cleared before this window saw the question.
  const cleared = talk.say('tell login to push');
  await soon(20);
  await other.talk.load();
  await other.write('in staging only'); await cleared; await talk.clear(); await other.talk.load();
  assert.deepEqual([other.talk.note, other.talk.lines, s.sent], ['', [], []]);
  // Once it has gone out, that is nothing but another message.
  const hold = gate();
  s.moment = 0; s.hold = hold.wait;
  const out = talk.say('tell login to rest');
  await soon(20);
  assert.deepEqual([s.sent, (await write('in staging only')).say], [['login: rest'], 'One moment, I am still on your last message.']);
  hold.open(); await out;
  s.moment = 200; s.hold = null; s.sent.length = 0;
  // A stop with more in it, that comes when it has gone out already, is told as too late.
  const late = gate(); s.moment = 0; s.hold = late.wait;
  const gone = talk.say('tell login to rest again');
  await soon(20);
  assert.equal((await write('no, the cart one')).say, 'I stopped what I was at. Send this again if there is more in it than that.');
  late.open(); await gone;
  assert.deepEqual([s.sent.splice(0), talk.note, w.field], [['login: rest again'], 'It had gone out already when you said this. Look above, and send this again if it still counts.', 'no, the cart one']);
  // What came of it is there before the stop has got through. Then the same is said aloud.
  const there = globalThis.fetch, slow = gate(), quick = gate(); s.hold = quick.wait;
  globalThis.fetch = (async (url: string, init?: RequestInit) => { const answer = await there(url, init); if (String(url).endsWith('/stop')) await slow.wait; return answer; }) as typeof fetch;
  const done = talk.say('tell login to rest once more');
  await soon(20);
  const spoken = write('wait, wrong branch');
  await soon(20); quick.open(); await done; slow.open();
  assert.deepEqual([(await spoken).say, talk.note], Array(2).fill('It had gone out already when you said this. Look above, and send this again if it still counts.'));
  globalThis.fetch = there; s.sent.length = 0;
  s.moment = 200; s.hold = null;
  // (It goes out while the word is on its way: then nothing is held, and nothing that is under way is stopped.)
  assert.equal(s.bot.cancel('a-number-of-old', true), false);
  // A clear yes lets it go out.
  const fourth = talk.say('tell login to deploy');
  await soon(20);
  assert.equal((await write('Yes, go ahead')).say, 'One moment, I am still on your last message.');
  await fourth;
  assert.deepEqual(s.sent, ['login: deploy']);
  // A stop that did not get through is not said to have.
  const fifth = talk.say('tell cart to deploy');
  await soon(20);
  s.line = 'lost';
  // (Twice in a row it is one stop, and both hear what came of it.)
  const both = await Promise.all([talk.say('stop'), write('stop')]);
  assert.deepEqual([both, w.field], [Array(2).fill({ ok: false, say: 'OpenWorld does not answer, so it could not be stopped from here.' }), 'stop']);
  s.line = 'ok';
  assert.deepEqual([(await write('stop')).ok, w.field], [true, '']);
  await fifth;
  assert.deepEqual(s.sent, ['login: deploy']);
  for (const text of ['stop', 'Stop!', 'Stop right now!', 'cancel that', 'no', "don't", "Don't send it", "don't do that yet", 'do not send', 'no, wait', 'wait no', 'Wait a second', 'undo', 'Never mind.', 'hold on', 'please stop', 'not that', 'oh no', 'wrong one', 'I take that back', "stop, don't send it", 'no no no', 'forget it, thanks', 'Can you stop?', 'Could you please stop that', "Don't wait, cancel it!", "Don't stop, wait", 'Actually, no', 'Stop. Right now.', "Cancel it, don't worry about it.", "No worries, stop", "Stop. It's fine.",
    // Said in one breath, as it is heard.
    'No worries just cancel it', "Don't worry about it just stop", "It's fine cancel it", 'um stop', 'Oops, wrong one', 'nvm', "don't wait cancel it", "don't stop wait", 'Chairman stop', 'Operator, stop', 'okay stop', 'No problem, just ignore that', 'Actually, ignore that', 'hold off', 'skip that']) assert.equal(isHalt(text), 'halt', text);
  for (const text of ['stop the login one', 'stop everything', 'no tests', 'wait for the build', 'cancel the deploy', 'undo the last commit', "don't deploy it, just test", 'not the login one', 'hold off on that', 'no, tell gmail', 'can you stop the login one?', 'actually not to login', 'wait and tell gmail first',
    'I think you should stop that', "That's not what I meant", "I didn't mean to send that", 'I changed my mind', 'that was a mistake', 'I want to cancel the last message', "let's stop", 'make it stop', 'oops tell gmail', "Let's not do that", "That's the wrong thread", 'ignore the last one', 'start over']) assert.equal(isHalt(text), 'second', text);
  assert.equal(isHalt('Can we hold off?'), 'halt');
  for (const text of ["Don't stop", "please don't stop", "no, don't stop", 'do not wait', 'never stop', 'no need to wait', 'yes', '', 'now', 'tell gmail to stop', 'notes from today', 'go on', "Actually, don't stop", 'Actually, don’t stop', "please don't you dare stop", 'wait, do not stop', 'okay', 'go on, never stop', "don't worry",
    "no don't stop", "wait don't stop", "don't stop it", 'no worries', 'tell login never mind', 'ask Harbor not to do that', 'start a thread in Harbor to make it stop', 'which ones stopped?', 'add undo to the editor', 'what is wrong with login?', "don't forget the tests"]) assert.equal(isHalt(text), '', text);
  // While something is about to go out, any word can be about that, and it waits for a yes. Only a clear yes leaves it alone, and what is a stop at any time is one.
  for (const text of ['the cart one, I mean', 'in staging only', 'gmail', 'hmm that is it', 'and add a test', 'what about staging?', 'why login?', 'is it the right one?', 'are you sure?', 'sure?', '👎🏽', '✋🏽', 'what are you doing?', 'clear the chat', 'later', 'I would like to think about that', 'make it night', 'hmm', 'hey', 'sorry', 'uh', 'but', '...', '!', '✋', '✋ please', 'really?', 'later please',
    'Ask me first', 'Ask for confirmation', 'Show me before you send it', 'show me', 'open it', 'run the tests first', 'who needs me?', 'what is running?', 'send it to cart', "don't forget the tests", 'Please correct that', "Don't worry about it for now", 'Okay, but…', 'okay but', 'ok...', "no don't stop", 'yes push it', 'please', 'now',
    'tell cart instead', 'tell cart to push please', 'Tell login just to commit', 'tell cart to run the tests', 'ask Harbor not to do that', 'tell login to pull', 'tell me when it is done', "Don't worry about it", "Okay, don't worry about it.", "Actually, don't cancel it!", "don't stop", "no, don't stop", "it's fine", "it's ok", 'no worries', 'no problem', 'fine', 'good, thanks', 'Yeah, right.', 'yeah, sure', 'Great.', 'perfect', 'Right.', 'Oh, that is great', 'Yes?', 'start a Codex thread in Orchard for that', 'start a Codex thread in Harbor: fix it', `${'yes '.repeat(200)}`]) assert.equal(isHalt(text, true), 'hold', text);
  for (const text of ['stop', 'No worries just cancel it', 'ignore that', 'wrong one', 'Just a second!', 'one moment', 'just a sec please', 'no']) assert.equal(isHalt(text, true), 'halt', text);
  for (const text of ['no, the cart one', 'What if we wait?', 'What if we cancel?', 'start over', 'Show me first. I changed my mind', 'yes, but not to login', 'tell cart to push, no wait', `${'and so on '.repeat(200)} stop it`]) assert.equal(isHalt(text, true), 'second', text);
  for (const text of ['yes', 'Yes!', '👍', '👍🏽', 'yes 👍🏿', '✅\ufe0f', 'ok', 'Okay, thanks!', 'yes yes', 'go ahead', 'yes please', 'ok, go on', 'do it now', 'looks good', 'Yes, that’s right', 'please go on', 'thanks']) assert.equal(isHalt(text, true), '', text);
});

test('nothing that was said stays when private projects are hidden, here or by another window', async (ctx) => {
  const s = server(ctx), { talk, w, said } = page();
  await talk.say('tell login to push');
  await talk.say('make it night');
  // By the server's answer, before the page is told.
  s.hidden = true;
  await talk.load();
  assert.deepEqual([said(), talk.veiled], [[], 'hidden']);
  w.hidden = 'hidden';
  // The city can still be spoken to. That is not kept for the next time.
  await talk.say('make it night');
  await talk.load();
  assert.deepEqual(said(), ['make it night', 'Night.']);
  talk.opened();
  assert.deepEqual(said(), []);
  assert.match((await talk.say('who needs me?')).say, /^Private projects are hidden/);
  s.hidden = false; w.hidden = '';
  await talk.load();
  assert.deepEqual(said().slice(0, 2), ['tell login to push', 'Sent to Fix the login page.']);
  // Hidden in the middle of an answer: it ends, and nothing of it comes in later.
  const hold = gate();
  s.hold = hold.wait;
  const going = talk.say('tell cart to push');
  await soon(20);
  s.hidden = true; w.hidden = 'hidden';
  talk.forget();
  assert.deepEqual([said(), talk.busy], [[], false]);
  hold.open();
  assert.deepEqual(await going, { ok: false, say: '' });
  await soon(20);
  assert.deepEqual(said(), []);
});

test('clearing says when it did not work, and an earlier read does not bring anything back', async (ctx) => {
  const s = server(ctx), { talk, said } = page();
  await talk.say('tell login to push');
  s.line = 'gone';
  assert.equal((await talk.say('clear the chat')).ok, false);
  assert.deepEqual([said().length, talk.note], [2, 'OpenWorld does not answer, so I cannot say that it was cleared.']);
  s.line = 'ok';
  const slow = globalThis.fetch, hold = gate(), old = JSON.stringify(s.bot.state());
  globalThis.fetch = (async (url: string, init?: RequestInit) => { if (!init?.method || init.method === 'GET') { await hold.wait; return new Response(old); } return slow(url, init); }) as typeof fetch;
  const reading = talk.load();
  assert.deepEqual(await talk.say('start over'), { ok: true, say: 'Cleared.' });
  globalThis.fetch = slow;
  await talk.load();
  hold.open();
  await reading;
  assert.deepEqual([said(), s.bot.state().lines], [[], []]);
  // The disk still has it: that is no "cleared".
  await talk.say('tell login to push');
  s.stuck = true;
  assert.deepEqual([(await talk.say('clear')).say, said()], ['The talk is gone here, but not from the disk.', ['tell login to push', 'Sent to Fix the login page.']]);
  await soon(20);
  assert.deepEqual([said(), talk.note], [[], 'The talk is gone here, but not from the disk.']);
});

/** An AI app that answers with this, once it may. */
const answers = (answer: { say?: string; open?: string; city?: string[] }, may: Promise<void> | null = null): Think => async () => { await may; return { by: 'Codex', answer: { say: answer.say ?? '', threads: [], read: [], actions: [...(answer.open ? [{ do: 'open' as const, thread: answer.open, app: '', project: '', text: '' }] : []), ...(answer.city ?? []).map((text) => ({ do: 'city' as const, thread: '', app: '', project: '', text }))] } }; };

test('a name that is picked is that thread, and no command, whatever it is called', async (ctx) => {
  const s = server(ctx, null, ['Clear', 'Make it night']), { talk, w, said } = page();
  await talk.say('open the codex one');
  const which = talk.lines.at(-1)!;
  assert.deepEqual([which.text, which.replies], ['Which one?', ['Clear', 'Make it night']]);
  // Pressed, and typed right after the question.
  assert.equal((await talk.say('Clear', which.id)).ok, true);
  assert.deepEqual([w.opened, said().length, s.calls.some((c) => c.startsWith('DELETE'))], [['login'], 4, false]);
  assert.deepEqual(await talk.say('open the codex one'), { ok: true, say: 'Which one? Clear, or Make it night?' });
  // (Said aloud, it is not written just like that.)
  await talk.say('make it night.');
  assert.deepEqual([w.opened, w.city, said().at(-2)], [['login', 'cart'], [], 'Make it night']);
  // Later the same words are what they say.
  await talk.say('Make it night');
  assert.deepEqual(w.city, ['Make it night']);
  assert.equal((await talk.say('Clear')).say, 'Cleared.');
  // One that did not get through is not put into the box: it is there to be pressed again.
  await talk.say('open the codex one');
  s.line = 'lost';
  await talk.say('Clear', talk.lines.at(-1)!.id);
  assert.deepEqual([w.field, talk.why(talk.lines.at(-1)!.id), talk.last!.which], ['', LOST, true]);
  s.line = 'ok';
  assert.equal((await talk.resend(talk.lines.at(-1)!.id)).ok, true);
  assert.deepEqual([w.opened.length, s.calls.filter((c) => c.startsWith('DELETE')).length], [3, 1]);
});

test('what is on its way while private projects are hidden does not come into the page, and nothing is sent', async (ctx) => {
  const s = server(ctx), { talk, w, said } = page(), hold = gate();
  await talk.say('tell login to push');
  // A read that was answered before the server knew, and comes in after the page does.
  const there = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: RequestInit) => { const res = await there(url, init); if (!init?.method || init.method === 'GET') await hold.wait; return res; }) as typeof fetch;
  const reading = talk.load();
  await soon();
  w.hidden = 'hidden';
  hold.open();
  await reading;
  assert.deepEqual([said(), talk.steps, talk.busy, w.veils], [[], [], false, ['hidden']]);
  globalThis.fetch = there;
  // An answer in the middle of being told, with nobody having looked since.
  w.hidden = '';
  await talk.load();
  const slow = gate();
  s.hold = slow.wait;
  const going = talk.say('tell cart to push');
  await soon(20);
  w.hidden = 'unsure';
  slow.open();
  assert.deepEqual([await going, said(), talk.steps, talk.busy], [{ ok: false, say: '' }, [], [], false]);
  // What is no command for the city goes nowhere, and says why.
  const calls = s.calls.length;
  assert.match((await talk.say('tell login to push')).say, /^I am checking whether private projects may be shown/);
  w.hidden = 'hidden';
  assert.match((await talk.say('tell login to push')).say, /^Private projects are hidden/);
  assert.deepEqual([s.calls.length, s.sent], [calls, ['login: push', 'cart: push']]);
  // Shown again, the talk is there as the server has it, without anybody asking for it.
  w.hidden = '';
  talk.look();
  await soon(20);
  assert.deepEqual(said(), ['tell login to push', 'Sent to Fix the login page.', 'tell cart to push', 'Sent to Cart totals.']);
});

test('a read that is older than an answer does not take that away, and what it missed is read after it', async (ctx) => {
  const s = server(ctx), { talk, said } = page(), hold = gate();
  const there = globalThis.fetch, old = JSON.stringify(s.bot.state());
  let first = true;
  globalThis.fetch = (async (url: string, init?: RequestInit) => { if ((!init?.method || init.method === 'GET') && first) { first = false; await hold.wait; return new Response(old); } return there(url, init); }) as typeof fetch;
  const reading = talk.load();
  await talk.say('tell login to push');
  await soon(20);
  assert.ok(s.calls.filter((c) => c.startsWith('GET')).length >= 1, 'read once more, since that one does not count');
  hold.open();
  await reading;
  assert.deepEqual(said(), ['tell login to push', 'Sent to Fix the login page.']);
});

test('a message keeps its number while others come and go, and is new once it has arrived', async (ctx) => {
  const s = server(ctx), { talk } = page({}, { silence: 30 }), ids: string[] = [], there = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: RequestInit) => { if (init?.method === 'POST') ids.push((JSON.parse(String(init.body)) as { id: string }).id); return there(url, init); }) as typeof fetch;
  // It was done, and then nobody answered any more.
  const back = silent(true, true);
  await talk.say('tell cart to push');
  back();
  await talk.say('tell login to push');
  assert.equal((await talk.say('tell cart to push')).say, 'Sent to Cart totals.');
  assert.deepEqual([s.sent, ids[0] === ids[2], ids[0] === ids[1]], [['cart: push', 'login: push'], true, false]);
  assert.equal(new Set(talk.lines.map((l) => l.id)).size, talk.lines.length);
  // Said once more it is meant once more.
  await talk.say('tell cart to push');
  assert.deepEqual([s.sent.length, new Set(ids).size, talk.lines.length], [3, 3, 6]);
});

test('an answer that was lost still does its part here, once, and what the city could not do counts', async (ctx) => {
  const s = server(ctx, answers({ say: 'There you go.', city: ['make it night', 'paint it green'] })), { talk, w } = page();
  s.line = 'cut';
  await talk.say('open the login one');
  const { ok, say } = await talk.say('something with the green light of the night of cities');
  assert.deepEqual([ok, say], [false, 'There you go. Night. The city cannot do that: “paint it green”.']);
  assert.deepEqual([w.opened, w.city], [['login'], ['make it night']]);
  // Another window sees the answer and does nothing of it, and neither does this one when it reads that again.
  const other = page();
  await other.talk.load();
  await talk.load();
  assert.deepEqual([other.w.opened, other.w.city, w.opened, w.city, talk.lines.at(-1)!.did?.length], [[], [], ['login'], ['make it night'], 2]);
});

test('nobody waits for ever: an answer that takes too long comes in later, like one for another window', async (ctx) => {
  const hold = gate(), s = server(ctx, answers({ say: 'At last.' }, hold.wait)), { talk, said } = page({}, { whole: 40 });
  assert.deepEqual(await talk.say('something for an AI, please and with care'), { ok: false, say: 'I am still on that.' });
  await soon(20);
  assert.deepEqual([talk.busy, said()], [true, ['something for an AI, please and with care']]);
  hold.open();
  await soon(60);
  assert.deepEqual([talk.busy, said().at(-1), s.calls.filter((c) => c === 'POST /api/bot').length], [false, 'At last.', 1]);
});

test('a yes whose answer was lost says what is known: done, not arrived, or nobody can say', async (ctx) => {
  const s = server(ctx), { talk, said } = page();
  assert.equal((await talk.say('stop everything')).say, '2 are working. Stop all of them? I wait for your yes in the talk.');
  // It did not arrive: the question is still there.
  s.line = 'lost';
  await talk.answer(talk.lines.at(-1)!, true);
  assert.deepEqual([talk.note, !!talk.lines.at(-1)!.ask, s.sent], ['That did not reach OpenWorld. Press it again.', true, []]);
  // It was done, and only the answer was lost.
  s.line = 'cut';
  await talk.answer(talk.lines.at(-1)!, true);
  assert.deepEqual([talk.lines.at(-1)!.did?.length, talk.lines.at(-1)!.ask, s.sent.length, talk.note], [2, undefined, 2, '']);
  // OpenWorld was closed in the middle of it.
  s.line = 'ok';
  await talk.say('have login push');
  const there = globalThis.fetch, hold = gate();
  s.hold = hold.wait;
  globalThis.fetch = (async (url: string, init?: RequestInit) => { if (!url.endsWith('/answer')) return there(url, init); void there(url, init); await soon(20); s.restart(); throw new TypeError('fetch failed'); }) as typeof fetch;
  await talk.answer(talk.lines.at(-1)!, true);
  assert.deepEqual(talk.lines.at(-1)!.did, [{ ok: false, unsure: true, say: 'OpenWorld was closed before I was done with this. Look at the thread before you say it again.' }]);
  assert.equal(s.sent.length, 3);
  // It was closed since it asked: that question is over, and nothing was done.
  globalThis.fetch = there;
  hold.open();
  await talk.say('stop everything');
  s.restart();
  await talk.answer(talk.lines.at(-1)!, true);
  assert.deepEqual([said().at(-1), s.sent.length], ['2 are working. Stop all of them? Nothing was done: OpenWorld was closed before you answered this.', 3]);
});

test('what it asked can be answered in words as well, in the window that shows the question', async (ctx) => {
  const s = server(ctx), { talk, w, said } = page();
  await talk.say('have login push');
  assert.deepEqual([said().at(-1), s.sent], ['Shall I pass this on?', []]);
  assert.deepEqual(await talk.say('Yes please!'), { ok: true, say: 'Shall I pass this on? Sent to Fix the login page.' });
  await talk.say('stop everything');
  assert.deepEqual(await talk.say('stop'), { ok: false, say: '2 are working. Stop all of them? Left as it was.' });
  await talk.say('stop everything');
  await talk.say('Stop both');
  assert.deepEqual(s.sent, ['login: push', 'stop login', 'stop cart']);
  // The words that press a button of Operations press this one as well.
  for (const yes of ['ok, go for it', 'Approve it, please.', 'uh, confirm']) { await talk.say('have login push'); await talk.say(yes); assert.equal(s.sent.pop(), 'login: push', yes); assert.equal(s.sent.length, 3); }
  // With nothing asked, or asked only in another window, a yes is only a word.
  await page().talk.say('have cart push');
  await talk.say('yes');
  assert.deepEqual([s.sent.length, said().at(-1), w.field], [3, 'That one takes an AI app that is signed in on this computer, like Claude Code or Codex. Without one I can still tell you who needs you, and open, message or stop a thread.', '']);
});

test('names that are alike are told apart as they are written, and are never taken for a command', async (ctx) => {
  const s = server(ctx, null, ['Clear', 'Clear!']), { talk, w, write } = page();
  await talk.say('open the codex one');
  assert.deepEqual(talk.lines.at(-1)!.replies, ['Clear', 'Clear!']);
  assert.equal((await write('clear')).say, 'More than one is called that. Press the one you mean.');
  assert.deepEqual([w.field, s.calls.some((c) => c.startsWith('DELETE'))], ['clear', false]);
  await talk.say('Clear');
  assert.deepEqual(w.opened, ['login']);
});

test('while private projects are hidden, what is typed is not put into the talk', async (ctx) => {
  const s = server(ctx), { talk, w, said, write } = page();
  await talk.say('tell login to push');
  w.hidden = 'hidden';
  assert.match((await write('tell login the client is Acme')).say, /^Private projects are hidden/);
  assert.deepEqual([said(), w.field, s.sent.length], [[], 'tell login the client is Acme', 1]);
  assert.equal((await write('make it night')).ok, true);
  assert.deepEqual([said(), w.field], [['make it night', 'Night.'], '']);
  // Only the server knows it yet: nothing that was said before stays, and nothing of this.
  w.hidden = '';
  await talk.load();
  s.hidden = true;
  await talk.say('tell cart the client is Acme');
  assert.deepEqual([said(), talk.veiled, s.sent.length], [[], 'hidden', 1]);
});

test('what was under way when nobody could say whether it may be shown is there again afterwards, once', async (ctx) => {
  const s = server(ctx);
  for (const arrives of [true, false]) {
    const { talk, w, said, missed, write } = page(), text = `tell ${arrives ? 'login' : 'cart'} to push`, back = silent(arrives);
    void write(text);
    // Something else is being written meanwhile. That stays what it is.
    w.field = 'And another thing';
    await soon(20);
    w.hidden = 'unsure'; talk.look();
    assert.deepEqual([said(), talk.busy], [[], false]);
    back();
    w.hidden = ''; talk.look();
    await soon(20);
    assert.deepEqual([w.field, said().slice(-2), missed()], ['And another thing', arrives ? [text, 'Sent to Fix the login page.'] : ['Sent to Fix the login page.', text], arrives ? [] : [`${text} | ${LOST}`]]);
    if (arrives) continue;
    // Once more. Then only what came of it is left.
    await talk.resend(talk.lines.at(-1)!.id);
    assert.deepEqual([said().slice(-2), missed()], [[text, 'Sent to Cart totals.'], []]);
  }
  assert.deepEqual(s.sent, ['login: push', 'cart: push']);
});

test('what may not have arrived is said when private projects are hidden, without a word of it', async (ctx) => {
  const s = server(ctx), UNSAID = 'A message was on its way when private projects were hidden. It may not have arrived.';
  // Hidden at once, hidden after a time in which nobody knew, and hidden as the lost answer is looked up.
  for (const how of ['at once', 'after a while', 'on the server'] as const) {
    const { talk, w, said, write } = page({}, { silence: how === 'on the server' ? 20 : 500 }), back = silent(false);
    s.hidden = false;
    const going = write('tell the client');
    await soon();
    if (how === 'after a while') { w.hidden = 'unsure'; talk.look(); assert.equal(talk.note, ''); }
    if (how === 'on the server') { s.hidden = true; await going; } else { w.hidden = 'hidden'; talk.look(); }
    back();
    assert.deepEqual([said(), w.field, talk.note], [[], '', UNSAID], how);
    // Whoever opens the talk later is told too.
    talk.opened();
    assert.equal(talk.note, UNSAID, how);
  }
  s.hidden = false;
});

test('once it was stopped, an answer opens nothing and does nothing to the city', async (ctx) => {
  const hold = gate(), s = server(ctx, answers({ say: 'There.', open: 't1', city: ['make it night'] }, hold.wait)), { talk, w } = page();
  s.bot.cancel = () => false; // it was too late to stop it
  const going = talk.say('open the busiest one, at night');
  await soon(20);
  await talk.stop();
  hold.open();
  assert.deepEqual(await going, { ok: false, say: 'There. You stopped me before I did that.' });
  assert.deepEqual([w.opened, w.city], [[], []]);
});

test('a Stop that did not get through stays a Stop for this window', async (ctx) => {
  const hold = gate(), s = server(ctx, answers({ say: 'There.', open: 't1', city: ['make it night'] }, hold.wait)), { talk, w } = page(), there = globalThis.fetch;
  const going = talk.say('open the busiest one, at night');
  await soon(20);
  globalThis.fetch = (async (url: string, init?: RequestInit) => { if (String(url).endsWith('/stop')) throw new TypeError('fetch failed'); return there(url, init); }) as typeof fetch;
  await talk.stop();
  assert.equal(talk.note, 'OpenWorld does not answer, so it could not be stopped from here.');
  hold.open();
  await going;
  assert.deepEqual([w.opened, w.city, s.sent], [[], [], []]);
});

test('a city that never comes back holds nothing up, and Stop ends the wait for it', async (ctx) => {
  const s = server(ctx), never = () => new Promise<null>(() => { /* It never does. */ }), { talk } = page({ city: never }, { city: 30 });
  assert.deepEqual([await talk.say('go to Astoria'), talk.busy], [{ ok: false, say: 'The city takes too long with that. Look what became of it before you say it again.' }, false]);
  const one = page({ city: never }), going = one.talk.say('go to Astoria');
  await soon();
  await one.talk.stop();
  assert.deepEqual([(await going).ok, one.said(), one.talk.busy, s.sent], [false, ['go to Astoria', 'I stopped waiting for the city. It may still do that.'], false, []]);
});

test('a city that fails is said, and the message stays', async (ctx) => {
  const s = server(ctx), { talk, said } = page({ city: async () => { throw new Error('no map'); } });
  assert.deepEqual(await talk.say('make it night'), { ok: false, say: 'The city could not do that.' });
  await talk.load();
  assert.deepEqual([said(), s.sent], [['make it night', 'The city could not do that.'], []]);
});

test('a Stop that fails when that is over says nothing about what came after it', async (ctx) => {
  const s = server(ctx), { talk } = page(), hold = gate(), there = globalThis.fetch;
  s.hold = hold.wait;
  const going = talk.say('tell login to push');
  await soon(20);
  let fail = () => { /* Set below. */ };
  globalThis.fetch = (async (url: string, init?: RequestInit) => { if (url.endsWith('/stop')) { await new Promise<void>((ok) => { fail = ok; }); throw new TypeError('fetch failed'); } return there(url, init); }) as typeof fetch;
  const stopping = talk.stop();
  await soon();
  hold.open();
  await going;
  const next = gate();
  s.hold = next.wait;
  const other = talk.say('tell cart to push');
  await soon(20);
  fail();
  await stopping;
  assert.deepEqual([talk.note, talk.steps, talk.busy], ['', ['Telling Codex'], true]);
  next.open();
  assert.equal((await other).ok, true);
});

test('too long is said and not sent, or cut', async (ctx) => {
  const s = server(ctx), { talk } = page();
  assert.deepEqual(await talk.say('x'.repeat(BOT_MAX + 1)), { ok: false, say: 'That is 1 character too long. The most is 8,000.' });
  assert.deepEqual([s.calls, talk.lines], [[], []]);
  assert.equal(talk.note, 'That is 1 character too long. The most is 8,000.');
});

test('in the web demo nothing is asked of a server', async (ctx) => {
  const s = server(ctx), { talk, said } = page({ alone: s.bot });
  await talk.say('tell login to push');
  await talk.say('stop everything');
  const going = talk.answer(talk.lines.at(-1)!, true);
  await talk.stop();
  await going;
  assert.deepEqual(talk.lines.at(-1)!.did?.map((d) => d.ok), [false, false]);
  await talk.load(true);
  await talk.say('clear the chat');
  assert.deepEqual([s.calls, said(), s.sent], [[], [], ['login: push']]);
});

test('beside Operations: what is in view goes along, its buttons are pressed once, and a yes to something else is not passed on', async (ctx) => {
  const s = server(ctx), shown: object[] = [], asked: string[] = [], pressed: string[] = [];
  s.ops = {
    place: {}, moved: async () => `c_${asked.length}`, list: () => [], names: () => ['Leaf'],
    async say(text) { asked.push(`${text} ${JSON.stringify(this.place)}`); return { id: `c_${asked.length}`, from: 'studio', at: null, text: text === 'show me leaf' ? 'Here it is.' : 'Shall I send it?', did: [], work: [], buttons: text === 'show me leaf' ? [] : [{ n: 0, label: 'Send it' }, { n: 1, label: 'Hold it' }], open: text === 'show me leaf' ? { business: 'leaf' } : null }; },
    async press(line, n, place) { pressed.push(`${line} ${n} ${JSON.stringify(place)}`); return { ok: true, say: 'Sent to 40 firms.', left: [] }; },
  };
  const { talk, said } = page({ ops: { place: () => ({ business: 'leaf' }), show: (place) => { shown.push(place); } } });
  assert.deepEqual(await talk.say('send the campaign'), { ok: true, say: 'Shall I send it? Send it, or Hold it?' });
  assert.deepEqual(asked, ['send the campaign {"business":"leaf"}']);
  assert.equal(talk.lines.find((l) => l.ops?.buttons)!.text, 'Shall I send it?');
  const offer = talk.lines.find((l) => l.ops?.buttons)!;
  await talk.press(offer, 7);
  await Promise.all([talk.press(offer, 0), talk.press(offer, 0)]);
  assert.deepEqual(pressed, ['c_1 0 {"business":"leaf"}'], 'pressed twice at once it is one press');
  assert.ok(said().includes('Shall I send it? Sent to 40 firms.'));
  assert.equal(talk.lines.find((l) => l.id === offer.id)?.ops?.buttons, undefined);
  // Its answer can lead somewhere: this window goes there, once.
  await talk.say('show me leaf');
  assert.deepEqual(shown, [{ business: 'leaf' }]);
  // The answer to a press was lost: that is said, and what came of it is read.
  const again = await talk.say('send the other campaign'), next = talk.lines.at(-1)!;
  assert.ok(again.ok);
  s.line = 'cut';
  await talk.press(next, 0);
  assert.equal(talk.note, 'OpenWorld did not say whether that went through. Look in Operations before you press it again.');
  s.line = 'ok';
  await soon(30);
  assert.ok(talk.lines.find((l) => l.id === next.id)?.did?.some((d) => d.say === 'Sent to 40 firms.'));
});
test('a yes is one to the last thing on this screen, also when only this page knows of that', async (ctx) => {
  const s = server(ctx), asked: string[] = [], pressed: string[] = [];
  s.ops = {
    place: {}, moved: async () => `c_${asked.length}`, list: () => [], names: () => ['Leaf'], async press(line, n) { pressed.push(`${line} ${n}`); return { ok: true, say: 'Sent to 40 firms.', left: [] }; },
    async say(text) { asked.push(text); return { id: `c_${asked.length}`, from: 'studio', at: null, text: text === 'how is leaf' ? 'It is quiet. Shall I look for work?' : 'Shall I send it?', did: [], work: [], buttons: text === 'how is leaf' ? [] : [{ n: 0, label: 'Send it.' }], open: null }; },
  };
  const { talk, write } = page({ ops: { place: () => ({}), show: () => { /* Nothing leads anywhere. */ } } }), last = () => talk.lines.filter((l) => l.from === 'bot').at(-1)!;
  // What a yes would press is read out to whoever only hears it.
  assert.deepEqual(await talk.say('send the campaign'), { ok: true, say: 'Shall I send it? Say yes for this: Send it.' });
  // Something for the city came between. The server is told that there is more on the screen than it knows of.
  await talk.say('make it night'); assert.equal(last().text, 'Night.');
  for (const yes of ['yes', 'Operator, yes please']) { await talk.say(yes); assert.deepEqual([last().text, last().ops?.buttons?.length, pressed, asked.length], ['Press the button if you mean this.', 1, [], 1], yes); await talk.say('make it night'); }
  await talk.say('confirm'); await talk.say('yes'); assert.deepEqual([pressed, asked.length], [['c_1 0'], 1], 'now it stands right above it');
  // The same with a question that has no button, and with one that came in while the yes was being written.
  await talk.say('how is leaf'); await talk.say('make it night'); await talk.say('yes'); assert.deepEqual([last().text, asked.at(-1)], ['Nothing is open here that a yes would answer. Say in full what you want.', 'how is leaf']);
  const before = last(); await talk.say('how is leaf'); await write('yes', before); assert.deepEqual([last().text, asked.at(-1)], ['Nothing is open here that a yes would answer. Say in full what you want.', 'how is leaf']);
  await talk.say('how is leaf'); await write('yes'); assert.equal(asked.at(-1), 'yes');
  // An error is a line of this page as well.
  await talk.say('how is leaf'); await talk.say('refuse this'); await talk.say('yes'); assert.deepEqual([last().text, asked.at(-1)], ['Nothing is open here that a yes would answer. Say in full what you want.', 'how is leaf']);
});
test('hidden in the middle of an answer, or as an answer is looked up, the page is drawn without it at once', async (ctx) => {
  const s = server(ctx);
  let drawn = -1;
  const { talk, w } = page({ changed: () => { drawn = talk.lines.length; } }, { silence: 30 });
  const until = async (does: () => Promise<unknown>, hides: () => unknown) => {
    s.hidden = false; w.hidden = '';
    await talk.load();
    await talk.say('tell login to push');
    assert.ok(drawn >= 2);
    const going = does();
    await soon(10);
    s.hidden = true;
    await hides();
    await going;
    assert.deepEqual([drawn, talk.veiled], [0, 'hidden']);
  };
  // (Only the server knows it.) It says so in the answer.
  const hold = gate();
  await until(() => { s.hold = hold.wait; return talk.say('tell cart to push'); }, () => { hold.open(); });
  // The answer to a message is lost, and the same for a yes: looked up, the talk is hidden.
  let back = () => { /* Set below. */ };
  await until(() => { back = silent(false); return talk.say('tell cart to wait'); }, () => soon(40));
  back();
  s.hidden = false; w.hidden = '';
  await talk.load();
  await talk.say('stop everything');
  const there = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: RequestInit) => { if (!url.endsWith('/answer')) return there(url, init); s.hidden = true; throw new TypeError('fetch failed'); }) as typeof fetch;
  await talk.answer(talk.last!, true);
  assert.deepEqual([drawn, talk.veiled, s.sent.filter((x) => x.startsWith('stop'))], [0, 'hidden', []]);
});

test('what this window had of its own goes when another one starts the talk over', async (ctx) => {
  const s = server(ctx), { talk, said } = page();
  await talk.say('tell login to push');
  await talk.say('make it night');
  await page().talk.say('clear the chat');
  await page().talk.say('tell cart to push');
  await talk.load();
  assert.deepEqual(said(), ['tell cart to push', 'Sent to Cart totals.']);
  assert.equal(s.sent.length, 2);
});

test('a yes is for the question that was there when you began to write it', async (ctx) => {
  const s = server(ctx), { talk, w, write } = page(), since = (said: string) => `Something else was said meanwhile, so I did not take “${said}” as an answer. Look at it, and write it again if you still mean it.`;
  await talk.say('have login push');
  const seen = talk.last!;
  // Another window asks something else meanwhile, and this one shows that. It is out of the box then, so that no key and no space more makes it an answer to the new one.
  await page().talk.say('have cart push');
  await talk.load();
  assert.deepEqual([await write('yes', seen), talk.note, w.field, s.sent], [{ ok: false, say: since('yes') }, since('yes'), '', []]);
  await write('yes');
  assert.deepEqual([s.sent, w.field], [['cart: push'], '']);
  // It was answered in another window: "stop" was a no, and is no order now.
  await talk.say('have login push');
  const open = talk.last!, other = page();
  await other.talk.load();
  await other.talk.say('yes');
  await talk.load();
  assert.deepEqual([await write('stop', open), s.sent], [{ ok: false, say: since('stop') }, ['cart: push', 'login: push']]);
  // Begun when nothing was asked, a yes is for nothing.
  await talk.say('Who needs me?');
  const before = talk.last!;
  await other.talk.say('have cart push');
  await talk.load();
  assert.equal((await write('yes', before)).say, since('yes'));
  // What is no answer goes out all the same.
  await write('tell login to push', before);
  assert.deepEqual(s.sent, ['cart: push', 'login: push', 'login: push']);
});

test('"it" is asked about when something was said since you began to write', async (ctx) => {
  const s = server(ctx), { talk, write } = page();
  await talk.say('open the login one');
  const seen = talk.last!;
  await page().talk.say('open the cart one');
  await talk.load();
  await write('tell it to push', seen);
  assert.deepEqual([s.sent, talk.last!.ask?.text], [[], 'To Cart totals (Shop, Codex): push']);
  await talk.say('no');
  await talk.say('open the login one');
  await write('tell it to push');
  assert.deepEqual(s.sent, ['login: push']);
  // Also when this window has not heard yet of what was said in the other one.
  await talk.say('open the login one');
  await page().talk.say('open the cart one');
  await write('tell it to push');
  assert.deepEqual([s.sent.length, talk.last!.ask?.text], [1, 'To Cart totals (Shop, Codex): push']);
  await talk.say('no');
  // What the city did in between is nothing that "it" could be.
  await talk.say('open the login one');
  await talk.say('make it night');
  await write('tell it to deploy');
  assert.deepEqual(s.sent, ['login: push', 'login: deploy']);
});

test('the same words again are the message that did not arrive, for the one it was written for', async (ctx) => {
  const s = server(ctx), { talk, write } = page(), other = page();
  await talk.say('open the login one');
  s.line = 'lost';
  await write('tell it to push');
  s.line = 'ok';
  await other.talk.say('open the cart one');
  await talk.load();
  // By now the last word was of the other one, and these words were begun before that.
  await write('tell it to push');
  assert.deepEqual([s.sent, talk.last!.ask?.text], [[], 'To Cart totals (Shop, Codex): push']);
});

test('that they are hidden counts also in an answer that was overtaken', async (ctx) => {
  const s = server(ctx), { talk, said } = page(), there = globalThis.fetch, first = gate();
  await talk.say('tell login to push');
  // Two looks at the talk: the first one hears it, late, and nobody answers the second.
  let n = 0;
  globalThis.fetch = (async (url: string, init?: RequestInit) => { if (init?.method && init.method !== 'GET') return there(url, init); if (n++) throw new TypeError('fetch failed'); await first.wait; return there(url, init); }) as typeof fetch;
  const one = talk.load(), two = talk.load();
  await two;
  assert.equal(said().length, 2);
  s.hidden = true;
  first.open();
  await one;
  assert.deepEqual([said(), talk.veiled], [[], 'hidden']);
  // One that was asked for before they were shown again says nothing any more.
  globalThis.fetch = there;
  s.hidden = false;
  await talk.load();
  assert.deepEqual([said().length, talk.veiled], [2, '']);
  // The later look saw them shown again already, and came first: they are asked for once more after the earlier one.
  const late = gate();
  let looks = 0;
  globalThis.fetch = (async (url: string, init?: RequestInit) => { if (looks++) return there(url, init); const early = await there(url, init); await late.wait; return early; }) as typeof fetch;
  s.hidden = true;
  const early = talk.load();
  await soon(1);
  s.hidden = false;
  late.open();
  const now = talk.load();
  await Promise.all([early, now]);
  await soon(20);
  assert.deepEqual([said().length, talk.veiled], [2, '']);
  // While they stay hidden, answers that overtake each other are no reason to ask again and again.
  s.hidden = true;
  await talk.load();
  looks = 1;
  await Promise.all([talk.load(), talk.load(), talk.load()]);
  await soon(50);
  assert.deepEqual([looks, talk.veiled], [4, 'hidden']);
  // The one that would have said that they are shown again is lost: it is asked once more.
  s.hidden = false;
  globalThis.fetch = (async (url: string, init?: RequestInit) => { if (looks++ === 4) throw new TypeError('fetch failed'); return there(url, init); }) as typeof fetch;
  await talk.load();
  assert.equal(talk.veiled, 'hidden');
  await soon(60);
  assert.deepEqual([said().length, talk.veiled], [2, '']);
});

test('hidden by the time somebody answers, no name comes back into the page', async (ctx) => {
  const s = server(ctx, null, ['Clear', 'Cart totals']), { talk, w, said, write } = page();
  await talk.say('open the codex one');
  const seen = talk.last!;
  await page().talk.say('Who needs me?');
  await talk.load();
  w.hidden = 'hidden';
  for (const name of ['Cart totals', 'Clear']) assert.match((await write(name, seen)).say, /^Private projects are hidden/);
  assert.deepEqual([said(), /Cart/.test(talk.note), w.opened, w.field], [[], false, [], '']);
  // It is no command either: the talk is not cleared by a name.
  assert.equal(s.calls.some((c) => c.startsWith('DELETE')), false);
  // The server says that they are, and that counts for more than the doubt of this page.
  w.hidden = '';
  talk.look();
  s.hidden = true;
  await talk.load();
  w.hidden = 'unsure';
  assert.equal(talk.veiled, 'hidden');
});

test('what stands under the talk goes when it is not so any more, and a reason is what is known now', async (ctx) => {
  const s = server(ctx), { talk, missed, said } = page(), other = page(), again = 'That did not reach OpenWorld. Press it again.';
  await talk.say('have login push');
  s.line = 'lost';
  await talk.answer(talk.last!, true);
  s.line = 'ok';
  await talk.load();
  assert.equal(talk.note, again);
  // Another window answers it.
  await other.talk.load();
  await other.talk.say('yes');
  await talk.load();
  assert.deepEqual([talk.note, s.sent], ['', ['login: push']]);
  // It was gone when this was said, and is there again.
  s.line = 'gone';
  await talk.say('tell cart to push');
  assert.match(missed()[0], /Start it again/);
  s.line = 'ok';
  await talk.load();
  assert.deepEqual(missed(), [`tell cart to push | ${LOST}`]);
  // However much is said after it, it stays.
  for (let i = 0; i < 101; i++) await talk.say('make it night');
  assert.deepEqual([said().includes('tell cart to push'), missed().length, said().length], [true, 1, 201]);
});

test('a name that was offered does not turn into a command when the question changes, or is gone', async (ctx) => {
  const s = server(ctx, null, ['Clear', 'Cart totals']), { talk, w, write } = page();
  await talk.say('open the codex one');
  const seen = talk.last!;
  await page().talk.say('Who needs me?');
  await talk.load();
  assert.equal((await write('Clear', seen)).ok, false);
  await page().talk.say('clear the chat');
  await page().talk.say('Who needs me?');
  await talk.load();
  assert.equal(talk.lines.some((l) => l.id === seen.id), false);
  assert.equal((await write('Clear', seen)).ok, false);
  assert.deepEqual([w.field, w.opened, s.calls.filter((c) => c.startsWith('DELETE')).length], ['', [], 1]);
  assert.match(talk.note, /did not take “Clear” as an answer/);
});

test('a message that was sent before the page was loaded again is not lost in silence', async (ctx) => {
  const s = server(ctx), BEFORE = 'A message that you sent before this page was loaded again may not have arrived. If it is not in the talk, write it once more.';
  /** What a window keeps over a reload: numbers, and no word. */
  const kept = { ids: [] as string[] }, marks = { read: () => [...kept.ids], write: (ids: string[]) => { kept.ids = ids; } };
  for (const arrives of [false, true]) {
    const back = silent(arrives, true), first = page({ marks });
    void first.write(`tell ${arrives ? 'login' : 'cart'} to push`);
    await soon(20);
    assert.deepEqual([kept.ids.length, JSON.stringify(kept.ids).includes('push')], [1, false]);
    // It is loaded again while nobody answers, and once more when somebody does.
    const next = page({ marks });
    await next.talk.load();
    assert.deepEqual([next.talk.note, kept.ids.length], ['', 1]);
    back();
    await next.talk.load();
    assert.deepEqual([next.talk.note, kept.ids], [arrives ? '' : BEFORE, []]);
    next.talk.opened();
    assert.equal(next.talk.note, arrives ? '' : BEFORE);
  }
  // One that arrived is not kept, and neither is one that the city answers.
  const { talk } = page({ marks });
  await talk.say('tell login to push');
  await talk.say('make it night');
  assert.deepEqual(kept.ids, []);
  // Hidden by the time it is loaded again, that is said as well.
  kept.ids = ['m-1'];
  s.hidden = true;
  const last = page({ marks });
  await last.talk.load();
  assert.deepEqual([last.talk.note, kept.ids], ['A message was on its way when private projects were hidden. It may not have arrived.', []]);
});

test('a message that did not arrive is there again as soon as it may be shown, also while nobody answers', async (ctx) => {
  server(ctx);
  const { talk, w, said, missed, write } = page(), back = silent(false, true);
  void write('tell cart to push');
  await soon(20);
  w.hidden = 'unsure'; talk.look();
  assert.deepEqual([said(), w.field], [[], '']);
  w.hidden = ''; talk.look();
  await soon(20);
  assert.deepEqual([said(), missed()], [['tell cart to push'], ['tell cart to push | I do not know yet whether that arrived.']]);
  back();
  await talk.load();
  assert.deepEqual(missed(), [`tell cart to push | ${LOST}`]);
});

test('that the server does not answer is not said any more once it does', async (ctx) => {
  const s = server(ctx), hold = gate(), { talk, said, write } = page({}, { silence: 20 });
  s.hold = hold.wait;
  const going = write('tell login to push');
  await soon(10);
  s.line = 'gone';
  assert.match((await going).say, /^OpenWorld has your message, and does not answer now/);
  s.line = 'ok';
  hold.open();
  await soon(10);
  await talk.load();
  assert.deepEqual([talk.note, said()], ['', ['tell login to push', 'Sent to Fix the login page.']]);
});

test('Stop in the middle of what an answer wants from the city says what is known of that', async (ctx) => {
  server(ctx, answers({ say: 'For the city.', city: ['make it night'] }));
  const { talk, said } = page({ city: (what) => (/^make/.test(what) ? new Promise(() => { /* It never does. */ }) : Promise.resolve(null)) });
  const going = talk.say('could it be more like the night of cities');
  await soon(20);
  await talk.stop();
  assert.deepEqual(await going, { ok: false, say: 'For the city. I stopped waiting for the city. It may still do that.' });
  assert.equal(said().at(-1), 'For the city. I stopped waiting for the city. It may still do that.');
});

test('a session that is not there any more is not opened, and that is said', async (ctx) => {
  server(ctx);
  const { talk } = page({ open: () => false });
  assert.deepEqual(await talk.say('open the cart one'), { ok: false, say: 'Cart totals. Codex. That session is not there any more.' });
  assert.equal(talk.note, 'That session is not there any more.');
});

test('once nobody waits for an answer any more, a server that is gone is asked once', async (ctx) => {
  const s = server(ctx), { talk } = page({}, { whole: 0 });
  s.line = 'gone';
  assert.match((await talk.say('tell login to push')).say, /^OpenWorld does not answer/);
  assert.equal(s.calls.filter((c) => c === 'GET /api/bot').length, 1);
});
