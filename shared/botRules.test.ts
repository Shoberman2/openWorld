import test from 'node:test';
import assert from 'node:assert/strict';
import { fits, onto, wasSaid, wishOf, type Around, type Thread } from './botRules.ts';

const t = (key: string, title: string, project: string, app: string, inside = '', standing: Thread['standing'] = 'work'): Thread =>
  ({ key, title, project, app, inside, standing, dir: `/work/${project}`, step: '', model: null, at: 0 });
const threads = [
  t('login', 'Fix the login page', 'Harbor App', 'Claude Code', 'Local IDE'),
  t('signup', 'Sign-up emails arrive twice', 'Harbor App', 'Codex', 'Local IDE', 'ask'),
  t('gmail', 'Gmail label check', 'Orchard', 'Claude Code', 'Local IDE'),
  t('prices', 'Prices page: the table of plans', 'Orchard', 'Claude Code'),
  t('auth', 'Authentication for the partner API', 'Tide API', 'Codex desktop'),
  t('node', 'Upgrade to Node 24', 'Tide API', 'Grok Build', '', 'done'),
  t('deploy', 'Deploy of the docs', 'Field Notes', 'Cursor', '', 'error'),
];
/** With one from earlier that is called much the same as another. */
const withOld = { threads: [...threads, t('oldlogin', 'Login page colors', 'Field Notes', 'OpenCode', '', 'done')] };
const around: Around = { threads, projects: ['Harbor App', 'Orchard', 'Tide API', 'Field Notes'], starters: ['Local IDE', 'Claude Code', 'Codex', 'Grok Build'], about: [] };
const wish = (said: string, more: Partial<Around> = {}) => wishOf(said, { ...around, ...more });

test('Who needs you, who is at work, what is done and what failed are known without any AI', () => {
  for (const said of ['Who needs me?', 'who needs me right now', 'What needs my approval?', 'does anyone need me', 'Is anything stuck?', 'which agents are waiting for me', 'is anyone waiting on me?', 'are there any agents that need me', 'what should I answer first', "who's waiting", 'what needs to be approved']) assert.deepEqual(wish(said), { do: 'list', what: 'ask' }, said);
  for (const said of ['Who is working?', "who's running", 'which threads are running', "what's running", 'who is at work right now']) assert.deepEqual(wish(said), { do: 'list', what: 'work' }, said);
  for (const said of ['What finished?', 'what finished today', 'which ones are done', 'what did my agents finish today', "what's done", 'what got done today']) assert.deepEqual(wish(said), { do: 'list', what: 'done', ...(/today/.test(said) ? { today: true } : {}) }, said);
  for (const said of ['What failed?', 'any errors?', 'anything broken?', 'what went wrong', 'where are the failures', 'did anything fail']) assert.deepEqual(wish(said), { do: 'list', what: 'error' }, said);
  for (const said of ['Status', 'What is going on?', "what's everyone doing", 'what are my agents working on right now', 'how is everything going', 'give me an update', 'what workflows are being run right now', 'show me all my threads', 'list my agents']) assert.deepEqual(wish(said), { do: 'list', what: 'all' }, said);
});
test('A list can be of one project or one app', () => {
  assert.deepEqual(wish('who is working in Orchard?'), { do: 'list', what: 'work', about: 'Orchard' });
  assert.deepEqual(wish('what is going on in harbor'), { do: 'list', what: 'all', about: 'Harbor App' });
  assert.deepEqual(wish('what failed in codex'), { do: 'list', what: 'error', about: 'codex' });
  // Not one it knows: that is not for these rules.
  assert.equal(wish('what is going on in the world'), null);
});
test('A list that was cut off goes on when you ask for the rest of it, and only then', () => {
  for (const said of ['Show the rest', 'show me the rest please', 'the rest', 'and the rest?', 'more', 'show more', 'show me more of them', '7 more', 'a few more', 'next', 'the next ones', 'the other seven', 'and the other 7?', 'the others', 'the remaining ones', 'show all', 'all of them', 'who else?', 'what else', 'OK, what about the others?']) {
    assert.deepEqual(wish(said, { rest: true }), { do: 'rest' }, said);
    assert.notEqual(wish(said)?.do, 'rest', `${said}, without such a list`);
  }
  // What only begins like that is something else, and so is the end of a message for somebody.
  for (const said of ['next week', 'the other login page', 'more tests for the login page', 'what else did the gmail one say', 'the rest of the login page is broken', 'who needs me']) assert.notEqual(wish(said, { rest: true })?.do, 'rest', said);
  const to = wish('tell login to fix the header and the rest', { rest: true });
  assert.deepEqual(to?.do === 'send' && to.text, 'fix the header and the rest');
});

