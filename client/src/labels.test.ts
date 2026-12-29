// The tags over the city are calm: what is there stays, on the same element, and only what is different is changed.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { El, page, skip } from './page-fixture.ts';

/** Enough of an element to be written into part by part, and with a size that goes by what is in it. */
class Part extends El {
  get childNodes() { return this.children; }
  get offsetWidth() { return /task-bubble|card/.test(this.className) ? 200 : 90; }
  /** (A long line takes two: here it is one with 24 x in a row.) */
  get offsetHeight() { return /task-bubble|card/.test(this.className) ? (/x{24}/.test(this.textContent) ? 122 : 100) : 28; }
  /** `<b>one</b><i>two</i>`: one part for each. */
  set innerHTML(html: string) { this.replaceChildren(...[...html.matchAll(/<(\w+)[^>]*>(.*?)<\/\1>|[^<]+/g)].map((m) => { const part = new Part(m[1] ?? 'span'); part.own = m[2] ?? m[0]; return part; })); }
  get innerHTML() { return super.innerHTML; }
  get content() { return this; }
  style = { transform: '', zIndex: '', setProperty() {}, cursor: '' };
}
const calm = async () => {
  Object.assign(page, { createElement: (tag: string) => new Part(tag) });
  Object.assign(globalThis, { innerWidth: 1440, innerHeight: 900, devicePixelRatio: 1, Element: El });
  const { Labels } = await import('./labels.ts'), labels = new Labels(), root = page.getElementById('labels');
  root.replaceChildren();
  const camera = new THREE.PerspectiveCamera(60, 1440 / 900, .1, 5000);
  camera.position.set(0, 300, 400);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  labels.frame = { x0: 0, x1: 1440, y0: 0, y1: 900 };
  labels.maxVisible = 40;
  const of = (id: string) => root.children.find((n) => n.dataset.id === id) as Part, on = (id: string) => of(id)?.classList.contains('on') ?? false;
  return { labels, camera, root, of, on, look: () => labels.update(camera) };
};
const CARD = { cls: 'card', small: { html: '<b>Bakery</b>', cls: 'brief pin' }, maxDist: 1e6, rank: 7, always: true };

test('a card that says something new is the same card: only what is different is written', { skip }, async () => {
  const { labels, of, on, look } = await calm(), at = new THREE.Vector3(0, 20, 0);
  labels.set('b:Bakery', at, '<i>logo</i><b>Bakery</b><em>2 need you</em>', CARD);
  look();
  const card = of('b:Bakery'), [logo, name, line] = card.children;
  assert.ok(on('b:Bakery') && line.textContent === '2 need you');
  // Told the same again and again, as the city does every moment: nothing at all happens on the page.
  for (let i = 0; i < 50; i++) { labels.set('b:Bakery', at.clone(), '<i>logo</i><b>Bakery</b><em>2 need you</em>', { ...CARD }); look(); }
  assert.deepEqual([of('b:Bakery') === card, card.children[0] === logo, card.children[1] === name, card.children[2] === line], [true, true, true, true]);
  labels.set('b:Bakery', at, '<i>logo</i><b>Bakery</b><em>3 need you</em>', CARD);
  look();
  assert.deepEqual([of('b:Bakery') === card, card.children[0] === logo, card.children[1] === name, card.children[2] === line, card.children[2].textContent, on('b:Bakery')], [true, true, true, false, '3 need you', true]);
});

