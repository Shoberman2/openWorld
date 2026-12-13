// Where the chats live in the city. Every chat is an agent with a home and a workplace: send a message
// and it leaves its apartment for the project's building; while it works the windows are lit; a while
// after it answers it goes home, the lights go out and the doors lock.
import * as THREE from 'three';
import type { ChatProject, ChatThreadInfo, Repo } from '../../../shared/types.ts';
import type { Site } from '../place.ts';
import type { CityWork, ResidentInfo } from '../city/residents.ts';
import { windowTexture } from '../city/signals.ts';
import { setEntranceLocks } from '../city/entrance.ts';
import { officeLit } from '../city/worklight.ts';
import { chat } from './store.ts';
import { chairName } from './chairName.ts';

/** How long an agent stays at its desk after answering, in case you write back. */
export const STAY_MS = 150_000;
/** Sleeping agents that keep an apartment in the city, beyond the ones at work. */
const NEIGHBORS = 12;

const alias = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const folderName = (dir: string | null) => dir?.split(/[\\/]/).filter(Boolean).pop() ?? '';

/** The building a chat project works in: one that already carries its name (a repo HQ), else its own. */
export function buildingName(project: ChatProject, known: Iterable<string>) {
  // Windows projects can have the same final folder name on different drives.
  // Prefer their unique project building before using the folder as a repo alias.
  const windows = project.dir?.includes('\\');
  const want = new Set([alias(project.name), alias(folderName(project.dir))].filter(Boolean));
  let match: string | undefined;
  for (const name of known) {
    if (name === project.name) return name;
    if (!match && want.has(alias(name))) {
      if (!windows) return name;
      match = name;
    }
  }
  if (match) return match;
  return project.name;
}

/** A building for a chat project that has no GitHub repo behind it (the General room included). */
export function chatRepo(project: ChatProject): Repo {
  return {
    name: project.name, fullName: project.name, owner: '', description: project.dir ? 'Chat project' : 'Chats with no project folder', url: '', homepageUrl: '',
    isPrivate: true, language: null, languageColor: null, stars: 0, diskKb: 0, commits: 0, prs: 0,
    pushedAt: '', createdAt: '', tier: 'small', score: 0, hasLogo: false, brandColor: project.dir ? '#3f6f8a' : '#7a6a4f', chatProject: project.id,
  };
}

export const threadOf = (residentId: string) => (residentId.startsWith('chat:') ? residentId.slice(5) : null);
// Nobody stays at the desk of a project you have marked finished.
const onDuty = (t: ChatThreadInfo, now: number) => !chat.project(t.projectId).finishedAt && (t.status === 'running' || (!!t.finishedAt && now - Date.parse(t.finishedAt) < STAY_MS));
const INSIDE = new Set(['At work', 'Waiting for input']);
/** One agent of a building: who, on what, and what they are doing this moment. */
export interface CrewMember { id: string; name: string; title: string; doing: string; tone: 'work' | 'way' | 'wait' | 'error' | 'rest'; /** The Chairman (his chat's id is empty until he has been written to). */ master?: boolean }

function inRing(p: number[], x: number, z: number) {
  let inside = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if ((p[i + 1] > z) !== (p[j + 1] > z) && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) inside = !inside;
  return inside;
}

