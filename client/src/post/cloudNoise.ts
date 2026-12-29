// What the volumetric clouds (clouds.ts) are made of, painted on another thread (painter.ts).

/** Dots along each side of the block. */
export const N = 64;

/** Tileable 3D noise: R = billowy shape (value fbm cut by cell noise), G = finer cell noise for wisps. */
export function cloudNoise() {
  const data = new Uint8Array(N * N * N * 4);
  let s = 1234567;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const lattice = (p: number) => { const a = new Float32Array(p * p * p); for (let i = 0; i < a.length; i++) a[i] = rnd(); return a; };
  const points = (p: number) => { const a = new Float32Array(p * p * p * 3); for (let i = 0; i < a.length; i++) a[i] = rnd(); return a; };
  const V = [lattice(4), lattice(8), lattice(16)];
  const W = [4, 8, 16].map((p) => ({ p, f: points(p), near: [] as Float64Array[] }));
  const value = (L: Float32Array, p: number, x: number, y: number, z: number) => {
    const fx = x * p, fy = y * p, fz = z * p;
    const ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
    let tx = fx - ix, ty = fy - iy, tz = fz - iz;
    tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty); tz = tz * tz * (3 - 2 * tz);
    const at = (i: number, j: number, k: number) => L[(((k % p) * p) + (j % p)) * p + (i % p)];
    const a = at(ix, iy, iz) + (at(ix + 1, iy, iz) - at(ix, iy, iz)) * tx;
    const b = at(ix, iy + 1, iz) + (at(ix + 1, iy + 1, iz) - at(ix, iy + 1, iz)) * tx;
    const c = at(ix, iy, iz + 1) + (at(ix + 1, iy, iz + 1) - at(ix, iy, iz + 1)) * tx;
    const d = at(ix, iy + 1, iz + 1) + (at(ix + 1, iy + 1, iz + 1) - at(ix, iy + 1, iz + 1)) * tx;
    return (a + (b - a) * ty) + ((c + (d - c) * ty) - (a + (b - a) * ty)) * tz;
  };
  /** The feature points of a cell and of the 26 around it: the same for everything in that cell. */
  const around = ({ p, f }: (typeof W)[0], ix: number, iy: number, iz: number) => {
    const at = new Float64Array(81);
    let n = 0;
    for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cx = ix + i, cy = iy + j, cz = iz + k;
      const q = ((((cz + p) % p) * p) + ((cy + p) % p)) * p + ((cx + p) % p);
      at[n++] = cx + f[q * 3]; at[n++] = cy + f[q * 3 + 1]; at[n++] = cz + f[q * 3 + 2];
    }
    return at;
  };
  /** 1 at a cell's feature point, falling to 0 a cell away (inverted Worley). */
  const cells = (w: (typeof W)[0], x: number, y: number, z: number) => {
    const p = w.p, fx = x * p, fy = y * p, fz = z * p;
    const ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
    const at = w.near[(iz * p + iy) * p + ix] ??= around(w, ix, iy, iz);
    let best = 9;
    for (let i = 0; i < 81; i += 3) {
      const dx = at[i] - fx, dy = at[i + 1] - fy, dz = at[i + 2] - fz;
      const d = dx * dx + dy * dy + dz * dz;
      if (d < best) best = d;
    }
    return 1 - Math.min(1, Math.sqrt(best));
  };
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = (x + 0.5) / N, v = (y + 0.5) / N, w = (z + 0.5) / N;
    const fbm = value(V[0], 4, u, v, w) * 0.55 + value(V[1], 8, u, v, w) * 0.3 + value(V[2], 16, u, v, w) * 0.15;
    const middle = cells(W[1], u, v, w), wl = cells(W[0], u, v, w) * 0.6 + middle * 0.4;
    const shape = Math.min(1, Math.max(0, fbm * 0.55 + wl * 0.75 - 0.12));
    const detail = middle * 0.5 + cells(W[2], u, v, w) * 0.5;
    const i = ((z * N + y) * N + x) * 4;
    data[i] = Math.round(shape * 255); data[i + 1] = Math.round(detail * 255); data[i + 2] = Math.round(fbm * 255); data[i + 3] = 255;
  }
  return data;
}
