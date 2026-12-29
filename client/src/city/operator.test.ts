// The operator in the city is the one on the page: the numbers of the flat face (design/operator.ts) make his mark and his
// head. And he has the joints and the manners of everyone else, with nothing of a company about him.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { operatorSvg } from '../design/operator.ts';

/** A canvas that keeps nothing. */
const g = new Proxy({} as Record<PropertyKey, unknown>, { set: (t, k, v) => { t[k] = v; return true; }, get: (t, k) => (k in t ? t[k] : k === 'getImageData' ? () => ({ data: new Uint8ClampedArray(4) }) : () => ({ addColorStop() {} })) });
Object.assign(globalThis, { document: { createElement: () => ({ width: 0, height: 0, getContext: () => g }) }, Image: class {} });
const { FACE, HEAD_UP, TIP, UNIT, operatorHead } = await import('./operator.ts'), { botAccent, makeBot } = await import('./bot.ts');

test('the numbers of his face are those of the flat drawing', () => {
  const svg = operatorSvg(), num = (tag: string, name: string) => Number(new RegExp(` ${name}="([\\d.]+)"`).exec(tag)![1]);
  // From the corner of the drawing, down, to the middle of the head, up.
  const at = (x: number, y: number) => [+(x - FACE.middle[0]).toFixed(3), +(FACE.middle[1] - y).toFixed(3)];
  const rects = [...svg.matchAll(/<rect[^>]*>/g)].map(([tag]) => { const [x, y, w, h] = ['x', 'y', 'width', 'height'].map((k) => num(tag, k)); return { at: at(x + w / 2, y + h / 2), w, h, r: num(tag, 'rx') }; });
  const { head, cup, eye, band, boom, tip } = FACE, pill = (x: number, y: number, p: { w: number; h: number }, r = p.w / 2) => ({ at: [x, y], w: p.w, h: p.h, r });
  assert.deepEqual(rects, [pill(0, 0, head, head.round), pill(-cup.x, cup.y, cup), pill(cup.x, cup.y, cup), pill(-eye.x, eye.y, eye), pill(eye.x, eye.y, eye)]);
  const [top, side] = [...svg.matchAll(/<path d="([^"]+)"[^>]*stroke-width="([\d.]+)"/g)].map(([, d, line]) => ({ n: [...d.matchAll(/-?[\d.]+/g)].map(Number), line: Number(line) }));
  // The band: from one cup over the top (24, 5) to the other.
  assert.deepEqual([at(top.n[0], top.n[1] + top.n[2]), at(24, 5), top.line], [[-band.r, band.y], [0, band.y + band.r], band.line]);
  const [x, y, ...by] = side.n, bend = [0, 2, 4].map((k) => at(x + by[k], y + by[k + 1]));
  assert.deepEqual([at(x, y), bend.slice(0, 2), bend[2], side.line], [boom.from, boom.by, boom.to, boom.line].map((v) => JSON.parse(JSON.stringify(v))));
  const [dot] = /<circle[^>]*>/.exec(svg)!;
  assert.deepEqual([at(num(dot, 'cx'), num(dot, 'cy')), num(dot, 'r')], [[tip.x, tip.y], tip.r]);
});

test('his head in the round is as wide and as high as the drawing, and the microphone is where it hangs', () => {
  const head = operatorHead();
  head.computeBoundingBox();
  const { min, max } = head.boundingBox!, close = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 0.15, `${what}: ${a.toFixed(2)}, drawn at ${b}`);
  close(max.x, FACE.cup.x + FACE.cup.w / 2, 'right'); close(min.x, -FACE.cup.x - FACE.cup.w / 2, 'left');
  close(max.y, FACE.band.y + FACE.band.r + FACE.band.line / 2, 'top');
  assert.deepEqual([TIP.x, TIP.y], [FACE.tip.x, FACE.tip.y]);
  assert.ok(TIP.z > 12.4, 'in front of his face, not in it');
});