/** Lit windows on every floor of a building, as one mesh. */
function windowsFor(site: Site, mat: THREE.Material) {
  const ring = site.footprint;
  if (!ring || ring.length < 6) return null;
  const base = site.door.y, h = site.top.y - base;
  const floors = Math.max(1, Math.floor((h - 0.8) / 3.4));
  // Very tall towers light a spread of floors rather than every one.
  const first = 0;
  const count = Math.min(floors - first, 16), step = (floors - first) / count;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let k = 0, n = ring.length / 2; k < n; k++) {
    const j = (k + 1) % n;
    const ax = ring[k * 2], az = ring[k * 2 + 1], bx = ring[j * 2], bz = ring[j * 2 + 1];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 2.6) continue;
    let nx = -(bz - az) / len, nz = (bx - ax) / len;
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    if (inRing(ring, mx + nx * 0.6, mz + nz * 0.6)) { nx = -nx; nz = -nz; }
    const tx = -nz, tz = nx, half = len * 0.46, cx = mx + nx * 0.34, cz = mz + nz * 0.34;
    const cols = Math.max(1, Math.round(len / 2.7));
    for (let f = 0; f < count; f++) {
      const y = base + (first + Math.floor(f * step)) * 3.4 + Math.min(2.0, h * 0.5), bh = Math.min(1.7, h * 0.4);
      if (y + bh / 2 > site.top.y - 0.3) continue;
      const v0 = pos.length / 3;
      pos.push(cx - tx * half, y - bh / 2, cz - tz * half, cx + tx * half, y - bh / 2, cz + tz * half, cx + tx * half, y + bh / 2, cz + tz * half, cx - tx * half, y + bh / 2, cz - tz * half);
      uv.push(0, 0, cols / 4, 0, cols / 4, 1, 0, 1);
      idx.push(v0, v0 + 1, v0 + 2, v0, v0 + 2, v0 + 3);
    }
  }
  if (!idx.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const mesh = new THREE.Mesh(g, mat);
  mesh.matrixAutoUpdate = false;
  mesh.frustumCulled = false;
  return mesh;
}

export interface ChatCityOptions {
  scene: THREE.Scene;
  /** Every project building in the city, by name. */
  sites: () => Map<string, Site>;
  /** The agents that have a body in the city (null in a city without residents). */
  residents: () => ResidentInfo[] | null;
  /** Other work going on in a building (coding agents started elsewhere), so its doors stay open. */
  otherWork: (site: Site) => number;
  night: () => number;
  /**
   * The Chairman's chat (the one the bar talks to; null before its first message). Given at all, the city has a
   * Chairman: he keeps his desk in the General building, is always in, and never commutes.
   */
  master?: () => string | null;
}

export class ChatCity {
  readonly group = new THREE.Group();
  private mat = new THREE.MeshBasicMaterial({ map: windowTexture(), toneMapped: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3 });
  private lights = new Map<string, THREE.Mesh | null>();
  private signature = '';
  private tick = 0;
  /** Called when a building opens, locks, lights up or goes dark (labels and door prompts follow). */
  onChange: (() => void) | null = null;

  constructor(private o: ChatCityOptions) {
    this.group.name = 'chat-work-lights';
    o.scene.add(this.group);
  }

  /** The building a project's agents work in (the General room when the project has none of its own yet). */
  site(projectId: string): Site | null {
    const sites = this.o.sites();
    const project = chat.project(projectId);
    return sites.get(buildingName(project, sites.keys())) ?? sites.get(buildingName(chat.project('general'), sites.keys())) ?? null;
  }

  /** Buildings that belong to chat projects (these lock up when nobody is in). */
  workplaces(): Site[] {
    const out = new Set<Site>();
    for (const p of chat.projects) { const s = this.site(p.id); if (s) out.add(s); }
    return [...out];
  }

  /** The chat project whose own building this is (not one that only borrows the General room). */
  projectOf(site: Site): ChatProject | null {
    const names = this.o.sites().keys();
    return chat.projects.find((p) => this.site(p.id) === site && buildingName(p, names) === site.repo.name) ?? null;
  }

  /** When this building's project was marked finished (null: it is open, or not a project that can be finished). */
  finished(site: Site): string | null {
    return this.projectOf(site)?.finishedAt ?? null;
  }

  private get masterId() { return this.o.master?.() ?? null; }
  /** The Chairman's chat, once he has been written to. */
  masterThread(): ChatThreadInfo | null { const id = this.masterId; return id ? chat.thread(id) : null; }
  /** The building the Chairman keeps his desk in: the General room. */
  headquarters(): Site | null { return this.o.master ? this.site('general') : null; }
  isHeadquarters(site: Site) { return !!this.o.master && this.headquarters() === site; }
  /** Where a chat's agent works: its project's building, except the Chairman, who works from his own desk whatever the chat is about. */
  private siteOf(t: ChatThreadInfo) { return t.id === this.masterId ? this.headquarters() : this.site(t.projectId); }

  private threadsAt(site: Site) { return chat.threads.filter((t) => this.siteOf(t) === site); }

