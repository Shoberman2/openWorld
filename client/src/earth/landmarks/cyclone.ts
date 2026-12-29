// The Coney Island Cyclone (1927): wooden track on a white steel frame, three laps inside each other. The whole track is measured: its line and
// its height come from the laser survey of 2014 (tools/nyc/cyclone.py), as do the roofs of station and tunnel, the sign on Surf Avenue, the
// fence and the levels of the frame's bars. How far the posts stand apart, the braces and the paint are after photographs.
import * as THREE from 'three';
import { built, glowMat, merged, solidMat, type Built } from './kit.ts';

type P3 = [number, number, number];
/** East, north (turned with the ride), height over the sea: decimeters, every 3 m, in the order the train takes them. It starts in the station. */
const TRACK = `
190,420,36,185,450,34,179,479,32,172,508,31,167,538,31,161,567,30,156,597,30,150,626,30,143,656,30,137,685,30,131,714,30,127,745,29,131,775,29,146,801,28,173,814,27,202,810,27,225,791,27,236,763,27,237,732,27,231,702,30,225,672,38,
224,642,49,227,611,61,230,581,72,234,552,85,237,522,99,239,492,113,239,462,127,238,432,140,238,402,154,237,372,167,235,342,181,235,312,194,236,281,208,235,251,222,235,221,235,235,191,248,235,161,256,234,131,258,232,101,256,228,72,
248,221,43,236,211,15,213,202,-14,179,194,-43,138,185,-71,101,176,-100,73,167,-129,53,157,-157,39,145,-185,30,133,-212,23,122,-240,20,110,-268,25,101,-296,36,95,-325,51,90,-354,69,83,-383,94,73,-412,123,63,-441,153,58,-471,178,59,
-502,196,69,-531,211,88,-556,221,113,-575,227,143,-585,229,174,-583,228,202,-571,223,226,-552,216,242,-526,206,250,-497,192,250,-468,176,247,-439,155,241,-409,130,239,-378,102,241,-348,74,244,-319,48,243,-289,30,238,-260,20,231,-231,
16,224,-201,16,218,-172,19,212,-142,26,209,-112,40,208,-82,60,209,-52,86,208,-22,116,207,8,144,207,38,167,206,68,183,206,98,193,205,128,199,204,158,200,203,188,197,205,218,189,205,248,175,202,278,156,194,308,130,187,337,101,180,367,
74,173,396,51,165,425,35,156,454,27,145,482,23,134,509,23,122,537,28,111,565,41,102,594,59,93,622,82,83,651,106,74,680,129,68,709,150,68,739,167,76,768,179,91,793,187,113,813,191,140,826,192,171,829,192,201,821,191,227,804,190,247,
780,189,258,752,189,261,721,188,262,691,185,263,661,178,264,631,164,263,601,144,261,571,117,262,541,87,263,511,61,263,481,42,264,451,31,265,421,25,265,391,23,265,361,25,265,331,32,265,301,45,264,271,65,262,241,89,262,211,113,261,181,
133,261,150,147,260,120,156,261,90,160,261,60,159,260,30,155,259,0,146,259,-30,132,258,-60,111,256,-90,84,256,-120,59,259,-150,41,263,-180,30,265,-210,24,265,-240,21,267,-270,21,268,-300,25,265,-330,36,260,-360,54,258,-390,76,257,
-420,97,256,-449,114,254,-479,125,249,-508,133,239,-536,138,221,-560,143,195,-577,147,165,-584,149,134,-581,149,106,-568,145,84,-548,141,67,-522,135,56,-494,128,50,-465,120,49,-435,109,52,-405,92,56,-375,72,61,-345,51,68,-316,35,77,
-288,25,87,-259,21,98,-231,21,110,-204,26,122,-176,37,132,-148,53,142,-120,72,152,-91,93,161,-62,112,169,-32,123,173,-2,128,172,29,128,170,58,124,170,88,117,172,118,105,175,148,86,177,178,63,178,208,43,177,238,30,174,268,24,168,297,
24,161,326,29,151,355,36,143,384,41,134,413,43,126,441,42,116,470,37,107,498,30,97,527,25,88,555,22,80,584,24,73,613,31,68,643,44,64,673,57,63,703,66,66,733,76,74,762,89,89,789,100,111,809,106,139,821,109,170,823,110,200,817,104,226,
802,94,245,779,80,255,751,65,258,720,50,257,690,36,256,660,27,255,630,23,254,600,23,253,570,23,253,540,24,253,510,25,253,480,24,252,450,24,250,420,23,248,390,23,246,360,26,244,330,32,242,300,44,240,270,59,239,240,73,240,210,82,242,
180,87,243,150,86,242,120,79,237,90,66,234,60,49,236,30,34,239,0,25,241,-30,21,240,-60,23,238,-90,30,235,-120,41,233,-150,54,231,-180,65,231,-210,72,230,-241,78,225,-271,82,212,-299,86,189,-320,88,162,-333,89,134,-334,87,106,-326,84,
82,-308,78,65,-281,70,58,-250,60,61,-219,47,71,-189,34,83,-161,27,95,-134,27,108,-106,35,120,-79,47,132,-51,60,142,-23,70,151,6,75,160,34,76,169,63,75,178,92,72,185,121,67,191,150,63,194,180,61,197,210,61,198,240,59,198,270,54,198,
300,50,198,330,46,196,360,42,194,390,39
`.split(',').map(Number);
/** The model's middle in the numbers above, and the height of the ground there. */
const U = 15.6, V = 12, GROUND = 2.3;
/** Where the frame has its level bars: a row of points in every side view of the survey. */
const LEVELS = [5.9, 9, 12.2, 15.7, 18.9, 22.3].map((z) => z - GROUND);
const HALF = 1.45, RAIL = 1;
const at = (u: number, z: number, v: number): P3 => [u - U, z - GROUND, V - v];

