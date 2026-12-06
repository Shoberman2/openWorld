// The city from above: the whole place as a living map. You drag it around, zoom from one doorway out to
// every project you have, click any spot to drop in at street level, and watch who is on the way to work.
import * as THREE from 'three';
import type { Input } from '../input.ts';
import type { PlayerWorld } from '../player.ts';
import type { Site } from '../place.ts';
import type { MeetupKind, ResidentInfo } from './residents.ts';
import type { CityTimeline } from './timeline.ts';
import './overlook.css';

/** A place picked on the map: a point on the ground or a roof, and the project building there, if any. */
export interface MapSpot { point: THREE.Vector3; site: Site | null }
/** What the card over a picked place says, and whether it offers the project's chat. */
export interface MapCard { title: string; sub: string; chat: boolean }

interface ViewActions {
  toggle(): void;
  perspective(): void;
  meet(resident: ResidentInfo): void;
  walk(resident: ResidentInfo): void;
  details(resident: ResidentInfo): void;
  /** The inbox of work that needs you. Left out where there is none (the web demo). */
  inbox?(): void;
  meetup(resident: ResidentInfo, kind: MeetupKind): void;
  /** Project buildings that can be picked on the map. */
  sites(): Iterable<Site>;
  /** Words for the card over a picked place. */
  describe(spot: MapSpot): MapCard;
  /** Land there and look around at street level. */
  dropIn(spot: MapSpot): void;
  /** Open the chat of the project in that building. */
  chat(site: Site): void;
}

/** How close and how far the map camera goes, in meters from the spot it looks at. */
const NEAR = 33, FAR = 1900;
/** The resting camera: looking north-west, tilted so every building shows two walls and its roof. */
const TURN = -0.55, TILT = 0.9;
const HINT_KEY = 'ow.map.hint', ROSTER_KEY = 'ow.map.roster';

export class CityOverlook {
  active = false;
  selected: string | null = null;
  /** Where the camera looks. The city streams in around this point. */
  readonly center = new THREE.Vector3();
  /** Where the view is heading (the center glides there). */
  private goal = new THREE.Vector3();
  private origin = new THREE.Vector3();
  private azimuth = TURN;
  private incline = TILT;
  private zoom = 158;
  distance = 158;
  /** The zoom that shows every project around the place the map opened on. */
  private fit = 420;
  /** How far the map can be dragged from where it opened. */
  private limit = 900;
  /** How fast the camera settles (slower while it rises out of the street or dives back in). */
  private rate = 7;
  private diving: { resolve: () => void; left: number } | null = null;
  private updateTimer = 0;
  private lastRoster = '';
  private auto = false;
  private cameraTimer = 0;
  private lastEvent = 0;
  private autoIndex = 0;
  private rewindAt: number | null = null;
  playing = false;
  private readonly inbox: HTMLButtonElement;
  private readonly whole: HTMLButtonElement;
  private readonly director: HTMLButtonElement;
  private readonly history: HTMLElement;
  private readonly range: HTMLInputElement;
  private readonly playback: HTMLButtonElement;
  private readonly recentEvents: HTMLElement;
  private eventsSignature = '';
  private readonly section: HTMLElement;
  private readonly fold: HTMLButtonElement;
  private readonly launch: HTMLButtonElement;
  private readonly eye: HTMLButtonElement;
  private readonly list: HTMLElement;
  private readonly selectedCard: HTMLElement;
  private readonly mode: HTMLElement;
  private readonly card: HTMLElement;
  private readonly hint: HTMLElement;
  private spot: MapSpot | null = null;
  private roster: ResidentInfo[] = [];
  private sampledAt: number | null = null;
  private readonly target = new THREE.Vector3();
  private readonly eyePosition = new THREE.Vector3();
  private readonly cameraLook = new THREE.Vector3();
  private readonly ray = new THREE.Raycaster();
  private readonly v = new THREE.Vector3();
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private press: { x: number; y: number; at: number; moved: boolean; orbit: boolean } | null = null;
  private pinch = 0;

