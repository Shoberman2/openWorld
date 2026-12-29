// The statues of Grand Army Plaza, put together from clay after photographs of the originals: the gilded Sherman Monument
// (rider, horse and the winged Victory who walks ahead of them) and the Pulitzer Fountain's Pomona, ram's-head horns and
// scroll shells. Every figure stands in its own frame: x to its left, y up, z the way it faces, in life size.
import { Clay, leaf, put, type Place } from './plaza-clay.ts';
import { shade, type Mesher, type Tint } from './plaza-mesher.ts';

/** How finely a figure is made: the step of its skin (m), and what is only made close up. */
export interface Fine { cell: number; fat: number; small: boolean }
export const CLOSE: Fine = { cell: 1, fat: 0, small: true }, COARSE: Fine = { cell: 3.2, fat: 0.02, small: false };

/** A bay horse at a walk: the right foreleg raised, the left hind leg swinging forward. */
function horse() {
  const c = new Clay();
  // Barrel, croup, chest, withers.
  c.limb([0, 1.2, -0.5], [0, 1.18, 0.26], 0.335, 0.34, { flat: [1, 0, 0, 0.84] }).lump([0, 1.25, -0.8], 0.335, { flat: [1, 0, 0, 0.9], soft: 0.12 }).lump([0, 1.19, 0.48], 0.29, { flat: [1, 0, 0, 0.88], soft: 0.12 })
    .limb([0, 1.45, 0.28], [0, 1.4, -0.16], 0.13, 0.12, { soft: 0.12 }).lump([0.12, 1.12, 0.64], 0.12, { soft: 0.08 }).lump([-0.12, 1.12, 0.64], 0.12, { soft: 0.08 });
  // The neck carried high, the mane blown to the right, the head with its mouth open.
  c.line([0, 1.34, 0.42, 0.25, 0, 1.66, 0.55, 0.195, 0, 1.92, 0.6, 0.15, 0, 2.1, 0.63, 0.12], { flat: [1, 0, 0, 0.62], soft: 0.1 });
  c.line([-0.03, 2.25, 0.59, 0.05, -0.07, 2.02, 0.45, 0.085, -0.1, 1.76, 0.34, 0.09, -0.1, 1.54, 0.2, 0.05], { flat: [1, 0, 0, 0.6], soft: 0.03, folds: [0.014, 9, 1.4] });
  c.limb([0, 2.16, 0.65], [0, 2.07, 0.92], 0.122, 0.088, { flat: [1, 0, 0, 0.78], soft: 0.04 }).limb([0, 2.09, 0.88], [0, 1.99, 1.12], 0.084, 0.07, { flat: [1, 0, 0, 0.85], soft: 0.04 })
    .lump([0, 2.04, 0.73], 0.15, { flat: [1, 0, 0, 0.6], soft: 0.05 }).limb([0, 1.98, 0.82], [0, 1.865, 1.01], 0.066, 0.04, { soft: 0.02 })
    .lump([0.052, 2.01, 1.155], 0.035, { soft: 0.03 }).lump([-0.052, 2.01, 1.155], 0.035, { soft: 0.03 }).lump([0.057, 2.015, 1.192], 0.018, { cut: true, soft: 0.01 }).lump([-0.057, 2.015, 1.192], 0.018, { cut: true, soft: 0.01 }).lump([0.085, 2.15, 0.79], 0.032, { soft: 0.02 }).lump([-0.085, 2.15, 0.79], 0.032, { soft: 0.02 });
  for (const s of [-1, 1]) c.limb([s * 0.055, 2.23, 0.62], [s * 0.075, 2.37, 0.59], 0.044, 0.012, { flat: [0, 0, 1, 0.6], soft: 0.02 });
  // Forelegs: the right one raised, the left one under him and slanting back.
  c.line([-0.16, 1.12, 0.44, 0.15, -0.17, 0.93, 0.56, 0.11, -0.18, 0.67, 0.86, 0.068, -0.175, 0.61, 0.88, 0.062, -0.17, 0.35, 0.79, 0.04, -0.17, 0.3, 0.74, 0.05], { soft: 0.06 }).limb([-0.17, 0.28, 0.7], [-0.17, 0.23, 0.57], 0.045, 0.07, { soft: 0.02 });
  c.line([0.16, 1.12, 0.42, 0.15, 0.17, 0.88, 0.38, 0.1, 0.17, 0.53, 0.27, 0.064, 0.17, 0.47, 0.25, 0.06, 0.17, 0.18, 0.09, 0.04, 0.17, 0.13, 0.08, 0.05], { soft: 0.06 }).limb([0.17, 0.1, 0.1], [0.17, 0.035, 0.14], 0.046, 0.072, { soft: 0.02 });
  // Hind legs: the left one coming forward, the right one still on the ground far behind.
  c.line([0.15, 1.2, -0.8, 0.24, 0.18, 0.92, -0.62, 0.155, 0.18, 0.7, -0.63, 0.09, 0.18, 0.52, -0.71, 0.066, 0.18, 0.46, -0.69, 0.056, 0.18, 0.21, -0.45, 0.042, 0.18, 0.16, -0.41, 0.052], { soft: 0.07 }).limb([0.18, 0.12, -0.39], [0.18, 0.01, -0.34], 0.045, 0.068, { soft: 0.02 });
  c.line([-0.15, 1.2, -0.84, 0.24, -0.18, 0.9, -0.83, 0.15, -0.18, 0.67, -1.04, 0.088, -0.18, 0.54, -1.21, 0.064, -0.18, 0.48, -1.22, 0.056, -0.18, 0.09, -1.34, 0.043, -0.18, 0.01, -1.36, 0.052], { soft: 0.07 }).limb([-0.18, -0.03, -1.35], [-0.18, -0.13, -1.3], 0.046, 0.072, { soft: 0.02 });
  // The tail streams out behind.
  c.line([0, 1.43, -1.05, 0.055, 0.02, 1.34, -1.26, 0.085, 0.04, 1.07, -1.53, 0.1, 0.05, 0.82, -1.76, 0.07, 0.06, 0.6, -1.94, 0.015], { flat: [1, 0, 0, 0.7], soft: 0.03, folds: [0.016, 8, 0.8] });
  // Saddle cloth, girth.
  c.limb([0, 1.29, -0.64], [0, 1.28, 0.08], 0.345, 0.335, { flat: [1, 0, 0, 0.9], soft: 0.012 });
  return c;
}

