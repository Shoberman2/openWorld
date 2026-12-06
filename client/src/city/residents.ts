import * as THREE from 'three';
import type { AgentApartment, EarthApi } from '../earth/index.ts';
import type { Interactions, Labels } from '../interact.ts';
import { esc } from '../interact.ts';
import type { Site } from '../place.ts';
import type { PlayerWorld } from '../player.ts';
import { disposeNpc, makeNpc, type Character } from '../characters.ts';
import { jeepModel } from '../vehicles/models.ts';
import { commute, neighborhoodWalk, type Leg } from './commute.ts';
import { hashStr } from './layout.ts';
import { driveLeft } from '../earth/build/chunk.ts';

export interface CityWork {
  id: string;
  name: string;
  provider: string;
  title: string;
  state: 'prompted' | 'running' | 'waiting' | 'idle';
  site: Site;
  /** Active assignment is visible, including while the character is still commuting. */
  model?: string | null;
  assignmentId?: string;
  parentId?: string;
}

export type Phase = 'Sleeping' | 'Getting a prompt' | 'Driving to work' | 'Walking to work'
  | 'At work' | 'Waiting for input' | 'Heading home' | 'Driving home' | 'Walking home' | 'Walking around' | 'Heading to meet' | 'Meeting';

export type MeetupKind = 'cafe' | 'park' | 'office';
interface Meetup { kind: MeetupKind; name: string; position: THREE.Vector3; handoff: boolean; project?: string }
interface Meeting { a: Resident; b: Resident; venue: Meetup; time: number; greeting: number }
interface Resident {
  work: CityWork;
  home: AgentApartment;
  npc: Character;
  position: THREE.Vector3;
  heading: number;
  phase: Phase;
  destination: 'home' | 'work' | 'stroll' | 'meetup';
  trip: Leg[];
  leg: number;
  point: number;
  timer: number;
  rest: number;
  walks: number;
  meeting: Meeting | null;
  car: ReturnType<typeof jeepModel> | null;
}

export interface ResidentInfo {
  id: string;
  name: string;
  provider: string;
  model?: string | null;
  title: string;
  phase: Phase;
  canWalk: boolean;
  indoors: boolean;
  driving: boolean;
  meetup?: { kind: MeetupKind; name: string; handoff: boolean; project?: string };
  state: CityWork['state'];
  home: AgentApartment;
  site: Site;
  position: THREE.Vector3;
}

const horizontal = (a: THREE.Vector3, b: THREE.Vector3) => Math.hypot(a.x - b.x, a.z - b.z);
const phases = new Set<Phase>(['Getting a prompt', 'At work', 'Waiting for input', 'Sleeping', 'Meeting']);
const carColors = [0x665f56, 0x8b5143, 0x274e61, 0x687750];

export class CityResidents {
  readonly group = new THREE.Group();
  private residents = new Map<string, Resident>();
  private homes: AgentApartment[] = [];
  readonly visitors: THREE.Vector3[] = [];
  private motion = matchMedia('(prefers-reduced-motion: reduce)');
  private apartmentCount = new Map<number, number>();
  private labelPosition = new THREE.Vector3();
  private meetings = new Set<Meeting>();
  private met = new Set<string>();
  private nextMeetup = 6;
  private venueRotation = 0;

  constructor(private earth: EarthApi, private world: PlayerWorld, private labels: Labels, private interactions: Interactions,
    private inspect: (id: string) => void, private enterHome: (home: AgentApartment) => void) {
    this.group.name = 'agent-neighborhood';
  }

  get snapshot(): ResidentInfo[] {
    return Array.from(this.residents.values(), (r) => ({
      id: r.work.id, name: r.work.name, provider: r.work.provider, model: r.work.model, title: r.work.title, state: r.work.state,
      phase: r.phase, canWalk: r.phase === 'Sleeping' && r.work.state === 'idle' && this.earth.atHome && !this.motion.matches,
      indoors: r.phase === 'Meeting' && r.meeting?.venue.kind === 'office',
      driving: r.phase.startsWith('Driving') || (r.phase === 'Heading to meet' && r.trip[r.leg]?.mode === 'drive'),
      meetup: r.meeting?.venue,
      home: r.home, site: r.work.site, position: r.position,
    }));
  }

