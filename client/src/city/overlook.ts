// The city from above: the whole place as a living map. You drag it around, zoom from one doorway out to
// every project you have and on to all five boroughs, click any spot to drop in at street level, and watch who is on the
// way to work. How it looks from each height is worked out in mapView.ts; very far up it is a flat map (overview.ts).
import * as THREE from 'three';
import type { Input } from '../input.ts';
import type { PlayerWorld } from '../player.ts';
import type { Site } from '../place.ts';
import type { MeetupKind, ResidentInfo } from './residents.ts';
import { whereabouts } from './taskBubble.ts';
import type { CityTimeline } from './timeline.ts';
import { prefs, onPrefs } from '../prefs.ts';
import { GLASS, OPENING, PAD, START, TILTED, PARK, PIN_ROOM, between, clearing, clipFrom, cityDistance, flatness, groundUnder, hazeShare, keepInView, northness, perPixel, pinInView, pinched, standAt, takeIn, throughClouds, wheelZoom, type CityBounds, type Room, type Stand } from './mapView.ts';
import { trackpad, zoomWords } from './hands.ts';
import type { CityOverview } from './overview.ts';
import '../design/theme.ts';
import './overlook.css';
import '../labels.css';

/** A place picked on the map: a point on the ground or a roof, and the project building there, if any. */
export interface MapSpot { point: THREE.Vector3; site: Site | null }
/** What the card over a picked place says (a street, or a building that is not one of your projects: those open up). */
export interface MapCard {
  title: string; sub: string;
  /** A project's mark, as HTML (city/marks.ts). */
  mark?: string;
}

interface ViewActions {
  meet(resident: ResidentInfo): void;
  walk(resident: ResidentInfo): void;
  /** What one is on. `held`: asked for with the keyboard. */
  details(resident: ResidentInfo, held?: boolean): void;
  meetup(resident: ResidentInfo, kind: MeetupKind): void;
  /** Project buildings that can be picked on the map. */
  sites(): Iterable<Site>;
  /** What a building is called. */
  name?(site: Site): string;
  /** Words for the card over a picked place. */
  describe(spot: MapSpot): MapCard;
  /** Land there and look around at street level. */
  dropIn(spot: MapSpot): void;
  /** A building was picked. True: it opened, and there is no card over it. */
  open?(site: Site): boolean;
  /** An agent, or its speech bubble, was picked. */
  picked?(id: string): void;
  /** The view goes to something else than whoever was picked. */
  elsewhere?(): void;
  /** Whose tag is under a spot of the window: a building's, or an agent's. */
  tag?(x: number, y: number): { site: Site } | { agent: string } | null;
  /** The mouse is over a building or an agent, or over neither. */
  over?(what: { site: Site } | { agent: string } | null): void;
  /** Whether Escape is the map's now: nothing lies over it that would take it. */
  free?(event: KeyboardEvent): boolean;
}

/** How close the map camera goes, in meters from the spot it looks at, and the farthest it glides to by itself. By hand it goes as far out as New York is wide. */
const NEAR = 33, FAR = 1900;
/** One press of a zoom key. */
const STEP = 1.7;
/** Over the building of someone who is inside. */
const INSIDE = 110;
/** From here up the speech bubbles would cover the city: they are cut down to a name, and there are only as many as there is room for. */
const BRIEF = 2600;
/** How far the pointer may stray (pixels) and still be on the spot you zoomed out over. */
const STRAY = 48;
/** How far a pressed pointer goes (pixels) before it drags. Two fingers go farther to let go of someone you follow: less than that is a hand that comes to rest, or that pinches. */
const SLACK = 5, REST = 24;
/** Riding along with a picked agent: how close the camera comes, where it starts, and the zoom past which it is the map again. */
const RIDE_NEAR = 3.5, RIDE = 6, RIDE_FAR = 60;
/** Where the ride-along camera tries to sit, as an angle from the way they face: ahead to one side first, so you see their face. */
const RIDE_SIDES = [.55, -.55, Math.PI - .6, Math.PI + .6, 0, Math.PI, Math.PI / 2, -Math.PI / 2];
/** The resting camera. The towers stand shoulder to shoulder: it looks down steeply, into the streets between them. */
const { turn: TURN } = OPENING, TILT = 1.05;
/** The resting zoom takes in every project and everyone on the way there, close enough to watch them walk; no closer than SNUG, no farther than WATCH. */
const SNUG = 340, WATCH = 460;
/**
 * Where it is known what has to be seen (`spots`: the roofs), it is as near as shows all of that, and no farther than WHOLE. Around
 * each roof there is room for its card in the window (pixels), and a small window shows the middle of it from closer by.
 */
const WHOLE = 660, NARROW = 520, ROOM: Room = { left: 128, right: 128, top: 136, bottom: 56 }, TIGHT: Room = { left: 70, right: 70, top: 150, bottom: 96 };
export type { CityBounds };
/** The start screen turns slowly around its building (radians in a second). */
const START_TURN = .008;
/**
 * Left alone this long (seconds), the view sways slowly to one side of what it shows and to the other: so far (radians), there and back in so
 * many seconds. What is in it stays in it, and it is little enough that no card has to make room for another (`SLACK` in labels.ts).
 */
const IDLE_AFTER = 20, SWAY = .03, SWAY_TIME = 80;
/**
 * Left alone on the whole city this long (seconds), the camera goes to see the agents: down beside one who is out on
 * the street, along with them for a while, back up to the whole city, and on to the next. Long enough that nobody who only reads is taken away.
 */
const TOUR_AFTER = 120, TOUR_VISIT = 15, TOUR_REST = 30;
const STILL = matchMedia('(prefers-reduced-motion: reduce)');
/** A view to go back to: over which spot, from how far, turned and tilted how, and whether that was turned by hand. */
interface View { x: number; z: number; zoom: number; turn: number; tilt: number; hand: boolean }
const HINT_KEY = 'ow.map.hint';

