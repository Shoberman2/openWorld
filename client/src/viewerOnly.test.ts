// The page shows work, and acts on it in one place only: the talk with the bot, where you ask for it yourself. What Operations asks
// you is answered in Operations: the page only opens it there. An agent's line brings the window of its session to the front, and does
// nothing in it. Nothing else in the page asks a server to start, answer, approve, stop or delegate anything, and what used to lead
// there (links, shortcuts, saved places, the boardroom command) leads nowhere else.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const here = dirname(fileURLToPath(import.meta.url)), read = (...path: string[]) => readFileSync(join(here, ...path), 'utf8');
const sources = (readdirSync(here, { recursive: true }) as string[]).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts')).map((f) => ({ f: f.replaceAll('\\', '/'), text: read(f) }));

test('only the talk with the bot calls a route that acts on work', () => {
  const called = new Set<string>();
  for (const { f, text } of sources) {
    assert.doesNotMatch(text, /\/api\/(?:chat|talk|office|masters|schedules|city|boardroom)\b/, f);
    assert.equal(/\/api\/bot\b/.test(text), f === 'work/conversation.ts', f);
    assert.equal(/\/api\/work\b/.test(text), f === 'work/card.ts', f);
    assert.equal(/\/api\/studio\b/.test(text), f === 'studio/store.ts', f);
    for (const [, path] of text.matchAll(/['"`](\/api\/[\w/-]*)/g)) called.add(path.replace(/\/$/, ''));
  }
  // Everything that is left, to be looked at when one is added.
  assert.deepEqual([...called].sort(), ['/api/agents', '/api/bot', '/api/bot/answer', '/api/bot/press', '/api/bot/stop', '/api/briefing', '/api/briefing/seen', '/api/connections', '/api/events', '/api/geo/reverse', '/api/geo/search', '/api/github/login', '/api/github/login/poll', '/api/local/chair', '/api/local/folders', '/api/local/projects', '/api/localide/activity', '/api/me', '/api/photos', '/api/projects', '/api/providers', '/api/providers/compat', '/api/pulse', '/api/repos', '/api/settings/hide-private', '/api/settings/showcase', '/api/showcase', '/api/studio', '/api/studio/open', '/api/team', '/api/team/emote', '/api/team/host', '/api/team/join', '/api/team/leave', '/api/team/ping', '/api/team/settings', '/api/tiles/air', '/api/tiles/dem', '/api/tiles/sat', '/api/tiles/v', '/api/token', '/api/usage', '/api/weather', '/api/work']);
  // What the page can ask for with that last one: a window in front, a new one for a closed session, and its command to copy.
  assert.deepEqual([...new Set([...read('work', 'card.ts').matchAll(/doHere\(.+?, item, '(\w+)'\)/g)].map((m) => m[1]))].sort(), ['again', 'copy', 'show']);
});

test('nothing on the page offers to do what the page cannot', () => {
  for (const { f, text } of sources) assert.doesNotMatch(text, /Hire an agent|Give (?:it )?a task|New task|Agent control|Convene|Open review|Ask the board|Message your team|Save and use|Make default|Add agent\b|Record a clip|MediaRecorder/, f);
});

test('a link of an earlier version with a question in it only leads to the room', () => {
  const main = read('main.ts');
  assert.doesNotMatch(main, /\.get\(['"]ask['"]\)|has\(['"]ask['"]\)/);
  assert.match(main, /\.get\('room'\)/);
  assert.doesNotMatch(read('..', '..', 'bin', 'boardroom.mjs'), /argv\.slice|[?&]ask=/);
  // "Agent control" could be kept over a reload. That word opens nothing now.
  const landing = read('landing', 'index.ts');
  assert.match(landing, /Object\.hasOwn\(LATER, kept\)/);
  assert.doesNotMatch(landing, /inbox/i);
});

test('a project of this computer is named by its label on the map, at its door and in its rooms, and found by its own name', () => {
  const main = read('main.ts'), describe = /describe: \(spot\) => \{[\s\S]*?\n {4}\},/.exec(main)![0], door = /function doorOf\(s: Site\) \{[\s\S]*?\n {2}\}/.exec(main)![0], office = /function enterResidentOffice\([\s\S]*?\n {2}\}/.exec(main)![0];
  // (In Operations it has the name of the business.)
  assert.match(main, /const nameOf = [^\n]*\?\? shownName\(repo\)\);/);
  assert.match(describe, /title: nameOf\(s\.repo\)/);
  assert.match(describe, /\.get\(s\.repo\.name\)/);
  assert.match(door, /id: `door:\$\{s\.repo\.name\}`/);
  assert.match(door, /label: `[^\n]* \$\{nameOf\(s\.repo\)\}`/);
  assert.match(office, /title: 'Control Room'/);
  // (A room is called what its building is called at that moment, and nothing while that is hidden.)
  assert.match(main, /const roomName = [^\n]*\(concealed\(repo\) \? 'Private project' : `\$\{nameOf\(repo\)\}/);
  assert.match(office, /roomName\(\{ site \}\)/); assert.match(office, /\{ site, occupants: \{ kind: 'working'/);
  assert.match(read('city', 'residents.ts'), /name: `\$\{shownName\(a\.work\.site\.repo\)\} meeting room`[^\n]*project: a\.work\.site\.repo\.name /);
  // Nowhere in these is the own name said.
  for (const text of [describe, door, office]) assert.doesNotMatch(text, /(?:title|label|name): (?:`[^`\n]*\$\{)?s(?:ite)?\.repo\.name/);
});

test('what is counted is what people still do', () => {
  const sent = new Set(sources.flatMap(({ text }) => [...text.matchAll(/\btrack(?:\?\.)?\(\s*'(\w+)'/g)].map((m) => m[1])));
  for (const gone of ['agent_assigned', 'agent_started', 'review_opened', 'review_action', 'question_answered', 'briefing_answered', 'boardroom_convened', 'team_message_sent', 'clip_started', 'clip_saved', 'clip_downloaded']) assert.ok(!sent.has(gone), gone);
  for (const kept of ['session_start', 'session_resumed', 'link_opened', 'onboarding', 'demo_first_task', 'demo_sample', 'demo_get', 'chat_notified', 'chairman_visited', 'briefing_opened', 'building_entered', 'generic_entered', 'desk_talk', 'photo_mode', 'history_replayed', 'showcase_shown', 'showcase_entered', 'showcase_connect_clicked', 'team_hosted', 'team_joined', 'team_online', 'team_company', 'team_teleport', 'team_ping', 'team_seen_together', 'time_set', 'weather_set', 'github_connected']) assert.ok(sent.has(kept), kept);
  // Both ways to the app from the demo, since they moved into the menu of the city.
  for (const what of ['mac', 'github']) assert.match(read('main.ts'), new RegExp(`track\\('demo_get', \\{ what: '${what}' \\}\\)`), what);
  assert.match(read('boot.ts'), /inject\(\);/);
  // And by the server, for what it saves.
  const saves = ['local-projects.ts', 'briefing.ts', 'index.ts', 'githubLogin.ts', 'providers/index.ts'].map((f) => read('..', '..', 'server', f)).join('\n');
  for (const kept of ['chat_project_added', 'chat_project_finished', 'chat_project_reopened', 'chat_chair_named', 'chat_tour', 'briefing_seen', 'hide_private', 'provider_key_removed', 'provider_compat_removed']) assert.match(saves, new RegExp(`logEvent\\([^\\n]*'${kept}'`), kept);
});
