// How the building is lit. Each room has its own light, warm from the ceiling and from the lamp over every desk, and a room
// where nobody works is dark. Three's own lights know nothing of rooms, and 28 lamps with shadows would cost far more than
// the few lines of arithmetic in here: soft shadows are felt for in a small 3D picture of what is solid (model.ts).
import * as THREE from 'three';
import { BACK, DESK_X, FINISH, FLOORS, FRONT, H, LAMP, PITCH, SCREEN, SEAT, SOLID, X } from './model.ts';
import { DESKS } from './people.ts';

const f = (n: number) => (Number.isInteger(n) ? `${n}.` : `${n}`);
const v3 = (x: number, y: number, z: number) => `vec3(${f(x)}, ${f(y)}, ${f(z)})`;

export interface Light {
  /** How far the light of each floor is on, from the ground up. */ uOn: { value: number[] };
  /** How much of each floor is seen, and of the roof and the ground: the others are gone while one is looked at. */ uSeen: { value: number[] };
  uRest: { value: number };
  /** The lamp over each desk, and how bright the screen on it is. */ uLamp: { value: THREE.Vector4[] };
  /** Somebody sits there. */ uSat: { value: number[] };
  /** The floor the pointer is on. */ uHover: { value: number[] };
  /** 1 on a dark page. */ uNight: { value: number };
  uTime: { value: number };
  uSolid: { value: THREE.Data3DTexture | null };
}
export const light = (): Light => ({
  uOn: { value: Array(FLOORS).fill(0) }, uSeen: { value: Array(FLOORS).fill(1) }, uRest: { value: 1 },
  uLamp: { value: Array.from({ length: FLOORS * DESKS }, () => new THREE.Vector4()) }, uSat: { value: Array(FLOORS * DESKS).fill(0) }, uHover: { value: Array(FLOORS).fill(0) },
  uNight: { value: 0 }, uTime: { value: 0 }, uSolid: { value: null },
});

/** What all the shaders in here share: which floor a point is on, how much of it is seen, and the way out to the screen. */
const COMMON = /* glsl */ `
precision highp sampler3D;
uniform float uOn[${FLOORS}], uSeen[${FLOORS}], uHover[${FLOORS}], uSat[${FLOORS * DESKS}], uRest, uNight, uTime;
uniform vec4 uLamp[${FLOORS * DESKS}];
const float H = ${f(H)};
// How much is seen of what belongs to a floor. Each part says itself which one it is: felt for by its height, a point at an edge can slip to the next.
float seenOf(float level) { return level > ${f(FLOORS - .5)} ? uRest : uSeen[int(level + .5)]; }
vec3 out3(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, vec3(.0031308)), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
vec3 in3(vec3 c) { return pow(c, vec3(2.2)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
`;

const VERTEX = /* glsl */ `
#ifdef USE_INSTANCING
attribute float part;
attribute vec3 dye;
#else
attribute vec4 tint;
attribute float level;
uniform float uRest;
#endif
varying vec3 vAt, vN, vTint;
flat varying float vFinish, vLevel;
void main() {
  vec4 at = vec4(position, 1.);
  vec3 n = normal;
  #ifdef USE_INSTANCING
    at = instanceMatrix * at; n = mat3(instanceMatrix) * n;
    vTint = instanceColor * dye; vFinish = part; vLevel = floor(instanceMatrix[3].y / ${f(H)});
  #else
    vTint = pow(tint.rgb / 255., vec3(2.2)); vFinish = tint.a; vLevel = level;
  #endif
  at = modelMatrix * at;
  vAt = at.xyz; vN = mat3(modelMatrix) * n;
  gl_Position = projectionMatrix * viewMatrix * at;
  #ifndef USE_INSTANCING
    // What stands on the roof, and the ground, are gone from close by. (Only not seen, they would still hide the ceiling behind them.)
    if (level > ${f(FLOORS - .5)} && tint.a != ${f(FINISH.slab)} && uRest < .01) gl_Position = vec4(0., 0., 2., 1.);
  #endif
}`;

