// Project HQs in the streaming world: every repo moves into a real building near where you started
// (the biggest into the tallest real towers), keeping its real shape and height. Famous landmarks are
// left alone so the city stays recognizable; a project only adds its entrance, signage and logos.
import * as THREE from 'three';
import type { Repo } from '../../../shared/types.ts';
import { loadLogo, logoTexture } from '../city/buildings.ts';
import { projectColor, projectCrown, signName } from '../city/marks.ts';
import { buildEntrance, entranceDepth, entrancesReady } from '../city/entrance.ts';
import { hashStr } from '../city/hash.ts';
import type { Site } from '../place.ts';
import { downtown, headquarters, outOfView, TURN, type Plot } from './downtown.ts';
import type { NEdge } from './net.ts';

/** A real building footprint in world coordinates (from a loaded chunk). */
export interface HostFp {
  key: number;
  chunk: string;
  ring: number[];
  area: number;
  cx: number; cz: number;
  base: number; top: number; h: number;
  glass: boolean;
  color: number;
  /** A named place inside (museum, church, attraction…): never taken over. */
  landmark?: boolean;
  /** Of a building of New York (build/types.ts): its main roof, and where a sign has room. */
  crown?: { ring: number[]; y: number };
  signs?: { x: number; z: number; nx: number; nz: number; len: number; top: number }[];
}

export interface EarthSite extends Site { fp: HostFp }

interface Door { door: THREE.Vector3; out: THREE.Vector3; approach: THREE.Vector3; wallLen: number }

class SegGrid<T> {
  private cells = new Map<string, T[]>();
  constructor(private s = 40) {}
  add(t: T, x0: number, z0: number, x1: number, z1: number) {
    for (let i = Math.floor(x0 / this.s); i <= Math.floor(x1 / this.s); i++) for (let j = Math.floor(z0 / this.s); j <= Math.floor(z1 / this.s); j++) {
      const k = `${i},${j}`; let l = this.cells.get(k); if (!l) this.cells.set(k, (l = [])); l.push(t);
    }
  }
  query(x: number, z: number, r: number) {
    const out = new Set<T>();
    for (let i = Math.floor((x - r) / this.s); i <= Math.floor((x + r) / this.s); i++) for (let j = Math.floor((z - r) / this.s); j <= Math.floor((z + r) / this.s); j++) this.cells.get(`${i},${j}`)?.forEach((t) => out.add(t));
    return out;
  }
}

function segDist(x: number, z: number, ax: number, az: number, bx: number, bz: number) {
  const ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l2)) : 0;
  return Math.hypot(x - (ax + ex * t), z - (az + ez * t));
}

