// The city from above: the whole place as a living map. You drag it around, zoom from one doorway out to
// every project you have, click any spot to drop in at street level, and watch who is on the way to work.
import * as THREE from 'three';
import type { Input } from '../input.ts';
import type { PlayerWorld } from '../player.ts';
import type { Site } from '../place.ts';
import type { MeetupKind, ResidentInfo } from './residents.ts';
import type { CityTimeline } from './timeline.ts';
import { prefs, onPrefs } from '../prefs.ts';
import { countFollow } from '../work/demoFeed.ts';
import './overlook.css';
import './bubbles.css';

/** A place picked on the map: a point on the ground or a roof, and the project building there, if any. */
export interface MapSpot { point: THREE.Vector3; site: Site | null }
/** What the card over a picked place says (a street, or a building that is not one of your projects: those open in Activity). */
export interface MapCard {
  title: string; sub: string;
  /** A project's mark, as HTML (city/marks.ts). */
  mark?: string;
}

interface ViewActions {
  meet(resident: ResidentInfo): void;
  walk(resident: ResidentInfo): void;
  details(resident: ResidentInfo): void;
  meetup(resident: ResidentInfo, kind: MeetupKind): void;
  /** Project buildings that can be picked on the map. */
  sites(): Iterable<Site>;
  /** Words for the card over a picked place. */
  describe(spot: MapSpot): MapCard;
  /** Land there and look around at street level. */
  dropIn(spot: MapSpot): void;
  /** What else can be done with a picked place: the buttons on its card before Drop in, the likeliest first. */
  acts?(spot: MapSpot): { label: string; run(): void }[];
  /** An agent, or its speech bubble, was picked. */
  picked?(id: string): void;
}

/** How close and how far the map camera goes, in meters from the spot it looks at. */
const NEAR = 33, FAR = 1900;
/** Riding along with a picked agent: how close the camera comes, where it starts, and the zoom past which it is the map again. */
const RIDE_NEAR = 3.5, RIDE = 6, RIDE_FAR = 60;
/** Where the ride-along camera tries to sit, as an angle from the way they face: ahead to one side first, so you see their face. */
const RIDE_SIDES = [.55, -.55, Math.PI - .6, Math.PI + .6, 0, Math.PI, Math.PI / 2, -Math.PI / 2];
/** The resting camera: looking north-west, high enough to see down into the streets, low enough that the walls and their windows face you. */
const TURN = -0.55, TILT = 0.8;
/** Over a real city the towers stand shoulder to shoulder: the camera looks down more steeply there, into the streets between them. */
export const TILT_DENSE = 1.05;
/** The resting zoom takes in every project and everyone on the way there, close enough to watch them walk; no closer than SNUG, no farther than WATCH. */
const SNUG = 340, WATCH = 460;
/**
 * The model lens. Up over the city the camera stands this many times farther back and looks through a longer lens:
 * the same streets fill the view, but nothing leans away at the edges and what is far is no smaller than what is near,
 * so the city reads as a model on a table and an agent is the same size wherever they walk.
 */
const LENS = 1.9;
/** A city with an edge: the map cannot be dragged or pulled out past it. World coordinates, meters. */
export interface CityBounds { x0: number; x1: number; z0: number; z1: number }
/** Left alone this long (seconds), the view starts to turn slowly around the city: a full turn takes about eight minutes. */
const IDLE_AFTER = 7, DRIFT = 0.013;
/**
 * Left alone on the whole city this long (seconds), the camera goes to see the agents: down beside one who is out on
 * the street, along with them for a while, back up to the whole city, and on to the next.
 */
