// Everybody in the city: each AI is told apart by its outline, nobody is wider than a car seat allows or heavier than the city can
// carry, and what each is made of has a place on every joint that moves.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';

/** A canvas that keeps what was drawn on it. */
const drew: string[] = [];
const g = new Proxy({} as Record<PropertyKey, unknown>, { set: (t, k, v) => { t[k] = v; return true; }, get: (t, k) => (k in t ? t[k] : (...a: unknown[]) => { drew.push(`${String(k)} ${a.join()}`); return { addColorStop() {} }; }) });
Object.assign(globalThis, { document: { createElement: () => ({ width: 0, height: 0, getContext: () => g }) }, Image: class {} });
const { figureOf } = await import('./cast.ts'), { botAccent, botFamily, makeBot } = await import('./bot.ts'), { drawFace } = await import('./face.ts'), { POD_SEAT } = await import('./podcar.ts');

const FAMILIES = ['claude', 'openai', 'gemini', 'grok', 'local', 'other'] as const, STEEL = 0x7d8a99, all = FAMILIES.map((f) => [f, figureOf(f, STEEL)] as const);
const JOINTS = ['torso', 'head', 'upper', 'fore', 'hand', 'thigh', 'shin', 'foot'] as const;
/** Standing, as its parts are: seen from the front. */
const standing = (family: (typeof FAMILIES)[number]) => {
  const bot = makeBot({ accent: { claude: 0xc4673f, openai: 0x2f9a7c, gemini: 0x3f7fd9, grok: 0x3a4048, local: 0xd29a2e, other: STEEL }[family], seed: 1, name: family, apart: true });
  bot.root.updateMatrixWorld(true);
  return bot;
};
const box = (o: THREE.Object3D) => { const b = new THREE.Box3(); o.traverseVisible((m) => { if ((m as THREE.Mesh).isMesh && ((m as THREE.Mesh).material as THREE.Material).depthFunc !== THREE.GreaterDepth) b.expandByObject(m, true); }); return b; };

test('there is a part for every joint, with its colors on it, and a light and a face', () => {
  for (const [family, f] of all) {
    for (const joint of JOINTS) {
      const shape = f.parts[joint];
      assert.ok(shape && shape.index && shape.attributes.color, `${family}: ${joint}`);
      const { position, normal, color } = shape.attributes;
      assert.ok([position, normal, color].every((a) => a.count === position.count && Array.from(a.array).every(Number.isFinite)), `${family}: ${joint} is whole`);
      for (let i = 0; i < normal.count; i++) { const l = Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)); assert.ok(Math.abs(l - 1) < 0.02, `${family}: ${joint} has a corner without a direction (${l})`); }
    }
    assert.ok(f.face.attributes.uv && f.light.every(Number.isFinite), family);
  }
});

test('one stands on the ground, is about as tall as the next, and fits beside a driver', () => {
  for (const [family] of all) {
    const bot = standing(family), b = box(bot.root), head = new THREE.Box3();
    assert.ok(Math.abs(b.min.y) < 0.03, `${family} stands at ${b.min.y.toFixed(3)} m`);
    assert.ok(b.max.y > 1.3 && b.max.y < 1.66, `${family} is ${b.max.y.toFixed(2)} m tall`);
    const parts = figureOf(family, STEEL).parts;
    for (const joint of ['head', 'spring'] as const) if (parts[joint]) { parts[joint].computeBoundingBox(); head.union(parts[joint].boundingBox!); }
    // (The small twin of the star floats: it is over the driver, not in the way.)
    const wide = family === 'gemini' ? 0.385 : Math.max(-head.min.x, head.max.x);
    assert.ok(wide + 0.245 < POD_SEAT.x * 2 + 0.035, `${family}: ${wide.toFixed(3)} m to its side, ${(POD_SEAT.x * 2).toFixed(2)} m to the driver`);
    bot.dispose();
  }
});

