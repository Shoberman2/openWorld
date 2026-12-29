// The building in 3D: the camera, everybody at the desks, and a loop that draws only while something moves. It knows nothing of
// lists or words. index.ts tells it who sits where, and is told where things are in the picture.
import * as THREE from 'three';
import { sendAhead } from '../ahead.ts';
import { makeBot, type Bot } from '../city/bot.ts';
import type { StudioState } from '../../../shared/studio.ts';
import { halos, light, matter, screens, shade, stickers } from './light.ts';
import { BACK, building as shape, DESK_X, FINISH, FLOORS, FRONT, H, LAMP, levelOf, SCREEN, SEAT, SIGN, TOP, X } from './model.ts';
import { DESKS, isThere } from './people.ts';

/** Who sits at a desk, or what lies on it. */
export interface Sitter { key: string; state: StudioState; you: boolean; accent: number }
export interface Spot { x: number; y: number }
/** Where things are in the picture, in its own pixels. */
export interface Places {
  /** The near left corner of each floor, halfway up, from the top floor down, when the whole building is in the picture. A new list when that changed. */
  floors: Spot[];
  /** Over the head of whoever sits at a desk, or over what lies on it. */
  over(floor: number, desk: number): Spot;
  /** The same when the camera has come to rest. */
  goal(floor: number, desk: number): Spot;
  /** A desk with whoever sits there, or with what lies on it. */
  desk(floor: number, desk: number): { x: number; y: number; w: number; h: number };
}
export interface Building {
  /** Seven floors from the top down, four desks each. `hold`: the camera stays where it is, whoever came. */
  people(floors: readonly (readonly (Sitter | null)[])[], hold: boolean): void;
  /** Brings the camera to a floor and everybody on it, or back to the whole building (null). */
  look(floor: number | null): void;
  hover(floor: number | null): void;
  night(on: boolean): void;
  /** What is at a point of the picture. */
  at(x: number, y: number): { floor: number; desk: number | null } | null;
  /** Nobody looks at it: nothing is drawn until somebody does. */
  rest(on: boolean): void;
  dispose(): void;
  readonly info: THREE.WebGLRenderer['info'];
}

const SIZE = 1.42, SLOTS = FLOORS * DESKS, FRAME = 1000 / 30, RAD = Math.PI / 180;
const WARM = [1.2, 1.03, .80], AMBER = [2.0, 1.10, .20], RED = [1.9, .24, .16];
const { clamp, damp } = THREE.MathUtils;
const ease = (t: number) => (t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);

/** What the camera looks at, from where, and how many meters of height are in the picture there. */
interface View { x: number; y: number; z: number; yaw: number; pitch: number; span: number; fov: number }

/** Somebody at a desk. The robot is posed by city/bot.ts; what it is made of is drawn together with everybody else's. */
interface Person { bot: Bot; key: string; accent: number; state: StudioState; slot: number; size: number; gone: boolean; parts: Part[] }
/** `paint`: what bot.ts made it of, for its color. */
interface Part { mesh: THREE.Mesh; lot: Lot; paint: THREE.MeshStandardMaterial | THREE.MeshBasicMaterial }
/** One kind of part (a hand, a head) for all of them at once. */
interface Lot { mesh: THREE.InstancedMesh; n: number }