const FRAGMENT = /* glsl */ `
${COMMON}
uniform sampler3D uSolid;
varying vec3 vAt, vN, vTint;
flat varying float vFinish, vLevel;

float solid(vec3 p, float lod) { return textureLod(uSolid, (p - ${v3(SOLID.low.x, SOLID.low.y, SOLID.low.z)}) / ${v3(SOLID.size[0] * SOLID.cell, SOLID.size[1] * SOLID.cell, SOLID.size[2] * SOLID.cell)}, lod).r; }
// How open it is over a surface: what stands close takes light away, and more of it the closer it stands. Under a thing it can get
// dark. Beside one it cannot: a wall still has the light that comes from over it.
float open(vec3 p, vec3 n) {
  float o = solid(p + n * .16, .3) * .72 + solid(p + n * .5, 1.4) * .74 + solid(p + n * 1.15, 2.6) * .55;
  return mix(mix(.36, .06, abs(n.y)), 1., clamp(1.12 - o * 1.05, 0., 1.));
}
float way(vec3 a, vec3 b) { return exp(-4. * (solid(mix(a, b, .28), 1.) + solid(mix(a, b, .6), 1.5))); }
// A line that is as wide as it is, however far away: thinner than a pixel, it is only fainter.
float line(float x, float w) { float px = fwidth(x), d = abs(fract(x - .5) - .5); return clamp((w * .5 + px * .5 - d) / px, 0., 1.) * min(1., w / px + .15); }

vec3 daylight(vec3 p, vec3 n, vec3 color, float ao) {
  vec3 day = color * (vec3(.70, .705, .71) + vec3(.045, .04, .03) * n.y + vec3(.25, .245, .235) * max(dot(n, normalize(vec3(-.42, .72, .58))), 0.)) * mix(.55, 1., ao);
  vec3 night = color * (vec3(.040, .042, .050) + vec3(.022, .023, .027) * n.y + vec3(.030, .031, .036) * max(n.z, 0.)) * mix(.5, 1., ao);
  return mix(day, night, uNight);
}

void main() {
  vec3 p = vAt, n = normalize(vN), view = normalize(cameraPosition - p), color = vTint;
  int finish = int(vFinish + .5);
  int k = int(min(vLevel, ${f(FLOORS - 1)}) + .5);
  // A slab belongs to the floor on it and to the one under it.
  float seen = seenOf(vLevel);
  if (finish == 12) seen = max(seen, vLevel > .5 ? seenOf(vLevel - 1.) : uRest);
  float on = uOn[k], y = p.y - float(k) * H, ao = open(p, n), gloss = 0.;
  vec3 c;
  if (finish == 4 || finish == 12) {
    c = daylight(p, n, color, ao);
    // A little of what comes out of a lit room lies on the edges around its opening.
    if (finish == 12 && n.z > .3) {
      float top = vLevel < ${f(FLOORS - .5)} ? uOn[k] : 0., below = vLevel > .5 ? uOn[int(vLevel - .5)] : 0., t = clamp((p.y - vLevel * H) / .22 + 1., 0., 1.);
      c += vec3(1., .74, .44) * (top * t * t + below * (1. - t) * (1. - t)) * mix(.05, .10, uNight);
    }
  } else if (finish == 8) {
    // The window at the side: the light of the room behind it.
    float deep = smoothstep(.7, 2.3, y);
    vec3 off = mix(vec3(.115, .135, .165), vec3(.022, .025, .032), uNight), lit = mix(vec3(.72, .47, .24), vec3(1., .78, .50), deep);
    c = mix(off * (.8 + .5 * deep), lit, on);
  } else if (finish == 5 || finish == 11) {
    float j = clamp(floor((p.x - ${f(DESK_X[0] - PITCH / 2)}) / ${f(PITCH)}), 0., ${f(DESKS - 1)});
    vec3 lamp = (finish == 11 ? vec3(1.2, 1.03, .80) : uLamp[k * ${DESKS} + int(j)].rgb) * on;
    float bright = max(lamp.r, max(lamp.g, lamp.b));
    vec3 glass = mix(vec3(.36, .38, .41), vec3(.05, .053, .06), uNight) * (.75 + .35 * n.y);
    // White hot in the middle, its color at the rim.
    c = mix(glass, mix(lamp / max(bright, .001), vec3(1.), .55 * pow(max(dot(n, view), 0.), 2.)), smoothstep(0., .5, bright));
  } else if (finish == 6) {
    // Small lights: most of them are steady.
    float beat = hash(floor(p.xy * 18.)), off = step(.8, beat) * step(.5, fract(uTime * (.4 + beat) + beat * 9.));
    c = mix(color * mix(.16, .06, uNight), color * 1.05, on * (1. - .8 * off));
  } else if (finish == 10) {
    // The sign has a light of its own at night.
    c = mix(daylight(p, n, color, ao), color * (n.z > .5 ? 1. : .5), uNight);
  } else {
    if (finish == 2) {
      float row = floor(p.z / .24), run = (p.x + hash(vec2(row, float(k))) * 3.1) / 2.3, plank = floor(run);
      float grain = hash(floor(vec2(p.x * 9., p.z * 90.))) - .5;
      color *= 1. + (hash(vec2(plank, row + 7.)) - .5) * .20 + grain * .05 / (1. + fwidth(p.z) * 160.);
      color *= 1. - .34 * max(line(p.z / .24, .03), line(run, .004));
      gloss = .5;
    } else if (finish == 3) {
      color *= 1. - .30 * line(p.x / .6125 + .5, .028);
      color *= 1. + (hash(vec2(floor(p.x / .6125 + .5), float(k))) - .5) * .09;
    } else if (finish == 1) gloss = .6;
    else if (finish == 9) gloss = 1.;

    // What is over it keeps the light of the ceiling off.
    float under = exp(-1.9 * (solid(p + vec3(0., .34, 0.) + n * .1, 1.) + solid(p + vec3(0., .85, 0.) + n * .1, 1.7) * .8));
    float front = smoothstep(${f(BACK)}, ${f(FRONT)}, p.z);
    float j = clamp(floor((p.x - ${f(DESK_X[0] - PITCH / 2)}) / ${f(PITCH)}), 0., ${f(DESKS - 1)});
    // Whoever sits there takes some of it, too.
    float x0 = ${f(DESK_X[0])} + j * ${f(PITCH)};
    vec3 body = vec3(x0 + ${f(SEAT.x)}, float(k) * H + ${f(SEAT.y + .45)}, ${f(SEAT.z)}) - p;
    float near = dot(body, body);
    if (finish != 9) ao *= 1. - uSat[k * ${DESKS} + int(j)] * .75 * clamp(dot(n, body) / sqrt(near), 0., 1.) * min(1., .15 / near);

    // Dark: what is left of the day, from the open side.
    vec3 dim = mix(vec3(.31, .35, .42) * (.24 + .20 * front), vec3(.30, .34, .44) * (.020 + .024 * front), uNight) * (1. + .35 * n.y) * ao;
    // (In the dark all colors go toward one.)
    vec3 grey = mix(vec3(dot(color, vec3(.3, .59, .11))), color, .45);
    // Lit: the ceiling, the floor and the walls giving some of it back, and the two lamps nearest to it.
    vec3 lit = (vec3(1., .90, .77) * (.41 + .35 * max(n.y, 0.) * under + .17 * max(n.z, 0.) + .20 * max(n.x, 0.)) + vec3(.9, .68, .46) * .16 * max(-n.y, 0.)) * ao;
    lit *= mix(.78, 1.08, smoothstep(0., 2.2, y));
    vec3 lamps = vec3(0.), shine = vec3(0.), r = reflect(-view, n);
    for (int i = -1; i <= 1; i++) {
      int q = int(j) + i;
      if (q < 0 || q >= ${DESKS}) continue;
      vec3 bulb = vec3(${f(DESK_X[0])} + float(q) * ${f(PITCH)} + ${f(LAMP.x)}, float(k) * H + ${f(LAMP.y)}, ${f(LAMP.z)}), to = bulb - p;
      float d2 = dot(to, to), d = sqrt(d2);
      vec3 l = to / d, glow = uLamp[k * ${DESKS} + q].rgb;
      float free = i == 0 || d < 1.9 ? way(p + n * .16, bulb) : .8;
      lamps += glow * max(dot(n, l) * .85 + .15, 0.) * free / (.55 + d2);
      if (gloss > 0.) shine += glow * free * pow(max(dot(r, l), 0.), finish == 2 ? 26. : 70.) * (finish == 2 ? .22 : .75);
    }
    // The screen lights whoever looks at it.
    vec4 mine = uLamp[k * ${DESKS} + int(j)];
    vec3 screen = vec3(x0 + ${f(SCREEN.x)}, float(k) * H + ${f(SCREEN.y)}, ${f(SCREEN.z - .06)}) - p;
    float s2 = dot(screen, screen);
    lamps += vec3(.55, .80, 1.) * mine.a * .15 * max(dot(n, screen) / sqrt(s2), 0.) / (.16 + s2);
    c = grey * dim * (1. - on) + color * (lit + lamps * .95) * on;
    // Polished things show what is around them: the bright ceiling, the warm wall, and the white of the page in front.
    if (gloss > 0.) {
      float edge = .04 + .96 * pow(1. - max(dot(n, view), 0.), 5.);
      vec3 around = mix(vec3(.42, .27, .15), vec3(1., .88, .70), smoothstep(-.1, .75, r.y)) * on + mix(vec3(.10, .115, .14), vec3(.02, .022, .03), uNight) * (1. - on);
      around += mix(vec3(.75), vec3(.05), uNight) * smoothstep(.25, .95, r.z) * (.35 + .4 * on);
      c += (around * edge * (finish == 9 ? 1.1 : .55) + shine * on * (finish == 9 ? .9 : 1.)) * gloss * mix(.4, 1., ao);
    }
    if (finish == 7) {
      // Evening behind the back windows: brighter than a dark room, darker than a lit one.
      float up = smoothstep(.98, 2.4, y), town = step(y - 1.02, .22 + .5 * hash(vec2(floor(p.x * 5.), 3.)));
      vec3 sky = mix(vec3(.20, .275, .37), vec3(.085, .135, .215), up);
      sky = mix(sky, vec3(.050, .072, .108), town);
      vec2 pane = vec2(p.x * 15., p.y * 11.);
      sky += vec3(.75, .52, .24) * town * step(.90, hash(floor(pane))) * step(.3, fract(pane.x)) * step(.35, fract(pane.y)) * .55;
      c = sky * mix(1., .34, uNight * (1. - on)) + vec3(.030, .024, .016) * on;
    }
  }
  c *= 1. + uHover[k] * (finish == 4 ? 0. : .16);
  c = out3(clamp(c, 0., 1.)) + (hash(gl_FragCoord.xy) - .5) / 255.;
  gl_FragColor = vec4(c * seen, seen);
}`;