export interface Spot { x: number; y: number; z: number; /** Sideways to the right of the train, level. */ rx: number; rz: number; /** How much higher the left edge lies than the right. */ bank: number }
export const track: Spot[] = (() => {
  const n = TRACK.length / 3, p = Array.from({ length: n }, (_, i) => at(TRACK[i * 3] / 10, TRACK[i * 3 + 2] / 10, TRACK[i * 3 + 1] / 10)), h = (i: number) => p[(i + n) % n];
  return p.map(([x, y, z], i) => {
    const a = h(i - 1), b = h(i + 1), l = Math.hypot(b[0] - a[0], b[2] - a[2]), dx = (b[0] - a[0]) / l, dz = (b[2] - a[2]) / l;
    // In a turn the outer edge lies higher (measured: about 0.6 m in the high ones). The track never sinks into the app's flat ground.
    const turn = ((x - a[0]) * (b[2] - z) - (z - a[2]) * (b[0] - x)) / (Math.hypot(x - a[0], z - a[2]) * Math.hypot(b[0] - x, b[2] - z));
    return { x, y: Math.max(0.35, y), z, rx: -dz, rz: dx, bank: Math.max(-0.6, Math.min(0.6, turn * 2.4)) * Math.min(1, Math.max(0, y - 2) / 3) };
  });
})();

/** Triangles straight into one list: the frame has thousands of bars. */
class Bars {
  pos: number[] = []; nrm: number[] = [];
  quad(a: P3, b: P3, c: P3, d: P3) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(n[0], n[1], n[2]) || 1;
    for (const p of [a, b, c, a, c, d]) { this.pos.push(...p); this.nrm.push(n[0] / l, n[1] / l, n[2] / l); }
  }
  /** A bar without its ends, of three sides or four. */
  bar(a: P3, b: P3, t: number, sides = 3) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(d[0], d[1], d[2]); if (l < 0.05) return;
    const e = Math.abs(d[1]) > l * 0.9 ? [1, 0, 0] : [0, 1, 0]; let p = [d[1] * e[2] - d[2] * e[1], d[2] * e[0] - d[0] * e[2], d[0] * e[1] - d[1] * e[0]]; const pl = Math.hypot(p[0], p[1], p[2]); p = p.map((v) => v / pl);
    const q = [(p[1] * d[2] - p[2] * d[1]) / l, (p[2] * d[0] - p[0] * d[2]) / l, (p[0] * d[1] - p[1] * d[0]) / l], r = t * (sides === 4 ? 0.707 : 0.6);
    const c = Array.from({ length: sides }, (_, i) => { const w = ((i + 0.5) / sides) * Math.PI * 2; return [0, 1, 2].map((k) => (p[k] * Math.cos(w) + q[k] * Math.sin(w)) * r); });
    for (let i = 0; i < sides; i++) { const m = c[i], o = c[(i + 1) % sides]; this.quad([a[0] + o[0], a[1] + o[1], a[2] + o[2]], [a[0] + m[0], a[1] + m[1], a[2] + m[2]], [b[0] + m[0], b[1] + m[1], b[2] + m[2]], [b[0] + o[0], b[1] + o[1], b[2] + o[2]]); }
  }
  add(b: Built, mat: THREE.Material, detail = false) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    const m = merged([g], mat); b.group.add(m); if (detail) b.detail.push(m);
  }
}

