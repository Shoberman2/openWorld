// What lies and stands on the ground of Grand Army Plaza: paving, lawns, hedges, evergreens in boxes, benches, posts with
// chains. Everything follows the ground of the map (`y`), in the hotel's frame.
import * as THREE from 'three';
import { NO, shade, tint, type Mesher, type Tint } from './plaza-mesher.ts';
import { noise } from './plaza-look.ts';

export type Ground = (x: number, z: number) => number;
/** Colors, read off daylight photographs. */
export const G = {
  granite: tint(0xb3afa6), graniteDark: tint(0x8c8982), tan: tint(0xb59a70), tanDark: tint(0xa48c68), ring: tint(0xab9c82), ringLight: tint(0xbdae94), shell: tint(0xd2c8b4), bowl: tint(0xc8b698), marble: tint(0xece7dc), rose: tint(0xae9686), roseDark: tint(0x96806f),
  gold: tint(0xf8ca58), bronze: tint(0x6a716b), lawn: tint(0x6f8f45), earth: tint(0x7a6650), sand: tint(0xcdbfa6), cobble: tint(0xc4bcae), slab: tint(0x9d9c99), hedge: tint(0x6d8f49), yew: tint(0x55753f), iron: tint(0x1d1f1e), box: tint(0x23262a), bench: tint(0xbab5aa),
};

/** A level sheet over an outline (x, z pairs), with holes, laid on the ground in pieces of at most `step` meters. */
export function sheet(m: Mesher, outline: number[], holes: number[][], y: Ground, t: Tint, step = 5) {
  const pts = (r: number[]) => { const o: THREE.Vector2[] = []; for (let i = 0; i < r.length; i += 2) o.push(new THREE.Vector2(r[i], r[i + 1])); return o; };
  const a = pts(outline), h = holes.map(pts), all = [a, ...h].flat(), seen = new Map<string, number>(); m.at(0, 0, 0);
  const corner = (x: number, z: number) => { const k = `${x.toFixed(3)},${z.toFixed(3)}`; let v = seen.get(k); if (v === undefined) seen.set(k, (v = m.vert(x, y(x, z), z, 0, 1, 0, t, x, z))); return v; };
  const piece = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number): void => {
    const A = Math.hypot(bx - ax, bz - az), B = Math.hypot(cx - bx, cz - bz), C = Math.hypot(ax - cx, az - cz), l = Math.max(A, B, C);
    if (l <= step) { const up = (bz - az) * (cx - ax) - (bx - ax) * (cz - az); if (Math.abs(up) < 1e-6) return; if (up > 0) m.tri(corner(ax, az), corner(bx, bz), corner(cx, cz)); else m.tri(corner(ax, az), corner(cx, cz), corner(bx, bz)); }
    else if (l === A) { const x = (ax + bx) / 2, z = (az + bz) / 2; piece(ax, az, x, z, cx, cz); piece(x, z, bx, bz, cx, cz); }
    else if (l === B) { const x = (bx + cx) / 2, z = (bz + cz) / 2; piece(ax, az, bx, bz, x, z); piece(ax, az, x, z, cx, cz); }
    else { const x = (cx + ax) / 2, z = (cz + az) / 2; piece(ax, az, bx, bz, x, z); piece(x, z, bx, bz, cx, cz); }
  };
  for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(a, h)) piece(all[i].x, all[i].y, all[j].x, all[j].y, all[k].x, all[k].y);
}
/** The edge of such a sheet down into the ground. */
export function edge(m: Mesher, path: number[], y: Ground, deep: number, t: Tint, closed = true) {
  m.at(0, 0, 0); const n = path.length / 2;
  let turn = 0; for (let i = 0; i < n; i++) { const j = (i + 1) % n; turn += path[i * 2] * path[j * 2 + 1] - path[j * 2] * path[i * 2 + 1]; }
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const j = (i + 1) % n, p = turn > 0 ? j : i, q = turn > 0 ? i : j, ax = path[p * 2], az = path[p * 2 + 1], bx = path[q * 2], bz = path[q * 2 + 1], ya = y(ax, az), yb = y(bx, bz);
    m.quad(ax, ya - deep, az, bx, yb - deep, bz, bx, yb, bz, ax, ya, az, t);
  }
}

/** A clipped hedge from a to b, or a low stone kerb: `w` wide, `h` high. */
export function hedge(m: Mesher, ax: number, az: number, bx: number, bz: number, w: number, h: number, y: Ground, fine: boolean) {
  const l = Math.hypot(bx - ax, bz - az), n = fine ? Math.ceil(l / 0.55) : Math.ceil(l / 9), ex = (bx - ax) / l, ez = (bz - az) / l; m.at(0, 0, 0);
  // Its outline, from one foot over the top to the other.
  const pr = fine ? [[-0.5, 0], [-0.52, 0.45], [-0.47, 0.88], [-0.2, 1], [0.2, 1], [0.47, 0.88], [0.52, 0.45], [0.5, 0]] : [[-0.5, 0], [-0.5, 1], [0.5, 1], [0.5, 0]], k = pr.length, first = m.verts;
  for (let i = 0; i <= n; i++) for (let j = 0; j < k; j++) {
    const s = i * 31 + j * 7 + ax * 13, e = fine ? (noise(s) - 0.5) * 0.11 : 0, a = i / n * l + (fine ? (noise(s + 3) - 0.5) * 0.12 : 0), o = pr[j][0] * w + e, X = ax + ex * a - ez * o, Z = az + ez * a + ex * o, up = pr[j][1];
    const nx = pr[j][0] * 1.6, len = Math.hypot(nx, up), c = shade(G.hedge, (0.5 + 0.55 * up) * (0.82 + 0.36 * noise(s + 9)));
    m.vert(X, y(X, Z) + up * h + (up > 0.8 ? e * 0.6 : 0), Z, -ez * nx / (len || 1) + (noise(s + 5) - 0.5) * 0.5, up / (len || 1), ex * nx / (len || 1) + (noise(s + 6) - 0.5) * 0.5, c, a, j * 0.42);
  }
  for (let i = 0; i < n; i++) for (let j = 0; j + 1 < k; j++) { const a = first + i * k + j; m.tri(a, a + k + 1, a + k); m.tri(a, a + 1, a + k + 1); }
  // Its two ends.
  for (const [i, e] of [[0, -1], [n, 1]]) { const f = m.verts, a = i / n * l; for (let j = 0; j < k; j++) { const o = pr[j][0] * w, X = ax + ex * a - ez * o, Z = az + ez * a + ex * o; m.vert(X, y(X, Z) + pr[j][1] * h, Z, ex * e, 0.1, ez * e, shade(G.hedge, 0.5 + 0.5 * pr[j][1]), o, pr[j][1] * h); } for (let j = 1; j + 1 < k; j++) if (e > 0) m.tri(f, f + j, f + j + 1); else m.tri(f, f + j + 1, f + j); }
}

