import * as THREE from 'three';
import type { Input } from '../input.ts';
import type { PlayerWorld } from '../player.ts';
import type { MeetupKind, ResidentInfo } from './residents.ts';
import type { CityTimeline } from './timeline.ts';
import './overlook.css';

interface ViewActions {
  toggle(): void;
  perspective(): void;
  meet(resident: ResidentInfo): void;
  walk(resident: ResidentInfo): void;
  details(resident: ResidentInfo): void;
  inbox(): void;
  meetup(resident: ResidentInfo, kind: MeetupKind): void;
}

export class CityOverlook {
  active = false;
  selected: string | null = null;
  readonly center = new THREE.Vector3();
  private origin = new THREE.Vector3();
  private azimuth = -0.55;
  private incline = 1.19;
  private zoom = 158;
  private distance = 158;
  private updateTimer = 0;
  private lastRoster = '';
  private auto = false;
  private cameraTimer = 0;
  private lastEvent = 0;
  private autoIndex = 0;
  private rewindAt: number | null = null;
  playing = false;
  private readonly inbox: HTMLButtonElement;
  private readonly director: HTMLButtonElement;
  private readonly history: HTMLElement;
  private readonly range: HTMLInputElement;
  private readonly playback: HTMLButtonElement;
  private readonly recentEvents: HTMLElement;
  private eventsSignature = '';
  private readonly section: HTMLElement;
  private readonly launch: HTMLButtonElement;
  private readonly eye: HTMLButtonElement;
  private readonly list: HTMLElement;
  private readonly selectedCard: HTMLElement;
  private readonly mode: HTMLElement;
  private roster: ResidentInfo[] = [];
  private sampledAt: number | null = null;
  private readonly target = new THREE.Vector3();
  private readonly eyePosition = new THREE.Vector3();
  private readonly cameraLook = new THREE.Vector3();