/** The letters of its name, as strokes in a field one wide and one and a half high. */
const LETTERS: Record<string, number[][]> = {
  C: [[0.9, 1.3, 0.6, 1.5, 0.2, 1.4, 0, 1.1, 0, 0.4, 0.2, 0.1, 0.6, 0, 0.9, 0.2]], Y: [[0, 1.5, 0.45, 0.8, 0.9, 1.5], [0.45, 0.8, 0.45, 0]], L: [[0, 1.5, 0, 0, 0.85, 0]],
  O: [[0.45, 1.5, 0.1, 1.25, 0, 0.75, 0.1, 0.25, 0.45, 0, 0.8, 0.25, 0.9, 0.75, 0.8, 1.25, 0.45, 1.5]], N: [[0, 0, 0, 1.5, 0.85, 0, 0.85, 1.5]], E: [[0.85, 1.5, 0, 1.5, 0, 0, 0.85, 0], [0, 0.78, 0.7, 0.78]],
};
const NAME = [...'CYCLONE'];
/** `flat`: painted to be seen from the front only, so that the name on the far side does not show through, mirrored. */
function letter(b: Bars, c: string, put: (x: number, y: number) => P3, t: number, flat: boolean) {
  for (const s of LETTERS[c]) for (let i = 0; i + 3 < s.length; i += 2) {
    if (!flat) { b.bar(put(s[i], s[i + 1]), put(s[i + 2], s[i + 3]), t, 4); continue; }
    const [x0, y0, x1, y1] = s.slice(i, i + 4), l = Math.hypot(x1 - x0, y1 - y0), ex = ((x1 - x0) / l) * t / 2, ey = ((y1 - y0) / l) * t / 2;
    b.quad(put(x0 - ex + ey, y0 - ey - ex), put(x1 + ex + ey, y1 + ey - ex), put(x1 + ex - ey, y1 + ey + ex), put(x0 - ex - ey, y0 - ey + ex));
  }
}