/** The matter of the building and, drawn as instances, of everybody in it. */
export const matter = (uniforms: Light) => new THREE.ShaderMaterial({ uniforms: uniforms as unknown as Record<string, THREE.IUniform>, vertexShader: VERTEX, fragmentShader: FRAGMENT, blending: THREE.NoBlending });

const veil = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
const FLAT = /* glsl */ `varying vec2 vUv; varying vec3 vAt; flat varying float vWho, vLevel;
#ifdef USE_INSTANCING
attribute float who;
#endif
void main() {
  vUv = uv; vWho = 0.; vLevel = floor(modelMatrix[3].y / ${f(H)});
  vec4 at = vec4(position, 1.);
  #ifdef USE_INSTANCING
    at = instanceMatrix * at; vWho = who; vLevel = floor(instanceMatrix[3].y / ${f(H)});
  #endif
  at = modelMatrix * at; vAt = at.xyz; gl_Position = projectionMatrix * viewMatrix * at;
}`;

/** A pane of glass on every desk. Who works there writes on it: you see the lines come from the back. */
export const screens = (uniforms: Light) => new THREE.ShaderMaterial({
  ...veil, side: THREE.DoubleSide, uniforms: uniforms as unknown as Record<string, THREE.IUniform>, vertexShader: FLAT,
  fragmentShader: /* glsl */ `
${COMMON}
varying vec2 vUv; varying vec3 vAt; flat varying float vWho, vLevel;
float box(vec2 p, vec2 half2, float r) { vec2 q = abs(p) - half2 + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
void main() {
  int who = int(vWho + .5);
  float on = uLamp[who].a, room = uOn[who / ${DESKS}], seen = seenOf(vLevel);
  vec2 size = vec2(${f(SCREEN.w)}, ${f(SCREEN.h)}), p = (vUv - .5) * size;
  float d = box(p, size * .5, .05), px = fwidth(d), inside = 1. - smoothstep(-px, 0., d), rim = inside * smoothstep(-.026 - px, -.026, d);
  // (Seen from behind, a line runs the other way.)
  vec2 at = vec2(.5 - vUv.x, vUv.y) * vec2(-1., 1.) + vec2(.5, 0.);
  float rows = 6., t = uTime * .55 + vWho * 3.7, first = floor(t), row = floor((1. - at.y) * rows), n = first + row;
  float wide = row == rows - 2. ? fract(t) : 1., ink = 0.;
  if (row >= 1. && row <= rows - 2.) {
    float indent = .10 + .07 * floor(hash(vec2(n, vWho)) * 3.), end = indent + (.25 + .45 * hash(vec2(n, vWho + 9.))) * wide;
    float down = (1. - at.y) * rows, across = down - row, py = fwidth(down), pxx = fwidth(at.x);
    ink = smoothstep(indent - pxx, indent, at.x) * (1. - smoothstep(end, end + pxx, at.x)) * smoothstep(.28 - py, .28, across) * (1. - smoothstep(.72, .72 + py, across));
  }
  vec3 glass = mix(vec3(.10, .115, .14) * (1. - uNight * .7), vec3(.55, .60, .64), room), lit = vec3(.40, .70, .93);
  vec3 c = mix(glass, mix(lit, vec3(1.), ink * .95), on);
  float a = inside * mix(mix(.30, .16, room), .62 + .38 * ink, on);
  c = mix(c, mix(vec3(.03), vec3(.93, .98, 1.), on), rim); a = max(a, rim * .9);
  a *= seen;
  gl_FragColor = vec4(out3(c) * a, a);
}`,
});