/** A head, 0.24 m from chin to crown, its zero where the neck begins; it looks along z. `hair`: cut short with a beard, or waved and tied in a knot behind. */
function head(hair: 'short' | 'knot') {
  const c = new Clay(), man = hair === 'short';
  c.limb([0, -0.05, -0.01], [0, 0.03, 0], man ? 0.058 : 0.047, man ? 0.056 : 0.044, { soft: 0.02 })
    .lump([0, 0.135, 0.0], 0.094, { flat: [1, 0, 0, 0.82], soft: 0.03 }).lump([0, 0.085, 0.045], 0.062, { flat: [1, 0, 0, 0.92], soft: 0.03 }).limb([-0.02, 0.03, 0.062], [0.02, 0.03, 0.062], man ? 0.03 : 0.024, man ? 0.03 : 0.024, { soft: 0.025 })
    // Brow, nose, lips, the hollows of the eyes.
    .limb([-0.036, 0.137, 0.076], [0.036, 0.137, 0.076], 0.014, 0.014, { soft: 0.016 }).limb([0, 0.128, 0.09], [0, 0.092, 0.112], 0.008, 0.013, { soft: 0.01 }).limb([-0.016, 0.06, 0.09], [0.016, 0.06, 0.09], 0.01, 0.01, { soft: 0.008 })
    .lump([0.032, 0.115, 0.098], 0.013, { cut: true, soft: 0.012 }).lump([-0.032, 0.115, 0.098], 0.013, { cut: true, soft: 0.012 });
  for (const s of [-1, 1]) c.lump([s * 0.031, 0.114, 0.076], 0.011, { soft: 0.004 }).lump([s * 0.077, 0.105, 0.0], 0.02, { flat: [1, 0, 0, 0.6], soft: 0.006 });
  if (man) c.lump([0, 0.155, -0.016], 0.096, { flat: [1, 0, 0, 0.86], soft: 0.006, folds: [0.004, 16] }).limb([-0.045, 0.19, 0.03], [0.045, 0.19, 0.035], 0.034, 0.03, { soft: 0.012, folds: [0.004, 7] }).line([-0.066, 0.075, 0.022, 0.02, -0.04, 0.026, 0.062, 0.022, 0, 0.012, 0.074, 0.025, 0.04, 0.026, 0.062, 0.022, 0.066, 0.075, 0.022, 0.02], { soft: 0.012, folds: [0.003, 9] });
  else {
    c.lump([0, 0.152, -0.02], 0.1, { flat: [1, 0, 0, 0.88], soft: 0.008 }).lump([0, 0.125, -0.115], 0.046, { soft: 0.02, folds: [0.006, 7] });
    // Waves of hair from the parting over the ears to the knot.
    for (const s of [-1, 1]) c.line([s * 0.008, 0.215, 0.052, 0.018, s * 0.056, 0.176, 0.054, 0.021, s * 0.083, 0.122, 0.012, 0.023, s * 0.05, 0.112, -0.075, 0.026], { soft: 0.012, folds: [0.005, 4, 2] });
  }
  return c;
}
const HEAD = 0.0135;

