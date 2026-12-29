import test from 'node:test';
import assert from 'node:assert/strict';
import { AGENT_CLIS, agentOf, needsPath } from './agent-clis.ts';

const H = '/Users/you';
const NPM = '/opt/homebrew/lib/node_modules';
const of = (line: string) => agentOf(line.split(' '))?.id ?? null;

/** Command lines as a list of processes has them: what was typed, or the real path of the program and then what was typed. */
const ARE: Record<string, string[]> = {
  claude: ['claude', 'claude --resume 01234567-89ab', `${H}/.local/bin/claude --model opus -c`, 'claude fix the login page', 'claude --dangerously-skip-permissions', '/usr/bin/node /usr/local/bin/claude',
    `${H}/.local/share/claude/versions/2.1.358 claude --continue`, `${H}/.local/share/claude/versions/bundles/2.1.358@2e/claude.app/Contents/MacOS/claude claude`, `node ${NPM}/@anthropic-ai/claude-code/cli.js`,
    `${NPM}/@anthropic-ai/claude-code/bin/claude.exe`, 'C:\\Users\\you\\.local\\bin\\claude.exe --resume', 'claude attach 7f3a', 'claude --mcp-config mcp.json'],
  codex: ['codex', 'codex resume 0199-ab', 'codex resume --last', 'codex -m gpt-6.3 -s workspace-write', 'codex --yolo', `node ${NPM}/@openai/codex/bin/codex.js`,
    `${H}/.codex/packages/standalone/releases/0.180.0-aarch64-apple-darwin/bin/codex codex`,
    `${NPM}/@openai/codex/node_modules/@openai/codex-darwin-arm64/vendor/aarch64-apple-darwin/codex/codex --search`, '/usr/local/bin/codex-aarch64-apple-darwin', 'codex -p work', 'codex fork --last'],
  gemini: ['gemini', 'node /usr/local/bin/gemini', 'node --no-warnings=DEP0040 /opt/homebrew/bin/gemini --yolo', `/opt/homebrew/bin/node ${NPM}/@google/gemini-cli/bundle/gemini.js`,
    `node ${NPM}/@google/gemini-cli/dist/index.js -r latest`,
    'bun run /usr/local/bin/gemini', `/usr/bin/node node --max-old-space-size=8192 ${NPM}/@google/gemini-cli/bundle/gemini.js`,
    'node C:\\Users\\you\\AppData\\Roaming\\npm\\node_modules\\@google\\gemini-cli\\bundle\\gemini.js', `node ${H}/.npm/_npx/0f/node_modules/.bin/gemini -i hello`,
    `node ${H}/Library/pnpm/global/5/node_modules/.pnpm/@google+gemini-cli@0.74.1/node_modules/@google/gemini-cli/bundle/gemini.js`],
  antigravity: ['agy', `${H}/.local/bin/agy --conversation 0a1b`, 'agy -c', 'agy -i hello'],
  grok: ['grok', 'grok -r 01a2a68b', `${H}/.grok/bin/grok`, `${H}/.grok/bin/agent`, `${H}/.grok/downloads/grok-1.0.116-macos-aarch64 agent --continue`, `${H}/.grok/downloads/agent-host-2.0.25-macos-aarch64 cursor-agent`,
    'gork',
    '/opt/homebrew/Caskroom/grok-build/2.0.25/agent-host-2.0.25-macos-aarch64 agent', `node ${NPM}/@xai-official/grok/bin/grok`, 'grok dashboard'],
  opencode: ['opencode', `${H}/.opencode/bin/opencode -s ses_1`, `${NPM}/opencode-ai/bin/opencode.exe`, `${NPM}/opencode-ai/node_modules/opencode-darwin-arm64/bin/opencode`, 'opencode --continue',
    'opencode attach http://localhost:4096', 'opencode ./web'],
  cursor: ['cursor-agent', `${H}/.local/bin/agent --disable-sigusr1 --use-system-ca ${H}/.local/share/cursor-agent/versions/2026.12.23-045d656/index.js`,
    `${H}/.local/share/cursor-agent/versions/2026.12.23-045d656/node ${H}/.local/bin/agent --use-system-ca ${H}/.local/share/cursor-agent/versions/2026.12.23-045d656/index.js --resume 5b1c`,
    `${H}/.local/share/cursor-agent/versions/1/node ${H}/.local/share/cursor-agent/versions/1/index.js`, `${H}/.local/bin/cursor-agent ls`],
  copilot: ['copilot', 'copilot --resume=01', `node ${NPM}/@github/copilot/npm-loader.js`, `${NPM}/@github/copilot/node_modules/@github/copilot-darwin-arm64/copilot --continue`, 'node /usr/local/bin/copilot'],
  amp: [`${H}/.amp/bin/amp`, `${H}/.amp/bin/amp amp`, 'amp threads continue T-12', `${NPM}/@ampcode/cli/bin/amp.exe`, `${NPM}/@sourcegraph/amp/node_modules/@ampcode/cli-darwin-arm64/amp`],
  droid: [`${H}/.local/bin/droid`, `${H}/.local/bin/droid droid --resume`, `node ${NPM}/droid/bin/droid`, `${NPM}/@factory/cli/node_modules/@factory/cli-darwin-arm64/bin/droid`,
    '/opt/homebrew/Caskroom/droid/1.41.0/droid'],
  goose: ['goose session', 'goose session --resume --session-id 20251108_2', `${H}/.local/bin/goose`, `${H}/.local/bin/goose session -n mine`, '/opt/homebrew/Cellar/block-goose-cli/1.64.0/bin/goose goose'],
  aider: ['aider', `${H}/.local/share/uv/tools/aider-chat/bin/python ${H}/.local/bin/aider --model opus`,
    '/opt/homebrew/Cellar/python@3.12/3.12.1/Frameworks/Python.framework/Versions/3.12/Resources/Python.app/Contents/MacOS/Python /usr/local/bin/aider', 'python3 -m aider', 'python3.12 -X utf8 -m aider --no-git',
    'python -m aider'],
  crush: ['crush', 'crush -s 01', 'crush --cwd /tmp/run', `${NPM}/@charmland/crush/bin/crush`], qwen: ['qwen --continue', `node ${NPM}/@qwen-code/qwen-code/cli-entry.js`],
  kiro: ['kiro-cli', 'kiro-cli chat --resume', 'kiro-cli-chat chat'], 'amazon-q': ['q chat', 'qchat chat', 'q chat --resume'],
  cline: ['cline', `node ${NPM}/cline/bin/cline --id 4`, `${NPM}/cline/bin/.cline`, `${NPM}/cline/node_modules/@cline/cli-darwin-arm64/bin/cline`],
  kilo: ['kilocode', `node ${NPM}/@kilocode/cli/bin/kilo`, `${NPM}/@kilocode/cli/node_modules/@kilocode/cli-darwin-arm64/bin/kilo --continue`],
  kimi: ['kimi', 'kimi-code', `${H}/.kimi-code/bin/kimi -c`, `node ${NPM}/@moonshot-ai/kimi-code/dist/main.mjs`],
  vibe: ['vibe-rs', `${H}/.local/share/uv/tools/mistral-vibe/bin/python ${H}/.local/bin/vibe`, '/opt/homebrew/Cellar/mistral-vibe/3.2.8/libexec/bin/python /opt/homebrew/bin/vibe --continue'],
  auggie: ['auggie', `node ${NPM}/@augmentcode/auggie/auggie-v2.mjs --continue`], openhands: ['openhands', 'openhands --resume --last',
    `${H}/.local/share/uv/tools/openhands/bin/python ${H}/.local/bin/openhands -t hello`],
  pi: [`node ${NPM}/@earendil-works/pi-coding-agent/dist/bundle/cli.js`, `node ${NPM}/@mariozechner/pi-coding-agent/dist/cli.js -c`, '/opt/homebrew/bin/node pi', '/opt/homebrew/Cellar/node/26.1.0/bin/node pi',
    '/opt/homebrew/Cellar/pi-coding-agent/1.11.0/bin/pi'],
  'oh-my-pi': [`bun ${NPM}/@oh-my-pi/pi-coding-agent/dist/cli.js`, '/usr/local/bin/bun omp'], plandex: ['plandex', 'plandex repl', '/usr/local/bin/plandex --full'], gptme: ['gptme', 'gptme --name 2026-12-24-fix hello'],
    warp: ['oz agent run --prompt hello'],
  devin: ['devin', 'devin -r abc12345'], trae: ['trae-cli interactive', `python ${H}/trae-agent/.venv/bin/trae-cli run hello`], codebuff: ['codebuff', `node ${NPM}/codebuff/index.js`], freebuff: ['freebuff',
    `node ${NPM}/freebuff/index.js --continue`],
  continue: [`node ${NPM}/@continuedev/cli/dist/cn.js --resume`], junie: ['junie', '/opt/homebrew/Caskroom/junie/4327.12/Applications/junie.app/Contents/MacOS/junie', `node ${NPM}/@jetbrains/junie/bin/index.js`],
    rovodev: ['acli rovodev run', 'acli rovodev run --restore 01'],
  forge: [`node ${NPM}/forgecode/forge.js`, '/opt/homebrew/Cellar/forgecode/2.14.0/bin/forge forge'], mimo: ['mimo', `${H}/.mimocode/bin/mimo -c`], letta: ['letta', `node ${NPM}/@letta-ai/letta-code/dist/letta.js`],
    hermes: ['hermes-agent', `${H}/.hermes/hermes-agent/venv/bin/python ${H}/.local/bin/hermes`],
  nanocoder: ['nanocoder', `node ${NPM}/@nanocollective/nanocoder/dist/cli.js`], iflow: [`node ${NPM}/@iflow-ai/iflow-cli/bundle/entry.js`], 'every-code': [`node ${NPM}/@just-every/code/bin/coder.js`,
    `${NPM}/@just-every/code/bin/code-aarch64-apple-darwin`],
  qoder: ['qodercli', `node ${NPM}/@qoder-ai/qodercli/bundle/qodercli.js`], codebuddy: ['codebuddy', `node ${NPM}/@tencent-ai/codebuddy-code/bin/codebuddy`], 'command-code': ['command-code',
    `node ${NPM}/command-code/dist/index.mjs`], deepagents: ['dcode', 'dcode -r'], codewhale: ['codewhale', `node ${NPM}/codewhale/bin/codewhale.js`],
};

