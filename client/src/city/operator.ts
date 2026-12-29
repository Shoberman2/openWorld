// The Operations operator with a body: the face of design/operator.ts, in the round. Seen from the front his head is that
// drawing, line for line (the same numbers make both), so he is the same one in the corner of the page, on a sign, on a
// screen and in the street. bot.ts gives him the joints and the manners of everyone else in the city.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Near-black, the ink of Operations, and its white. */
export const INK_CSS = '#1a1a18', PAPER_CSS = '#ffffff';
/** The same ink as a thing in the light. The city's picture takes the darkest tones down to black (post/final.ts), so to come out as that ink he is lighter than it. */
const SKIN = 0x2c2c2a, HEADSET = 0x3b3b38, PAD = 0x1d1d1c;
/** Soft to the touch rather than polished: a broad quiet shine, and an edge that catches the light, so that his shape is seen in the dark. */
const SOFT = { roughness: 0.6, clearcoat: 0.22, clearcoatRoughness: 0.4, sheen: 1, sheenRoughness: 0.5, sheenColor: new THREE.Color(0x2e2e2c) };
/** He is ink in any light: the blue of the sky and the gold of a lamp only just color him, and he is never quite lost in the shade, by day or (less light, less of it) by night. */
const STAYS_INK = /* glsl */ `{
  float lit = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
  outgoingLight = mix(outgoingLight, vec3(lit), 0.8) * 0.6 + vec3(1.0, 1.0, 0.98) * (0.008 + 0.028 * lit / (lit + 0.004));
}
#include <opaque_fragment>`;
/** The drawing in its own units (48 across), measured from the middle of the head, up is up. His right is on the left. */
export const FACE = {
  size: 48, middle: [24, 24.5],
  head: { w: 26, h: 27, round: 12 },
  eye: { x: 4.4, y: 0.7, w: 4, h: 7.6 },
  band: { y: 2, r: 17.5, line: 3 },
  cup: { x: 17.5, y: -2.5, w: 6, h: 12 },
  boom: { from: [-17.5, -8], by: [[-17.5, -14.4], [-13.3, -18.2]], to: [-6.3, -18.4], line: 2.6 },
  tip: { x: -3.5, y: -18.5, r: 2.7 },
} as const;

/** The mark on a canvas, `size` across, its corner at x, y. `eye`: the color of what is behind it. */
export function paintOperator(g: CanvasRenderingContext2D, x: number, y: number, size: number, ink = INK_CSS, eye = PAPER_CSS) {
  const { head, band, cup, boom, tip } = FACE, [mx, my] = FACE.middle;
  const pill = (cx: number, cy: number, w: number, h: number, r: number) => { g.beginPath(); g.roundRect(mx + cx - w / 2, my - cy - h / 2, w, h, r); g.fill(); };
  g.save();
  g.translate(x, y); g.scale(size / FACE.size, size / FACE.size);
  g.fillStyle = g.strokeStyle = ink; g.lineCap = 'round';
  g.lineWidth = band.line;
  g.beginPath(); g.moveTo(mx - band.r, my); g.arc(mx, my - band.y, band.r, Math.PI, 0); g.lineTo(mx + band.r, my); g.stroke();
  pill(0, 0, head.w, head.h, head.round);
  for (const s of [-1, 1]) pill(s * cup.x, cup.y, cup.w, cup.h, cup.w / 2);
  g.lineWidth = boom.line;
  g.beginPath(); g.moveTo(mx + boom.from[0], my - boom.from[1]);
  g.bezierCurveTo(mx + boom.by[0][0], my - boom.by[0][1], mx + boom.by[1][0], my - boom.by[1][1], mx + boom.to[0], my - boom.to[1]); g.stroke();
  g.beginPath(); g.arc(mx + tip.x, my - tip.y, tip.r, 0, Math.PI * 2); g.fill();
  g.fillStyle = eye;
  for (const s of [-1, 1]) pill(s * FACE.eye.x, FACE.eye.y, FACE.eye.w, FACE.eye.h, FACE.eye.w / 2);
  g.restore();
}

/** One unit of the drawing on his body, in meters: a head 47 cm wide. */
export const UNIT = 0.018;
/** Where his head sits over the hips: the joint it turns on, and its middle above that. */
export const NECK = 0.4, HEAD_UP = 0.215;
/** The microphone, in front of his chin. */
export const TIP = new THREE.Vector3(FACE.tip.x, FACE.tip.y, 14);
/** Where his arms begin: closer in than on the others, who are wider at the shoulder. */
export const SHOULDER = { x: 0.208, y: 0.32 };