test('everybody who has room is there, and stays there while the view sways', { skip }, async () => {
  const { labels, camera, root, look } = await calm();
  for (let i = 0; i < 9; i++) labels.set(`b:${i}`, new THREE.Vector3((i % 3 - 1) * 190, 20, (Math.floor(i / 3) - 1) * 170), `<b>Shop ${i}</b>`, CARD);
  look();
  const shown = () => root.children.filter((n) => n.classList.contains('on')).map((n) => `${n.dataset.id} ${/card/.test(n.className)}`).join();
  const first = shown(), all = [...root.children];
  assert.equal(root.children.filter((n) => n.classList.contains('on')).length, 9);
  for (let i = 0; i < 240; i++) {
    const turn = .03 * Math.sin(i / 240 * Math.PI * 2);
    camera.position.set(400 * Math.sin(turn), 300, 400 * Math.cos(turn));
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    look();
    assert.equal(shown(), first, `after ${i}`);
  }
  assert.ok(all.every((n, i) => root.children[i] === n));
});

test('in a crowded city nobody comes, goes or changes size while the view sways and words change, also at five pictures a second', { skip }, async (t) => {
  for (const step of [16, 200]) for (const city of [1, 2, 3]) {
    let now = 1000, n = city * 7919;
    const time = t.mock.method(performance, 'now', () => now), any = () => (n = (n * 1103515245 + 12345) % 2147483648) / 2147483648;
    const { labels, camera, root, look } = await calm(), says = new Map<string, string>();
    const spots = Array.from({ length: 22 }, (_, i) => new THREE.Vector3((i % 6 - 2.5) * 92 + any() * 44, 20, (Math.floor(i / 6) - 1.5) * 92 + any() * 44));
    const see = (turn: number) => { camera.position.set(400 * Math.sin(turn), 300, 400 * Math.cos(turn)); camera.lookAt(0, 0, 0); camera.updateMatrixWorld(); };
    const tell = () => spots.forEach((at, i) => labels.set(`b:${i}`, at, `<b>Shop ${i}</b><em>${says.get(`${i}`) ?? 'at work'}</em>`, CARD));
    const shown = () => root.children.filter((el) => el.classList.contains('on')).map((el) => `${el.dataset.id} ${/card/.test(el.className)}`).join();
    // It stands still for a while, and everybody finds a place.
    see(0);
    for (let at = 0; at < 20_000; at += step) { now += step; tell(); look(); }
    const first = shown();
    assert.equal(root.children.filter((el) => el.classList.contains('on')).length, 22);
    // Then it sways, there and back twice (overlook.ts), and every second somebody has something new to say.
    labels.adrift = true;
    for (let at = 0; at < 160_000; at += step) {
      now += step;
      if (at % 1000 < step) says.set(`${Math.floor(any() * 22)}`, `step ${at}`);
      see(.03 * Math.sin(at / 80_000 * Math.PI * 2)); tell(); look();
      assert.equal(shown(), first, `city ${city} after ${at} ms`);
    }
    time.mock.restore();
  }
});

