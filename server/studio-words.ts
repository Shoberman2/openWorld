// What Operations says, as the city may show it (shared/studio.ts says what that is). Nothing in here asks for anything. Operations
// is a program of its own and changes by itself: a field that is not known is left out, a word that is not known gets the one that
// is safe, and a number that is not said is not made up.
import { isTeam, niceName, STATE_RANK, type StudioAsk, type StudioBusiness, type StudioFeed, type StudioLine, type StudioPlace, type StudioState, type StudioWork, type Tier } from '../shared/studio.ts';
import { isThreadId } from '../shared/work.ts';

export type Row = Record<string, unknown>;
export const isRow = (x: unknown): x is Row => !!x && typeof x === 'object' && !Array.isArray(x);
export const rows = (x: unknown): Row[] => (Array.isArray(x) ? x.filter(isRow) : []);
/** An id of theirs: "t_qu6vxkc4hxjm", "travel-site". It goes into an address, so nothing else counts as one. */
export const idOf = (x: unknown): string | null => (typeof x === 'string' && /^\w[\w.:-]{0,119}$/.test(x) ? x : null);
export const isoOf = (x: unknown): string | null => { const at = typeof x === 'string' ? Date.parse(x) : NaN; return Number.isNaN(at) ? null : new Date(at).toISOString(); };
/** Text, when it is that. (Anything can come as JSON, also what cannot be made into text at all.) */
export const textOf = (x: unknown): string => (typeof x === 'string' ? x : '');
const countOf = (x: unknown): number | null => (Number.isInteger(x) && (x as number) >= 0 ? x as number : null);
/** What a word of theirs is in here. undefined for one that is not known. */
const known = <T>(words: Record<string, T>, said: unknown): T | undefined => (typeof said === 'string' && Object.hasOwn(words, said) ? words[said] : undefined);

// ---------- words ----------

