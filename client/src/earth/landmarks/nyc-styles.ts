// The walls of some of New York's landmarks (Citigroup Center, Hearst Tower, 56 Leonard Street, the Guggenheim's annex): painted like those in
// kit.ts, and added to its table when this file is read.
import { STYLES, type FacadeStyle } from './kit.ts';


const rand = (s: number) => { const x = Math.sin(s * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
/** Which cell of a multi-cell facade tile is being painted (varies the per-window luck). */
let CELL = 0;
const rnd = (s: number) => rand(s + CELL * 17.31);

/** Lit/unlit pane: glass with a sliver of sky by day, a warm (or dark) room at night. */
function pane(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, lit: boolean, seed: number, glass: string, share = 0.35) {
  if (lit) {
    g.fillStyle = rnd(seed) < share ? `hsl(${38 + rnd(seed + 1) * 14}, 85%, ${58 + rnd(seed + 2) * 18}%)` : '#000';
    g.fillRect(x, y, w, h);
    return;
  }
  g.fillStyle = glass; g.fillRect(x, y, w, h);
  const grd = g.createLinearGradient(0, y, 0, y + h);
  grd.addColorStop(0, 'rgba(205,222,240,0.45)'); grd.addColorStop(0.55, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.fillRect(x, y, w, h);
}


const NYC_STYLES: Record<string, FacadeStyle> = {
  // Citigroup Center: alternating ribbons of bright aluminum panels and glass (one floor per tile).
  nycCitiBands: {
    tile: [3.0, 3.66], px: [64, 128], rough: 0.38, metal: 0.25, glow: 0xfff0d8,
    paint(g: CanvasRenderingContext2D, W: number, H: number, lit: boolean) {
      if (!lit) { g.fillStyle = '#eef0f1'; g.fillRect(0, 0, W, H); g.fillStyle = 'rgba(0,0,0,0.06)'; g.fillRect(0, 0, 1, H); g.fillRect(0, H * 0.5, W, 2); }
      else { g.fillStyle = '#000'; g.fillRect(0, 0, W, H); }
      pane(g, 0, H * 0.08, W, H * 0.34, lit, W * 0.37 + 3, '#5b6b7b', 0.4);
      if (!lit) { g.fillStyle = '#c4c9ce'; g.fillRect(W - 2, H * 0.08, 2, H * 0.34); }
    },
  },
  // Hearst Tower: blue-grey glass between floor slabs (the diagrid is real geometry over it).
  nycHearstGlass: {
    tile: [3.0, 4.1], px: [64, 128], rough: 0.08, metal: 0.85, glow: 0xeef4ff,
    paint(g: CanvasRenderingContext2D, W: number, H: number, lit: boolean) {
      if (lit) { g.fillStyle = '#000'; g.fillRect(0, 0, W, H); if (rnd(W + 21) < 0.6) { g.fillStyle = 'rgba(230,240,255,0.5)'; g.fillRect(2, 5, W - 4, H * 0.75); } return; }
      const grd = g.createLinearGradient(0, 0, 0, H); grd.addColorStop(0, '#9fb6c9'); grd.addColorStop(1, '#5f7488');
      g.fillStyle = grd; g.fillRect(0, 0, W, H);
      g.fillStyle = '#c8d0d6'; g.fillRect(0, H * 0.86, W, H * 0.14); g.fillRect(0, 0, 2, H);
    },
  },
  // 56 Leonard: floor-to-ceiling glass between the exposed white edges of each slab.
  nycLeonard: {
    tile: [2.4, 4.38], px: [64, 128], rough: 0.08, metal: 0.8, glow: 0xfff1dc,
    paint(g: CanvasRenderingContext2D, W: number, H: number, lit: boolean) {
      if (!lit) { g.fillStyle = '#f2f2ef'; g.fillRect(0, 0, W, H); }
      else { g.fillStyle = '#000'; g.fillRect(0, 0, W, H); }
      pane(g, 0, H * 0.1, W, H * 0.9, lit, W * 13 + 5, '#67809a', 0.35);
      if (!lit) { g.fillStyle = '#c9ced2'; g.fillRect(0, H * 0.14, 2, H * 0.86); }
    },
  },
  // Guggenheim annex and Hearst base: buff limestone grid with square windows.
  nycLimeGrid: {
    tile: [3.2, 3.8], px: [64, 128], rough: 0.85, metal: 0, glow: 0xffe3b8,
    paint(g: CanvasRenderingContext2D, W: number, H: number, lit: boolean) {
      if (!lit) { g.fillStyle = '#e2d8c4'; g.fillRect(0, 0, W, H); g.fillStyle = 'rgba(120,100,70,0.2)'; g.fillRect(0, 0, W, 1); g.fillRect(0, 0, 1, H); }
      else { g.fillStyle = '#000'; g.fillRect(0, 0, W, H); }
      pane(g, W * 0.18, H * 0.2, W * 0.64, H * 0.56, lit, W * 7, '#3d4652', 0.4);
    },
  },
};

// One canvas tile per window would light every window of a tower at once; paint a block of cells (each
// its own luck) per tile instead, so the night pattern varies.
for (const [k, st] of Object.entries(NYC_STYLES)) {
  const [nx, ny] = k === 'nycLimeGrid' ? [3, 3] : [4, 4];
  const paint = st.paint;
  STYLES[k] = {
    ...st, tile: [st.tile[0] * nx, st.tile[1] * ny], px: [st.px[0] * nx, st.px[1] * ny],
    paint(g, W, H, lit) {
      const cw = W / nx, ch = H / ny;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        CELL = j * nx + i + 1;
        g.save(); g.translate(i * cw, j * ch); g.beginPath(); g.rect(0, 0, cw, ch); g.clip();
        paint(g, cw, ch, lit);
        g.restore();
      }
      CELL = 0;
    },
  };
}