const ARE_NOT = [
  // Another program with that name, or a name that alone says too little.
  'code', '/usr/local/bin/code .', 'amp', 'amp notes.txt', '/opt/homebrew/Cellar/amp/0.7.1/bin/amp notes.txt', 'agent', '/usr/bin/agent run', `${H}/.local/bin/agent`, 'q', 'q SELECT * FROM x.csv', 'pi',
  '/usr/local/bin/pi', 'droid', '/usr/share/droid/bin/droid', 'cn', 'cb', 'kilo notes.txt', 'vibe', 'omp', 'coder server', 'hermes bundle.js',
  'goose', 'goose postgres dbname=x up', 'goose -dir migrations sqlite3 ./x.db status', `${H}/go/bin/goose up`, `${H}/.local/bin/goose up`, `${H}/.local/bin/goose -dir db status`, 'forge build',
  `${H}/.foundry/bin/forge test --watch`, 'warp-cli connect', 'copilot svc logs --follow', 'copilot app init', 'acli jira workitem view', '/opt/homebrew/Cellar/forge/1.0.8/bin/forge',
  // The desktop apps, and what is started for them.
  '/Applications/Claude.app/Contents/MacOS/Claude', '/Applications/Claude.app/Contents/Frameworks/Claude\u00a0Helper.app/Contents/MacOS/Claude\u00a0Helper --type=renderer', '/Applications/Codex.app/Contents/MacOS/Codex',
  '/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex app-server --listen stdio://', '/Applications/Cursor.app/Contents/MacOS/Cursor',
  '/Applications/Goose.app/Contents/Resources/bin/goosed agent', '/Applications/OpenCode.app/Contents/MacOS/OpenCode',
  // The name is only somewhere on the way, or in what a program was given.
  `node ${H}/cline/server.js`, `node ${H}/projects/claude/index.js`, `${H}/claude/bin/server`, `vim ${H}/.local/bin/claude`, 'grep -r claude .', 'tail -f codex.log', 'zsh -c claude', 'npm exec @google/gemini-cli',
  'npx codex', 'tmux new -s claude', 'ssh box claude', 'sudo claude', 'git commit -m gemini', `${H}/.claude/hooks/check`, 'claude-monitor', 'claude-code-router start', 'codex-code-mode-host', 'opencode-bar',
  'gemini-proxy', 'aider-watch', 'kiro-cli-term', '/bin/zsh (kiro-cli-term)', 'qterm', '(claude)', '-zsh', 'agent-browser',
  // Somebody's own script that asks a model one thing, or a program of a package that is no agent.
  'python3 gemini.py', `python ${H}/src/claude.py`, `node ${H}/src/codex.js`, 'python -m gemini', 'python -m http.server', 'python -c import aider', 'node -e require("codex")', 'node', 'python3', 'bun run dev',
  'node server.js claude', 'deno run -A main.ts',
  `node ${NPM}/@vibe-kit/grok-cli/dist/index.js`, `node ${NPM}/@google/gemini-cli/node_modules/some-mcp/index.js`, `node ${NPM}/claude/index.js`, `node ${NPM}/@somebody/claude/bin/claude`,
  `node ${NPM}/@openai/codex-security/index.js`, `${NPM}/@github/copilot/node_modules/@vscode/ripgrep/bin/rg x`, `node ${H}/app/node_modules/vite/bin/vite.js`, `node ${NPM}/pi/index.js`,
  `${H}/.hermes/venv/bin/python ${H}/.hermes/skills/x/main.py`, `${H}/.local/share/cursor-agent/versions/1/rg needle`,
  // An agent that is no session: it answers a script or another program, or only signs in.
  'claude -p hello', 'claude --print --model haiku', `${H}/.local/bin/claude --output-format stream-json --verbose --input-format stream-json`, 'claude mcp serve', 'claude --version', 'claude daemon run',
  'claude --bg-pty-host x', 'claude --claude-in-chrome-mcp', 'claude setup-token', 'claude --model opus mcp list',
  'codex exec --skip-git-repo-check hello', 'codex e hello', 'codex app-server', 'codex -c a=b app-server', 'codex -c a=b --enable x -c c=d app-server --analytics-default-enabled', 'codex mcp-server', 'codex login',
  'codex -m gpt-6.3 exec hello', 'codex --help', `${H}/.codex/packages/standalone/releases/0.180.0/bin/codex codex app-server`,
  'gemini --acp', 'gemini -p hello', 'node /usr/local/bin/gemini mcp list', 'gemini --prompt=hello', 'agy -p hello', 'agy server run', 'agy acp', 'grok -p hello', 'grok --single hello', 'grok agent stdio',
  `${H}/.grok/bin/grok agent stdio`, `${H}/.grok/downloads/grok-1.0.116-macos-aarch64 grok agent stdio`, `${H}/.grok/downloads/grok-1.0.116-macos-aarch64 agent stdio`, `${H}/.grok/bin/grok agent --no-leader stdio`,
  'grok --permission-mode acceptEdits agent stdio', `${H}/.grok/bin/agent agent leader`, 'grok worker start', 'grok login', 'grok update',
  'opencode serve --service', 'opencode run hello', 'opencode acp', 'opencode web', 'cursor-agent -p hello', 'cursor-agent worker start',
  `${H}/.local/bin/agent --use-system-ca ${H}/.local/share/cursor-agent/versions/1/index.js worker start`, `${H}/.local/bin/agent --use-system-ca ${H}/.local/share/cursor-agent/versions/1/index.js -p hello`,
  'cursor-agent acp',
  'copilot -p hello', 'copilot --acp', 'copilot login', `${H}/.amp/bin/amp -x hello`, `${H}/.amp/bin/amp threads list`, `${H}/.local/bin/droid exec hello`, `${H}/.local/bin/droid daemon`,
  `${H}/.local/bin/goose run -t hello`, `${H}/.local/bin/goose acp`, 'goose session list', 'aider --message hello', 'aider -m hello', 'crush run hello', 'crush -c /tmp run hello', 'qwen -p hello', 'kiro-cli login',
  'kiro-cli chat --no-interactive hello', 'kiro-cli acp',
  'q login', 'cline --acp', 'cline hub', `${NPM}/cline/node_modules/@cline/cli-darwin-arm64/bin/cline --cline-hub-daemon --cwd /work --host 127.0.0.1`, 'kilocode serve', 'kimi -p hello', 'kimi acp', 'auggie --print hello', 'auggie --mcp', 'openhands serve', 'openhands --headless -t hello',
  `node ${NPM}/@earendil-works/pi-coding-agent/dist/cli.js --mode rpc`, 'plandex tell hello', 'gptme -n hello', 'gptme-server', 'oz agent run-cloud --prompt hello', 'oz mcp list', 'devin -p hello', 'devin mcp list',
  'trae-cli show-config', `node ${NPM}/@continuedev/cli/dist/cn.js -p hello`, 'letta server', 'mimo serve', 'dcode -n hello',
  '',
];

