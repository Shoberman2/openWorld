// The crowns that trees have from far away (parks.ts), painted on another thread (painter.ts).

/**
 * Crown sprites, painted once: each cell is a cluster of leafy spheres (clumps) packed into a crown
 * outline. RG = the view-facing normal of whichever clump is on top (so the crown shades as round
 * lumps under the sun), B = albedo (darker in the crevices between clumps), A = coverage.
 * Cells: 4 broadleaf variants, 2 conifer spires (side view), a conifer tuft (top view).
 */
export const ATLAS_COLS = 4, ATLAS_ROWS = 2;
const CELL = 256;
export const W = ATLAS_COLS * CELL, H = ATLAS_ROWS * CELL;
export function crowns() {
  const data = new Uint8Array(W * H * 4);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const cellOf = (i: number, j: number) => { const h = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return h - Math.floor(h); };
  /** Smooth noise, 0 to 1, in pieces of so many dots. */
  const grain = (x: number, y: number, s: number) => {
    const i = Math.floor(x / s), j = Math.floor(y / s), u = x / s - i, v = y / s - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
    return (cellOf(i, j) * (1 - a) + cellOf(i + 1, j) * a) * (1 - b) + (cellOf(i, j + 1) * (1 - a) + cellOf(i + 1, j + 1) * a) * b;
  };
  type Clump = { x: number; y: number; r: number; z: number };
  const paint = (cell: number, clumps: Clump[]) => {
    const ox = (cell % ATLAS_COLS) * CELL, oy = Math.floor(cell / ATLAS_COLS) * CELL;
    for (let py = 0; py < CELL; py++) for (let px = 0; px < CELL; px++) {
      // -1..1, y up.
      const x = ((px + 0.5) / CELL) * 2 - 1, y = 1 - ((py + 0.5) / CELL) * 2;
      let best = -1e9, nx = 0, ny = 0, nz = 1, edge = 1;
      for (const c of clumps) {
        const dx = (x - c.x) / c.r, dy = (y - c.y) / c.r, d2 = dx * dx + dy * dy;
        if (d2 >= 1) continue;
        const h = Math.sqrt(1 - d2);
        const top = c.z + h * c.r;
        if (top > best) { best = top; nx = dx; ny = dy; nz = h; edge = h; }
      }
      const o = ((oy + py) * W + ox + px) * 4;
      if (best < -1e8) { data[o] = 128; data[o + 1] = 128; data[o + 2] = 0; data[o + 3] = 0; continue; }
      // Bend toward the whole crown's sphere so the big form still reads, lumps on top of it.
      const gx = x * 0.55, gy = y * 0.55;
      let fx = nx * 0.75 + gx, fy = ny * 0.75 + gy;
      const l = Math.hypot(fx, fy);
      if (l > 0.97) { fx *= 0.97 / l; fy *= 0.97 / l; }
      // Leaves: the light breaks up on them, and here and there one sees into the dark.
      const leaf = grain(px, py, 5) * 0.6 + grain(px + 91, py + 37, 2.3) * 0.4, turn = grain(px + 13, py + 57, 4) * 6.28;
      fx = Math.max(-0.95, Math.min(0.95, fx + Math.cos(turn) * 0.3 * (leaf - 0.2))); fy = Math.max(-0.95, Math.min(0.95, fy + Math.sin(turn) * 0.3 * (leaf - 0.2)));
      const ao = (0.5 + 0.5 * Math.min(1, edge * 1.5)) * (0.5 + 0.62 * leaf) * (leaf < 0.24 ? 0.6 : 1);
      data[o] = Math.round((fx * 0.5 + 0.5) * 255);
      data[o + 1] = Math.round((fy * 0.5 + 0.5) * 255);
      data[o + 2] = Math.round(Math.min(1, ao * (0.88 + rnd() * 0.12)) * 255);
      data[o + 3] = 255;
      void nz;
    }
  };
  // Broadleaf: clumps inside a rounded crown, bigger ones in the middle.
  for (let v = 0; v < 4; v++) {
    const cl: Clump[] = [];
    const n = 74 + v * 8;
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2, rr = Math.sqrt(rnd()) * 0.8;
      const r = 0.11 + rnd() * 0.12 + (0.62 - rr) * 0.12;
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr * 0.9 + 0.02;
      cl.push({ x, y, r, z: Math.sqrt(Math.max(0, 1 - (x * x + y * y))) * 0.8 });
    }
    paint(v, cl);
  }
  // Conifer spires: tiers of clumps narrowing to a tip.
  for (let v = 0; v < 2; v++) {
    const cl: Clump[] = [];
    for (let i = 0; i < 34; i++) {
      const t = rnd(), y = -0.95 + t * 1.75, w = (1 - t) * 0.62 + 0.04;
      const x = (rnd() * 2 - 1) * w * 0.8;
      cl.push({ x, y, r: 0.1 + w * 0.32, z: (1 - Math.abs(x) / (w + 0.01)) * 0.5 });
    }
    paint(4 + v, cl);
  }
  // Conifer from above: a tuft of needles around the leader.
  {
    const cl: Clump[] = [];
    for (let i = 0; i < 30; i++) {
      const a = rnd() * Math.PI * 2, rr = Math.sqrt(rnd()) * 0.7;
      cl.push({ x: Math.cos(a) * rr, y: Math.sin(a) * rr, r: 0.18 + (0.7 - rr) * 0.3, z: (0.7 - rr) * 1.2 });
    }
    paint(6, cl);
  }
  return data;
}
