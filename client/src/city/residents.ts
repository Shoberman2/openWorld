import { appName, shownName, STANDING } from '../../../shared/work.ts';
import { prefs } from '../prefs.ts';
import { bubbleClass, speech, type Mood } from './taskBubble.ts';
import * as THREE from 'three';
import type { AgentApartment, EarthApi } from '../earth/index.ts';
import type { Way } from '../earth/net.ts';
import type { Ride } from '../earth/traffic.ts';
import type { Interactions, Labels } from '../interact.ts';
import { esc } from '../interact.ts';
import type { Site } from '../place.ts';
import type { PlayerWorld } from '../player.ts';
import { botAccent, botFamily, makeBot, type Bot } from './bot.ts';
import { podCarModel, POD_LENGTH, POD_SEAT, POD_WIDTH, type PodCar } from './podcar.ts';
import { commute, leadIn, leadOut, neighborhoodWalk, wayLength, type Leg } from './commute.ts';
import { hashStr } from './hash.ts';

export interface CityWork {
  id: string;
  name: string;
  provider: string;
  /** What it is, in safe words: the app and the project, never what was asked of it. */
  title: string;
  /** The step it is on, in plain words. */
  doing?: string | null;
  state: 'prompted' | 'running' | 'waiting' | 'idle';
  site: Site;
  /** What its building is called, where that is not the name of the project. */
  place?: string;
  /** The app it works in, by name. */
  app?: string;
  /** Active assignment is visible, including while the character is still commuting. */
  model?: string | null;
  assignmentId?: string;
  parentId?: string;
  /** What its speech bubble is about, when the state alone does not say (null: it has nothing to say). */
  says?: Mood | null;
  /** What it is on, where that is written for people: a piece of work or a question of Operations (taskBubble.ts). */
  about?: string;
  /** The last turn ended in an error: they walk home with their head down. */
  failed?: boolean;
  /** It was stopped before it was through: nothing to cheer about. */
  cut?: boolean;
  /** It has been at it for a while already: at the desk, and not on the way there. */
  settled?: boolean;
}

export type Phase = 'Sleeping' | 'Getting a prompt' | 'Driving to work' | 'Walking to work'
  | 'At work' | 'Waiting for input' | 'Heading home' | 'Driving home' | 'Walking home' | 'Walking around' | 'Heading to meet' | 'Meeting'
  | 'Waiting for a taxi' | 'Taking a taxi to work' | 'Taking a taxi home';

export type MeetupKind = 'cafe' | 'park' | 'office';
interface Meetup { kind: MeetupKind; name: string; position: THREE.Vector3; handoff: boolean; project?: string }
/**
 * A car with someone in it is never drawn more than this much larger than life: at this size it still fits its own lane,
 * so it never covers the cars beside it. The ring that marks it from above stays as large as it always was.
 */
const CAR_BIG = 2.1, CAR_RING = 4.5;
const UP = new THREE.Vector3(0, 1, 0);
interface Meeting { a: Resident; b: Resident; venue: Meetup; time: number; greeting: number; speaker: number }
/** Over the door and into the seat, or back out onto the curb. */
interface Hop { t: number; from: THREE.Vector3; to: THREE.Vector3; into: boolean; yaw0: number; yaw1: number }
interface Resident {
  work: CityWork;
  home: AgentApartment;
  bot: Bot;
  accent: number;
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
  car: PodCar | null;
  /** The car is out for this trip (parked where they'll get in, driving, or parked where they got out). */
  carOut: boolean;
  carPosition: THREE.Vector3;
  carHeading: number;
  /** How much larger than life the car is drawn now: it grows as they get in and is life-size again once they are out. */
  carSize: number;
  /** The car's place in the traffic for this trip: it keeps its lane, the lights and its turn at junctions like every other car. */
  ride: Ride | null;
  rideTick: number;
  riding: boolean;
  hop: Hop | null;
  speed: number;
  steer: number;
  roll: number;
  pitch: number;
  /** The way still ahead of them, drawn on the ground for the view from above, and where each leg starts in it. */
  /** Takes taxis instead of keeping a car. */
  taxi: boolean;
  /** The taxi called for this trip (its car is `car` while it is theirs). */
  cab: Cab | null;
  hailed: boolean;
  trail: THREE.Mesh | null;
  trailLegs: number[];
  /** The route's middle line (x, y, z) and which way is sideways (x, z), per point; and half the width it is drawn at now. */
  trailLine: Float32Array | null;
  trailWide: number;
  /** Something that caught their eye (you, another agent passing), and for how many more seconds. */
  look: THREE.Vector3;
  notice: number;
  /** Seconds until they greet anyone again. */
  hello: number;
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
  says?: CityWork['says'];
  home: AgentApartment;
  site: Site;
  position: THREE.Vector3;
  /** Which way they face (radians from +Z toward +X). */
  heading?: number;
}

/**
 * A taxi: its car, its driver, and its own place in the traffic (up the road to where its fare waits, and on after
 * setting them down). `ride` is null while it stands at the curb or carries its fare (that drive is its fare's).
 */
interface Cab {
  car: PodCar; driver: Bot; ride: Ride | null; tick: number;
  /** It is on its way to its fare. */
  coming: boolean;
  /** The way it carries its fare, and how long the road it drives on along afterwards is. */
  way: Way | null; reach: number;
  position: THREE.Vector3; heading: number; speed: number; steer: number; size: number;
  /** Seconds it stays at the curb before pulling away, and how much of it is drawn (it fades in far up the road, and out far down it). */
  wait: number; fade: number; leaving: boolean;
}
const TAXI = 0xf5c518, CABBIE = 0x7d8a99;

