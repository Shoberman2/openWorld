// The AI coding agents that run in a terminal, and which of them a command line is. agent-processes.ts asks this of every
// process on the computer every few seconds, so it is quick, and it would rather miss an agent than see one where none is:
// `goose` also migrates databases, `amp` is also a text editor, `q` queries tables and `agent` can be anything. Such a name
// counts only with a second sign: where the program is installed, or what it was told to do.
// Every row is from the package, the installer or the help of that agent itself, as they were in December 2026.

export interface AgentCli {
  id: string;
  name: string;
  /** The names a process of it has: the file of the program, or of the script that node, bun, deno, python or ruby runs. */
  bins: string[];
  /** Those of its names that another program has too. */
  shared?: string[];
  /** Its packages on npm. A file of a package is this agent, or none: what else the package is called says nothing. */
  npm?: string[];
  /** Where its own installer, Homebrew or uv puts it. */
  at?: RegExp;
  /** The file it starts from, where that has no name of its own ("index.js", "2.1.358"). */
  entry?: RegExp;
  /** What only this agent is told to do: as good a sign as its place. */
  says?: RegExp;
  /** What has to be there for a session, where the program does other things as well. */
  only?: RegExp;
  /** Arguments of a process that is no session: a server for another program, one answer for a script, a login. */
  not?: RegExp;
  /** It gives its process a name of its own: all that is left of the command line is that name. */
  titled?: true;
  family?: 'claude' | 'openai' | 'gemini' | 'grok' | 'local';
  /** The arguments that take one session up again, in the folder it is of. Null for an id that is none. */
  resume?: (id: string) => string[] | null;
  /** The arguments that go on with the latest one in a folder. */
  go?: string[];
}

/** An id goes into a command line: it is one word, and never an option. */
const ID = /^\w[\w.:-]{0,127}$/;
const by = (...before: string[]) => (id: string) => (ID.test(id) ? [...before, id] : null);

/** Options that most of them have, with a value after them: that value is not what the program is told to do. */
const VALUED = '-m|--model|-C|--cd|--cwd|--add-dir|--agent|--profile|--config|--settings|--permission-mode|--effort|--reasoning-effort|-r|--resume|--session|--session-id|--port|--hostname|--system-prompt|--append-system-prompt|--mcp-config|--debug-file';
/** `told`: the first word that is not an option is one of these. `flags`: one of these is anywhere. */
const job = (told: string, flags = '', valued = '') => {
  const v = valued ? `${VALUED}|${valued}` : VALUED;
  return new RegExp(`^(?:(?:${v}) \\S+ |(?!(?:${v}) )-\\S+ )*(?:${told})(?: |$)|(?:^| )(?:--help|--version|-h${flags && `|${flags}`})(?:[ =]|$)`);
};
const PRINT = '-p|--print', TALKS = '--input-format|--output-format';
/** What OpenCode does besides its window. Kilo Code and MiMo Code are made from it. */
const OPENCODE_JOBS = 'acp|mcp|run|serve|web|auth|providers|agent|upgrade|uninstall|models|stats|export|import|github|pr|session|db|debug|completion|plugin|generate';
/** The same of Codex. Every Code is made from it. */
const CODEX_JOBS = 'exec|e|review|login|logout|mcp|mcp-server|plugin|app-server|remote-control|app|agents|completion|update|doctor|sandbox|debug|queue|archive|unarchive|delete|migrate-\\S+|exec-server|features|help|apply|a|cloud|proto|responses-api-proxy|stdio-to-uds';
const CODEX_VALUED = '-c|-p|-i|--image|--enable|--disable|-s|--sandbox|-a|--ask-for-approval|--local-provider|--remote|--remote-auth-token-env|--env';