/** The general, bareheaded, his cape blown back, reins in his left hand, his hat at his right thigh. In the horse's frame. */
function rider() {
  const c = new Clay();
  c.lump([0, 1.66, -0.04], 0.18, { flat: [0, 0, 1, 0.85] }).line([0, 1.7, -0.03, 0.15, 0, 1.86, -0.01, 0.145, 0, 2.03, 0, 0.17, 0, 2.12, -0.01, 0.13], { flat: [0, 0, 1, 0.74], soft: 0.08 })
    .limb([-0.17, 2.13, -0.01], [0.17, 2.13, -0.01], 0.075, 0.075, { soft: 0.07 }).limb([0, 2.18, 0], [0, 2.24, 0.01], 0.066, 0.056, { soft: 0.03 }).limb([0, 2.215, 0.005], [0, 2.235, 0.005], 0.076, 0.072, { soft: 0.01 });
  // The front of his buttoned coat, belt and collar.
  c.limb([0, 2.1, 0.115], [0, 1.78, 0.115], 0.018, 0.014, { soft: 0.02 }).limb([0, 1.8, -0.01], [0, 1.82, -0.01], 0.162, 0.16, { flat: [0, 0, 1, 0.78], soft: 0.008 });
  // Coat skirts, legs, boots.
  for (const s of [-1, 1]) {
    c.line([s * 0.1, 1.68, 0, 0.125, s * 0.23, 1.55, 0.09, 0.118, s * 0.31, 1.36, 0.13, 0.092], { soft: 0.06, folds: [0.007, 5, 0.3] });
    c.line([s * 0.31, 1.35, 0.13, 0.09, s * 0.33, 1.12, 0.0, 0.074, s * 0.335, 0.93, -0.12, 0.052, s * 0.335, 0.89, -0.14, 0.05], { soft: 0.03 }).limb([s * 0.335, 0.86, -0.18], [s * 0.345, 0.89, 0.04], 0.046, 0.036, { soft: 0.02 }).limb([s * 0.335, 0.822, -0.12], [s * 0.345, 0.832, -0.01], 0.05, 0.05, { flat: [0, 1, 0, 0.25], soft: 0.005 });
    c.limb([s * 0.12, 1.66, -0.08], [s * 0.27, 1.42, -0.06], 0.14, 0.11, { flat: [s * 0.8, 0.5, 0, 0.45], soft: 0.03, folds: [0.012, 7, 0.2] });
  }
  // The right arm hangs, hat in hand; the left hand holds the reins.
  c.line([-0.2, 2.11, -0.01, 0.075, -0.29, 1.86, -0.09, 0.07, -0.29, 1.71, -0.02, 0.056], { soft: 0.03, folds: [0.005, 5, 0.6] }).lump([-0.29, 1.66, 0.0], 0.045, { soft: 0.02 }).limb([-0.37, 1.53, -0.08], [-0.37, 1.54, -0.08], 0.17, 0.17, { flat: [1, 0.2, 0, 0.12], soft: 0.01 }).lump([-0.41, 1.54, -0.08], 0.08, { flat: [1, 0, 0, 0.8], soft: 0.02 });
  c.line([0.2, 2.11, -0.01, 0.075, 0.3, 1.88, -0.03, 0.07, 0.12, 1.76, 0.24, 0.055], { soft: 0.03, folds: [0.005, 5, 0.6] }).lump([0.06, 1.74, 0.3], 0.045, { soft: 0.02 });
  // The cape.
  c.limb([-0.16, 2.15, -0.05], [0.16, 2.15, -0.05], 0.085, 0.085, { soft: 0.03, flat: [0, 1, 0, 0.6] });
  c.line([-0.03, 2.13, -0.13, 0.19, -0.05, 2.02, -0.34, 0.25, -0.07, 1.83, -0.53, 0.29, -0.06, 1.67, -0.67, 0.25], { flat: [0, 0.55, 0.84, 0.22], soft: 0.03, folds: [0.02, 6, 0.15] });
  return c;
}