/** Pictures that lie on something: a face, the mark on a belly, the letters of the sign. */
export const stickers = (uniforms: Light, map: THREE.Texture) => new THREE.ShaderMaterial({
  ...veil, uniforms: { ...uniforms, uMap: { value: map } } as unknown as Record<string, THREE.IUniform>, vertexShader: FLAT, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  fragmentShader: /* glsl */ `
${COMMON}
uniform sampler2D uMap;
varying vec2 vUv; varying vec3 vAt; flat varying float vWho, vLevel;
void main() {
  // (The pictures come in the colors of the screen, and with their color already dimmed by how clear they are.)
  vec4 m = texture2D(uMap, vUv);
  float bright = vLevel > ${f(FLOORS - .5)} ? 1. : mix(.45, 1., uOn[int(vLevel + .5)]);
  gl_FragColor = vec4(m.rgb * bright, m.a) * seenOf(vLevel);
}`,
});

/** A little light in the air around each lamp. It only adds: on the white of a page there is nothing to see of it. */
export const halos = (uniforms: Light) => new THREE.ShaderMaterial({
  ...veil, uniforms: uniforms as unknown as Record<string, THREE.IUniform>, vertexShader: FLAT,
  fragmentShader: /* glsl */ `
${COMMON}
varying vec2 vUv; varying vec3 vAt; flat varying float vWho, vLevel;
void main() {
  vec3 lamp = uLamp[int(vWho + .5)].rgb * uOn[int(vWho + .5) / ${DESKS}];
  float d = length(vUv - .5) * 2., a = pow(max(1. - d, 0.), 2.6) * .34;
  gl_FragColor = vec4(lamp * a * seenOf(vLevel), 0.);
}`,
});

/** The soft shadow of the whole thing on the ground. */
export const shade = (uniforms: Light) => new THREE.ShaderMaterial({
  ...veil, uniforms: uniforms as unknown as Record<string, THREE.IUniform>, vertexShader: FLAT,
  fragmentShader: /* glsl */ `
${COMMON}
varying vec2 vUv; varying vec3 vAt; flat varying float vWho;
float soft(vec2 p, vec2 half2, float b) { vec2 s = smoothstep(-b, b, half2 - abs(p)); return s.x * s.y; }
void main() {
  vec2 p = vAt.xz;
  float a = soft(p - vec2(.5, -.2), vec2(${f(X + .3)}, 2.2), 2.1) * .20 + soft(p - vec2(.12, .1), vec2(${f(X + .95)}, 3.05), .5) * .20;
  a *= uRest * mix(1., 1.8, uNight);
  gl_FragColor = vec4(vec3(.06, .06, .05) * (1. - uNight) * a, a);
}`,
});