/** How wide he is at a height over the hips: an egg with its broad end down. */
const GIRTH = new THREE.CatmullRomCurve3([[0, -0.125], [0.1, -0.117], [0.176, -0.072], [0.214, 0.01], [0.221, 0.1], [0.211, 0.2], [0.187, 0.3], [0.15, 0.385], [0.085, 0.435], [0, 0.447]].map(([r, y]) => new THREE.Vector3(r, y, 0)), false, 'catmullrom', 0.5).getPoints(28);
const DEPTH = 0.9;
function girth(y: number) {
  for (let i = 1; i < GIRTH.length; i++) if (GIRTH[i].y >= y) { const a = GIRTH[i - 1], b = GIRTH[i]; return a.x + (b.x - a.x) * ((y - a.y) / (b.y - a.y || 1)); }
  return 0;
}
function inkMaterial() {
  const m = new THREE.MeshPhysicalMaterial({ color: SKIN, ...SOFT });
  m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', STAYS_INK); };
  return m;
}
/** His body, arms and legs, one ink all over: the same joints as everyone's, and rounder. */
export const operatorBody = () => ({
  ink: inkMaterial(),
  body: new THREE.LatheGeometry(GIRTH.map((p) => new THREE.Vector2(p.x, p.y)), 36).scale(1, 1, DEPTH),
  // (Each piece is round about the joints at its two ends, so an elbow or a knee is one smooth bend.)
  upper: new THREE.CapsuleGeometry(0.052, 0.2, 7, 24).translate(0, -0.1, 0),
  fore: new THREE.CapsuleGeometry(0.052, 0.2, 7, 24).translate(0, -0.1, 0),
  hand: new THREE.SphereGeometry(0.063, 28, 18).scale(0.94, 1.04, 1),
  thigh: new THREE.CapsuleGeometry(0.07, 0.24, 7, 24).translate(0, -0.12, 0),
  shin: new THREE.CapsuleGeometry(0.07, 0.24, 7, 24).translate(0, -0.12, 0),
  foot: new RoundedBoxGeometry(0.17, 0.11, 0.25, 5, 0.052).translate(0, -0.025, 0.04),
});
/** A piece of his back, `size` across around the height `y`, for the mark to lie on. */
export function operatorBack(size: number, y: number) {
  const g = new THREE.PlaneGeometry(size, size, 10, 10), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), at = p.getY(i) + y, r = girth(at) + 0.002;
    p.setXYZ(i, -x, at, -Math.sqrt(Math.max(0, r * r - x * x)) * DEPTH);
  }
  g.computeVertexNormals();
  return g;
}

/** Head, band, cups and the boom of the microphone in one piece, in the units of the drawing, each part in its own shade. */
export function operatorHead() {
  const { head, band, cup, boom } = FACE, parts: THREE.BufferGeometry[] = [];
  const shade = (g: THREE.BufferGeometry, color: number) => {
    const c = new THREE.Color(color), n = g.attributes.position.count, flat = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) flat.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(flat, 3));
    parts.push(g);
  };
  // The head: round, and a little fuller at the corners than an egg, as the drawing is.
  const N = 2.25, a = head.w / 2, b = head.h / 2, c = 12.4;
  const skull = new THREE.SphereGeometry(1, 48, 32), p = skull.attributes.position, n = skull.attributes.normal, v = new THREE.Vector3();
  const bend = (x: number, k: number) => Math.sign(x) * Math.abs(x) ** (N - 1) / k;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).multiplyScalar((Math.abs(p.getX(i)) ** N + Math.abs(p.getY(i)) ** N + Math.abs(p.getZ(i)) ** N) ** (-1 / N));
    p.setXYZ(i, v.x * a, v.y * b, v.z * c);
    v.set(bend(v.x, a), bend(v.y, b), bend(v.z, c)).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  shade(skull, SKIN);
  // The band: as thin as the line of the drawing from the front, a strap from the side.
  shade(new THREE.TorusGeometry(band.r, band.line / 2, 14, 56, Math.PI).scale(1, 1, 1.75).translate(0, band.y, 0), HEADSET);
  // A cup: a pill from the front and round from the side, on a small pad that lies on the head.
  const rim: THREE.Vector2[] = [];
  for (let i = 0; i <= 28; i++) { const t = (i / 28) * Math.PI - Math.PI / 2, q = 2 / 2.7; rim.push(new THREE.Vector2(Math.max(0, Math.cos(t)) ** q * cup.h / 2, Math.sign(t) * Math.abs(Math.sin(t)) ** q * cup.w / 2)); }
  for (const s of [-1, 1]) {
    shade(new THREE.LatheGeometry(rim, 40).rotateZ(-Math.PI / 2).translate(s * cup.x, cup.y, 0), HEADSET);
    shade(new THREE.CylinderGeometry(3.5, 3.5, 4, 24, 1, true).rotateZ(Math.PI / 2).translate(s * 13.4, cup.y, 0), PAD);
  }
  // The boom: out of the cup, around the cheek and into the microphone.
  const at = ([x, y]: readonly number[], z: number) => new THREE.Vector3(x, y, z);
  const way = new THREE.CubicBezierCurve3(at(boom.from, 0.5), at(boom.by[0], 3), at(boom.by[1], 12.5), at(boom.to, TIP.z)).getPoints(12);
  shade(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([...way, TIP]), 36, boom.line / 2, 12), HEADSET);
  const whole = mergeGeometries(parts)!;
  for (const g of parts) g.dispose();
  return whole;
}

/** Where the eyes look (units of the drawing), how far open they are, and how bright. */
export interface Eyes { value: THREE.Vector4 }
/** What his head is made of. The eyes are part of it: two white pills and nothing else, sharp from as near as you like. */
export function operatorSkin(eyes: Eyes) {
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, ...SOFT });
  m.onBeforeCompile = (s) => {
    s.uniforms.uEyes = eyes;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFace;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFace = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vFace;\nuniform vec4 uEyes;').replace('#include <opaque_fragment>', STAYS_INK).replace('#include <opaque_fragment>', /* glsl */ `
      {
        vec2 q = vec2(abs(vFace.x - uEyes.x) - ${FACE.eye.x.toFixed(2)}, vFace.y - ${FACE.eye.y.toFixed(2)} - uEyes.y);
        float wide = ${(FACE.eye.w / 2).toFixed(2)}, tall = max(${(FACE.eye.h / 2).toFixed(2)} * uEyes.z, 0.45), r = min(wide, tall);
        vec2 e = abs(q) - vec2(wide, tall) + r;
        float d = length(max(e, 0.0)) + min(max(e.x, e.y), 0.0) - r, soft = max(fwidth(d), 0.02);
        outgoingLight = mix(outgoingLight, vec3(uEyes.w), (1.0 - smoothstep(-soft, soft, d)) * step(4.0, vFace.z));
      }
      #include <opaque_fragment>`);
  };
  return m;
}