  sync(work: CityWork[]) {
    if (!this.earth.atHome) return;
    if (!this.homes.length) this.homes = this.earth.apartmentSites();
    if (!this.homes.length) return;
    const next = new Set(work.map((job) => job.id));
    for (const [id, resident] of this.residents) {
      if (next.has(id)) continue;
      if (resident.work.state !== 'idle') this.updateWork(resident, { ...resident.work, state: 'idle' });
      if (resident.phase === 'Sleeping' && work.length >= 14) this.remove(id, resident);
    }
    for (const job of work) {
      const resident = this.residents.get(job.id);
      if (resident) this.updateWork(resident, job);
      else if (this.residents.size < 22) this.create(job);
    }
  }

  private create(work: CityWork) {
    const seed = hashStr(work.id);
    const route = (h: AgentApartment) => horizontal(h.approach, work.site.approach);
    const ranked = [...this.homes].sort((a, b) => Math.abs(route(a) - 165) - Math.abs(route(b) - 165));
    const nearby = ranked.filter((h) => route(h) >= 65 && route(h) < 390);
    const homes = nearby.length ? nearby : ranked;
    const home = homes[seed % Math.min(3, homes.length)];
    const npc = makeNpc(0x4f5b61, 0x88654f, { role: 'agent', seed });
    if (npc.life) npc.life.away = true;
    npc.root.visible = false;
    const resident: Resident = {
      work, home, npc, destination: 'home', phase: 'Sleeping', position: home.door.clone(), heading: 0,
      trip: [], leg: 0, point: 0, timer: 0, rest: 1 + seed % 28, walks: 0, meeting: null, car: null,
    };
    this.group.add(npc.root);
    this.residents.set(work.id, resident);
    if (work.state !== 'idle') this.plan(resident, 'work', true);
  }

  private updateWork(resident: Resident, work: CityWork) {
    const old = resident.work;
    resident.work = work;
    if (resident.meeting && (work.state !== 'running' || work.site !== old.site || work.assignmentId !== old.assignmentId)) {
      this.endMeeting(resident.meeting, resident);
      this.plan(resident, work.state === 'idle' ? 'home' : 'work', work.assignmentId !== old.assignmentId, old.site);
      return;
    }
    if (work.state === 'idle' && old.state !== 'idle') this.plan(resident, 'home');
    else if (work.state !== 'idle' && (old.state === 'idle' || work.site !== old.site)) this.plan(resident, 'work', true, old.site);
    else if (resident.phase === 'At work' || resident.phase === 'Waiting for input') {
      resident.phase = work.state === 'waiting' ? 'Waiting for input' : 'At work';
    }
  }

  private clearBetween(from: THREE.Vector3, to: THREE.Vector3) {
    const dist = horizontal(from, to);
    if (dist > 70) return false;
    const steps = Math.max(1, Math.ceil(dist / 1.5));
    const point = new THREE.Vector3();
    for (let i = 0; i <= steps; i++) {
      point.lerpVectors(from, to, i / steps);
      const { x, z } = point;
      if (this.world.water && Number.isFinite(this.world.water(x, z))) return false;
      point.y = this.world.groundY(x, z) + .1;
      this.world.colliders.resolve(point, .28);
      if (Math.hypot(point.x - x, point.z - z) > .16) return false;
    }
    return true;
  }

  private plan(r: Resident, destination: 'work' | 'home', prompted = false, previousSite = r.work.site) {
    const from = r.phase === 'Sleeping' ? r.home.approach.clone()
      : r.phase === 'At work' || r.phase === 'Waiting for input' ? previousSite.approach.clone() : r.position.clone();
    const target = destination === 'work' ? r.work.site : r.home;
    const arrival = target.door.clone().lerp(target.approach, .18);
    r.position.copy(from);
    r.destination = destination;
    r.trip = commute(this.earth.roadNetwork(), from, target.approach.clone(), driveLeft(this.earth.country),
      this.clearBetween(from, target.approach));
    r.trip.push({ mode: 'walk', points: [target.approach, arrival] });
    r.leg = 0;
    r.point = 0;
    r.timer = prompted ? 1.7 + (hashStr(r.work.id) % 7) / 4 : .6;
    r.phase = prompted ? 'Getting a prompt' : destination === 'home' ? 'Heading home' : 'Walking to work';
    r.npc.play('idle');
    if (this.motion.matches) this.finish(r);
  }