/** A customer is a code in the records there, and who that is is in the business's own pages. The city can be shown to other people. */
const CUSTOMER = /\bC-[2-9][0-9A-Z]{4}\b/g;
/** A place on this computer in the middle of a sentence. Of that only the last part is told: "It is in /Users/sam/work/shop" is "It is in shop". (Not the path of a web address: that has a host in front.) */
const PLACE = /(?<![\w./~-])(?:file:\/\/)?(?:~|\/(?:Users|home|root|private|tmp|var|opt|usr|etc|Volumes|Library|Applications|System))(?:\/[^\s/'"`<>()[\]{},;:]+)+\/?/g;
const lastOf = (place: string) => { let end = place.length; while (end > 0 && (place[end - 1] === '/' || place[end - 1] === '.')) end--; return place.slice(place.lastIndexOf('/', end - 1) + 1, end) + (place.endsWith('.') ? '.' : ''); };
/** Where somebody gets mail, in any alphabet. (The last part of it has no numbers: "next@16.1.0" is a version.) */
const MAIL = /[\p{L}\p{M}\p{N}._%+'-]{1,64}@(?:[\p{L}\p{M}\p{N}-]{1,63}\.){1,8}(?:\p{L}[\p{L}\p{M}]{1,62}|xn--[a-z\d-]{1,59})(?![\p{L}\p{M}\p{N}-])/gu;
/** What a page can be tricked with, or cannot show: control characters, and the ones that turn the direction of the letters around. */
const UNSEEN = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200e\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g;
/** Words for people, over several lines. */
function prose(said: unknown, most: number): { text: string } {
  const text = textOf(said).slice(0, 200_000).replace(/\r\n?/g, '\n').replace(UNSEEN, '').replace(CUSTOMER, 'a customer').replace(MAIL, 'an address').replace(PLACE, lastOf).split('\n').map((one) => one.trimEnd()).join('\n').trim();
  return { text: text.length > most ? `${text.slice(0, most - 1).trimEnd()}…` : text };
}
/** The same in one line. */
export const line = (said: unknown, most: number): string => prose(textOf(said).slice(0, most * 20).replace(/\s+/g, ' '), most).text;
const orNull = (text: string): string | null => text || null;
/** What Operations answers when something was done, or was not. */
export const saying = (said: unknown, otherwise = ''): string => line(said, 400) || otherwise;

/** A time as Operations writes it: "4:10 PM", "tomorrow 4:10 PM", "Tue 4:10 PM", "Jan 20". */
function timeOf(iso: string, now: number): string {
  const at = new Date(iso), then = +at, time = at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s/g, ' '), day = (ms: number) => new Date(ms).toDateString();
  if (day(then) === day(now)) return time;
  if (day(then) === day(now + 86_400_000)) return `tomorrow ${time}`;
  return Math.abs(then - now) < 6 * 86_400_000 ? `${at.toLocaleDateString('en-US', { weekday: 'short' })} ${time}` : at.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** On one line. What is there and is no text is the same as nothing that is shown. */
const flat = (said: unknown) => (said === null || said === undefined ? '' : typeof said === 'string' ? said.replace(/\s+/g, ' ').trim() : '\u0000');
/** Whether all of something is in these words, or is a number, a mark or an id. */
function toldIn(words: string): (it: unknown) => boolean {
  let left = 5000;
  return function told(it): boolean {
    if (--left < 0) return false;
    if (it === null || it === undefined || typeof it === 'number' || typeof it === 'boolean') return true;
    if (typeof it === 'string') return /^[\w.:@#+%=$,-]{0,200}$/.test(it) || words.includes(flat(it));
    return Object.values(it as object).every(told);
  };
}
/** Whether something is shown as it was said: nothing cut, left out or put in another way. (Where its lines end does not count.) */
const asSaid = (said: unknown, shown: string) => flat(said) === flat(shown);

// ---------- questions ----------

/** The question whether the next work of a business may start. */
const STARTS = 'lines.start';
/** A question that waits, by what it is called: what it says is read in Operations, where it is answered. null for one that is answered, or that is none (each of them has a number there). */
export function askOf(q: Row): StudioAsk | null {
  const id = idOf(q.id), title = line(q.title, 300);
  if (!id || !countOf(q.number) || !title || (q.state !== undefined && q.state !== 'waiting')) return null;
  return { id, business: idOf(q.project), work: idOf(q.task), title, askedAt: isoOf(q.asked_at) ?? '', until: isoOf(q.expires_at), ...(q.kind === STARTS ? { starts: true as const } : {}) };
}

// ---------- work ----------

const STATES: Record<string, StudioState> = { running: 'running', needs_you: 'needs_you', failed: 'failed', queued: 'queued', done: 'done' };
const BY: Record<string, StudioWork['by']> = { agent: 'agent', code: 'code', person: 'you' };
/** The thread of a link to a Local IDE chat, as the city names it (LocalIdeRun.threadId). */
export function threadIn(link: unknown): string | null {
  const scheme = process.env.OPENWORLD_LOCALIDE_SCHEME;
  if (scheme && /^[a-z][a-z0-9-]{2,31}$/.test(scheme) && typeof link === 'string' && link.startsWith(scheme + ':')) link = 'localide' + link.slice(scheme.length);
  const last = typeof link === 'string' ? /^localide:\/\/threads\/[\w-][\w.-]{5,127}\/([^/?#]+)$/.exec(link)?.[1] : undefined;
  try { const id = last && decodeURIComponent(last); return isThreadId(id) ? id : null; } catch { return null; }
}
/** The one thing worth knowing of it, for how it stands. */
function noteOf(t: Row, state: StudioState, title: string, now: number): string | null {
  if (state === 'failed') return orNull(line(textOf(t.error).trim().split('\n')[0], 300));
  if (state === 'done') { const came = line(t.summary, 300); return came && came !== 'Done' && came !== title ? came : null; }
  const waits = orNull(line(t.waiting_for, 300)), due = isoOf(t.due_at), from = isoOf(t.not_before), before = line(rows(t.after)[0]?.title, 160);
  if (state === 'needs_you') return waits ?? (due ? `By ${timeOf(due, now)}` : null);
  if (state === 'queued') return before ? `Starts after "${before}"` : from && Date.parse(from) > now ? `Starts ${timeOf(from, now)}` : waits;
  return null;
}
/** One piece of work. null for one that was called off, or stands in a way that is not known. `asks`: the questions that wait. */
export function workOf(t: Row, asks: StudioAsk[] = [], now = Date.now()): StudioWork | null {
  const id = idOf(t.id), title = line(t.title, 200), by = known(BY, t.kind) ?? (t.role ? 'agent' : 'code'), how = known(STATES, t.state);
  if (!id || !title || !how) return null;
  // What is on your own list waits for you, also when Operations only has it in line.
  const state = by === 'you' && how === 'queued' ? 'needs_you' : how, over = state === 'failed' || state === 'done', began = isoOf(t.started_at), asked = isoOf(t.created_at);
  return {
    id, business: idOf(t.project), team: isTeam(t.department) ? t.department : 'operations', title, state, by, who: by === 'agent' ? orNull(line(t.who, 60)) : null,
    since: state === 'queued' ? asked : began ?? asked, ended: over ? isoOf(t.ended_at) : null, note: noteOf(t, state, title, now), thread: threadIn(t.link),
    ask: (asks.find((a) => a.id === t.approval) ?? asks.find((a) => a.work === id))?.id ?? null,
  };
}

// ---------- the whole picture ----------

const TIERS: readonly Tier[] = ['core', 'active', 'internal', 'maintain', 'parked'];
const OWN_NAME = /^([a-z\d][\w-]*\/[\w.-]+?)(?:\.git)?\/*$/i;
/** "owner/name" on GitHub, from an address of it as git takes them. (Somebody with two accounts calls the second one "github.com-work". What stands in front of an "@" can be a password, and is left where it is.) */
export const repoAt = (address: string): string | null => OWN_NAME.exec(/^(?:(?:https?|ssh|git):\/\/(?:[^/\s]*@)?(?:www\.|ssh\.)?github\.com(?::\d+)?\/+|[\w.-]+@(?:ssh\.)?github\.com(?:-[\w.-]+)?:\/*)(.+)$/i.exec(address.trim())?.[1] ?? '')?.[1] ?? null;
/** The same as Operations says it: that name, or an address. */
export const repoName = (said: unknown): string | null => (typeof said === 'string' ? OWN_NAME.exec(said.trim())?.[1] ?? repoAt(said) : null);
function siteOf(said: unknown): string | null {
  if (typeof said !== 'string' || !said.trim()) return null;
  try { const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(said.trim()) ? said.trim() : `https://${said.trim()}`); return /^https?:$/.test(url.protocol) && !url.username && !url.password ? url.href : null; } catch { return null; }
}
/** "(set 2026-01-20)" is "(set Jan 20)". */
const datesIn = (text: string) => text.replace(/\b(\d{4})-(\d\d)-(\d\d)\b/g, (whole, y, m, d) => { const at = new Date(+y, +m - 1, +d); return Number.isNaN(+at) ? whole : at.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); });

/** Whether an answer is the picture of everything (GET /api/overview): without its businesses it is something else by now. */
export const isOverview = (o: Row) => Array.isArray(o.companies);
/** The businesses in it, as Operations has them, the ones that matter most first. */
export const businessRows = (o: Row): Row[] => rows(o.companies).flatMap((c) => rows(c.projects).map((p) => ({ ...p, company: idOf(c.id) ?? '' })))
  .filter((p) => idOf((p as Row).id)).sort((a, b) => rank(a) - rank(b));
const rank = (p: Row) => { const at = TIERS.indexOf(p.tier as Tier); return at < 0 ? 1 : at; };

/**
 * The feed of the city. `waiting`: the work that waits for an answer (GET /api/tasks?state=needs_you), which is only a number in the
 * overview. `repos`: which repository a business has, where the overview does not say it.
 */
export function feedOf(o: Row, waiting: Row[] = [], repos: ReadonlyMap<string, string | null> = new Map(), now = Date.now()): StudioFeed {
  const asks = rows(o.needs_you).flatMap((q) => askOf(q) ?? []), all = new Map<string, StudioWork>(), mine = rows(o.your_tasks);
  // One that is in two lists was moved between two looks. What waits was asked for last, so that is how it stands.
  for (const t of [...waiting, ...mine, ...rows(o.failures), ...rows(o.running), ...rows(o.next), ...rows(o.done_today)]) { const w = workOf(t, asks, now); if (w && !all.has(w.id)) all.set(w.id, w); }
  const places = businessRows(o), there = new Set(places.map((p) => p.id));
  // (One that has no building stands with Operations itself.)
  const home = <T extends { business: string | null }>(x: T): T => (x.business && !there.has(x.business) ? { ...x, business: null } : x);
  const work = [...all.values()].map(home).sort((a, b) => STATE_RANK[a.state] - STATE_RANK[b.state]), open = asks.map(home);
  const lined = new Map<string, number>();
  for (const t of mine) if (t.state === 'queued') lined.set(textOf(t.project), (lined.get(textOf(t.project)) ?? 0) + 1);
  const businesses = places.map((p): StudioBusiness => {
    const id = p.id as string, said = isRow(p.work) ? p.work : {}, here = (state: StudioState) => work.filter((w) => w.business === id && w.state === state), of = (state: StudioState) => countOf(said[state]) ?? here(state).length;
    const queued = countOf(said.queued);
    return {
      id, name: niceName(line(p.name, 80) || id), company: String(p.company), tier: TIERS.find((t) => t === p.tier) ?? 'active', paused: !!p.paused,
      about: orNull(line(p.about, 300)), hold: orNull(datesIn(line(p.hold, 400))), site: siteOf(p.live_url), repo: repoName(p.repo) ?? repos.get(id) ?? null,
      // What waits for you is every question, and whatever else waits without one. Your own list is in there, so it is not counted as next as well.
      counts: { running: of('running'), failed: of('failed'), done: of('done'), queued: queued === null ? here('queued').length : Math.max(0, queued - (lined.get(id) ?? 0)),
        needs_you: open.filter((a) => a.business === id).length + here('needs_you').filter((w) => !w.ask).length },
    };
  });
  return {
    state: 'on', yours: false, businesses, work, asks: open, at: isoOf(o.now) ?? new Date(now).toISOString(),
  };
}

// ---------- the talk ----------

/** Where the page is, in Operations' words for it: so that "pause this" means something there. The same place is always the same words, because a button only works on the screen that it was shown on. */
export function viewOf(place: unknown): { project: string | null; view: Record<string, string> } {
  const p = isRow(place) ? place : {}, project = idOf(p.business), task = idOf(p.work), question = idOf(p.ask);
  const page = typeof p.page === 'string' && /^[a-z][\w-]{0,30}$/i.test(p.page) ? p.page : project ? 'project' : 'home';
  return { project, view: { page, ...(project ? { project } : {}), ...(task ? { task } : {}), ...(question ? { question } : {}) } };
}
/** The way back: a screen that Operations wants to show. null when that is none. */
function placeOf(view: unknown): StudioPlace | null {
  if (!isRow(view)) return null;
  const business = idOf(view.project), work = idOf(view.task), ask = idOf(view.question), page = idOf(view.page) ?? (view.campaign || view.app === 'mail' ? 'mail' : null);
  return business || work || ask || page ? { ...(business ? { business } : {}), ...(work ? { work } : {}), ...(ask ? { ask } : {}), ...(page ? { page } : {}) } : null;
}
/** What a line of that talk has, as it is read here. */
const SAID = new Set(['id', 'at', 'from', 'text', 'reply', 'did', 'confirm', 'work', 'open']);
/** One line of the talk there: the answer to something that was said in here. */
export function lineOf(m: Row): StudioLine | null {
  const id = idOf(m.id), said = m.text ?? m.reply, text = prose(said, 12_000).text, did = rows(m.did).flatMap((d) => line(d.message, 400) || []);
  if (!id) return null;
  // A button is for what stands above it, so all of that has to be here as it was said, and what it did as well. (Whatever else it may say one day is not shown here, and then a yes is no press.)
  const whole = asSaid(said, text) && rows(m.did).every((d) => asSaid(d.message, line(d.message, 400))), beside = Object.entries(m).filter(([key]) => !SAID.has(key)).map(([, it]) => it);
  let there = rows(m.confirm).length > 0 && !toldIn(`${flat(said)} ${rows(m.did).map((d) => flat(d.message)).join(' ')}`)(beside);
  const buttons = rows(m.confirm).flatMap((c, i): StudioLine['buttons'] => {
    const n = countOf(c.n) ?? i, label = line(c.label, 700), given = isRow(c.params) ? c.params : {};
    // (A screen to open is for the page itself, and does nothing.)
    if (c.action === 'open') { const open = placeOf(given); return open && label ? [{ n, label, open }] : []; }
    // A press is a yes to what stands here: "Refund C-7K2MW?" is no offer any more without whom.
    // (An answer to pick is said for you, so that has to be what was meant as well. What the others do it with is not shown there either: the label says it.)
    const say = c.action === 'say' ? prose(given.text, 6000).text : undefined, { n: _n, action: _action, label: _label, params: _params, ...beside } = c;
    if (label && whole && asSaid(c.label, label) && (say === undefined || (say && asSaid(given.text, say))) && toldIn(`${flat(said)} ${flat(c.label)}`)(beside)) return [{ n, label, ...(say ? { say } : {}) }];
    there = true;
    return [];
  });
  const work = rows(m.work).flatMap((w) => { const key = idOf(w.id), title = line(w.title, 200); return key && title ? [{ id: key, title }] : []; });
  return { id, from: m.from === undefined || m.from === 'studio' ? 'studio' : 'you', at: isoOf(m.at), text, did, buttons, work, open: placeOf(m.open), ...(there ? { there } : {}) };
}