  constructor(private camera: THREE.PerspectiveCamera, private canvas: HTMLCanvasElement, private input: Input,
    private world: PlayerWorld, private timeline: CityTimeline, actions: ViewActions, private hasResidents = true) {
    const host = document.getElementById('hud')!;
    const controls = document.createElement('div');
    controls.className = 'city-view-switch';
    const button = (text: string, act: () => void) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'city-view-button';
      b.textContent = text;
      b.addEventListener('click', act);
      return b;
    };
    this.launch = button('City view', actions.toggle);
    this.launch.setAttribute('aria-pressed', 'false');
    this.eye = button('First person', actions.perspective);
    this.eye.hidden = true;
    this.whole = button('Whole city', () => this.home());
    this.whole.hidden = true;
    this.inbox = button('Inbox', () => actions.inbox?.());
    this.inbox.hidden = !actions.inbox;
    controls.append(this.eye, this.whole, this.launch, this.inbox);
    host.append(controls);

    this.section = document.createElement('aside');
    this.section.className = 'city-view-roster';
    this.section.setAttribute('aria-label', 'City residents');
    this.section.hidden = true;
    this.section.innerHTML = `
      <header><div><h2>City Residents</h2><p class="city-view-mode"></p></div><button type="button" class="city-view-fold" aria-expanded="false">Show</button></header>
      <div class="city-view-body" hidden>
      <div class="city-view-tools" aria-label="Camera controls">
        <button type="button" aria-label="Zoom in" data-camera="in">+</button>
        <button type="button" aria-label="Zoom out" data-camera="out">−</button>
        <button type="button" aria-label="Rotate left" data-camera="left">Left</button>
        <button type="button" aria-label="Rotate right" data-camera="right">Right</button>
        <button type="button" data-camera="reset">Reset</button>
      </div>
      <div class="city-view-tools city-director" aria-label="Watch the city">
        <button type="button" data-director aria-pressed="false">Auto camera</button>
        <button type="button" data-history-toggle aria-expanded="false">Timeline</button>
      </div>
      <section class="city-view-history" hidden aria-label="Rewind the city">
        <label>Rewind <input type="range" min="0" max="1000" value="1000" aria-label="Rewind city timeline"></label>
        <div class="city-view-tools">
          <button type="button" data-play>Play</button>
          <button type="button" data-live>Back to live</button>
        </div>
        <div class="city-view-events"></div>
      </section>
      <div class="city-view-feature" hidden></div>
      <div class="city-view-list"></div>
      </div>`;
    host.append(this.section);
    this.selectedCard = this.section.querySelector('.city-view-feature')!;
    this.list = this.section.querySelector('.city-view-list')!;
    this.mode = this.section.querySelector('.city-view-mode')!;
    this.director = this.section.querySelector('[data-director]')!;
    this.history = this.section.querySelector('.city-view-history')!;
    this.range = this.history.querySelector('input')!;
    this.playback = this.history.querySelector('[data-play]')!;
    this.recentEvents = this.history.querySelector('.city-view-events')!;
    this.fold = this.section.querySelector('.city-view-fold')!;
    this.fold.addEventListener('click', () => this.setFolded(this.fold.getAttribute('aria-expanded') === 'true'));
    this.setFolded(localStorage.getItem(ROSTER_KEY) !== 'open', false);
    this.director.addEventListener('click', () => {
      this.setAuto(!this.auto);
      if (this.auto) this.live();
    });
    const historyToggle = this.section.querySelector<HTMLButtonElement>('[data-history-toggle]')!;
    historyToggle.addEventListener('click', () => {
      this.history.hidden = !this.history.hidden;
      historyToggle.setAttribute('aria-expanded', String(!this.history.hidden));
    });
    this.range.addEventListener('input', () => {
      if (this.timeline.end <= this.timeline.start) return;
      this.setAuto(false);
      this.playing = false;
      this.rewindAt = this.timeline.start + (this.timeline.end - this.timeline.start) * Number(this.range.value) / 1000;
    });
    this.playback.addEventListener('click', () => {
      if (this.rewindAt === null) this.rewindAt = Math.max(this.timeline.start, this.timeline.end - 20_000);
      this.setAuto(false);
      this.playing = !this.playing;
    });
    this.history.querySelector('[data-live]')!.addEventListener('click', () => this.live());
    for (const b of this.section.querySelectorAll<HTMLButtonElement>('[data-camera]')) {
      b.addEventListener('click', () => {
        if (b.dataset.camera === 'reset') { this.home(); this.render(actions); }
        else if (b.dataset.camera === 'left') this.azimuth -= Math.PI / 5;
        else if (b.dataset.camera === 'right') this.azimuth += Math.PI / 5;
        else this.zoomBy(b.dataset.camera === 'in' ? .73 : 1.37);
      });
    }
    this.section.addEventListener('click', (event) => {
      const b = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-resident], button[data-action]');
      if (!b) return;
      if (b.dataset.resident) {
        this.setAuto(false);
        this.selected = this.selected === b.dataset.resident ? null : b.dataset.resident;
        if (this.selected) this.zoom = 76;
        this.render(actions);
        this.list.querySelector<HTMLButtonElement>(`[data-resident="${CSS.escape(b.dataset.resident)}"]`)?.focus();
        return;
      }
      if (this.rewindAt !== null) return;
      const resident = this.roster.find((r) => r.id === this.selected);
      if (resident && b.dataset.action === 'meet') actions.meet(resident);
      if (resident && b.dataset.action === 'details') actions.details(resident);
      if (resident && b.dataset.action === 'walk') actions.walk(resident);
      if (resident && b.dataset.action === 'meetup') {
        const kind = this.selectedCard.querySelector<HTMLSelectElement>('select')?.value;
        if (kind === 'cafe' || kind === 'park' || kind === 'office') actions.meetup(resident, kind);
      }
    });

    // The card over a picked place, and a line of help the first few times.
    this.card = document.createElement('div');
    this.card.className = 'city-map-card';
    this.card.hidden = true;
    this.card.addEventListener('click', (event) => {
      const b = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-map]');
      const spot = this.spot;
      if (!b || !spot || this.diving) return;
      if (b.dataset.map === 'drop') actions.dropIn(spot);
      else if (b.dataset.map === 'chat' && spot.site) actions.chat(spot.site);
    });
    this.hint = document.createElement('p');
    this.hint.className = 'city-map-hint';
    this.hint.hidden = true;
    this.hint.textContent = matchMedia('(pointer: coarse)').matches ? 'Drag to move · Pinch to zoom · Tap a place to drop in' : 'Drag to move · Scroll to zoom · Click a place to drop in';
    host.append(this.card, this.hint);

    // The map reads the pointer itself: one finger or the left button drags the ground, two fingers or
    // the wheel zoom, the right button (or Shift) turns the view. A click that didn't drag picks a place.
    canvas.addEventListener('wheel', (event) => {
      if (!this.active) return;
      event.preventDefault();
      // A trackpad pinch arrives as a wheel with Ctrl held, in much smaller steps.
      const step = event.ctrlKey ? event.deltaY * .012 : event.deltaY * .002;
      this.zoomBy(Math.exp(THREE.MathUtils.clamp(step, -.5, .5)), event.clientX, event.clientY);
    }, { passive: false });
    canvas.addEventListener('contextmenu', (event) => { if (this.active) event.preventDefault(); });
    canvas.addEventListener('pointerdown', (event) => {
      if (!this.active || this.diving) return;
      this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      // Keep the drag when the pointer leaves the window (a pointer that is already gone can't be held).
      try { canvas.setPointerCapture(event.pointerId); } catch { /* released before we got here */ }
      this.pinch = 0;
      this.press = this.pointers.size === 1
        ? { x: event.clientX, y: event.clientY, at: performance.now(), moved: false, orbit: event.button === 2 || event.shiftKey }
        : null;
    });
    canvas.addEventListener('pointermove', (event) => {
      const last = this.pointers.get(event.pointerId);
      if (!this.active || !last) return;
      const dx = event.clientX - last.x, dy = event.clientY - last.y;
      last.x = event.clientX; last.y = event.clientY;
      if (this.pointers.size >= 2) {
        const [a, b] = [...this.pointers.values()];
        const spread = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.pinch > 0 && spread > 0) this.zoomBy(this.pinch / spread, (a.x + b.x) / 2, (a.y + b.y) / 2);
        this.pinch = spread;
        this.drag(dx / 2, dy / 2);
        return;
      }
      const press = this.press;
      if (!press) return;
      if (!press.moved && Math.hypot(event.clientX - press.x, event.clientY - press.y) < 5) return;
      press.moved = true;
      if (press.orbit) {
        this.azimuth -= dx * .006;
        this.incline = THREE.MathUtils.clamp(this.incline + dy * .004, .5, 1.45);
      } else this.drag(dx, dy);
    });
    const release = (event: PointerEvent) => {
      if (!this.pointers.delete(event.pointerId)) return;
      this.pinch = 0;
      const press = this.press;
      this.press = null;
      if (!this.active || !press || press.moved || press.orbit || event.type !== 'pointerup') return;
      if (performance.now() - press.at < 450) this.pick(event.clientX, event.clientY);
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('dblclick', (event) => {
      if (!this.active || this.diving) return;
      const spot = this.spotAt(event.clientX, event.clientY);
      if (spot) actions.dropIn(spot);
    });
    window.addEventListener('keydown', (event) => { if (this.active && event.key === 'Escape' && this.spot) this.pickNothing(); });
    this.actions = actions;
  }
  private readonly actions: ViewActions;

  setAttention(count: number) {
    const label = count ? `Inbox (${count})` : 'Inbox';
    if (this.inbox.textContent !== label) this.inbox.textContent = label;
  }

  /** The way the map camera faces, as a walking direction (for landing the way you were looking). */
  get heading() { return this.azimuth + Math.PI; }
  /** How far from the center there is something to see, in meters. */
  get reach() { return this.distance * 1.15; }

  private setFolded(folded: boolean, remember = true) {
    this.fold.setAttribute('aria-expanded', String(!folded));
    this.fold.textContent = folded ? 'Show' : 'Hide';
    this.section.querySelector<HTMLElement>('.city-view-body')!.hidden = folded;
    this.section.classList.toggle('folded', folded);
    if (remember) localStorage.setItem(ROSTER_KEY, folded ? 'folded' : 'open');
  }

  private setAuto(on: boolean) {
    this.auto = on;
    this.cameraTimer = 0;
    this.director.setAttribute('aria-pressed', String(on));
    this.director.textContent = on ? 'Pause camera' : 'Auto camera';
  }

  private live() { this.rewindAt = null; this.playing = false; }
  get restoringPast() { return this.active && this.rewindAt !== null; }
  get replayFrame() { return this.restoringPast ? this.roster : null; }

  private updateHistory() {
    const at = this.rewindAt;
    this.range.disabled = this.timeline.end <= this.timeline.start;
    if (document.activeElement !== this.range) this.range.value = at === null || this.range.disabled ? '1000'
      : String(Math.round(1000 * (at - this.timeline.start) / (this.timeline.end - this.timeline.start)));
    this.playback.textContent = this.playing ? 'Pause' : 'Play';
    this.playback.disabled = this.range.disabled;
    const events = this.timeline.events.slice(-16).reverse();
    const key = events.map((event) => event.id).join(',');
    if (key === this.eventsSignature) return;
    this.eventsSignature = key;
    const rows = events.map((event) => {
      const button = document.createElement('button');
      button.type = 'button';
      const clock = new Date(event.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' });
      button.textContent = `${clock} · ${event.name} · ${event.label}`;
      button.title = event.project;
      button.addEventListener('click', () => {
        this.setAuto(false);
        this.playing = false;
        this.rewindAt = event.at;
        this.selected = event.residentId;
        this.zoom = 76;
      });
      return button;
    });
    this.recentEvents.replaceChildren(...rows);
  }

  setAvailable(enabled: boolean, firstPerson: boolean) {
    this.launch.hidden = !enabled && !this.active;
    this.eye.hidden = this.active || !enabled;
    const label = firstPerson ? 'Third person' : 'First person';
    if (this.eye.textContent !== label) {
      this.eye.textContent = label;
      this.eye.setAttribute('aria-pressed', String(firstPerson));
    }
  }

  /**
   * Open the map on `home` (you, in the middle), far enough out to see everything within `reach` meters.
   * The camera rises out of the street you were standing in.
   */
  open(home: THREE.Vector3, reach = 0) {
    this.active = true;
    this.input.allowPointerLock = false;
    this.input.free();
    this.input.consumeMouse();
    this.origin.copy(home);
    this.center.copy(home);
    this.goal.copy(home);
    this.selected = null;
    this.fit = THREE.MathUtils.clamp(reach * 1.5, 240, FAR);
    this.limit = THREE.MathUtils.clamp(reach * 1.6, 900, 4000);
    this.azimuth = TURN;
    this.incline = TILT;
    this.zoom = this.fit;
    this.distance = Math.min(this.fit, 46);
    this.rate = 2.6;
    this.diving = null;
    this.pointers.clear();
    this.press = null;
    this.pickNothing();
    this.launch.textContent = 'Street view';
    this.launch.setAttribute('aria-pressed', 'true');
    this.launch.focus({ preventScroll: true });
    this.section.hidden = !this.hasResidents;
    this.updateTimer = 0;
    this.lastRoster = '';
    this.canvas.style.touchAction = 'none';
    document.body.classList.add('overlooking-city');
    const seen = Number(localStorage.getItem(HINT_KEY)) || 0;
    if (seen < 4) {
      localStorage.setItem(HINT_KEY, String(seen + 1));
      this.hint.hidden = false;
      setTimeout(() => { this.hint.hidden = true; }, 9000);
    }
  }

  close() {
    if (!this.active) return;
    this.active = false;
    this.input.allowPointerLock = true;
    this.input.consumeMouse();
    this.launch.textContent = 'City view';
    this.launch.setAttribute('aria-pressed', 'false');
    this.section.hidden = true;
    this.whole.hidden = true;
    this.hint.hidden = true;
    this.pickNothing();
    this.pointers.clear();
    this.press = null;
    this.diving?.resolve();
    this.diving = null;
    this.live();
    this.setAuto(false);
    this.canvas.style.touchAction = '';
    document.body.classList.remove('overlooking-city');
  }

  /** Back to the whole city, with you in the middle. */
  private home() {
    this.selected = null;
    this.setAuto(false);
    this.pickNothing();
    this.goal.copy(this.origin);
    this.azimuth = TURN;
    this.incline = TILT;
    this.zoom = this.fit;
    this.rate = 4;
  }

  /** Glide to a spot in the city (a project picked in the chat, say) without leaving the map. */
  focusOn(point: THREE.Vector3, zoom = 150) {
    if (!this.active) return;
    this.selected = null;
    this.setAuto(false);
    this.goal.set(point.x, this.goal.y, point.z);
    this.clampGoal();
    this.zoom = THREE.MathUtils.clamp(zoom, NEAR, FAR);
    this.rate = 4;
  }

  /** Fly down to a spot, as the way into the street. Resolves when the camera is nearly there. */
  dive(point: THREE.Vector3) {
    if (!this.active) return Promise.resolve();
    this.selected = null;
    this.setAuto(false);
    this.pickNothing();
    this.goal.set(point.x, this.goal.y, point.z);
    this.zoom = NEAR;
    this.rate = 3.4;
    return new Promise<void>((resolve) => { this.diving = { resolve, left: 1.5 }; });
  }

  /** Zoom by a factor, keeping the ground under the cursor (when given) where it is on screen. */
  private zoomBy(multiplier: number, clientX?: number, clientY?: number) {
    const next = THREE.MathUtils.clamp(this.zoom * multiplier, NEAR, FAR);
    const factor = next / this.zoom;
    this.zoom = next;
    this.rate = 7;
    if (clientX === undefined || clientY === undefined || this.selected) return;
    const under = this.groundAt(clientX, clientY);
    if (!under) return;
    this.goal.set(under.x + (this.goal.x - under.x) * factor, this.goal.y, under.z + (this.goal.z - under.z) * factor);
    this.clampGoal();
  }

  /** Drag the ground by a number of screen pixels: the city follows the pointer. */
  private drag(dx: number, dy: number) {
    if (this.auto) this.setAuto(false);
    this.selected = null;
    const perPixel = 2 * this.distance * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2) / Math.max(1, window.innerHeight);
    const across = -dx * perPixel, along = dy * perPixel / Math.max(.35, Math.sin(this.incline));
    this.goal.x += across * Math.cos(this.azimuth) - along * Math.sin(this.azimuth);
    this.goal.z += -across * Math.sin(this.azimuth) - along * Math.cos(this.azimuth);
    this.clampGoal();
    // One to one: no glide while the ground is held.
    this.center.x = this.goal.x; this.center.z = this.goal.z;
  }

  private clampGoal() {
    const dx = this.goal.x - this.origin.x, dz = this.goal.z - this.origin.z;
    const ratio = Math.hypot(dx, dz) / this.limit;
    if (ratio > 1) this.goal.set(this.origin.x + dx / ratio, this.goal.y, this.origin.z + dz / ratio);
  }

  private aim(clientX: number, clientY: number) {
    const box = this.canvas.getBoundingClientRect();
    this.v.set(((clientX - box.left) / box.width) * 2 - 1, -((clientY - box.top) / box.height) * 2 + 1, .5);
    this.ray.setFromCamera(new THREE.Vector2(this.v.x, this.v.y), this.camera);
    return this.ray.ray;
  }

  /** The point of the flat ground (at the height the camera looks at) under a screen position. */
  private groundAt(clientX: number, clientY: number) {
    const ray = this.aim(clientX, clientY);
    if (ray.direction.y > -.02) return null;
    const t = (this.center.y - 8 - ray.origin.y) / ray.direction.y;
    return t > 0 ? ray.origin.clone().addScaledVector(ray.direction, t) : null;
  }

  /** What is under a screen position: a project building, else the first roof or street the eye meets. */
  private spotAt(clientX: number, clientY: number): MapSpot | null {
    const box = this.canvas.getBoundingClientRect();
    const px = (p: THREE.Vector3) => {
      this.v.copy(p).project(this.camera);
      return this.v.z < 1 ? { x: box.left + (this.v.x + 1) / 2 * box.width, y: box.top + (1 - this.v.y) / 2 * box.height } : null;
    };
    // Project buildings: the click is on one when it falls on the building's height, seen from here.
    let best: Site | null = null, bestScore = Infinity;
    const base = new THREE.Vector3(), side = new THREE.Vector3();
    for (const site of this.actions.sites()) {
      base.set(site.center.x, site.door.y, site.center.z);
      const a = px(base), b = px(site.top);
      if (!a || !b) continue;
      let radius = 9;
      const ring = site.footprint;
      if (ring) { radius = 0; for (let i = 0; i < ring.length; i += 2) radius = Math.max(radius, Math.hypot(ring[i] - site.center.x, ring[i + 1] - site.center.z)); }
      side.set(site.center.x + Math.cos(this.azimuth) * radius, site.top.y, site.center.z - Math.sin(this.azimuth) * radius);
      const edge = px(side);
      const half = Math.max(12, edge ? Math.hypot(edge.x - b.x, edge.y - b.y) * .8 : 12);
      const sx = b.x - a.x, sy = b.y - a.y, len = sx * sx + sy * sy;
      const k = len ? THREE.MathUtils.clamp(((clientX - a.x) * sx + (clientY - a.y) * sy) / len, 0, 1) : 0;
      const d = Math.hypot(clientX - (a.x + sx * k), clientY - (a.y + sy * k));
      if (d <= half && d / half < bestScore) { best = site; bestScore = d / half; }
    }
    if (best) return { point: best.top.clone(), site: best };
    // Anywhere else: walk the line of sight until it meets a roof or the ground.
    const ray = this.aim(clientX, clientY);
    if (ray.direction.y > -.02) return null;
    const p = new THREE.Vector3();
    for (let t = 4; t < 6000; t += Math.max(1.5, t * .006)) {
      p.copy(ray.origin).addScaledVector(ray.direction, t);
      const ground = this.world.groundY(p.x, p.z);
      if (p.y <= Math.max(ground, this.world.colliders.topBelow(p.x, p.z, p.y + 3))) return { point: p.setY(Math.max(ground, p.y)), site: null };
    }
    return null;
  }

  private pick(clientX: number, clientY: number) {
    // An agent out on the street: follow them, as picking them from the list does.
    const box = this.canvas.getBoundingClientRect();
    if (this.rewindAt === null) for (const r of this.roster) {
      if (r.phase === 'Sleeping' || r.phase === 'At work' || r.phase === 'Waiting for input') continue;
      this.v.copy(r.position).project(this.camera);
      if (this.v.z >= 1) continue;
      const x = box.left + (this.v.x + 1) / 2 * box.width, y = box.top + (1 - this.v.y) / 2 * box.height;
      if (Math.hypot(clientX - x, clientY - y - 8) < 22) {
        this.pickNothing();
        this.setAuto(false);
        this.selected = r.id;
        this.zoom = Math.min(this.zoom, 76);
        this.lastRoster = '';
        return;
      }
    }
    const spot = this.spotAt(clientX, clientY);
    if (!spot) { this.pickNothing(); return; }
    this.spot = spot;
    const words = this.actions.describe(spot);
    this.card.replaceChildren();
    const title = document.createElement('strong');
    title.textContent = words.title;
    const sub = document.createElement('span');
    sub.textContent = words.sub;
    const row = document.createElement('div');
    row.className = 'city-map-card-actions';
    for (const [act, text] of [['drop', 'Drop in'], ...(spot.site && words.chat ? [['chat', 'Open chat']] : [])]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.map = act;
      b.textContent = text;
      row.append(b);
    }
    this.card.append(title, sub, row);
    this.card.hidden = false;
    this.placeCard();
  }

  private pickNothing() {
    this.spot = null;
    this.card.hidden = true;
  }

  /** Keep the card over its place as the map moves. */
  private placeCard() {
    if (!this.spot || this.card.hidden) return;
    this.v.copy(this.spot.point).project(this.camera);
    const off = this.v.z >= 1 || Math.abs(this.v.x) > 1.05 || Math.abs(this.v.y) > 1.05;
    this.card.style.visibility = off ? 'hidden' : '';
    if (off) return;
    const w = window.innerWidth, h = window.innerHeight;
    const half = this.card.offsetWidth / 2, tall = this.card.offsetHeight;
    const x = THREE.MathUtils.clamp((this.v.x + 1) / 2 * w, half + 12, w - half - 12);
    const y = (1 - this.v.y) / 2 * h;
    // Above the place when there is room, else below it.
    const above = y - tall - 18 > 70;
    this.card.style.left = `${x}px`;
    this.card.style.top = `${above ? y - tall - 18 : Math.min(h - tall - 12, y + 18)}px`;
  }

  update(dt: number, liveRoster: () => ResidentInfo[]) {
    if (!this.active) return;
    if (this.rewindAt !== null) {
      this.rewindAt = Math.max(this.timeline.start, this.rewindAt + (this.playing ? dt * 1000 : 0));
      if (this.playing && this.rewindAt >= this.timeline.end - 100) this.live();
    }
    if (this.rewindAt === null) this.roster = liveRoster();
    else if (this.rewindAt !== this.sampledAt) this.roster = this.timeline.sample(this.rewindAt);
    this.sampledAt = this.rewindAt;
    if (this.auto && (this.cameraTimer -= dt) <= 0) {
      const roster = this.roster;
      const events = this.timeline.events;
      const latest = [...events].reverse().find((event) => event.id > this.lastEvent && Date.now() - event.at < 35_000
        && roster.some((resident) => resident.id === event.residentId));
      this.lastEvent = events.at(-1)?.id ?? this.lastEvent;
      const moving = roster.filter((resident) => !['Sleeping', 'At work', 'Waiting for input'].includes(resident.phase));
      const next = latest?.residentId ?? moving[this.autoIndex++ % moving.length]?.id;
      if (next && (next !== this.selected || this.zoom === this.fit)) {
        this.selected = next;
        this.zoom = 92;
      }
      this.cameraTimer = next ? 7 : 2;
    }
    // The map reads its own pointers (see the constructor); what the street camera collected is dropped.
    this.input.consumeMouse();
    const { x, y } = this.input.axes();
    if ((x || y) && !this.diving) {
      if (this.auto) this.setAuto(false);
      this.selected = null;
      const speed = dt * Math.max(20, this.distance * .65);
      this.goal.x += (x * Math.cos(this.azimuth) - y * Math.sin(this.azimuth)) * speed;
      this.goal.z += (-x * Math.sin(this.azimuth) - y * Math.cos(this.azimuth)) * speed;
      this.clampGoal();
      this.center.x = this.goal.x; this.center.z = this.goal.z;
    }
    const focus = this.roster.find((r) => r.id === this.selected);
    const tau = 1 - Math.exp(-dt * this.rate);
    if (focus) {
      const target = focus.phase === 'Sleeping' ? focus.home.roof : focus.phase === 'At work' || focus.phase === 'Waiting for input'
        ? focus.site.top : focus.position;
      this.target.copy(target);
      this.center.lerp(this.target, 1 - Math.exp(-dt * 7));
      this.goal.copy(this.center);
    } else {
      this.center.x += (this.goal.x - this.center.x) * tau;
      this.center.z += (this.goal.z - this.center.z) * tau;
      this.center.y = this.world.groundY(this.center.x, this.center.z) + 8;
    }
    this.distance = THREE.MathUtils.lerp(this.distance, this.zoom, tau);
    // Once a rise or a glide has settled, the camera answers the hand directly again.
    if (!this.diving && Math.abs(this.distance - this.zoom) < this.zoom * .03) this.rate = 7;
    if (this.diving) {
      this.diving.left -= dt;
      const there = Math.hypot(this.goal.x - this.center.x, this.goal.z - this.center.z) < 6 && this.distance < NEAR * 1.5;
      if (there || this.diving.left <= 0) { const done = this.diving; this.diving = null; done.resolve(); }
    }
    const radius = Math.cos(this.incline) * this.distance;
    const xCam = this.center.x + Math.sin(this.azimuth) * radius;
    const zCam = this.center.z + Math.cos(this.azimuth) * radius;
    const roof = this.world.colliders.topBelow(xCam, zCam, Infinity);
    this.eyePosition.set(xCam, Math.max(this.center.y + Math.sin(this.incline) * this.distance, roof + 9), zCam);
    this.cameraLook.copy(this.center);
    this.camera.position.copy(this.eyePosition);
    this.camera.lookAt(this.cameraLook);
    this.camera.updateMatrixWorld();
    this.placeCard();
    const away = Math.hypot(this.goal.x - this.origin.x, this.goal.z - this.origin.z) > this.fit * .12
      || Math.abs(this.zoom - this.fit) > this.fit * .12 || !!this.selected;
    if (this.whole.hidden === away) this.whole.hidden = !away;
    this.updateTimer -= dt;
    if (this.updateTimer <= 0) {
      this.updateTimer = .3;
      this.render(this.actions);
      if (!this.history.hidden) this.updateHistory();
    }
  }

  private render(actions: ViewActions) {
    const focused = document.activeElement instanceof HTMLButtonElement
      ? document.activeElement.dataset.resident ?? document.activeElement.dataset.action : null;
    const selected = this.roster.find((r) => r.id === this.selected);
    const awake = this.roster.filter((r) => r.phase !== 'Sleeping').length;
    const signature = JSON.stringify([this.rewindAt !== null, this.selected, this.roster.map((r) => [r.id, r.phase, r.title, r.site.repo.name, r.canWalk, r.meetup?.name])]);
    if (this.rewindAt !== null) {
      const seconds = Math.max(0, Math.round((this.timeline.end - this.rewindAt) / 1000));
      this.mode.textContent = `Replay · ${seconds}s earlier`;
    }
    if (signature === this.lastRoster) return;
    this.lastRoster = signature;
    if (this.rewindAt === null) this.mode.textContent = this.roster.length ? `${awake} awake · ${this.roster.length - awake} asleep` : 'Waiting for work activity';
    this.selectedCard.hidden = !selected || this.rewindAt !== null;
    this.selectedCard.replaceChildren();
    if (selected && this.rewindAt === null) {
      // Someone picked on the map shows up here too, so their actions are in reach.
      if (this.section.classList.contains('folded')) this.setFolded(false, false);
      const title = document.createElement('p');
      title.textContent = selected.title;
      this.selectedCard.append(title);
      const buttons = [['meet', selected.indoors ? 'Enter meeting room' : 'Meet at street level'], ['details', 'Work details']];
      if (selected.canWalk) buttons.unshift(['walk', 'Start a walk']);
      for (const [action, text] of buttons) {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.action = action;
        button.textContent = text;
        this.selectedCard.append(button);
      }
      if (selected.phase === 'At work' && selected.state === 'running') {
        const destinations = document.createElement('select');
        destinations.setAttribute('aria-label', 'Meetup destination');
        for (const [value, label] of [['office', 'Meeting room'], ['cafe', 'Café'], ['park', 'Park']]) destinations.add(new Option(label, value));
        const button = document.createElement('button');
        button.type = 'button'; button.dataset.action = 'meetup'; button.textContent = 'Meet coworker';
        this.selectedCard.append(destinations, button);
      }
    }
    const entries = [...this.roster].sort((a, b) => Number(a.phase === 'Sleeping') - Number(b.phase === 'Sleeping'));
    const rows = entries.map((resident) => {
      const row = document.createElement('button');
      row.type = 'button';
      row.dataset.resident = resident.id;
      row.setAttribute('aria-pressed', String(this.selected === resident.id));
      const name = document.createElement('strong');
      name.textContent = resident.name;
      const location = document.createElement('small');
      const nearHome = resident.phase === 'Sleeping' || resident.phase === 'Walking around' || resident.phase.endsWith(' home');
      location.textContent = `${resident.phase} · ${resident.meetup?.name ?? (nearHome ? resident.home.name : resident.site.repo.name)}`;
      row.append(name, location);
      return row;
    });
    this.list.replaceChildren(...rows);
    if (focused) {
      const button = this.section.querySelector<HTMLButtonElement>(`[data-resident="${CSS.escape(focused)}"],[data-action="${CSS.escape(focused)}"]`);
      const selectedRow = this.list.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
      (button ?? selectedRow)?.focus({ preventScroll: true });
    }
  }
}
