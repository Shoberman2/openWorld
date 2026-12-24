import assert from 'node:assert/strict';
import test from 'node:test';
import { nameKey } from './names.ts';
import { commandStep, plainStep, plainTitle, taskName, toolStep } from './steps.ts';

test('a command is told by its kind and never quoted', () => {
  for (const [command, words] of [
    ['npm test', 'Running the tests'], ['cd app && npm run test:unit 2>&1 | tail -5', 'Running the tests'], ['npx vitest run', 'Running the tests'], ['node --import tsx --test a.test.ts', 'Running the tests'],
    ['/bin/zsh -lc "npx tsc --noEmit"', 'Checking the code'], ['pnpm lint', 'Checking the code'], ['npm run build', 'Building it'], ['CI=1 npm ci', 'Installing packages'],
    ['git add -A && git commit -m "test the build"', 'Saving the changes'], ['git push origin main', 'Pushing the changes'], ['git diff --stat', 'Looking over the changes'],
    ['rg "npm test" src', 'Looking through the files'], ['cat build.log', 'Looking through the files'], ['cat test && ls build', 'Looking through the files'], ['cargo test', 'Running the tests'], ['curl -H "Authorization: Bearer hunter2" https://x.test', 'Checking a page'],
    ['PGPASSWORD=hunter2 psql -h db', 'Running a command'], ['', 'Running a command'],
  ]) { assert.equal(commandStep(command), words, command); assert.doesNotMatch(commandStep(command), /hunter2/); }
});

test('tools of every app and the last step of a chat read the same', () => {
  assert.equal(toolStep('Edit', { file_path: '/Users/me/secret-client/src/cart.ts' }), 'Editing cart.ts');
  assert.equal(toolStep('read_file', { target_file: 'a/b.ts' }), 'Reading b.ts');
  assert.equal(toolStep('Bash', { command: 'npm test' }), 'Running the tests');
  assert.equal(toolStep('exec', { command: ['/bin/zsh', '-lc', 'npm test'] }), 'Running the tests');
  assert.equal(toolStep('mcp__t3-code__delegate_task'), 'Briefing a helper');
  assert.equal(toolStep('mcp__bank__pay', { amount: 5 }), 'Using a tool');
  assert.equal(plainStep('Running TOKEN=hunter2 npm run deploy'), 'Running a command');
  assert.equal(plainStep('Reading src/cart.ts'), 'Reading cart.ts');
  assert.equal(plainStep('Reading your message'), 'Reading your message');
  assert.equal(plainStep('Searching for "hunter2"'), 'Looking through the files');
  assert.equal(plainStep(null), '');
  for (const step of [commandStep('npm test'), commandStep('x'), toolStep('Edit', { file_path: 'a.ts' }), toolStep('Grep'), toolStep('WebSearch'), toolStep('Odd')]) assert.equal(plainStep(step), step);
});

test('a step is one of a few sentences or a plain file name, whatever was written down', () => {
  for (const [last, words] of [
    ['Reading /Users/me/My Project/config.ts', 'Reading config.ts'], ['Editing C:\\Users\\me\\My Project\\config.ts', 'Editing config.ts'], ['Writing src/a.ts, src/b.ts', 'Editing a.ts'],
    ['Reading https://example.com/file?token=hunter2', 'Searching the web'], ['Reading https://me:hunter2@example.com/notes.txt', 'Searching the web'], ['Reading www.example.com/hunter2.html', 'Searching the web'],
    ['Reading notes?token=hunter2.txt', 'Reading the files'], ['Reading /Users/me/hunter2', 'Reading the files'], ['Editing password hunter2.txt', 'Editing the files'], ['Editing password swordfish.txt', 'Editing the files'], ['Reading example.com', 'Reading the files'], ['Reading src/token.ts', 'Reading the files'], ['Reading jane@example.com', 'Reading the files'], ['Editing src/password-reset.ts', 'Editing password-reset.ts'], ['Reading undefined', 'Reading the files'],
    ['Searching the web for hunter2', 'Searching the web'], ['Looking for **/hunter2', 'Looking through the files'], ['Using bank hunter2', 'Using a tool'], ['Asking you: is hunter2 right?', 'Working on it'], ['hunter2', 'Working on it'], ['Setup failed: /Users/me', 'Working on it'],
    ['Reading your message', 'Reading your message'], ['Thinking', 'Thinking'], ['Editing .env', 'Editing .env'], ['Reading Dockerfile', 'Reading Dockerfile'],
  ]) { assert.equal(plainStep(last), words, last); assert.equal(plainStep(words), words, words); }
  for (const path of ['https://example.com/a.ts?key=hunter2', 'example.com', '/srv/hidden.example.com', '/srv/TOKEN=hunter2.txt', '/data/acme/payroll']) assert.equal(toolStep('Read', { path }), 'Reading the files', path);
});