/** The bones of her wings: the left one spread out behind her, the right one hanging down between her and the horse. */
const WING = { 1: [[0.1, 1.38, 0.11], [0.2, 1.62, -0.12], [0.27, 1.58, -0.38], [0.31, 1.42, -0.62]], [-1]: [[0.1, 1.38, 0.11], [0.18, 1.67, -0.04], [0.22, 1.65, -0.2], [0.25, 1.52, -0.34]] };
/** Victory: she strides ahead in a blowing gown, the right arm stretched out, a palm branch in her left hand. */
function victory() {
  const c = new Clay();
  c.line([0, 1.0, 0.1, 0.15, 0, 1.14, 0.17, 0.118, 0, 1.32, 0.22, 0.135, 0, 1.42, 0.23, 0.1], { flat: [0, 0, 1, 0.8], soft: 0.06, folds: [0.007, 11, 0.4] }).limb([-0.15, 1.45, 0.24], [0.15, 1.44, 0.23], 0.052, 0.052, { soft: 0.05 })
    .lump([0.065, 1.32, 0.29], 0.064, { soft: 0.06 }).lump([-0.065, 1.33, 0.29], 0.064, { soft: 0.06 });
  // The bloused gown over her belt, its hem flying, the skirt pressed to the leg in front and blown back behind.
  c.limb([0, 1.31, 0.23], [0, 1.2, 0.19], 0.15, 0.165, { soft: 0.012, flat: [0, 0, 1, 0.85], folds: [0.014, 12, 0.3] }).limb([0, 1.135, 0.165], [0, 1.15, 0.17], 0.122, 0.122, { flat: [0, 0, 1, 0.9], soft: 0.004 }).line([0, 1.09, 0.14, 0.13, 0.01, 0.98, 0.08, 0.19, 0, 0.8, -0.02, 0.25], { soft: 0.006, flat: [0, 0, 1, 0.88], folds: [0.024, 10, 0.35] });
  c.line([0.03, 0.95, 0.12, 0.13, 0.05, 0.55, 0.17, 0.115, 0.06, 0.2, 0.02, 0.13], { soft: 0.02, folds: [0.02, 9, 0.2] });
  c.line([-0.03, 0.92, 0.05, 0.15, -0.06, 0.58, -0.2, 0.21, -0.08, 0.3, -0.5, 0.22, -0.09, 0.3, -0.7, 0.12], { soft: 0.07, folds: [0.028, 9, 0.35], flat: [1, 0, 0, 0.85] }).line([0, 0.6, -0.02, 0.15, 0, 0.24, -0.12, 0.2, 0, 0.12, -0.2, 0.17], { soft: 0.08, folds: [0.026, 10, 0.2] });
  c.limb([0.12, 0.98, 0.04], [0.18, 0.74, -0.28], 0.09, 0.03, { soft: 0.03, folds: [0.02, 5, 0.4] }).limb([-0.12, 0.98, 0.04], [-0.2, 0.76, -0.28], 0.09, 0.03, { soft: 0.03, folds: [0.02, 5, 0.4] });
  // Feet, neck.
  c.limb([0.06, 0.14, 0.02], [0.06, 0.06, 0.05], 0.045, 0.045, { soft: 0.02 }).limb([0.06, 0.045, 0.05], [0.075, 0.025, 0.21], 0.042, 0.03, { soft: 0.02 }).limb([-0.1, 0.34, -0.56], [-0.1, 0.26, -0.54], 0.04, 0.034, { soft: 0.02 }).limb([-0.1, 0.24, -0.56], [-0.1, 0.2, -0.42], 0.034, 0.028, { soft: 0.02 });
  c.limb([0, 1.47, 0.24], [0, 1.53, 0.26], 0.05, 0.045, { soft: 0.03 });
  // Arms: the right one stretched ahead and up, the left one bent, holding the palm branch.
  c.line([-0.16, 1.45, 0.24, 0.056, -0.22, 1.56, 0.47, 0.045, -0.33, 1.74, 0.7, 0.03], { soft: 0.03 }).limb([-0.33, 1.74, 0.7], [-0.38, 1.8, 0.76], 0.03, 0.044, { soft: 0.02, flat: [0.3, 0.75, -0.6, 0.6] });
  c.line([0.16, 1.43, 0.22, 0.056, 0.31, 1.26, 0.06, 0.045, 0.45, 1.34, 0.22, 0.031], { soft: 0.03 }).lump([0.46, 1.35, 0.24], 0.038, { soft: 0.02 });
  for (const s of [-1, 1]) c.limb([s * 0.16, 1.45, 0.22], [s * 0.21, 1.3, 0.18], 0.075, 0.05, { soft: 0.03, folds: [0.012, 6, 0.4] });
  // The arms of her wings.
  for (const s of [-1, 1] as const) c.line(WING[s].flatMap((p, i) => [s * p[0] * (i ? 1 : 0.8), p[1] + 0.01, p[2], [0.06, 0.055, 0.045, 0.02][i]]), { soft: 0.03, flat: [1, 0, 0, 0.6] });
  return c;
}
/** Her wings' feathers, the laurel leaves in her hair, the palm branch. `s`: how large she is. */
function plumes(m: Mesher, t: Tint, w: Place, small: boolean) {
  const s = w.s ?? 1; m.at(w.x ?? 0, w.z ?? 0, w.turn ?? 0, w.y ?? 0);
  const L = (a: number[], b: number[], side: number[], wide: number, k: number, bend = 0, blunt = 0.35) => leaf(m, [a[0] * s, a[1] * s, a[2] * s], [b[0] * s, b[1] * s, b[2] * s], side as [number, number, number], wide * s, shade(t, k), bend, blunt);
  for (const e of [-1, 1] as const) {
    const bone = (q: number) => { const p = WING[e], i = Math.min(2, Math.floor(q * 3)), f = q * 3 - i; return p[i].map((v, n) => (v + (p[i + 1][n] - v) * f) * (n === 0 ? e : 1)); };
    // Three rows, the long ones innermost.
    for (const [n, long, wide, out] of small ? [[12, 1, 0.13, 0], [10, 0.62, 0.12, 0.014], [9, 0.36, 0.1, 0.026]] : [[6, 1, 0.24, 0]]) for (let i = 0; i < n; i++) {
      const q = 1 - i / (n - 1) * 0.94, a = bone(q), turn = e > 0 ? 0.42 + (1 - q) * 0.95 : 1.2 + (1 - q) * 0.4, l = long * (0.32 + 0.24 * Math.sin(Math.min(1, q * 1.15) * 1.7));
      a[0] += e * out;
      L(a, [a[0] + e * 0.05 * l, a[1] - Math.sin(turn) * l, a[2] - Math.cos(turn) * l], [0, Math.cos(turn), -Math.sin(turn)], wide, 0.86 + 0.14 * ((i * 7) % 5) / 4, e * 0.03, 0.4);
    }
  }
  const stem = (q: number) => [0.47 - 0.05 * q * q, 0.84 + 1.2 * q, 0.28 - 0.1 * q];
  if (small) {
    for (let i = 0; i < 18; i++) { const e = i % 2 ? 1 : -1, a = e * (0.12 + (i >> 1) * 0.3); L([Math.sin(a) * 0.092, 1.705, 0.245 + Math.cos(a) * 0.103], [Math.sin(a - e * 0.35) * 0.112, 1.738 + (i % 3) * 0.01, 0.245 + Math.cos(a - e * 0.35) * 0.122], [Math.cos(a) * 0.4, 0.8, -Math.sin(a) * 0.4], 0.034, 1, 0.05, 0.1); }
    // The fingers of the outstretched hand.
    for (let i = 0; i < 5; i++) { const q = (i - 2) * 0.016, l = i ? 0.09 - Math.abs(i - 2) * 0.012 : 0.055, at = (k: number, w: number) => [(-0.375 + q * w - l * k * 0.45) * s, (1.8 + q * w * 0.5 + l * k * 0.75) * s, (0.755 - q * w * 0.4 + l * k * 0.6) * s]; m.bar([...at(0, 1), ...at(0.6, 1.8), ...at(1.2, 2.4)], 0.012 * s, t, 0.007 * s); }
    for (let i = 0; i < 20; i++) for (const e of [-1, 1]) { const q = 0.12 + i / 20 * 0.86, a = stem(q), l = 0.23 * Math.sin(0.5 + q * 2.1); L(a, [a[0] + e * l * 0.36, a[1] + l * 0.95, a[2] + e * l * 0.16], [0.2 * e, 0.1, -1], 0.042, 0.9 + (i % 3) * 0.05, 0.05, 0.1); }
  } else L(stem(0), stem(1), [1, 0, 0.4], 0.2, 1);
  const p = [0, 0.25, 0.5, 0.75, 1].flatMap((q) => stem(q).map((v) => v * s)); m.bar(p, 0.016 * s, t, 0.006 * s);
}