const TOUR_AFTER = 12, TOUR_VISIT = 15, TOUR_REST = 8;
const STILL = matchMedia('(prefers-reduced-motion: reduce)');
const HINT_KEY = 'ow.map.hint';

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
  /** How far the camera really stands from the spot it looks at (`distance`, times the model lens). */
  eye = 158;
  /** The street camera's own angle of view, in degrees: the map gives it back when it closes. */
  private wide = 62;
  /** The tilt the map opens on and comes back to. */
  private rest = TILT;
  private naturalTilt = TILT;
  private mapTilt() { return prefs.mapAngle === 'skyline' ? .58 : prefs.mapAngle === 'overhead' ? 1.32 : this.naturalTilt; }
  private bounds: CityBounds | null = null;
  /** The zoom the map opens on and comes back to: the whole city at work. Scroll in to follow a street. */
  private fit = 600;
  /** Seconds since the view was last touched. */
  private idle = 0;
  /** How far the map can be dragged from where it opened. */
  private limit = 900;
  /** How fast the camera settles (slower while it rises out of the street or dives back in). */
  private rate = 7;
  /** 0: the map. 1: down in the street beside the agent you picked. */
  private ride = 0;
  private rideSide = RIDE_SIDES[0];
  private rideCheck = 0;
  /** How far back the camera is allowed while it rides along, as a part of the way: a wall behind it brings it closer. */
  private rideRoom = 1;
  /** Seconds since the view was turned by hand (the ride-along camera leaves it alone for a while). */
  private turned = 99;
  /** They were out on the street last frame, and the zoom to come back to when they come out again. */
  private wasOut = false;
  private rideZoom = RIDE;
  private probe = new THREE.Vector3();
  private diving: { resolve: () => void; left: number } | null = null;
  private updateTimer = 0;
  private lastRoster = '';
  private auto = false;
  private cameraTimer = 0;
  private lastEvent = 0;
  private autoIndex = 0;
  /** Seconds since anything in the window was pressed, typed, scrolled or pointed at. */
  private quiet = 0;
  /** The agent the camera went to by itself (null when you picked them, or nobody is picked). */
  private tourPick: string | null = null;
  private tourLeft = 0;
  private tourNext = 0;
  /** Where the camera was when it left to see an agent, to come back to. */
  private readonly tourFrom = new THREE.Vector3();
  private rewindAt: number | null = null;
  playing = false;
  private readonly director: HTMLButtonElement;
  private readonly history: HTMLElement;
  private readonly range: HTMLInputElement;
  private readonly playback: HTMLButtonElement;
  private readonly recentEvents: HTMLElement;
  private eventsSignature = '';
  private readonly section: HTMLElement;
  private readonly fold: HTMLButtonElement;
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

    this.section = document.createElement('aside');
    this.section.className = 'city-view-roster';
    this.section.setAttribute('aria-label', 'City residents');
    this.section.hidden = true;
    this.section.innerHTML = `
      <header><div><h2>City Residents</h2><p class="city-view-mode"></p></div><button type="button" class="city-view-fold">Close</button></header>
      <div class="city-view-body">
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
    this.fold.addEventListener('click', () => this.setFolded(true));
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
    this.section.addEventListener('pointerdown', () => { this.idle = 0; });
    this.section.addEventListener('keydown', () => { this.idle = 0; });
    for (const b of this.section.querySelectorAll<HTMLButtonElement>('[data-camera]')) {
      b.addEventListener('click', () => {
        if (b.dataset.camera === 'reset') { this.home(); this.render(actions); }
        else if (b.dataset.camera === 'left') { this.azimuth -= Math.PI / 5; this.turned = 0; }
        else if (b.dataset.camera === 'right') { this.azimuth += Math.PI / 5; this.turned = 0; }
        else this.zoomBy(b.dataset.camera === 'in' ? .73 : 1.37);
      });
    }
    this.section.addEventListener('click', (event) => {
      const b = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-resident], button[data-action]');
      if (!b) return;
      if (b.dataset.resident) {
        this.setAuto(false);
        this.selected = this.selected === b.dataset.resident ? null : b.dataset.resident;
        if (this.selected) this.follow(this.selected);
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
    // The panels on the map are white, or dark when that was chosen.
    const theme = () => { this.section.dataset.theme = this.card.dataset.theme = prefs.chatTheme === 'dark' ? 'dark' : 'light'; };
    theme();
    onPrefs(theme);
    onPrefs(() => {
      const tilt = this.mapTilt();
      if (this.rest !== tilt) this.rest = this.incline = tilt;
      if (!prefs.tourAgents && this.touring) {
        this.selected = this.tourPick = null;
        this.goal.copy(this.tourFrom);
        this.zoom = this.fit;
      }
    });
    this.card.hidden = true;
    this.card.addEventListener('click', (event) => {
      const b = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-map]');
      const spot = this.spot;
      if (!b || !spot || this.diving) return;
      if (b.dataset.map === 'drop') actions.dropIn(spot);
      else this.cardActs[Number(b.dataset.map)]?.run();
    });
    // Typing in the card is not driving the map.
    for (const type of ['keydown', 'keyup', 'keypress', 'wheel', 'pointerdown'] as const) this.card.addEventListener(type, (event) => { this.idle = 0; event.stopPropagation(); });
    this.hint = document.createElement('p');
    this.hint.className = 'city-map-hint';
    this.hint.hidden = true;
    const coarse = matchMedia('(pointer: coarse)').matches;
    this.hint.textContent = hasResidents
      ? (coarse ? 'Drag to move · Pinch to zoom · Tap an agent to follow them' : 'Drag to move · Scroll to zoom · Click an agent to follow them')
      : (coarse ? 'Drag to move · Pinch to zoom · Tap a place to drop in' : 'Drag to move · Scroll to zoom · Click a place to drop in');
    host.append(this.card, this.hint);
    // Someone at the controls, anywhere in the window (a window over the map counts): the camera does not leave by itself.
    for (const type of ['pointerdown', 'pointermove', 'keydown', 'wheel'] as const) {
      window.addEventListener(type, () => { this.quiet = 0; }, { capture: true, passive: true });
    }

    // The map reads the pointer itself: one finger or the left button drags the ground, two fingers or
    // the wheel zoom, the right button (or Shift) turns the view. A click that didn't drag picks a place.
    canvas.addEventListener('wheel', (event) => {
      if (!this.active) return;
      this.idle = 0;
      event.preventDefault();
      // A trackpad pinch arrives as a wheel with Ctrl held, in much smaller steps.
      const step = event.ctrlKey ? event.deltaY * .012 : event.deltaY * .002;
      this.zoomBy(Math.exp(THREE.MathUtils.clamp(step, -.5, .5)), event.clientX, event.clientY);
    }, { passive: false });
    canvas.addEventListener('contextmenu', (event) => { if (this.active) event.preventDefault(); });
    canvas.addEventListener('pointerdown', (event) => {
      if (!this.active || this.diving) return;
      this.idle = 0;
      this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      // Keep the drag when the pointer leaves the window (a pointer that is already gone can't be held).
      try { canvas.setPointerCapture(event.pointerId); } catch { /* released before we got here */ }
      this.pinch = 0;
      this.press = this.pointers.size === 1
        ? { x: event.clientX, y: event.clientY, at: performance.now(), moved: false, orbit: event.button === 2 || event.shiftKey }
        : null;
    });
    canvas.addEventListener('pointermove', (event) => {
      // A pointer moving over the map is someone about to pick something: the view holds still for them.
      if (this.active) this.idle = Math.min(this.idle, IDLE_AFTER - 3);
      // An agent (their figure or their tag) is something to click.
      if (this.active && !this.pointers.size) canvas.style.cursor = this.agentAt(event.clientX, event.clientY) ? 'pointer' : '';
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
        this.turned = 0;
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

  /** The way the map camera faces, as a walking direction (for landing the way you were looking). */
  get heading() { return this.azimuth + Math.PI; }
  /** How far from the center there is something to see, in meters. */
  get reach() { return this.distance * 1.15; }
  /** How much the city reads as a model seen from above (0..1): not at all beside an agent in the street, fully once the camera is up. */
  /**
   * How much larger than life the agents are drawn on the map. From far up they keep about the same size on the
   * screen (a figure on a model city, some 30 px tall in the middle of the view), and come down to life size as the camera comes down to them.
   */
  get figure() {
    const d = this.distance;
    return !this.active ? 1 : 1 + Math.max(0, d / 26 - 1) * THREE.MathUtils.smoothstep(d, 70, 220);
  }

  get miniature() { return !this.active ? 0 : (1 - this.ride) * THREE.MathUtils.smoothstep(this.distance, 70, 240); }

  /** The residents list is put away until asked for (from Activity, or by picking someone on the map). */
  private folded = true;
  private setFolded(folded: boolean) {
    this.folded = folded;
    this.section.hidden = folded || !this.active || !this.hasResidents;
    // The projects list shares that corner and makes room (overlook.css).
    document.body.classList.toggle('city-roster-open', !this.section.hidden);
  }
  /** Who lives here, what they are doing, the camera that follows them and the city's timeline. */
  showResidents() {
    if (!this.active || !this.hasResidents) return false;
    this.setFolded(false);
    this.lastRoster = '';
    return true;
  }
  get hasRoster() { return this.hasResidents; }

  /**
   * How far out the camera may pull. It stays under `ceiling` (the cloud base, less a margin): from inside
   * the cloud layer the city is a white page.
   */
  ceiling = 860;
  private get far() {
    const sky = Math.min(FAR, this.ceiling / Math.max(.3, Math.sin(this.incline)));
    const b = this.bounds;
    if (!b) return sky;
    // No farther out than the city is wide and deep: past that the view would be the land or sea around it.
    const lens = Math.tan(THREE.MathUtils.degToRad(this.wide) / 2), aspect = window.innerWidth / Math.max(1, window.innerHeight);
    return Math.max(SNUG, Math.min(sky, (b.x1 - b.x0) / (2 * lens * aspect), (b.z1 - b.z0) * Math.sin(this.incline) / (2 * lens)));
  }
  /** Give the city an edge (or take it away): the map stays inside it. */
  setBounds(bounds: CityBounds | null) { this.bounds = bounds; }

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
        countFollow(event.residentId);
        this.zoom = 76;
      });
      return button;
    });
    this.recentEvents.replaceChildren(...rows);
  }

  /**
   * Open the map on `home` (you, in the middle), far enough out to see everything within `reach` meters.
   * The camera rises out of the street you were standing in.
   */
  open(home: THREE.Vector3, reach = 0, tilt = TILT) {
    this.naturalTilt = tilt;
    this.rest = this.mapTilt();
    if (!this.active) this.wide = this.camera.fov;
    this.active = true;
    this.input.allowPointerLock = false;
    this.input.free();
    this.input.consumeMouse();
    this.origin.copy(home);
    this.center.copy(home);
    this.goal.copy(home);
    this.selected = null;
    this.azimuth = TURN;
    this.incline = this.rest;
    this.fit = Math.min(THREE.MathUtils.clamp(reach * 1.3, SNUG, WATCH), this.far);
    this.limit = THREE.MathUtils.clamp(reach * 1.6, 900, 4000);
    this.idle = 0;
    this.quiet = 0;
    this.tourPick = null;
    this.tourLeft = 0;
    this.zoom = this.fit;
    this.distance = Math.min(this.fit, 46);
    this.eye = this.distance;
    this.clampGoal();
    this.origin.copy(this.goal);
    this.center.copy(this.goal);
    this.rate = 2.6;
    this.diving = null;
    this.pointers.clear();
    this.press = null;
    this.pickNothing();
    this.setFolded(true);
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

  /** The city's agents arrived after the map opened: put them in the middle, unless the view has been moved since. */
  reframe(home: THREE.Vector3, reach: number) {
    if (!this.active || this.selected || this.spot || this.diving || this.zoom !== this.fit || this.goal.distanceTo(this.origin) > 1) return;
    this.goal.copy(home);
    this.fit = Math.min(THREE.MathUtils.clamp(reach * 1.3, SNUG, WATCH), this.far);
    this.limit = THREE.MathUtils.clamp(reach * 1.6, 900, 4000);
    this.zoom = this.fit;
    this.clampGoal();
    this.origin.copy(this.goal);
    this.rate = 2;
  }

  close() {
    if (!this.active) return;
    this.active = false;
    // The street camera gets its own lens back.
    if (this.camera.fov !== this.wide) { this.camera.fov = this.wide; this.camera.updateProjectionMatrix(); }
    this.input.allowPointerLock = true;
    this.input.consumeMouse();
    this.section.hidden = true;
    document.body.classList.remove('city-roster-open');
    this.hint.hidden = true;
    this.pickNothing();
    this.pointers.clear();
    this.press = null;
    this.diving?.resolve();
    this.diving = null;
    this.live();
    this.setAuto(false);
    this.canvas.style.touchAction = '';
    this.canvas.style.cursor = '';
    this.tourPick = null;
    document.body.classList.remove('overlooking-city');
  }

  /** Back to the view the map opened on, with you in the middle. */
  private home() {
    this.idle = 0;
    this.selected = null;
    this.setAuto(false);
    this.pickNothing();
    this.goal.copy(this.origin);
    this.azimuth = TURN;
    this.incline = this.rest;
    this.zoom = this.fit;
    this.rate = 4;
  }

  /** Glide to a spot in the city (a project picked in a list, say) without leaving the map. */
  focusOn(point: THREE.Vector3, zoom = 150) {
    if (!this.active) return;
    this.idle = 0;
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

  /** Out on the street, where the camera can ride along with them. */
  private outdoors(r: ResidentInfo | undefined) {
    return !!r && this.rewindAt === null && !r.indoors && r.phase !== 'Sleeping' && r.phase !== 'At work' && r.phase !== 'Waiting for input';
  }

  /** Pick an agent to watch: down beside them when they are out on the street, over their building when they are inside. (`tour`: nobody picked them, the camera goes there by itself.) */
  private follow(id: string, tour = false) {
    if (!tour) countFollow(id);
    this.selected = id;
    this.tourPick = null;
    const out = this.outdoors(this.roster.find((r) => r.id === id));
    this.zoom = out ? RIDE : 110;
    this.rideZoom = RIDE;
    this.wasOut = out;
    this.turned = 99;
    this.rideCheck = 0;
    this.rate = 3.2;
  }

  /**
   * Left alone on the whole city, the camera goes to see the agents by itself: down beside one who is out on the
   * street, along with them for a while, then back up to where it was, and on to the next. Anything pressed, typed,
   * scrolled or pointed at stops it where it is; it carries on when the window has been left alone again.
   */
  private tour(dt: number) {
    this.quiet += dt;
    const mine = this.selected !== null && this.selected === this.tourPick;
    if (!mine) this.tourPick = null;
    if (!prefs.tourAgents || !this.hasResidents || STILL.matches || this.auto || this.diving || this.spot || this.rewindAt !== null || this.pointers.size
      || (this.selected !== null && !mine) || this.quiet < TOUR_AFTER) return;
    this.tourLeft -= dt;
    if (mine) {
      if (this.tourLeft > 0 && this.outdoors(this.roster.find((r) => r.id === this.selected))) return;
      // Back up to the city.
      this.selected = null;
      this.tourPick = null;
      this.goal.copy(this.tourFrom);
      this.zoom = this.fit;
      this.rate = 1.3;
      this.tourLeft = TOUR_REST;
      return;
    }
    // Only from the whole city: a view you moved in on is left as you put it.
    if (this.tourLeft > 0 || this.zoom < this.fit * .9) return;
    const out = this.roster.filter((r) => this.outdoors(r));
    if (!out.length) { this.tourLeft = 2; return; }
    const next = out[this.tourNext++ % out.length];
    this.tourFrom.copy(this.goal);
    this.follow(next.id, true);
    this.tourPick = next.id;
    this.rate = 1.3;
    this.tourLeft = TOUR_VISIT;
  }

  /** Nothing between them and a camera that far out on that side. */
  private clearSide(from: THREE.Vector3, azimuth: number, radius: number, height: number) {
    for (const k of [.3, .65, 1]) {
      const x = from.x + Math.sin(azimuth) * radius * k, z = from.z + Math.cos(azimuth) * radius * k;
      this.probe.set(x, from.y + 1.1 + (height - 1.1) * k, z);
      this.world.colliders.resolve(this.probe, .7);
      if (Math.hypot(this.probe.x - x, this.probe.z - z) > .05) return false;
    }
    return true;
  }

  /** How much of the way from someone back to the camera is out in the open (1: all of it). A trunk or a lamp post in between does not count, a building does. */
  private openWay(from: THREE.Vector3, azimuth: number, radius: number, low: number, high: number) {
    let hits = 0;
    for (let i = 2; i <= 12; i++) {
      const k = i / 12, x = from.x + Math.sin(azimuth) * radius * k, z = from.z + Math.cos(azimuth) * radius * k;
      this.probe.set(x, from.y + low + (high - low) * k, z);
      this.world.colliders.resolve(this.probe, .5);
      hits = Math.hypot(this.probe.x - x, this.probe.z - z) > .05 ? hits + 1 : 0;
      // (In the open but on a building's ground, a forecourt or an arcade, there is no telling where its walls are: halfway, looking down.)
      if (hits === 3 || (hits && i === 12)) return Math.max(.45, (i - hits) / 12);
    }
    return 1;
  }

  /** Zoom by a factor, keeping the ground under the cursor (when given) where it is on screen. */
  private zoomBy(multiplier: number, clientX?: number, clientY?: number) {
    const next = THREE.MathUtils.clamp(this.zoom * multiplier, this.selected && this.wasOut ? RIDE_NEAR : NEAR, this.far);
    const factor = next / this.zoom;
    this.zoom = next;
    this.rate = 7;
    if (clientX === undefined || clientY === undefined || this.selected) { if (!this.selected) this.clampGoal(); return; }
    const under = this.groundAt(clientX, clientY);
    if (!under) return;
    this.goal.set(under.x + (this.goal.x - under.x) * factor, this.goal.y, under.z + (this.goal.z - under.z) * factor);
    this.clampGoal();
  }

  /** Drag the ground by a number of screen pixels: the city follows the pointer. */
  private drag(dx: number, dy: number) {
    if (this.auto) this.setAuto(false);
    this.selected = null;
    const perPixel = 2 * this.distance * Math.tan(THREE.MathUtils.degToRad(this.wide) / 2) / Math.max(1, window.innerHeight);
    const across = -dx * perPixel, along = dy * perPixel / Math.max(.35, Math.sin(this.incline));
    this.goal.x += across * Math.cos(this.azimuth) - along * Math.sin(this.azimuth);
    this.goal.z += -across * Math.sin(this.azimuth) - along * Math.cos(this.azimuth);
    this.clampGoal();
    // One to one: no glide while the ground is held.
    this.center.x = this.goal.x; this.center.z = this.goal.z;
  }

  private clampGoal() {
    const b = this.bounds;
    if (b) {
      // Inside the city's edge, and farther inside the farther out the view is, so the frame stays full of city.
      const inset = this.zoom * .5;
      const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
      const hx = Math.max(20, (b.x1 - b.x0) / 2 - inset), hz = Math.max(20, (b.z1 - b.z0) / 2 - inset);
      this.goal.x = THREE.MathUtils.clamp(this.goal.x, cx - hx, cx + hx);
      this.goal.z = THREE.MathUtils.clamp(this.goal.z, cz - hz, cz + hz);
      return;
    }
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
  buildingAt(clientX: number, clientY: number): Site | null {
    if (!this.active) return null;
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
    return best;
  }

  private spotAt(clientX: number, clientY: number): MapSpot | null {
    const best = this.buildingAt(clientX, clientY);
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

  /** The agent under a screen position: their tag or speech bubble, or their figure (drawn larger than life from far up). */
  private agentAt(clientX: number, clientY: number) {
    if (this.rewindAt !== null) return null;
    for (const chip of document.querySelectorAll<HTMLElement>('#labels :is(.resident-label, .task-bubble) [data-agent]')) {
      const tag = chip.parentElement;
      if (!tag || tag.style.display === 'none') continue;
      const b = tag.getBoundingClientRect();
      // The tag, and the pin under it.
      if (clientX >= b.left - 4 && clientX <= b.right + 4 && clientY >= b.top - 4 && clientY <= b.bottom + 16) return chip.dataset.agent ?? null;
    }
    const box = this.canvas.getBoundingClientRect();
    const tall = 1.9 * this.figure;
    let best: string | null = null, bestD = Infinity;
    for (const r of this.roster) {
      if (r.phase === 'Sleeping' || r.phase === 'At work' || r.phase === 'Waiting for input') continue;
      this.v.copy(r.position).project(this.camera);
      if (this.v.z >= 1) continue;
      const fx = box.left + (this.v.x + 1) / 2 * box.width, fy = box.top + (1 - this.v.y) / 2 * box.height;
      this.v.copy(r.position).setY(r.position.y + tall).project(this.camera);
      const hx = box.left + (this.v.x + 1) / 2 * box.width, hy = box.top + (1 - this.v.y) / 2 * box.height;
      // Anywhere on them, feet to head, with some room around it for a small figure.
      const sx = hx - fx, sy = hy - fy, len = sx * sx + sy * sy;
      const k = len ? THREE.MathUtils.clamp(((clientX - fx) * sx + (clientY - fy) * sy) / len, 0, 1) : 0;
      const d = Math.hypot(clientX - (fx + sx * k), clientY - (fy + sy * k));
      if (d < Math.max(22, Math.sqrt(len) * .4) && d < bestD) { best = r.id; bestD = d; }
    }
    return best;
  }

  private pick(clientX: number, clientY: number) {
    // An agent out on the street: follow them, as picking them from the list does.
    const agent = this.agentAt(clientX, clientY);
    if (agent) {
      this.pickNothing();
      this.setAuto(false);
      if (this.roster.some((r) => r.id === agent)) this.follow(agent);
      this.lastRoster = '';
      this.actions.picked?.(agent);
      return;
    }
    const spot = this.spotAt(clientX, clientY);
    if (!spot) { this.pickNothing(); return; }
    this.openSpot(spot);
  }

  /** Bring a project's building into view and open it, as picking it on the map does (from the list of projects). */
  showSite(site: Site) {
    if (!this.active) return;
    // Far enough out that the roof is on screen: the camera looks at the foot of the building, and a tower's top would otherwise be above the view.
    const tall = Math.max(0, site.top.y - site.door.y);
    const lean = Math.sin(this.incline) + Math.cos(this.incline) * Math.tan(THREE.MathUtils.degToRad(this.wide) * .31 - this.incline);
    const whole = lean > .08 ? tall / lean : tall * 3;
    this.focusOn(site.top, Math.min(this.far, Math.max(THREE.MathUtils.clamp(this.zoom, 110, 210), whole)));
    this.lastRoster = '';
    this.openSpot({ point: site.top.clone(), site });
  }

  /** Whether the one followed was chosen by the camera itself (the tour of a city left alone), not by you. */
  get touring() { return this.selected !== null && this.selected === this.tourPick; }
  /** Whether picking someone on the map opens the residents panel beside it (off when Activity shows them). */
  autoRoster = true;
  /** How much of the right edge of the screen is taken by the list of projects, in pixels: the card keeps out of it. */
  rightInset = 0;

  /** Follow someone through the city from outside the map's own list (the projects board). */
  watch(id: string) {
    if (!this.active || this.rewindAt !== null || !this.roster.some((r) => r.id === id)) return;
    this.pickNothing();
    this.setAuto(false);
    this.follow(id);
    this.lastRoster = '';
  }

  /** The card over a place: what it is, and the way in. */
  private openSpot(spot: MapSpot) {
    this.spot = spot;
    const words = this.actions.describe(spot);
    this.card.replaceChildren();
    const title = document.createElement('strong');
    title.textContent = words.title;
    if (words.mark) title.insertAdjacentHTML('afterbegin', words.mark);
    const sub = document.createElement('span');
    sub.dataset.sub = '';
    sub.textContent = words.sub;
    const row = document.createElement('div');
    row.className = 'city-map-card-actions';
    this.card.append(title, sub, row);
    this.drawActs();
    this.card.hidden = false;
    this.placeCard();
  }

  private cardActs: { label: string; run(): void }[] = [];
  /** The buttons on the card. Drawn again only when they change, so one is never swapped out from under the pointer. */
  private drawActs() {
    const row = this.card.querySelector<HTMLElement>('.city-map-card-actions');
    if (!row || !this.spot) return;
    this.cardActs = this.actions.acts?.(this.spot) ?? [];
    const labels = [...this.cardActs.map((act) => act.label), 'Drop in'];
    if ([...row.children].map((b) => b.textContent).join() === labels.join()) return;
    row.replaceChildren(...labels.map((label, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.map = i < this.cardActs.length ? String(i) : 'drop';
      b.textContent = label;
      return b;
    }));
  }

  /** The card keeps up with the place it is about. */
  private refreshCard() {
    const spot = this.spot;
    if (!spot || this.card.hidden) return;
    const sub = this.card.querySelector<HTMLElement>('[data-sub]');
    const words = this.actions.describe(spot);
    if (sub && sub.textContent !== words.sub) sub.textContent = words.sub;
    this.drawActs();
  }

  /**
   * Work on this computer may not be shown any more (its people and its timeline are gone already): the card over a building,
   * the list of residents, a replay and its events let go of it now, also while they are folded away.
   */
  revoke() {
    this.pickNothing();
    if (this.rewindAt !== null) this.live();
    this.selected = this.tourPick = null;
    this.roster = [];
    this.lastRoster = '';
    this.render(this.actions);
    this.updateHistory();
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
    const x = THREE.MathUtils.clamp((this.v.x + 1) / 2 * w, half + 12, Math.max(half + 12, w - half - 12 - this.rightInset));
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
    // Nobody at the controls and nothing picked: the view turns slowly, so the city is something to watch.
    this.idle = x || y || this.pointers.size ? 0 : this.idle + dt;
    if (this.idle > IDLE_AFTER && !this.selected && !this.spot && !this.auto && !this.diving && this.rewindAt === null && !STILL.matches) {
      this.azimuth += DRIFT * dt * THREE.MathUtils.smoothstep(this.idle, IDLE_AFTER, IDLE_AFTER + 4);
    }
    if ((x || y) && !this.diving) {
      if (this.auto) this.setAuto(false);
      this.selected = null;
      const speed = dt * Math.max(20, this.distance * .65);
      this.goal.x += (x * Math.cos(this.azimuth) - y * Math.sin(this.azimuth)) * speed;
      this.goal.z += (-x * Math.sin(this.azimuth) - y * Math.cos(this.azimuth)) * speed;
      this.clampGoal();
      this.center.x = this.goal.x; this.center.z = this.goal.z;
    }
    this.tour(dt);
    const focus = this.roster.find((r) => r.id === this.selected);
    const tau = 1 - Math.exp(-dt * this.rate);
    // The one you picked steps inside: the camera lifts to their building, to see its lights. Out again: back down beside them.
    const out = this.outdoors(focus);
    if (focus && out !== this.wasOut && !this.auto) {
      if (out) this.zoom = this.rideZoom;
      else if (this.zoom < RIDE_FAR) { this.rideZoom = this.zoom; this.zoom = 110; }
      this.rate = 2.4;
    }
    this.wasOut = out;
    const riding = out && this.zoom <= RIDE_FAR;
    if (!riding && this.zoom < NEAR) { this.zoom = focus ? 110 : 64; this.rate = 3; }
    // Going to see someone by itself, the camera stays up over the roofs until it is nearly with them.
    const coming = !!focus && this.tourPick !== null;
    this.ride = THREE.MathUtils.damp(this.ride, riding && (!coming || this.distance < RIDE_FAR * 2) ? 1 : 0, 3.5, dt);
    this.turned += dt;
    if (riding && focus && focus.heading !== undefined && this.turned > 8) {
      // Keep to the side that shows their face, unless a wall is in the way.
      const radius = Math.cos(.3) * this.zoom, height = 1.1 + Math.sin(.3) * this.zoom;
      if ((this.rideCheck -= dt) <= 0) {
        this.rideCheck = .45;
        if (!this.clearSide(focus.position, focus.heading + this.rideSide, radius, height)) {
          // (Nowhere all clear: the side with the most room, once it is worth going there.)
          const room = (side: number) => this.openWay(focus.position, focus.heading! + side, radius, 1.1, height);
          const widest = RIDE_SIDES.reduce((best, side) => (room(side) > room(best) + .15 ? side : best), this.rideSide);
          this.rideSide = RIDE_SIDES.find((side) => this.clearSide(focus.position, focus.heading! + side, radius, height)) ?? widest;
        }
      }
      const want = focus.heading + this.rideSide;
      this.azimuth += Math.atan2(Math.sin(want - this.azimuth), Math.cos(want - this.azimuth)) * (1 - Math.exp(-dt * (focus.driving ? 2.2 : 1.5)));
    }
    if (focus) {
      const target = focus.phase === 'Sleeping' ? focus.home.roof : focus.phase === 'At work' || focus.phase === 'Waiting for input'
        ? focus.site.top : focus.position;
      this.target.copy(target);
      // Going to see someone by itself, the camera takes its time over the city and only then keeps up with them.
      const keep = this.tourPick ? THREE.MathUtils.lerp(7, 1.6, THREE.MathUtils.smoothstep(this.distance, this.zoom * 2, this.zoom * 12)) : 7;
      this.center.lerp(this.target, 1 - Math.exp(-dt * keep));
      this.goal.copy(this.center);
    } else {
      this.center.x += (this.goal.x - this.center.x) * tau;
      this.center.z += (this.goal.z - this.center.z) * tau;
      this.center.y = this.world.groundY(this.center.x, this.center.z) + 8;
    }
    // Tilting toward straight down raises the camera: it gives way before it reaches the clouds.
    if (this.zoom > this.far) this.zoom = this.far;
    // A car needs more room in the frame than someone on foot.
    let wanted = this.zoom * (riding && focus?.driving ? 1.5 : 1);
    // ... and it comes down onto them as it arrives over them, not into the streets on the way there.
    if (coming) wanted = Math.max(wanted, Math.min(this.fit, 2.6 * Math.hypot(this.target.x - this.center.x, this.target.z - this.center.z)));
    this.distance = THREE.MathUtils.lerp(this.distance, wanted, tau);
    // Once a rise or a glide has settled, the camera answers the hand directly again.
    if (!this.diving && Math.abs(this.distance - this.zoom) < this.zoom * .03) this.rate = 7;
    if (this.diving) {
      this.diving.left -= dt;
      const there = Math.hypot(this.goal.x - this.center.x, this.goal.z - this.center.z) < 6 && this.distance < NEAR * 1.5;
      if (there || this.diving.left <= 0) { const done = this.diving; this.diving = null; done.resolve(); }
    }
    // Riding along, the camera comes down to a little above their head and looks at them, not at the ground.
    const incline = THREE.MathUtils.lerp(this.incline, THREE.MathUtils.lerp(.2, .5, THREE.MathUtils.smoothstep(this.distance, 8, RIDE_FAR)), this.ride);
    // The model lens comes in as the camera rises out of the street. It stays under the clouds: pulled out that far,
    // the lens widens again instead of the camera climbing into them.
    const long = 1 + (LENS - 1) * (1 - this.ride) * THREE.MathUtils.smoothstep(this.distance, 60, 200);
    const sky = this.ceiling / Math.max(.3, Math.sin(incline)) * .97;
    this.eye = Math.max(this.distance, Math.min(this.distance * long, sky));
    const fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(this.wide) / 2) * this.distance / this.eye));
    if (Math.abs(this.camera.fov - fov) > .01) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
    // Riding along it never backs into a building: it comes in at once, up over their head instead of into their face, and eases out again.
    const open = this.ride > .5 && focus ? this.openWay(this.center, this.azimuth, Math.cos(incline) * this.eye, 1.05, 1.05 + Math.sin(incline) * this.eye) : 1;
    this.rideRoom = open < this.rideRoom ? THREE.MathUtils.damp(this.rideRoom, open, 14, dt) : THREE.MathUtils.damp(this.rideRoom, open, 2, dt);
    const radius = Math.cos(incline) * this.eye * this.rideRoom;
    const xCam = this.center.x + Math.sin(this.azimuth) * radius;
    const zCam = this.center.z + Math.cos(this.azimuth) * radius;
    const lift = this.ride * 1.05;
    const eyeY = this.center.y + lift + Math.sin(incline) * this.eye + (1 - this.rideRoom) * this.eye * .45;
    const roof = this.world.colliders.topBelow(xCam, zCam, this.ride > .5 ? eyeY + 1 : Infinity);
    this.eyePosition.set(xCam, Math.max(eyeY, THREE.MathUtils.lerp(roof + 9, Math.max(roof, this.world.groundY(xCam, zCam)) + .6, this.ride)), zCam);
    this.cameraLook.copy(this.center);
    this.cameraLook.y += lift;
    this.camera.position.copy(this.eyePosition);
    this.camera.lookAt(this.cameraLook);
    this.camera.updateMatrixWorld();
    this.placeCard();
    this.updateTimer -= dt;
    if (this.updateTimer <= 0) {
      this.updateTimer = .3;
      this.render(this.actions);
      this.refreshCard();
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
      // Someone picked on the map shows up here too, so their actions are in reach (unless Activity has them).
      if (this.folded && this.autoRoster) this.setFolded(false);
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