test('every agent is known by the command lines it really has', () => {
  for (const [id, lines] of Object.entries(ARE)) for (const line of lines) assert.equal(of(line), id, line);
});

test('nothing else is taken for one', () => {
  for (const line of ARE_NOT) assert.equal(of(line), null, line);
  assert.equal(agentOf([]), null);
  assert.equal(agentOf(['', '']), null);
});

test('there is a command line to prove each row', () => assert.deepEqual(AGENT_CLIS.map((c) => c.id).filter((id) => !ARE[id]), []));

test('where only the path could tell, that is said', () => {
  for (const line of ['droid', 'amp', 'agent', 'pi', 'goose', 'q', '/opt/homebrew/bin/amp', 'vibe --continue']) assert.equal(needsPath(line.split(' ')), true, line);
  for (const line of ['claude', 'zsh', 'node server.js', `${H}/.local/bin/droid`, `node ${NPM}/pi/index.js`, 'goose session', '']) assert.equal(needsPath(line.split(' ')), false, line);
});

test('a word with a space in it stays one word where the system keeps it so', () => {
  assert.equal(agentOf(['/Applications/Amazon Q.app/Contents/MacOS/q'])?.id, 'amazon-q');
  assert.equal(agentOf(['/Applications/Kiro CLI.app/Contents/MacOS/kiro-cli', 'chat'])?.id, 'kiro');
  assert.equal(agentOf(['node', '/Users/you/My Tools/node_modules/@google/gemini-cli/bundle/gemini.js'])?.id, 'gemini');
});