test('a card stays where it is when somebody is pointed at, when a neighbor has more to say, and when the sway is over', { skip }, async (t) => {
  for (const city of [1, 2, 3, 4]) {
    let now = 1000, n = city * 7919;
    const time = t.mock.method(performance, 'now', () => now), any = () => (n = (n * 1103515245 + 12345) % 2147483648) / 2147483648;
    const { labels, camera, root, look } = await calm(), says = Array.from({ length: 14 }, () => 'at work');
    const spot = (i: number) => new THREE.Vector3((i % 6 - 2.5) * 100 + any() * 44, 20, (Math.floor(i / 6) - 1.5) * 100 + any() * 44), all = Array.from({ length: 24 }, (_, i) => spot(i)), quiet = all.splice(14);
    const see = (turn: number) => { camera.position.set(400 * Math.sin(turn), 300, 400 * Math.cos(turn)); camera.lookAt(0, 0, 0); camera.updateMatrixWorld(); };
    const go = (ms: number, each?: (at: number) => void) => { for (let at = 0; at < ms; at += 50) { now += 50; each?.(at); all.forEach((spot, i) => labels.set(`b:${i}`, spot, `<b>Shop ${i}</b><em>${says[i]}</em>`, CARD)); look(); } };
    /** Where each card stands, straight over its roof or beside it. (`but`: whoever had room to say all of it now, or this one.) */
    const items = (labels as unknown as { items: Map<string, { seat: { dx: number; up: number; small?: boolean } | null }> }).items, seats = () => new Map([...items].map(([id, { seat }]) => [id, seat && `${seat.small ? 'small ' : ''}${seat.dx} ${seat.up}`]));
    const same = (was: Map<string, string | null>, but: string, what: string) => { const is = seats(); for (const [id, seat] of was) if (id !== but && !(seat?.startsWith('small') && !is.get(id)?.startsWith('small'))) assert.equal(is.get(id), seat, `city ${city}: ${id} ${what}`); };
    see(0); go(12_000);
    for (const [k, at] of quiet.entries()) {
      const was = seats();
      go(1500, () => labels.set(`q:${k}`, at, '<b>Quiet</b>', { cls: 'brief pin', maxDist: 1e6, rank: 8, always: true }));
      same(was, '', `while ${k} is pointed at`);
      labels.remove(`q:${k}`); go(1500);
      same(was, '', `after ${k} was pointed at`);
    }
    for (let k = 0; k < 40; k++) { const was = seats(), i = Math.floor(any() * 14); says[i] = 'x'.repeat(5 + Math.floor(any() * 40)); go(1000); same(was, `b:${i}`, `when ${i} says something else`); }
    // A building is opened up, and closed: the view goes there and comes back, and is not quite there when they are seen again. (Slower and slower: the last of it takes longer than it has to stand still for.)
    let was = seats();
    const near = (far: number) => { camera.position.set(0, 300 * far, 400 * far); camera.lookAt(0, 0, 0); camera.updateMatrixWorld(); };
    for (const far of [.015, .0165, .018, .0195, .021, .0225]) {
      labels.hold = true; go(3000, (at) => near(1 - Math.min(.6, at / 1500)));
      labels.hold = false; go(5000, (at) => near(1 - far * Math.exp(-at / 330)));
      same(was, '', `after a building was looked into (${far})`);
    }
    // And another one right after it, before the view stands quite still.
    for (let k = 0; k < 2; k++) { labels.hold = true; go(3000, (at) => near(1 - Math.min(.6, at / 1500))); labels.hold = false; go(k ? 4000 : 300, (at) => near(1 - .015 * Math.exp(-at / 330))); }
    same(was, '', 'after two of them');
    // It sways, and stops where it is as soon as somebody moves the mouse.
    was = seats();
    labels.adrift = true; go(20_000, (at) => see(.03 * Math.sin(at / 80_000 * Math.PI * 2)));
    labels.adrift = false; go(3000);
    same(was, '', 'after the sway');
    time.mock.restore();
  }
});

