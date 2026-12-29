// Every session the city sees, printed once: for Operations, which can ask for it like this while OpenWorld is closed. The same
// readers as the city has, and the same rule for what is hidden. It starts no server, asks nobody, and leaves nothing behind.
// Unlike a page (activity-feed.ts), who runs this gets titles and folders: it is you, on this computer, and could read them there.
import './sessions-env.ts';
import { closedStep } from '../shared/steps.ts';
import type { LocalIdeRun } from '../shared/types.ts';
import { appName, holderOf, projectLabel, sourceOf, standing, workKey, type Standing } from '../shared/work.ts';
import { modelName, localideWork } from './activity-feed.ts';
import { AGENT_CLIS } from './agent-clis.ts';
import { hidingPrivate } from './github.ts';
import { homeOf } from './home-of.ts';
import { freshSessions, withLocalSessions } from './local-sessions.ts';
import { SESSION_APPS } from './session-apps.ts';
import { DAY } from './session-types.ts';
import { foldersOf } from './localide.ts';
import { hostThreads } from './localide-words.ts';
import { isCard } from './studio-city.ts';

const HELP = `Prints the AI sessions on this computer that OpenWorld shows, once, as one JSON object, and ends.

  node sessions.mjs

  v          1
  at         when it looked
  hidden     true while private projects are hidden in OpenWorld: then there are no sessions in it
  unread     the apps that could not be read this time: what they have is not known
  sessions   what is open now or was used in the last day, one of each:
    app      "Claude Code", "Codex", "Grok Bot"
    model    as its maker calls it, or null
    project  the name of its project
    folder   where it works, or null
    repo     "owner/name" on GitHub, or null
    title    its title in its own app, or null
    doing    its step while it works ("Running the tests"), or null
    state    working, needs_you, queued, failed or done
    since    when it began
    ended    when it was over, or null
    inside   the app that holds it ("Local IDE"), when that is another one, or null
    link     opens it, or null
    id       its id: that of its thread in Local IDE, else "<app>:<its id there>"
    parent   the id of the session it helps, or null

It starts no server and writes no file. What Operations does by itself is not in it: Operations knows that.
`;
const STATE: Record<Standing, string> = { work: 'working', ask: 'needs_you', queued: 'queued', error: 'failed', done: 'done' };
/** What a reader calls a session that has no title. */
const UNTITLED = /^[A-Z][\w ]{1,24} (?:session|thread|conversation|agent|chat)$/;
/** For so long an app may take to answer. */
const MOST = 4000;

async function look(): Promise<object> {
  const at = new Date().toISOString(), none = { v: 1, at, hidden: true, sessions: [] };
  if (hidingPrivate()) return none;
  const [{ activity, missed }, { found, unread }, t3] = await Promise.all([localideWork(), freshSessions(MOST), hostThreads('t3code', Date.now() - DAY).catch(() => [])]);
  const theirs = found.filter((s) => !isCard(s)), list = withLocalSessions(activity, theirs), projects = new Map(list.projects.map((p) => [p.id, p]));
  const titles = new Map<string, string>([...theirs.map((s) => [`${s.app}:${s.id}`, s.title] as const), ...t3.map((t) => [`t3code:${t.id}`, t.title] as const)]);
  // What is going on comes first, so that is how a session stands.
  const told = new Set<string>(), runs = [...list.active, ...list.recent].filter((run) => !told.has(workKey(run)) && told.add(workKey(run))), nameOf = (run: LocalIdeRun) => run.threadId ?? run.sessionId ?? run.id;
  const ids = new Map(runs.map((run) => [run.residentId, nameOf(run)])), repoOf = (dir: string) => homeOf(dir).repo;
  const sessions = runs.map((run) => {
    const project = projects.get(run.projectId), [folder = null] = foldersOf(run), title = (run.sessionId ? titles.get(run.sessionId) : run.title)?.replace(/\s+/g, ' ').trim() ?? '', state = STATE[standing(run)];
    return {
      app: appName(run.provider), model: modelName(run.model), project: projectLabel(project?.name ?? ''), folder,
      // (A thread that is in no project works in a folder of its own, with the copy it made in there.)
      repo: (folder && repoOf(folder)) ?? (project && foldersOf(project).map(repoOf).find(Boolean)) ?? null,
      title: title && !UNTITLED.test(title) ? title : null, doing: (state === 'working' && closedStep(run.doing)) || null, state, since: run.startedAt ?? null, ended: run.finishedAt,
      inside: holderOf(run) || null, link: sourceOf(run).open?.href ?? null, id: nameOf(run), parent: (run.parentResidentId && ids.get(run.parentResidentId)) ?? null,
    };
  });
  const lost = [...missed ? ['Local IDE'] : [], ...unread.map((app) => AGENT_CLIS.find((c) => c.id === SESSION_APPS[app]?.cli)?.name ?? (app === 't3code' ? 'T3 Code' : appName(app)))];
  // Hidden while it was being read: then it is hidden.
  return hidingPrivate() ? none : { v: 1, at, ...(lost.length ? { unread: lost } : {}), sessions };
}

const end = (text: string) => process.stdout.write(text, () => process.exit(0));
if (process.argv.slice(2).some((word) => word === '--help' || word === '-h')) end(HELP);
else {
  // (Every app is only waited for so long, so this is for what nobody thought of.)
  setTimeout(() => { console.error('OpenWorld could not look at the sessions in time.'); process.exit(1); }, 15_000).unref();
  look().then((all) => end(`${JSON.stringify(all)}\n`), (e) => { console.error('OpenWorld could not look at the sessions:', e instanceof Error ? e.message : e); process.exit(1); });
}