test('no two of them have the same outline', () => {
  /** The squares of 3 cm that a head covers, seen from the front. */
  const outline = (family: (typeof FAMILIES)[number]) => {
    const { head, spring } = figureOf(family, STEEL).parts, on = new Set<string>();
    for (const g of [head, spring]) if (g) for (let i = 0, p = g.attributes.position, at = (k: number) => [p.getX(g.index!.getX(k)), p.getY(g.index!.getX(k))]; i < g.index!.count; i += 3) {
      const [a, b, c] = [at(i), at(i + 1), at(i + 2)];
      for (let u = 0; u <= 1; u += 0.1) for (let v = 0; v <= 1 - u; v += 0.1) on.add([0, 1].map((k) => Math.floor((a[k] + (b[k] - a[k]) * u + (c[k] - a[k]) * v) / 0.03)).join());
    }
    return on;
  };
  const seen = FAMILIES.map(outline);
  for (const [i, a] of FAMILIES.entries()) for (const [j, b] of FAMILIES.entries()) if (j > i) {
    const both = [...seen[i]].filter((x) => seen[j].has(x)).length, alike = both / (seen[i].size + seen[j].size - both);
    assert.ok(alike < 0.75, `${a} and ${b} are ${Math.round(alike * 100)}% the same`);
  }
});

test('a city full of them is still light', () => {
  for (const [family, f] of all) {
    const count = (['torso', 'head', 'spring', ...JOINTS.slice(2), ...JOINTS.slice(2)] as const).reduce((n, j) => n + (f.parts[j]?.index!.count ?? 0) / 3, 0);
    assert.ok(count < 8500, `${family}: ${count} triangles`);
  }
});

test('whose agent it is, is said by its provider or its model', () => {
  const of = (...a: Parameters<typeof botAccent>) => botFamily(botAccent(...a));
  assert.deepEqual([of('Claude Code'), of('Codex'), of('Gemini CLI'), of('Grok Build'), of('Ollama'), of('Cursor')], ['claude', 'openai', 'gemini', 'grok', 'local', 'other']);
  assert.deepEqual([of('Cursor', 'claude-opus-5-6'), of('OpenCode', 'gpt-6.3-astra'), of('Operations')], ['claude', 'openai', 'other']);
});

test('who belongs to nobody has a color of its own', () => {
  const [a, b] = [0xf5c518, 0x2f9a7c].map((own) => figureOf('other', own)), first = (f: typeof a) => f.parts.upper!.attributes.color.array.slice(0, 3);
  assert.notDeepEqual([...first(a)], [...first(b)]);
  assert.equal(figureOf('other', 0xf5c518), a);
  assert.equal(figureOf('claude', 1), figureOf('claude', 2));
});

test('a face says how it is, and a screen says it with its prompt', () => {
  const said = (family: (typeof FAMILIES)[number], more: Partial<Parameters<typeof drawFace>[2]>) => { drew.length = 0; drawFace(g as unknown as CanvasRenderingContext2D, figureOf(family, STEEL).looks, { expr: 'calm', blink: false, gx: 0, gy: 0, mouth: 0, beat: 0, ...more }); return drew.join('|'); };
  for (const family of FAMILIES) {
    // (The llama's mouth is no drawing: it nods while it talks.)
    const faces = (['calm', 'happy', 'sad', 'read', 'wow', 'talk'] as const).slice(0, family === 'local' ? 5 : 6).map((expr) => said(family, { expr, mouth: 0.5 }));
    assert.equal(new Set(faces).size, faces.length, `${family}: every mood looks different`);
    assert.notEqual(said(family, { blink: true }), faces[0], `${family} blinks`);
    assert.notEqual(said(family, { gx: 5 }), faces[0], `${family} looks around`);
  }
  // Its line grows while it types.
  assert.equal(new Set([0, 1, 2, 3].map((beat) => said('other', { expr: 'focus', beat }))).size, 4);
});