/**
 * How large they are, and where: x, z from the middle of the pedestal, y the foot of each above the gilt band. Measured on two
 * photographs from opposite sides, brought together with the steps' size on record (they agree to 2 pixels on the pedestal, and
 * within 0.2 m on the figures). The parks department's record says the same: all of it 24'4" above the bench, rider and horse
 * 15'6" above the band, Victory 10'6".
 */
export const GROUP = { horse: { s: 1.7, z: 0.45, x: -0.28, y: 0.62 }, victory: { s: 1.8, x: 0.3, z: 2.32, y: 0.22 } };
/** The gilded group, `y`: the top of the gilt band. */
export function* sherman(m: Mesher, t: Tint, y: number, f: Fine): Generator<void> {
  const h = GROUP.horse, v = GROUP.victory, w = { ...h, y: y + h.y }, W = { ...v, y: y + v.y };
  put(m, yield* horse().skinning(0.045 * f.cell, f.fat), t, w); yield;
  put(m, yield* rider().skinning(0.035 * f.cell, f.fat), t, w); yield;
  put(m, yield* victory().skinning(0.034 * f.cell, f.fat), t, W); yield;
  put(m, yield* head('short').skinning(HEAD * f.cell, 0), t, { x: w.x, y: w.y + 2.255 * w.s, z: w.z + 0.01 * w.s, s: w.s * 1.04 }); put(m, yield* head('knot').skinning(HEAD * f.cell, 0), t, { x: W.x, y: W.y + 1.53 * W.s, z: W.z + 0.26 * W.s, s: W.s * 0.98 }); yield;
  plumes(m, t, W, f.small);
  if (f.small) {
    // Bridle, reins, breast strap, girth, stirrups, the sword.
    const d = shade(t, 0.8), s = h.s; m.at(h.x, h.z, 0, y + h.y);
    const cord = (p: number[], r: number) => m.bar(p.map((q) => q * s), r * s, d);
    for (const e of [-1, 1]) {
      cord([e * 0.075, 1.95, 1.02, e * 0.13, 1.79, 0.78, e * 0.15, 1.74, 0.55, e * 0.03, 1.76, 0.32], 0.008);
      cord([e * 0.076, 1.95, 1.02, e * 0.098, 2.05, 0.86, e * 0.1, 2.15, 0.71, e * 0.078, 2.25, 0.63], 0.01); cord([e * 0.078, 2.03, 0.95, e * 0.055, 2.125, 0.98, 0, 2.135, 0.98], 0.009);
      cord([e * 0.29, 1.38, 0.24, e * 0.285, 1.26, 0.5, e * 0.2, 1.12, 0.73, 0, 1.05, 0.785], 0.014);
      cord([e * 0.31, 1.3, 0.08, e * 0.3, 1.05, 0.08, e * 0.19, 0.88, 0.09, 0, 0.838, 0.09], 0.016);
      cord([e * 0.285, 0.815, -0.07, e * 0.4, 0.815, -0.07, e * 0.37, 0.96, -0.09, e * 0.335, 0.98, -0.09, e * 0.3, 0.96, -0.09, e * 0.285, 0.815, -0.07], 0.01);
    }
    cord([0.3, 1.66, -0.1, 0.42, 0.98, -0.46], 0.018);
    // The palm on the rock behind the horse.
    for (let i = 0; i < 9; i++) { const q = i / 8, x = -0.3 + 0.42 * q, z = -1.2 - 0.42 * q, yy = -0.18 - 0.05 * q; for (const e of [-1, 1]) leaf(m, [x * s, yy * s, z * s], [(x + e * 0.1 - 0.06) * s, (yy + 0.05) * s, (z + e * 0.08 + 0.12) * s], [0.4, 0, 1], 0.05 * s, t, 0.1, 0.1); }
  }
  yield;
}