const operator = (accent = botAccent('claude')) => makeBot({ accent, seed: 3, name: 'Operator', look: 'operator' });
type Solid = THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
/** What he is made of, without the shape that shows through a building. */
const solids = (bot: ReturnType<typeof makeBot>) => { const all: Solid[] = []; bot.root.traverse((o) => { if ((o as Solid).isMesh && (o as Solid).material.depthFunc !== THREE.GreaterDepth) all.push(o as Solid); }); return all; };
/** His microphone: the one thing on him with a light of its own that changes. */
const microphone = (bot: ReturnType<typeof makeBot>) => { const at = new THREE.Vector3(TIP.x, TIP.y, TIP.z).multiplyScalar(UNIT); return solids(bot).find((m) => m.position.distanceTo(at.clone().setY(at.y + HEAD_UP)) < 1e-6)!; };
const eyes = (bot: ReturnType<typeof makeBot>) => {
  for (const m of solids(bot)) { const s = { uniforms: {} as Record<string, { value: THREE.Vector4 }>, vertexShader: '', fragmentShader: '' }; m.material.onBeforeCompile(s as never, null as never); if (s.uniforms.uEyes) return s.uniforms.uEyes.value; }
  throw Error('no eyes');
};
const run = (bot: ReturnType<typeof makeBot>, seconds: number, each = () => {}) => { for (let t = 0; t < seconds; t += 1 / 60) { bot.update(1 / 60); each(); } };

test('he belongs to no company: whatever color he is given, he is the same ink', () => {
  const [a, b] = [operator(botAccent('claude')), operator(botAccent('codex'))].map((bot) => new Set(solids(bot).map((m) => m.material).filter((m) => m.color).map((m) => m.color.getHexString())));
  assert.deepEqual([...a].sort(), [...b].sort());
  const claude = solids(makeBot({ accent: botAccent('claude'), seed: 3, name: 'Claude' })).map((m) => m.material.color?.getHexString());
  assert.ok(claude.some((c) => c && !a.has(c)), 'and the others still wear their own');
});

test('he walks on two legs like everyone, and sits', () => {
  // (His feet are the lowest two of his parts.)
  const bot = operator(), low = (m: Solid) => m.getWorldPosition(new THREE.Vector3()), lowest = (bot.root.updateMatrixWorld(true), solids(bot).sort((a, b) => low(a).y - low(b).y).slice(0, 2));
  const feet = () => { bot.root.updateMatrixWorld(true); return lowest.map((m) => low(m).z); };
  run(bot, 0.5);
  const still = feet();
  bot.speed = 1.4;
  let most = 0;
  run(bot, 1.5, () => { feet().forEach((z, i) => { most = Math.max(most, Math.abs(z - still[i])); }); });
  assert.ok(most > 0.1, `his feet move (${most.toFixed(2)} m)`);
  bot.speed = 0; bot.seated = true;
  run(bot, 1.5);
  assert.ok(feet().every((z, i) => z - still[i] > 0.15), 'and they are in front of him on a chair');
  bot.dispose();
});

test('his eyes go from side to side while he thinks, close when he blinks, and rest in the middle else', () => {
  const bot = operator(), e = eyes(bot);
  run(bot, 1);
  assert.ok(Math.abs(e.x) < 0.4 && e.z > 0.05);
  bot.thinking = true;
  let left = 0, right = 0, shut = 1;
  run(bot, 12, () => { left = Math.min(left, e.x); right = Math.max(right, e.x); shut = Math.min(shut, e.z); });
  assert.ok(left < -2 && right > 2, `${left.toFixed(1)} to ${right.toFixed(1)}`);
  assert.ok(shut < 0.4, 'he blinks');
  assert.ok(right + FACE.eye.x + FACE.eye.w / 2 < FACE.head.w / 2, 'and they stay in his face');
  bot.dispose();
});

test('the microphone is lit softly while he talks, and in the color of the work else', () => {
  const bot = operator(), light = () => microphone(bot).material.emissive.clone();
  run(bot, 0.5);
  assert.equal(light().getHex(), 0, 'dark with nothing to say');
  bot.talking = true;
  let most = 0;
  run(bot, 3, () => { const c = light(); most = Math.max(most, c.r); assert.ok(Math.abs(c.r - c.b) < 0.001, 'white'); });
  assert.ok(most > 0.2 && most < 0.6, `softly (${most.toFixed(2)})`);
  bot.talking = false; bot.signal = 'wait';
  run(bot, 2);
  const asks = light();
  assert.ok(asks.r > asks.g && asks.g > asks.b, 'amber: he needs you');
  bot.signal = 'work';
  run(bot, 1);
  const works = light();
  assert.ok(works.g > works.r && works.g > works.b, 'green: working');
  bot.dispose();
});