  /** The city's view of every chat: who is on duty and where. Working agents first, then the latest sleepers. */
  work(): CityWork[] {
    const now = Date.now();
    const jobs: CityWork[] = [];
    let resting = 0;
    const master = this.masterId;
    for (const t of chat.threads) {
      // The Chairman has no apartment and no commute: he is at his desk.
      if (t.id === master) continue;
      const duty = onDuty(t, now);
      if (!duty && resting++ >= NEIGHBORS) continue;
      const site = this.site(t.projectId);
      if (!site) continue;
      const model = chat.model(t.model);
      const label = model ? `${model.group} ${model.label}`.replace(/^(\w+) \1/, '$1') : 'Agent';
      jobs.push({
        id: `chat:${t.id}`, name: t.title, provider: label, model: label, title: t.title, site, assignmentId: t.id,
        state: t.status === 'running' ? 'running' : duty ? 'waiting' : 'idle', failed: t.status === 'error',
      });
    }
    return jobs;
  }

  /** Agents who are in the building right now. */
  inside(site: Site): { thread: ChatThreadInfo; working: boolean }[] {
    const bodies = this.o.residents();
    const now = Date.now();
    const master = this.masterId;
    return this.threadsAt(site).filter((t) => {
      if (t.id === master) return true;
      if (!onDuty(t, now)) return false;
      // In a city where agents walk, the lights wait for them to arrive.
      const body = bodies?.find((r) => r.id === `chat:${t.id}`);
      return !bodies || !body ? t.status === 'running' : INSIDE.has(body.phase);
    }).map((thread) => ({ thread, working: thread.status === 'running' }));
  }

  /** Chats working per building, for the signs over the roofs and the directory. */
  counts() {
    const m = new Map<string, number>();
    for (const t of chat.working) { const s = this.siteOf(t); if (s) m.set(s.repo.name, (m.get(s.repo.name) ?? 0) + 1); }
    return m;
  }

  isWorkplace(site: Site) { return this.workplaces().includes(site); }

  /** Everyone who belongs to this building right now and what each is doing, the busiest first (the card you get by picking it on the map). */
  crew(site: Site, most = 4): CrewMember[] {
    const now = Date.now();
    const here = this.inside(site);
    const rank = (t: ChatThreadInfo) => (t.status === 'running' ? 0 : t.status === 'error' ? 1 : onDuty(t, now) ? 2 : 3);
    const master = this.masterId;
    const chairman: CrewMember[] = this.isHeadquarters(site) && !this.masterThread()
      ? [{ id: '', name: chairName(), title: 'Ask him anything', doing: 'At his desk', tone: 'rest', master: true }] : [];
    return [...chairman, ...this.threadsAt(site).sort((a, b) => rank(a) - rank(b)).slice(0, most).map((t): CrewMember => {
      // The Chairman is never on the way and never at home: working, done and waiting to be read, or at his desk.
      if (t.id === master) {
        const [doing, tone]: [string, CrewMember['tone']] = t.status === 'running' ? [t.lastAction || 'Working', 'work'] : t.status === 'error' ? ['Hit a problem', 'error']
          : t.unread ? ['Done, waiting for you', 'wait'] : ['At his desk', 'rest'];
        return { id: t.id, name: chairName(), title: t.title, doing, tone, master: true };
      }
      const inside = here.some((x) => x.thread === t);
      const [doing, tone]: [string, CrewMember['tone']] = t.status === 'running' ? (inside ? [t.lastAction || 'Working', 'work'] : ['On the way', 'way'])
        : t.status === 'error' ? ['Hit a problem', 'error']
        : !onDuty(t, now) ? ['At home', 'rest']
        : [t.unread ? 'Done, waiting for you' : inside ? 'At the desk' : 'Finished', 'wait'];
      return { id: t.id, name: t.title, title: t.title, doing, tone };
    })];
  }