  constructor(private camera: THREE.PerspectiveCamera, canvas: HTMLCanvasElement, private input: Input,
    private world: PlayerWorld, private timeline: CityTimeline, actions: ViewActions) {
    const host = document.getElementById('hud')!;
    const controls = document.createElement('div');
    controls.className = 'city-view-switch';
    this.launch = document.createElement('button');
    this.launch.type = 'button';
    this.launch.className = 'city-view-button';
    this.launch.textContent = 'City view';
    this.launch.setAttribute('aria-pressed', 'false');
    this.launch.addEventListener('click', actions.toggle);
    this.eye = document.createElement('button');
    this.eye.type = 'button';
    this.eye.className = 'city-view-button';
    this.eye.textContent = 'First person';
    this.eye.hidden = true;
    this.eye.addEventListener('click', actions.perspective);
    this.inbox = document.createElement('button');
    this.inbox.type = 'button';
    this.inbox.className = 'city-view-button';
    this.inbox.textContent = 'Inbox';
    this.inbox.addEventListener('click', actions.inbox);
    controls.append(this.eye, this.launch, this.inbox);
    host.append(controls);

    this.section = document.createElement('aside');
    this.section.className = 'city-view-roster';
    this.section.setAttribute('aria-label', 'City residents');
    this.section.hidden = true;
    this.section.innerHTML = `
      <header><h2>City Residents</h2><p class="city-view-mode"></p></header>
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
      <div class="city-view-list"></div>`;
    host.append(this.section);
    this.selectedCard = this.section.querySelector('.city-view-feature')!;
    this.list = this.section.querySelector('.city-view-list')!;
    this.mode = this.section.querySelector('.city-view-mode')!;
    this.director = this.section.querySelector('[data-director]')!;
    this.history = this.section.querySelector('.city-view-history')!;
    this.range = this.history.querySelector('input')!;
    this.playback = this.history.querySelector('[data-play]')!;
    this.recentEvents = this.history.querySelector('.city-view-events')!;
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
    for (const button of this.section.querySelectorAll<HTMLButtonElement>('[data-camera]')) {
      button.addEventListener('click', () => {
        if (button.dataset.camera === 'reset') {
          this.selected = null;
          this.setAuto(false);
          this.center.copy(this.origin);
          this.azimuth = -.55;
          this.incline = 1.19;
          this.zoom = 158;
          this.render(actions);
        } else if (button.dataset.camera === 'left') this.azimuth -= Math.PI / 5;
        else if (button.dataset.camera === 'right') this.azimuth += Math.PI / 5;
        else this.zoomBy(button.dataset.camera === 'in' ? .73 : 1.37);
      });
    }
    this.section.addEventListener('click', (event) => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-resident], button[data-action]');
      if (!button) return;
      if (button.dataset.resident) {
        this.setAuto(false);
        this.selected = this.selected === button.dataset.resident ? null : button.dataset.resident;
        if (this.selected) this.zoom = 76;
        this.render(actions);
        this.list.querySelector<HTMLButtonElement>(`[data-resident="${CSS.escape(button.dataset.resident)}"]`)?.focus();
        return;
      }
      if (this.rewindAt !== null) return;
      const resident = this.roster.find((r) => r.id === this.selected);
      if (resident && button.dataset.action === 'meet') actions.meet(resident);
      if (resident && button.dataset.action === 'details') actions.details(resident);
      if (resident && button.dataset.action === 'walk') actions.walk(resident);
      if (resident && button.dataset.action === 'meetup') {
        const kind = this.selectedCard.querySelector<HTMLSelectElement>('select')?.value;
        if (kind === 'cafe' || kind === 'park' || kind === 'office') actions.meetup(resident, kind);
      }
    });
    canvas.addEventListener('wheel', (event) => {
      if (!this.active) return;
      event.preventDefault();
      this.zoomBy(Math.exp(THREE.MathUtils.clamp(event.deltaY * .002, -.5, .5)));
    }, { passive: false });
    this.actions = actions;
  }
  private readonly actions: ViewActions;

  setAttention(count: number) {
    const label = count ? `Inbox (${count})` : 'Inbox';
    if (this.inbox.textContent !== label) this.inbox.textContent = label;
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

  open(home: THREE.Vector3) {
    this.active = true;
    this.input.allowPointerLock = false;
    this.input.free();
    this.input.consumeMouse();
    this.origin.copy(home);
    this.center.copy(home);
    this.selected = null;
    this.distance = this.zoom = 158;
    this.launch.textContent = 'Street view';
    this.launch.setAttribute('aria-pressed', 'true');
    this.launch.focus({ preventScroll: true });
    this.section.hidden = false;
    this.updateTimer = 0;
    this.lastRoster = '';
    document.body.classList.add('overlooking-city');
  }

  close() {
    if (!this.active) return;
    this.active = false;
    this.input.allowPointerLock = true;
    this.input.consumeMouse();
    this.launch.textContent = 'City view';
    this.launch.setAttribute('aria-pressed', 'false');
    this.section.hidden = true;
    this.live();
    this.setAuto(false);
    document.body.classList.remove('overlooking-city');
  }

  private zoomBy(multiplier: number) { this.zoom = THREE.MathUtils.clamp(this.zoom * multiplier, 33, 360); }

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
      if (next && (next !== this.selected || this.zoom === 158)) {
        this.selected = next;
        this.zoom = 92;
      }
      this.cameraTimer = next ? 7 : 2;
    }
    const mouse = this.input.consumeMouse();
    this.azimuth -= mouse.x * .006;
    this.incline = THREE.MathUtils.clamp(this.incline + mouse.y * .004, .91, 1.45);
    const { x, y } = this.input.axes();
    if (x || y) {
      if (this.auto) this.setAuto(false);
      this.selected = null;
      const speed = dt * Math.max(20, this.distance * .65);
      this.center.x += (x * Math.cos(this.azimuth) - y * Math.sin(this.azimuth)) * speed;
      this.center.z += (-x * Math.sin(this.azimuth) - y * Math.cos(this.azimuth)) * speed;
      const dx = this.center.x - this.origin.x, dz = this.center.z - this.origin.z;
      const ratio = Math.hypot(dx, dz) / 640;
      if (ratio > 1) this.center.set(this.origin.x + dx / ratio, this.center.y, this.origin.z + dz / ratio);
    }
    const focus = this.roster.find((r) => r.id === this.selected);
    const tau = 1 - Math.exp(-dt * 7);
    if (focus) {
      const target = focus.phase === 'Sleeping' ? focus.home.roof : focus.phase === 'At work' || focus.phase === 'Waiting for input'
        ? focus.site.top : focus.position;
      this.target.copy(target);
      this.center.lerp(this.target, tau);
    } else {
      this.center.y = this.world.groundY(this.center.x, this.center.z) + 8;
    }
    this.distance = THREE.MathUtils.lerp(this.distance, this.zoom, tau);
    const radius = Math.cos(this.incline) * this.distance;
    const xCam = this.center.x + Math.sin(this.azimuth) * radius;
    const zCam = this.center.z + Math.cos(this.azimuth) * radius;
    const roof = this.world.colliders.topBelow(xCam, zCam, Infinity);
    this.eyePosition.set(xCam, Math.max(this.center.y + Math.sin(this.incline) * this.distance, roof + 9), zCam);
    this.cameraLook.copy(this.center);
    this.camera.position.copy(this.eyePosition);
    this.camera.lookAt(this.cameraLook);
    this.camera.updateMatrixWorld();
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