  startWalk(id: string) {
    const r = this.residents.get(id);
    if (!r || r.phase !== 'Sleeping' || r.work.state !== 'idle' || !this.earth.atHome || this.motion.matches) return false;
    const seed = hashStr(r.work.id) + r.walks++ * 19;
    const door = r.home.door.clone().lerp(r.home.approach, .18);
    const from = r.home.approach.clone();
    let loop = neighborhoodWalk(this.earth.roadNetwork(), from, seed, (a, b) => this.clearBetween(a, b));
    if (!loop) {
      // When a road tile is missing or disconnected, stay on the clear frontage outside the entrance.
      const side = new THREE.Vector3(-r.home.out.z, 0, r.home.out.x);
      const curb = from.clone().addScaledVector(r.home.out, 2.25);
      for (const sign of seed % 2 ? [1, -1] : [-1, 1]) {
        const corner = curb.clone().addScaledVector(side, sign * 9);
        if (!this.clearBetween(from, curb) || !this.clearBetween(curb, corner)) continue;
        loop = { mode: 'walk', points: [from, curb, corner, curb, from] };
        break;
      }
    }
    if (!loop) {
      r.rest = 20 + seed % 20;
      return false;
    }
    r.destination = 'stroll';
    r.phase = 'Walking around';
    r.position.copy(door);
    r.trip = [{ mode: 'walk', points: [door, ...loop.points, door] }];
    r.leg = 0;
    r.point = 0;
    r.timer = 0;
    return true;
  }

  private delegatedWork(a: Resident, b: Resident) {
    return a.work.parentId === b.work.id || b.work.parentId === a.work.id;
  }

  private sharedWork(a: Resident, b: Resident) {
    return a.work.site === b.work.site || this.delegatedWork(a, b);
  }

  planMeetup(id: string, kind: MeetupKind) {
    const a = this.residents.get(id);
    if (!a || !this.canMeet(a) || this.motion.matches) return false;
    const colleagues = [...this.residents.values()].filter((r) => r !== a && this.canMeet(r) && this.sharedWork(a, r));
    const b = colleagues.find((r) => this.delegatedWork(a, r)) ?? colleagues[0];
    return !!b && this.startMeeting(a, b, kind);
  }

  private canMeet(r: Resident) { return r.phase === 'At work' && r.work.state === 'running' && !r.meeting; }

  private startMeeting(a: Resident, b: Resident, kind: MeetupKind) {
    const origin = a.work.site.approach.clone();
    const handoff = this.delegatedWork(a, b);
    const venues: Meetup[] = kind === 'office'
      ? [{ kind, name: `${a.work.site.repo.name} meeting room`, position: origin, handoff, project: a.work.site.repo.name }]
      : this.earth.meetupSpots(origin, 240).filter((place) => place.kind === kind)
        .map((place) => ({ ...place, kind, handoff }));
    for (const venue of venues.slice(0, 8)) {
      const trips = [a, b].map((r, index) => {
        const from = r.work.site.approach.clone();
        const to = venue.position.clone();
        if (kind !== 'office') to.x += index ? 1.1 : -1.1;
        if (horizontal(from, to) < 2) return [{ mode: 'walk' as const, points: [from, to] }];
        return commute(this.earth.roadNetwork(), from, to, driveLeft(this.earth.country), this.clearBetween(from, to));
      });
      if (trips.some((trip) => !trip.length)) continue;
      const meeting: Meeting = { a, b, venue, time: 12, greeting: 0 };
      this.meetings.add(meeting);
      for (const [i, r] of [a, b].entries()) {
        r.meeting = meeting;
        r.destination = 'meetup';
        r.phase = 'Heading to meet';
        r.trip = trips[i];
        r.leg = 0;
        r.point = 0;
        r.timer = i * .55;
        r.position.copy(trips[i][0].points[0]);
      }
      return true;
    }
    return false;
  }

  private endMeeting(meeting: Meeting, excluding?: Resident) {
    this.meetings.delete(meeting);
    for (const r of [meeting.a, meeting.b]) {
      r.meeting = null;
      if (r !== excluding && this.residents.has(r.work.id)) this.plan(r, r.work.state === 'idle' ? 'home' : 'work');
    }
  }