/** Pomona, goddess of fruit: she steps up on a rock and bends over the basket she holds at her left hip. */
function pomona() {
  const c = new Clay();
  // The rock and its round plate.
  c.limb([0, -0.24, 0], [0, -0.2, 0], 0.3, 0.3, { flat: [0, 1, 0, 0.35], soft: 0.02 }).limb([-0.05, -0.12, 0.06], [-0.09, 0.05, 0.08], 0.2, 0.13, { soft: 0.05, folds: [0.014, 5, 0.3] }).lump([0.1, -0.12, -0.08], 0.14, { soft: 0.05 });
  // Legs: the right knee forward.
  c.line([-0.09, 0.88, -0.07, 0.108, -0.16, 0.58, 0.2, 0.066, -0.11, 0.36, 0.13, 0.062, -0.1, 0.17, 0.08, 0.036, -0.1, 0.15, 0.08, 0.038], { soft: 0.04 }).limb([-0.1, 0.13, 0.07], [-0.11, 0.1, 0.23], 0.04, 0.026, { soft: 0.02 });
  c.line([0.09, 0.88, -0.09, 0.108, 0.08, 0.5, -0.03, 0.066, 0.07, 0.3, -0.1, 0.06, 0.06, 0.06, -0.14, 0.035], { soft: 0.04 }).limb([0.06, 0.03, -0.15], [0.08, 0, 0.01], 0.038, 0.025, { soft: 0.02 });
  c.lump([0, 0.92, -0.1], 0.165, { flat: [0, 0, 1, 0.82], soft: 0.08 }).line([0, 0.96, -0.08, 0.135, 0, 1.08, -0.03, 0.112, 0, 1.24, 0.07, 0.128, 0, 1.34, 0.11, 0.105], { flat: [0, 0.4, 0.9, 0.8], soft: 0.07 }).lump([0.06, 1.22, 0.16], 0.06, { soft: 0.07 }).lump([-0.06, 1.22, 0.17], 0.06, { soft: 0.07 });
  c.limb([-0.15, 1.38, 0.12], [0.15, 1.39, 0.09], 0.052, 0.052, { soft: 0.06 });
  c.limb([0, 1.41, 0.12], [-0.02, 1.47, 0.16], 0.05, 0.045, { soft: 0.03 });
  // Arms down to the basket.
  c.line([-0.17, 1.37, 0.12, 0.052, -0.21, 1.12, 0.16, 0.042, -0.06, 0.965, 0.32, 0.034], { soft: 0.03 }).limb([-0.05, 0.96, 0.33], [0.03, 0.95, 0.37], 0.036, 0.028, { soft: 0.02 });
  c.line([0.17, 1.38, 0.09, 0.052, 0.35, 1.18, 0.05, 0.041, 0.46, 0.99, 0.15, 0.034], { soft: 0.03 }).limb([0.465, 0.98, 0.16], [0.47, 0.93, 0.2], 0.036, 0.028, { soft: 0.02 });
  // The basket, heaped with fruit, and the cloth between her legs.
  c.limb([0.12, 0.92, 0.24], [0.34, 0.92, 0.18], 0.17, 0.16, { flat: [0, 1, 0, 0.3], soft: 0.02, folds: [0.012, 16] }).limb([0.2, 0.85, 0.2], [0.33, 0.83, 0.14], 0.13, 0.12, { flat: [0, 1, 0, 0.8], soft: 0.03, folds: [0.01, 9] });
  for (let i = 0; i < 13; i++) { const a = i * 2.4, r = 0.035 + 0.032 * Math.sqrt(i); c.lump([0.23 + Math.cos(a) * r * 1.35, 0.975 + 0.012 * (i % 3), 0.21 + Math.sin(a) * r * 0.85], 0.034 + 0.008 * (i % 2), { soft: 0.008 }); }
  c.line([0.02, 0.92, 0.04, 0.12, 0, 0.62, 0.06, 0.075, 0, 0.25, -0.01, 0.055, 0.01, 0.03, -0.04, 0.09], { soft: 0.04, folds: [0.014, 6, 0.3] });
  return c;
}