export function building(host: HTMLElement, o: { name: string; color: string; night: boolean; still(): boolean; /** How much of the picture is taken at its left side, and at its foot from close by. */ left(): number; foot(): number; moved(at: Places): void; lost(): void }): Building {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true });
  if (!context) throw Error('Nothing can be drawn in 3D here');
  const renderer = new THREE.WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(10, 1, 1, 400), look = light();
  // (Everything but the people stands still at its place: only they are moved, below.)
  scene.matrixWorldAutoUpdate = false;
  look.uNight.value = o.night ? 1 : 0;
  const color = new THREE.Color(o.color), own: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T) => { own.push(x); return x; };
  const put = <T extends THREE.Object3D>(x: T, order = 0) => { x.renderOrder = order; x.frustumCulled = false; scene.add(x); x.updateMatrixWorld(true); return x; };

  // ---------- what never moves ----------
  const sign = lettering(o.name, color), model = shape(color.getHex(), sign.width), stuff = keep(matter(look));
  keep(sign.map);
  look.uSolid.value = keep(model.volume());
  put(new THREE.Mesh(keep(model.geometry()), stuff));
  const ground = new THREE.Mesh(keep(new THREE.PlaneGeometry(40, 26).rotateX(-Math.PI / 2).translate(0, -.4, 0)), keep(shade(look)));
  put(ground, -1);
  const letters = new THREE.Mesh(keep(new THREE.PlaneGeometry(sign.width, SIGN.h)), keep(stickers(look, sign.map)));
  letters.position.set(SIGN.x + sign.width / 2, TOP + SIGN.y + SIGN.h / 2, SIGN.z + .075);
  put(letters, 3);
  const m4 = new THREE.Matrix4();
  const each = (g: THREE.BufferGeometry, m: THREE.Material, order: number, place: (level: number, desk: number) => THREE.Matrix4) => {
    const mesh = keep(new THREE.InstancedMesh(keep(g), keep(m), SLOTS));
    g.setAttribute('who', new THREE.InstancedBufferAttribute(new Float32Array(SLOTS).map((_, i) => i), 1));
    for (let i = 0; i < SLOTS; i++) mesh.setMatrixAt(i, place(Math.floor(i / DESKS), i % DESKS));
    return put(mesh, order);
  };
  each(new THREE.PlaneGeometry(SCREEN.w, SCREEN.h), screens(look), 3, (level, d) => m4.makeRotationY(SCREEN.turn).setPosition(DESK_X[d] + SCREEN.x, level * H + SCREEN.y, SCREEN.z));
  each(new THREE.PlaneGeometry(1.8, 1.8), halos(look), 4, (level, d) => m4.identity().setPosition(DESK_X[d] + LAMP.x, level * H + LAMP.y, LAMP.z + .3));

  // ---------- everybody at work ----------
  const crew = new Map<string, Person>(), lots = new Map<unknown, Lot>();
  /** The place where all parts of one kind are drawn. (The shapes and pictures belong to the city: what is used here is a copy, so all of it can be given back.) */
  function lot(kind: unknown, of: THREE.BufferGeometry, room: number, material: THREE.Material, order = 0): Lot {
    let l = lots.get(kind);
    if (!l) {
      const g = keep(of.clone()), n = g.attributes.position.count;
      g.setAttribute('part', new THREE.BufferAttribute(new Float32Array(n).fill(FINISH.robot), 1));
      g.setAttribute('dye', of.attributes.color ? of.attributes.color.clone() : new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
      const mesh = keep(new THREE.InstancedMesh(g, material, SLOTS * room));
      mesh.setColorAt(0, color);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0;
      lots.set(kind, l = { mesh: put(mesh, order), n: 0 });
    }
    return l;
  }
  const paper = new THREE.BoxGeometry(.5, .64, .012), written = lines();
  const sheets = lot('sheet', paper, 1, stuff), ink = lot('ink', written, 1, stuff);
  for (const l of [sheets, ink]) (l.mesh.geometry.attributes.part.array as Float32Array).fill(FINISH.room);
  paper.dispose(); written.dispose();

  function hire(key: string, accent: number): Person {
    const bot = makeBot({ accent, seed: [...key].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7), name: key, apart: true }), person: Person = { bot, key, accent, state: 'running', slot: 0, size: 0, gone: false, parts: [] };
    const take = (x: THREE.Object3D) => {
      for (const child of [...x.children]) {
        // What is not seen now never is, at a desk: the briefcase, the card, and the shape that shows through houses.
        if (!child.visible) { x.remove(child); continue; }
        if (child instanceof THREE.Mesh) {
          const m = child.material as THREE.MeshStandardMaterial;
          // Only its place is asked for from here on. (What it is made of is the city's and stays when this is closed: the renderer must
          // never see it, or the city would hold on to the renderer.)
          const part = (l: Lot) => { person.parts.push({ mesh: child, lot: l, paint: m }); child.visible = false; child.material = stuff; };
          if (!m.transparent) part(lot(child.geometry, child.geometry, 2, stuff));
          else {
            // The face is its own drawing.
            child.material = stickers(look, flat(m.map!));
            child.geometry = lot(child.geometry, child.geometry, 0, stuff).mesh.geometry;
            child.renderOrder = 2; child.frustumCulled = false;
          }
        }
        take(child);
      }
    };
    take(bot.root);
    bot.root.scale.setScalar(SIZE);
    scene.add(bot.root);
    return person;
  }
  function fire(p: Person) {
    crew.delete(p.key);
    p.bot.root.traverse((x) => { if (x instanceof THREE.Mesh && x.visible) (x.material as THREE.Material).dispose(); });
    p.bot.dispose();
  }
  /** At work: at the keys, and looking at the screen. Needs you: turned to you with a hand up. Failed: slumped. */
  function sit(p: Person, slot: number, state: StudioState) {
    const { bot } = p, level = Math.floor(slot / DESKS), x = DESK_X[slot % DESKS], changed = p.state !== state;
    p.slot = slot; p.state = state;
    bot.seated = true;
    bot.typing = state === 'running';
    bot.feeling = state === 'failed' ? 'down' : 'calm';
    bot.passenger = state === 'failed';
    bot.signal = state === 'running' ? 'work' : state === 'needs_you' ? 'wait' : state === 'failed' ? 'fail' : 'off';
    bot.root.position.set(x + SEAT.x, level * H + SEAT.y - (state === 'failed' ? .03 : 0), SEAT.z + (state === 'failed' ? -.05 : 0));
    bot.root.rotation.set(state === 'failed' ? .36 : 0, state === 'needs_you' ? .30 : .36, state === 'failed' ? -.06 : 0);
    bot.gaze = state === 'running' ? new THREE.Vector3(x + SCREEN.x, level * H + SCREEN.y - .1, SCREEN.z) : state === 'needs_you' ? new THREE.Vector3(x + 9, level * H + 5.5, 26) : null;
    return changed;
  }
  /** What one does in `dt` seconds. A raised hand is a wave that is slow and does not end. */
  function act(p: Person, dt: number) {
    if (p.state === 'needs_you') { p.bot.wave(.4); p.bot.update(dt * .45); } else p.bot.update(dt);
  }
  const settle = (p: Person) => { p.bot.root.updateMatrixWorld(true); for (let i = 0; i < 40; i++) act(p, .05); };

  const shine = Array.from({ length: SLOTS }, () => [0, 0, 0, 0]), want = Array(FLOORS).fill(0) as number[];
  let wait = .18, born = false;
  function people(floors: readonly (readonly (Sitter | null)[])[]) {
    const here = new Set<string>(), still = o.still();
    let n = 0;
    floors.forEach((desks, floor) => {
      const level = levelOf(floor), busy = desks.some((s) => s && isThere(s.state));
      want[level] = busy ? 1 : 0;
      desks.forEach((s, d) => {
        const slot = level * DESKS + d, robot = s && !s.you && isThere(s.state);
        look.uSat.value[slot] = robot ? 1 : 0;
        shine[slot] = [...(s?.state === 'needs_you' ? AMBER : s?.state === 'failed' ? RED : WARM), robot && s.state !== 'failed' ? 1 : 0];
        if (robot) {
          here.add(s.key);
          let p = crew.get(s.key);
          if (p && p.accent !== s.accent) { fire(p); p = undefined; }
          if (!p) { crew.set(s.key, p = hire(s.key, s.accent)); p.size = born && !still ? 0 : 1; sit(p, slot, s.state); settle(p); }
          p.gone = false;
          if (sit(p, slot, s.state) && still) settle(p);
        } else if (s) {
          // Its paper leans on a little stand, to be read from the front.
          m4.makeRotationFromEuler(new THREE.Euler(-.42, .12, 0)).setPosition(DESK_X[d] - .30, level * H + 1.11, .42);
          for (const [l, c] of [[sheets, s.you ? 0xffdf70 : 0xfffdf6], [ink, 0x55534c]] as const) { l.mesh.setMatrixAt(n, m4); l.mesh.setColorAt(n, eyeColor.set(c)); }
          n++;
        }
      });
    });
    for (const l of [sheets, ink]) { l.mesh.count = n; l.mesh.instanceMatrix.needsUpdate = true; l.mesh.instanceColor!.needsUpdate = true; }
    for (const p of [...crew.values()]) if (!here.has(p.key)) { if (still) fire(p); else p.gone = true; }
    deal();
    born = true;
    wake();
  }
  const eyeColor = new THREE.Color();
  /** Everybody's parts get their places in the lots. Their colors stay as they are until somebody comes or goes. */
  function deal() {
    for (const l of lots.values()) if (l !== sheets && l !== ink) l.n = 0;
    for (const p of crew.values()) for (const { lot: l, paint } of p.parts) l.mesh.setColorAt(l.n++, paint.color);
    for (const l of lots.values()) if (l !== sheets && l !== ink) { l.mesh.count = l.n; if (l.n) l.mesh.instanceColor!.needsUpdate = true; }
  }

  // ---------- the camera ----------
  let w = 0, h = 0, floor: number | null = null, now: View = { x: 0, y: 10, z: 0, yaw: 0, pitch: 0, span: 26, fov: 9 }, from = now, to = now, gone = 1, drawn = false;
  const p3 = new THREE.Vector3();
  const spot = (x: number, y: number, z: number): Spot => { p3.set(x, y, z).project(cam); return { x: (p3.x + 1) / 2 * w, y: (1 - p3.y) / 2 * h }; };
  function aim(v: View) {
    const far = v.span / 2 / Math.tan(v.fov * RAD / 2);
    cam.position.set(v.x + Math.sin(v.yaw) * Math.cos(v.pitch) * far, v.y + Math.sin(v.pitch) * far, v.z + Math.cos(v.yaw) * Math.cos(v.pitch) * far);
    cam.fov = v.fov; cam.aspect = w / h; cam.near = Math.max(1, far - 30); cam.far = far + 40;
    cam.lookAt(v.x, v.y, v.z);
    cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  }
  /** The view that has all these points inside of the margins, as large as they go. */
  function fit(v: View, points: number[][], margin: { l: number; r: number; t: number; b: number }, most = Infinity): View {
    v = { ...v };
    for (let turn = 0; turn < 6; turn++) {
      aim(v);
      const at = points.map(([x, y, z]) => spot(x, y, z)), xs = at.map((s) => s.x), ys = at.map((s) => s.y);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), meter = h / v.span;
      const grow = Math.min((w - margin.l - margin.r) / (x1 - x0), (h - margin.t - margin.b) / (y1 - y0), most / meter);
      const dx = ((x0 + x1) / 2 - w / 2) - (margin.l - margin.r) / 2 / grow, dy = ((y0 + y1) / 2 - h / 2) - (margin.t - margin.b) / 2 / grow;
      v.x += dx / meter * Math.cos(v.yaw); v.z -= dx / meter * Math.sin(v.yaw); v.y -= dy / meter / Math.cos(v.pitch);
      v.span /= grow;
    }
    return v;
  }
  const corners = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => [x0, x1].flatMap((x) => [y0, y1].flatMap((y) => [z0, z1].map((z) => [x, y, z])));
  const seats = (level: number) => DESK_X.map((x, d) => ({ x, on: taken[level * DESKS + d] })).filter((s) => s.on);
  let taken: boolean[] = Array(SLOTS).fill(false);
  function whole(): View {
    // (The ground may go on under the names.)
    const all = [...corners(-X - .28, X + .28, 0, TOP + .35, BACK - .1, FRONT + .1), ...corners(0, X + 1, -.4, -.4, BACK - .9, FRONT + 1.05), ...corners(SIGN.x, SIGN.x + sign.width, TOP, TOP + SIGN.y + SIGN.h, SIGN.z, SIGN.z)];
    return fit({ x: 0, y: TOP / 2, z: 0, yaw: 23 * RAD, pitch: 11 * RAD, span: 26, fov: 9 }, all, { l: o.left() + 4, r: 8, t: 4, b: 12 });
  }
  /** Everybody on a floor, as large as the picture allows, with room over their heads for what they say. */
  function close(level: number): View {
    const there = seats(level), some = there.length ? there.map((s) => s.x) : DESK_X, low = level * H, small = h < 480;
    const row = corners(Math.min(...some) - 1.12, Math.max(...some) + 1.2, low, low + 1.9, -.5, .9);
    return fit({ x: 0, y: low + 1.3, z: 0, yaw: 17 * RAD, pitch: 9 * RAD, span: 8, fov: 15 }, row, { l: o.left() + 18, r: 18, t: h * (small ? .48 : .40), b: Math.max(o.foot(), h * (small ? .09 : .14)) }, Math.min(132, h / 3.4));
  }
  function go(jump = false) {
    if (!w || !h) return;
    const home = whole(), next = floor === null ? home : close(levelOf(floor));
    aim(home);
    const beside = Array.from({ length: FLOORS }, (_, f2) => spot(-X - .28, levelOf(f2) * H + H / 2 - .11, FRONT + .1));
    if (beside.some((s, i) => Math.abs(s.y - (places.floors[i]?.y ?? -9)) > .1)) places.floors = beside;
    // On its way there already, or there: it goes on as it was.
    const same = !jump && drawn && JSON.stringify(next) === JSON.stringify(to);
    if (jump || o.still() || !drawn) { now = from = to = next; gone = 1; } else if (!same) { from = now; to = next; gone = 0; }
    aim(now);
    if (!same) wake(true);
  }
  const places: Places = {
    floors: [],
    over: (f2, d) => { const low = levelOf(f2) * H, slot2 = levelOf(f2) * DESKS + d; return look.uSat.value[slot2] ? spot(DESK_X[d] + SEAT.x + .02, low + 1.93, SEAT.z) : spot(DESK_X[d] - .30, low + 1.5, .42); },
    goal: (f2, d) => { aim(to); const s = places.over(f2, d); aim(now); return s; },
    desk: (f2, d) => {
      const low = levelOf(f2) * H, tall = look.uSat.value[levelOf(f2) * DESKS + d] ? 1.95 : 1.44, at = corners(DESK_X[d] - 1.08, DESK_X[d] + 1.16, low + .02, low + tall, -.45, .85).map(([x, y, z]) => spot(x, y, z)), xs = at.map((s) => s.x), ys = at.map((s) => s.y);
      return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
    },
  };
  const ray = new THREE.Ray(), box = new THREE.Box3(), hit = new THREE.Vector3();
  function at(x: number, y: number) {
    p3.set(x / w * 2 - 1, 1 - y / h * 2, .5).unproject(cam);
    ray.set(cam.position, p3.sub(cam.position).normalize());
    let best = Infinity, found: { floor: number; desk: number | null } | null = null;
    for (let f2 = 0; f2 < FLOORS; f2++) {
      const low = levelOf(f2) * H;
      box.min.set(-X - .28, low - .11, BACK - .2); box.max.set(X + .28, low + H - .11, FRONT + .1);
      if (!ray.intersectBox(box, hit)) continue;
      const far = hit.distanceTo(cam.position);
      if (far > best) continue;
      best = far; found = { floor: f2, desk: null };
      let near = Infinity;
      for (let d = 0; d < DESKS; d++) {
        box.min.set(DESK_X[d] - 1.08, low, -.95); box.max.set(DESK_X[d] + 1.16, low + 2.05, .95);
        if (ray.intersectBox(box, hit) && hit.distanceTo(cam.position) < near) { near = hit.distanceTo(cam.position); found.desk = d; }
      }
    }
    return found;
  }

  // ---------- the loop ----------
  let raf = 0, last = 0, due = 0, resting = false, dirty = true, placed = true, over: number | null = null, ready = false, dead = false;
  const wake = (move = false) => { dirty = true; if (move) placed = false; if (!raf && !resting && ready && !dead) raf = requestAnimationFrame(tick); };
  /** Brings a number closer to where it should be. True while it is on its way. */
  function near(list: number[], i: number, goal: number, speed: number, dt: number) {
    if (list[i] === goal) return false;
    list[i] = o.still() || Math.abs(list[i] - goal) < .004 ? goal : damp(list[i], goal, speed, dt);
    return true;
  }
  function tick(time: number) {
    raf = 0;
    if (resting || dead) return;
    // Thirty pictures a second, on every screen: what one comes too late, the next does not wait.
    if (time < due - 1) { raf = requestAnimationFrame(tick); return; }
    due = Math.max(due + FRAME, time);
    const dt = Math.min(.2, last ? (time - last) / 1000 : 0), still = o.still();
    last = time;
    const busy = step(dt);
    look.uTime.value += dt;
    draw();
    if (busy || dirty || (!still && crew.size)) raf = requestAnimationFrame(tick); else last = 0;
  }
  function draw() {
    dirty = false;
    sendAhead(renderer, scene, cam);
    renderer.render(scene, cam);
    drawn = true;
    if (!placed) { placed = gone >= 1; o.moved(places); }
  }
  function step(dt: number) {
    let busy = false;
    if (gone < 1) {
      gone = Math.min(1, gone + dt / .62);
      const k = ease(gone), mix = (a: number, b: number) => a + (b - a) * k;
      // (The size of the picture goes by factors, or it would rush at the end.)
      now = gone >= 1 ? to : { x: mix(from.x, to.x), y: mix(from.y, to.y), z: mix(from.z, to.z), yaw: mix(from.yaw, to.yaw), pitch: mix(from.pitch, to.pitch), span: from.span * (to.span / from.span) ** k, fov: mix(from.fov, to.fov) };
      aim(now);
      busy = true;
    }
    wait -= dt;
    for (let level = 0; level < FLOORS; level++) {
      const f2 = levelOf(level);
      // From the ground up, one floor after the other.
      if (o.still() || wait < -.075 * level) busy = near(look.uOn.value, level, want[level], want[level] ? 9 : 5, dt) || busy; else busy = true;
      busy = near(look.uSeen.value, level, floor === null || floor === f2 ? 1 : 0, 8, dt) || busy;
      busy = near(look.uHover.value, level, over === f2 && floor === null ? 1 : 0, 16, dt) || busy;
    }
    const rest = [look.uRest.value];
    busy = near(rest, 0, floor === null ? 1 : 0, 8, dt) || busy;
    look.uRest.value = rest[0];
    shine.forEach((goal, i) => {
      const lamp = look.uLamp.value[i].toArray();
      for (let c = 0; c < 4; c++) busy = near(lamp, c, goal[c], 9, dt) || busy;
      look.uLamp.value[i].fromArray(lamp);
    });
    for (const p of [...crew.values()]) {
      if (p.gone) { p.size -= dt / .2; busy = true; if (p.size <= 0) { fire(p); deal(); continue; } } else if (p.size < 1) { p.size = Math.min(1, p.size + dt / .3); busy = true; }
      if (!o.still()) act(p, dt);
      p.bot.root.scale.setScalar(SIZE * (p.size < 1 ? ease(clamp(p.size, .001, 1)) : 1));
      p.bot.root.updateMatrixWorld();
    }
    for (const l of lots.values()) if (l !== sheets && l !== ink) l.n = 0;
    for (const p of crew.values()) for (const { mesh, lot: l, paint } of p.parts) {
      if (paint instanceof THREE.MeshBasicMaterial) { l.mesh.setColorAt(l.n, paint.color); l.mesh.instanceColor!.needsUpdate = true; }
      mesh.matrixWorld.toArray(l.mesh.instanceMatrix.array, l.n++ * 16);
    }
    for (const l of lots.values()) if (l.n && l !== sheets && l !== ink) l.mesh.instanceMatrix.needsUpdate = true;
    return busy;
  }

  function resize() {
    const nw = host.clientWidth, nh = host.clientHeight;
    if (!nw || !nh || (nw === w && nh === h)) return;
    w = nw; h = nh;
    // As sharp as the screen, but never more than three million points.
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2, Math.sqrt(3e6 / (w * h))));
    renderer.setSize(w, h, false);
    go(true);
    // A new size empties the picture: it is drawn again before anybody sees that. (And where the floors are is known before the first one.)
    if (drawn && !resting) draw(); else o.moved(places);
  }
  const size = new ResizeObserver(resize);
  const lost = () => { dead = true; o.lost(); };
  canvas.addEventListener('webglcontextlost', lost);
  host.prepend(canvas);
  size.observe(host);
  resize();
  // The light takes a moment to be made ready, for everybody who is here by then. The page does not wait for it.
  void Promise.resolve().then(() => renderer.compileAsync(scene, cam)).then(() => { if (dead) return; ready = true; host.classList.add('up'); wake(true); });
  void document.fonts?.load(FONT).then(() => { if (dead) return; sign.write(); wake(); }, () => {});

  return {
    people(floors, hold) { taken = [...floors].reverse().flatMap((desks) => desks.map((s) => !!s)); people(floors); if (floor !== null && !hold) go(); },
    look(f2) { floor = f2; go(); },
    hover(f2) { if (over !== f2) { over = f2; wake(); } },
    night(on) { look.uNight.value = on ? 1 : 0; wake(); },
    at,
    rest(on) { resting = on; last = 0; if (on) { cancelAnimationFrame(raf); raf = 0; } else wake(); },
    info: renderer.info,
    dispose() {
      dead = true;
      cancelAnimationFrame(raf);
      size.disconnect();
      canvas.removeEventListener('webglcontextlost', lost);
      for (const p of [...crew.values()]) fire(p);
      for (const x of own) x.dispose();
      renderer.dispose();
      if (!context.isContextLost()) renderer.forceContextLoss();
      canvas.remove();
    },
  };
}