test('a title is shown in its own words unless it may hold something private', () => {
  for (const title of ['Run TOKEN=hunter2 npm test', 'Log in with password hunter2', 'The API key is hunter', 'Set API_TOKEN: hunter', 'curl -u me:hunter2 the server', 'psql -phunter2', 'deploy --token abc', 'Use sk-ant-api03-hunter2hunter2', 'Try ghp_hunter', 'Send Bearer hunterhunter',
    'Open postgres://me:hunter2@db/shop', 'git clone me:hunter2@host', 'Why does a8f5f167f44f4964e6c998dee827110c fail', 'Read /Users/me/My Project/config.ts', 'Clean ~/Secret Client', 'Open C:\\Secret Client\\a.txt', 'Read /workspace/Secret Client/a.ts', 'Look in /tmp/hunter2',
    'Log in with password swordfish', 'Use the token swordfish', 'My passcode is swordfish', 'Secret: swordfish', 'The PIN is 4821', 'Open /data/acme/payroll', 'Run git status', 'git push origin main', 'Please run `npm test`', 'run python cleanup.py', 'Execute "make deploy"', 'Start it with --verbose', 'npm ci && npm test', 'Why does `rm -r build` hang',
    'Fix https://a.test/x and TOKEN=swordfish', 'Use pass: swordfish', 'pass=swordfish', 'The password for staging is swordfish', 'Use swordfish as the password', 'password of the admin swordfish', 'The password field is swordfish', 'login: swordfish', 'My user name / password swordfish', 'docker compose up', 'Why does "git push origin payroll" fail?', 'go test ./...', 'make deploy', 'node cleanup.mjs', 'python -m http.server', 'tail -f x', 'kill 4821', 'find ./hidden'])
    assert.equal(plainTitle(title), '', title);
  for (const [title, words] of [
    ['Fix src/hidden-client/cart.ts', 'Fix cart.ts'], ['Summarize https://example.com/a?token=hunter2.', 'Summarize a web page.'], ['Compare "https://a.test/x" and (https://b.test/y)', 'Compare "a web page" and (a web page)'],
    ['Check www.example.com', 'Check a web page'], ['Fix https://a.test/?email=u@a.test&token=swordfish', 'Fix a web page'], ['Fix a.test/?email=u@a.test&token=swordfish now', 'Fix a web page now'], ['Fix the example.com header', 'Fix the site header'], ['Is example.com/login?next=1 down?', 'Is a web page down?'], ['Open localhost:3000', 'Open the site'], ['Ping 10.0.0.12', 'Ping the site'],
    ['Write to jane@example.com about it', 'Write to an email address about it'], ['Clean src/acme/payroll', 'Clean payroll'],
    ...['Fix the password reset email', 'Fix the /api/users endpoint', 'Add token refresh', 'Upgrade Node.js to 22', 'Make x/y charts faster', 'Rename @scope/pkg', 'Pin the header', 'Make the map faster', 'Go through the list', 'Find the slow query', 'Fix socket.io reconnects', 'Reduce token usage', 'Style the password field', 'Fix password-reset.ts', 'Pass props to the header', 'Make tests pass', 'Docker setup guide', 'Next steps for the launch', 'Node upgrade', 'Design and/or test', 'Fix the login - again', 'Search for a faster parser', 'Ship 1.0.19', 'Größe ändern'].map((same) => [same, same]),
  ]) assert.equal(plainTitle(title), words, title);
});

test('a task without a name fit to show is "A task" on a tag, and names match in any alphabet', () => {
  assert.deepEqual(['Fix signup', 'Log in with password swordfish'].map(taskName), ['Fix signup', 'A task']);
  assert.equal(nameKey('Shop-API'), nameKey('shop api'));
  assert.equal(new Set(['日本-app', '한국-app', 'app', '日本', '***', '...'].map(nameKey)).size, 6);
});