export function chooseEarthSites(
  repos: Repo[], fps: HostFp[], edges: NEdge[],
  solid: (x: number, z: number) => boolean, wet: (x: number, z: number) => boolean, ground: (x: number, z: number) => number,
  radius: number, occupied: EarthSite[] = [], /** They may stand in the middle too, between the others. */ inside = false,
): { sites: EarthSite[]; leftovers: Repo[] } {
  const segs = new SegGrid<{ ax: number; az: number; bx: number; bz: number; w: number; drive: boolean }>();
  for (const e of edges) for (let i = 0; i + 3 < e.pts.length; i += 2) {
    const ax = e.pts[i], az = e.pts[i + 1], bx = e.pts[i + 2], bz = e.pts[i + 3];
    segs.add({ ax, az, bx, bz, w: e.width, drive: e.drive }, Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz));
  }
  const nearestStreet = (x: number, z: number, r: number) => {
    let best = Infinity;
    for (const s of segs.query(x, z, r)) best = Math.min(best, segDist(x, z, s.ax, s.az, s.bx, s.bz) - s.w / 2 + (s.drive ? 0 : 2));
    return best;
  };
  const findDoor = (f: HostFp, minLen: number): Door | null => {
    const r = f.ring, n = r.length / 2;
    let best: Door | null = null, bestScore = Infinity;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const ax = r[i * 2], az = r[i * 2 + 1], bx = r[j * 2], bz = r[j * 2 + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < minLen) continue;
      const ox = -(bz - az) / len, oz = (bx - ax) / len;
      const mx = (ax + bx) / 2, mz = (az + bz) / 2;
      const px = mx + ox * 2.4, pz = mz + oz * 2.4;
      if (solid(px, pz) || wet(px, pz) || solid(mx + ox * 0.6, mz + oz * 0.6)) continue;
      const d = nearestStreet(mx + ox * 3, mz + oz * 3, 30);
      if (d > 28) continue;
      const score = d - Math.min(len, 30) * 0.15;
      if (score < bestScore) {
        bestScore = score;
        const gy = ground(px, pz);
        best = { door: new THREE.Vector3(mx, gy, mz), out: new THREE.Vector3(ox, 0, oz), approach: new THREE.Vector3(px, gy, pz), wallLen: len };
      }
    }
    return best;
  };

  // Supertalls (300 m+) are the skyline everyone knows; they stay themselves too.
  const usable = fps.filter((f) => f.area >= 60 && !f.landmark && f.h < 300 && Math.hypot(f.cx, f.cz) < radius * 0.9);
  const dist0 = (f: HostFp, x = 0, z = 0) => Math.hypot(f.cx - x, f.cz - z);
  // The ones that have the middle pick first (downtown.ts), then the rest of your own, exactly as if they were alone; showcase
  // projects (other people's famous repos) only take buildings that are left afterwards.
  const byScore = (list: Repo[]) => [...list].sort((a, b) => b.score - a.score);
  const planned = repos.filter((r) => r.rank !== undefined).sort((a, b) => a.rank! - b.rank!), others = repos.filter((r) => r.rank === undefined);
  const sorted = [...planned, ...byScore(others.filter((r) => !r.showcase)), ...byScore(others.filter((r) => r.showcase))];
  const sites: EarthSite[] = [];
  const taken = new Set<HostFp>();
  const reserved = new Set(occupied.map((site) => site.fp.key));
  const spacedFrom = (d: Door, existing: EarthSite[]) => existing.every((s) => s.door.distanceTo(d.door) > 14);
  // (Looked for once for each wall that is asked for: the same building is thought of for many projects.)
  const doors = new Map<string, Door | null>();
  const doorFor = (repo: Repo, f: HostFp) => {
    const min = repo.tier === 'small' ? 3.5 : 6, key = `${f.key} ${min}`;
    if (!doors.has(key)) doors.set(key, findDoor(f, min));
    const door = doors.get(key)!;
    return door && spacedFrom(door, occupied) ? door : null;
  };
  const put = (repo: Repo, f: HostFp, door: Door) => { taken.add(f); sites.push(makeSite(repo, f, door)); };
  const claimIn = (repo: Repo, pool: HostFp[]) => {
    for (const f of pool) {
      if (taken.has(f) || reserved.has(f.key)) continue;
      const door = doorFor(repo, f);
      if (!door || !spacedFrom(door, sites)) continue;
      put(repo, f, door);
      return true;
    }
    return false;
  };
  const level = ground(0, 0), plot = (f: HostFp): Plot & { f: HostFp } => ({ cx: f.cx, cz: f.cz, h: f.h, top: f.top - level, wide: Math.sqrt(f.area) / 2, ring: f.ring, f }), inMiddle = (s: EarthSite) => s.repo.rank !== undefined;
  // (One plot for each building, wherever it is looked at: none stands before itself.)
  const plots = new Map(fps.map((f) => [f, plot(f)])), free = usable.filter((x) => !reserved.has(x.key)).map((f) => plots.get(f)!), every = [...plots.values()];
  // The headquarters before all of them: the start screen is about it, and the others leave it the view.
  const chief = planned.find((r) => r.chatProject === 'general'), its = chief && headquarters(free, (p) => !!doorFor(chief, p.f), every);
  if (its) put(chief!, its.f, doorFor(chief!, its.f)!);
  for (const turn of new Set(planned.map((r) => Math.floor(r.rank! / TURN)))) {
    const there = [...occupied, ...sites].filter(inMiddle).map((s) => plot(s.fp));
    for (const [repo, { f }] of downtown(planned.filter((r) => Math.floor(r.rank! / TURN) === turn && !(its && r === chief)), free, (repo, p) => !!doorFor(repo, p.f), there, every)) put(repo, f, doorFor(repo, f)!);
  }
  // Nobody else stands between them, unless there is no other building left.
  const around = !inside && [...occupied, ...sites].some(inMiddle);
  const far = around ? new Set(usable.filter((f) => outOfView(plot(f)))) : null;
  /** From the first of some pools that has one: out there from any of them, and only then between the others. */
  const claim = (repo: Repo, ...pools: [HostFp[], number][]) => [...far ? [far] : [], null].some((only) => pools.some(([pool, most]) => claimIn(repo, (only ? pool.filter((f) => only.has(f)) : pool).slice(0, most))));
  const tallPool = usable.filter((f) => far?.has(f) || dist0(f) < radius * 0.7).sort((a, b) => (b.h - dist0(b) * 0.3) - (a.h - dist0(a) * 0.3)), nearest = usable.filter((f) => f.h >= 15).sort((a, b) => dist0(a) - dist0(b));
  const leftovers: Repo[] = [], guestLeftovers: Repo[] = [];
  let hub: HostFp | null = occupied[0]?.fp ?? null;
  for (const guests of [false, true]) {
    const pass = sorted.filter((r) => !!r.showcase === guests && !sites.some((s) => s.repo === r));
    if (!pass.length) continue;
    const left = guests ? guestLeftovers : leftovers;
    const big = pass.filter((r) => r.tier === 'landmark' || r.tier === 'tower');
    const rest = pass.filter((r) => r.tier === 'midrise' || r.tier === 'small');
    for (const repo of big) {
      const minH = repo.tier === 'landmark' ? 45 : 25;
      // (Where the tall ones nearby are spoken for: the nearest decent real building instead.)
      if (!claim(repo, [tallPool.filter((f) => f.h >= minH), 80], [nearest, 400])) left.push(repo);
    }
    hub ??= sites[0]?.fp ?? null;
    const hx = hub?.cx ?? 0, hz = hub?.cz ?? 0;
    for (const repo of rest) {
      const [lo, hi] = repo.tier === 'midrise' ? [12, 70] : [3, 22];
      const pool = usable.filter((f) => f.h >= lo && f.h <= hi && (repo.tier === 'small' ? f.area < 1500 : f.area > 150)).sort((a, b) => dist0(a, hx, hz) - dist0(b, hx, hz));
      if (!claim(repo, [pool, 160])) left.push(repo);
    }
  }
  // Showcase projects without a building only count (and make the caller look farther out) when they
  // are all there is: next to your own repos they must not change where yours end up.
  if (!sorted.some((r) => !r.showcase)) leftovers.push(...guestLeftovers);

  const rank = new Map(sorted.map((r, i) => [r.name, i]));
  sites.sort((a, b) => rank.get(a.repo.name)! - rank.get(b.repo.name)!);
  return { sites, leftovers };
}