export function* goddess(m: Mesher, t: Tint, w: Place & { s: number; y: number; turn: number }, f: Fine): Generator<void> {
  put(m, yield* pomona().skinning(0.027 * f.cell, f.fat), t, w); yield;
  // Her head is bowed, and turned to her right.
  const c = Math.cos(w.turn), n = Math.sin(w.turn), x = -0.02, z = 0.155;
  put(m, yield* head('knot').skinning(HEAD * f.cell, 0), t, { x: (x * c + z * n) * w.s, y: w.y + 1.46 * w.s, z: (z * c - x * n) * w.s, turn: w.turn - 0.6, bow: 0.55, s: w.s });
}

/** A horn of plenty that ends in a ram: white marble, facing the fountain. The ram looks along z. */
export function horn() {
  const c = new Clay();
  c.line([0, 0.3, 0.42, 0.24, 0, 0.42, 0.1, 0.29, 0, 0.56, -0.24, 0.3, 0, 0.86, -0.5, 0.3, 0, 1.24, -0.62, 0.36], { soft: 0.1, folds: [0.022, 10, 0.7] }).limb([0, 1.3, -0.64], [0, 1.37, -0.66], 0.42, 0.42, { flat: [0, 1, 0.1, 0.16], soft: 0.03 }).limb([0, 1.18, -0.61], [0, 1.6, -0.7], 0.25, 0.37, { cut: true, soft: 0.03 });
  // Chest and curled forelegs, the head with its horns.
  c.line([0, 0.52, 0.42, 0.24, 0, 0.74, 0.55, 0.19, 0, 0.92, 0.6, 0.15], { soft: 0.08, folds: [0.022, 9, 0.5] }).limb([0, 0.98, 0.62], [0, 0.84, 0.86], 0.13, 0.075, { soft: 0.04 }).lump([0, 0.82, 0.88], 0.07, { soft: 0.03 }).limb([0, 0.78, 0.8], [0, 0.6, 0.78], 0.07, 0.03, { soft: 0.03, folds: [0.012, 5, 0.4] });
  for (const s of [-1, 1]) {
    c.line([0, 1, 2, 3, 4, 5].flatMap((i) => { const a = 1.3 - i * 1.0, r = 0.17 - i * 0.012; return [s * (0.1 + i * 0.022), 0.95 + Math.sin(a) * r, 0.56 - Math.cos(a) * -r * 0.9, 0.055 - i * 0.006]; }), { soft: 0.015 });
    c.line([s * 0.17, 0.42, 0.52, 0.12, s * 0.2, 0.2, 0.66, 0.09, s * 0.19, 0.1, 0.56, 0.08], { soft: 0.04 });
  }
  c.limb([0, 0.1, -0.5], [0, 0.12, 0.5], 0.16, 0.14, { flat: [0, 1, 0, 0.7], soft: 0.06 }).limb([-0.24, 0.24, -0.36], [0.24, 0.24, -0.36], 0.18, 0.18, { soft: 0.06, folds: [0.02, 6, 0.2] });
  return c;
}

