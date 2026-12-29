// The buildings of the projects you added yourself: which one belongs to which, when its doors are locked, when its
// windows are lit, and what its sign says. Who is at work comes from outside (main.ts): this keeps no record of it.
import * as THREE from 'three';
import type { ChatProject, Repo } from '../../../shared/types.ts';
import { nameKey } from '../../../shared/names.ts';
import type { Site } from '../place.ts';
import { windowTexture } from '../city/signals.ts';
import { setEntranceLocks } from '../city/entrance.ts';
import { officeLit } from '../city/worklight.ts';
import { projects } from './projects.ts';
import { atHome } from './chairName.ts';

const folderName = (dir: string | null) => dir?.split(/[\\/]/).filter(Boolean).pop() ?? '';

/** The building a project of yours has: one that already carries its name (a repo HQ), else its own. */
export function buildingName(project: ChatProject, known: Iterable<string>) {
  // Windows projects can have the same final folder name on different drives.
  // Prefer their unique project building before using the folder as a repo alias.
  const windows = project.dir?.includes('\\');
  const want = new Set([nameKey(project.name), nameKey(folderName(project.dir))].filter(Boolean));
  let match: string | undefined;
  for (const name of known) {
    if (name === project.name) return name;
    if (!match && want.has(nameKey(name))) {
      if (!windows) return name;
      match = name;
    }
  }
  if (match) return match;
  return project.name;
}

/** A building for a project that has no GitHub repo behind it. The General one is the headquarters: the tallest there is near the middle. */
export function officeRepo(project: ChatProject): Repo {
  return {
    name: project.name, fullName: project.name, owner: '', description: project.dir ? 'Project folder' : 'Headquarters', url: '', homepageUrl: '',
    isPrivate: true, language: null, languageColor: null, stars: 0, diskKb: 0, commits: 0, prs: 0,
    pushedAt: '', createdAt: '', tier: project.dir ? 'small' : 'landmark', score: 0, hasLogo: false, brandColor: project.dir ? '#3f6f8a' : '#1a1a18', chatProject: project.id,
  };
}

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

export interface OfficesOptions {
  scene: THREE.Scene;
  /** Every project building in the city, by name. */
  sites: () => Map<string, Site>;
  /** How many agents are in a building with work that is not over. */
  work: (site: Site) => number;
  /** How many of those are only in line. */
  queued?: (site: Site) => number;
  night: () => number;
}

export class Offices {
  readonly group = new THREE.Group();
  private mat = new THREE.MeshBasicMaterial({ map: windowTexture(), toneMapped: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3 });
  private lights = new Map<string, THREE.Mesh | null>();
  private signature = '';
  private tick = 0;
  /** Called when a building opens, locks, lights up or goes dark (labels and door prompts follow). */
  onChange: (() => void) | null = null;

  constructor(private o: OfficesOptions) {
    this.group.name = 'office-work-lights';
    o.scene.add(this.group);
  }

  /** The building of a project (the General building when it has none of its own yet). */
  site(projectId: string): Site | null {
    const sites = this.o.sites();
    return sites.get(buildingName(projects.get(projectId), sites.keys())) ?? sites.get(buildingName(projects.get('general'), sites.keys())) ?? null;
  }
  workplaces(): Site[] {
    const out = new Set<Site>();
    for (const p of projects.list) { const s = this.site(p.id); if (s) out.add(s); }
    return [...out];
  }
  /** The project whose own building this is (not one that only borrows the General building). */
  projectOf(site: Site): ChatProject | null {
    const names = [...this.o.sites().keys()];
    return projects.list.find((p) => this.site(p.id) === site && buildingName(p, names) === site.repo.name) ?? null;
  }
  isWorkplace(site: Site) { return this.workplaces().includes(site); }
  /** When this building's project was marked finished (null: it is open, or not a project that can be). */
  finished(site: Site): string | null { return this.projectOf(site)?.finishedAt ?? null; }

  /** The building where all of it comes together. The operator is always in. */
  headquarters(): Site | null { return this.site('general'); }
  isHeadquarters(site: Site) { return this.headquarters() === site; }
  /** A workplace with nobody at work is locked: you have the key. */
  locked(site: Site) { return this.isWorkplace(site) && !this.isHeadquarters(site) && !this.o.work(site); }
  /** Someone besides the agents who has the lights on: in the headquarters they are on in every window (worklight.ts, `share`). */
  lit(site: Site) { return this.isHeadquarters(site) ? 4 : 0; }

  /** What the door says. */
  doorWords(site: Site): string | null {
    if (!this.isWorkplace(site)) return null;
    const queued = this.o.queued?.(site) ?? 0, n = this.o.work(site) - queued;
    if (n || queued) return n ? `Open · ${n} agent${n === 1 ? '' : 's'} working` : `Open · ${queued} queued`;
    if (this.isHeadquarters(site)) return `Open · ${atHome()}`;
    return this.finished(site) ? 'Finished' : 'Locked · nobody is at work';
  }

  /** Lights and locks follow the people. Cheap enough to run a few times a second. */
  update(dt: number, visible: boolean) {
    this.group.visible = visible;
    const nt = this.o.night();
    this.mat.color.setRGB(1.0 + 0.9 * nt, 0.88 + 0.68 * nt, 0.7 + 0.42 * nt);
    if ((this.tick -= dt) > 0) return;
    this.tick = 0.4;
    const places = this.workplaces(), locked: THREE.Vector3[] = [];
    let signature = '';
    for (const site of places) {
      const name = site.repo.name, shut = this.locked(site);
      if (shut) locked.push(site.door);
      signature += `${name}:${shut ? 'L' : 'O'}:${this.o.work(site)}:${this.o.queued?.(site) ?? 0}:${this.finished(site) ?? ''};`;
      // Buildings whose own windows show the work (city/worklight.ts) need no lights drawn over them.
      const drawn = !shut && !officeLit(name);
      if (drawn && !this.lights.has(name)) {
        const mesh = windowsFor(site, this.mat);
        this.lights.set(name, mesh);
        if (mesh) this.group.add(mesh);
      }
      const mesh = this.lights.get(name);
      if (mesh) mesh.visible = drawn;
    }
    setEntranceLocks(locked);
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
