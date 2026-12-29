// What an agent is doing right now, in a few plain words ("Running the tests"), for its speech bubble in the city.
// A command is only ever told by its kind, never quoted: it can hold a password or a path nobody should read over your shoulder.
// Everything a bubble says comes through here: a step is one of the sentences below or a plain file name, and a title that
// may hold something private is not shown.

// A title with a word like "password" or "token" in it is not shown at all, unless the word is the first half of the name of
// a thing ("the password reset email", "token usage") and nothing says what it is.
const THING = 'resets?|fields?|forms?|pages?|screens?|managers?|rotation|refresh(?:es|ing)?|validation|checks?|checker|rules?|polic(?:y|ies)|prompts?|inputs?|box|log-?ins?|flows?|hash(?:es|ing)?|strength|storage|handling|support|auth\\w*|expiry|expiration|limits?|counts?|counters?|counting|usage|costs?|budgets?|prices?|errors?|bugs?|issues?|leaks?|recovery|generators?|parser|streams?|streaming|features?|components?|tests?|endpoints?|emails?|links?|buttons?|scopes?|store|vault|encryption|settings?|labels?|placeholders?|hints?';
const CREDENTIAL = '(?:pass(?:word|wd|code|phrase)|pwd|secret|token|credential|(?:api|access|private|secret)[ _-]?key)s?(?![a-z])';
/** What can only be typed in a terminal, and what is an ordinary word too ("Make the map faster"): that one counts after "run", or with what it is told to do. */
const TERMINAL = 'git|gh|npm|npx|pnpm|yarn|bun|bunx|deno|pip3?|pipx|uvx?|cargo|kubectl|helm|ssh|scp|rsync|curl|wget|psql|mysql|sqlite3|redis-cli|mongosh?|chmod|chown|sudo|brew|apt|apt-get|terraform|gcloud|openssl|export|echo|rm|mv|cp|ls|cd|rg|grep|sed|awk|cat|tar';
const EITHER = 'node|python3?|ruby|perl|php|go|make|docker|aws|az|vercel|supabase|find|head|tail|kill|bash|zsh|sh|swift|dotnet|java|tsx|vite|next|jest|vitest|pytest|playwright|tsc';
const TOLD_TO = 'docker (?:compose|run|build|ps|exec|pull|push|logs|images|stop|start|rm|rmi|login)|go (?:run|test|build|mod|get|install|vet|generate)|make (?:all|install|build|test|clean|deploy|run|dev)|node \\S+\\.\\w*[jt]s|python3? (?:-\\w|\\S+\\.py)|(?:bash|zsh|sh) \\S+\\.\\w*sh|php artisan|ruby \\S+\\.rb|(?:aws|az|supabase|vercel|dotnet|swift|next|vite|tsx|jest|vitest|pytest|playwright|tsc) [a-z\\d./-]+$|find [.~/]\\S*|(?:head|tail|kill) [-~./\\d]\\S*';

