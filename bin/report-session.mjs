#!/usr/bin/env node
// Tells OpenWorld that a session of another app is at work, for apps whose sessions it cannot see by itself. Nothing runs
// this until you add it to that app's hooks yourself (README, "Add an app with its own hook").
//
//   node report-session.mjs <app> <working|waiting|idle|failed|closed> [--id ID] [--dir FOLDER] [--model NAME]
//   <app>: antigravity, gemini, cursor, opencode or other
//   A program of your own ("other") can say more: --name "Nightly Build" --title "Build the site" --note "The disk is full"
//   --link http://localhost:8080/jobs/7. Say "working" again at least every half hour, or it counts as cut off.
//
// Without --id and --dir they are taken from the JSON that the app gives its hooks. That can hold what was asked and what a
// tool said: of all of it only the session's id, its folder and its model are used. They are written to one small file in
// ~/.openworld/sessions, and nowhere else. It asks nothing, answers nothing, sends nothing, and never holds the app up: when
// something is wrong it does nothing.
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';

const APPS = ['antigravity', 'gemini', 'cursor', 'opencode', 'other'], STATES = ['working', 'waiting', 'idle', 'failed', 'closed'];
/** Antigravity by the folder that it keeps its conversations in. */
const SURFACES = { antigravity: 'app', 'antigravity-cli': 'cli', 'antigravity-ide': 'ide' };
const [app, state, ...rest] = process.argv.slice(2);
const flag = (name) => { const at = rest.indexOf(`--${name}`); return at < 0 ? undefined : rest[at + 1]; };
const text = (...of) => of.find((x) => typeof x === 'string' && x);

/** What the app gives its hook. No answer in two seconds, or far too much of it, is none. */
function given() {
  if (process.stdin.isTTY) return Promise.resolve({});
  return new Promise((done) => {
    const pieces = [];
    let size = 0;
    const end = (value) => { clearTimeout(timer); process.stdin.destroy(); done(value); };
    const timer = setTimeout(() => end({}), 2000);
    process.stdin.on('data', (piece) => { pieces.push(piece); if ((size += piece.length) > 32_000_000) end({}); });
    process.stdin.on('error', () => end({}));
    process.stdin.on('end', () => { try { end(JSON.parse(Buffer.concat(pieces).toString('utf8')) ?? {}); } catch { end({}); } });
  });
}

function report(said) {
  if (!APPS.includes(app) || !STATES.includes(state)) return `Use: report-session.mjs <${APPS.join('|')}> <${STATES.join('|')}> [--id ID] [--dir FOLDER] [--model NAME] [--name NAME] [--title TITLE] [--note WORDS] [--link http://localhost:PORT/…]`;
  const id = flag('id') ?? text(said.conversationId, said.conversation_id, said.session_id);
  if (!/^\w[\w-]{7,63}$/.test(id ?? '')) return 'There is no session id to report.';
  // A helper is part of the conversation it works for.
  const root = text(said.rootConversationId, said.parent_conversation_id);
  if (root && root !== id) return '';
  const folder = join(process.env.OPENWORLD_HOME || join(homedir(), '.openworld'), 'sessions'), file = join(folder, `${app}-${createHash('sha256').update(id).digest('hex').slice(0, 32)}.json`);
  if (state === 'closed') { rmSync(file, { force: true }); return ''; }
  let before = {};
  try { before = JSON.parse(readFileSync(file, 'utf8')) ?? {}; } catch { /* This is the first. */ }
  // (One that does not say where it works is where it was.)
  const named = flag('dir'), dir = named ? resolve(named) : text(said.cwd, said.workspacePaths?.[0], said.workspace_roots?.[0], before.id === id ? before.dir : undefined) ?? homedir();
  if (!isAbsolute(dir)) return 'The folder has to be a full path.';
  const now = new Date().toISOString(), model = text(flag('model'), said.modelName, said.model);
  // A turn that goes on began when it was first reported. (Never after `now`: two hooks can run at the same moment.)
  const over = (s) => s === 'idle' || s === 'failed', since = !over(state) && !over(before.state) && Date.parse(before.since) <= Date.parse(now) ? before.since : before.id === id && over(state) && Date.parse(before.since) <= Date.parse(now) ? before.since : now;
  // Not every hook is told where the conversation is kept. One that does not say leaves it what it was said to be before.
  const known = before.id === id && Object.values(SURFACES).includes(before.surface) ? before.surface : undefined;
  const surface = app === 'antigravity' ? SURFACES[/[\\/]\.gemini[\\/](antigravity(?:-cli|-ide)?)[\\/]/.exec(text(said.transcriptPath) ?? '')?.[1]] ?? known : undefined;
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  // Its own files of sessions that ended days ago.
  for (const name of readdirSync(folder)) if (/^[a-z]+-[0-9a-f]{32}\.json(?:\.\d+)?$/.test(name)) try { if (statSync(join(folder, name)).mtimeMs < Date.now() - 2 * 86_400_000) rmSync(join(folder, name)); } catch { /* Gone already. */ }
  const next = `${file}.${process.pid}`;
  // What a program of your own says of itself and of this job. What is left out stays as it was said before, but for how it went.
  const mine = app !== 'other' ? {} : Object.fromEntries(['name', 'title', 'link', 'note'].map((key) => [key, flag(key) ?? (key !== 'note' && before.id === id ? before[key] : undefined)]).filter(([, said]) => typeof said === 'string' && said).map(([key, said]) => [key, said.slice(0, 1000)]));
  writeFileSync(next, JSON.stringify({ v: 1, app, id, dir, state, at: now, since, ...mine, ...(/^[\w.:/ -]{1,80}$/.test(model ?? '') ? { model } : {}), ...(surface ? { surface } : {}) }), { mode: 0o600 });
  renameSync(next, file);
  return '';
}

let said = {};
try { if (!flag('id') || !flag('dir')) said = await given(); const wrong = report(said && typeof said === 'object' ? said : {}); if (wrong) console.error(wrong); } catch (e) { console.error(e instanceof Error ? e.message : String(e)); }
// Hooks answer in JSON. This is the one that changes nothing: Antigravity wants a word when it stops, and any but "continue" lets it.
console.log(said?.hookEventName === 'Stop' ? '{"decision":"stop"}' : '{}');