  private updateMeetings(dt: number, visible: boolean) {
    for (const meeting of this.meetings) {
      if (meeting.a.phase !== 'Meeting' || meeting.b.phase !== 'Meeting') continue;
      meeting.time -= dt;
      meeting.greeting -= dt;
      if (meeting.greeting <= 0 && meeting.venue.kind !== 'office' && visible) {
        meeting.greeting = 3.2;
        meeting.a.npc.gesture('agree');
        meeting.b.npc.gesture('agree');
      }
      if (meeting.time <= 0) this.endMeeting(meeting);
    }
    if (!visible || this.motion.matches || this.meetings.size || (this.nextMeetup -= dt) > 0) return;
    this.nextMeetup = 5;
    const ready = [...this.residents.values()].filter((r) => this.canMeet(r));
    for (const [i, a] of ready.entries()) {
      for (const b of ready.slice(i + 1)) {
        if (!this.sharedWork(a, b)) continue;
        const key = [a, b].map((r) => r.work.assignmentId ?? r.work.id).sort().join('|');
        if (this.met.has(key)) continue;
        const kinds: MeetupKind[] = ['cafe', 'park', 'office'];
        const first = this.venueRotation++ % kinds.length;
        if ([kinds[first], ...kinds.filter((_, i) => i !== first)].some((kind) => this.startMeeting(a, b, kind))) {
          this.met.add(key);
          if (this.met.size > 160) this.met.delete(this.met.values().next().value!);
          this.nextMeetup = 16;
          return;
        }
      }
    }
  }

  private finish(r: Resident) {
    if (r.destination === 'meetup' && r.meeting) {
      r.phase = 'Meeting';
      r.npc.play('idle');
      if (r.car) r.car.group.visible = false;
      return;
    }
    r.phase = r.destination !== 'work' ? 'Sleeping' : r.work.state === 'waiting' ? 'Waiting for input' : 'At work';
    r.position.copy(r.destination === 'work' ? r.work.site.door : r.home.door);
    if (r.phase === 'Sleeping') r.rest = 80 + (hashStr(r.work.id) + r.walks * 19) % 92;
    r.npc.root.visible = false;
    if (r.car) r.car.group.visible = false;
  }

  private remove(id: string, r: Resident) {
    this.labels.remove(`resident:${id}`);
    this.interactions.remove(`resident:${id}`);
    r.npc.root.removeFromParent();
    disposeNpc(r.npc);
    if (r.car) { r.car.group.removeFromParent(); r.car.dispose(); }
    if (r.meeting) this.endMeeting(r.meeting, r);
    this.residents.delete(id);
  }

  sleepingAt(home: number) {
    return this.snapshot.filter((r) => r.home.id === home && r.phase === 'Sleeping');
  }

  private move(r: Resident, dt: number, near: boolean) {
    const leg = r.trip[r.leg];
    if (!leg) { this.finish(r); return; }
    const driving = leg.mode === 'drive';
    r.phase = r.destination === 'meetup' ? 'Heading to meet' : r.destination === 'stroll' ? 'Walking around' : driving ? (r.destination === 'home' ? 'Driving home' : 'Driving to work')
      : (r.destination === 'home' ? 'Walking home' : 'Walking to work');
    // Align once when a leg starts, such as when an agent boards a car or steps out onto the curb.
    if (r.point === 0) {
      r.position.copy(leg.points[0]);
      r.point = 1;
    }
    const target = leg.points[r.point];
    if (!target) {
      r.leg++;
      r.point = 0;
      return;
    }
    const dx = target.x - r.position.x, dz = target.z - r.position.z;
    const dist = Math.hypot(dx, dz);
    const speed = driving ? 8.6 : r.destination === 'stroll' ? 1.52 : 2.05;
    const length = Math.min(dist, dt * speed);
    if (dist > .01) {
      const heading = Math.atan2(dx, dz);
      const angle = heading - r.heading;
      r.heading += Math.atan2(Math.sin(angle), Math.cos(angle)) * Math.min(1, dt * (driving ? 5 : 10));
      r.position.x += dx * length / dist;
      r.position.z += dz * length / dist;
      if (driving) r.position.y = THREE.MathUtils.lerp(r.position.y, target.y, length / dist);
    }
    if (length >= dist - .01) {
      r.position.copy(target);
      r.point++;
    }
    if (!driving) {
      const { x, z } = r.position;
      const y = this.world.groundY(x, z);
      r.position.y = this.world.support?.(x, z, y + .3) ?? y;
    }
    if (driving && near && !r.car) {
      r.car = jeepModel(carColors[hashStr(r.work.id) % carColors.length]);
      this.group.add(r.car.group);
    }
    if (r.car) {
      r.car.group.visible = driving && near;
      if (driving) {
        r.car.group.position.copy(r.position);
        r.car.group.rotation.y = r.heading;
        for (const wheel of r.car.wheels) wheel.obj.rotateX(length / wheel.r);
      }
    }
    r.npc.root.visible = !driving && near;
    if (r.npc.root.visible) {
      r.npc.root.position.copy(r.position);
      r.npc.root.rotation.y = r.heading;
      r.npc.play('walk');
      if (r.npc.actions.walk) r.npc.actions.walk.timeScale = r.destination === 'stroll' ? .94 : 1.22;
      r.npc.mixer.update(dt);
    }
  }