/** A round body along a path of x, y, z and thickness, with `ribs` running along it, each `deep` (a share of its thickness). */
function ribbed(m: Mesher, q: number[], ribs: number, deep: number, seg: number, t: Tint) {
  const n = q.length / 4, P: number[] = [], w = seg + 1;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1) * 4, b = Math.min(n - 1, i + 1) * 4; let x = q[b] - q[a], y = q[b + 1] - q[a + 1], z = q[b + 2] - q[a + 2]; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
    let ux = -y, uy = x, uz = 0; const k = Math.hypot(ux, uy); if (k < 0.05) { ux = 1; uy = 0; } else { ux /= k; uy /= k; } const vx = y * uz - z * uy, vy = z * ux - x * uz, vz = x * uy - y * ux;
    for (let s = 0; s <= seg; s++) { const g = s / seg * Math.PI * 2, r = q[i * 4 + 3] * (1 - deep + deep * Math.abs(Math.sin(g * ribs / 2 + 0.6)) ** 0.7), c = Math.cos(g) * r, e = Math.sin(g) * r; P.push(q[i * 4] + ux * c + vx * e, q[i * 4 + 1] + uy * c + vy * e, q[i * 4 + 2] + uz * c + vz * e); }
  }
  const at = (i: number, s: number) => (Math.min(n - 1, Math.max(0, i)) * w + (s + seg) % seg) * 3, first = m.verts;
  for (let i = 0; i < n; i++) for (let s = 0; s <= seg; s++) {
    const A = at(i + 1, s), B = at(i - 1, s), C = at(i, s + 1), D = at(i, s - 1 + (s ? 0 : seg)), ax = P[A] - P[B], ay = P[A + 1] - P[B + 1], az = P[A + 2] - P[B + 2], bx = P[C] - P[D], by = P[C + 1] - P[D + 1], bz = P[C + 2] - P[D + 2];
    let nx = by * az - bz * ay, ny = bz * ax - bx * az, nz = bx * ay - by * ax; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; const p = (i * w + s) * 3, k = 0.78 + 0.22 * Math.abs(Math.sin(s / seg * Math.PI * ribs + 0.6)) ** 0.7;
    const f = nx * (P[p] - q[i * 4]) + ny * (P[p + 1] - q[i * 4 + 1]) + nz * (P[p + 2] - q[i * 4 + 2]) < 0 ? -1 : 1;
    m.vert(P[p], P[p + 1], P[p + 2], nx * f, ny * f, nz * f, ribs ? shade(t, k) : t);
  }
  for (let i = 0; i + 1 < n; i++) for (let s = 0; s < seg; s++) { const a = first + i * w + s; m.tri(a, a + 1, a + w + 1); m.tri(a, a + w + 1, a + w); }
}
/** Two rolled shells side by side with a lip between them that water runs over. They hang on a wall that looks along `turn`; y is the wall's top. */
export function shells(m: Mesher, t: Tint, x: number, y: number, z: number, turn: number, k: number, small: boolean) {
  m.at(x, z, turn, y); const sc = (q: number[]) => q.map((v) => v * k);
  for (const s of [-1, 1]) {
    ribbed(m, sc([s * 0.03, -0.42, 0.13, 0.02, s * 0.06, -0.39, 0.15, 0.1, s * 0.16, -0.3, 0.2, 0.17, s * 0.3, -0.19, 0.19, 0.21, s * 0.46, -0.08, 0.13, 0.2, s * 0.6, 0.01, 0.05, 0.15, s * 0.68, 0.06, 0.01, 0.08, s * 0.72, 0.08, -0.02, 0.02]), small ? 5 : 0, small ? 0.3 : 0, small ? 20 : 6, t);
    if (!small) continue;
    // The volute on top, and the lip that curls towards the water.
    const v: number[] = []; for (let i = 0; i <= 15; i++) { const a = -0.4 + i * 0.62, r = 0.17 * (1 - i / 17); v.push(s * (0.44 + Math.cos(a) * r * 1.3), 0.1 + i * 0.004, 0.08 + Math.sin(a) * r, i && i < 15 ? 0.05 * (1 - i / 30) : 0.02); }
    ribbed(m, sc(v), 0, 0, 6, t);
    ribbed(m, sc([s * 0.66, 0.08, 0.04, 0.02, s * 0.52, 0.06, 0.22, 0.045, s * 0.32, 0.0, 0.33, 0.055, s * 0.15, -0.1, 0.34, 0.05, s * 0.07, -0.2, 0.3, 0.03]), 0, 0, 6, t);
  }
}