test('no card comes to lie on a name, and in a window of another size nobody lies on anybody', { skip }, async (t) => {
  t.after(() => { Object.assign(globalThis, { innerWidth: 1440, innerHeight: 900 }); });
  for (const city of [1, 2, 3, 4]) {
    let now = 1000, n = city * 7919;
    const time = t.mock.method(performance, 'now', () => now), any = () => (n = (n * 1103515245 + 12345) % 2147483648) / 2147483648;
    const { labels, camera, root, look } = await calm(), says = Array.from({ length: 12 }, () => 'at work');
    const spots = Array.from({ length: 20 }, (_, i) => new THREE.Vector3((i % 5 - 2) * 96 + any() * 44, 20, (Math.floor(i / 5) - 1.5) * 96 + any() * 44)).sort(() => any() - .5);
    const go = (ms: number) => { for (let at = 0; at < ms; at += 50) { now += 50; spots.forEach((at, i) => (i < 12 ? labels.set(`b:${i}`, at, `<b>Shop ${i}</b><em>${says[i]}</em>`, CARD) : labels.set(`b:${i}`, at, `<b>Quiet ${i}</b>`, { cls: 'brief pin', maxDist: 1e6, rank: 6, always: true }))); look(); } };
    /** How deep any two of them are in each other, as a part of the lower one of the two. */
    const worst = () => {
      const all = root.children.filter((el) => el.classList.contains('on')).map((el) => { const [x, y] = [...(el as Part).style.transform.matchAll(/(-?[\d.]+)px/g)].map((m) => Number(m[1])); return { x, y, w: (el as Part).offsetWidth, h: (el as Part).offsetHeight }; });
      return Math.max(...all.flatMap((a, i) => all.slice(i + 1).map((b) => Math.min(Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)) / Math.min(a.h, b.h))));
    };
    go(12_000);
    assert.ok(worst() <= 0, `city ${city}`);
    for (let k = 0; k < 40; k++) { const i = Math.floor(any() * 12); says[i] = 'x'.repeat(5 + Math.floor(any() * 40)); go(1500); assert.ok(worst() < .34, `city ${city}: ${worst()} after ${i} said something else`); }
    Object.assign(globalThis, { innerWidth: 1100, innerHeight: 760 });
    labels.frame = { x0: 0, x1: 1100, y0: 0, y1: 760 };
    camera.aspect = 1100 / 760; camera.updateProjectionMatrix();
    go(3000);
    assert.ok(worst() <= 0, `city ${city}: ${worst()} in a smaller window`);
    // On a screen nobody touches the view sways when that happens.
    labels.adrift = true;
    Object.assign(globalThis, { innerWidth: 900, innerHeight: 700 });
    labels.frame = { x0: 0, x1: 900, y0: 0, y1: 700 };
    camera.aspect = 900 / 700; camera.updateProjectionMatrix();
    go(1500);
    assert.ok(worst() <= 0, `city ${city}: ${worst()} in a smaller window while it sways`);
    Object.assign(globalThis, { innerWidth: 1440, innerHeight: 900 });
    time.mock.restore();
  }
});

test('a zoom is a zoom also where only the lens changes: nobody says more on the way, and at the end of it nobody lies on anybody', { skip }, async (t) => {
  // (Far over the city the camera stays under the clouds: from there on it does not move at all, and what gets smaller is the picture.)
  for (const city of [1, 2, 3, 4]) {
    let now = 1000, n = city * 7919;
    const time = t.mock.method(performance, 'now', () => now), any = () => (n = (n * 1103515245 + 12345) % 2147483648) / 2147483648;
    const { labels, camera, root, look } = await calm();
    const spots = Array.from({ length: 22 }, (_, i) => new THREE.Vector3((i % 6 - 2.5) * 96 + any() * 44, 20, (Math.floor(i / 6) - 1.5) * 96 + any() * 44));
    const go = (ms: number, each?: (at: number) => void) => { for (let at = 0; at < ms; at += 50) { now += 50; each?.(at); spots.forEach((at, i) => (i < 13 ? labels.set(`b:${i}`, at, `<b>Shop ${i}</b><em>at work</em>`, CARD) : labels.set(`b:${i}`, at, `<b>Quiet ${i}</b>`, { cls: 'brief pin', maxDist: 1e6, rank: 5, always: true }))); look(); } };
    const lens = (fov: number) => { camera.fov = fov; camera.updateProjectionMatrix(); };
    const shown = () => root.children.filter((el) => el.classList.contains('on')).map((el) => { const [x, y] = [...(el as Part).style.transform.matchAll(/(-?[\d.]+)px/g)].map((m) => Number(m[1])); return { id: el.dataset.id, full: /card/.test(el.className), x, y, w: (el as Part).offsetWidth, h: (el as Part).offsetHeight }; });
    const worst = () => { const all = shown(); return Math.max(...all.flatMap((a, i) => all.slice(i + 1).map((b) => Math.min(Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))))); };
    go(12_000);
    assert.ok(worst() <= 0, `city ${city}`);
    for (const [from, to] of [[60, 72], [72, 84], [84, 66], [66, 48], [48, 60]]) {
      // (As it glides: fast at first, and slower and slower.)
      let full = new Set(shown().filter((x) => x.full).map((x) => x.id));
      go(1500, (at) => { lens(to + (from - to) * Math.exp(-at / 300)); const now = new Set(shown().filter((x) => x.full).map((x) => x.id)); for (const id of now) assert.ok(full.has(id), `city ${city}: ${id} says more in the middle of a zoom from ${from} to ${to}`); full = now; });
      lens(to); go(1500);
      assert.ok(worst() <= 0, `city ${city}: ${worst()} px in each other after a zoom from ${from} to ${to}`);
    }
    time.mock.restore();
  }
});

