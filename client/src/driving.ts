// How a car is driven, apart from any world: how it brakes and pulls away, keeps its distance, rounds a corner and
// uses its lamps. Pure arithmetic.

/** Comfortable braking and pulling away, and the hardest a car ever brakes (m/s²). */
export const BRAKE = 3, HARD = 9;
/** The clear road a standing car leaves to the one ahead (m), and the time it keeps behind a moving one (s). */
const STAND = 2.2, HEADWAY = 0.85;
/** How far before a stop drivers start easing off the brake: the last meters are gentle, not a jolt. */
const EASE = 0.5, SOFT = Math.sqrt(2 * BRAKE * EASE);

/** The speed from which a car comes smoothly to `end` (0: to a stand) within `d` meters. */
export const approach = (d: number, end = 0) => (d <= 0 ? end : end > 0 ? Math.sqrt(end * end + 2 * BRAKE * d) : Math.sqrt(2 * BRAKE * (d + EASE)) - SOFT);
/** The room a car needs to stop comfortably. */
export const stopping = (v: number) => ((v + SOFT) ** 2 - SOFT * SOFT) / (2 * BRAKE);

/** The acceleration that brings a car down to `end` over the next `d` meters, along `approach`. (Large where it need not brake yet.) */
export function slowFor(v: number, d: number, end = 0) {
  const want = approach(d, end);
  const slope = d <= 0 ? 0 : end > 0 ? BRAKE / want : BRAKE / (want + SOFT);
  return (want - v) / 0.3 - slope * v;
}

/** The acceleration on an open road toward the speed a driver likes (`limit`), pulling away with up to `pull`. */
export const cruise = (v: number, limit: number, pull: number) => (v <= limit ? pull * (1 - (v / Math.max(0.1, limit)) ** 4) : Math.max(-2, (limit - v) * 0.8));

/** Behind another car, `gap` meters ahead (bumper to bumper) at speed `ahead`: the intelligent driver model. */
export function follow(v: number, gap: number, ahead: number, pull: number) {
  if (gap <= 0.3) return -HARD;
  const want = STAND + Math.max(0, v * HEADWAY + (v * (v - ahead)) / (2 * Math.sqrt(pull * BRAKE)));
  return pull * (1 - (want / gap) ** 2);
}

/** The state of a car's pedals: its speed, what it is doing to it, and whether its brake lamps show. */
export interface Pedals { speed: number; accel: number; brake: boolean }

/** One step on the pedals toward the acceleration `want`: no jerk in ordinary driving, all there is in an emergency. */
export function press(c: Pedals, want: number, dt: number) {
  want = Math.max(-HARD, want);
  if (c.speed < 0.05 && want < 0.3) { c.speed = 0; c.accel = 0; c.brake = true; return; }
  const down = want < -4.5 ? 60 : 10;
  c.accel += Math.min(5 * dt, Math.max(-down * dt, want - c.accel));
  // Off the brake and onto the throttle at once when standing; no creeping back.
  if (want > 0 && c.accel < 0 && c.speed < 1) c.accel = 0;
  c.speed += c.accel * dt;
  if (c.speed <= 0) { c.speed = 0; c.accel = Math.max(0, c.accel); }
  // Lifting off the throttle lights nothing; braking does, and a car held at a stand shows it too.
  if (c.accel < -0.8 || (c.speed < 0.05 && c.accel <= 0)) c.brake = true;
  else if (c.accel > -0.35) c.brake = false;
}

/** Is an indicator lit at this moment? About ninety blinks a minute; `own` keeps cars out of step. */
export const blink = (time: number, own: number) => (((time * 1.5 + own * 0.37) % 1) + 1) % 1 < 0.55;

/** The shortest way round from one heading to another. */
export const turnBy = (from: number, to: number) => { const d = to - from; return Math.atan2(Math.sin(d), Math.cos(d)); };

export interface Spot { x: number; z: number; tx: number; tz: number }
const PIECES = 10;

/**
 * A car's line from one lane into the next: from `into` meters before the place two roads meet to `out` meters past it,
 * one smooth curve that leaves the first lane and joins the second along their own directions.
 */
export class Bend {
  private x = new Float64Array(PIECES + 1);
  private z = new Float64Array(PIECES + 1);
  private at = new Float64Array(PIECES + 1);
  /** Its length, and how much further than along the curve it is by way of the roads' middle lines. */
  readonly length: number;
  readonly pace: number;
  /** How far it turns (radians, left is positive), and the speed it is comfortably driven at. */
  readonly angle: number;
  readonly speed: number;

  constructor(readonly into: number, readonly out: number, a: Spot, b: Spot) {
    const dx = b.x - a.x, dz = b.z - a.z, apart = Math.hypot(dx, dz), cross = a.tx * b.tz - a.tz * b.tx, dot = a.tx * b.tx + a.tz * b.tz;
    this.angle = Math.atan2(-cross, dot);
    // Where the two lanes' lines cross gives the corner its shape; without a crossing ahead (straight on, or turning right round), an even curve.
    let ha = apart / 3, hb = ha;
    if (dot < -0.7) ha = hb = apart * 0.66;
    else if (Math.abs(cross) > 0.2) {
      const p = (dx * b.tz - dz * b.tx) / cross, q = (dx * a.tz - dz * a.tx) / cross;
      if (p > 0.5 && q < -0.5 && p < apart * 3 && -q < apart * 3) { ha = p * 0.58; hb = -q * 0.58; }
    }
    const x1 = a.x + a.tx * ha, z1 = a.z + a.tz * ha, x2 = b.x - b.tx * hb, z2 = b.z - b.tz * hb;
    for (let i = 0; i <= PIECES; i++) {
      const t = i / PIECES, u = 1 - t, k0 = u * u * u, k1 = 3 * u * u * t, k2 = 3 * u * t * t, k3 = t * t * t;
      this.x[i] = a.x * k0 + x1 * k1 + x2 * k2 + b.x * k3;
      this.z[i] = a.z * k0 + z1 * k1 + z2 * k2 + b.z * k3;
      if (i) this.at[i] = this.at[i - 1] + Math.hypot(this.x[i] - this.x[i - 1], this.z[i] - this.z[i - 1]);
    }
    this.length = this.at[PIECES];
    this.pace = this.length > 0.01 ? Math.min(2.5, Math.max(0.7, (into + out) / this.length)) : 1;
    const bent = Math.abs(this.angle);
    // Under half of what the tires could hold: nobody in the car slides across the seat.
    this.speed = bent < 0.2 ? Infinity : Math.max(3.2, Math.sqrt((4.5 * this.length) / bent));
  }

  /** The point `s` meters past where the roads meet (negative: before it), and the direction there. */
  spot(s: number, out: Spot) {
    const want = Math.min(1, Math.max(0, (s + this.into) / (this.into + this.out || 1))) * this.length;
    let i = 1;
    while (i < PIECES && this.at[i] < want) i++;
    const span = this.at[i] - this.at[i - 1] || 1, f = (want - this.at[i - 1]) / span, dx = this.x[i] - this.x[i - 1], dz = this.z[i] - this.z[i - 1], l = Math.hypot(dx, dz) || 1;
    out.x = this.x[i - 1] + dx * f; out.z = this.z[i - 1] + dz * f;
    out.tx = dx / l; out.tz = dz / l;
    return out;
  }
}