test('One thread is found by its title, its project, its app or how it stands', () => {
  const key = (said: string, those: 'threads' | 'every' = 'threads') => fits(said, { ...around, ...withOld })[those].map((x) => x.key);
  assert.deepEqual(key('the login one'), ['login']); // the one from earlier is over
  assert.deepEqual(key('the login one', 'every'), ['login', 'oldlogin']);
  assert.deepEqual(key('the one that is fixing the login'), ['login']);
  assert.deepEqual(key('gmail'), ['gmail']);
  assert.deepEqual(key('the orchad gmail thread'), ['gmail']);
  assert.deepEqual(key('codex in harbor app'), ['signup']);
  assert.deepEqual(key('auth'), ['auth']);
  assert.deepEqual(key('the grok agent'), ['node']);
  assert.deepEqual(key('the one that is waiting'), ['signup']);
  assert.deepEqual(key('the one that failed'), ['deploy']);
  assert.deepEqual(key('Login page colors'), ['oldlogin']);
  assert.deepEqual(key('orchad'), ['gmail', 'prices']);
  assert.deepEqual(key('the billing one'), []);
  assert.deepEqual(key('the one'), []);
  assert.deepEqual(fits('it', { ...around, about: ['auth'] }), { threads: [threads[4]], every: [threads[4]], named: false, sure: true });
  // Endings make no other word of it.
  for (const said of ['the pages', 'the fixed one', 'the logins']) assert.ok(key(said).includes('login'), said);
  // Nothing was guessed for these. It was for the ones that are only like a word of a name, and for the bare name of an app.
  for (const said of ['the login one', 'gmail', 'the codex agent in harbor app', 'the grok one', 'the one that failed', 'harbor', 'Login page colors', 'upgrades']) assert.equal(fits(said, { ...around, ...withOld }).sure, true, said);
  for (const said of ['auth', 'gmial', 'orchad', 'grok', 'codex', 'the billing one']) assert.equal(fits(said, { ...around, ...withOld }).sure, false, said);
  assert.equal(fits('it', { ...around, about: ['auth'], guess: true }).sure, false);
});
test('A message goes to the one that is meant, in the words that were said', () => {
  assert.deepEqual(wish('Tell the one that is fixing the login to also add a test'), { do: 'send', thread: 'login', text: 'also add a test', unsure: true });
  assert.deepEqual(wish('tell gmail: stop at 50 and show me the list'), { do: 'send', thread: 'gmail', text: 'stop at 50 and show me the list', unsure: true });
  assert.deepEqual(wish('Can you please ask the authentication thread to use the partner’s sandbox?'), { do: 'send', thread: 'auth', text: 'use the partner’s sandbox?' });
  assert.deepEqual(wish('let the prices agent know that the design is approved'), { do: 'send', thread: 'prices', text: 'the design is approved' });
  // The name has a "to" in it as well.
  assert.deepEqual(wish('tell the upgrade to node 24 to run the tests'), { do: 'send', thread: 'node', text: 'run the tests', unsure: true });
  assert.deepEqual(wish('tell the login agent to fix the login page to be blue'), { do: 'send', thread: 'login', text: 'fix the login page to be blue' });
  assert.deepEqual(wish('tell it to go on', { about: ['prices'] }), { do: 'send', thread: 'prices', text: 'go on' });
  // Word for word: its own capitals and marks, spaces, quotes and lines, and its own end. Only what comes before it is not a part of it.
  assert.deepEqual(wish('tell login to rename getUser() to fetchUser(), please'), { do: 'send', thread: 'login', text: 'rename getUser() to fetchUser(), please' });
  assert.deepEqual(wish('tell login to npm test'), { do: 'send', thread: 'login', text: 'npm test' });
  assert.deepEqual(wish('ok, please tell login to print the word now'), { do: 'send', thread: 'login', text: 'print the word now' });
  assert.deepEqual(wish('  please   tell the  login\nagent:  do this:\n\n  1. run  “npm  ci”\n\t2. it’s ‘done’ \n'), { do: 'send', thread: 'login', text: 'do this:\n\n  1. run  “npm  ci”\n\t2. it’s ‘done’', unsure: true });
});
test('It asks when more than one fits, and leaves alone what it does not know', () => {
  assert.deepEqual(wish('tell orchad to push'), { do: 'which', threads: ['gmail', 'prices'], then: { do: 'send', text: 'push' } });
  // One that is over can be meant as well: it is told what comes next. To stop, only the ones that are not.
  assert.deepEqual(wish('tell login to push', withOld), { do: 'which', threads: ['login', 'oldlogin'], then: { do: 'send', text: 'push' } });
  assert.deepEqual(wish('stop the login one', withOld), { do: 'stop', threads: ['login'] });
  assert.deepEqual(wish('open the login one', withOld), { do: 'open', thread: 'login' });
  assert.deepEqual(wish('stop harbor'), { do: 'which', threads: ['login', 'signup'], then: { do: 'stop' } });
  assert.deepEqual(wish('open orchad'), { do: 'which', threads: ['gmail', 'prices'], then: { do: 'open' } });
  for (const said of ['tell the billing one to push', 'tell all of them to push', 'tell it to push', 'what should I work on next?', 'summarize the login thread', 'make it night', 'why is the build red', 'how do I tell git to ignore a file', 'I think the login page is ugly', 'can you compare login and gmail', 'write a poem']) assert.equal(wish(said), null, said);
});
test('Open, stop and the last words', () => {
  assert.deepEqual(wish('open the login one'), { do: 'open', thread: 'login' });
  assert.deepEqual(wish('take me to the gmail label check'), { do: 'open', thread: 'gmail' });
  assert.deepEqual(wish('where is the deploy?'), { do: 'open', thread: 'deploy' });
  assert.deepEqual(wish('stop the login one'), { do: 'stop', threads: ['login'] });
  assert.deepEqual(wish('stop it', { about: ['auth'] }), { do: 'stop', threads: ['auth'] });
  assert.deepEqual(wish('stop', { about: ['auth'] }), { do: 'stop', threads: ['auth'], unsure: true });
  assert.equal(wish('stop'), null);
  assert.deepEqual(wish('stop everything'), { do: 'stop', threads: ['login', 'gmail', 'prices', 'auth'] });
  assert.deepEqual(wish('What did the gmail thread say?'), { do: 'said', thread: 'gmail' });
  assert.deepEqual(wish('what does the sign-up one need'), { do: 'said', thread: 'signup' });
  assert.deepEqual(wish('show me the last message from auth'), { do: 'said', thread: 'auth' });
});
test('Something new begins in a project that is known, in the app that was named', () => {
  assert.deepEqual(wish('Start a Claude in Orchard to fix the footer links'), { do: 'start', app: 'Claude Code', project: 'Orchard', text: 'fix the footer links' });
  assert.deepEqual(wish('start a new agent in harbor app: write the release notes'), { do: 'start', app: '', project: 'Harbor App', text: 'write the release notes' });
  assert.deepEqual(wish('launch codex on tide api to add rate limits'), { do: 'start', app: 'Codex', project: 'Tide API', text: 'add rate limits' });
  assert.deepEqual(wish('Please start codex in Orchard to npm run  build,\nthen tell me now'), { do: 'start', app: 'Codex', project: 'Orchard', text: 'npm run  build,\nthen tell me now', unsure: true });
  // With the "the" that is its own, or yours. When there is one of each, nobody can say which.
  assert.deepEqual(wish('start codex in the harbor app to test'), { do: 'start', app: 'Codex', project: 'Harbor App', text: 'test' });
  assert.deepEqual(wish('start codex in The Shop to test', { projects: ['The Shop', 'Harbor'] }), { do: 'start', app: 'Codex', project: 'The Shop', text: 'test' });
  assert.equal(wish('start codex in The Shop to test', { projects: ['The Shop', 'Shop'] }), null);
  assert.equal(wish('start a claude in Storefront to fix the footer'), null);
  assert.equal(wish('start a zebra in Orchard to fix the footer'), null);
});
test('A pick among the ones it asked about opens it, and small talk costs nothing', () => {
  assert.deepEqual(wish('the prices page', { about: ['gmail', 'prices'] }), { do: 'open', thread: 'prices' });
  assert.deepEqual(wish('Gmail label check'), { do: 'open', thread: 'gmail' });
  assert.deepEqual(wish('Hi'), { do: 'hello' });
  assert.deepEqual(wish('thanks!'), { do: 'thanks' });
  assert.deepEqual(wish('What can you do?'), { do: 'help' });
  assert.equal(wish(''), null);
});