test('what else is on the screen is looked at once more right before they choose their places, and not all the time', { skip }, async (t) => {
  let now = 1000, asked = 0;
  t.mock.method(performance, 'now', () => now);
  const { labels, camera, root, look } = await calm(), face = { x0: 640, x1: 800, y0: 330, y1: 430, roof: true as const };
  const go = (ms: number, each?: (at: number) => void) => { for (let at = 0; at < ms; at += 50) { now += 50; each?.(at); labels.set('b:0', new THREE.Vector3(0, 20, 0), '<b>Bakery</b><em>at work</em>', CARD); look(); } };
  const lies = () => { const el = root.children[0] as Part, [x, y] = [...el.style.transform.matchAll(/(-?[\d.]+)px/g)].map((m) => Number(m[1])); return x < face.x1 && x + el.offsetWidth > face.x0 && y < face.y1 && y + el.offsetHeight > face.y0; };
  go(2000);
  assert.ok(lies(), 'it stands where the face is going to be');
  // The view is moved, and the face with it. Nobody has said so by the time the view stands still.
  labels.around = () => { asked++; labels.keepOut = [face]; };
  go(1000, (at) => { camera.fov = 60 + at / 500; camera.updateProjectionMatrix(); });
  assert.equal(asked, 0);
  go(3000);
  assert.deepEqual([asked, lies()], [1, false]);
  // Nobody is to be seen: nothing is looked at for it either.
  labels.hold = true;
  go(3000, () => { camera.fov += .1; camera.updateProjectionMatrix(); }); go(2000);
  assert.equal(asked, 1);
});

test('while the city only comes into view nobody says anything, and then everybody at once', { skip }, async (t) => {
  let now = 1000;
  t.mock.method(performance, 'now', () => now);
  const { labels, camera, root, look } = await calm(), on = () => (root.classList.contains('hold') ? 0 : root.children.filter((el) => el.classList.contains('on')).length);
  labels.hold = true;
  for (let i = 0; i < 9; i++) labels.set(`b:${i}`, new THREE.Vector3((i % 3 - 1) * 190, 20, (Math.floor(i / 3) - 1) * 170), `<b>Shop ${i}</b>`, CARD);
  for (let i = 0; i < 20; i++) { now += 16; camera.position.z -= 2; camera.updateMatrixWorld(); look(); assert.equal(on(), 0); }
  labels.hold = false;
  now += 16; look();
  assert.equal(on(), 9);
  // A building is opened up over it, and closed: they are where they were, and say what there is to say by now.
  const was = root.children.map((el) => (el as Part).style.transform);
  labels.hold = true;
  now += 16; look();
  assert.deepEqual([on(), labels.hit(720, 400, 900)], [0, null]);
  labels.set('b:4', new THREE.Vector3(0, 20, 0), '<b>Shop 4</b><em>done</em>', CARD); labels.remove('b:8');
  now += 3000; look();
  labels.hold = false;
  now += 16; look();
  assert.deepEqual([on(), root.children.find((el) => el.dataset.id === 'b:4')!.textContent], [8, 'Shop 4 done ']);
  assert.deepEqual(root.children.filter((el) => el.classList.contains('on')).map((el) => (el as Part).style.transform), was.slice(0, 8));
});