  /** `reach`: how far from `center` agents are drawn and named (the whole city, when the map is zoomed out). */
  update(dt: number, center: THREE.Vector3, visible: boolean, overhead: boolean, reach = 350) {
    this.group.visible = visible;
    this.visitors.length = 0;
    this.apartmentCount.clear();
    if (this.earth.atHome) this.updateMeetings(dt, visible);
    let strolls = 0;
    for (const resident of this.residents.values()) if (resident.phase === 'Walking around') strolls++;
    for (const [id, r] of this.residents) {
      const key = `resident:${id}`;
      const near = visible && horizontal(r.position, center) < reach;
      if (near && r.phase === 'Sleeping' && this.earth.atHome && !this.motion.matches) {
        r.rest = Math.max(0, r.rest - dt);
        if (r.rest === 0 && strolls < 3 && this.startWalk(id)) strolls++;
      }
      const isStill = phases.has(r.phase) && r.phase !== 'Getting a prompt';
      if (!isStill && this.earth.atHome) {
        r.timer -= dt;
        if (this.motion.matches) this.finish(r);
        else if (r.timer <= 0) this.move(r, dt, near);
        else if (near) {
          r.npc.root.visible = true;
          r.npc.root.position.copy(r.position);
          r.npc.mixer.update(dt);
        }
      }
      if (r.phase === 'Sleeping') this.apartmentCount.set(r.home.id, (this.apartmentCount.get(r.home.id) ?? 0) + 1);
      const isMoving = r.phase !== 'Sleeping' && r.phase !== 'At work' && r.phase !== 'Waiting for input';
      if (near && isMoving && !(r.phase === 'Meeting' && r.meeting?.venue.kind === 'office')) {
        const drivingMeeting = r.phase === 'Heading to meet' && r.trip[r.leg]?.mode === 'drive';
        const inCar = r.phase.startsWith('Driving') || drivingMeeting;
        if (r.phase === 'Meeting' && r.meeting) {
          const other = r.meeting.a === r ? r.meeting.b : r.meeting.a;
          r.npc.root.position.copy(r.position);
          r.npc.root.rotation.y = Math.atan2(other.position.x - r.position.x, other.position.z - r.position.z);
          r.npc.root.visible = true;
          r.npc.mixer.update(dt);
        }
        if (!inCar) this.visitors.push(r.position);
        this.labelPosition.copy(r.position).y += inCar ? 2.6 : 2.1;
        this.labels.set(key, this.labelPosition, `${esc(r.work.name)}<small>${r.phase === 'Meeting' && r.meeting ? esc(r.meeting.venue.handoff ? 'Delegation meetup' : r.meeting.venue.name) : r.phase}</small>`, { cls: 'agent resident-label', maxDist: overhead ? Math.max(380, reach * 2.2) : 36, rank: overhead ? 2 : 0 });
        if (!overhead && !inCar) this.interactions.add({
          id: key, position: r.position, radius: 3.8, label: `Talk to ${r.work.name}`, sub: r.phase, action: () => this.inspect(id),
        });
        else this.interactions.remove(key);
      } else {
        this.labels.remove(key);
        this.interactions.remove(key);
        r.npc.root.visible = false;
        if (r.car) r.car.group.visible = false;
      }
    }

    for (const home of this.homes) {
      const key = `agent-home:${home.id}`;
      if (!visible) {
        this.labels.remove(key);
        this.interactions.remove(key);
        continue;
      }
      const count = this.apartmentCount.get(home.id) ?? 0;
      if (overhead) {
        if (count) this.labels.set(key, home.roof.clone().add(new THREE.Vector3(0, 5, 0)), `Apartments<small>${count} asleep</small>`, { cls: 'resident-home', maxDist: Math.max(655, reach * 2.2) });
        else this.labels.remove(key);
        this.interactions.remove(key);
      } else {
        if (count) this.labels.set(key, home.door.clone().add(new THREE.Vector3(0, 3.4, 0)), `Agent Apartments<small>${count} asleep</small>`, { cls: 'resident-home', maxDist: 36 });
        this.interactions.add({ id: key, position: home.approach, radius: 3.2, label: 'Enter agent apartments',
          sub: count ? `${count} asleep` : 'Apartments', action: () => this.enterHome(home) });
      }
    }
  }
}