test('A sentence that can also mean something else is shown first', () => {
  const unsure: [string, string, string][] = [
    ['Have the login guy double check mobile', 'login', 'double check mobile'], ['have login run the tests', 'login', 'run the tests'], ['get login to push', 'login', 'push'],
    ['login: also add a test for the empty case', 'login', 'also add a test for the empty case'], ['the gmail one: stop at 50', 'gmail', 'stop at 50'],
  ];
  for (const [said, thread, text] of unsure) assert.deepEqual(wish(said), { do: 'send', thread, text, unsure: true }, said);
  assert.deepEqual(wish('have it push', { about: ['auth'] }), { do: 'send', thread: 'auth', text: 'push', unsure: true });
  // What was meant is guessed: a word is only like the name, an app is named and no thread, or an AI said what "it" is.
  for (const [said, thread, text] of [['tell auth to push', 'auth', 'push'], ['tell the gmial one to push', 'gmail', 'push'], ['ask grok to look at it', 'node', 'look at it']]) assert.deepEqual(wish(said), { do: 'send', thread, text, unsure: true }, said);
  assert.deepEqual(wish('start a claude in orchad to fix the footer'), { do: 'start', app: 'Claude Code', project: 'Orchard', text: 'fix the footer', unsure: true });
  assert.deepEqual(wish('stop', { about: ['auth'], guess: true }), { do: 'stop', threads: ['auth'], unsure: true });
  assert.deepEqual(wish('tell it to push', { about: ['auth'], guess: true }), { do: 'send', thread: 'auth', text: 'push', unsure: true });
  // Of several you pick it yourself. What else is not sure stays so after that.
  assert.deepEqual(wish('tell orchad to push', { guess: true }), { do: 'which', threads: ['gmail', 'prices'], then: { do: 'send', text: 'push' } });
  assert.deepEqual(wish('get orchad to push'), { do: 'which', threads: ['gmail', 'prices'], then: { do: 'send', text: 'push', unsure: true } });
  assert.deepEqual([onto({ do: 'send', text: 'push', unsure: true }, 'gmail'), onto({ do: 'stop', unsure: true }, 'gmail'), onto({ do: 'stop' }, 'gmail'), onto({ do: 'open' }, 'gmail')], [{ do: 'send', text: 'push', unsure: true, thread: 'gmail' }, { do: 'stop', threads: ['gmail'], unsure: true }, { do: 'stop', threads: ['gmail'] }, { do: 'open', thread: 'gmail' }]);
  // A question is no order, unless it asks for one.
  assert.deepEqual(wish('stop the login one?'), { do: 'stop', threads: ['login'], unsure: true });
  assert.deepEqual(wish('stop everything?'), { do: 'stop', threads: ['login', 'gmail', 'prices', 'auth'], unsure: true });
  assert.deepEqual(wish('Can you stop the login one?'), { do: 'stop', threads: ['login'] });
  assert.deepEqual(wish('start a claude in Orchard to fix the footer?'), { do: 'start', app: 'Claude Code', project: 'Orchard', text: 'fix the footer?', unsure: true });
  assert.deepEqual(wish('could you start a claude in Orchard to fix the footer?'), { do: 'start', app: 'Claude Code', project: 'Orchard', text: 'fix the footer?' });
});
test('It does nothing by itself when a sentence only looks like an order', () => {
  const harbor = { threads: [t('blue', 'Switch to blue', 'Harbor', 'Claude Code'), t('tests', 'Tests', 'Harbor', 'Codex')] };
  for (const said of ['Can Harbor avoid shipping the update?', 'Why did Harbor stop?', 'Harbor should be done by now', 'did Harbor stop', 'do not stop the tests', "don't tell the tests to push"]) assert.equal(wish(said, harbor), null, said);
  // The first "to" is where the message begins, also when a later one would fit one thread only.
  assert.deepEqual(wish('Tell Harbor to switch to green', harbor), { do: 'which', threads: ['blue', 'tests'], then: { do: 'send', text: 'switch to green' } });
  assert.deepEqual(wish('tell the switch to blue to wait', harbor), { do: 'send', thread: 'blue', text: 'wait', unsure: true });
  // "Not" is no part of a name. (There is a "Login page" in "Field Notes".)
  for (const said of ['tell login not to push', 'tell login never to push', 'stop login unless it is done', 'tell nobody but login to push', 'open login if it failed']) assert.equal(wish(said), null, said);
  assert.deepEqual(wish('tell login to never push unless I say so'), { do: 'send', thread: 'login', text: 'never push unless I say so', unsure: true });
  // What follows "that" can say who is meant.
  assert.equal(wish('tell the login one that is at work on the header to push'), null);
  assert.deepEqual(wish('tell login that the build is ready to ship'), { do: 'send', thread: 'login', text: 'the build is ready to ship', unsure: true });
  for (const said of ['have login fix the header', 'have a look at login', 'have you seen login', 'have login', 'let login push', 'make the login page blue', 'login should push', 'note: the login page is broken', 'text on the login page: too small', 'open codex in Orchard to see it']) assert.equal(wish(said), null, said);
});
test('What is asked of this bot is no message for an agent', () => {
  for (const said of ['Tell me what Login has to say', 'tell me which login agents need to be approved', 'tell me the login threads that failed', 'can you tell what login has to do', 'tell us the gmail one to watch', 'ask who needs to be told', 'let me know when login has to push', 'show me what login has to do'])
    assert.ok(!wish(said) || wish(said)!.do === 'open', said);
  // It says something about it, or asks it for something, and the message does not begin after that "to".
  for (const said of ['ask login what to do next', 'ask login who to talk to', 'tell login which branch to use', 'tell login the page has to load faster', 'tell login the page needs to load faster', 'tell login we have to push', 'tell login it has to push', 'tell login you have to push', 'ask login for work to do', 'let login know when gmail is done', 'let login know if gmail fails', 'let login know what to do'])
    assert.equal(wish(said), null, said);
  // "Stop" with something one does is for whoever does it, and most often for this bot. (A title can begin like that.)
  for (const said of ['Stop asking me about Signup', 'stop waiting for signup', 'stop pushing', 'stop telling me about gmail', 'stop running agents']) assert.equal(wish(said), null, said);
  assert.deepEqual(wish('stop working on the login page'), { do: 'stop', threads: ['login'], unsure: true });
  assert.deepEqual(wish('stop billing', { threads: [t('b', 'Billing', 'Shop', 'Codex')] }), { do: 'stop', threads: ['b'], unsure: true });
  assert.deepEqual(wish('stop drawing the map', { threads: [t('map', 'Drawing the map', 'Tide API', 'Codex')] }), { do: 'stop', threads: ['map'], unsure: true });
  for (const said of ['Stop it now.', 'stop it, please!', 'stop it right now']) assert.deepEqual(wish(said, { about: ['login'] }), { do: 'stop', threads: ['login'] }, said);
  // How one stands is not enough to be meant.
  for (const said of ['Stop asking me', 'stop waiting', 'stop running', 'stop failing', 'stop login from pushing', 'stop the login agent from deploying']) assert.equal(wish(said), null, said);
  assert.deepEqual(wish('stop the one that is waiting'), { do: 'stop', threads: ['signup'], unsure: true });
  assert.deepEqual(wish('tell the one that failed to try again'), { do: 'send', thread: 'deploy', text: 'try again', unsure: true });
  for (const [said, thread] of [['tell the agent for the partner API to push', 'auth'], ['tell the thread about prices to push', 'prices'], ['message the one who is working on the prices page to push', 'prices'], ['tell the upgrade to push', 'node']]) assert.deepEqual({ ...wish(said), unsure: 0 }, { do: 'send', thread, text: 'push', unsure: 0 }, said);
});
test('What follows "that" can say who is meant, and then the message begins later', () => {
  // (The last one that was spoken of is Gmail. That is not the one that failed.)
  const gmail = { about: ['gmail'] };
  for (const [said, text] of [['Tell the one that just failed to retry', 'retry'], ['tell the one that failed to retry', 'retry'], ["tell the one that's failed to try again", 'try again']]) assert.deepEqual(wish(said, gmail), { do: 'send', thread: 'deploy', text, unsure: true }, said);
  // After which "to"? And who is it, and what is to be said?
  for (const said of ['Tell the agent that failed to fix the header to retry', 'tell the one who failed to build to retry', 'tell the one that broke to retry', 'tell the login one that just stopped to go on', 'tell the one that failed', 'tell login that failed']) assert.equal(wish(said, gmail), null, said);
  for (const [said, thread, text] of [['tell it that the tests failed', 'gmail', 'the tests failed'], ['tell the agent that it should push', 'gmail', 'it should push'], ['tell login that tests fail on Safari', 'login', 'tests fail on Safari'], ['tell login that tests fail to load', 'login', 'tests fail to load']]) assert.deepEqual({ ...wish(said, gmail), unsure: 0 }, { do: 'send', thread, text, unsure: 0 }, said);
  assert.deepEqual(wish('tell the agent that Safari is broken', gmail), { do: 'send', thread: 'gmail', text: 'Safari is broken', unsure: true });
});
test('One that was stopped or cut off is not a finished one', () => {
  const cut = { threads: [t('cut', 'Tide curve', 'Tide API', 'Codex'), t('done', 'Release notes', 'Field Notes', 'OpenCode', '', 'done')] };
  Object.assign(cut.threads[0], { standing: 'done', cut: true });
  assert.deepEqual(wish('tell the finished one to push', cut), { do: 'send', thread: 'done', text: 'push', unsure: true });
  assert.deepEqual(wish('tell the one that was stopped to go on', cut), { do: 'send', thread: 'cut', text: 'go on', unsure: true });
  assert.deepEqual(wish('open the finished one', cut), { do: 'open', thread: 'done' });
});
test('What an AI spoke of stays a guess for as long as it is called "it"', () => {
  const it = { about: ['login'], guess: true };
  assert.deepEqual(wish('what did it say?', it), { do: 'said', thread: 'login', guess: true });
  assert.deepEqual(wish('open it', it), { do: 'open', thread: 'login', guess: true });
  assert.deepEqual(wish('what did the login one say?', it), { do: 'said', thread: 'login' });
});
test('A project keeps the "project" in its name', () => {
  const shops = { projects: ['Shop', 'Shop Project'] };
  assert.deepEqual(wish('start codex in Shop Project to deploy', shops), { do: 'start', app: 'Codex', project: 'Shop Project', text: 'deploy' });
  assert.deepEqual(wish('start codex in Shop to deploy', shops), { do: 'start', app: 'Codex', project: 'Shop', text: 'deploy' });
  // (That can be either.)
  assert.deepEqual(wish('start codex in the shop project to deploy', shops), { do: 'start', app: 'Codex', project: 'Shop Project', text: 'deploy', unsure: true });
  assert.deepEqual(wish('start codex in the Shop project to deploy', { projects: ['Shop'] }), { do: 'start', app: 'Codex', project: 'Shop', text: 'deploy' });
});
test('Two orders in one sentence are not passed on as one message', () => {
  for (const said of ['Tell Login to wait, then send Gmail: deploy', 'tell login to wait and switch to gmail', 'Tell Login to wait and tell Payments to deploy', 'tell login to wait. Then ask Payments to deploy', 'tell login to add a test and notify Payments that it is done', 'start an agent in Harbor to test, then tell Payments to deploy']) assert.equal(wish(said), null, said);
  for (const text of ['add a test and tell me when it is done', 'show an error and ask the user to sign in again', 'add a test and ask the server to return 404', 'add a test, then send the results to the user', 'fix the footer and let the user know']) assert.deepEqual(wish(`tell login to ${text}`), { do: 'send', thread: 'login', text, unsure: true }, text);

  for (const said of ['Start a new agent in Harbor to test, then tell Login to deploy', 'start an agent in harbor to test and stop gmail', 'start an agent in harbor to test and another in Orchard to fix the footer', 'start an agent in harbor to test and one in Orchard to fix the footer', 'Tell Login to wait and stop everything', 'tell login to wait and the others to push',
    'tell login to push but tell gmail to wait', 'tell login to push tell gmail to wait', 'tell login to push stop gmail', 'tell login to push and gmail not to', 'tell login to push\ntell gmail to wait', 'tell login to push\ngmail: wait', 'tell login to push\nstop everything', 'tell login to push. Who needs me? Thanks', 'tell login to push - gmail to wait'])
    assert.equal(wish(said), null, said);
  for (const said of ['tell login to push and gmail to wait', 'tell login to push, and tell gmail to wait', 'have login push, and tell gmail not to deploy', 'tell login to push. Stop gmail.', 'tell login to push. Who needs me?', 'tell login to push and then open the prices page', 'tell login to push, then start a claude in Orchard to fix the footer'])
    assert.equal(wish(said), null, said);
  for (const text of ['fix the header and then start the server', 'commit and push', 'fix the header, and show me the result', 'look at it. Then push.', 'add a test and a note', 'get everything to pass and commit', 'fix the header and everything to do with it', 'do this:\n1. push\n2. deploy', 'stop at 50, then ask me']) assert.deepEqual({ ...wish(`tell login to ${text}`), unsure: 0 }, { do: 'send', thread: 'login', text, unsure: 0 }, text);
});
test('Only a short order that can mean nothing else is done at once', () => {
  const does = (w: ReturnType<typeof wishOf>) => (!w ? 'AI' : w.do === 'list' || w.do === 'open' || w.do === 'said' ? w.do : 'unsure' in w && w.unsure || w.do === 'which' && 'unsure' in w.then && w.then.unsure ? 'shown' : 'at once');
  const around = { projects: ['Shop', 'Shop Project API', 'Shop Project UI', 'Mail'], about: ['gmail'], threads: [t('login', 'Fix Login tests', 'Shop', 'Codex', '', 'error'), t('signup', 'Signup', 'Shop', 'Codex', '', 'ask'), t('twice', 'Fix cart asking twice', 'Shop', 'Codex'), t('gmail', 'Gmail check', 'Mail', 'Claude Code')] };
  for (const said of ['tell login to push', 'Tell the login one to push.', 'please tell the login agent to add a test', 'tell it to push', 'tell that one to go back to work', 'tell the Mail agent to push', 'tell login to fix the stop button', 'tell login to fix the error message on the login page', 'ask login: is it done?', 'can you tell login to push?', 'tell gmail: run it once more', 'ask login to look at issue 42 and close it', 'tell login to fix the header and add a test', 'tell login to run the tests, fix what fails and push', 'tell login that the page is broken',
    'let login know that the tests are red', 'say to gmail: go on', 'tell login to ask gmail for the list', 'stop the signup agent now', 'stop the login one', 'stop it, please', 'start codex in Shop to run the tests', 'start a new agent in the Mail project: write the notes', 'start codex in Shop Project API to run the tests']) assert.equal(does(wish(said, around)), 'at once', said);
  // How one stands is no part of a name, "that" and a name behind it are no order for the one before, and a name alone behind "stop" can be about the thing itself.
  const more = { ...around, threads: [t('login', 'Fix failing Login tests', 'Shop', 'Codex', '', 'error'), t('note', 'Fix notifications', 'Signup', 'Codex'), t('gmail', 'Gmail check', 'Mail', 'Claude Code')] };
  for (const said of ['Tell Login tests failed to deploy', 'tell failing login tests to deploy', 'Tell Login tests need to pass to deploy', 'Tell that to Login', 'Tell it to Login', 'tell this to the login one', 'tell it to Codex', 'Stop Signup notifications', 'Stop notifications', 'cancel notifications', 'stop Login', 'stop', 'stop that', 'Tell Login to deploy?', 'tell the login thread in Shop to push']) assert.notEqual(does(wish(said, more)), 'at once', said);
  // It is taken back in the same breath, or somebody else is told something, with any sign in between.
  for (const said of ['Tell Login to deploy. Wait, don’t.', "Tell Login to deploy, wait, don't", 'tell login to push, no', 'tell login to push no wait', 'tell login to push actually no', 'tell login to push? no', 'tell login to push… not yet', 'tell login to push, sorry, gmail', 'tell login to push (not yet)', 'Start Codex in Shop to build. Ignore that.', 'start codex in Shop to build, then forget it', 'Tell Login to push—tell Gmail to wait', 'tell login to push – gmail waits', 'tell login to push; gmail waits']) assert.notEqual(does(wish(said, more)), 'at once', said);
  // Who is meant is not only a name, or the message has more in it than one thing for one agent, whether that other one is known here or not.
  for (const said of ['Tell Login that tests failed to deploy', 'Tell the one that I stopped to retry', 'tell the login agent that I stopped to retry', 'Stop asking me about Signup', 'stop the one that waits', 'tell the failed one to retry', 'Tell Login to wait and stop the Payments agent', 'Tell Login to wait and Payments to deploy', "Tell Login to deploy, but don't send this until I say yes", 'tell login to deploy. Never mind', 'tell login to deploy when I say so', "tell login to deploy, don't send it yet", 'tell login to push\nand to deploy',
    `tell login to ${'read all of it '.repeat(30)}`, 'tell login to push, everyone else can wait', 'start codex in Shop to deploy and stop the Payments agent', 'start codex in Shop Project to run the tests', 'start codex in the Shop Project to run the tests', 'start codex in Shop to deploy, but not before I say so']) assert.notEqual(does(wish(said, around)), 'at once', said);
  // Of several you pick it yourself, and then nothing is left to ask about who it is. What is to be said can still be more than one thing.
  assert.deepEqual([does(wish('tell shop to push', around)), does(wish('tell shop to push and stop the Payments agent', around)), does(wish('tell shop that tests failed to deploy', around))], ['at once', 'shown', 'shown']);
});
test('Whether something for the city was asked for can be told', () => {
  assert.deepEqual([wasSaid('make it night', 'switch the city to night please'), wasSaid('make it rain', 'let it be raining'), wasSaid('go to Harbor App', 'fly to harbor'), wasSaid('make it night', 'it is too bright'), wasSaid('show the map', 'show me what is new'), wasSaid('make it night', 'What happened last night?') || wasSaid('make it night', 'Can you tell me what happened last night?'), wasSaid('make it night', 'can you make it night?')], [true, true, true, false, false, false, true]);
  // Not when something was said against it.
  for (const said of ["Don't make it rain", 'please do not make it rain', 'no more rain', 'stop the rain', 'I never asked for rain']) assert.equal(wasSaid('make it rain', said), false, said);
});
test('A very long message takes no time to understand', () => {
  const many = Array.from({ length: 160 }, (_, i) => t(`k${i}`, `Some long title number ${i} about what somebody asked for in the ${i % 7} place`, 'Harbor App', 'Claude Code')), began = performance.now();
  for (const [text, times] of [['ask what is missing. ', 380], ['start it in one and stop it. ', 270], ['fix the header and then check the page, and ', 180], ['x to y for z: ', 570]] as const) wish(`tell gmail to ${text.repeat(times)}`, { threads: [...threads, ...many] });
  assert.ok(performance.now() - began < 2000, `${Math.round(performance.now() - began)} ms`);
});