/** An evergreen clipped to a cone, in a dark box. */
export function boxed(m: Mesher, v: Mesher, x: number, z: number, y: Ground, fine: boolean, tall = 2.1) {
  const g = y(x, z), w = 0.6; m.at(x, z, 0, g);
  m.box(-w, w, -0.1, 1.0, -w, w, G.box, NO.bottom); if (fine) for (const s of [-1, 1]) { m.box(-w - 0.03, w + 0.03, 0.9, 1.0, s * w - 0.03, s * w + 0.03, G.box, 0); m.box(s * w - 0.03, s * w + 0.03, 0.9, 1.0, -w, w, G.box, 0); }
  m = v; m.at(x, z, 0, g); const rows = fine ? 10 : 4, seg = fine ? 14 : 6, first = m.verts;
  for (let r = 0; r <= rows; r++) for (let s = 0; s <= seg; s++) {
    const q = r / rows, a = s / seg * 6.2832 + (r % 2) * 0.26, f = 0.72 * Math.sin(Math.min(1, q * 3.4) * 1.5) * (1 - q ** 1.7) + 0.04, R = f * (fine ? 0.9 + 0.2 * noise(r * 17 + (s % seg) * 5 + x) : 1);
    m.vert(Math.sin(a) * R, 0.95 + q * tall, Math.cos(a) * R, Math.sin(a) * 0.9, 0.42, Math.cos(a) * 0.9, shade(G.yew, 0.75 + 0.5 * noise(r * 7 + (s % seg) * 11 + z)), a * 0.7, q * tall);
  }
  for (let r = 0; r < rows; r++) for (let s = 0; s < seg; s++) { const a = first + r * (seg + 1) + s, b = a + 1, w = seg + 1; m.tri(a, b, b + w); m.tri(a, b + w, a + w); }
}

/** A stone bench without a back; `turn`: which way one sits on it. */
export function bench(m: Mesher, x: number, z: number, turn: number, y: Ground, long = 1.9) {
  m.at(x, z, turn, y(x, z)); const l = long / 2;
  m.box(-l, l, 0.36, 0.48, -0.26, 0.26, G.bench, 0);
  for (const s of [-1, 1]) m.box(s * l * 0.72 - 0.11, s * l * 0.72 + 0.11, -0.1, 0.36, -0.19, 0.19, shade(G.bench, 0.85), NO.top);
}

/** Posts along a path, `gap` apart, with a chain between them. Granite ones are square with a round head, iron ones thin. */
export function posts(m: Mesher, path: number[], gap: number, y: Ground, iron: boolean, chain = true) {
  const at: [number, number][] = [];
  for (let i = 0; i + 3 < path.length; i += 2) { const l = Math.hypot(path[i + 2] - path[i], path[i + 3] - path[i + 1]), n = Math.max(1, Math.round(l / gap)); for (let k = i ? 1 : 0; k <= n; k++) at.push([path[i] + (path[i + 2] - path[i]) * k / n, path[i + 1] + (path[i + 3] - path[i + 1]) * k / n]); }
  const h = iron ? 0.78 : 0.92;
  at.forEach(([x, z], i) => {
    const g = y(x, z);
    m.at(x, z, 0, g);
    if (iron) m.lathe(0, 0, [0.035, -0.1, 0.03, h - 0.05, 0.045, h - 0.04, 0.045, h, 0.001, h + 0.03], 6, G.iron);
    else { const j = at[Math.min(i + 1, at.length - 1)], k = at[Math.max(i - 1, 0)]; m.at(x, z, Math.atan2(-(j[1] - k[1]), j[0] - k[0]), g); m.box(-0.17, 0.17, -0.1, h, -0.17, 0.17, G.granite, NO.bottom | NO.top); m.lathe(0, 0, [0.24, h, 0.17, h + 0.07, 0.001, h + 0.1], 8, G.granite); }
    if (!chain || !i) return;
    const [px, pz] = at[i - 1], g0 = y(px, pz), c = h - (iron ? 0.1 : 0.2), sag = iron ? 0.16 : 0.24; m.at(0, 0, 0);
    m.bar([0, 0.25, 0.5, 0.75, 1].flatMap((q) => [px + (x - px) * q, g0 + (g - g0) * q + c - sag * 4 * q * (1 - q), pz + (z - pz) * q]), iron ? 0.011 : 0.024, G.iron);
  });
}