export const AGENT_CLIS: AgentCli[] = [
  { id: 'claude', name: 'Claude Code', family: 'claude', bins: ['claude'], npm: ['@anthropic-ai/claude-code'], at: /\/claude\/versions\//, entry: /\/claude\/versions\/[^/]+$/,
    not: job('mcp|auth|login|logout|doctor|install|update|upgrade|plugins?|setup-token|gateway|import|logs|purge|rm|respawn|stop|kill|ultrareview|auto-mode|accept-program|config|agents|daemon|bg-pty-host|bg-spare',
      `${PRINT}|${TALKS}|--sdk-url|--bg-pty-host|--bg-spare|--[\\w-]+-mcp|--[\\w-]*native-host`),
    resume: by('--resume'), go: ['--continue'] },
  { id: 'codex', name: 'Codex', family: 'openai', bins: ['codex'], npm: ['@openai/codex'], at: /\/packages\/standalone\/releases\//,
    not: job(CODEX_JOBS, 'app-server|exec-server|mcp-server', CODEX_VALUED), resume: by('resume'), go: ['resume', '--last'] },
  { id: 'gemini', name: 'Gemini CLI', family: 'gemini', bins: ['gemini'], npm: ['@google/gemini-cli'],
    not: job('mcp|extensions?|skills?|hooks?|gemma', `-p|--prompt|--acp|--experimental-acp|--list-sessions|--list-extensions|--delete-session|-o|${TALKS}`), resume: by('--resume'), go: ['--resume', 'latest'] },
  { id: 'antigravity', name: 'Antigravity CLI', family: 'gemini', bins: ['agy'],
    not: job('acp|agents?|agentview|changelog|conversations|help|install|login|logout|mcp|mic-serve|models|plugins?|remote-control|server|update|usage', `${PRINT}|--prompt|--hub|${TALKS}`),
    resume: by('--conversation'), go: ['--continue'] },
  // Its installer links `agent` and, where nothing else has it, `cursor-agent` to one file with its version in the name.
  { id: 'grok', name: 'Grok Build', family: 'grok', bins: ['grok', 'gork', 'agent', 'agent-host', 'cursor-agent'], shared: ['agent', 'agent-host', 'cursor-agent'], npm: ['@xai-official/grok'],
    at: /\/\.grok\/(?:bin|downloads)\/|\/Caskroom\/grok-build\//,
    not: job('agent|acp|clone|completions|doctor|du|disk-usage|export|help|inspect|leader|login|logout|mcp|memory|models|plugin|sessions|setup|trace|update|usage|version|v|worker|worktree|wrap|stdio|serve|headless',
      '-p|--single|--prompt-file|--prompt-json|--output-format', '--leader-socket|--tools|--disallowed-tools|--allow|--deny|--rules|--sandbox'),
    resume: by('--resume'), go: ['--continue'] },
  { id: 'opencode', name: 'OpenCode', bins: ['opencode', 'opencode2'], npm: ['opencode-ai', 'opencode'], at: /\/\.opencode\/bin\//,
    not: job(OPENCODE_JOBS, '', '-s|--prompt'), resume: by('--session'), go: ['--continue'] },
  // A script starts its own node with its own index.js, and gives that the name it was called by.
  { id: 'cursor', name: 'Cursor CLI', bins: ['cursor-agent', 'agent'], shared: ['agent'], at: /\/cursor-agent\/versions\/|\/Caskroom\/cursor-cli\//, entry: /\/cursor-agent\/versions\/[^/]+\/index\.js$/,
    not: job('about|acp|automations|bedrock|classify-conversation|cleanup-install-versions|cloud|create-chat|debug|dev-login|generate-rule|rule|help|(?:un)?install-shell-integration|shell-integration|login|logout|mcp|models|plugin|persist|sandbox|score-\\S+|self-test|status|whoami|update|upgrade|worker|worker-server|local-worker',
      `${PRINT}|--output-format|--list-models`, '--workspace|--api-key|-H|--header'),
    resume: by('--resume'), go: ['--continue'] },
  // The Copilot that is no agent is the one of AWS: it has the words from `app` on.
  { id: 'copilot', name: 'Copilot CLI', bins: ['copilot'], npm: ['@github/copilot'],
    not: job('help|init|login|logout|mcp|plugin|update|version|completion|memories|workflow|app|env|svc|job|task|pipeline|secret|storage|deploy|run|docs', '-p|--prompt|--acp|--server|--headless|--output-format'),
    resume: (id) => (ID.test(id) ? [`--resume=${id}`] : null), go: ['--continue'] },
  { id: 'amp', name: 'Amp', bins: ['amp'], shared: ['amp'], npm: ['@ampcode/cli', '@sourcegraph/amp'], at: /\/\.amp\/bin\/|\/Cellar\/ampcode\//, says: /^threads continue(?: |$)/,
    not: job('threads? (?!continue(?: |$))\\S+|mcp|login|logout|permissions?|skills?|tools?|update|usage|review', '-x|--execute|--stream-json|--headless'), resume: by('threads', 'continue') },
  { id: 'droid', name: 'Droid', bins: ['droid'], shared: ['droid'], npm: ['droid', '@factory/cli'], at: /\/\.local\/bin\/droid$|\/Caskroom\/droid\/|\/(?:homebrew|\.linuxbrew)\/bin\/droid$/,
    not: job('exec|mcp|daemon|loop|plugin|update|search|computer|login|logout|help', '--acp|--list-tools'), resume: by('--resume'), go: ['--resume'] },
  // The other `goose` takes a database through its versions: those are the words from `up` on.
  { id: 'goose', name: 'Goose', bins: ['goose'], shared: ['goose'], at: /\/\.local\/bin\/goose$|\/Cellar\/block-goose-cli\//, says: /^session(?: -|$)/,
    not: job('acp|mcp|run|web|serve|configure|info|update|version|completion|help|recipe|schedule|gateway|projects?|bench|term|session (?:list|remove|rename|export|import|diagnostics)|up|up-\\S+|down|down-to|redo|reset|status|create|fix|validate|postgres|mysql|sqlite3|mssql|redshift|clickhouse|turso|ydb',
      '-dir|-table'),
    resume: by('session', '--resume', '--session-id'), go: ['session', '--resume'] },
  { id: 'aider', name: 'Aider', bins: ['aider'], not: job('help', '--message|-m|--message-file|-f|--gui|--browser|--lint|--test|--commit|--exit|--show-repo-map|--list-models|--just-check-update'),
    go: ['--restore-chat-history'] },
  { id: 'crush', name: 'Crush', bins: ['crush'], npm: ['@charmland/crush'],
    not: job('run|acp|dirs|projects|update-providers|logs|login|logout|schema|stats|sessions?|server|models|completion|help', '', '-c|-D|--data-dir|-H|--host|-s'), resume: by('--session'), go: ['--continue'] },
  { id: 'qwen', name: 'Qwen Code', bins: ['qwen'], npm: ['@qwen-code/qwen-code'],
    not: job('mcp|extensions?|auth|hooks?|channel|serve|sessions?|help', `-p|--prompt|--acp|--experimental-acp|-o|${TALKS}`), resume: by('--resume'), go: ['--continue'] },
  // Not `kiro-cli-term`: that one is around every shell, whatever runs in it.
  { id: 'kiro', name: 'Kiro CLI', bins: ['kiro-cli', 'kiro-cli-chat'],
    not: job('acp|mcp|login|logout|whoami|user|settings|doctor|diagnostic|integrations|translate|theme|update|uninstall|issue|debug|init|setup|launch|quit|restart|agent|inline|version|help(?:-all)?',
      '--no-interactive|--list-sessions|--delete-session'),
    resume: by('chat', '--resume-id'), go: ['chat', '--resume'] },
  { id: 'amazon-q', name: 'Amazon Q', bins: ['q', 'qchat'], shared: ['q'], at: /\/Amazon Q\.app\//, says: /^chat(?: -|$)/,
    not: job('mcp|login|logout|whoami|user|settings|doctor|diagnostic|integrations|translate|theme|update|uninstall|issue|debug|init|setup|launch|quit|restart|agent|inline|version|help(?:-all)?', '--no-interactive'),
    go: ['chat', '--resume'] },
  { id: 'cline', name: 'Cline CLI', bins: ['cline'], npm: ['cline', '@cline/cli'],
    not: job('auth|config|connect|mcp|doctor|history|h|local|hook|plugin|schedule|skill|hub|update|version|kanban|help', '--acp|--kanban|--json|--cline-hub-daemon'), resume: by('--id') },
  { id: 'kilo', name: 'Kilo Code CLI', bins: ['kilo', 'kilocode'], shared: ['kilo'], npm: ['@kilocode/cli'], not: job(OPENCODE_JOBS, '', '-s|--prompt'), resume: by('--session'), go: ['--continue'] },
  { id: 'kimi', name: 'Kimi Code', bins: ['kimi', 'kimi-code'], npm: ['@moonshot-ai/kimi-code'], at: /\/\.kimi-code\//,
    not: job('acp|server|web|login|logout|mcp|info|term|export|help', '-p|--prompt|--print|--acp|--wire', '-S'), resume: by('--session'), go: ['--continue'] },
  { id: 'vibe', name: 'Mistral Vibe', bins: ['vibe', 'vibe-rs'], shared: ['vibe'], at: /\/mistral-vibe\//, not: job('help', '-p|--prompt|--output|--setup'), resume: by('--resume'), go: ['--continue'] },
  { id: 'auggie', name: 'Auggie', bins: ['auggie'], npm: ['@augmentcode/auggie'],
    not: job('session|login|logout|mcp|command|tools|token|upgrade|help', `${PRINT}|--acp|--mcp|--export`), go: ['--continue'] },
  { id: 'openhands', name: 'OpenHands', bins: ['openhands'], not: job('serve|web|acp|mcp|login|logout|cloud|view|help', '--headless|--json'), resume: by('--resume'), go: ['--resume', '--last'] },
  { id: 'pi', name: 'Pi', bins: ['pi'], shared: ['pi'], npm: ['@earendil-works/pi-coding-agent', '@mariozechner/pi-coding-agent'], at: /\/Cellar\/pi-coding-agent\//, titled: true,
    not: job('install|remove|update|list|config', `${PRINT}|--mode|--export|--list-models`), resume: by('--session'), go: ['--continue'] },
  { id: 'oh-my-pi', name: 'Oh My Pi', bins: ['omp'], shared: ['omp'], npm: ['@oh-my-pi/pi-coding-agent'], titled: true, not: job('acp|install|update|config|plugin|stats|help', `${PRINT}|--mode|--export|--list-models`),
    resume: by('--resume'), go: ['--continue'] },
  { id: 'plandex', name: 'Plandex', bins: ['plandex', 'pdx'], shared: ['pdx'], only: /^(?:$|-|repl(?: |$))/, not: job('help') },
  { id: 'gptme', name: 'gptme', bins: ['gptme', 'gptme-tui'], not: job('help', '-n|--non-interactive'), resume: by('--name'), go: ['--resume'] },
  // It works on one task and ends. Not `warp-cli`, its old name: that is the VPN of Cloudflare.
  { id: 'warp', name: 'Warp Oz', bins: ['oz'], only: /^agent run(?: |$)/ },
  { id: 'devin', name: 'Devin CLI', bins: ['devin'], not: job('auth|login|logout|mcp|models|rules|skills|ssh|forward|acp|cloud|update|version|help', PRINT), resume: by('--resume'), go: ['--continue'] },
  { id: 'trae', name: 'Trae Agent', bins: ['trae-cli'], only: /^(?:interactive|run)(?: |$)/ },
  { id: 'codebuff', name: 'Codebuff', bins: ['codebuff', 'cb'], shared: ['cb'], npm: ['codebuff'], not: job('login|publish|help'), resume: by('--continue'), go: ['--continue'] },
  { id: 'freebuff', name: 'Freebuff', bins: ['freebuff'], npm: ['freebuff'], not: job('login|help'), resume: by('--continue'), go: ['--continue'] },
  { id: 'continue', name: 'Continue', bins: ['cn'], shared: ['cn'], npm: ['@continuedev/cli'], not: job('login|logout|ls|serve|remote|checks|review|help', PRINT), go: ['--resume'] },
  { id: 'junie', name: 'Junie CLI', bins: ['junie'], npm: ['@jetbrains/junie', '@jetbrains/junie-cli'], not: job('update|mcp|help', '--acp|--review') },
  { id: 'rovodev', name: 'Rovo Dev', bins: ['acli'], only: /^rovodev run(?: |$)/, not: job('help', '--web'), resume: by('rovodev', 'run', '--restore'), go: ['rovodev', 'run', '--restore'] },
  // The other `forge` builds contracts for Foundry.
  { id: 'forge', name: 'Forge', bins: ['forge'], shared: ['forge'], npm: ['forgecode', '@antinomyhq/forge'], at: /\/Cellar\/forgecode\//,
    not: job('agent|extension|list|conversation|session|mcp|info|config|cmd|commands?|provider|zsh|setup|doctor|select|workspace|update|suggest|commit|data|vscode|logs|help', '-p|--prompt', '-e|--conversation'),
    resume: by('--conversation-id') },
  { id: 'mimo', name: 'MiMo Code', bins: ['mimo'], npm: ['@mimo-ai/cli'], at: /\/\.mimocode\/bin\//, not: job(OPENCODE_JOBS, '', '-s|--prompt'), resume: by('--session'), go: ['--continue'] },
  { id: 'letta', name: 'Letta Code', bins: ['letta'], npm: ['@letta-ai/letta-code'],
    not: job('agents|app-server|backend|channel-gateway|channels|computers|connect|cron|environments|envs|feedback|install|local-backend|mcp|memfs|memory|messages|models?|mods|monitors|permissions|remote|sandbox|secret|server|setup|shared-memory|skills|steps|teleport|trajector\\S+|trust|update|upgrade|usage|variable|version|help',
      `-p|--prompt|--info|${TALKS}`, '-a|-n|--name|--conversation|--conv'), resume: by('--conversation') },
  // The other `hermes` runs the JavaScript of React Native.
  { id: 'hermes', name: 'Hermes Agent', bins: ['hermes', 'hermes-agent'], shared: ['hermes'], at: /\/\.hermes\/|\/hermes-agent\//,
    not: job('gateway|proxy|acp|mcp|mcp-serve|serve|dashboard|model|fallback|setup|auth|login|logout|status|cron|webhook|doctor|dump|backup|import|logs|config|pairing|skills|plugins|memory|tools|sessions|insights|profile|completion|version|update|uninstall|claw|help',
      '-q|--query|-z|--oneshot', '--in'), resume: by('--resume'), go: ['--continue'] },
  { id: 'nanocoder', name: 'Nanocoder', bins: ['nanocoder'], npm: ['@nanocollective/nanocoder'], not: job('init|run|verify|mcp|skills?|storage|daemon|acp|help', '--acp'), resume: by('--resume'), go: ['--continue'] },
  { id: 'iflow', name: 'iFlow CLI', bins: ['iflow'], npm: ['@iflow-ai/iflow-cli'], not: job('mcp|agent|commands?|workflow|help', '-p|--prompt|--acp|--experimental-acp') },
  // It is also installed as `code`, and the other `coder` is a server for workspaces: only its package tells.
  { id: 'every-code', name: 'Every Code', family: 'openai', bins: ['coder', 'code'], shared: ['coder', 'code'], npm: ['@just-every/code'],
    not: job(CODEX_JOBS, 'app-server|exec-server|mcp-server', CODEX_VALUED), resume: by('resume'), go: ['resume', '--last'] },
  { id: 'qoder', name: 'Qoder CLI', bins: ['qodercli', 'qoder'], shared: ['qoder'], npm: ['@qoder-ai/qodercli'], not: job('mcp|login|logout|update|configure-path|help', `${PRINT}|--acp|${TALKS}`), resume: by('--resume'),
    go: ['--continue'] },
  { id: 'codebuddy', name: 'CodeBuddy Code', bins: ['codebuddy', 'codebuddy-code', 'codebuddy-lowmem', 'cbc'], shared: ['cbc'], npm: ['@tencent-ai/codebuddy-code'],
    not: job('mcp|update|project|config|doctor|install|login|logout|plugin|daemon|help', `${PRINT}|--acp|--serve|${TALKS}`), resume: by('--resume'), go: ['--continue'] },
  { id: 'command-code', name: 'Command Code', bins: ['command-code', 'commandcode', 'cmdc'], npm: ['command-code'], not: job('mcp|login|logout|status|update|skills|taste|help', PRINT), resume: by('--session'),
    go: ['--continue'] },
  { id: 'deepagents', name: 'Deep Agents Code', bins: ['dcode', 'deepagents-code'], not: job('agents|completion|delete|doctor|help|install|list|reset|threads|tools|uninstall|update', '-n|--non-interactive|--acp'),
    resume: by('--resume'), go: ['--resume'] },
  { id: 'codewhale', name: 'Codewhale', bins: ['codewhale', 'codew'], npm: ['codewhale'],
    not: job('exec|web|review|serve|doctor|models|sessions|receipts|setup|init|install|features|mcp|mcp-server|app-server|login|logout|auth|config|update|completion|help'), go: ['--continue'] },
];

const NAMED = new Map<string, AgentCli[]>();
for (const cli of AGENT_CLIS) for (const bin of cli.bins) NAMED.set(bin, [...NAMED.get(bin) ?? [], cli]);

/** What runs a script. (On a Mac, Homebrew's and Apple's Python is a program called "Python".) */
const RUNS = /^(?:node|nodejs|bun|deno|[Pp]ython[\d.]*|pythonw|ruby[\d.]*)$/;
/** Their own options that have a value after them, and those with which they run no script at all. */
const RUNNER_VALUED = /^(?:-r|--require|--import|--(?:experimental-)?loader|--conditions|-C|--env-file|--title|-X|-W)$/;
const NO_SCRIPT = /^(?:-c|-e|--eval|-p|--print|--check|--test|-)$/;
/** The agents that `python -m` starts. Any other module of such a name is somebody's own. */
const MODULES = new Set(['aider', 'gptme']);
/** What the file that starts a package can be called, besides the name of the agent. */
const ENTRY = /^(?:index|main|cli|entry|cli-entry|npm-loader|qoder-npm-dispatcher|auggie-v\d+)$/;

const slashed = (path: string) => path.replaceAll('\\', '/');
const last = (path: string) => path.slice(path.lastIndexOf('/') + 1);
const SCRIPT = /\.(?:[cm]?[jt]s|py|rb)$/;
/** "grok-1.0.116-macos-aarch64" is grok, "codex-aarch64-apple-darwin" is codex, ".cline" and "cline.exe" are cline. */
const plain = (file: string) => file.replace(/^\./, '').replace(/\.exe$/, '').replace(SCRIPT, '').replace(/-(?:v?\d+\.\d|(?:aarch64|arm64|x64|x86_64|darwin|linux|macos|windows|win32)(?:-|$)).*$/, '');
/** The package that a file is of: the last one on the way to it, so what an agent depends on is not that agent. */
function packageOf(path: string) {
  const from = path.lastIndexOf('/node_modules/');
  return from < 0 ? undefined : /^(?:@[^/]+\/)?[^/@.][^/]*(?=\/)/.exec(path.slice(from + 14))?.[0];
}
/** "@factory/cli-darwin-arm64" is "@factory/cli" for one kind of computer. */
const isPackage = (name: string, of: string) => name === of || (name.startsWith(of) && /^-(?:darwin|linux|win32|windows)-/.test(name.slice(of.length)));

/** What a command line is made of: the file that names the program, where its files are, and what it was told. */
function parts(argv: string[]) {
  const words = argv.filter(Boolean).map((word, i) => (i ? word : slashed(word)));
  if (!words.length) return null;
  let file = words[0], rest = words.slice(1), module = false;
  const places = [file], runner = RUNS.test(last(file).replace(/\.exe$/, ''));
  if (runner) {
    // The path of the program, and then the command line as it was typed, which begins with the program again.
    if (rest[0] && RUNS.test(last(slashed(rest[0])).replace(/\.exe$/, ''))) places.push(slashed(rest.shift()!));
    let i = 0;
    for (; i < rest.length; i++) {
      if (rest[i] === '-m') { module = true; i++; break; }
      if (NO_SCRIPT.test(rest[i])) return null;
      if (RUNNER_VALUED.test(rest[i])) { i++; continue; }
      if (rest[i].startsWith('-') || (i === 0 && rest[i] === 'run')) continue;
      break;
    }
    if (!rest[i]) return null;
    if (module && !MODULES.has(rest[i])) return null;
    file = slashed(rest[i]);
    rest = rest.slice(i + 1);
    places.push(file);
  }
  // Cursor: a program called "agent" whose first word, after options of node, is Cursor's own script.
  const script = rest.slice(0, 6).findIndex((word) => !word.startsWith('-'));
  if (script >= 0 && /\/index\.js$/.test(slashed(rest[script]))) { places.push(slashed(rest[script])); rest = rest.slice(script + 1); }
  return { file, name: plain(last(file)), places, rest, runner, module };
}

function named(argv: string[]) {
  const p = parts(argv);
  if (!p) return null;
  const { file, name, places, rest, runner, module } = p;
  const all = NAMED.get(name) ?? [];
  // After the path of the program comes its name once more. Not every such word is that: in `grok agent stdio` it is a command.
  const again = rest[0] && plain(last(slashed(rest[0]))), renamed = name !== last(file);
  const told = (cli: AgentCli) => (again && cli.bins.includes(again) && (slashed(rest[0]).includes('/') || (!runner && (again === name || renamed))) ? rest.slice(1) : rest).join(' ');
  const of = packageOf(file);
  if (of) return { cli: (all.length ? all : ENTRY.test(name) ? AGENT_CLIS : []).find((c) => c.npm?.some((n) => isPackage(of, n))) ?? null, told, unsure: false };
  const there = all.length ? all.find((c) => c.at && places.some((place) => c.at!.test(place))) : AGENT_CLIS.find((c) => c.entry?.test(file));
  if (there) return { cli: there, told, unsure: false };
  // A script with an ending is somebody's own: many a gemini.py asks Gemini one thing.
  if (runner && !module && SCRIPT.test(file)) return { cli: null, told, unsure: false };
  // node, and a name with no path to it: a process that named itself.
  const itself = runner && !module && !file.includes('/') && /^(?:node|bun)/.test(last(places[0]));
  const cli = all.find((c) => !c.shared?.includes(name) || (itself && c.titled) || c.says?.test(told(c))) ?? null;
  return { cli, told, unsure: !cli && all.length > 0 };
}

/**
 * Which agent a command line is, or null. The first word is the path of the program, the others are what it was started with,
 * with or without the name of the program once more in front: both are how a list of processes tells it.
 */
export function agentOf(argv: string[]): AgentCli | null {
  const found = named(argv);
  if (!found?.cli) return null;
  const { cli } = found, told = found.told(cli);
  return cli.not?.test(told) || (cli.only && !cli.only.test(told)) ? null : cli;
}

/**
 * Whether only the real path of the program could tell: "droid" was typed, and a list of processes says no more than that. Ask
 * for the path of those few (lsof, /proc/<pid>/exe) and call agentOf again with it in front.
 */
export const needsPath = (argv: string[]) => named(argv)?.unsure ?? false;
/** Whether a program is one of these agents, also where it is no session of its own: a server, one answer for a script. What runs below one is its work. */
export const isAgent = (argv: string[]) => !!named(argv)?.cli;
