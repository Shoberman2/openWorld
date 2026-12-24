// Recorded clips while private repos are hidden: only one of a repo that is known to be public, and is the very one it was
// made of, is listed or sent, whoever had its link before, and also when that changed while it was on its way. Where it is
// kept is not said. Saving goes on, no file is touched, and all of it is back when they are shown. Real HTTP, over a
// connection that only exists in here: nothing listens on a port.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request, type IncomingMessage, type OutgoingHttpHeaders } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { duplexPair } from 'node:stream';
import { setTimeout as wait } from 'node:timers/promises';
import test, { after, mock } from 'node:test';
import express, { type NextFunction, type Request, type Response as Answer } from 'express';
import type { ClipInfo, ServerMsg } from '../shared/types.ts';

const video = (size: number, fill: number) => { const b = Buffer.alloc(size, fill); b.write('ftyp', 4); return b; };
// The folder it is all kept in has a private name.
const root = mkdtempSync(join(tmpdir(), 'ow-clips-')), home = join(root, 'hunter2'), dir = join(home, 'clips'), before = { ...process.env };
after(() => { process.env = before; mock.restoreAll(); rmSync(root, { recursive: true, force: true }); });
Object.assign(process.env, { HOME: root, USERPROFILE: root, OPENWORLD_HOME: home, GITHUB_TOKEN: 'played', PATH: root });
delete process.env.OPENWORLD_PUBLIC_ONLY;
delete process.env.OPENWORLD_NO_GITHUB;