test('a speech bubble is as wide as what it says, from the first moment and in a window of another width', { skip }, async () => {
  const { labels, of, look } = await calm(), says = (text: string) => labels.set('r:1', new THREE.Vector3(0, 2, 0), `<b>Bakery</b><span>${text}</span>`, { cls: 'task-bubble', maxDist: 1e6 }), wide = () => (of('r:1').style as unknown as { width: string }).width;
  says('Mixing the dough');
  look();
  assert.equal(wide(), '200px');
  says('Baking');
  look();
  assert.equal(wide(), '200px');
  Object.assign(globalThis, { innerWidth: 600 });
  look();
  assert.equal(wide(), '200px');
  labels.set('r:1', new THREE.Vector3(0, 2, 0), '<b>Bakery</b>', { cls: 'brief', maxDist: 1e6 });
  look();
  assert.equal(wide(), '');
});

test('what is gone fades and is taken out after that, and from far away a card is only a name', { skip }, async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { labels, of, on, look } = await calm();
  labels.set('b:Bakery', new THREE.Vector3(0, 20, 0), '<b>Bakery</b><em>2 need you</em>', CARD);
  look();
  assert.match(of('b:Bakery').className, /\bcard\b/);
  labels.brief = true;
  look();
  assert.ok(/\bbrief\b/.test(of('b:Bakery').className) && on('b:Bakery'));
  labels.remove('b:Bakery');
  assert.ok(of('b:Bakery') && !on('b:Bakery'));
  t.mock.timers.tick(300);
  assert.equal(of('b:Bakery'), undefined);
});

test('one that goes says to the end what it said, where it was, whatever it is told on the way out', { skip }, async () => {
  const { labels, of, on, look } = await calm(), at = new THREE.Vector3(60, 20, 0);
  labels.set('b:Bakery', at, '<b>Bakery</b><em>2 need you</em>', CARD);
  look(); look();
  const { transform } = of('b:Bakery').style;
  // It is over: from here on it is only a name, for whoever is near.
  labels.set('b:Bakery', at, '<b>Bakery</b>', { cls: 'near', maxDist: 40, rank: 1 });
  look();
  assert.deepEqual([on('b:Bakery'), of('b:Bakery').children[1]?.textContent, of('b:Bakery').style.transform], [false, '2 need you', transform]);
});

test('what may no longer be read is gone at once, and so is what was fading', { skip }, async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { labels, of, look } = await calm(), at = (x: number) => new THREE.Vector3(x, 20, 0);
  for (const [i, name] of ['Bakery', 'Travel', 'Garden'].entries()) labels.set(`b:${name}`, at(i * 150 - 150), `<b>${name}</b><em>secret</em>`, CARD);
  look();
  labels.remove('b:Garden');
  assert.ok(of('b:Garden'), 'as ever, it fades');
  labels.cut();
  assert.equal(of('b:Garden'), undefined);
  labels.remove('b:Travel');
  assert.equal(of('b:Travel'), undefined);
  // The building stays, and what was going on in it is not said any more, not even while its card goes.
  labels.set('b:Bakery', at(-150), '<b>Bakery</b>', { cls: 'near', maxDist: 40, rank: 1 });
  assert.deepEqual(of('b:Bakery').children.map((n) => n.textContent), ['Bakery']);
  look();
  assert.deepEqual(of('b:Bakery').children.map((n) => n.textContent), ['Bakery']);
  // From the next frame on they fade again.
  labels.set('b:Travel', at(0), '<b>Travel</b>', CARD);
  look();
  labels.remove('b:Travel');
  assert.ok(of('b:Travel'));
});

test('going in somewhere takes the tags off the city, and nothing else that lies there', { skip }, async () => {
  const { labels, root, look } = await calm(), pin = new Part('div');
  root.append(pin);
  labels.set('b:Bakery', new THREE.Vector3(0, 20, 0), '<b>Bakery</b>', CARD);
  look();
  labels.clear();
  assert.deepEqual(root.children, [pin]);
});