/** A finger that goes up is followed by a click, on whatever has come up under it by then: a building that opened, or a button of the line at the foot. That was no press on it. */
function swallowClick() {
  const end = (e: Event) => {
    for (const type of ['click', 'pointerdown']) window.removeEventListener(type, end, true);
    if (e.type === 'click') { e.preventDefault(); e.stopPropagation(); }
  };
  for (const type of ['click', 'pointerdown']) window.addEventListener(type, end, true);
}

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
  /** North, on the side of the circle the view is turned to: what far out the map turns to. */
  private north = 0;
  /** What is left of the turn and the tilt back to the opening view, and how fast it goes. */
  private homing: { turn: number; tilt: number; pace?: number } | null = null;
  /** The start screen is over the city, and the camera keeps to this spot. */
  private fronting: { x: number; z: number } | null = null;
  /** Turned or tilted by hand since the opening view (it also sways by itself: that is not moving away from it). */
  private handTurned = false;
  private zoom = 158;
  distance = 158;
  /** How far the camera really stands from the spot it looks at (`distance`, times the model lens). */
  eye = 158;
  /** The street camera's own angle of view, in degrees: the map gives it back when it closes. */
  private wide = 62;
  /** The tilt the map opens on and comes back to. */
  private rest = TILT;
  private mapTilt() { return prefs.mapAngle === 'skyline' ? .58 : prefs.mapAngle === 'overhead' ? 1.32 : TILT; }
  /** The edge of the city (main.ts sets it with `setBounds`). */
  bounds: CityBounds | null = null;
  /** The zoom the map opens on and comes back to: the whole city at work. Zoom in to follow a street. */
  private fit = 600;
  /** Seconds since the view was last touched, and how long it has swayed by itself in all. */
  private idle = 0;
  private swayed = 0;
  /** So long it can still be on its way to the view the city opens on, or back from a building (seconds), and how far out that is. 0: it is there. */
  private way = 0;
  private bound = 600;
  /** It sways by itself right now: nobody asked for another view. */
  swaying = false;
  /** Where the view was before it went to a building or along with somebody: it goes back there after that. Moved by hand meanwhile, it stays where it was moved to. */
  private before: View | null = null;
  /** How far the map can be dragged from where it opened, where nothing else says so. */
  private limit = 900;
  /** The nearest spot that belongs to the city: near the ground the map goes as far as that does. */
  within: ((x: number, z: number) => { x: number; z: number }) | null = null;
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
  private tourFrom: View | null = null;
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
  private press: { x: number; y: number; at: number; moved: boolean; orbit: boolean; slack: number } | null = null;
  /** Where two fingers on the glass were first: the point between them. */
  private readonly grip = { x: 0, y: 0 };
  private readonly pad: ReturnType<typeof trackpad>;
  /** The flat map the view turns into far up (main.ts gives it, with the tiles it is drawn from). */
  overview: CityOverview | null = null;
  /** The name of the place you started in, for its pin on that map. */
  placeName = '';
  /** A car has more room in the frame than someone on foot: this many times. */
  private roomy = 1;
  private readonly lead = new THREE.Vector3();
  /** Where the pointer was while the view was zoomed out as far as the ends of the city. */
  private wideAt: { x: number; y: number } | null = null;
  /** The last frame: how the map was turned, the shape of the window, and whether the pin was in it. */
  private readonly last = { turn: 0, width: 0, height: 0, pin: false };
  private streaming = false;
  private streetClip: { near: number; far: number } | null = null;

  constructor(private camera: THREE.PerspectiveCamera, private canvas: HTMLCanvasElement, private input: Input,
    private world: PlayerWorld, private timeline: CityTimeline, actions: ViewActions) {
    const host = document.getElementById('hud')!;

    this.section = document.createElement('aside');
    this.section.className = 'city-view-roster';
    this.section.setAttribute('aria-label', 'City residents');
    this.section.tabIndex = -1;
    this.section.hidden = true;
    this.section.innerHTML = `
      <header><div><h2>City Residents</h2><p class="city-view-mode"></p></div><button type="button" class="city-view-fold">Close</button></header>
      <div class="city-view-body">
      <div class="city-view-tools" aria-label="Camera controls">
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
        if (b.dataset.camera === 'reset') this.resetView();
        else this.turnBy(b.dataset.camera === 'left' ? -Math.PI / 5 : Math.PI / 5);
      });
    }
    this.section.addEventListener('click', (event) => {
      const b = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-resident], button[data-action]');
      if (!b) return;
      if (b.dataset.resident) {
        this.setAuto(false);
        const next = this.selected === b.dataset.resident ? null : b.dataset.resident;
        if (next) { this.setOut(); this.follow(next); } else this.selected = null;
        this.render(actions);
        this.list.querySelector<HTMLButtonElement>(`[data-resident="${CSS.escape(b.dataset.resident)}"]`)?.focus();
        return;
      }
      if (this.rewindAt !== null) return;
      const resident = this.roster.find((r) => r.id === this.selected);
      if (resident && b.dataset.action === 'meet') actions.meet(resident);
      if (resident && b.dataset.action === 'details') actions.details(resident, !event.detail);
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
      if (this.rest !== tilt) { this.rest = tilt; if (!this.fronting) { this.incline = tilt; this.homing = null; } }
      if (!prefs.tourAgents && this.touring) {
        this.selected = this.tourPick = null;
        if (this.tourFrom) this.returnTo(this.tourFrom, this.rate);
      }
    });
    this.card.hidden = true;
    this.card.addEventListener('click', (event) => {
      const b = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-map]');
      const spot = this.spot;
      if (!b || !spot || this.diving) return;
      actions.dropIn(spot);
    });
    // Typing in the card is not driving the map.
    for (const type of ['keydown', 'keyup', 'keypress', 'wheel', 'pointerdown'] as const) this.card.addEventListener(type, (event) => { this.idle = 0; event.stopPropagation(); });
    this.hint = document.createElement('p');
    this.hint.className = 'city-map-hint';
    this.hint.hidden = true;
    this.sayHow();
    host.append(this.card, this.hint);
    // Someone at the controls, anywhere in the window (a window over the map counts): the camera does not leave by itself.
    for (const type of ['pointerdown', 'pointermove', 'keydown', 'wheel'] as const) {
      window.addEventListener(type, () => { this.quiet = 0; }, { capture: true, passive: true });
    }

    // The map reads the hand itself: one finger or the left button drags the ground, two fingers move and zoom it, the wheel of
    // a mouse zooms, the right button (or Shift) turns the view. A click that didn't drag picks a place.
    this.pad = trackpad({
      on: () => this.active,
      // (Safari tells a pinch on the glass as well. There the pointers below are what is read.)
      hold: () => { if (!this.pointers.size) this.hold(); },
      pinch: (by, x, y) => { if (!this.pointers.size) this.pinch(by, x, y, PAD); },
      move: (dx, dy, far) => { this.idle = 0; this.slide(dx, dy, far, window.innerWidth / 2, window.innerHeight / 2); },
      wheel: (event) => { this.idle = 0; if (!this.diving) this.zoomBy(wheelZoom(event), event.clientX, event.clientY); },
      other: () => this.sayHow(),
    });
    // What lies on the map is no hole in it. (The list of residents scrolls by itself. A pinch over it is the map's, or it would zoom the page.)
    for (const el of [canvas, this.card]) this.pad.feel(el);
    this.pad.feel(this.section, true);
    canvas.addEventListener('contextmenu', (event) => { if (this.active) event.preventDefault(); });
    window.addEventListener('pointerdown', (event) => { this.presses = [...this.presses.slice(-1), { x: event.clientX, y: event.clientY, at: event.timeStamp, city: event.target === canvas }]; this.clicks = 1; }, { capture: true, passive: true });
    canvas.addEventListener('mousedown', (event) => { this.clicks = event.detail; });
    canvas.addEventListener('pointerdown', (event) => {
      if (!this.active || this.diving) return;
      this.idle = 0;
      this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      // Keep the drag when the pointer leaves the window (a pointer that is already gone can't be held).
      try { canvas.setPointerCapture(event.pointerId); } catch { /* released before we got here */ }
      this.press = this.pointers.size === 1
        ? { x: event.clientX, y: event.clientY, at: event.timeStamp, moved: false, orbit: event.button === 2 || event.shiftKey, slack: SLACK }
        : null;
      if (this.pointers.size === 2) { Object.assign(this.grip, between(this.pointers.values())); this.hold(); }
    });
    canvas.addEventListener('pointermove', (event) => {
      // A pointer moving over the map is someone about to pick something: the view holds still for them.
      if (this.active) this.idle = Math.min(this.idle, IDLE_AFTER - 8);
      if (this.active && !this.pointers.size && event.pointerType !== 'touch') this.hover(event.clientX, event.clientY);
      const last = this.pointers.get(event.pointerId);
      if (!this.active || !last) return;
      const dx = event.clientX - last.x, dy = event.clientY - last.y, was = this.pointers.size > 1 ? between(this.pointers.values()) : null;
      last.x = event.clientX; last.y = event.clientY;
      if (was) {
        // What was between them stays between them, however they go.
        const now = between(this.pointers.values()), far = Math.hypot(now.x - this.grip.x, now.y - this.grip.y);
        this.pinch(now.apart / was.apart, was.x, was.y, GLASS);
        // (Where the ends of the city hold the view, fingers that only stray do not give up the spot it came from.)
        if (far > STRAY || !this.heldAt(this.distance)) this.slide(now.x - was.x, now.y - was.y, far, now.x, now.y);
        return;
      }
      const press = this.press;
      if (!press) return;
      if (!press.moved && Math.hypot(event.clientX - press.x, event.clientY - press.y) < press.slack) return;
      press.moved = true;
      if (press.orbit) {
        this.turnBy(-dx * .006);
        // Looking straight down from far up there is nothing to tilt.
        this.incline = THREE.MathUtils.clamp(this.incline + dy * .004 * (1 - flatness(this.distance)), .5, 1.45);
      } else this.drag(dx, dy, event.clientX, event.clientY);
    });
    const release = (event: PointerEvent) => {
      if (!this.pointers.delete(event.pointerId)) return;
      const press = this.press, [left] = this.pointers.values();
      // One of two fingers went up: the other moves the map on from where it is, and is no press on what is under it.
      this.press = left ? { ...left, at: -Infinity, moved: false, orbit: false, slack: this.selected ? REST : SLACK } : null;
      if (!this.active || !press || press.moved || press.orbit || event.type !== 'pointerup') return;
      // (By when it happened, and not by when this page came to it: a busy moment makes no press a long one.)
      if (event.timeStamp - press.at >= 450 || this.echo(event)) return;
      if (event.pointerType !== 'mouse') swallowClick();
      this.pick(event.clientX, event.clientY);
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('pointerleave', () => { if (this.active) actions.over?.(null); });
    canvas.addEventListener('dblclick', (event) => {
      if (!this.active || this.diving || this.echo(event)) return;
      // From very far up there is no street to land in yet: closer first.
      if (this.farOut) { if (!this.overview!.onPin(event.clientX, event.clientY)) this.zoomBy(.4, event.clientX, event.clientY); return; }
      const spot = this.spotAt(event.clientX, event.clientY);
      if (spot) actions.dropIn(spot);
    });
    window.addEventListener('keydown', (event) => { if (this.active && event.key === 'Escape' && !event.defaultPrevented && (actions.free?.(event) ?? true)) this.stepBack(); });
    this.actions = actions;
  }
  private readonly actions: ViewActions;
  /** The last two presses, each on the city itself or on something that lies over it, and which one of some quick clicks of the mouse the last one is. */
  private presses: { x: number; y: number; at: number; city: boolean }[] = [];
  private clicks = 1;
  /** The second half of a double click on something that went away with the first one (a cross, a button of a menu) is no press on what was under it. */
  private echo(event: MouseEvent) {
    const [first, second] = this.presses;
    return !!second && !first.city && Math.hypot(event.clientX - first.x, event.clientY - first.y) < 12 && (event.type === 'dblclick' || this.clicks > 1 || event.timeStamp - first.at < 700);
  }

  /** The way the map camera faces, as a walking direction (for landing the way you were looking). */
  get heading() { return this.turn + Math.PI; }
  /** The way the map is turned on the screen: as you turned it, and north up when most of the city is on it. */
  private get turn() { return THREE.MathUtils.lerp(this.azimuth, this.north, northness(this.distance)); }
  /** Far enough up that the flat map is what you see. */
  get farOut() { return !!this.overview && this.overview.shown > .5; }
  /**
   * What the city streams in around: the middle of the view, held to the city. From higher up it follows on a leash and
   * from very far up it stays put, so however far the map is zoomed or dragged, no more of the city is asked for.
   */
  get focus() {
    const b = this.bounds, c = this.center, at = this.lead;
    const x = b ? THREE.MathUtils.clamp(c.x, b.x0 - 600, b.x1 + 600) : c.x, z = b ? THREE.MathUtils.clamp(c.z, b.z0 - 600, b.z1 + 600) : c.z;
    const dx = x - at.x, dz = z - at.z, off = Math.hypot(dx, dz);
    const leash = THREE.MathUtils.clamp((this.distance - TILTED) * .25, 0, 800);
    if (!this.streaming || (off > leash && !(this.farOut && b))) { const k = this.streaming ? 1 - leash / off : 1; at.x += dx * k; at.z += dz * k; }
    this.streaming = true;
    at.y = c.y;
    return at;
  }
  /** How far around `focus` the city is streamed in, in meters (main.ts asks the world). */
  streamed = 3200;
  /** The part of the 3D city that is seen whole from far up. The rest of it is in haze (atmosphere.ts), and under the flat map. */
  private get clearing() { return clearing(this.focus, this.bounds, this.streamed); }
  /** That haze: how thick it is, and around what. Where the flat map lies around the city already there is none, but at a tile that is missing. */
  get edge() {
    return { ...this.clearing, share: (1 - this.ride) * hazeShare(this.distance), far: 1 - (this.overview?.around ?? 0) };
  }
  private words = true;
  /** Near enough that the cards of the buildings have room beside each other. (Once they are there they stay a little farther out, so that they do not come and go.) */
  get telling() { return this.active && (this.words = this.grain < (this.words ? 1.3 : 1.15)); }
  /** So far up that the tags on the map have to be short and few. */
  get high() { return this.active && this.distance > BRIEF; }
  /** How many of them the city has room for: it is this wide on the screen. */
  get room() {
    const b = this.bounds, wide = (b ? Math.max(b.x1 - b.x0, b.z1 - b.z0) : 2 * FAR) / perPixel(this.distance, this.wide, window.innerHeight);
    return THREE.MathUtils.clamp(Math.round(Math.min(wide, window.innerWidth) / 56), 3, 30);
  }
  /** How far from the center there is something to see, in meters. */
  get reach() { return this.distance * 1.15; }
  /** What a pixel is wide down there, in meters, in the middle of the view. */
  get grain() { return perPixel(this.distance, this.wide, window.innerHeight); }
  /** How much the city reads as a model seen from above (0..1): not at all beside an agent in the street, fully once the camera is up. */
  /**
   * How much larger than life the agents are drawn on the map. From far up they keep about the same size on the
   * screen (a figure on a model city, some 30 px tall in the middle of the view), and come down to life size as the camera comes down to them.
   */
  get figure() {
    // (As large as they get in the 3D city. Farther out they shrink with it, or they would stand taller than the island.)
    const d = Math.min(this.distance, FAR);
    return !this.active ? 1 : 1 + Math.max(0, d / 26 - 1) * THREE.MathUtils.smoothstep(d, 70, 220);
  }

  get miniature() { return !this.active ? 0 : (1 - this.ride) * THREE.MathUtils.smoothstep(this.distance, 70, 240); }

  /** The residents list is put away until asked for ("Residents" under the city's name, or "Show the residents", said to the operator). */
  private setFolded(folded: boolean) {
    this.section.hidden = folded || !this.active;
    // (On a phone the small map makes room for it: overlook.css.)
    document.body.classList.toggle('city-roster-open', !this.section.hidden);
  }
  /** Who lives here, what they are doing, the camera that follows them and the city's timeline. `held`: it was asked for with the keyboard, which goes on there. */
  showResidents(held = false) {
    if (!this.active) return false;
    this.setFolded(false);
    this.lastRoster = '';
    if (held) this.section.focus({ preventScroll: true });
    return true;
  }

  /** The height of the clouds, less a margin: up to there the camera keeps its long lens. Past it, it climbs through them, and they make way (`parting`). */
  ceiling = 860;
  /** How far the clouds have made way for the camera (0..1). */
  parting = 0;
  /** Where the city fills the window. The opening view is never farther out than this. */
  private get full() {
    const sky = Math.min(FAR, this.ceiling / Math.max(.3, Math.sin(this.incline)));
    const b = this.bounds;
    if (!b) return sky;
    const lens = Math.tan(THREE.MathUtils.degToRad(this.wide) / 2);
    return Math.max(SNUG, Math.min(sky, (b.x1 - b.x0) / (2 * lens * this.aspect), (b.z1 - b.z0) * Math.sin(this.incline) / (2 * lens)));
  }
  private get aspect() { return window.innerWidth / Math.max(1, window.innerHeight); }
  /** As far out as you can zoom: all of New York in the window. */
  private get out() { return this.overview ? cityDistance(this.overview.city, this.wide, this.aspect) : PARK; }
  /** Give the city an edge (or take it away): the map keeps it in view. */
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
        this.zoom = 76;
      });
      return button;
    });
    this.recentEvents.replaceChildren(...rows);
  }

  /** The view that the start screen lies over: around the building at `at`. `open` is the way in from there. */
  front(at: { x: number; z: number }) {
    this.begin(new THREE.Vector3(at.x, 0, at.z));
    this.fronting = { x: at.x, z: at.z };
    this.incline = START.tilt;
    this.zoom = this.distance = START.far;
    this.beside();
  }
  /** The building is right of the middle there, where the words end, and on a phone above them. */
  private beside() {
    const { x, z } = this.fronting!, turn = this.azimuth, narrow = window.innerWidth <= 700, m = perPixel(this.distance, this.wide, window.innerHeight);
    const across = narrow ? 0 : window.innerWidth * START.right * m, down = (narrow ? .2 : START.up) * window.innerHeight * m / Math.sin(this.incline);
    this.goal.set(x - Math.cos(turn) * across + Math.sin(turn) * down, this.goal.y, z + Math.sin(turn) * across + Math.cos(turn) * down);
    this.center.x = this.goal.x; this.center.z = this.goal.z;
  }

  /**
   * Open the map on `home` (you, in the middle), far enough out to see everything within `reach` meters, or every one of `spots`.
   * The camera rises out of the street you were standing in, or glides there from where the start screen had it.
   */
  open(home: THREE.Vector3, reach = 0, spots: readonly THREE.Vector3[] = []) {
    const from = this.fronting && { turn: this.azimuth, tilt: this.incline, distance: this.distance, x: this.center.x, z: this.center.z };
    this.begin(home, reach, spots);
    if (from && STILL.matches) this.distance = this.fit;
    else if (from) {
      const turn = TURN - from.turn;
      this.azimuth = from.turn;
      this.incline = from.tilt;
      this.distance = from.distance;
      this.center.x = from.x; this.center.z = from.z;
      this.rate = 2;
      this.homing = { turn: Math.atan2(Math.sin(turn), Math.cos(turn)), tilt: this.rest - from.tilt, pace: this.rate };
    }
    this.way = 4;
    this.bound = this.zoom;
    const seen = Number(localStorage.getItem(HINT_KEY)) || 0;
    if (seen < 4) {
      localStorage.setItem(HINT_KEY, String(seen + 1));
      this.hint.hidden = false;
      this.sayHow();
      setTimeout(() => { this.hint.hidden = true; }, 9000);
    }
  }
  private begin(home: THREE.Vector3, reach = 0, spots: readonly THREE.Vector3[] = []) {
    this.fronting = null;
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
    this.north = 0;
    this.homing = null;
    this.handTurned = false;
    this.wideAt = null;
    this.incline = this.rest;
    this.frame(home, reach, spots);
    this.idle = this.swayed = 0;
    this.quiet = 0;
    this.before = null;
    this.tourPick = null;
    this.tourLeft = 0;
    this.distance = Math.min(this.fit, 46);
    this.eye = this.distance;
    this.origin.copy(this.goal);
    this.center.copy(this.goal);
    this.streaming = false;
    this.way = 0;
    this.streetClip ??= { near: this.camera.near, far: this.camera.far };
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
  }

  /** The city's agents arrived after the map opened: put them in the middle, unless the view has been moved since. */
  reframe(home: THREE.Vector3, reach: number, spots: readonly THREE.Vector3[] = []) {
    if (!this.active || this.selected || this.spot || this.diving || this.zoom !== this.fit || this.goal.distanceTo(this.origin) > 1) return;
    this.frame(home, reach, spots);
    this.origin.copy(this.goal);
    this.rate = 2;
  }
  /** Where the opening view looks, and from how far. */
  private frame(home: THREE.Vector3, reach: number, spots: readonly THREE.Vector3[]) {
    this.goal.copy(home);
    this.fit = Math.min(THREE.MathUtils.clamp(reach * 1.3, SNUG, WATCH), this.full);
    this.limit = THREE.MathUtils.clamp(reach * 1.6, 900, 4000);
    if (spots.length > 1) {
      const width = window.innerWidth, height = window.innerHeight, narrow = width <= 700, ground = this.world.groundY(home.x, home.z);
      const at = takeIn(spots.map((p) => ({ x: p.x, y: p.y - ground, z: p.z })), { incline: this.rest, azimuth: TURN, north: 0, ceiling: this.ceiling }, narrow ? TIGHT : ROOM, { wide: this.wide, width, height }, SNUG, Math.min(narrow ? NARROW : WHOLE, this.full));
      this.goal.x = at.x; this.goal.z = at.z;
      this.fit = at.distance;
    }
    this.zoom = this.fit;
    this.frameGoal();
  }

  close() {
    if (!this.active) return;
    this.active = false;
    this.fronting = null;
    this.way = 0;
    this.swaying = false;
    // The street camera gets its own lens back.
    this.camera.fov = this.wide;
    if (this.streetClip) Object.assign(this.camera, this.streetClip);
    this.streetClip = null;
    this.camera.updateProjectionMatrix();
    this.overview?.hide();
    this.parting = 0;
    this.input.allowPointerLock = true;
    this.input.consumeMouse();
    this.section.hidden = true;
    document.body.classList.remove('city-roster-open');
    this.hint.hidden = true;
    this.pickNothing();
    this.actions.over?.(null);
    this.pointers.clear();
    this.press = null;
    this.diving?.resolve();
    this.diving = null;
    this.live();
    this.setAuto(false);
    this.canvas.style.touchAction = '';
    this.canvas.style.cursor = '';
    this.tourPick = null;
    document.body.classList.remove('overlooking-city', 'city-far');
  }

  /**
   * Back to the view this city's map opened on: its place, height, turn and tilt, from however far out, and off anyone
   * you follow. It never leaves for another city.
   */
  resetView() {
    if (!this.active || this.diving) return;
    this.idle = this.quiet = this.swayed = 0;
    this.before = null;
    this.pad.rest();
    this.selected = this.tourPick = null;
    this.setAuto(false);
    this.pickNothing();
    this.actions.elsewhere?.();
    this.goal.y = this.origin.y;
    this.returnTo({ x: this.origin.x, z: this.origin.z, zoom: this.fit, turn: TURN, tilt: this.rest, hand: false }, 4);
    this.lastRoster = '';
    this.render(this.actions);
  }
  /** The view goes to a building, or along with somebody. */
  private setOut() {
    // (On its own tour of the agents the camera has a place to go back to already.)
    if (this.touring) this.before = this.tourFrom; else this.before ??= this.view();
  }
  /** The view as it is, or as it is going to be once it has settled. */
  private view(): View {
    return { x: this.goal.x, z: this.goal.z, zoom: this.zoom, turn: this.azimuth + (this.homing?.turn ?? 0), tilt: this.incline + (this.homing?.tilt ?? 0), hand: this.handTurned };
  }
  /** Back to a view: over that spot, as far away, and turned and tilted as it was. (Riding along with somebody turns it.) */
  private returnTo(to: View, rate: number) {
    this.goal.x = to.x; this.goal.z = to.z;
    this.zoom = to.zoom;
    this.rate = rate;
    this.handTurned = to.hand;
    const turn = to.turn - this.azimuth;
    this.homing = { turn: Math.atan2(Math.sin(turn), Math.cos(turn)), tilt: to.tilt - this.incline, pace: rate };
    // Asked for less motion: it is simply there.
    if (STILL.matches) {
      this.azimuth += this.homing.turn;
      this.incline += this.homing.tilt;
      this.homing = null;
      this.distance = this.zoom;
      this.center.copy(this.goal);
    }
  }
  /** And it is over there: back to where it was before that. `unseen`: what there is to say over the roofs waits until it is there, and is then as it was. */
  comeBack(unseen = false) {
    const to = this.before;
    this.before = null;
    if (!to || !this.active || this.diving) return;
    this.idle = this.quiet = 0;
    this.selected = this.tourPick = null;
    this.setAuto(false);
    this.returnTo(to, 3);
    this.lastRoster = '';
    if (unseen) { this.way = 2; this.bound = this.zoom; }
  }
  /** Escape goes one step back: the card over a place, then where the view went to (also by itself, on its tour), then to the view the map opened on. */
  private stepBack() {
    if (this.touring) this.before = this.tourFrom;
    if (this.spot) this.pickNothing(); else if (this.before) this.comeBack(); else if (this.moved) this.resetView();
  }
  /**
   * Has the view been moved away from the one the map opened on? (On its own tour of the agents the camera goes back by itself.
   * It waits where it is for as long as somebody is at the controls, and for them that is a view to go back from.)
   */
  get moved() {
    if (this.touring) return this.quiet < TOUR_AFTER;
    return this.selected !== null || this.handTurned || Math.abs(Math.log(this.zoom / this.fit)) > .02 || Math.hypot(this.goal.x - this.origin.x, this.goal.z - this.origin.z) > this.fit * .02;
  }

  /** One step closer (1) or farther out (-1), about the middle of the view. */
  zoomStep(way: 1 | -1) {
    if (!this.active || this.diving) return;
    this.idle = 0;
    this.zoomBy(way > 0 ? 1 / STEP : STEP);
  }

  private turnBy(by: number) {
    this.azimuth += by;
    this.turned = 0;
    this.handTurned = true;
    this.homing = null;
  }

  /** The line of help, in the words of the hand that is on the map. */
  private sayHow() {
    this.hint.textContent = `Drag to move · ${zoomWords()} · ${matchMedia('(pointer: coarse)').matches ? 'Tap' : 'Click'} a building to look inside`;
  }
  private get closest() { return this.selected && this.wasOut ? RIDE_NEAR : NEAR; }

  /** Glide to a spot in the city (a project picked in a list, say) without leaving the map. */
  focusOn(point: THREE.Vector3, zoom = 150) {
    if (!this.active) return;
    this.idle = 0;
    this.before = null;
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

  /** Pick an agent to watch: down beside them when they are out on the street, over their building when they are inside. */
  private follow(id: string) {
    this.selected = id;
    this.tourPick = null;
    const out = this.outdoors(this.roster.find((r) => r.id === id));
    this.homing = null;
    this.zoom = out ? RIDE : INSIDE;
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
    if (!prefs.tourAgents || STILL.matches || this.auto || this.diving || this.spot || this.rewindAt !== null || this.pointers.size
      || (this.selected !== null && !mine) || this.quiet < TOUR_AFTER) return;
    this.tourLeft -= dt;
    if (mine) {
      if (this.tourLeft > 0 && this.outdoors(this.roster.find((r) => r.id === this.selected))) return;
      // Back up to the city.
      this.selected = null;
      this.tourPick = null;
      this.returnTo(this.tourFrom!, 1.3);
      this.tourLeft = TOUR_REST;
      return;
    }
    // Only from the whole city: a view you moved in on, or zoomed out to, is left as you put it.
    if (this.tourLeft > 0 || this.zoom < this.fit * .9 || this.zoom > this.fit * 1.1) return;
    const out = this.roster.filter((r) => this.outdoors(r));
    if (!out.length) { this.tourLeft = 2; return; }
    const next = out[this.tourNext++ % out.length];
    this.tourFrom = this.view();
    this.follow(next.id);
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

  /**
   * Zoom by a factor, keeping the ground under the cursor (when given) where it is on screen. Worked out from where the
   * view is heading, not from the frame it is in on the way there: so out and back in over one spot ends where it began.
   * True when that is toward where you started, over its name on the flat map.
   */
  private zoomBy(multiplier: number, clientX?: number, clientY?: number) {
    const from = this.zoom, next = THREE.MathUtils.clamp(from * multiplier, this.closest, this.out);
    if (next === from) return false;
    this.zoom = next;
    this.rate = 7;
    if (this.selected) return false;
    this.before = null;
    const pointer = clientX !== undefined && clientY !== undefined ? { x: clientX, y: clientY } : null;
    // Far out the ends of the city hold the view, and it is not over the spot it is heading for. Closer again over the
    // spot you came from, it goes back there. Over another one it goes to that, and over the name of the pin to the opening view.
    const home = next < from && !!pointer && this.farOut && this.overview!.onPin(pointer.x, pointer.y);
    const held = this.heldAt(from);
    if (next < from && held && pointer && !(this.wideAt && Math.hypot(pointer.x - this.wideAt.x, pointer.y - this.wideAt.y) < STRAY)) { this.goal.x = held.x; this.goal.z = held.z; }
    if (held || next > from) this.wideAt = pointer;
    if (clientX !== undefined && clientY !== undefined) {
      const a = this.ground(this.stand(from), clientX, clientY), b = a && this.ground(this.stand(next), clientX, clientY);
      if (a && home) { this.goal.x = this.origin.x - a.x; this.goal.z = this.origin.z - a.z; }
      if (a && b) { this.goal.x += a.x - b.x; this.goal.z += a.z - b.z; }
    }
    this.clampGoal();
    return home;
  }
  /** Two fingers take hold of the view where it is seen: what was left of a glide, or of the way back to the opening view, ends there. */
  private hold() {
    if (this.diving) return;
    if (this.homing) { this.homing = null; this.handTurned = true; }
    if (!this.selected) { this.goal.x = this.center.x; this.goal.z = this.center.z; }
    this.zoom = THREE.MathUtils.clamp(this.distance / this.roomy, this.closest, this.out);
  }
  /** They are `by` times as far apart as they were a moment ago, around a spot of the window. The view goes with them at once. */
  private pinch(by: number, x: number, y: number, haste: number) {
    if (this.diving) return;
    this.idle = this.quiet = 0;
    const from = this.zoom, left = { x: this.center.x - this.goal.x, z: this.center.z - this.goal.z };
    const home = this.zoomBy(pinched(from, by, haste) / from, x, y);
    this.distance *= this.zoom / from;
    // (Over the name of the pin it glides there meanwhile.)
    if (!this.selected && !home) { this.center.x = this.goal.x + left.x; this.center.z = this.goal.z + left.z; }
  }
  /** Two fingers moved the map, `far` pixels in all by now, and hold it at a spot of the window. */
  private slide(dx: number, dy: number, far: number, x: number, y: number) {
    if (!this.diving && !(this.selected && far < REST)) this.drag(dx, dy, x, y);
  }
  /** How the camera stands at a distance, the way the view is turned and tilted now. */
  private stand(distance: number, incline = this.incline, ride = 0) {
    return standAt(distance, { incline, azimuth: this.azimuth, north: this.north, ceiling: this.ceiling }, ride);
  }
  /** The ground under a spot of the window when the camera stands so, measured from the middle of the view. */
  private ground(stand: Stand, clientX: number, clientY: number) {
    const box = this.canvas.getBoundingClientRect();
    return groundUnder(stand, ((clientX - box.left) / box.width) * 2 - 1, 1 - ((clientY - box.top) / box.height) * 2, this.wide, this.aspect);
  }

  /** What the middle of the window is over when the view is at a spot: far out the ends of the city hold it back (overview.ts). */
  private framed(at: { x: number; z: number }, distance: number) {
    return this.overview && distance > PARK ? this.overview.framed(at, distance, this.wide) : { x: at.x, z: at.z };
  }
  /** The same for the spot it is heading for, when that is not where it is: null as long as nothing holds it back. */
  private heldAt(distance: number) {
    const at = this.framed(this.goal, distance);
    return Math.hypot(at.x - this.goal.x, at.z - this.goal.z) > distance * .001 ? at : null;
  }
  /** Move the view by so many meters, and not past the ends of the city. */
  private move(dx: number, dz: number) {
    const d = this.distance, { x, z } = this.goal, from = this.framed(this.goal, d), to = this.framed({ x: from.x + dx, z: from.z + dz }, d);
    // (One way there may be nothing more to see: that way it stays over its spot.)
    if (Math.abs(to.x - from.x) > d * 1e-6) this.goal.x = to.x;
    if (Math.abs(to.z - from.z) > d * 1e-6) this.goal.z = to.z;
    this.clampGoal();
    // At once, one to one: no glide while the ground is held. (One that was under way goes on from there, and nothing jumps to its end.)
    this.center.x += this.goal.x - x; this.center.z += this.goal.z - z;
  }

  /** Drag the ground by a number of screen pixels, up to a spot of the window: what was under the hand stays under it. */
  private drag(dx: number, dy: number, clientX: number, clientY: number) {
    if (!dx && !dy) return;
    if (this.auto) this.setAuto(false);
    this.selected = this.before = null;
    const stand = this.stand(this.distance), a = this.ground(stand, clientX - dx, clientY - dy), b = a && this.ground(stand, clientX, clientY);
    if (a && b) { this.move(a.x - b.x, a.z - b.z); return; }
    // Near the horizon a pixel is a whole neighborhood: there it goes by the measure of the middle of the view.
    const perPixel = 2 * this.distance * Math.tan(THREE.MathUtils.degToRad(this.wide) / 2) / Math.max(1, window.innerHeight);
    const { incline, turn } = stand;
    const across = -dx * perPixel, along = dy * perPixel / Math.max(.35, Math.sin(incline));
    this.move(across * Math.cos(turn) - along * Math.sin(turn), -across * Math.sin(turn) - along * Math.cos(turn));
  }

  /** The view stays over the city, and farther out anywhere that keeps the city in the window. */
  private clampGoal() { this.keep(this.goal, this.zoom); }
  private keep(at: THREE.Vector3, distance: number) {
    const view = { fit: this.fit, turn: this.stand(distance).turn, wide: this.wide, aspect: this.aspect };
    if (this.bounds) {
      const box = keepInView(at, this.bounds, distance, view), to = this.within && distance <= FAR ? this.within(box.x, box.z) : box;
      at.x = to.x; at.z = to.z; return;
    }
    const dx = at.x - this.origin.x, dz = at.z - this.origin.z;
    const ratio = Math.hypot(dx, dz) / (this.limit + Math.max(0, distance - this.fit) * .5);
    if (ratio > 1) at.set(this.origin.x + dx / ratio, at.y, this.origin.z + dz / ratio);
  }
  /** The same for the pin. */
  private keepPin(at: THREE.Vector3, distance: number) {
    const to = pinInView(at, this.origin, distance, { turn: this.stand(distance).turn, wide: this.wide, width: window.innerWidth, height: window.innerHeight });
    at.x = to.x; at.z = to.z;
  }
  /**
   * Turned, or in a window of another shape, a view that is off to one side of the city can lose it. It slides along then,
   * just as far as it has to, and from up where it looks straight down in every frame on the way: some of the city stays
   * in the window, and so does its pin. (Over one end of a city larger than the window the pin may have been out of it: a
   * turn does not pull the view over there.) `free`: it is not on its way to a spot of its own, someone it follows or a street.
   * Panned or zoomed, it goes where it always did. In all of New York (`within`) the pin does not pull: on the way in to
   * Rockaway the map turns, and the view stays over Rockaway.
   */
  private keepCity(free: boolean) {
    const last = this.last, turn = this.stand(this.distance).turn, width = window.innerWidth, height = window.innerHeight, o = this.origin, b = this.bounds;
    const other = turn !== last.turn || width !== last.width || height !== last.height;
    // (On its way out to where the map is north up, it is going to a spot that is right for the map as it will be turned there.)
    if (free && (other || turn !== this.stand(this.zoom).turn)) {
      // (As close as the opening view it is over the city itself, whichever way it is turned.)
      if (other && this.zoom > this.fit) {
        const reach = b ? Math.max(o.x - b.x0, b.x1 - o.x, o.z - b.z0, b.z1 - o.z) : 0;
        this.clampGoal();
        if (this.overview && !this.within && (last.pin || reach < (Math.min(width, height) / 2 - PIN_ROOM) * perPixel(this.zoom, this.wide, height))) this.keepPin(this.goal, this.zoom);
      }
      const share = flatness(this.distance);
      if (share) {
        const at = this.v.copy(this.center);
        this.keep(at, this.distance);
        if (this.overview && !this.within && last.pin) this.keepPin(at, this.distance);
        this.center.x += (at.x - this.center.x) * share; this.center.z += (at.z - this.center.z) * share;
      }
    }
    const dx = o.x - this.center.x, dz = o.z - this.center.z, c = Math.cos(turn), s = Math.sin(turn), m = perPixel(this.distance, this.wide, height);
    last.turn = turn; last.width = width; last.height = height;
    last.pin = Math.abs(dx * c - dz * s) <= m * width / 2 && Math.abs(dx * s + dz * c) <= m * height / 2;
  }
  /** The opening view is farther inside the edge, so all of it is city. */
  private frameGoal() {
    const b = this.bounds;
    if (!b) { this.clampGoal(); return; }
    const inset = this.fit * .5, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    const hx = Math.max(20, (b.x1 - b.x0) / 2 - inset), hz = Math.max(20, (b.z1 - b.z0) / 2 - inset);
    this.goal.x = THREE.MathUtils.clamp(this.goal.x, cx - hx, cx + hx);
    this.goal.z = THREE.MathUtils.clamp(this.goal.z, cz - hz, cz + hz);
  }

  private aim(clientX: number, clientY: number) {
    const box = this.canvas.getBoundingClientRect();
    this.v.set(((clientX - box.left) / box.width) * 2 - 1, -((clientY - box.top) / box.height) * 2 + 1, .5);
    this.ray.setFromCamera(new THREE.Vector2(this.v.x, this.v.y), this.camera);
    return this.ray.ray;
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
      side.set(site.center.x + Math.cos(this.turn) * radius, site.top.y, site.center.z - Math.sin(this.turn) * radius);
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
    // From high up the walk starts over the highest towers, and goes on to the ground however far that is.
    const start = Math.max(4, (ray.origin.y - this.center.y - 900) / -ray.direction.y);
    for (let t = start; t < start + 6000; t += Math.max(1.5, (t - start) * .006)) {
      p.copy(ray.origin).addScaledVector(ray.direction, t);
      const ground = this.world.groundY(p.x, p.z);
      if (p.y <= Math.max(ground, this.world.colliders.topBelow(p.x, p.z, p.y + 3))) return { point: p.setY(Math.max(ground, p.y)), site: null };
    }
    return null;
  }

  /** What is under the mouse: something to press, and it says its name. */
  private hover(clientX: number, clientY: number) {
    if (this.farOut) { this.canvas.style.cursor = this.overview!.onPin(clientX, clientY) ? 'pointer' : ''; return; }
    const what = this.pressable(clientX, clientY);
    this.canvas.style.cursor = what ? 'pointer' : '';
    this.actions.over?.(what);
  }
  /** Somebody or a building of yours under a screen position: their tag, else their figure, else the building itself. */
  private pressable(clientX: number, clientY: number): { site: Site } | { agent: string } | null {
    if (this.rewindAt !== null) return null;
    const tag = this.actions.tag?.(clientX, clientY);
    if (tag) return tag;
    const agent = this.agentAt(clientX, clientY);
    if (agent) return { agent };
    const site = this.buildingAt(clientX, clientY);
    return site && { site };
  }

  /** The agent whose figure is under a screen position (from far up it is drawn larger than life). */
  private agentAt(clientX: number, clientY: number) {
    if (this.rewindAt !== null) return null;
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
    // On the flat map there is one thing to pick: the pin, and it is the way back to where you started.
    if (this.farOut) { if (this.overview!.onPin(clientX, clientY)) this.resetView(); return; }
    const what = this.pressable(clientX, clientY);
    // An agent out on the street: follow them, as picking them from the list does.
    if (what && 'agent' in what) {
      this.pickNothing();
      this.setAuto(false);
      if (this.roster.some((r) => r.id === what.agent)) { this.setOut(); this.follow(what.agent); }
      this.lastRoster = '';
      this.actions.picked?.(what.agent);
      return;
    }
    const spot = what ? { point: what.site.top.clone(), site: what.site } : this.spotAt(clientX, clientY);
    if (!spot || spot.site && this.actions.open?.(spot.site)) { this.pickNothing(); return; }
    this.openSpot(spot);
  }

  /** Bring a project's building into view and open it, as picking it on the map does (from the list of projects). */
  showSite(site: Site) {
    if (!this.active) return;
    // Far enough out that the roof is on screen: the camera looks at the foot of the building, and a tower's top would otherwise be above the view.
    const tall = Math.max(0, site.top.y - site.door.y);
    const lean = Math.sin(this.incline) + Math.cos(this.incline) * Math.tan(THREE.MathUtils.degToRad(this.wide) * .31 - this.incline);
    const whole = lean > .08 ? tall / lean : tall * 3;
    this.focusOn(site.top, Math.min(this.full, Math.max(THREE.MathUtils.clamp(this.zoom, 110, 210), whole)));
    this.lastRoster = '';
    this.openSpot({ point: site.top.clone(), site });
  }

  /** Behind the start screen, on its way to the view the city opens on, or on its way back from a building: what there is to say over the roofs waits until it is as good as there. */
  get arriving() { return !!this.fronting || this.way > 0; }
  /** Whether the one followed was chosen by the camera itself (the tour of a city left alone), not by you. */
  get touring() { return this.selected !== null && this.selected === this.tourPick; }
  /** How much of the right edge of the screen is taken by the list of projects, in pixels: the card keeps out of it. */
  rightInset = 0;

  /** Follow someone through the city from outside the map's own list (the projects board). */
  watch(id: string) {
    if (!this.active || this.rewindAt !== null || !this.roster.some((r) => r.id === id)) return;
    this.pickNothing();
    this.setAuto(false);
    this.setOut();
    this.follow(id);
    this.lastRoster = '';
  }

  /** Glide to one building and stay over it: near enough to know it by, far enough to see where it stands. (`comeBack` ends that.) */
  visit(point: { x: number; z: number }, height = 30) {
    if (!this.active || this.diving) return;
    this.setOut();
    this.pickNothing();
    this.setAuto(false);
    this.selected = this.tourPick = null;
    this.homing = null;
    this.pad.rest();
    this.idle = this.quiet = 0;
    this.goal.set(point.x, this.goal.y, point.z);
    this.zoom = THREE.MathUtils.clamp(height * 3.4, 130, 340);
    this.rate = 3;
  }

  /** The card over a place: what it is, and the way in. */
  private openSpot(spot: MapSpot) {
    // It was picked where the view is now: nobody is followed any further, and it does not go back to where it came from.
    this.selected = this.tourPick = this.before = null;
    this.actions.elsewhere?.();
    this.spot = spot;
    const words = this.actions.describe(spot);
    this.card.replaceChildren();
    const title = document.createElement('strong');
    title.textContent = words.title;
    if (words.mark) title.insertAdjacentHTML('afterbegin', words.mark);
    const sub = document.createElement('span');
    sub.dataset.sub = '';
    sub.textContent = words.sub;
    const row = document.createElement('div'), drop = document.createElement('button');
    row.className = 'city-map-card-actions';
    drop.type = 'button';
    drop.dataset.map = 'drop';
    drop.textContent = 'Drop in';
    row.append(drop);
    this.card.append(title, sub, row);
    this.card.hidden = false;
    this.placeCard();
  }

  /** The card keeps up with the place it is about. */
  private refreshCard() {
    const spot = this.spot;
    if (!spot || this.card.hidden) return;
    const sub = this.card.querySelector<HTMLElement>('[data-sub]');
    const words = this.actions.describe(spot);
    if (sub && sub.textContent !== words.sub) sub.textContent = words.sub;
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
    const above = y - tall - 18 > 70, top = above ? y - tall - 18 : Math.min(h - tall - 12, y + 18);
    this.card.style.left = `${x}px`;
    this.card.style.top = `${top}px`;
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
    // Under the start screen nobody is at the controls, and the camera has a turn of its own.
    if (this.fronting) {
      this.idle = this.quiet = 0;
      if (!STILL.matches) this.azimuth += START_TURN * dt;
      this.beside();
    }
    // The map reads its own pointers (see the constructor); what the street camera collected is dropped.
    this.input.consumeMouse();
    const { x, y } = this.input.axes();
    // Nobody at the controls and nothing picked: the view sways a little, so the city is something to watch.
    this.idle = x || y || this.pointers.size ? 0 : this.idle + dt;
    this.swaying = this.idle > IDLE_AFTER && !this.selected && !this.spot && !this.auto && !this.diving && this.rewindAt === null && !STILL.matches;
    if (this.swaying) {
      const at = () => Math.sin(this.swayed / SWAY_TIME * Math.PI * 2), was = at();
      this.swayed += dt * THREE.MathUtils.smoothstep(this.idle, IDLE_AFTER, IDLE_AFTER + 6);
      this.azimuth += (at() - was) * SWAY * (1 - flatness(this.distance));
    }
    if (this.homing) {
      const left = this.homing, k = 1 - Math.exp(-dt * (left.pace ?? 4));
      this.azimuth += left.turn * k; this.incline += left.tilt * k;
      left.turn *= 1 - k; left.tilt *= 1 - k;
      if (Math.abs(left.turn) + Math.abs(left.tilt) < .002) { this.azimuth += left.turn; this.incline += left.tilt; this.homing = null; }
    }
    if (!northness(this.distance)) this.north = Math.round(this.azimuth / (Math.PI * 2)) * Math.PI * 2;
    if ((x || y) && !this.diving) {
      if (this.auto) this.setAuto(false);
      this.selected = this.before = null;
      const speed = dt * Math.max(20, this.distance * .65), turn = this.turn;
      this.move((x * Math.cos(turn) - y * Math.sin(turn)) * speed, (-x * Math.sin(turn) - y * Math.cos(turn)) * speed);
    }
    this.tour(dt);
    const focus = this.roster.find((r) => r.id === this.selected);
    const tau = 1 - Math.exp(-dt * this.rate);
    // The one you picked steps inside: the camera lifts to their building, to see its lights. Out again: back down beside them.
    const out = this.outdoors(focus);
    if (focus && out !== this.wasOut && !this.auto) {
      // (Not when you have zoomed out from them meanwhile: that is where you want to be.)
      if (out) { if (this.zoom <= INSIDE * 1.05) this.zoom = this.rideZoom; }
      else if (this.zoom < RIDE_FAR) { this.rideZoom = this.zoom; this.zoom = INSIDE; }
      this.rate = 2.4;
    }
    this.wasOut = out;
    const riding = out && this.zoom <= RIDE_FAR;
    if (!riding && this.zoom < NEAR) { this.zoom = focus ? INSIDE : 64; this.rate = 3; }
    // Going to see someone by itself, the camera stays up over the roofs until it is nearly with them.
    const coming = !!focus && this.tourPick !== null;
    this.ride = THREE.MathUtils.damp(this.ride, riding && this.distance < (coming ? RIDE_FAR * 2 : TILTED) ? 1 : 0, 3.5, dt);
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
    }
    // (Asked where the city is loaded: far out, the middle of the view can be past that.)
    const ground = this.focus;
    if (!focus) this.center.y = ground.y = this.world.groundY(ground.x, ground.z) + 8;
    // The window was made another shape: the whole city fits it from elsewhere.
    if (this.zoom > this.out) this.zoom = this.out;
    let wanted = this.zoom * (this.roomy = riding && focus?.driving ? 1.5 : 1);
    // ... and it comes down onto them as it arrives over them, not into the streets on the way there.
    if (coming) wanted = Math.max(wanted, Math.min(this.fit, 2.6 * Math.hypot(this.target.x - this.center.x, this.target.z - this.center.z)));
    this.distance = THREE.MathUtils.lerp(this.distance, wanted, tau);
    this.keepCity(!focus && !this.diving);
    // As good as there: what is left of the way is a few pixels. (Or it goes somewhere else by now, and whoever has a hand on it sees what there is.)
    if (this.way) {
      const left = this.homing ? Math.abs(this.homing.turn) + Math.abs(this.homing.tilt) : 0, near = Math.abs(this.distance - this.zoom) < this.zoom * .015 && Math.hypot(this.goal.x - this.center.x, this.goal.z - this.center.z) < this.zoom * .01;
      this.way = Math.max(0, this.way - dt);
      if (left < .012 && near || x || y || this.pointers.size || this.selected || this.spot || this.diving || this.zoom !== this.bound) this.way = 0;
    }
    // Once a rise or a glide has settled, the camera answers the hand directly again.
    if (!this.diving && Math.abs(this.distance - this.zoom) < this.zoom * .03) this.rate = 7;
    if (this.diving) {
      this.diving.left -= dt;
      const there = Math.hypot(this.goal.x - this.center.x, this.goal.z - this.center.z) < 6 && this.distance < NEAR * 1.5;
      if (there || this.diving.left <= 0) { const done = this.diving; this.diving = null; done.resolve(); }
    }
    // Riding along, the camera comes down to a little above their head and looks at them, not at the ground.
    const tilt = THREE.MathUtils.lerp(this.incline, THREE.MathUtils.lerp(.2, .5, THREE.MathUtils.smoothstep(this.distance, 8, RIDE_FAR)), this.ride);
    // The flat map takes over from the 3D city far up. Once nothing else is seen the 3D camera waits over the city.
    this.overview?.update(dt, { x: this.center.x, z: this.center.z, distance: this.distance, turn: this.turn, wide: this.wide, clearing: this.clearing }, { x: this.origin.x, z: this.origin.z, name: this.placeName });
    if (document.body.classList.contains('city-far') !== this.farOut) { document.body.classList.toggle('city-far', this.farOut); if (this.farOut) this.pickNothing(); }
    const parked = !!this.overview && this.overview.shown >= 1 && this.distance >= PARK, middle = parked ? ground : this.center;
    const near = Math.min(this.distance, PARK);
    const stand = this.stand(near, tilt, this.ride), incline = stand.incline, turn = parked ? stand.turn : this.turn;
    this.eye = stand.eye;
    const fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(this.wide) / 2) * near / this.eye));
    if (Math.abs(this.camera.fov - fov) > .01) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
    // Riding along it never backs into a building: it comes in at once, up over their head instead of into their face, and eases out again.
    const open = this.ride > .5 && focus ? this.openWay(this.center, turn, Math.cos(incline) * this.eye, 1.05, 1.05 + Math.sin(incline) * this.eye) : 1;
    this.rideRoom = open < this.rideRoom ? THREE.MathUtils.damp(this.rideRoom, open, 14, dt) : THREE.MathUtils.damp(this.rideRoom, open, 2, dt);
    const radius = Math.cos(incline) * this.eye * this.rideRoom;
    const xCam = middle.x + Math.sin(turn) * radius;
    const zCam = middle.z + Math.cos(turn) * radius;
    const lift = this.ride * 1.05;
    const eyeY = this.center.y + lift + Math.sin(incline) * this.eye + (1 - this.rideRoom) * this.eye * .45;
    const roof = this.world.colliders.topBelow(xCam, zCam, this.ride > .5 ? eyeY + 1 : Infinity);
    this.eyePosition.set(xCam, Math.max(eyeY, THREE.MathUtils.lerp(roof + 9, Math.max(roof, this.world.groundY(xCam, zCam)) + .6, this.ride)), zCam);
    this.cameraLook.copy(middle);
    this.cameraLook.y += lift;
    this.camera.position.copy(this.eyePosition);
    this.camera.lookAt(this.cameraLook);
    this.camera.updateMatrixWorld();
    this.parting = (1 - this.ride) * throughClouds(this.eyePosition.y - middle.y, this.ceiling);
    this.placeCard();
    this.updateTimer -= dt;
    if (this.updateTimer <= 0) {
      this.updateTimer = .3;
      this.render(this.actions);
      this.refreshCard();
      if (!this.history.hidden) this.updateHistory();
    }
  }

  /** Set how near and how far the camera draws for the height it is at. After the streaming world, which sets them for someone on the ground. */
  clip() {
    if (!this.active) return;
    const c = this.camera, { near, far } = clipFrom(c.position.y - this.center.y, this.eye);
    if (c.near === near && c.far === far) return;
    c.near = near; c.far = far;
    c.updateProjectionMatrix();
  }

  private render(actions: ViewActions) {
    const focused = document.activeElement instanceof HTMLButtonElement
      ? document.activeElement.dataset.resident ?? document.activeElement.dataset.action : null;
    const selected = this.roster.find((r) => r.id === this.selected);
    const awake = this.roster.filter((r) => r.phase !== 'Sleeping').length, called = (r: ResidentInfo) => actions.name?.(r.site) ?? r.site.repo.name;
    const signature = JSON.stringify([this.rewindAt !== null, this.selected, this.roster.map((r) => [r.id, r.phase, r.title, called(r), r.canWalk, r.meetup?.name])]);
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
      location.textContent = `${whereabouts(resident)} · ${resident.meetup?.name ?? (nearHome ? resident.home.name : called(resident))}`;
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
