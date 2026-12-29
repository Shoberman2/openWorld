import { cleanTitle } from '../shared/botPlain.ts';
import { nameKey } from '../shared/names.ts';
import { closedStep } from '../shared/steps.ts';
import type { LocalIdeActivity, LocalIdeRun } from '../shared/types.ts';
import { appName, sourceOf } from '../shared/work.ts';
import { freshSessions, isMet, localSessions, withLocalSessions } from './local-sessions.ts';
import { projectNames } from './project-names.ts';
import { isPath, readLocalIdeActivity } from './localide.ts';
import { businessesAt, isCard, withStudio } from './studio-city.ts';
import { studioNow, type Seen } from './studio.ts';

export interface ActivityFeed { available: boolean; activity?: LocalIdeActivity; unsure?: string[] }
/** Where a path begins inside of a name: "/x", "~/", "./", "C:\\", "file:/", "$HOME/". Not the plain slash of "clients/alpha", which has a word in front of it. */
const PLACE = /(^|[^\w.\\/~$%-])(?:~[^\\/\s]*[\\/]|\.{1,2}[\\/]|[a-z][\w+.-]*:[\\/]|[$%][\w{}]+%?[\\/]|[\\/]+(?=[^\s\\/]))/i;
/**
 * The same text without the places in it. With two slashes or more it is a path, whatever is written in front of it: of all that is from the beginning of the word
 * with the first one up to the last one, only what comes after that is left. (A folder can have spaces in its name.) One slash alone is a place
 * where one begins like that, and else only when it has no word in front.
 */
function lastPart(text: string): string {
  const place = PLACE.exec(text), slashes = text.match(/[\\/]+/g)?.length ?? 0, word = slashes > 1 ? /[^\s()[\]"'<>]*[\\/]/.exec(text) : /(?<=^|[\s()[\]"'<>])[^\s()[\]"'<>\\/]*[^\p{L}\p{N}_\s()[\]"'<>\\/][\\/](?=\S)/u.exec(text);
  const from = Math.min(place ? place.index + place[1].length : Infinity, word?.index ?? Infinity);
  return from === Infinity ? text : text.slice(0, from) + (text.slice(from).split(/[\\/]+/).filter((part) => part.trim()).at(-1)?.trimStart() ?? '');
}
/** A name somebody gave with a place on this computer in it: "Local (/Users/alex/work/models)" is "Local (models)". */
const withoutPlaces = (name: string) => lastPart(name.replace(/([(["'<])([^()[\]"'<>]*)([)\]"'>])/g, (_, open: string, inside: string, close: string) => open + lastPart(inside) + close));
/** A model as its maker calls it ("anthropic/claude-x" too). One that runs on this computer can be called by the file it is in: of that only the last part is told, also where it is only a piece of the name. */
export const modelName = (model: unknown): string | null => {
  if (typeof model !== 'string') return null;
  const name = isPath(model) ? model : withoutPlaces(model);
  return !isPath(name) && !/\\|:\/|\/\/|^[$%]|\.(?:gguf|ggml|safetensors)$/i.test(name) ? name : name.split(/[\\/]+/).filter(Boolean).at(-1) ?? null;
};
/** The app of a run by the same rule, where a setup of somebody's own can be called by a place on this computer. What is made of it (`appName`) is the same as before. */
const providerName = (provider: string): string => { const short = modelName(provider) ?? ''; return short && appName(short) === appName(provider) ? short : appName(provider); };
/**
 * What the city needs to draw the work, and no more. A session has a short title without anything private in it (the card over
 * a building and its floors show that; the speech bubbles never do), and its step is one of a fixed set of sentences.
 * Of a request there is only that it waits: questions, commands and approval prompts are not even read. Fields are named one by one, so a new one is left out until somebody decides it belongs here. A link is
 * only one that opens exactly this session, by the page's own rule. (What Operations calls a piece of work is written for people, and is in `studio`.)
 */
export function cityActivity({ projects, active, recent, inbox }: LocalIdeActivity): LocalIdeActivity {
  const run = (r: LocalIdeRun): LocalIdeRun => ({
    id: r.id, threadId: r.threadId, sessionId: r.sessionId, href: sourceOf(r).open?.href ?? null, place: r.place, again: r.again, parentResidentId: r.parentResidentId, startedAt: r.startedAt,
    residentId: r.residentId, projectId: r.projectId, title: cleanTitle(r.title), doing: closedStep(r.doing) || undefined,
    provider: providerName(r.provider), model: modelName(r.model), status: r.status, finishedAt: r.finishedAt,
    ...(r.studio ? { studio: { id: r.studio.id, team: r.studio.team, title: r.studio.title, by: r.studio.by, ...(r.studio.starts ? { starts: true as const } : {}) } } : {}),
  });
  const names = projectNames();
  return {
    projects: projects.map(({ id, name, business }) => { const repo = names.get(nameKey(name))?.repo; return { id, name, ...(business ? { business } : {}), ...(repo ? { repo } : {}) }; }), active: active.map(run), recent: recent.map(run),
    inbox: inbox.map(({ id, threadId, projectId, kind }) => ({ id, threadId, projectId, kind })),
  };
}

/** What Local IDE's store said last. */
let kept: { at: number; activity: LocalIdeActivity | null } | null = null;
// (By a clock that only goes on: the computer's own can be set.)
/** The work in Local IDE. While its store cannot be read (it is locked, or being moved) it is for a minute what it was, and no other app has to wait for it. */
export async function localideWork(read: () => Promise<LocalIdeActivity | null> = readLocalIdeActivity): Promise<{ activity: LocalIdeActivity | null; missed: boolean }> {
  const at = performance.now();
  try {
    const activity = await read();
    if (!kept || at >= kept.at) kept = { at, activity };
    return { activity, missed: false };
  } catch { return { activity: kept && performance.now() - kept.at < 60_000 ? kept.activity : null, missed: true }; }
}
/**
 * What the city may show of the work on this computer. `fresh`: nothing that was looked up before this was asked, and
 * the apps that did not answer are named (their sessions in it are the last ones known). `studio`: what Operations said last.
 */
export async function activityFeed(visible: () => boolean, fresh = false, read: () => Promise<LocalIdeActivity | null> = readLocalIdeActivity, studio: () => Promise<Seen> = studioNow): Promise<ActivityFeed> {
  if (!visible()) return { available: false };
  const [{ activity, missed }, local, ops] = await Promise.all([localideWork(read), fresh ? freshSessions() : localSessions().then((found) => ({ found, unsure: [] as string[] })), studio()]);
  // Hidden while it was being read: then it is hidden.
  if (!visible()) return { available: false };
  const unsure = fresh ? { unsure: [...local.unsure.filter((one) => !one.includes(':') || isMet(one)), ...(missed ? ['localide'] : [])] } : {};
  // (What Operations says itself is not also taken from the files it writes for OpenWorld: it would be there twice.)
  const found = ops.feed.state === 'on' ? local.found.filter((s) => !isCard(s)) : local.found, businessAt = businessesAt(ops.places), all = withStudio(withLocalSessions(activity, found, businessAt), ops, businessAt);
  return activity || all.active.length || all.recent.length ? { available: true, activity: cityActivity(all), ...unsure } : { available: false, ...unsure };
}
