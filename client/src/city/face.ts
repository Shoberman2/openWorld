// What is in the faces of the city's characters (cast.ts): eyes that blink, look around, read and smile, and a mouth where one
// belongs. An old computer has its prompt there instead, and says the same with that.

export type Expr = 'calm' | 'happy' | 'focus' | 'read' | 'wow' | 'sad' | 'talk';

export interface FaceLook {
  /** What it is drawn in, and its cheeks ('' where it has none). */
  ink: string; cheek: string;
  /** Half as wide and as high as an eye is, how round it is (1: all round), how far from the middle, and how much it leans. */
  eye: [number, number]; round: number; gap: number; tilt?: number;
  /** 'speaks': its mouth is only seen when it does something with it. 'never': it has one that is no drawing. */
  mouth: 'always' | 'speaks' | 'never';
  /** It shines by itself, as on glass. Else it is seen by the light there is. */
  glows?: true;
  /** It is a screen. */
  screen?: true;
}
export interface Face { expr: Expr; blink: boolean; /** Where it looks. */ gx: number; gy: number; /** 0..1: how far the mouth is open. */ mouth: number; /** 0..3: a step of whatever moves on a screen. */ beat: number }

export const FACE_W = 128, FACE_H = 80;
const TAU = Math.PI * 2;

export function drawFace(c: CanvasRenderingContext2D, look: FaceLook, o: Face) {
  c.clearRect(0, 0, FACE_W, FACE_H);
  c.fillStyle = c.strokeStyle = look.ink; c.lineCap = c.lineJoin = 'round';
  if (look.screen) return drawScreen(c, o);
  const ey = 33 + o.gy, big = o.expr === 'wow' ? 1.18 : o.expr === 'read' ? 0.82 : 1, flat = o.expr === 'focus' ? 0.72 : 1;
  for (const s of [-1, 1]) {
    const x = FACE_W / 2 + s * look.gap + o.gx, rx = look.eye[0] * big, ry = look.eye[1] * big * flat;
    if (o.blink) { c.lineWidth = 5; line(c, [[x - 9, ey + 1], [x + 9, ey + 1]]); continue; }
    if (o.expr === 'happy') { c.lineWidth = 6.5; c.beginPath(); c.arc(x, ey + 6, 11, Math.PI * 1.12, Math.PI * 1.88); c.stroke(); continue; }
    c.save(); c.translate(x, ey); c.rotate((look.tilt ?? 0) * s);
    c.beginPath(); c.roundRect(-rx, -ry, rx * 2, ry * 2, Math.min(rx, ry) * look.round); c.fill();
    c.restore();
    if (o.expr === 'sad') {
      // Lids that slope down toward the outside.
      c.save(); c.globalCompositeOperation = 'destination-out';
      c.beginPath(); c.moveTo(x - s * 16, ey - 22); c.lineTo(x + s * 16, ey - 22); c.lineTo(x + s * 16, ey - 1); c.lineTo(x - s * 16, ey - 12); c.fill();
      c.restore();
    }
  }
  if (look.cheek) {
    c.fillStyle = look.cheek; c.globalAlpha = 0.85;
    for (const x of [20, FACE_W - 20]) { c.beginPath(); c.ellipse(x, 52, 8, 4.5, 0, 0, TAU); c.fill(); }
    c.globalAlpha = 1; c.fillStyle = look.ink;
  }
  if (look.mouth === 'never' || (look.mouth === 'speaks' && !['talk', 'wow', 'happy', 'sad'].includes(o.expr))) return;
  const mx = FACE_W / 2 + o.gx * 0.6, my = (look.eye[1] > 14 ? 61 : 55) + o.gy * 0.5;
  c.lineWidth = 4.5; c.beginPath();
  if (o.expr === 'talk' || o.expr === 'wow') { c.ellipse(mx, my + 1, o.expr === 'wow' ? 6 : 8, o.expr === 'wow' ? 7 : 2 + o.mouth * 6, 0, 0, TAU); c.fill(); }
  else if (o.expr === 'happy') { c.arc(mx, my - 5, 11, 0.08 * Math.PI, 0.92 * Math.PI); c.closePath(); c.fill(); }
  else if (o.expr === 'sad') { c.arc(mx, my + 10, 9, 1.2 * Math.PI, 1.8 * Math.PI); c.stroke(); }
  else if (o.expr === 'read') { c.moveTo(mx - 6, my + 1); c.lineTo(mx + 6, my + 1); c.stroke(); }
  else { c.arc(mx, my - 6, 10, 0.18 * Math.PI, 0.82 * Math.PI); c.stroke(); }
}
function line(c: CanvasRenderingContext2D, to: [number, number][]) { c.beginPath(); to.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke(); }

/** The prompt, and what it does when there is something to say. */
function drawScreen(c: CanvasRenderingContext2D, o: Face) {
  const x = o.gx * 0.6, y = 40 + o.gy * 0.6, sign = (at = 26) => line(c, [[at + x, y - 17], [at + 24 + x, y], [at + x, y + 17]]);
  c.lineWidth = 8.5;
  if (o.expr === 'happy') for (const s of [-1, 1]) line(c, [[64 + s * 26 - 12, y + 7], [64 + s * 26, y - 7], [64 + s * 26 + 12, y + 7]]);
  else if (o.expr === 'sad') for (const s of [-1, 1]) { const m = 64 + s * 26; line(c, [[m - 9, y - 9], [m + 9, y + 9]]); line(c, [[m + 9, y - 9], [m - 9, y + 9]]); }
  else if (o.expr === 'wow') { line(c, [[64, y - 20], [64, y + 6]]); line(c, [[64, y + 20], [64, y + 20.1]]); }
  else if (o.expr === 'read') { c.lineWidth = 6; [44, 62, 34].forEach((w, i) => { c.globalAlpha = o.beat === i ? 1 : 0.42; line(c, [[32, y - 18 + i * 18], [32 + w, y - 18 + i * 18]]); }); c.globalAlpha = 1; }
  else if (o.expr === 'talk') { sign(); [0, 1, 2].forEach((i) => { const h = 3 + (i === 1 ? 14 : 8) * o.mouth; line(c, [[72 + i * 15, y - h], [72 + i * 15, y + h]]); }); }
  // At the keys the line gets longer. Else its end blinks.
  else if (o.expr === 'focus') { sign(20); line(c, [[56, y + 18], [62 + o.beat * 15, y + 18]]); }
  else { sign(); if (!o.blink) line(c, [[66 + x, y + 18], [100 + x, y + 18]]); }
}