test('the tag under the mouse is the one in front', { skip }, async () => {
  const { labels, look } = await calm();
  labels.set('b:Bakery', new THREE.Vector3(0, 0, 0), '<b>Bakery</b>', CARD);
  look();
  // Its spot is in the middle of the window, and it stands over that.
  assert.equal(labels.hit(720, 450 - 14 - 50), 'b:Bakery');
  assert.equal(labels.hit(720, 500), null);
  assert.equal(labels.hit(200, 200), null);
});

test('while the view moves two cards may touch, and once it stands still they do not', { skip }, async (t) => {
  let now = 1000;
  t.mock.method(performance, 'now', () => now);
  const { labels, camera, of, look } = await calm();
  camera.position.set(0, 800, .01);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  // Straight from above: two spots so many pixels apart, side by side.
  const at = (id: string, x: number, y: number) => { const v = new THREE.Vector3(x / 720 - 1, 1 - y / 450, .5).unproject(camera).sub(camera.position); v.multiplyScalar(-camera.position.y / v.y).add(camera.position); labels.set(id, v, `<b>${id}</b>`, { ...CARD, small: undefined }); };
  const box = (id: string) => { const [, x, y] = /translate3d\(([-\d.]+)px,([-\d.]+)px/.exec(of(id).style.transform)!.map(Number); return { x, y }; };
  const lie = () => { const a = box('a'), b = box('b'); return Math.max(0, Math.min(a.x, b.x) + 200 - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y, b.y) + 100 - Math.max(a.y, b.y)); };
  at('a', 500, 450); at('b', 712, 450);
  for (let i = 0; i < 30; i++) { now += 16; look(); }
  assert.equal(lie(), 0);
  // They slide together by a few pixels while the view goes on. (Here it is the spots that move: the view only trembles.)
  for (let i = 0; i < 18; i++) { now += 16; camera.position.x += .002; camera.updateMatrixWorld(); at('b', 712 - i, 450); look(); }
  assert.ok(lie() > 0, 'nobody jumps for that');
  for (let i = 0; i < 60; i++) { now += 16; look(); }
  assert.equal(lie(), 0, 'and when it rests they are apart');
});

test('down on the street, what a building is in front of has no tag from the first moment, and a lamp post on the way is no building', { skip }, async (t) => {
  let now = 1000, behind = new Set<number>();
  t.mock.method(performance, 'now', () => now);
  const { labels, on, look } = await calm(), at = (x: number) => new THREE.Vector3(x, 20, 0), street = { maxDist: 900, rank: 1 };
  labels.occluder = (_, to) => behind.has(to.x);
  for (const x of [-100, 100]) labels.set(`b:${x}`, at(x), `<b>${x}</b>`, CARD);
  look();
  assert.deepEqual([on('b:-100'), on('b:100')], [true, true]);
  // From above nothing is in the way of anything. Then you land, and one of them is behind the house before you.
  behind = new Set([100]);
  now += 16; look();
  assert.deepEqual([on('b:-100'), on('b:100')], [true, true]);
  for (const x of [-100, 100]) labels.set(`b:${x}`, at(x), `<b>${x}</b>`, street);
  now += 16; look();
  assert.deepEqual([on('b:-100'), on('b:100')], [true, false]);
  // Something thin goes by, and it stays. A house does, and it goes, also where a frame takes half a second.
  const goOn = (ms: number, step: number) => { for (let i = 0; i < ms; i += step) { now += step; look(); } };
  behind = new Set([-100, 100]); goOn(240, 16);
  behind = new Set([100]); goOn(240, 16);
  assert.ok(on('b:-100'), 'a lamp post');
  behind = new Set([-100, 100]); goOn(1500, 500);
  assert.ok(!on('b:-100'), 'a house');
});