export function cyclone(): Built {
  const b = built(), white = solidMat('cyclone-white', 0xe6e3da, 0.7, 0.05), frame = new Bars(), fine = new Bars(), wood = new Bars(), steel = new Bars(), red = new Bars(), N = track.length;
  const next = (i: number) => track[(i + 1) % N];
  const edge = (s: Spot, side: number, up = 0, w = HALF): P3 => [s.x + s.rx * side * w, s.y - (side * s.bank) / 2 + up, s.z + s.rz * side * w];
  /** Another lap at this place: how much higher (or lower) it runs, asked with what it needs around it. */
  const near = (x: number, z: number, r: number, own: number, f: (s: Spot) => boolean) => track.some((s, j) => { const d = Math.abs(j - own); return Math.min(d, N - d) > 4 && Math.hypot(s.x - x, s.z - z) < r && f(s); });
  // A bar may stand anywhere except where a train of another lap comes through.
  const free = (a: P3, c: P3, own: number) => [0.15, 0.5, 0.85].every((t) => { const y = a[1] + (c[1] - a[1]) * t; return !near(a[0] + (c[0] - a[0]) * t, a[2] + (c[2] - a[2]) * t, 1.5, own, (s) => y > s.y - 0.5 && y < s.y + 2.4); });
  // The tunnel over the last brakes and the station's roof cover the track from here on.
  const roofed = (s: Spot, i: number) => i > N * 0.9 && V - s.z > 3 || i < 12;
  const isRed = (i: number) => (i > 18 && i < 52) || (i > 96 && i < 114);

  for (let i = 0; i < N; i++) {
    const s = track[i], o = next(i), L = edge(s, -1), R = edge(s, 1), L2 = edge(o, -1), R2 = edge(o, 1), down = (p: P3, d: number): P3 => [p[0], p[1] - d, p[2]];
    // The track: planks from edge to edge, brown and unpainted, with the two rails on them.
    wood.quad(L, L2, R2, R); wood.quad(down(L, 0.3), down(R, 0.3), down(R2, 0.3), down(L2, 0.3)); wood.quad(down(L, 0.3), down(L2, 0.3), L2, L); wood.quad(down(R, 0.3), R, R2, down(R2, 0.3));
    for (const side of [-1, 1]) steel.bar(edge(s, side, 0.12, 0.55), edge(o, side, 0.12, 0.55), 0.16, 3);
    if (roofed(s, i)) continue;
    // What carries it: two posts every 3 m, up to the hand rails. Under a higher lap at the same place its posts are the ones.
    const own = !near(s.x, s.z, 1.3, i, (q) => q.y > s.y + 1), ownNext = !near(o.x, o.z, 1.3, i + 1, (q) => q.y > o.y + 1);
    for (const side of [-1, 1]) {
      const p = edge(s, side), q = edge(o, side), top: P3 = [p[0], p[1] + RAIL, p[2]], far: P3 = [q[0], q[1] + RAIL, q[2]], rail = isRed(i) ? red : frame;
      rail.bar(top, far, 0.13); fine.bar([p[0], p[1] + 0.5, p[2]], [q[0], q[1] + 0.5, q[2]], 0.09);
      // A post that would stand on a lap below ends over it.
      let foot = 0; for (const l of track) if (l !== s && l.y + 2.4 < p[1] && l.y > 0 && Math.hypot(l.x - p[0], l.z - p[2]) < 1.5) foot = Math.max(foot, l.y + 2.4);
      if (!own || !free([p[0], 0, p[2]], [p[0], p[1] - 0.6, p[2]], i)) foot = Math.max(foot, p[1] - 0.6);
      frame.bar([p[0], foot, p[2]], top, 0.2, 4);
      if (!own || !ownNext) continue;
      const low = Math.min(p[1], q[1]) - 0.5; let y0 = 0;
      for (let k = 0; k <= LEVELS.length; k++) {
        const y1 = LEVELS[k] ?? 99; if (y1 < low) { const a: P3 = [p[0], y1, p[2]], c: P3 = [q[0], y1, q[2]]; if (free(a, c, i)) frame.bar(a, c, 0.13); }
        // One brace in every other field, leaning to and fro.
        const t0 = y0, t1 = Math.min(y1, low); if (t1 - t0 > 1.2 && (i + k) % 2 === 0) { const a: P3 = [p[0], (i >> 1) % 2 ? t0 : t1, p[2]], c: P3 = [q[0], (i >> 1) % 2 ? t1 : t0, q[2]]; if (free(a, c, i)) frame.bar(a, c, 0.11); }
        if (y1 >= low) break; y0 = y1;
      }
    }
    if (own) for (const y of LEVELS) if (y < Math.min(L[1], R[1]) - 0.5) { const a: P3 = [L[0], y, L[2]], c: P3 = [R[0], y, R[2]]; if (free(a, c, i)) fine.bar(a, c, 0.13); }
  }

  const clad = new Bars(), roof = new Bars(), sheet = (a: P3, c: P3, y0: number, y1: number, y2 = y1) => clad.quad([a[0], y0, a[2]], [c[0], y0, c[2]], [c[0], y2, c[2]], [a[0], y1, a[2]]);
  // The tunnel: north, west and east edge of its roof, and the roof's height.
  const TUNNEL = [[3, 15, 20.2, 10.3], [12, 16.8, 21.6, 10.5], [20, 17.6, 22, 9.9], [30, 17.6, 22, 9], [36, 17.2, 22, 8.2], [43, 17.2, 21.9, 7.7]];
  for (let i = 0; i + 1 < TUNNEL.length; i++) {
    const [v, w, e, z] = TUNNEL[i], [v2, w2, e2, z2] = TUNNEL[i + 1]; roof.quad(at(w, z, v), at(e, z, v), at(e2, z2, v2), at(w2, z2, v2));
    sheet(at(w, z, v), at(w2, z2, v2), i < 2 ? 2.4 : 0, z - GROUND, z2 - GROUND); sheet(at(e, z, v), at(e2, z2, v2), i < 2 ? 2.4 : 0, z - GROUND, z2 - GROUND);
  }
  // The station: a gable roof on posts, a platform on either side of the track.
  const HALL = [[43, 17.2, 21.9], [50.6, 14.9, 21.6], [59.7, 12.2, 19.3], [72.8, 9.1, 16.6]], EAVES = 7.35, RIDGE = 8.3;
  for (let i = 0; i + 1 < HALL.length; i++) {
    const [v, w, e] = HALL[i], [v2, w2, e2] = HALL[i + 1], m = (w + e) / 2, m2 = (w2 + e2) / 2;
    roof.quad(at(w, EAVES, v), at(m, RIDGE, v), at(m2, RIDGE, v2), at(w2, EAVES, v2)); roof.quad(at(m, RIDGE, v), at(e, EAVES, v), at(e2, EAVES, v2), at(m2, RIDGE, v2));
    for (const [a, c] of [[at(w, 0, v), at(w2, 0, v2)], [at(e, 0, v), at(e2, 0, v2)]]) { const y = EAVES - GROUND; sheet(a, c, y - 0.7, y); for (let k = 0; k < 3; k++) { const x = a[0] + ((c[0] - a[0]) * k) / 3, z = a[2] + ((c[2] - a[2]) * k) / 3; frame.bar([x, 0, z], [x, y, z], 0.22, 4); } }
  }
  for (const [v, w, e] of [HALL[0], HALL[3]]) { const m = (w + e) / 2; clad.quad(at(w, EAVES, v), at(e, EAVES, v), at((m + e) / 2, (EAVES + RIDGE) / 2, v), at(m, RIDGE, v)); }
  for (let i = 0; i < 10; i++) { const s = track[i + 1], o = track[i + 2], y = 1.3; for (const side of [-1, 1]) { const p = (q: Spot, w: number, h: number): P3 => [q.x + q.rx * side * w, h, q.z + q.rz * side * w], a = p(s, 1.5, y), c = p(o, 1.5, y), d = p(o, 3, y), f = p(s, 3, y); wood.quad(a, c, d, f); clad.quad(p(s, 1.5, 0), p(o, 1.5, 0), c, a); clad.quad(p(s, 3, 0), p(o, 3, 0), d, f); } }
  // The low house beside it with the lift's machine, and the stand on the corner of Surf Avenue.
  const house = (r: [number, number][], z: number) => { for (let i = 0; i < r.length; i++) sheet(at(r[i][0], 0, r[i][1]), at(r[(i + 1) % r.length][0], 0, r[(i + 1) % r.length][1]), 0, z - GROUND); roof.quad(at(r[0][0], z, r[0][1]), at(r[1][0], z, r[1][1]), at(r[2][0], z, r[2][1]), at(r[3][0], z, r[3][1])); };
  house([[16.8, 72.5], [22, 72.5], [22.2, 62], [18.8, 62]], 5.1); house([[21.4, 84.6], [27.4, 84.6], [27.4, 79.4], [21.4, 79.4]], 5.7);
  // The white fence: 2.7 m high along the whole east side and the south of the west side.
  sheet(at(28.2, 0, 77), at(28.2, 0, -62), 0, 2.7); sheet(at(4.2, 0, -62), at(4.2, 0, 0), 0, 2.7); sheet(at(4.2, 0, -62), at(28.2, 0, -62), 0, 2.7);

  // Its name: in red under the crest of the lift, to either side; and upright on the sign over Surf Avenue (measured 14 m high).
  const lit = new Bars(), upright = new Bars(), sign = new Bars(), lift = (v: number) => { let k = 24; for (let i = 24; i < 46; i++) if (Math.abs(V - track[i].z - v) < Math.abs(V - track[k].z - v)) k = i; const a = track[k], o = track[k + (V - a.z > v ? 1 : -1)], t = (V - a.z - v) / ((V - a.z) - (V - o.z)); return { x: a.x + (o.x - a.x) * t, y: a.y + (o.y - a.y) * t }; };
  for (const side of [-1, 1]) NAME.forEach((c, i) => { const v0 = side > 0 ? 4.5 + i * 2.3 : 20.6 - i * 2.3; letter(lit, c, (x, y) => { const v = v0 + side * x * 1.7, l = lift(Math.min(20, Math.max(4.5, v0 + side * 0.8))); return [l.x + side * 1.75, l.y - 2.7 + y * 1.7, V - v]; }, 0.2, true); });
  const S0 = 84.6, S1 = 86.7, SX = 17.2 - U; // the panel
  for (const s of [-1, 1]) { const f: P3[] = [[SX + s * 0.25, 4.1, V - S0], [SX + s * 0.25, 4.1, V - S1], [SX + s * 0.25, 17.8, V - S1], [SX + s * 0.25, 17.8, V - S0]]; if (s > 0) sign.quad(f[0], f[1], f[2], f[3]); else sign.quad(f[1], f[0], f[3], f[2]); }
  for (const [v, y0, y1] of [[S0, 4.1, 17.8], [S1, 4.1, 17.8]]) sign.quad([SX - 0.25, y0, V - v], [SX + 0.25, y0, V - v], [SX + 0.25, y1, V - v], [SX - 0.25, y1, V - v]);
  for (const y of [4.1, 17.8]) sign.quad([SX - 0.25, y, V - S0], [SX + 0.25, y, V - S0], [SX + 0.25, y, V - S1], [SX - 0.25, y, V - S1]);
  for (const side of [-1, 1]) NAME.forEach((c, i) => letter(upright, c, (x, y) => [SX + side * 0.32, 15.9 - i * 1.86 + y * 0.9, V - (side > 0 ? S0 + 0.5 + x * 1.2 : S1 - 0.5 - x * 1.2)], 0.2, false));
  for (const y of [6.7, 13.4]) frame.bar([SX, y, V - 83], [SX, y, V - S0], 0.14);
  // Three flagpoles on the crest.
  for (const v of [12, 13.5, 15]) { const l = lift(v); fine.bar([l.x, l.y, V - v], [l.x, 26.4, V - v], 0.09); }

  const both = (key: string, color: number, rough: number) => { const m = solidMat(key, color, rough, 0); m.side = THREE.DoubleSide; return m; };
  frame.add(b, white); fine.add(b, white, true); wood.add(b, both('cyclone-wood', 0x6a5444, 0.9)); steel.add(b, solidMat('cyclone-rail', 0x54504c, 0.45, 0.6), true); red.add(b, solidMat('cyclone-red', 0xb23333, 0.6, 0.05));
  clad.add(b, both('cyclone-clad', 0xe2dfd6, 0.8)); roof.add(b, both('cyclone-roof', 0xbfbcb4, 0.85)); sign.add(b, both('cyclone-sign', 0xa79a2f, 0.6));
  lit.add(b, solidMat('cyclone-name', 0xb5282c, 0.5, 0.05, 0xff2a1a, 0.15)); upright.add(b, glowMat('cyclone-lamp', 0xff7a3c, 0.75, 3), false);

  // To bump into: the roofs and houses, the fence, and the track wherever it is high.
  const ring = (...p: P3[]) => p.flatMap((q) => [q[0], q[2]]);
  b.solids.push({ ring: ring(at(17.2, 0, 43), at(21.9, 0, 43), at(16.6, 0, 72.8), at(9.1, 0, 72.8)), y0: EAVES - GROUND - 0.3, y1: RIDGE - GROUND });
  b.solids.push({ ring: ring(at(16.8, 0, 72.5), at(22, 0, 72.5), at(22.2, 0, 62), at(18.8, 0, 62)), y0: 0, y1: 2.8 }, { ring: ring(at(21.4, 0, 84.6), at(27.4, 0, 84.6), at(27.4, 0, 79.4), at(21.4, 0, 79.4)), y0: 0, y1: 3.4 });
  b.solids.push({ ring: ring(at(28.1, 0, 77), at(28.3, 0, 77), at(28.3, 0, -62), at(28.1, 0, -62)), y0: 0, y1: 2.7 });
  for (let i = 0; i < N; i += 3) { const s = track[i], o = track[(i + 3) % N]; if (Math.max(s.y, o.y) > 3) b.solids.push({ ring: [...[edge(s, -1), edge(s, 1), edge(o, 1), edge(o, -1)].flatMap((p) => [p[0], p[2]])], y0: Math.max(0, Math.min(s.y, o.y) - 0.5), y1: Math.max(s.y, o.y) + RAIL }); }
  return b;
}