/** Words that hold, or may hold, a password, a key, a command, or the place where something is kept on this computer. */
const PRIVATE = [
  /[\w-]=\S/, // TOKEN=…, ?key=…
  /\w:[^\s/@]+@\w/, // name:password@host
  new RegExp(`${CREDENTIAL}(?![\\s_-]+(?:${THING})(?![a-z\\d]|["'”’)]*\\s*(?:[:=]|(?:is|are|was)\\b)))`, 'i'),
  /\b(?:pass|pw|creds?|login|user(?:name)?|otp|code)["'”’]?\s*(?:[:=]|\bis\b)\s*\S/i,
  /\bpin\b\W*(?:(?:code|is)\W*)*\d/i, /\bbearer\s+\S{6}/i, /-----BEGIN/, /\b(?:sk|pk|rk|xai|gsk|glpat|npm|hf|whsec)[-_](?=\S*\d)\S{8}/, /\b(?:gh[opusr]_|github_pat_|xox[a-z]-)\w/, /\b(?:AKIA|ASIA)[A-Z\d]{12}/, /\b(?:AIza|eyJ)[\w-]{10}/,
  /\b(?=\w*\d)(?=\w*[a-z])\w{20,}/i, // long and random
  new RegExp(`^(?:please\\s+)?(?:(?:${TERMINAL})\\s+\\S|(?:${TOLD_TO})(?![\\w-]))`), new RegExp(`(?:\\b(?:run|running|execute|executing)\\s+["'“‘]?|[\`$]\\s*)(?:${TERMINAL}|${EITHER})(?![\\w.-])|["'“‘](?:${TERMINAL})\\s+\\S`, 'i'), /(?:^|\s)--?[a-z][\w-]*(?=[\s=]|$)|\s-p\S|&&|\|\||\$\(|\s\|\s/i, // a command
  /(?:^|[\s"'“‘(=:,])(?:~[\\/]|[A-Za-z]:[\\/]|\\\\|\/(?!(?:api|v\d+)\/)[\w.@-]+\/\S)/, // a folder on this computer (/api/users is an address in an app)
  /\b(?!https?:)[a-z][\w+.-]*:\/\//i, // an address that is not a page
];
const isPrivate = (words: string) => PRIVATE.some((kind) => kind.test(words));

/** The address of a page, a site or a computer, with or without https in front. */
const DOMAIN = '(?:[a-z\\d](?:[a-z\\d-]*[a-z\\d])?\\.)+(?:com|net|org|io|dev|app|ai|co|edu|gov|mil|int|info|biz|xyz|site|online|shop|tech|cloud|page|blog|news|gg|fm|tv|me|us|uk|ca|de|fr|es|it|nl|eu|ch|at|be|se|no|dk|pl|au|nz|in|jp|cn|kr|br|mx|local|internal|corp|lan|test|example)(?![\\w-])';
const ADDRESS = new RegExp(`(?:\\b(?:the|an?|my|our)\\s+)?(?:\\bhttps?:\\/\\/\\S+|\\bwww\\.\\S+|(?<![\\w.@/-])(?!socket\\.io\\b)(?:localhost(?![\\w-])|\\d{1,3}(?:\\.\\d{1,3}){3}(?![\\w.])|${DOMAIN})(?:[:/?#]\\S*)?)`, 'gi');
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}(?::\S*)?/gi;

/**
 * A task in the words it was given, for everyone who can see the city to read, without the addresses and folders in it.
 * '' when it may hold something private. (The usual forms: no rule knows every secret.)
 */
export function plainTitle(title: string): string {
  // Whole addresses first: an email address can be part of one.
  const words = title.replace(ADDRESS, (at) => (/:\/\/|www\.|[/?#]\w/i.test(at) ? 'a web page' : 'the site') + /[.,;:!?"'”’)>\]]*$/.exec(at)![0]);
  if (isPrivate(words)) return '';
  return words.replace(EMAIL, 'an email address')
    .replace(/(?:[\w.@-]*[\\/])+([\w.@-]*\.[A-Za-z]\w{0,7})\b/g, '$1')
    .replace(/(?<![\w/\\])(?:[A-Za-z_.@-][\w.@-]*[\\/]){2,}(?=[\w.@-])/g, '');
}

/** What to call a task on a tag in the city. */
export const taskName = (title: string) => plainTitle(title) || 'A task';

/** The kinds of command, the most telling first: in "cd app && npm test | tail", testing is what is going on. */
const RUN = '^(?:(?:npm|pnpm|yarn|bun|cargo|go|swift|dotnet|deno|turbo|nx|next|vite|docker|make) (?:run |exec )?)?';
const KINDS: [RegExp, string][] = [
  [new RegExp(`${RUN}(?:tests?|vitest|jest|pytest|playwright|mocha|ctest|rspec|e2e)\\b|^node .*--test\\b`), 'Running the tests'],
  [new RegExp(`${RUN}(?:tsc|typecheck|type-check|lint|eslint|biome|prettier|ruff|mypy|clippy)\\b`), 'Checking the code'],
  [new RegExp(`${RUN}(?:build|xcodebuild|make|webpack)\\b`), 'Building it'],
  [/^(?:npm|pnpm|yarn|bun|brew|pip3?|uv|cargo|gem|apt(?:-get)?) (?:ci|i|install|add|sync)\b/, 'Installing packages'],
  [/^git push\b/, 'Pushing the changes'],
  [/^git (?:commit|add|stash)\b/, 'Saving the changes'],
  [/^git\b/, 'Looking over the changes'],
  [/^gh\b/, 'Checking GitHub'],
  [/^(?:curl|wget)\b/, 'Checking a page'],
  [/^(?:rg|grep|find|fd|ls|cat|bat|head|tail|sed -n|wc|tree|jq|awk)\b/, 'Looking through the files'],
];

export function commandStep(command: string): string {
  // The shell an app wraps around a command, then its parts.
  const inner = command.trim().replace(/^(?:\/\S+\/)?(?:ba|z)?sh -l?c\s+/, '').replace(/^(['"])([\s\S]*)\1$/, '$2');
  const parts = inner.split(/&&|\|\||[;|\n]/).map((part) => part.trim().replace(/^(?:(?:env|sudo|time|exec|npx|bunx|command)\s+|\w+=\S*\s+)+/, '')).filter(Boolean);
  return KINDS.find(([kind]) => parts.some((part) => kind.test(part)))?.[1] ?? 'Running a command';
}

/** The name of a file without where it is. '' for anything that does not look like one. */
function fileName(path: unknown): string {
  if (typeof path !== 'string' || path.includes('://')) return '';
  const name = path.split(/[\\/]/).pop()!.trim();
  return name.length <= 60 && /^(?:[\p{L}\p{N}_@+()[\] .-]*\.\w{1,12}|[A-Z][A-Za-z]+file|LICENSE|README)$/u.test(name) && !isPrivate(name) && name.search(ADDRESS) < 0 && name.search(EMAIL) < 0 ? name.length > 40 ? `${name.slice(0, 39)}…` : name : '';
}

/** The same for a tool, by the names Claude Code, Codex, Grok Build and Local IDE give them. */
export function toolStep(tool: string, input: Record<string, unknown> = {}): string {
  const name = tool.replace(/^.*__/, '').toLowerCase().replace(/[^a-z]/g, '');
  const command = input.command ?? input.cmd, file = fileName(input.file_path ?? input.target_file ?? input.path ?? input.filePath);
  if (command != null) return commandStep(Array.isArray(command) ? String(command.at(-1)) : String(command));
  if (/^(edit|multiedit|write|searchreplace|strreplace|applypatch|editfile|writefile|createfile|notebookedit)$/.test(name)) return file ? `Editing ${file}` : 'Editing the files';
  if (/^(read|readfile|viewimage|view)$/.test(name)) return file ? `Reading ${file}` : 'Reading the files';
  if (/^(grep|glob|listdir|ls|search|codebasesearch|filesearch|toolsearch|searchtool|lsp)$/.test(name)) return 'Looking through the files';
  if (/web(search|fetch)|^(fetch|openpage)$/.test(name)) return 'Searching the web';
  if (/^(agent|task|delegatetask|spawnagent|workflow)$/.test(name)) return 'Briefing a helper';
  if (/^(todowrite|updateplan|enterplanmode|taskcreate|taskupdate)$/.test(name)) return 'Planning the next steps';
  if (/^(bash|shell|exec|execcommand|runterminalcmd|runterminalcommand|js)$/.test(name)) return 'Running a command';
  if (/screenshot|browser|preview|navigate/.test(name)) return 'Checking the screen';
  return 'Using a tool';
}

/** Every other sentence for a step, the ones OpenWorld's own chats start with included. */
const TOLD = new Set([...KINDS.map(([, told]) => told), 'Running a command', 'Editing the files', 'Reading the files', 'Searching the web', 'Briefing a helper', 'Planning the next steps', 'Planning next steps', 'Checking the screen',
  'Using a tool', 'Thinking', 'Thinking it over', 'Writing an answer', 'Working', 'Working on it', 'Reading your message', 'Reading the task', 'Picking the work back up', 'Getting a desk and cloning the repo']);

/** The last step a chat or an agent wrote down, without the command, the search or the address in it. */
export function plainStep(last: string | null | undefined): string {
  const words = (last ?? '').trim(), [, verb = '', rest = ''] = /^(\S+)\s+([\s\S]*)$/.exec(words) ?? [];
  if (!words || TOLD.has(words)) return words;
  if (verb === 'Running') return commandStep(rest);
  if (/^Searching the web\b/.test(words) || /:\/\/|^www\./i.test(rest)) return 'Searching the web';
  if (/^(?:Searching|Looking) for$/.test(words.split(/\s+/, 2).join(' '))) return 'Looking through the files';
  if (verb === 'Reading') return toolStep('read', { path: rest });
  if (verb === 'Editing' || verb === 'Writing') return toolStep('edit', { path: rest.split(', ')[0] });
  return verb === 'Using' ? toolStep(rest) : 'Working on it';
}

/** The same step in one of the sentences above and no other: not even the name of a file. '' when there is none. */
export function closedStep(last: string | null | undefined): string {
  const words = plainStep(last);
  if (!words || TOLD.has(words)) return words;
  return words.startsWith('Editing ') ? 'Editing the files' : words.startsWith('Reading ') ? 'Reading the files' : 'Working on it';
}