test('a session is taken up by its id, and by nothing that is an option or a command', () => {
  const by = Object.fromEntries(AGENT_CLIS.map((c) => [c.id, c]));
  const id = '01a2a68b-722d-7662-96c1-58259afdef9d';
  assert.deepEqual(by.claude.resume!(id), ['--resume', id]);
  assert.deepEqual(by.codex.resume!(id), ['resume', id]);
  assert.deepEqual(by.antigravity.resume!(id), ['--conversation', id]);
  assert.deepEqual(by.copilot.resume!(id), [`--resume=${id}`]);
  assert.deepEqual(by.goose.resume!('20251108_2'), ['session', '--resume', '--session-id', '20251108_2']);
  for (const cli of AGENT_CLIS) for (const bad of ['', '-p', '--always-approve', 'a b', 'a;b', '$(x)', 'a\nb', `a${'b'.repeat(200)}`]) assert.equal(cli.resume?.(bad) ?? null, null, `${cli.id} ${bad}`);
});

test('taking a session up again, and going on with the latest one, is a session too', () => {
  const home: Record<string, string> = { amp: `${H}/.amp/bin/amp`, droid: `${H}/.local/bin/droid`, vibe: 'vibe-rs', forge: '/opt/homebrew/Cellar/forgecode/2/bin/forge', pi: '/opt/homebrew/Cellar/pi-coding-agent/1/bin/pi', hermes: 'hermes-agent', kilo: 'kilocode', plandex: 'plandex', 'amazon-q': 'qchat', openhands: 'openhands',
    'oh-my-pi': `${NPM}/@oh-my-pi/pi-coding-agent/dist/omp`, continue: `${NPM}/@continuedev/cli/dist/cn`, 'every-code': `${NPM}/@just-every/code/bin/coder` };
  for (const cli of AGENT_CLIS) {
    const bin = home[cli.id] ?? cli.bins[0];
    for (const args of [cli.resume?.('01a2a68b-722d'), cli.go]) if (args) assert.equal(agentOf([bin, ...args])?.id, cli.id, [bin, ...args].join(' '));
  }
});