  /** The line a building's tag carries on the map: what is being done in there, who is coming, who is waiting for you. */
  progress(site: Site): { words: string; tone: CrewMember['tone'] } | null {
    if (!this.isWorkplace(site)) return null;
    const crew = this.crew(site).filter((c) => c.tone !== 'rest');
    const working = crew.filter((c) => c.tone === 'work');
    const first = working[0] ?? crew.find((c) => c.tone === 'error') ?? crew.find((c) => c.tone === 'way') ?? crew[0];
    if (!first) return null;
    const clip = (s: string, max = 34) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);
    // A chat goes by its subject, so the tag reads as the work being done, not as a person.
    const about = clip(first.name, 30);
    if (first.tone === 'work') return { tone: 'work', words: `${working.length > 1 ? `${working.length} working · ` : ''}${about}: ${clip(first.doing)}` };
    if (first.tone === 'error') return { tone: 'error', words: `Hit a problem · ${about}` };
    if (first.tone === 'way') return { tone: 'way', words: `On the way · ${about}` };
    return { tone: 'wait', words: `${first.doing} · ${about}` };
  }
  /** A workplace with nobody in it is locked. The Chairman's building never is: he is always in. */
  locked(site: Site) { return this.isWorkplace(site) && !this.isHeadquarters(site) && !this.inside(site).length && !this.o.otherWork(site); }
  /** How many are in the building for its lights: the agents inside, and the Chairman in his. */
  lit(site: Site) { return this.inside(site).length + (this.isHeadquarters(site) && !this.masterThread() ? 1 : 0); }

  /** What the door says: who is in, or who has the key. */
  doorWords(site: Site): string | null {
    if (!this.isWorkplace(site)) return null;
    const count = (n: number) => `${n} agent${n === 1 ? '' : 's'}`;
    const here = this.inside(site);
    if (this.isHeadquarters(site)) {
      const busy = here.filter((x) => x.working).length;
      return busy ? `Open · ${count(busy)} working` : 'Open · The Chairman is in';
    }
    if (here.length) {
      const busy = here.filter((x) => x.working).length;
      return busy ? `Open · ${count(busy)} working` : `Open · ${count(here.length)} at the desk`;
    }
    if (this.o.otherWork(site)) return 'Open';
    // Someone who answered while still on the road is coming in to wait at the desk all the same.
    const now = Date.now();
    const due = this.threadsAt(site).filter((t) => onDuty(t, now)).length;
    if (due) return `Locked · ${count(due)} on the way`;
    return this.finished(site) ? 'Finished · chats are kept' : 'Locked · everyone has gone home';
  }

  /** Lights and locks follow the people. Cheap enough to run a few times a second. */
  update(dt: number, visible: boolean) {
    this.group.visible = visible;
    const nt = this.o.night();
    this.mat.color.setRGB(1.0 + 0.9 * nt, 0.88 + 0.68 * nt, 0.7 + 0.42 * nt);
    if ((this.tick -= dt) > 0) return;
    this.tick = 0.4;
    const places = this.workplaces();
    const now = Date.now();
    const locked: THREE.Vector3[] = [];
    let signature = '';
    const lit = new Set<string>();
    for (const site of places) {
      const here = this.inside(site);
      const chair = this.isHeadquarters(site);
      const isLocked = !chair && !here.length && !this.o.otherWork(site);
      if (isLocked) locked.push(site.door);
      if (here.length || chair) lit.add(site.repo.name);
      signature += `${site.repo.name}:${isLocked ? 'L' : 'O'}:${here.map((x) => `${x.thread.agent}${x.working ? '*' : ''}`).join(',')}:${this.threadsAt(site).filter((t) => onDuty(t, now)).length};`;
    }
    setEntranceLocks(locked);
    for (const site of places) {
      const name = site.repo.name;
      // Buildings whose own windows show the work (city/worklight.ts) need no lights drawn over them.
      const drawn = lit.has(name) && !officeLit(name);
      if (drawn && !this.lights.has(name)) {
        const mesh = windowsFor(site, this.mat);
        this.lights.set(name, mesh);
        if (mesh) this.group.add(mesh);
      }
      const mesh = this.lights.get(name);
      if (mesh) mesh.visible = drawn;
    }
    if (signature !== this.signature) { this.signature = signature; this.onChange?.(); }
  }

  /** The world moved under us (a long flight re-centered it): the window meshes are rebuilt where the buildings now are. */
  reset() {
    for (const mesh of this.lights.values()) if (mesh) { mesh.geometry.dispose(); mesh.removeFromParent(); }
    this.lights.clear();
    this.signature = '';
    this.tick = 0;
  }
}