const horizontal = (a: THREE.Vector3, b: THREE.Vector3) => Math.hypot(a.x - b.x, a.z - b.z);
const phases = new Set<Phase>(['Getting a prompt', 'At work', 'Waiting for input', 'Sleeping', 'Meeting']);
const turnTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const SIGNAL = { prompted: 'prompt', running: 'work', waiting: 'wait', idle: 'off' } as const;
/** How fast they go: a trot to work when there's a prompt waiting, a walk home, an amble around the block, and the car. */
const TROT = 2.05, WALK = 1.4, AMBLE = 1, DRIVE = 8.6;
/** A route's dashes: meters from one dash to the next, and how fast they run ahead (m/s). */
const DASH = 7, FLOW = 3.2;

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
      id: r.work.id, name: r.work.name, provider: r.work.provider, model: r.work.model, title: r.work.title, state: r.work.state, says: r.work.says,
      phase: r.phase, canWalk: r.phase === 'Sleeping' && r.work.state === 'idle' && this.earth.atHome && !this.motion.matches,
      indoors: r.phase === 'Meeting' && r.meeting?.venue.kind === 'office',
      driving: r.phase.startsWith('Driving') || r.phase.startsWith('Taking a taxi') || (r.phase === 'Heading to meet' && r.trip[r.leg]?.mode === 'drive'),
      meetup: r.meeting?.venue,
      home: r.home, site: r.work.site, position: r.position, heading: r.heading,
    }));
  }

  /** Take someone out of the city at once: who they are may no longer be shown. */
  forget(which: (id: string) => boolean) {
    for (const [id, resident] of [...this.residents]) if (which(id)) this.remove(id, resident);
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
    // A home of their own while there is one nearby, so the agents set out from different doors and not in a huddle.
    const taken = new Set([...this.residents.values()].map((r) => r.home));
    const free = homes.filter((h) => !taken.has(h));
    const pool = free.length ? free : homes;
    const home = pool[seed % Math.min(3, pool.length)];
    const accent = botAccent(work.provider, work.model);
    const bot = makeBot({ accent, seed, name: work.name });
    bot.root.visible = false;
    const resident: Resident = {
      work, home, bot, accent, destination: 'home', phase: 'Sleeping', position: home.door.clone(), heading: 0,
      trip: [], leg: 0, point: 0, timer: 0, rest: 1 + seed % 28, walks: 0, meeting: null, car: null,
      carOut: false, carPosition: new THREE.Vector3(), carHeading: 0, carSize: 1, ride: null, rideTick: 0, riding: false, hop: null, speed: 0, steer: 0, roll: 0, pitch: 0,
      taxi: (seed >>> 7) % 3 === 0, cab: null, hailed: false, trail: null, trailLegs: [], trailLine: null, trailWide: 0, look: new THREE.Vector3(), notice: 0, hello: 0,
    };
    this.group.add(bot.root);
    this.residents.set(work.id, resident);
    if (work.state === 'idle') return;
    // Whoever has been at it for a while is at the desk. Only somebody who begins now sets out from home.
    if (work.settled) { resident.destination = 'work'; this.finish(resident); } else this.plan(resident, 'work', true);
  }

  private updateWork(resident: Resident, work: CityWork) {
    const old = resident.work;
    resident.work = work;
    // Switched to another model family (or renamed): a new shell in that family's color.
    const accent = botAccent(work.provider, work.model);
    if (accent !== resident.accent || work.name !== old.name) this.reshell(resident, accent);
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
    // Stepping out of a door: facing the street. Leaving work, the day shows: a cheer if it went well, a droop if it didn't.
    const leaving = r.phase === 'Sleeping' ? r.home : r.phase === 'At work' || r.phase === 'Waiting for input' ? previousSite : null;
    const done = destination === 'home' && (r.phase === 'At work' || r.phase === 'Waiting for input');
    if (leaving) r.heading = Math.atan2(leaving.approach.x - leaving.door.x, leaving.approach.z - leaving.door.z);
    this.unseat(r);
    r.hop = null;
    r.speed = 0;
    r.position.copy(from);
    r.destination = destination;
    r.trip = commute(this.earth.roadNetwork(), from, target.approach.clone(),
      this.clearBetween(from, target.approach));
    r.trip.push({ mode: 'walk', points: [target.approach, arrival] });
    r.leg = 0;
    r.point = 0;
    r.timer = prompted ? 1.7 + (hashStr(r.work.id) % 7) / 4 : done ? 1 : .6;
    r.phase = prompted ? 'Getting a prompt' : destination === 'home' ? 'Heading home' : 'Walking to work';
    r.bot.reading = prompted;
    r.bot.feeling = destination === 'home' ? (r.work.failed ? 'down' : done && !r.work.cut ? 'glad' : 'calm') : 'calm';
    if (done && !r.work.failed && !r.work.cut) r.bot.cheer();
    this.parkFor(r);
    this.drawTrail(r);
    if (this.motion.matches) this.finish(r);
  }

  private trailMats = new Map<number, THREE.MeshBasicMaterial>();
  private behindMats = new Map<number, THREE.MeshBasicMaterial>();
  /** Every route is drawn with the same dashes, which run toward where the agent is headed. From far off they close up into a line. */
  private dashes = (() => {
    const texture = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 0]), 4, 1, THREE.RGBAFormat);
    texture.wrapS = THREE.RepeatWrapping;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
    return texture;
  })();

  /** The route's two materials in an agent's color: the line itself, and the same line where a building hides it. */
  private trailMat(accent: number, behind: boolean) {
    const mats = behind ? this.behindMats : this.trailMats;
    let material = mats.get(accent);
    if (!material) {
      // Bright enough to read on asphalt, whatever the color (graphite would vanish).
      const color = new THREE.Color(accent), hsl = { h: 0, s: 0, l: 0 };
      color.getHSL(hsl);
      color.setHSL(hsl.h, Math.min(1, hsl.s * 1.15), Math.max(hsl.l, .58));
      material = new THREE.MeshBasicMaterial({ color, map: this.dashes, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
        depthFunc: behind ? THREE.GreaterDepth : THREE.LessEqualDepth });
      mats.set(accent, material);
    }
    return material;
  }

  private dropTrail(r: Resident) {
    if (!r.trail) return;
    r.trail.removeFromParent();
    r.trail.geometry.dispose();
    r.trail = null;
    r.trailLine = null;
  }

  /** A line of dashes in their color along the streets they are about to take: from above you can see who is headed where. */
  private drawTrail(r: Resident) {
    this.dropTrail(r);
    const points: THREE.Vector3[] = [];
    r.trailLegs = r.trip.map((leg) => { const at = points.length; points.push(...leg.points); return at; });
    if (points.length < 2) return;
    const line = new Float32Array(points.length * 5), uv = new Float32Array(points.length * 4), index: number[] = [];
    let sx = 1, sz = 0, along = 0;
    for (const [i, p] of points.entries()) {
      const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)];
      const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
      if (d > .05) { sx = dz / d; sz = -dx / d; }
      if (i) along += Math.hypot(p.x - points[i - 1].x, p.z - points[i - 1].z);
      line.set([p.x, Math.max(p.y, this.world.groundY(p.x, p.z)) + .32, p.z, sx, sz], i * 5);
      uv.set([along / DASH, 0, along / DASH, 1], i * 4);
      if (i) index.push(i * 2 - 2, i * 2, i * 2 - 1, i * 2 - 1, i * 2, i * 2 + 1);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(points.length * 6), 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geometry.setIndex(index);
    r.trailLine = line;
    r.trailWide = 0;
    r.trail = new THREE.Mesh(geometry, this.trailMat(r.accent, false));
    r.trail.visible = false;
    r.trail.frustumCulled = false;
    r.trail.renderOrder = 1;
    // The same line again where a building hides it, faint: the way reads from above even between towers.
    const behind = new THREE.Mesh(geometry, this.trailMat(r.accent, true));
    behind.frustumCulled = false;
    behind.renderOrder = 1;
    r.trail.add(behind);
    this.group.add(r.trail);
  }

  /** The line is as wide as the view needs: a lane's width up close, wider from high above so it does not thin out to nothing. */
  private widenTrail(r: Resident, wide: number) {
    if (!r.trail || !r.trailLine || Math.abs(wide - r.trailWide) < .06) return;
    r.trailWide = wide;
    const line = r.trailLine, position = r.trail.geometry.getAttribute('position') as THREE.BufferAttribute, out = position.array as Float32Array;
    for (let i = 0, n = line.length / 5; i < n; i++) {
      const x = line[i * 5], y = line[i * 5 + 1], z = line[i * 5 + 2], sx = line[i * 5 + 3] * wide, sz = line[i * 5 + 4] * wide;
      out[i * 6] = x - sx; out[i * 6 + 1] = y; out[i * 6 + 2] = z - sz;
      out[i * 6 + 3] = x + sx; out[i * 6 + 4] = y; out[i * 6 + 5] = z + sz;
    }
    position.needsUpdate = true;
  }

  /** The car for this trip waits at the curb where they will get in (no car when the whole way is on foot). */
  private parkFor(r: Resident, here = false) {
    const drive = this.driveAhead(r);
    r.carOut = !!drive;
    r.roll = r.pitch = r.steer = 0;
    if (!drive) { this.endRide(r); if (r.cab) this.releaseCab(r); return; }
    const [a, b] = drive.points;
    if (r.taxi) { this.callCab(r, drive, here); return; }
    r.carPosition.copy(a);
    r.carHeading = Math.atan2(b.x - a.x, b.z - a.z);
    if (!r.car) {
      r.car = podCarModel(new THREE.Color(r.accent).offsetHSL(0, 0, ((hashStr(r.work.id) >>> 4) % 5 - 2) * .03).getHex());
      r.car.group.visible = false;
      this.group.add(r.car.group);
    }
    this.startRide(r, drive);
  }

  /** The drive still ahead of them on this trip. */
  private driveAhead(r: Resident) {
    return r.trip.find((leg, i) => i >= r.leg && leg.mode === 'drive' && leg.points.length > 1);
  }

  /**
   * The car takes its place on the road, at the curb where the drive starts. From here on it moves with the traffic:
   * on the same side as every other car, behind the one ahead, stopping at red lights and waiting its turn at junctions.
   */
  private startRide(r: Resident, drive: Leg) {
    this.endRide(r);
    if (!drive.way) return;
    const ride = this.earth.traffic.ride(drive.way, POD_LENGTH, POD_WIDTH);
    if (ride.state === 'lost') return;
    r.ride = ride;
    r.rideTick = ride.tick;
    r.carPosition.copy(ride.pos);
    r.carHeading = ride.heading;
    r.car?.show(ride);
  }

  /** The car is off the road (put away, or the trip is no longer this one). */
  private endRide(r: Resident) {
    if (r.ride) this.earth.traffic.unride(r.ride);
    r.ride = null;
  }

  /** The driver's seat, or the one beside it. */
  private seat(passenger = false) {
    return new THREE.Vector3(POD_SEAT.x * (passenger ? -1 : 1), POD_SEAT.y, POD_SEAT.z);
  }

  // ---- taxis: some agents keep no car and ride with a driver ----
  private cabs: Cab[] = [];

  /** A cab for this trip: it comes up the road while they walk to the curb, and waits there if it is first. */
  private callCab(r: Resident, drive: Leg, here = false) {
    if (r.cab) this.releaseCab(r);
    this.endRide(r);
    if (r.car) { r.car.group.removeFromParent(); r.car.dispose(); r.car = null; }
    r.carOut = true;
    const [a, b] = drive.points;
    const car = podCarModel(TAXI, true);
    const driver = makeBot({ accent: CABBIE, seed: hashStr(r.work.id) + 11, name: 'Cab' });
    driver.seated = true;
    driver.root.position.copy(this.seat());
    car.group.add(driver.root);
    car.group.visible = false;
    this.group.add(car.group);
    // Up the road it will leave along, the last ninety meters of it, in the traffic. With no such road, it is simply there.
    const lead = !here && drive.way ? leadIn(drive.way, 90) : null;
    const called = lead && wayLength(lead) > 20 ? this.earth.traffic.ride(lead, POD_LENGTH, POD_WIDTH) : null;
    const ride = called && called.state !== 'lost' ? called : null;
    if (ride) ride.go = true;
    const cab: Cab = {
      car, driver, ride, tick: ride?.tick ?? 0, coming: !!ride, way: drive.way ?? null, reach: 0,
      position: ride ? ride.pos.clone() : a.clone(), heading: ride ? ride.heading : Math.atan2(b.x - a.x, b.z - a.z),
      speed: 0, steer: 0, size: 1, wait: 0, fade: ride ? 0 : 1, leaving: false,
    };
    r.car = car;
    r.cab = cab;
    r.hailed = false;
    r.carPosition.copy(cab.position);
    r.carHeading = cab.heading;
    this.fadeCab(cab);
    if (!ride) this.startRide(r, drive);
  }

  /** How much of a cab is drawn: its own paint and glass fade, its driver steps in and out of sight halfway. */
  private fadeCab(cab: Cab) {
    const k = THREE.MathUtils.clamp(cab.fade, 0, 1);
    cab.driver.root.visible = k > .5;
    cab.car.group.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh || mesh.parent === null) return;
      let inDriver = false;
      for (let n: THREE.Object3D | null = mesh; n; n = n.parent) if (n === cab.driver.root) { inDriver = true; break; }
      if (inDriver) return;
      const material = mesh.material as THREE.Material & { userData: { full?: number; clear?: boolean } };
      material.userData.full ??= material.opacity;
      material.userData.clear ??= material.transparent;
      material.transparent = material.userData.clear || k < 1;
      material.opacity = material.userData.full * k;
    });
  }

  /** A cab's wheels, steering and driver for one step it has driven, and where it is now. */
  private cabStep(cab: Cab, ride: Ride, dt: number) {
    // Nobody is stepping the road (time away from a hidden tab is being caught up): it simply covers the ground.
    if (ride.tick === cab.tick) this.earth.traffic.coast(ride, dt);
    cab.tick = ride.tick;
    cab.steer = THREE.MathUtils.damp(cab.steer, THREE.MathUtils.clamp(ride.steer * 2, -1, 1), 12, dt);
    cab.car.show(ride);
    cab.position.copy(ride.pos);
    cab.heading = ride.heading;
    cab.speed = ride.speed;
    for (const wheel of cab.car.wheels) wheel.obj.rotateX(ride.speed * dt / wheel.r);
    cab.car.parts.steerL.rotation.y = cab.car.parts.steerR.rotation.y = cab.steer * .5;
    cab.car.parts.wheel.rotation.z = -cab.steer * 1.5;
    cab.driver.steer = cab.steer;
  }

  /** The cab comes up the road to the curb, in the traffic. */
  private cabCome(r: Resident, dt: number) {
    const cab = r.cab!, ride = cab.ride!;
    this.cabStep(cab, ride, dt);
    if (cab.fade < 1) { cab.fade = Math.min(1, cab.fade + dt / .7); this.fadeCab(cab); }
    r.carPosition.copy(cab.position);
    r.carHeading = cab.heading;
    if (ride.state !== 'parked' && ride.state !== 'lost') return;
    // At the curb: from here on the drive is its fare's.
    this.earth.traffic.unride(ride);
    cab.ride = null;
    cab.coming = false;
    cab.speed = 0;
    cab.steer = 0;
    if (cab.fade < 1) { cab.fade = 1; this.fadeCab(cab); }
    const drive = this.driveAhead(r);
    if (!drive) return;
    r.carPosition.copy(drive.points[0]);
    this.startRide(r, drive);
  }

  /** Its fare is out: the cab is its own again, waits a moment and drives on. */
  private releaseCab(r: Resident) {
    const cab = r.cab;
    r.cab = null;
    if (!cab) return;
    // It drives on only from where it set its fare down; called off before that, it fades where it stands.
    const arrived = r.ride?.state === 'parked';
    this.endRide(r);
    if (cab.ride) this.earth.traffic.unride(cab.ride);
    cab.ride = null;
    cab.coming = false;
    r.car = null;
    r.carOut = false;
    if (!cab.car.group.visible || this.motion.matches) { this.scrapCab(cab); return; }
    cab.position.copy(r.carPosition);
    cab.heading = r.carHeading;
    cab.size = r.carSize;
    cab.speed = 0;
    cab.steer = 0;
    // Its way on: along the road ahead, in the traffic.
    const lead = arrived && cab.way ? leadOut(cab.way, 120) : null;
    const onward = lead && wayLength(lead) > 20 ? this.earth.traffic.ride(lead, POD_LENGTH, POD_WIDTH) : null;
    cab.ride = onward && onward.state !== 'lost' ? onward : null;
    cab.tick = cab.ride?.tick ?? 0;
    cab.reach = lead ? wayLength(lead) : 0;
    cab.wait = 1.3;
    cab.fade = 1;
    cab.leaving = true;
    this.fadeCab(cab);
    this.cabs.push(cab);
  }

  private scrapCab(cab: Cab) {
    if (cab.ride) this.earth.traffic.unride(cab.ride);
    cab.ride = null;
    cab.car.group.removeFromParent();
    cab.driver.dispose();
    cab.car.dispose();
  }

  /** The cab is gone at once (its fare was taken off the street, or is no longer here). */
  private dropCab(r: Resident) {
    const cab = r.cab;
    r.cab = null;
    this.endRide(r);
    if (!cab) return;
    if (r.bot.root.parent === cab.car.group) this.unseat(r);
    this.scrapCab(cab);
    r.car = null;
    r.carOut = false;
  }

  /** Cabs with no fare drive on down the road, in the traffic, and fade out far off. */
  private updateCabs(dt: number) {
    for (let i = this.cabs.length - 1; i >= 0; i--) {
      const cab = this.cabs[i], ride = cab.ride;
      cab.size = THREE.MathUtils.damp(cab.size, 1, 6, dt);
      cab.wait -= dt;
      if (cab.wait <= 0) {
        const driving = !!ride && ride.state !== 'lost' && ride.state !== 'parked';
        if (driving) { ride.go = true; ride.length = POD_LENGTH * cab.size; this.cabStep(cab, ride, dt); }
        // Far down the road it fades out, still driving. With nowhere to go (or no gap to pull out into for a long while), it fades where it stands.
        if (!driving || ride.run > cab.reach - 14 || (ride.state === 'curb' && cab.wait < -14)) {
          cab.fade -= dt / .8;
          if (cab.fade <= 0) { this.scrapCab(cab); this.cabs.splice(i, 1); continue; }
          this.fadeCab(cab);
        }
      }
      cab.driver.update(dt);
      cab.car.group.position.copy(cab.position);
      cab.car.group.rotation.set(-cab.car.slope.pitch, cab.heading, cab.car.slope.bank, 'YXZ');
      cab.car.group.scale.setScalar(cab.size);
    }
  }

  private placeCar(r: Resident, big = 1) {
    if (!r.car) return;
    r.car.group.position.copy(r.carPosition);
    // It lies with the street it is on, and leans and noses down over that.
    r.car.group.rotation.set(r.pitch - r.car.slope.pitch, r.carHeading, r.roll + r.car.slope.bank, 'YXZ');
    r.car.group.scale.setScalar(big);
  }

  /** A hop over the door and into the seat. */
  private hopIn(r: Resident) {
    if (!r.carOut || !r.car) { r.carOut = true; r.carPosition.copy(r.trip[r.leg].points[0]); this.parkFor(r, true); }
    this.placeCar(r);
    r.car!.group.updateMatrixWorld(true);
    r.hop = { t: 0, from: r.position.clone(), to: r.car!.group.localToWorld(this.seat(r.taxi)), into: true, yaw0: r.heading, yaw1: r.carHeading };
    r.riding = true;
    r.bot.passenger = r.taxi;
    r.speed = 0;
  }

  /** And back out onto the curb, leaving the car where it stopped. */
  private hopOut(r: Resident, to: THREE.Vector3) {
    const from = r.bot.root.getWorldPosition(new THREE.Vector3());
    this.unseat(r);
    r.carPosition.copy(r.position);
    r.carHeading = r.heading;
    const land = to.clone();
    land.y = this.world.support?.(land.x, land.z, this.world.groundY(land.x, land.z) + .3) ?? this.world.groundY(land.x, land.z);
    r.hop = { t: 0, from, to: land, into: false, yaw0: r.heading, yaw1: Math.atan2(land.x - from.x, land.z - from.z) };
    r.speed = 0;
    if (r.cab) this.releaseCab(r);
  }

  private unseat(r: Resident) {
    r.riding = false;
    r.bot.seated = false;
    r.bot.passenger = false;
    r.bot.steer = 0;
    if (r.bot.root.parent !== this.group) {
      this.group.add(r.bot.root);
      r.bot.root.position.copy(r.position);
      r.bot.root.rotation.set(0, r.heading, 0);
    }
  }

  private hopStep(r: Resident, dt: number) {
    const h = r.hop!, root = r.bot.root;
    h.t = Math.min(1, h.t + dt / .5);
    const e = h.t * h.t * (3 - 2 * h.t);
    root.position.lerpVectors(h.from, h.to, e);
    root.position.y += Math.sin(Math.PI * h.t) * .3;
    root.rotation.y = h.yaw0 + turnTo(h.yaw0, h.yaw1) * e;
    r.speed = 0;
    // Legs tuck halfway over.
    if (h.into) r.bot.seated = h.t > .45;
    else r.position.copy(root.position).setY(h.to.y);
    if (h.t < 1) return;
    r.hop = null;
    if (h.into) {
      r.heading = r.carHeading;
      r.car!.group.add(root);
      root.position.copy(this.seat(r.taxi));
      root.rotation.set(0, 0, 0);
      root.scale.setScalar(1);
    } else r.heading = h.yaw1;
  }

  private reshell(r: Resident, accent: number) {
    const old = r.bot, parent = old.root.parent ?? this.group;
    const bot = makeBot({ accent, seed: hashStr(r.work.id), name: r.work.name });
    bot.root.position.copy(old.root.position);
    bot.root.rotation.copy(old.root.rotation);
    bot.root.visible = old.root.visible;
    bot.seated = old.seated;
    bot.feeling = old.feeling;
    parent.add(bot.root);
    old.dispose();
    r.bot = bot;
    r.accent = accent;
    if (r.car) {
      const out = r.carOut;
      if (r.riding) { this.unseat(r); r.hop = null; }
      if (r.cab) this.dropCab(r); else { r.car.group.removeFromParent(); r.car.dispose(); r.car = null; }
      if (out) this.parkFor(r);
    }
  }

  /** You picked them out (on the map, say): they look up at where you are watching from and wave. */
  notice(id: string, eye: THREE.Vector3) {
    const r = this.residents.get(id);
    if (!r || !r.bot.root.visible) return;
    r.look.copy(eye);
    r.notice = 2.6;
    r.hello = 12;
    r.bot.wave(1.7);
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
    r.bot.feeling = 'calm';
    r.carOut = false;
    this.endRide(r);
    r.speed = 0;
    this.dropTrail(r);
    r.heading = Math.atan2(r.home.approach.x - r.home.door.x, r.home.approach.z - r.home.door.z);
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
      ? [{ kind, name: `${shownName(a.work.site.repo)} meeting room`, position: origin, handoff, project: a.work.site.repo.name }]
      : this.earth.meetupSpots(origin, 240).filter((place) => place.kind === kind)
        .map((place) => ({ ...place, kind, handoff }));
    for (const venue of venues.slice(0, 8)) {
      const trips = [a, b].map((r, index) => {
        const from = r.work.site.approach.clone();
        const to = venue.position.clone();
        if (kind !== 'office') to.x += index ? 1.1 : -1.1;
        if (horizontal(from, to) < 2) return [{ mode: 'walk' as const, points: [from, to] }];
        return commute(this.earth.roadNetwork(), from, to, this.clearBetween(from, to));
      });
      if (trips.some((trip) => !trip.length)) continue;
      const meeting: Meeting = { a, b, venue, time: 12, greeting: 0, speaker: 0 };
      this.meetings.add(meeting);
      for (const [i, r] of [a, b].entries()) {
        r.meeting = meeting;
        r.destination = 'meetup';
        r.phase = 'Heading to meet';
        r.trip = trips[i];
        r.leg = 0;
        r.point = 0;
        r.timer = i * .55;
        r.speed = 0;
        r.bot.feeling = 'calm';
        r.position.copy(trips[i][0].points[0]);
        r.heading = Math.atan2(r.work.site.approach.x - r.work.site.door.x, r.work.site.approach.z - r.work.site.door.z);
        this.parkFor(r);
        this.drawTrail(r);
      }
      return true;
    }
    return false;
  }

  private endMeeting(meeting: Meeting, excluding?: Resident) {
    this.meetings.delete(meeting);
    for (const r of [meeting.a, meeting.b]) {
      r.meeting = null;
      r.bot.talking = r.bot.listening = false;
      if (r !== excluding && this.residents.has(r.work.id)) this.plan(r, r.work.state === 'idle' ? 'home' : 'work');
    }
  }

  private updateMeetings(dt: number, visible: boolean) {
    for (const meeting of this.meetings) {
      if (meeting.a.phase !== 'Meeting' || meeting.b.phase !== 'Meeting') continue;
      meeting.time -= dt;
      meeting.greeting -= dt;
      // They take turns: one talks with their hands, the other listens and nods.
      if (meeting.greeting <= 0 && meeting.venue.kind !== 'office' && visible) {
        meeting.greeting = 3.2;
        meeting.speaker = 1 - meeting.speaker;
        (meeting.speaker ? meeting.a : meeting.b).bot.nod();
      }
      for (const [i, r] of [meeting.a, meeting.b].entries()) {
        r.bot.talking = meeting.speaker === i;
        r.bot.listening = !r.bot.talking;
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
    this.unseat(r);
    this.dropTrail(r);
    r.hop = null;
    r.speed = 0;
    r.bot.reading = false;
    if (r.destination === 'meetup' && r.meeting) {
      r.phase = 'Meeting';
      return;
    }
    r.phase = r.destination !== 'work' ? 'Sleeping' : r.work.state === 'waiting' ? 'Waiting for input' : 'At work';
    r.position.copy(r.destination === 'work' ? r.work.site.door : r.home.door);
    if (r.phase === 'Sleeping') r.rest = 80 + (hashStr(r.work.id) + r.walks * 19) % 92;
    r.bot.root.visible = false;
    r.bot.feeling = 'calm';
    r.carOut = false;
    this.endRide(r);
    if (r.cab) this.dropCab(r);
    if (r.car) r.car.group.visible = false;
  }

  private remove(id: string, r: Resident) {
    this.labels.remove(`resident:${id}`);
    this.interactions.remove(`resident:${id}`);
    r.bot.dispose();
    this.dropTrail(r);
    this.endRide(r);
    if (r.cab) this.dropCab(r);
    if (r.car) { r.car.group.removeFromParent(); r.car.dispose(); }
    if (r.meeting) this.endMeeting(r.meeting, r);
    const halo = this.halos.get(id);
    if (halo) { halo.group.removeFromParent(); halo.ring.dispose(); halo.fill.dispose(); halo.edge.dispose(); this.halos.delete(id); }
    this.residents.delete(id);
  }

  sleepingAt(home: number) {
    return this.snapshot.filter((r) => r.home.id === home && r.phase === 'Sleeping');
  }

  private move(r: Resident, dt: number) {
    const leg = r.trip[r.leg];
    if (!leg) { this.finish(r); return; }
    const driving = leg.mode === 'drive';
    r.phase = r.destination === 'meetup' ? 'Heading to meet' : r.destination === 'stroll' ? 'Walking around'
      : driving ? (r.taxi ? (r.destination === 'home' ? 'Taking a taxi home' : 'Taking a taxi to work') : r.destination === 'home' ? 'Driving home' : 'Driving to work')
      : (r.destination === 'home' ? 'Walking home' : 'Walking to work');
    // Align once when a leg starts, such as when an agent boards a car or steps out onto the curb.
    if (r.point === 0) {
      if (driving && !r.riding && r.cab?.coming) {
        // The cab is still coming up the road: they wait at the curb, watch it come and wave it down.
        const cab = r.cab;
        r.phase = 'Waiting for a taxi';
        r.speed = 0;
        r.look.copy(cab.position).y += 1.1;
        r.notice = Math.max(r.notice, .3);
        r.heading += turnTo(r.heading, Math.atan2(cab.position.x - r.position.x, cab.position.z - r.position.z)) * Math.min(1, dt * 6);
        if (!r.hailed && horizontal(cab.position, r.position) < 34) { r.hailed = true; r.bot.wave(1.7); }
        return;
      }
      if (driving && !r.riding) { this.hopIn(r); return; }
      r.position.copy(leg.points[0]);
      r.point = 1;
      // In the seat: the car pulls out as soon as its lane is clear.
      if (driving && r.ride) r.ride.go = true;
    }
    if (driving && r.ride) {
      if (r.riding && r.ride.state !== 'lost') { this.rideAlong(r, leg, dt); return; }
      // Its road is gone from under it (that part of the city is no longer loaded): the rest of the way it follows its line.
      if (r.riding) this.endRide(r);
    }
    const target = leg.points[r.point];
    if (!target) {
      const next = r.trip[r.leg + 1];
      if (driving && r.riding && next) this.hopOut(r, next.points[0]);
      r.leg++;
      r.point = 0;
      return;
    }
    const dx = target.x - r.position.x, dz = target.z - r.position.z;
    const dist = Math.hypot(dx, dz);
    // Ease away from a stop, ease into the end of the leg, and (driving) slow for the corner ahead.
    let ahead = dist;
    for (let i = r.point; i < leg.points.length - 1; i++) ahead += horizontal(leg.points[i], leg.points[i + 1]);
    const top = driving ? DRIVE : r.destination === 'stroll' ? AMBLE : r.destination === 'work' ? TROT : WALK;
    let want = Math.min(top, Math.sqrt((driving ? 6.4 : 9) * ahead + (driving ? .5 : .3)));
    const after = leg.points[r.point + 1];
    if (driving && after) {
      const turn = Math.abs(turnTo(Math.atan2(dx, dz), Math.atan2(after.x - target.x, after.z - target.z)));
      const corner = THREE.MathUtils.lerp(DRIVE, 3, THREE.MathUtils.smoothstep(turn, .25, 1.2));
      want = Math.min(want, Math.sqrt(corner * corner + 6.4 * dist));
    }
    const before = r.speed;
    r.speed = want > r.speed ? Math.min(want, r.speed + dt * (driving ? 2.7 : 4.5)) : Math.max(want, r.speed - dt * (driving ? 5.5 : 8));
    const length = Math.min(dist, dt * r.speed);
    let angle = 0;
    if (dist > .01) {
      angle = turnTo(r.heading, Math.atan2(dx, dz));
      r.heading += angle * Math.min(1, dt * (driving ? 4.2 : 8));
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
      return;
    }
    // The car: wheels roll and steer, the body leans out of a corner, lifts its nose pulling away and dips it braking.
    r.steer = THREE.MathUtils.damp(r.steer, THREE.MathUtils.clamp(angle * 1.9, -1, 1), 7, dt);
    r.roll = THREE.MathUtils.damp(r.roll, r.steer * r.speed * .011, 5, dt);
    r.pitch = THREE.MathUtils.damp(r.pitch, THREE.MathUtils.clamp(-(r.speed - before) / Math.max(dt, .001) * .011, -.05, .07), 5, dt);
    r.carPosition.copy(r.position);
    r.carHeading = r.heading;
    if (r.car) {
      for (const wheel of r.car.wheels) wheel.obj.rotateX(length / wheel.r);
      r.car.parts.steerL.rotation.y = r.car.parts.steerR.rotation.y = r.steer * .5;
      r.car.parts.wheel.rotation.z = -r.steer * 1.5;
    }
  }

  /** How far along a drive's line each of its points is. */
  private readonly lineRuns = new WeakMap<Leg, number[]>();

  /**
   * A step of a drive in the traffic. The car is on the road like every other: it keeps to its lane on the proper side,
   * follows the car ahead, stops at red lights and waits its turn at junctions. They go where it goes.
   */
  private rideAlong(r: Resident, leg: Leg, dt: number) {
    const ride = r.ride!;
    // Nobody is stepping the road (time away from a hidden tab is being caught up): it simply covers the ground.
    if (ride.tick === r.rideTick) this.earth.traffic.coast(ride, dt);
    r.rideTick = ride.tick;
    const before = r.speed;
    r.speed = ride.speed;
    r.position.copy(ride.pos);
    r.heading = ride.heading;
    // The car: wheels roll and steer, the body leans out of a corner, lifts its nose pulling away and dips it braking.
    r.steer = THREE.MathUtils.damp(r.steer, THREE.MathUtils.clamp(ride.steer * 2, -1, 1), 12, dt);
    r.car?.show(ride);
    r.roll = THREE.MathUtils.damp(r.roll, r.steer * r.speed * .011, 5, dt);
    r.pitch = THREE.MathUtils.damp(r.pitch, THREE.MathUtils.clamp(-(r.speed - before) / Math.max(dt, .001) * .011, -.05, .07), 5, dt);
    r.carPosition.copy(r.position);
    r.carHeading = r.heading;
    if (r.car) {
      for (const wheel of r.car.wheels) wheel.obj.rotateX(r.speed * dt / wheel.r);
      r.car.parts.steerL.rotation.y = r.car.parts.steerR.rotation.y = r.steer * .5;
      r.car.parts.wheel.rotation.z = -r.steer * 1.5;
    }
    // The line on the ground ahead of them: what is behind them is gone from it.
    let runs = this.lineRuns.get(leg);
    if (!runs) {
      runs = [0];
      for (let i = 1; i < leg.points.length; i++) runs.push(runs[i - 1] + horizontal(leg.points[i - 1], leg.points[i]));
      this.lineRuns.set(leg, runs);
    }
    while (r.point < leg.points.length - 1 && runs[r.point] < ride.run) r.point++;
    if (ride.state !== 'parked') return;
    // At the curb where the drive ends: out onto the sidewalk. The car stays where it stopped.
    const next = r.trip[r.leg + 1];
    if (next) this.hopOut(r, next.points[0]);
    r.leg++;
    r.point = 0;
  }

  /**
   * Seen from above, everyone out in the city stands on a ring of their own color (a white edge around it, so it
   * shows on lawn and on paving alike): the eye finds them at once, and can tell them apart. It lies on the ground
   * they walk on, tilted with the street on a hill.
   */
  private readonly halos = new Map<string, { group: THREE.Group; ring: THREE.MeshBasicMaterial; fill: THREE.MeshBasicMaterial; edge: THREE.MeshBasicMaterial; t: number }>();
  private readonly haloGeo = {
    ring: new THREE.RingGeometry(.62, .84, 48).rotateX(-Math.PI / 2),
    edge: new THREE.RingGeometry(.84, .93, 48).rotateX(-Math.PI / 2),
    fill: new THREE.CircleGeometry(.62, 48).rotateX(-Math.PI / 2),
  };
  private readonly haloUp = new THREE.Vector3();
  private placeHalo(id: string, r: Resident, show: number, size: number, dt: number) {
    let h = this.halos.get(id);
    if (show < .02) { if (h) h.group.visible = false; return; }
    if (!h) {
      const mat = (color: number) => new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
      h = { group: new THREE.Group(), ring: mat(r.accent), fill: mat(r.accent), edge: mat(0xffffff), t: 0 };
      h.group.add(new THREE.Mesh(this.haloGeo.fill, h.fill), new THREE.Mesh(this.haloGeo.ring, h.ring), new THREE.Mesh(this.haloGeo.edge, h.edge));
      h.group.renderOrder = 3;
      this.group.add(h.group);
      this.halos.set(id, h);
    }
    h.t += dt;
    h.ring.color.setHex(r.accent); h.fill.color.setHex(r.accent);
    h.ring.opacity = .95 * show; h.edge.opacity = .9 * show; h.fill.opacity = .22 * show;
    const { x, z } = r.position, y = this.world.groundY(x, z);
    // The ground's own tilt, measured across the ring.
    const e = Math.max(1, size * .6);
    this.haloUp.set(this.world.groundY(x - e, z) - this.world.groundY(x + e, z), 2 * e, this.world.groundY(x, z - e) - this.world.groundY(x, z + e)).normalize();
    h.group.quaternion.setFromUnitVectors(UP, this.haloUp);
    h.group.position.set(x, Math.max(y, r.position.y - .2) + .3, z);
    h.group.scale.setScalar(size * (this.motion.matches ? 1 : 1 + .05 * Math.sin(h.t * 2.6)));
    h.group.visible = true;
  }

  /** Seen from above: whoever is pointed at or followed has a tag, and so has everybody else while the view is near enough (`voices`). From further up what is going on is on the cards of the buildings. */
  named: ReadonlySet<string> = new Set();
  voices = false;

  /**
   * `reach`: how far from `center` agents are drawn and named (the whole city, when the map is zoomed out).
   * `big`: how much larger than life they are drawn, so they can be followed from high above.
   * `trails`: how strongly the way ahead of each one is drawn on the ground (0: not at all, on the street). `through`: and that also where
   * a building is in front of it. From far up it goes on between the towers like that, and from near by it would lie on their walls.
   */
  update(dt: number, center: THREE.Vector3, visible: boolean, overhead: boolean, reach = 350, big = 1, trails = 0, through = trails) {
    this.group.visible = visible;
    for (const material of this.trailMats.values()) material.opacity = trails * .8;
    for (const material of this.behindMats.values()) { material.opacity = through * .24; material.visible = through > .02; }
    if (trails > .02) this.dashes.offset.x -= dt * FLOW / DASH;
    this.visitors.length = 0;
    this.apartmentCount.clear();
    if (this.earth.atHome) this.updateMeetings(dt, visible);
    let strolls = 0;
    for (const resident of this.residents.values()) if (resident.phase === 'Walking around') strolls++;
    const out: Resident[] = [];
    for (const [id, r] of this.residents) {
      const key = `resident:${id}`;
      const near = visible && horizontal(r.position, center) < reach;
      if (near && r.phase === 'Sleeping' && this.earth.atHome && !this.motion.matches) {
        r.rest = Math.max(0, r.rest - dt);
        if (r.rest === 0 && strolls < 3 && this.startWalk(id)) strolls++;
      }
      r.hello = Math.max(0, r.hello - dt);
      r.notice = Math.max(0, r.notice - dt);
      const isStill = phases.has(r.phase) && r.phase !== 'Getting a prompt';
      if (!isStill && this.earth.atHome) {
        if (this.motion.matches) this.finish(r);
        else if (r.hop) { if (r.cab?.coming) this.cabCome(r, dt); this.hopStep(r, dt); }
        else {
          if (r.cab?.coming) this.cabCome(r, dt);
          r.timer -= dt;
          if (r.timer <= 0) { r.bot.reading = false; this.move(r, dt); }
          else r.speed = 0;
        }
      }
      if (r.phase === 'Sleeping') this.apartmentCount.set(r.home.id, (this.apartmentCount.get(r.home.id) ?? 0) + 1);
      const isMoving = r.phase !== 'Sleeping' && r.phase !== 'At work' && r.phase !== 'Waiting for input';
      if (r.trail) {
        r.trail.visible = near && trails > .02 && r.phase !== 'Meeting';
        // What is behind them is gone from the line.
        if (r.trail.visible) {
          r.trail.geometry.setDrawRange(((r.trailLegs[r.leg] ?? 0) + Math.max(0, r.point - 1)) * 6, Infinity);
          this.widenTrail(r, .5 * Math.min(big, 4));
        }
      }
      // A car left standing is life-size again whatever its owner does next (larger, it would stand in the way of passing cars).
      if (r.car && r.carOut && !r.riding && r.carSize !== 1) {
        r.carSize = r.carSize - 1 < 0.01 ? 1 : THREE.MathUtils.damp(r.carSize, 1, 6, dt);
        if (r.ride) r.ride.length = POD_LENGTH * r.carSize;
        this.placeCar(r, r.carSize);
      }
      if (near && isMoving && !(r.phase === 'Meeting' && r.meeting?.venue.kind === 'office')) {
        const inCar = r.riding && !r.hop;
        const bot = r.bot, root = bot.root;
        const other = r.phase === 'Meeting' && r.meeting ? (r.meeting.a === r ? r.meeting.b : r.meeting.a) : null;
        if (other) r.heading += turnTo(r.heading, Math.atan2(other.position.x - r.position.x, other.position.z - r.position.z)) * Math.min(1, dt * 6);
        if (r.car) {
          r.car.group.visible = r.carOut;
          // Larger than life only with someone in it and out in its lane (at the curb it would stand in the way of passing cars),
          // and never wider than its lane; the traffic keeps clear of it at the size it is drawn.
          r.carSize = THREE.MathUtils.damp(r.carSize, r.riding && (!r.ride || r.ride.state === 'road') ? Math.min(big, CAR_BIG) : 1, 6, dt);
          if (r.ride) r.ride.length = POD_LENGTH * r.carSize;
          if (r.carOut) this.placeCar(r, r.carSize);
          if (r.cab) { if (inCar) r.cab.driver.steer = r.steer; r.cab.driver.update(dt); }
        }
        root.visible = true;
        if (!r.riding && !r.hop) {
          root.position.copy(r.position);
          root.rotation.y = r.heading;
        }
        if (!inCar) root.scale.setScalar(big);
        this.placeHalo(id, r, overhead ? trails : 0, inCar ? Math.min(big, CAR_RING) * 2.4 : big, dt);
        bot.seated = r.hop ? bot.seated : inCar;
        bot.speed = r.speed;
        bot.steer = r.steer;
        bot.hurry = r.destination === 'work';
        bot.carry = r.destination === 'work' || r.destination === 'home';
        bot.signal = r.phase === 'Getting a prompt' ? 'prompt' : SIGNAL[r.work.state];
        if (r.notice > 0) bot.gaze = r.look;
        else if (other) bot.gaze = r.look.copy(other.position).setY(other.position.y + 1.25 * big);
        else bot.gaze = null;
        // From above, an agent behind a tower still shows through it.
        bot.through = overhead ? trails : 0;
        bot.update(dt);
        if (!inCar) { this.visitors.push(r.position); out.push(r); }
        this.labelPosition.copy(r.position).y += (inCar ? 2.1 : 2) * (inCar ? r.carSize : big);
        const tint = `#${r.accent.toString(16).padStart(6, '0')}`, meant = overhead && this.named.has(id);
        const mood = !prefs.taskBubbles ? null : r.work.says !== undefined ? r.work.says : r.work.state === 'waiting' ? 'ask' : r.work.state === 'idle' ? null : 'work';
        const movement = r.phase === 'Meeting' && r.meeting ? r.meeting.venue.handoff ? 'Delegation meetup' : r.meeting.venue.name : r.phase;
        if (overhead && !meant && !this.voices) this.labels.remove(key);
        else {
          // Out on the street too they say what they are working on, or where they are going while that is not known. At the desk the card of the building has it (main.ts).
          // (Seen from above, who needs you is on that card as well: here they only wear the word.)
          const said = mood && !(overhead && mood === 'ask') ? speech({ app: r.work.app ?? appName(r.work.provider), doing: r.work.doing, about: r.work.about, at: movement === 'Getting a prompt' ? 'Getting ready' : movement, mood, kind: botFamily(r.accent) }, r.work.place ?? r.work.site.repo.name) : '';
          this.labels.set(key, this.labelPosition, said || `<i class="bot-chip" data-kind="${botFamily(r.accent)}"></i><b>${esc(mood && r.work.place || r.work.name)}</b><small>${esc(mood === 'ask' ? STANDING.ask : movement)}</small>`,
            { cls: said && mood ? bubbleClass(mood) : 'resident-label pin', tint, maxDist: overhead ? 1e6 : 36, rank: meant ? 9 : overhead ? 2 : 0, always: meant });
        }
        if (!overhead && !inCar) this.interactions.add({
          id: key, position: r.position, radius: 3.8, label: 'See this work', sub: `${r.work.name} · ${r.phase}`, action: () => this.inspect(id),
        });
        else this.interactions.remove(key);
      } else {
        this.labels.remove(key);
        this.interactions.remove(key);
        r.bot.root.visible = false;
        this.placeHalo(id, r, 0, 1, dt);
        if (r.car) r.car.group.visible = false;
      }
    }
    this.updateCabs(dt);
    // Out on the street they notice you when you walk up, and each other when they pass.
    for (const [i, a] of out.entries()) {
      if (a.hello > 0 || a.meeting || a.phase === 'Getting a prompt') continue;
      if (!overhead && horizontal(a.position, center) < 5) {
        a.look.copy(center).y += 1.5;
        a.notice = 2.4; a.hello = 25;
        a.bot.wave(1.5);
        continue;
      }
      for (const b of out.slice(i + 1)) {
        if (b.hello > 0 || b.meeting || b.phase === 'Getting a prompt' || horizontal(a.position, b.position) > 3.6) continue;
        a.look.copy(b.position).y += 1.25 * big; b.look.copy(a.position).y += 1.25 * big;
        a.notice = b.notice = 1.9;
        a.hello = b.hello = 30;
        a.bot.wave(1.3);
        b.bot.nod();
        break;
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
        // (Named once the view is over their street: from further up the names are those of the projects.)
        if (count && this.voices) this.labels.set(key, home.roof.clone().add(new THREE.Vector3(0, 5, 0)), `Apartments<small>${count} asleep</small>`, { cls: 'near', maxDist: 320 });
        else this.labels.remove(key);
        this.interactions.remove(key);
      } else {
        if (count) this.labels.set(key, home.door.clone().add(new THREE.Vector3(0, 3.4, 0)), `Agent Apartments<small>${count} asleep</small>`, { maxDist: 36 });
        this.interactions.add({ id: key, position: home.approach, radius: 3.2, label: 'Enter agent apartments',
          sub: count ? `${count} asleep` : 'Apartments', action: () => this.enterHome(home) });
      }
    }
  }
}
