import * as THREE from 'three';
import { esc, type Labels } from '../interact.ts';
import type { Model } from '../vehicles/models.ts';
import { botAccent, makeBot, type Bot } from './bot.ts';
import { hashStr } from './hash.ts';
import { podCarModel, POD_SEAT } from './podcar.ts';
import type { ResidentInfo } from './residents.ts';
import { whereabouts } from './taskBubble.ts';

const windowMs = 180_000;
const frameIntervalMs = 250;
const noteworthy = new Set([
  'Getting a prompt', 'Driving to work', 'Taking a taxi to work', 'At work', 'Waiting for input',
  'Heading home', 'Walking around', 'Sleeping', 'Heading to meet', 'Meeting',
]);

export interface CityEvent {
  id: number;
  at: number;
  name: string;
  residentId: string;
  label: string;
  project: string;
}

interface Frame { at: number; residents: ResidentInfo[] }

export class CityTimeline {
  private frames: Frame[] = [];
  private phaseByResident = new Map<string, { phase: string; state: string }>();
  events: CityEvent[] = [];
  private sequence = 0;

  get start() { return this.frames[0]?.at ?? 0; }
  get end() { return this.frames.at(-1)?.at ?? 0; }

  record(residents: ResidentInfo[], now = Date.now()) {
    if (now - this.end < frameIntervalMs) return;
    this.frames.push({ at: now, residents: residents.map((r) => ({ ...r, position: r.position.clone() })) });
    const cutoff = now - windowMs;
    while (this.frames.length > 1 && this.frames[0].at < cutoff) this.frames.shift();
    this.events = this.events.filter((event) => event.at >= cutoff);
    const ids = new Set<string>();
    for (const resident of residents) {
      ids.add(resident.id);
      const previous = this.phaseByResident.get(resident.id);
      this.phaseByResident.set(resident.id, { phase: resident.phase, state: resident.state });
      const requiresInput = resident.state === 'waiting' && previous?.state !== 'waiting';
      const phaseChanged = resident.phase !== previous?.phase && noteworthy.has(resident.phase) && (previous || resident.phase !== 'Sleeping');
      if (!requiresInput && !phaseChanged) continue;
      this.events.push({
        id: ++this.sequence, at: now, name: resident.name, residentId: resident.id,
        label: requiresInput ? 'Needs input' : whereabouts(resident), project: resident.site.repo.name,
      });
    }
    for (const id of this.phaseByResident.keys()) if (!ids.has(id)) this.phaseByResident.delete(id);
  }

  /** Forget the last few minutes: who was in them may no longer be shown. */
  clear() { this.frames = []; this.events = []; this.phaseByResident.clear(); }

  sample(at: number): ResidentInfo[] {
    if (!this.frames.length) return [];
    let lo = 0, hi = this.frames.length;
    while (lo < hi) {
      const middle = (lo + hi) >> 1;
      if (this.frames[middle].at <= at) lo = middle + 1;
      else hi = middle;
    }
    const before = this.frames[Math.max(0, lo - 1)];
    const next = this.frames[lo];
    if (!next || at <= before.at) return before.residents;
    const ratio = (at - before.at) / (next.at - before.at);
    const after = new Map(next.residents.map((resident) => [resident.id, resident]));
    return before.residents.map((resident) => {
      const match = after.get(resident.id);
      if (!match || match.phase !== resident.phase || match.position.distanceToSquared(resident.position) > 1600) return resident;
      return { ...resident, position: new THREE.Vector3().lerpVectors(resident.position, match.position, ratio) };
    });
  }
}

interface ReplayActor { bot: Bot; accent: number; car?: Model; old: THREE.Vector3; heading: number }

export class CityRewind {
  readonly group = new THREE.Group();
  private actors = new Map<string, ReplayActor>();
  private tags = new Set<string>();
  private labelPoint = new THREE.Vector3();
  constructor(private labels: Labels) { this.group.name = 'city-rewind'; }

  show(frame: ResidentInfo[] | null, center: THREE.Vector3, dt: number, playing: boolean) {
    this.group.visible = !!frame;
    const visible = new Set<string>();
    for (const resident of frame ?? []) {
      const { id, position, phase } = resident;
      if (resident.indoors || ['Sleeping', 'At work', 'Waiting for input'].includes(phase) || position.distanceToSquared(center) > 390 ** 2) continue;
      visible.add(id);
      let actor = this.actors.get(id);
      if (!actor) {
        const accent = botAccent(resident.provider, resident.model);
        const bot = makeBot({ accent, seed: hashStr(id), name: resident.name });
        actor = { bot, accent, old: position.clone(), heading: resident.heading ?? 0 };
        this.group.add(bot.root);
        this.actors.set(id, actor);
      }
      const { bot } = actor;
      const dx = position.x - actor.old.x, dz = position.z - actor.old.z;
      const moved = Math.hypot(dx, dz);
      const moving = moved > .01;
      if (moving) actor.heading = Math.atan2(dx, dz);
      actor.old.copy(position);
      const driving = resident.driving;
      if (driving && !actor.car) {
        actor.car = podCarModel(actor.accent);
        this.group.add(actor.car.group);
      }
      if (actor.car) {
        actor.car.group.visible = driving;
        actor.car.group.position.copy(position);
        actor.car.group.rotation.y = actor.heading;
        if (driving && moving) for (const wheel of actor.car.wheels) wheel.obj.rotateX(moved / wheel.r);
      }
      // In the car they sit at the wheel; on foot they walk as fast as the recording moves them.
      const seat = driving ? actor.car!.group : this.group;
      if (bot.root.parent !== seat) seat.add(bot.root);
      bot.root.visible = true;
      if (driving) { bot.root.position.copy(POD_SEAT); bot.root.rotation.y = 0; }
      else { bot.root.position.copy(position); bot.root.rotation.y = actor.heading; }
      bot.seated = driving;
      bot.speed = playing && moving && dt > 0 ? Math.min(driving ? 9 : 2.2, moved / dt) : 0;
      bot.hurry = phase === 'Walking to work';
      bot.carry = phase.endsWith('to work') || phase.endsWith(' home');
      bot.reading = phase === 'Getting a prompt';
      bot.signal = bot.reading ? 'prompt' : resident.state === 'running' ? 'work' : resident.state === 'waiting' ? 'wait' : 'off';
      bot.update(playing ? dt : 0);
      this.labelPoint.copy(position).y += driving ? 1.95 : 1.8;
      this.labels.set(`rewind:${id}`, this.labelPoint, `${esc(resident.name)}<small>${esc(phase)}</small>`, { cls: 'resident-label pin', maxDist: 390 });
      this.tags.add(id);
    }
    for (const id of this.tags) if (!visible.has(id)) {
      this.labels.remove(`rewind:${id}`);
      this.tags.delete(id);
    }
    for (const [id, actor] of this.actors) {
      if (visible.has(id)) continue;
      actor.bot.root.visible = false;
      if (actor.car) actor.car.group.visible = false;
      if (frame && this.actors.size <= 26) continue;
      actor.bot.dispose();
      if (actor.car) { actor.car.group.removeFromParent(); actor.car.dispose(); }
      this.actors.delete(id);
    }
  }
}
