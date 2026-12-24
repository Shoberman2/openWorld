import { nameKey } from '../../../shared/names.ts';
import * as THREE from 'three';
import type { Repo, SshcodeActivity, SshcodeProject } from '../../../shared/types.ts';
import type { Site } from '../place.ts';
import type { PlayerWorld } from '../player.ts';
import { botAccent, makeBot, type Bot } from './bot.ts';
import { esc, type Labels } from '../interact.ts';
import { DEMO } from '../demo.ts';
import { demoFeed } from '../work/demoFeed.ts';
import type { FreshFeed } from '../work/sourceReturn.ts';
import { entranceDepth } from './entrance.ts';
import { hashStr } from './layout.ts';

async function readFeed(url: string): Promise<FreshFeed> {
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(4000) });
  if (!response.ok) throw new Error('SSHCode feed unavailable');
  const feed = await response.json() as { available: boolean; activity?: SshcodeActivity; unsure?: string[] };
  return { activity: feed.available ? feed.activity ?? null : null, unsure: feed.unsure ?? [] };
}
export const fetchSshcodeActivity = async () => (DEMO ? demoFeed.read(Date.now() / 1000) : (await readFeed('/api/sshcode/activity')).activity);
/** The same, asked now and looked up now: what is done with a session goes by this and not by the last look around. */
export const fetchFreshActivity = async (): Promise<FreshFeed> => (DEMO ? { activity: demoFeed.read(Date.now() / 1000), unsure: [] } : readFeed('/api/sshcode/activity?fresh=1'));

export function projectKey(project: SshcodeProject, repos: Repo[]) {
  const name = nameKey(project.name);
  const repo = repos.find((r) => name === nameKey(r.name)
    || (name === 'leedmedia' && nameKey(r.name) === 'leed')
    || (name === 'validates' && nameKey(r.name) === 'validate')
    || (name === 'sparktechstudios' && nameKey(r.name) === 'sparktechstudio'));
  return repo?.name ?? project.name;
}

export function activityRepo(project: SshcodeProject): Repo {
  return {
    name: project.name, fullName: project.name, owner: '', description: project.id.startsWith('folder:') ? 'Project folder' : 'SSHCode project', url: '', homepageUrl: '',
    isPrivate: true, language: null, languageColor: null, stars: 0, diskKb: 0, commits: 0, prs: 0,
    pushedAt: '', createdAt: '', tier: 'small', score: 0, hasLogo: false, brandColor: '#88654f', sshcodeProject: project.id,
  };
}

interface Arrival {
  npc: Bot;
  path: THREE.Vector3[];
  label: string;
  step: number;
  delay: number;
}

/** Find a clear walk along the front of an existing building, then through its entrance. */
function approachRoute(site: Site, world: PlayerWorld, flip: number) {
  const level = (point: THREE.Vector3) => {
    const y = world.groundY(point.x, point.z);
    point.y = world.support?.(point.x, point.z, y + .35) ?? y;
    return point;
  };
  const out = site.doorOut;
  const side = new THREE.Vector3(-out.z, 0, out.x).multiplyScalar(flip);
  const doorFront = site.door.clone().addScaledVector(out, entranceDepth(site.repo.tier) + .6);
  const door = site.door.clone().addScaledVector(out, .3);
  const clear = (from: THREE.Vector3, to: THREE.Vector3) => {
    const count = Math.ceil(from.distanceTo(to) / .75);
    const probe = new THREE.Vector3();
    for (let i = 0; i <= count; i++) {
      level(probe.lerpVectors(from, to, count ? i / count : 0));
      const { x, z } = probe;
      if ((world.water && Number.isFinite(world.water(x, z))) || world.blocked?.(x, z)) return false;
      world.colliders.resolve(probe, .35);
      if (Math.hypot(probe.x - x, probe.z - z) > .15) return false;
    }
    return true;
  };
  for (const width of [10, 7, 4]) {
    for (const direction of [1, -1]) {
      const start = level(site.approach.clone().addScaledVector(out, 1.8).addScaledVector(side, width * direction));
      const turn = level(site.approach.clone().addScaledVector(out, 1.8));
      if (clear(start, turn) && clear(turn, doorFront)) return [start, turn, level(doorFront), door];
    }
  }
  return [level(site.approach.clone()), level(doorFront), door];
}

export class ProjectArrivals {
  readonly group = new THREE.Group();
  private arrivals = new Map<string, Arrival>();
  private labelPosition = new THREE.Vector3();
  private motion = matchMedia('(prefers-reduced-motion: reduce)');
  readonly visitors: THREE.Vector3[] = [];

  constructor(private world: PlayerWorld, private labels: Labels) {
    this.group.name = 'project-arrivals';
  }

  start(id: string, name: string, site: Site, delay = 0) {
    if (this.motion.matches || this.arrivals.has(id) || this.arrivals.size >= 16) return;
    const seed = hashStr(id);
    const path = approachRoute(site, this.world, seed % 2 ? -1 : 1);
    const npc = makeBot({ accent: botAccent(name), seed, name });
    npc.root.position.copy(path[0]);
    npc.root.visible = false;
    npc.speed = 1.48;
    npc.carry = true;
    npc.signal = 'work';
    this.group.add(npc.root);
    this.arrivals.set(id, { npc, path, step: 1, delay, label: esc(name) });
  }

  stop(id: string) {
    const actor = this.arrivals.get(id);
    if (!actor) return;
    this.labels.remove(`arrival:${id}`);
    actor.npc.dispose();
    this.arrivals.delete(id);
  }

  update(dt: number, player: THREE.Vector3, visible: boolean) {
    this.group.visible = visible;
    this.visitors.length = 0;
    for (const [id, actor] of this.arrivals) {
      const k = `arrival:${id}`;
      if (this.motion.matches) { this.stop(id); continue; }
      if (!visible) { this.labels.remove(k); continue; }
      actor.delay -= dt;
      if (actor.delay > 0) continue;
      const { npc, path } = actor;
      const position = npc.root.position;
      const next = path[actor.step];
      const dx = next.x - position.x, dz = next.z - position.z;
      const dist = Math.hypot(dx, dz);
      const step = dt * 1.48;
      if (dist <= step) {
        position.copy(next);
        actor.step++;
        if (actor.step >= path.length) { this.stop(id); continue; }
      } else {
        position.x += dx * step / dist;
        position.z += dz * step / dist;
        const ground = this.world.groundY(position.x, position.z);
        position.y = actor.step === path.length - 1 ? next.y : this.world.support?.(position.x, position.z, ground + 0.35) ?? ground;
        const heading = Math.atan2(dx, dz);
        const angle = heading - npc.root.rotation.y;
        npc.root.rotation.y += Math.atan2(Math.sin(angle), Math.cos(angle)) * Math.min(1, dt * 9);
      }
      npc.root.visible = position.distanceToSquared(player) < 180 ** 2;
      if (!npc.root.visible) { this.labels.remove(k); continue; }
      this.visitors.push(position);
      npc.update(dt);
      this.labelPosition.copy(position).y += 1.8;
      this.labels.set(k, this.labelPosition, actor.label, { cls: 'agent', maxDist: 38 });
    }
  }
}