/** Threads whose titles say something of themselves: with these a sentence about one can look like an order for another. */
const TITLES: Thread[] = [t('a', 'Login', 'Shop', 'Claude Code'), t('b', 'Login tests fail on CI', 'Shop', 'Claude Code'), t('c', 'Investigate build logs', 'Mail', 'Codex'), t('d', 'API unable to start', 'Harbor App', 'Codex'), t('e', 'Users need invoices', 'Field Notes', 'Claude Code'), t('f', 'Push notifications', 'Signup', 'Codex'), t('g', 'Page redirect to dashboard', 'Signup', 'Codex'), t('h', 'Gmail label check', 'Orchard', 'Claude Code')];
const said = (what: string, about: string[] = []) => wishOf(what, { threads: TITLES, projects: [...new Set(TITLES.map((x) => x.project))], starters: ['Local IDE', 'Codex'], about });
/** What is done with it now, without asking. */
const now = (what: string, about?: string[]) => { const w = said(what, about); return w && ['send', 'stop', 'start'].includes(w.do) && !('unsure' in w) ? w : null; };
const partsOf = (title: string) => { const all = title.split(' '); return all.flatMap((_, i) => all.slice(i).map((_, n) => all.slice(i, i + n + 1).join(' '))); };

test('What is only said of something never goes out as a shorter order', () => {
  const tails = ['fail to deploy', 'failed to build', 'is unable to push', 'unable to push', 'are ready to deploy', 'needs to restart', 'need to restart', 'is about to crash', 'refuses to start', 'forgot to commit', 'link to the docs is dead', 'redirect to the start is broken', 'push to main is blocked', 'time to deploy', 'is due to expire', 'tries to open a port', 'had to restart', 'likely to fail', 'slow to load', 'upgrade to node 24 is done', 'access to the store is gone', 'good to go', 'nothing to do', 'is to deploy'];
  for (const name of ['Login', 'the login one', 'the gmail label check']) for (const part of ['', ...TITLES.flatMap((x) => partsOf(x.title))]) for (const tail of tails) for (const [how, end] of [[`Tell ${name}`, ''], [`Tell ${name} that`, ''], [`Let ${name} know`, '']]) {
    const rest = `${part} ${tail}${end}`.trim(), w = now(`${how} ${rest}`);
    assert.ok(!w || w.do === 'send' && (w.text === rest || `to ${w.text}` === rest), `${how} ${rest} => ${JSON.stringify(w)}`);
  }
});
test('What is taken back, or is for one more, is asked about, however it is put', () => {
  const orders = ['tell login to deploy', 'tell the gmail one to add a test', 'start codex in Shop to deploy', 'start codex in Mail: build it', 'let login know the tests are green', 'tell login that the key is new', 'reply to login: deploy', 'tell it to push', 'stop it'];
  const backs = ['cancel that', 'cancel', 'no', 'no wait', 'wait', 'oh no', 'nope', 'never mind', 'not now', 'not yet', 'not that one', 'not today', 'stop that', 'scratch that', 'undo that', 'ignore that', 'forget it', 'actually no', "don't", 'do not', 'hold on', 'hold that', 'just kidding', 'jk', 'my mistake', 'wrong thread', 'I mean gmail', 'sorry gmail', 'make that gmail', 'or not', 'maybe later', 'unless it is broken', 'until I say so', 'when I say so', 'but ask me first', 'leave it', 'scrap that', 'whoops', 'and tell gmail to wait', 'and gmail to wait', 'or gmail', 'and gmail', 'not gmail', 'rather gmail', 'and stop gmail'];
  assert.ok(orders.every((o) => now(o, ['a'])));
  for (const order of orders) for (const back of backs) for (const s of [' ', ', ', '. ', ' - ', '; ', ' (', '\n']) assert.equal(now(`${order}${s}${back}${s === ' (' ? ')' : ''}`, ['a']), null, `${order}${s}${back}`);
});
test('What sounds like a doubt is asked about, wherever it stands', () => {
  for (const said of ['Start Codex in Shop to deploy (cancel that please)', 'Can you start Codex in Shop to deploy, or is that too risky?', 'Tell login to deploy (hold off for now)', 'tell login to deploy hold off for now', 'tell login to deploy, not right now', 'tell login to deploy or maybe just test locally', 'tell login to deploy, or maybe just test locally', 'tell login to write the mail without sending it yet', 'tell login to deploy, perhaps to staging', 'tell login to deploy, cancel it thanks', 'tell login to maybe deploy', 'tell login to deploy, too early?', 'start codex in Shop to deploy, not just yet', 'tell login to deploy [never mind please]', 'tell login to push, please cancel this now', 'Start Codex in Shop to deploy (I take that back)', 'tell login to deploy, I take it back', 'tell login to deploy. Take that back.']) assert.equal(now(said), null, said);
});
test('A part of a name can be the beginning of what is said of something else', () => {
  const ci = [t('a', 'Login', 'Shop', 'Claude Code'), t('b', 'Login tests take forever on CI', 'Shop', 'Claude Code'), t('c', 'Fix the cart page: totals are off', 'Mail', 'Codex')], does = (what: string, of = ci) => { const w = wishOf(what, { threads: of, projects: ['Shop', 'Mail'], starters: ['Codex'], about: [] }); return w?.do === 'send' && !w.unsure ? [w.thread, w.text] : null; };
  for (const said of ['Tell Login tests take forever to run', 'tell Login tests to run', 'ask login tests take to finish', 'tell the cart page totals to add up', 'tell page totals are to match']) assert.equal(does(said), null, said);
  // One word of it, the whole of it, how it ends, or with a word behind it that only a name has.
  for (const [name, key] of [['cart', 'c'], ['the cart page', 'c'], ['cart page', 'c'], ['fix the cart page', 'c'], ['the login tests one', 'b'], ['the forever on CI agent', 'b'], ['Mail', 'c']]) assert.deepEqual(does(`tell ${name} to push`), [key, 'push'], name);
  // Also the end of one, or the whole of it, when that begins with all of what another one is called.
  const more = [...ci, t('d', 'Investigate why Login builds take forever — CI', 'Shop', 'Codex')];
  for (const said of ['Tell Login builds take forever to deploy', 'tell Login tests take forever on CI to push']) assert.equal(does(said, more), null, said);
  assert.deepEqual(does('tell the login builds one to push', more), ['d', 'push']);
  assert.deepEqual([does('Tell Login builds take forever to deploy', [t('a', 'Login builds take forever', 'Login', 'Codex')]), does('Tell the login builds one to deploy', [t('a', 'Login builds take forever', 'Login', 'Codex')]), does('tell Shop launch to push', [t('a', 'Shop launch', 'Shop', 'Codex')])], [null, ['a', 'deploy'], ['a', 'push']]);
});
test('To stop is for an agent, and not for what it works on', () => {
  for (const x of TITLES) for (const part of partsOf(x.title)) for (const thing of ['', ' job', ' build', ' server', ' task', ' deploy', ' tests', ' notifications', ' run']) for (const the of ['', 'the ']) assert.equal(now(`Stop ${the}${part}${thing}`), null, `${the}${part}${thing}`);
  for (const one of ['one', 'agent', 'thread', 'session', 'chat']) assert.deepEqual(now(`stop the build logs ${one}`), { do: 'stop', threads: ['c'] });
});
test('"It" for somebody goes to nobody before you said yes', () => {
  for (const to of [...TITLES.flatMap((x) => [...x.title.startsWith('Push') || x.title.startsWith('Investigate') ? [] : [x.title.split(' ')[0]], x.title, `the ${x.title.split(' ')[0]} one`, x.project, x.app]), 'Cursor', 'the others', 'everyone', 'staging']) for (const end of ['', ' please', ' too', ' as well', ', please', ' now', ' instead', '!']) for (const it of ['it', 'that', 'that one']) {
    // ("Tell it to push" is an order, also with a thread of that name there.)
    assert.equal(now(`Tell ${it} to ${to}${end}`, ['h']), null, `${it} to ${to}${end}`);
  }
  assert.deepEqual(now('tell it to deploy now', ['h']), { do: 'send', thread: 'h', text: 'deploy now' });
});
test('What people tell an agent every day goes at once', () => {
  for (const what of ['push', 'commit and push', 'run the tests and fix what fails', 'keep going', 'stop and wait', 'wait for me', 'npm run build', 'look at README.md', 'make sure the tests pass', 'not break the footer', 'also add a test', 'ignore the warnings', 'use option two', 'do that again', 'fix the stop button', 'tell me when it is done', 'change it back', 'be done by noon', 'please open a pull request', 'say it in simpler words']) for (const name of ['the gmail one', 'Gmail label check', 'login']) assert.deepEqual(now(`tell ${name} to ${what}`), { do: 'send', thread: /gmail/i.test(name) ? 'h' : 'a', text: what }, `${name} to ${what}`);
  // (An agent in a project, told what is so: the rules know whom that is for, and show it.)
  assert.deepEqual(said('Tell the Gmail agent in Orchard that tests are ready to run'), { do: 'send', thread: 'h', text: 'tests are ready to run', unsure: true });
});
