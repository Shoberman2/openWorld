// What stands on the Plaza's flat roof, by the laser scan of 2021 and the drawings of 58th Street: seven cooling towers, the
// stair tower with its open arches, the small belvedere, sheds and machines. And the garden court far below them.
import { ROOF, WING } from './plaza-facts.ts';
import { C, CELL, cell } from './plaza-look.ts';
import { NO, type Tint } from './plaza-mesher.ts';
import { EAST, NORTH as FACE_NORTH, SOUTH as FACE_SOUTH, WEST, face, type Parts, arch, disc } from './plaza-parts.ts';

export function flatRoof(p: Parts) {
  const m = p.stone, g = p.trim, b = p.brick, y = ROOF.flat; face(p, 0, 0, 0);
  const deck = (x0: number, x1: number, z0: number, z1: number, h: number, t: Tint) => m.floor(x0, x1, z0, z1, h, t);
  for (const [x0, x1, z0, z1] of [[-30.35, 29.4, -17.9, -12.3], [-30.35, 6.75, -12.3, -10.05], [19.4, 29.4, -12.3, -9.65], [-30.35, 4.3, -10.05, -8.93], [-30.35, -16.3, -8.93, -6.85], [-11.2, 4.3, -8.93, -6.9], [-30.35, -22.95, -6.85, -2.15], [21.4, 29.4, -9.65, 13.8], [-39.15, 3.2, 9.3, 16.4], [-34.2, -31.5, 16.4, 19.8], [-31.5, -28.9, 16.4, 16.8], [-28.9, -18.3, 16.4, 19.1], [-18.3, -8.2, 16.4, 16.8], [-8.2, 3.2, 16.4, 19.1], [3.2, 24.4, 13.8, 19.1], [24.4, 29.4, 13.8, 20], [24, 32, 16, 24], [29, 36.35, 15.75, 20.2], [-27.2, -19.7, -25, -17.8], [25.5, 32, -24.4, -17.8], [29, 36.35, -20.65, -16.1], [-30.35, -27.1, -19, -17.8]] as number[][]) deck(x0, x1, z0, z1, y, C.roof);
  const box = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, t: Tint) => m.box(x0, x1, y0, y1, z0, z1, t, NO.bottom);
  // Sheds and machines.
  box(13.6, 21.5, 16.0, 20.9, y, ROOF.box, C.gravel); p.glass.at(0, 20.92, FACE_SOUTH); for (let i = 0; i < 5; i++) p.glass.wall(13.9 + i * 1.25, 15.05 + i * 1.25, 82.6, 85.2, 0, C.white, cell(CELL.pane + i % 4)); box(13.6, 20.2, 20.0, 20.9, 80.8, y, C.metal);
  box(22.4, 28, -17.5, -11.8, y, 88.1, C.worn); box(-9.9, 3.4, -10.6, -7.4, y, 87.9, C.metal); box(-7.5, 3.5, -13.8, -11.2, y, 86.9, C.metal); box(2.4, 9.6, -17.2, -12.9, y, 87.4, C.copper); box(23.2, 27.4, -2, 7, y, 87.6, C.metal); box(-29.6, -22.9, -6.8, -2.6, y, 86.1, C.worn);
  // The bright duct that follows the edge of the court.
  g.bar([4.75, 85.7, -13.4, 12.2, 85.7, -13.9, 15.4, 85.7, -15, 18.9, 85.7, -13.4, 21.6, 85.7, -12.2, 22.3, 85.7, -9.5, 22.3, 85.7, 12.6, 27.4, 85.7, 17.2], 0.42, C.sheet);
  // The seven cooling towers: steel frames with crossed braces, fans on top, a gap after the third.
  for (let i = 0; i < 7; i++) {
    const x = -31.1 + i * 4.15 + (i > 2 ? 0.85 : 0);
    box(x, x + 3.9, 9.7, 14.7, 87.0, 91.6, C.metal); box(x + 0.2, x + 3.7, 10, 14.4, y, 87.0, C.metalDark); g.box(x - 0.04, x + 3.94, 91.5, 91.95, 9.66, 14.74, C.metalDark, 0); m.lathe(x + 1.95, 12.2, [1.5, 91.9, 1.4, 92.2, 1.3, 92.2, 1.3, 91.98, 0, 91.95], 12, C.dark);
    if (!g.least) { g.at(0, 14.72, FACE_SOUTH); for (const [a, c] of [[87.2, 89.2], [89.3, 91.4]]) { g.bar([x + 0.1, a, 0, x + 3.8, c, 0], 0.03, C.metalDark); g.bar([x + 3.8, a, 0, x + 0.1, c, 0], 0.03, C.metalDark); g.box(x, x + 3.9, c, c + 0.1, 0, 0.04, C.metalDark); } g.at(0, 0, 0); }
  }
  // The belvedere with its three arches, and the stair tower: open arches below, a round louver above, a low pyramid on top.
  const roof = (x0: number, x1: number, z0: number, z1: number, h0: number, h1: number, t: Tint) => { const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; m.tri3(x0, h0, z1, x1, h0, z1, cx, h1, cz, t); m.tri3(x1, h0, z1, x1, h0, z0, cx, h1, cz, t); m.tri3(x1, h0, z0, x0, h0, z0, cx, h1, cz, t); m.tri3(x0, h0, z0, x0, h0, z1, cx, h1, cz, t); };
  box(-1.18, 4.86, 14.6, 20, 80.8, 88.9, C.annex); m.box(-1.45, 5.0, 88.8, 89.13, 14.3, 20.3, C.worn, 0); roof(-1.45, 5.0, 14.3, 20.3, 89.13, 90.24, C.sheet); m.at(0, 20, FACE_SOUTH); p.glass.at(0, 20, FACE_SOUTH); for (const x of [-0.05, 1.84, 3.72]) { p.glass.wall(x - 0.6, x + 0.6, 86, 88.0, 0.02, C.white, cell(CELL.pane + 1)); arch(m, x, 87.5, 0.6, 0.16, 0, 0.12, C.stone, 9); } face(p, 0, 0, 0);
  const [x0, x1, z0, z1] = [4.9, 11.0, 14.6, 19.8]; box(x0 + 0.5, x1 - 0.5, z0 + 0.5, z1 - 0.5, y, 86.2, C.annex); for (const x of [x0, x1 - 0.8]) for (const z of [z0, z1 - 0.8]) b.box(x, x + 0.8, y, 90.6, z, z + 0.8, C.annex, 0);
  for (const [x, z, t, l] of [[x0, z1, FACE_SOUTH, x1 - x0], [x1, z1, EAST, z1 - z0], [x1, z0, FACE_NORTH, x1 - x0], [x0, z0, WEST, z1 - z0]] as [number, number, number, number][]) {
    face(p, x, z, t); const r = (l - 1.6) / 2, c = l / 2, n = 8; b.wall(0, l, 90.6, 93.95, 0, C.annex); for (let i = 0; i < n; i++) { const a = Math.PI * i / n, e = Math.PI * (i + 1) / n; b.quad(c + Math.cos(e) * r, 88.2 + Math.sin(e) * r * 1.05, 0, c + Math.cos(a) * r, 88.2 + Math.sin(a) * r * 1.05, 0, c + Math.cos(a) * r, 90.6, 0, c + Math.cos(e) * r, 90.6, 0, C.annex); }
    m.box(-0.05, l + 0.05, 90.5, 90.75, 0, 0.1, C.worn); disc(m, c, 92.35, 0.62, 0, C.dark, 0.06, 12); arch(m, c, 92.35, 0.62, 0.12, 0, 0.1, C.stone, 8);
  }
  face(p, 0, 0, 0); m.box(x0 - 0.35, x1 + 0.35, 93.85, 94.05, z0 - 0.35, z1 + 0.35, C.worn, 0); roof(x0 - 0.35, x1 + 0.35, z0 - 0.35, z1 + 0.35, 94.05, 95.1, C.sheet);
  // The west end of the park side's roof: a wall with a copper-clad top, a small flat roof, and a piece of the glass roof behind it.
  b.at(-32.9, 0, WEST).wall(-26.5, -21.1, 67.35, 79.3, 0, C.annex); b.at(0, -26.5, FACE_NORTH).tri3(29.1, 79.3, 0, 32.9, 67.35, 0, 32.9, 79.3, 0, C.annex); b.at(0, 0, 0);
  deck(-32.9, -28.9, -26.5, -25.1, 79.3, C.roof); g.box(-32.95, -31.5, 79.3, 84.2, -25.1, -21.05, C.verdigris, NO.bottom); g.wall(-31.5, -29.2, 79.3, 81.5, -21.1, C.verdigrisDeep); g.quad(-28.3, 79.3, -25.1, -31.5, 79.3, -25.1, -31.5, 81.5, -25.1, -28.3, 81.5, -25.1, C.verdigrisDeep);
  p.glass.at(0, 0, 0).quad(-31.5, 82.4, -22.4, -28, 82.4, -22.4, -28, 81.5, -25.1, -31.5, 81.5, -25.1, C.white, [0.63, 0.005, 0.745, 0.245]); deck(-31.5, -28, -22.4, -21.1, 82.4, C.gravel); g.wall(-31.5, -28.2, 81.5, 82.4, -21.1, C.verdigrisDeep);
  // 58th Street: the wall behind the terrace, with its doors.
  b.at(0, 0, FACE_SOUTH); for (const [a, c, z] of [[-39.15, -34.2, 16.4], [-34.2, -31.5, 19.8], [-31.5, -28.9, 16.8], [-28.9, -18.3, 19.1], [-18.3, -8.2, 16.8], [-8.2, 13.05, 19.1], [21.5, 24.4, 19.1]]) b.wall(a, c, 80.8, y, z, C.annex);
  for (const [x, a, c] of [[-34.2, 16.4, 19.8], [-28.9, 16.8, 19.1], [-8.2, 16.8, 19.1]]) b.at(x, 0, WEST).wall(a, c, 80.8, y, 0, C.annex); for (const [x, a, c] of [[-31.5, 16.8, 19.8], [-18.3, 16.8, 19.1]]) b.at(x, 0, EAST).wall(-c, -a, 80.8, y, 0, C.annex);
  p.glass.at(0, 0, 0); for (const u of [-36.92, -32.53, -29.27, -25.5, -23.3, -16.1, -14.1, -2.87, -1.55]) { const z = u > -18.3 && u < -8.2 || u > -31.5 && u < -28.9 ? 16.8 : u < -34.2 ? 16.4 : u < -31.5 ? 19.8 : 19.1; p.glass.wall(u - 0.6, u + 0.6, 80.9, 83.2, z + 0.02, C.white, cell(CELL.pane + (Math.round(u * 3) & 3))); }
  // (Two of its bays rise above the roof behind them.)
  for (const [a, c, h] of [[-28.9, -21.8, 85.78], [-21.8, -18.3, 86.62], [-8.2, -1.18, 85.74]]) { b.at(0, 0, 0); b.box(a, c, y, h, 16.4, 19.1, C.annex, NO.bottom); }
  // The court: a lawn, paths, and the glass dome over the Palm Court's ceiling.
  const c = ROOF.court; deck(WING.x0, 22, -12.4, 10, c, C.gravel); box(-39, -5, -1.6, 2.4, c, c + 0.35, C.green); box(-38, -6, 4.6, 7.6, c, c + 0.35, C.green); box(-20, -11, -0.8, 1.6, c + 0.3, c + 0.42, C.worn); m.lathe(-14.7, 0.8, [1.2, c + 0.4, 1.2, c + 0.75, 1.0, c + 0.75, 1.0, c + 0.6, 0, c + 0.6], 14, C.skylight);
  box(9, 18.5, -9, 6.6, c, c + 0.5, C.metal); p.glass.at(0, 0, 0).quad(9.4, c + 0.55, 6.2, 18.1, c + 0.55, 6.2, 18.1, c + 0.55, -8.6, 9.4, c + 0.55, -8.6, C.white, [0.63, 0.005, 0.745, 0.245]);
}