/** A picture as the stickers take it (light.ts): in the colors of the screen, each point already dimmed by how clear it is. */
function flat<T extends THREE.Texture>(map: T) { map.colorSpace = THREE.NoColorSpace; map.premultiplyAlpha = true; return map; }

const FONT = '600 100px Geist';
/** The name for the roof: how wide its board has to be, and the letters on it. A long name gets smaller letters, and then an end. */
function lettering(name: string, color: THREE.Color) {
  const canvas = document.createElement('canvas'), c = canvas.getContext('2d')!, dark = color.r * .2126 + color.g * .7152 + color.b * .0722 > .42;
  const map = new THREE.CanvasTexture(canvas), per = 128;
  c.font = FONT;
  const letter = .62, most = X * 2 - 3.4, pad = .46;
  let text = name.trim(), size = letter;
  const wide = (t: string) => c.measureText(t).width / 100 * size;
  if (wide(text) > most - pad * 2) size = Math.max(letter * .68, size * (most - pad * 2) / wide(text));
  if (wide(text) > most - pad * 2) { while (text.length > 1 && wide(`${text}…`) > most - pad * 2) text = text.slice(0, -1).trimEnd(); text += '…'; }
  const width = clamp(wide(text) + pad * 2, 2.4, most);
  canvas.width = Math.round(width * per); canvas.height = Math.round(SIGN.h * per);
  flat(map).anisotropy = 8;
  const write = () => {
    c.clearRect(0, 0, canvas.width, canvas.height);
    c.font = `600 ${size * per}px Geist, sans-serif`;
    c.letterSpacing = '-0.02em';
    c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillStyle = dark ? '#1a1a18' : '#ffffff';
    c.fillText(text, canvas.width / 2, canvas.height / 2 + size * per * .355, (width - pad * 1.7) * per);
    map.needsUpdate = true;
  };
  write();
  return { map, width, write };
}

/** What is written on a sheet of paper, as it looks from afar. */
function lines() {
  const parts = [[-.02, .2, .3], [-.02, .1, .34], [-.02, 0, .32], [-.07, -.1, .22]].map(([x, y, w]) => new THREE.PlaneGeometry(w, .028).translate(x, y, .009));
  const g = new THREE.BufferGeometry(), pos: number[] = [], nrm: number[] = [], idx: number[] = [];
  for (const p of parts) { for (const i of p.index!.array) idx.push(pos.length / 3 + i); pos.push(...p.attributes.position.array); nrm.push(...p.attributes.normal.array); p.dispose(); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setIndex(idx);
  return g;
}