test('ids and names are there once, and every shared name is one of its names', () => {
  assert.equal(new Set(AGENT_CLIS.map((c) => c.id)).size, AGENT_CLIS.length);
  assert.equal(new Set(AGENT_CLIS.map((c) => c.name)).size, AGENT_CLIS.length);
  for (const cli of AGENT_CLIS) for (const name of cli.shared ?? []) assert.ok(cli.bins.includes(name), `${cli.id} ${name}`);
  // Of a name that two agents have, at most one may be sure of it.
  const sure = AGENT_CLIS.flatMap((c) => c.bins.filter((b) => !c.shared?.includes(b)));
  assert.deepEqual(sure.filter((b, i) => sure.indexOf(b) !== i), []);
});

test('a whole computer of processes is gone through in a few milliseconds', () => {
  const lines = [...ARE_NOT, ...Object.values(ARE).flat()].map((line) => line.split(' ')), all = Array.from({ length: 1500 }, (_, i) => lines[i % lines.length]);
  all.push(['codex', ...Array.from({ length: 4000 }, () => '-m')], ['claude', ...Array.from({ length: 4000 }, () => '--x')], ['node', ...Array.from({ length: 4000 }, () => '-r')], [`/${'node_modules/'.repeat(2000)}`]);
  for (const argv of all) agentOf(argv);
  // Time of the processor and not of the clock: a computer that is busy with other things makes nothing here slower.
  const from = process.cpuUsage();
  for (const argv of all) agentOf(argv);
  const { user, system } = process.cpuUsage(from), took = (user + system) / 1000;
  assert.ok(took < 100, `${took} ms`);
});

test('every agent is called by its name in the city too, and not "Agent"', async () => {
  const { appName } = await import('../shared/work.ts');
  for (const { name } of AGENT_CLIS) assert.equal(appName(name), name);
});