function makeSite(repo: Repo, fp: HostFp, d: Door): EarthSite {
  // Stand just outside the glass lobby pavilion, not inside it.
  const approach = d.door.clone().addScaledVector(d.out, entranceDepth(repo.tier) + 1.4);
  approach.y = d.approach.y;
  return {
    repo, fp, door: d.door, doorOut: d.out, approach,
    top: new THREE.Vector3(fp.cx, fp.top, fp.cz),
    center: { x: fp.cx, z: fp.cz }, height: fp.h,
    footprint: fp.ring,
  };
}

// ---------------------------------------------------------------------------------------------

/** The HQ itself: the real building, untouched, with the project's logo high on its walls and a front door. */
export async function buildEarthRepo(site: EarthSite): Promise<THREE.Group> {
  const { repo, fp } = site;
  const group = new THREE.Group();
  group.name = `repo:${repo.name}`;
  const H = fp.top;
  const r = fp.ring, n = r.length / 2;

  const [img] = await Promise.all([loadLogo(repo.name, repo.hasLogo), entrancesReady()]);
  const logoMat = new THREE.MeshBasicMaterial({ map: logoTexture(site, img) });
  const plane = new THREE.PlaneGeometry(1, 1);
  const walls: { mx: number; mz: number; ox: number; oz: number; len: number }[] = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ax = r[i * 2], az = r[i * 2 + 1], bx = r[j * 2], bz = r[j * 2 + 1];
    const len = Math.hypot(bx - ax, bz - az);
    if (len >= 4) walls.push({ mx: (ax + bx) / 2, mz: (az + bz) / 2, ox: -(bz - az) / len, oz: (bx - ax) / len, len });
  }
  const out = site.doorOut;
  // A sign on the wall itself, no larger than signs on such a building are.
  if (fp.signs) for (const w of fp.h > 14 ? fp.signs : []) {
    const s = Math.min(w.len * 0.5, 14, fp.h * 0.22);
    if (s < 2.5) continue;
    const m = new THREE.Mesh(plane, logoMat);
    m.position.set(w.x + w.nx * 0.35, w.top - s / 2 - 2.2, w.z + w.nz * 0.35);
    m.rotation.y = Math.atan2(w.nx, w.nz);
    m.scale.setScalar(s);
    group.add(m);
  } else if (fp.h > 22 && walls.length) {
    const score = (w: typeof walls[0]) => (w.ox * out.x + w.oz * out.z) * Math.min(w.len, 30);
    const front = [...walls].sort((a, b) => score(b) - score(a))[0];
    const back = [...walls].sort((a, b) => score(a) - score(b))[0];
    for (const w of front === back ? [front] : [front, back]) {
      const s = Math.min(w.len * 0.6, 22, fp.h * 0.3);
      if (s < 3.5) continue;
      const m = new THREE.Mesh(plane, logoMat);
      m.position.set(w.mx + w.ox * 0.35, H - s / 2 - 2.6, w.mz + w.oz * 0.35);
      m.rotation.y = Math.atan2(w.ox, w.oz);
      m.scale.setScalar(s);
      group.add(m);
    }
  }

  // Its own color around the roof line (city/marks.ts). A building of New York stays as it is, with a line along the edge of its roof.
  group.add(fp.crown ? projectCrown(fp.crown.ring, fp.crown.y + 0.9, projectColor(repo), repo.name, false) : projectCrown(r, H, projectColor(repo), repo.name));

  // Entrance: a glass lobby pavilion with doors, canopy, letters and a logo (city/entrance.ts).
  const logoTex = logoMat.map!;
  group.add(buildEntrance({
    door: site.door, out, wallLen: wallLenAt(fp, site), maxH: fp.top - site.door.y, tier: repo.tier,
    name: signName(repo), brand: repo.brandColor || '#6b7a8f', logo: logoTex, seed: hashStr(repo.name),
  }));
  return group;
}

function wallLenAt(fp: HostFp, site: Site) {
  const r = fp.ring, n = r.length / 2;
  let best = 6, bd = Infinity;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const d = segDist(site.door.x, site.door.z, r[i * 2], r[i * 2 + 1], r[j * 2], r[j * 2 + 1]);
    if (d < bd) { bd = d; best = Math.hypot(r[j * 2] - r[i * 2], r[j * 2 + 1] - r[i * 2 + 1]); }
  }
  return best;
}