// GitHub, as far as the list of repos goes: name, private, id, main branch. It can stop being public there, and an answer can be slow.
let repos: [name: string, isPrivate: unknown, id?: string, branch?: string][] = [['Shop', false], ['Vault', true], ['Odd', undefined]];
/** What else was asked of it: the files of a repo, to find its logo. */
const looked: string[] = [];
let slow: Promise<void> | null = null, lists = 0;
const now = new Date().toISOString();
mock.method(globalThis, 'fetch', async (url: string, init?: { body?: string }) => {
  if (!String(url).endsWith('/graphql')) { looked.push(String(url)); return new Response('', { status: 404 }); }
  lists++;
  assert.match(String(init?.body), /nodes \{\\n\s+id name /);
  const nodes = repos.map(([name, isPrivate, id = `R_${name}`, branch]) => ({ id, name, isPrivate, description: '', diskUsage: 1, pushedAt: now, createdAt: now, stargazerCount: 0, homepageUrl: '', isArchived: false, url: '', owner: { login: 'sam' }, primaryLanguage: null, pullRequests: { totalCount: 0 }, defaultBranchRef: branch ? { name: branch, target: null } : null }));
  await slow;
  return Response.json({ data: { viewer: { repositories: { pageInfo: { hasNextPage: false }, nodes } } } });
});
/** The list of repos is asked for again after ten minutes. */
const clock = Date.now;
let ahead = 0;
mock.method(Date, 'now', () => clock() + ahead);
const later = () => { ahead += 11 * 60_000; };

mkdirSync(dir, { recursive: true });
const small = video(3072, 31), big = video(6_000_000, 32);
const note = (name: string, sidecar?: unknown) => { writeFileSync(join(dir, `${name}.mp4`), /^big/.test(name) ? big : small); if (sidecar !== undefined) writeFileSync(join(dir, `${name}.mp4.json`), typeof sidecar === 'string' ? sidecar : JSON.stringify(sidecar)); };

const { clipRepos, registerClips, cutHiddenClips } = await import('./clips.ts'), { listRepos, resetToken } = await import('./github.ts'), { writeConfig } = await import('./config.ts');
const app = express(), server = createServer(app), told: ServerMsg[] = [];
registerClips(app, (msg) => told.push(msg));
// What index.ts does with an error.
app.use((err: { status?: number; message: string }, _req: Request, res: Answer, _next: NextFunction) => { res.status(err.status ?? 500).json({ error: err.message }); });
// What the setting's route does (server/index.ts), and that pages hear of the repos, when they connect as well.
const hide = (on: boolean) => { writeConfig({ hidePrivate: on }); cutHiddenClips(); };
const index = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');
assert.match(index, /writeConfig\(\{ hidePrivate: [^\n]*\n[^\n]*\n\s*cutHiddenClips\(\);/);
assert.match(index, /registerClips\(app, \(msg\) => broadcastAll\(msg\)\);/);
assert.match(index, /function greet\([^\n]*\n\s*noteSocket\(client, req\);\n\s*client\.send\(JSON\.stringify\(clipRepos\(\)\)\);/);
assert.equal(index.match(/\.on\('connection', greet\)/g)?.length, 2);

type Ask = { method?: string; headers?: OutgoingHttpHeaders; body?: Buffer; /** The rest of the body waits for this. */ until?: Promise<void> };
const send = async (path: string, o: Ask = {}): Promise<IncomingMessage> => {
  const [here, there] = duplexPair();
  // One end of it that is cut off is noticed at the other, as with a real one.
  there.once('close', () => { if (!there.writableFinished) here.destroy(); });
  server.emit('connection', there);
  const req = request({ path, method: o.method, headers: { host: 'localhost', connection: 'close', ...o.headers }, createConnection: () => here as never });
  if (o.until) { req.write(o.body!.subarray(0, 100)); void o.until.then(() => req.end(o.body!.subarray(100))); } else req.end(o.body);
  const [res] = await once(req, 'response') as [IncomingMessage];
  return res;
};
const read = async (res: IncomingMessage) => { const all: Buffer[] = []; for await (const part of res) all.push(part as Buffer); return Buffer.concat(all); };
const get = async (path: string, o: Ask = {}) => { const res = await send(path, o); return { status: res.statusCode, headers: res.headers, body: await read(res) }; };
const list = async () => JSON.parse(String((await get('/api/clips')).body)) as ClipInfo[], names = async () => (await list()).map((c) => c.name).sort();
const link = (name: string) => `/api/clips/${name}`, status = async (name: string) => (await get(link(name), { method: 'HEAD' })).status;
const post = (repo: string, repoId?: string, until?: Promise<void>, take?: string) => get(`/api/clips?${new URLSearchParams({ repo, ...(repoId === undefined ? {} : { repoId }), ...(take === undefined ? {} : { take }), kind: 'orbit', aspect: '9:16', seconds: '10' })}`, { method: 'POST', headers: { 'content-type': 'video/mp4', 'content-length': small.length }, body: small, until });
const tell = async (path: string) => { const { status, body } = await get(path, { method: 'POST' }); assert.equal(status, 200); return JSON.parse(String(body)); };
const begin = async (repo: string, repoId: string) => (await tell(`/api/clip-takes?${new URLSearchParams({ repo, repoId })}`)).take as string, end = async (take: string) => (await tell(`/api/clip-takes/${encodeURIComponent(take)}/end`)).public as boolean;
/** A take of a repo that was public all the while. */
const filmed = async (repo: string, repoId: string) => { const take = await begin(repo, repoId); assert.deepEqual([/^[\w-]{36}$/.test(take), await end(take)], [true, true]); return take; };
/** What is said of one that is saved and may not be seen: for now, or never while they are hidden. Not which one it is, nor why. */
const UNSAID = { name: '', url: '', path: '', repo: '', kind: 'orbit', aspect: '9:16', bytes: small.length, takenAt: '', hidden: true }, NEVER = { ...UNSAID, unclassified: true };

test('while private repos are hidden only clips of public ones can be had', async () => {
  note('public', { repo: 'Shop', repoId: 'R_Shop', kind: 'orbit', aspect: '16:9' });
  note('public-case', { repo: 'sHOP', repoId: 'R_Shop' });
  note('big-public', { repo: 'Shop', repoId: 'R_Shop' });
  note('big-private', { repo: 'Vault', repoId: 'R_Vault' });
  note('private', { repo: 'Vault', kind: 'orbit' });
  note('unknown', { repo: 'Elsewhere', repoId: 'R_Elsewhere' });
  note('odd', { repo: 'Odd', repoId: 'R_Odd' });
  note('unclassified', { repo: '' });
  note('no-repo', { kind: 'orbit' });
  note('no-sidecar');
  note('altered', { repo: 'Shop', repoId: 'R_Shop', altered: true });
  // Its name says nothing by itself: not as it was saved before, not with the id of another one, and not an id under another name.
  note('name-only', { repo: 'Shop' });
  note('namesake', { repo: 'Shop', repoId: 'R_Before' });
  note('other-name', { repo: 'Vault', repoId: 'R_Shop' });
  note('id-only', { repoId: 'R_Shop' });
  note('empty-id', { repo: 'Shop', repoId: '' });
  // What makes no sense says nothing, and does not stand in the way of the others.
  for (const [name, text] of Object.entries({ broken: '{"repo":"Shop","repoId":"R_Shop"', nothing: 'null', list: '["Shop"]', words: '"Shop"', names: '{"repo":["Shop"],"repoId":"R_Shop"}', number: '{"repo":7,"repoId":7}', object: '{"repo":{"name":"Shop"},"repoId":"R_Shop"}', ids: '{"repo":"Shop","repoId":["R_Shop"]}' })) note(name, text);
  const PUBLIC = ['big-public', 'public', 'public-case'].map((n) => `${n}.mp4`).sort(), files = readdirSync(dir).filter((f) => f.endsWith('.mp4')), bytes = new Map(readdirSync(dir).map((f) => [f, readFileSync(join(dir, f))]));

  await listRepos();
  // Shown: all of them, as before, and each link was opened once.
  const all = await list(), shown = await get(link('private.mp4'));
  assert.deepEqual(all.map((c) => c.name).sort(), [...files].sort());
  assert.deepEqual(all.find((c) => c.name === 'private.mp4'), { name: 'private.mp4', url: link('private.mp4'), path: '~/hunter2/clips/private.mp4', repo: 'Vault', kind: 'orbit', aspect: '', bytes: 3072, takenAt: 'private.mp4' });
  assert.deepEqual([shown.status, shown.headers['content-type'], shown.body.equals(small)], [200, 'video/mp4', true]);
  const part = await get(link('private.mp4'), { headers: { range: 'bytes=0-9' } });
  assert.deepEqual([part.status, part.body.equals(small.subarray(0, 10))], [206, true]);
  assert.equal((await get(link('private.mp4'), { headers: { 'if-none-match': String(shown.headers.etag) } })).status, 304);

  // One of each is on its way when they are hidden, and nobody has read much of it yet.
  const late = await send(link('big-private.mp4')), open = await send(link('big-public.mp4'));
  hide(true);
  await assert.rejects(read(late), 'it ends before its end');
  assert.ok((await read(open)).equals(big));
  assert.deepEqual(await names(), PUBLIC);
  // Of a public one it is said what it is of, and not where it is.
  assert.deepEqual((await list()).find((c) => c.name === 'public.mp4'), { name: 'public.mp4', url: link('public.mp4'), path: '', repo: 'Shop', kind: 'orbit', aspect: '16:9', bytes: 3072, takenAt: 'public.mp4' });
  for (const o of [{}, { method: 'HEAD' }, { headers: { range: 'bytes=0-9' } }, { headers: { range: 'bytes=5-', 'if-range': String(shown.headers.etag) } }, { headers: { 'if-none-match': String(shown.headers.etag) } }, { headers: { 'if-modified-since': new Date(clock() + 60_000).toUTCString() } }]) {
    const none = await get(link('never-was.mp4'), o);
    for (const name of files) {
      const { status, headers, body } = await get(link(name), o);
      assert.equal(headers['cache-control'], 'no-store', name);
      assert.equal(none.status, 404);
      if (PUBLIC.includes(name)) assert.ok([200, 206, 304].includes(status!), `${name} ${status}`);
      // Like one that never was there, in all that is said.
      else assert.deepEqual([status, body.length, Object.keys(headers).sort()], [none.status, 0, Object.keys(none.headers).sort()], name);
    }
  }
  assert.equal((await get('/api/clips')).headers['cache-control'], 'no-store');

  // Saved while they are hidden: kept whole, counted once, and only of a public one it is said that it is there.
  // (A file is named after the millisecond it came in.)
  const save = async (repo: string, repoId?: string) => { await wait(3); const r = await post(repo, repoId); assert.deepEqual([r.status, r.headers['cache-control']], [200, 'no-store']); return JSON.parse(String(r.body)) as ClipInfo; };
  const unsaid: [string, string?][] = [['Vault', 'R_Vault'], ['Vault'], [''], ['Elsewhere', 'R_Elsewhere'], ['Shop+', 'R_Shop'], ['Shop'], ['Shop', 'R_Before'], ['Shop', 'R_Vault'], ['Vault', 'R_Shop'], ['Odd', 'R_Odd'], ['Shop', 'R_Shop hunter2']];
  for (const [repo, id] of unsaid) {
    const was = new Set(readdirSync(dir)), said = await save(repo, id), made = readdirSync(dir).filter((f) => !was.has(f)).sort();
    // (This one says of which repo it is, if only that had the name.)
    assert.deepEqual(said, `${repo} ${id}` === 'Vault R_Shop' ? UNSAID : NEVER);
    assert.equal(made.length, 2);
    assert.ok(readFileSync(join(dir, made[0])).equals(small));
    assert.equal((await get(link(made[0]))).status, 404);
    // Written down as the page said it, and never made up here. Not of one that is private, or may be, or is not known.
    const { repoId } = JSON.parse(readFileSync(join(dir, made[1]), 'utf8'));
    assert.equal(repoId, id === 'R_Shop' ? id : undefined);
  }
  const kept = await save('Shop', 'R_Shop');
  assert.deepEqual([kept.repo, kept.path, kept.hidden, kept.unclassified, (await get(kept.url)).status], ['Shop', '', undefined, undefined, 200]);
  const events = readFileSync(join(home, 'events.jsonl'), 'utf8');
  assert.equal(events.match(/clip_file_saved/g)?.length, unsaid.length + 1);
  assert.doesNotMatch(events, /R_|Shop|Vault|hunter2/);
  // (The list stops at sixty: those that are hidden do not take the place of one that is not.)
  for (let i = 0; i < 61; i++) writeFileSync(join(dir, `z${i}.mp4`), small);
  assert.deepEqual(await names(), [...PUBLIC, kept.name].sort());
  for (let i = 0; i < 61; i++) rmSync(join(dir, `z${i}.mp4`));

  // It is private on GitHub now, or nobody can say (no list of repos): then neither is any other.
  repos = [['Shop', true], ['Vault', true]];
  resetToken();
  await listRepos();
  assert.deepEqual([await names(), (await get(link('public.mp4'))).status], [[], 404]);
  resetToken();
  assert.deepEqual([await names(), (await get(link('public.mp4'))).status], [[], 404]);

  // Shown again: every one is there, byte for byte, and no file was changed or taken away.
  hide(false);
  assert.equal((await list()).length, files.length + unsaid.length + 1);
  assert.ok((await get(link('private.mp4'))).body.equals(small));
  for (const [file, was] of bytes) assert.ok(readFileSync(join(dir, file)).equals(was), file);
  process.env.OPENWORLD_PUBLIC_ONLY = '1';
  assert.deepEqual([await names(), (await get(link('private.mp4'))).status], [[], 404]);
  delete process.env.OPENWORLD_PUBLIC_ONLY;
});

test('a clip on its way ends when its repo is public no more, whatever older answers say', async () => {
  for (const f of readdirSync(dir)) rmSync(join(dir, f));
  note('big-shop', { repo: 'Shop', repoId: 'R_Shop' });
  note('big-other', { repo: 'Other', repoId: 'R_Other' });
  note('vault', { repo: 'Vault' });
  note('vault-id', { repo: 'Vault', repoId: 'R_Vault' });
  const first: typeof repos = [['Shop', false], ['Other', false], ['Vault', true]];
  /** Asks for the list, and has the answer wait. What is in it is as it was when it was asked for. */
  const ask = () => { let go = () => {}; slow = new Promise<void>((ok) => { go = ok; }); const answer = listRepos(); return { answer, settle: async () => { await wait(1); slow = null; }, go }; };
  const last = () => (told.at(-1) as Extract<ServerMsg, { type: 'clips:public' }>).repos.map((r) => r.id);
  repos = first;
  resetToken();
  await listRepos();
  hide(true);
  assert.deepEqual([told.at(-1), clipRepos()], Array(2).fill({ type: 'clips:public', repos: [{ id: 'R_Shop', name: 'Shop' }, { id: 'R_Other', name: 'Other' }] }));

  // Hidden all along, and the next list has it as private: it ends there, and the other one goes on to its end.
  const [shop, other] = [await send(link('big-shop.mp4')), await send(link('big-other.mp4'))], asked = lists;
  repos = [['Shop', true], ['Other', false], ['Vault', true]];
  later();
  await listRepos();
  assert.equal(lists, asked + 1);
  await assert.rejects(read(shop), 'it ends before its end');
  assert.ok((await read(other)).equals(big));
  assert.deepEqual([await status('big-shop.mp4'), await status('big-other.mp4'), last()], [404, 200, ['R_Other']]);

  // Another account: nothing is known of any repo until its list is in, and nothing more was asked for that.
  const gone = await send(link('big-other.mp4'));
  resetToken();
  await assert.rejects(read(gone), 'it ends before its end');
  assert.deepEqual([await status('big-other.mp4'), await names(), last(), lists], [404, [], [], asked + 1]);
  // It has repos of the same names, and all of them are public. The clips are not of those.
  repos = [['Shop', false, 'R_2'], ['Other', false, 'R_3'], ['Vault', false, 'R_4']];
  await listRepos();
  assert.deepEqual([await names(), last()], [[], ['R_2', 'R_3', 'R_4']]);
  // One of the first account that is only saved now is not taken for one of those either, with its id or without.
  const through: (() => void)[] = [];
  repos = first;
  resetToken();
  await listRepos();
  const take = await filmed('Shop', 'R_Shop');
  const late = [['Shop', 'R_Shop', take], ['Vault', '', '']].map(([repo, id, take]) => post(repo, id, new Promise<void>((ok) => { through.push(ok); }), take));
  await wait(5);
  repos = [['Shop', false, 'R_2'], ['Vault', false, 'R_4']];
  resetToken();
  await listRepos();
  for (const go of through) { go(); await wait(5); }
  assert.deepEqual((await Promise.all(late)).map(({ status, body }) => [status, JSON.parse(String(body))]), [[200, UNSAID], [200, NEVER]]);
  assert.deepEqual(await names(), []);

  // An answer from before the account changed says nothing about it, whether it comes before the new one or after it.
  repos = [...first, ['Early', false, 'R_Early', 'theirs']];
  resetToken();
  const early = ask();
  await early.settle();
  resetToken();
  early.go();
  // Nobody asked for the new one yet, so there is none: whoever waited for the earlier one gets nothing of it.
  assert.deepEqual(await early.answer, []);
  assert.deepEqual([await names(), last()], [[], []]);
  // Nor is anything in it looked up or remembered: a repo of that name in the new account is looked up as its own, once.
  repos = [['Early', false, 'R_5']];
  await listRepos();
  await wait(5);
  assert.deepEqual(looked.filter((url) => url.includes('/Early/')), ['https://api.github.com/repos/sam/Early/git/trees/main?recursive=1']);
  repos = first;
  resetToken();
  const old = ask();
  await old.settle();
  resetToken();
  repos = [['Shop', false, 'R_2']];
  await listRepos();
  old.go();
  assert.deepEqual((await old.answer).map((r) => r.id), ['R_2']);
  assert.deepEqual([await names(), last()], [[], ['R_2']]);
  // The same without another account: the one that was asked for last counts, and whoever asked before that has it too.
  repos = first;
  resetToken();
  await listRepos();
  // (Back in the first account its own clips are there again, with the one that was saved late.)
  assert.deepEqual([(await names()).length, (await list()).map((c) => c.repo).sort()], [3, ['Other', 'Shop', 'Shop']]);
  later();
  const slower = ask();
  await slower.settle();
  repos = [['Shop', true], ['Other', false], ['Vault', true]];
  await listRepos();
  slower.go();
  assert.deepEqual((await slower.answer).map((r) => r.name), ['Other']);
  assert.deepEqual([await status('big-shop.mp4'), await status('big-other.mp4'), last()], [404, 200, ['R_Other']]);

  // Shown, a change of the list ends nothing.
  hide(false);
  const any = await send(link('big-shop.mp4'));
  resetToken();
  assert.ok((await read(any)).equals(big));
});

test('what a clip was saved as stays so, and the page is told when that is nothing', async () => {
  for (const f of readdirSync(dir)) rmSync(join(dir, f));
  const list = async (...now: typeof repos) => { repos = now; later(); await listRepos(); };
  const save = async (repo: string, id?: string, take?: string) => { await wait(3); return JSON.parse(String((await post(repo, id, undefined, take)).body)) as ClipInfo; };
  const last = () => readdirSync(dir).filter((f) => f.endsWith('.mp4')).sort().at(-1)!;
  for (const hidden of [false, true]) {
    hide(hidden);
    // Private here by now, whatever the page knows of it: its id is not kept, and it is not public later.
    await list(['Shop', true], ['Vault', true]);
    const gone = await save('Shop', 'R_Shop'), lost = last();
    assert.deepEqual([gone.unclassified, gone.hidden, gone.url], hidden ? [true, true, ''] : [true, undefined, link(lost)]);
    assert.doesNotMatch(readFileSync(join(dir, `${lost}.json`), 'utf8'), /R_Shop/);
    // Nothing is known at the moment. It was public while it was filmed: its id is kept, and it is there when the same repo
    // is. Nobody can say that it was: it is of no known repo.
    await list(['Shop', false], ['Vault', true]);
    const take = await filmed('Shop', 'R_Shop');
    resetToken();
    const now = await save('Shop', 'R_Shop', take), kept = last(), said = await save('Shop', 'R_Shop'), unseen = last();
    assert.deepEqual([now.unclassified, now.hidden, said.unclassified, said.hidden], [undefined, hidden || undefined, true, hidden || undefined]);
    hide(true);
    assert.deepEqual([await status(lost), await status(kept), await status(unseen)], [404, 404, 404]);
    await list(['Shop', false, 'R_2'], ['Vault', false]);
    assert.deepEqual([await status(lost), await status(kept), await status(unseen)], [404, 404, 404]);
    await list(['Shop', false], ['Vault', false]);
    assert.deepEqual([await status(lost), await status(kept), await status(unseen)], [404, 200, 404]);
    hide(false);
    assert.ok((await get(link(lost))).body.equals(small));
  }
});

test('the server itself follows whether a repo stays public while it is filmed', async () => {
  for (const f of readdirSync(dir)) rmSync(join(dir, f));
  const first: typeof repos = [['Shop', false], ['Other', false], ['Vault', true], ['Odd', undefined]];
  const list = async (now: typeof repos) => { repos = now; later(); await listRepos(); };
  const back = () => list(first);
  /** Saves one. Whether it is of the shop, by what is written down. */
  const kept = async (take: string | undefined, repo = 'Shop', id = 'R_Shop') => {
    await wait(3);
    const was = new Set(readdirSync(dir)), { status, body } = await post(repo, id, undefined, take), info = JSON.parse(String(body)) as ClipInfo;
    const [file, note] = readdirSync(dir).filter((f) => !was.has(f)).sort(), { repoId } = JSON.parse(readFileSync(join(dir, note), 'utf8'));
    assert.deepEqual([status, readFileSync(join(dir, file)).equals(small), info.unclassified], [200, true, repoId ? undefined : true]);
    assert.ok([undefined, id].includes(repoId));
    return !!repoId;
  };
  for (const hidden of [false, true]) {
    hide(hidden);
    resetToken();
    await back();
    // Public all the while. Other lists come in meanwhile, one of them asked for before the last, and one goes wrong.
    const take = await begin('sHOP', 'R_Shop');
    await list([['Shop', false], ['New', false]]);
    let go = () => {};
    slow = new Promise<void>((ok) => { go = ok; });
    later();
    repos = [['Shop', true]];
    const older = listRepos();
    await wait(1);
    slow = null;
    await back();
    go();
    await older;
    assert.deepEqual([await end(take), await kept(take)], [true, true]);
    // It is told once, and not again.
    assert.equal(await kept(take), false);

    // Not public for a moment, by any list: no later list makes up for it, and nobody has to say a word of it.
    const breaks: Record<string, () => unknown> = { 'nobody can say': resetToken, private: () => list([['Shop', true]]), 'may be private': () => list([['Shop', undefined]]), gone: () => list([['Other', false]]), 'another one of that name': () => list([['Shop', false, 'R_2']]), 'another name': () => list([['Store', false, 'R_Shop']]) };
    for (const [why, broken] of Object.entries(breaks)) for (const again of [true, false]) {
      await back();
      const take = await begin('Shop', 'R_Shop'), other = await begin('Other', 'R_Other');
      await broken();
      if (again) await back();
      assert.deepEqual([await end(take), await end(take), await kept(take)], [false, false, false], why);
      await back();
      // A repo that was in all of the lists has nothing to do with it.
      if (why === 'gone') assert.deepEqual([await end(other), await kept(other, 'Other', 'R_Other')], [true, true], why);
      // After the last frame it does not count any more, whatever the list says when it is saved, unless that has it as private.
      const over = await filmed('Shop', 'R_Shop');
      await broken();
      if (again) await back();
      assert.equal(await kept(over), again || !/private/.test(why), why);
    }
    // Neither begun nor ended, over twice, of another repo, or made up.
    await back();
    const open = await begin('Shop', 'R_Shop'), twice = await filmed('Shop', 'R_Shop'), shop = () => filmed('Shop', 'R_Shop');
    assert.deepEqual([await kept(open), await end(twice), await end(open)], [false, false, false]);
    assert.deepEqual([await kept(await shop(), 'Other', 'R_Other'), await kept(await shop(), 'Shop', 'R_Other'), await kept(await shop(), 'Vault', 'R_Shop'), await kept(await shop(), '', 'R_Shop')], [false, false, false, false]);
    for (const none of ['', 'undefined', '__proto__', 'constructor', '../clips', 'R_Shop']) assert.deepEqual([await kept(none), none && await end(none)], [false, none && false], none);
    const two = await shop(), odd = await get(`/api/clips?repo=Shop&repoId=R_Shop&take=${two}&take=${two}`, { method: 'POST', headers: { 'content-type': 'video/mp4', 'content-length': small.length }, body: small });
    assert.equal(JSON.parse(String(odd.body)).unclassified, true);
    // One that is private, may be, is not known, or has another name: the same plain no, and it names nothing.
    for (const [repo, id] of [['Vault', 'R_Vault'], ['Odd', 'R_Odd'], ['Never', 'R_Never'], ['Shop', 'R_Other'], ['Vault', 'R_Shop'], ['Shop', ''], ['', ''], ['', 'R_Shop']]) assert.deepEqual(await tell(`/api/clip-takes?${new URLSearchParams({ repo, repoId: id })}`), { take: '' }, `${repo} ${id}`);
    assert.deepEqual([await tell('/api/clip-takes'), await tell('/api/clip-takes?repo=Shop&repo=Shop&repoId[]=R_Shop'), (await get('/api/clip-takes?repo=Shop&repoId=R_Shop')).status], [{ take: '' }, { take: '' }, 404]);
    // Those that are given up do not pile up: the oldest make room.
    const oldest = await shop(), next = await shop();
    for (let i = 0; i < 31; i++) await begin('Shop', 'R_Shop');
    assert.deepEqual([await kept(oldest), await kept(next)], [false, true]);
  }
  hide(false);
});

test('what goes wrong with a clip does not say where they are kept while private repos are hidden', async () => {
  repos = [['Shop', false]];
  resetToken();
  await listRepos();
  note('shop', { repo: 'Shop', repoId: 'R_Shop' });
  const away = join(root, 'away'), file = join(dir, 'shop.mp4');
  /** The folder is gone, and a file cannot be read. */
  const wrong = async () => {
    const said = [];
    renameSync(dir, away);
    said.push(await get('/api/clips'), await post('Shop', 'R_Shop'));
    renameSync(away, dir);
    chmodSync(file, 0);
    said.push(await get(link('shop.mp4')));
    chmodSync(file, 0o600);
    said.push(await get(link('shop.mp4'), { headers: { range: 'bytes=9999-' } }));
    return said.map((r) => ({ status: r.status, text: `${JSON.stringify(r.headers)} ${r.body}` }));
  };
  const locked = process.getuid?.() !== 0 && process.platform !== 'win32';
  hide(false);
  const open = await wrong();
  assert.deepEqual(open.slice(0, 2).map((r) => [r.status, r.text.includes(dir)]), [[500, true], [500, true]], 'as before');
  hide(true);
  const hidden = await wrong();
  assert.deepEqual(hidden.map((r) => r.status), open.map((r) => r.status));
  assert.equal(hidden[3].status, 416);
  if (locked) assert.ok(hidden[2].status! >= 400);
  for (const { text } of hidden) assert.doesNotMatch(text, /hunter2|clips\/|ENOENT|EACCES/);
  assert.equal(await status('shop.mp4'), 200);
});
